
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';


const nativeFetch = window.fetch.bind(window);
const sessionKey = "cell_avb_supabase_session";
const supabaseBase = String(import.meta.env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
let renewal: Promise<Response> | null = null;
function readSession() { try { return JSON.parse(sessionStorage.getItem(sessionKey) || "null"); } catch { return null; } }
function renew(request: Request): Promise<Response> {
  if (!renewal) {
    const before = readSession();
    renewal = (async () => {
      const response = await nativeFetch(request);
      if (response.ok) {
        const next = await response.clone().json();
        if (readSession()?.refresh_token === before?.refresh_token && next.access_token) {
          next.expires_at = Math.floor(Date.now()/1000) + Number(next.expires_in || 3600);
          sessionStorage.setItem(sessionKey, JSON.stringify(next));
        }
      }
      return response;
    })().finally(() => { renewal = null; });
  }
  return renewal.then(response => response.clone());
}
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input), location.href);
  if (!supabaseBase || !url.href.startsWith(supabaseBase + "/")) return nativeFetch(input, init);
  const request = new Request(input, init);
  if (url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "refresh_token") return renew(request);
  if (!url.pathname.startsWith("/rest/v1/")) return nativeFetch(request);
  const original = readSession();
  const authorization = request.headers.get("Authorization");
  if (!original?.access_token || authorization !== "Bearer " + original.access_token) return nativeFetch(request);
  const refresh = async () => {
    const current = readSession();
    if (!current?.refresh_token || current.user?.id !== original.user?.id) return false;
    if (current.access_token !== original.access_token) return true;
    const key = request.headers.get("apikey");
    if (!key) return false;
    const response = await renew(new Request(supabaseBase + "/auth/v1/token?grant_type=refresh_token", {
      method: "POST", headers: {apikey:key,"Content-Type":"application/json"},
      body: JSON.stringify({refresh_token:current.refresh_token})
    }));
    return response.ok;
  };
  const send = () => {
    const current = readSession();
    const headers = new Headers(request.headers);
    if (current?.access_token && current.user?.id === original.user?.id) headers.set("Authorization", "Bearer " + current.access_token);
    return nativeFetch(new Request(request.clone(), {headers}));
  };
  if (original.expires_at && Number(original.expires_at)*1000 < Date.now()+60000) await refresh();
  const response = await send();
  if (response.status !== 401) return response;
  if (!(await refresh())) return response;
  return send();
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
