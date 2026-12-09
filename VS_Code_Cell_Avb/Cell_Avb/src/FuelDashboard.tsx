import * as XLSX from "xlsx";
import {fuelAccessToken} from "./fuelAuth";
type PumpRow={report_date:string;team:string;model_town:number;new_city:number;haider:number;opening_balance:number|null;dispersion:number|null;in_hand:number|null;remarks:string};
const pumpDate=(d:Date)=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Karachi",year:"numeric",month:"2-digit",day:"2-digit"}).format(d);
function PumpUplift({upload=false}:{upload?:boolean}){
 const [mode,setMode]=useState("daily"),[date,setDate]=useState(pumpDate(new Date(Date.now()-86400000))),[fromDate,setFromDate]=useState(pumpDate(new Date()).slice(0,7)+"-01"),[toDate,setToDate]=useState(pumpDate(new Date(Date.now()-86400000))),[rows,setRows]=useState<PumpRow[]>([]),[status,setStatus]=useState(""),[busy,setBusy]=useState(false);
 const env=(import.meta as any).env||{},base=String(env.VITE_SUPABASE_URL||"").replace(/\/$/,""),key=String(env.VITE_SUPABASE_PUBLISHABLE_KEY||env.VITE_SUPABASE_ANON_KEY||"");
 const load=async()=>{setBusy(true);setStatus("");try{const start=mode!=="daily"?fromDate:date;const end=mode!=="daily"?toDate:date;if(!start||!end||start>end)throw Error("Select a valid From Date and To Date.");const p=new URLSearchParams({select:"*",order:"report_date.asc,team.asc"});p.append("report_date","lte."+end);const history:PumpRow[]=[];for(let offset=0;;offset+=1000){p.set("offset",String(offset));p.set("limit","1000");const page=await (async()=>{for(let attempt=0;;attempt++){try{const response=await fuelAuthenticatedFetch(base,key,base+"/rest/v1/cell_avb_pump_uplift?"+p);if(response.status>=500&&attempt<2){await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)));continue;}return response;}catch(err){if(!(err instanceof TypeError)||attempt>=2)throw err;await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)));}}})();if(!page.ok)throw Error(await page.text());const batch:PumpRow[]=await page.json();history.push(...batch);if(batch.length<1000)break;}const last=new Map<string,PumpRow>();const calculated=history.map(r=>{const prev=last.get(r.team);const yesterday=new Date(r.report_date+"T00:00:00Z");yesterday.setUTCDate(yesterday.getUTCDate()-1);const opening=prev&&prev.report_date===yesterday.toISOString().slice(0,10)?prev.in_hand:r.opening_balance;const next={...r,opening_balance:opening,in_hand:opening==null||r.dispersion==null?null:Number(opening)+Number(r.model_town)+Number(r.new_city)+Number(r.haider)-Number(r.dispersion)};last.set(r.team,next);return next;});setRows(calculated.filter(r=>r.report_date>=start));}catch(e){setRows([]);setStatus(String(e));}finally{setBusy(false);}};
 useEffect(()=>{if(!upload)void load();},[mode,date,fromDate,toDate,upload]);
 const send=async(file:File)=>{setBusy(true);setStatus("");try{const wb=XLSX.read(await file.arrayBuffer(),{type:"array"});const sheet=wb.Sheets["Daily Uplift Register"]||wb.Sheets[wb.SheetNames[0]];const matrix=XLSX.utils.sheet_to_json<any[]>(sheet,{header:1,defval:null,raw:true});const norm=(v:any)=>String(v??"").trim().replace(/\s+/g," ").toLowerCase();const headers=(matrix[0]||[]).map(norm);const col=(...names:string[])=>headers.findIndex(h=>names.some(n=>norm(n)===h));const ix={date:col("Date"),team:col("Team"),a:col("Shell Model Town LHR","Model Town"),b:col("NEW CITY Kasur","New City"),c:col("Haider Sheikhupura","Haider"),u:col("Uplift","Total Uplift"),o:col("Opening Balance","Last Day Carry Forward"),t:col("Total in Hand"),p:col("Dispersion"),i:col("In Hand","In Hand (Carry Forward)"),r:col("Remarks")};if(Object.entries(ix).some(([k,v])=>k!=="t"&&v<0))throw Error("Invalid template headers: Date, Team, three filling stations, Uplift, Opening Balance, Total in Hand, Dispersion, In Hand, Remarks expected.");const data:PumpRow[]=[];const seen=new Set<string>();const num=(v:any)=>{if(v==null||String(v).trim()==="")return null;const n=Number(v);if(!Number.isFinite(n))throw Error("Invalid numeric value: "+v);return n;};let skipped=0;for(const r of matrix.slice(1)){if(![ix.a,ix.b,ix.c,ix.u,ix.p].some(j=>r[j]!=null&&String(r[j]).trim()!=="")){skipped++;continue;}const raw=r[ix.date];const d=typeof raw==="number"?XLSX.SSF.parse_date_code(raw):null;let dt=d?[d.y,String(d.m).padStart(2,"0"),String(d.d).padStart(2,"0")].join("-"):String(raw??"").trim();const m=dt.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);if(m){const mon=["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"].indexOf(m[2].toLowerCase())+1;dt=m[3]+"-"+String(mon).padStart(2,"0")+"-"+m[1].padStart(2,"0");}if(/^\d{4}-\d{2}-\d{2}$/.test(dt)&&dt>=pumpDate(new Date())){skipped++;continue;}const blank=(v:any)=>v==null||String(v).trim()==="";if(blank(r[ix.p])&&[ix.a,ix.b,ix.c,ix.u].every(j=>blank(r[j])||Number(r[j])===0)){skipped++;continue;}const team=String(r[ix.team]??"").trim();const parsed=new Date(dt+"T00:00:00Z");if(!/^\d{4}-\d{2}-\d{2}$/.test(dt)||!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==dt||dt>pumpDate(new Date())||!["Lahore 1","Lahore 2","Lahore 3","Kasur","Sheikhupura"].includes(team))throw Error("Invalid date/team: "+dt+" "+team);if(seen.has(dt+team))throw Error("Duplicate date/team: "+dt+" "+team);seen.add(dt+team);const a=num(r[ix.a])??0,b=num(r[ix.b])??0,c=num(r[ix.c])??0,o=num(r[ix.o]),p=num(r[ix.p]),u=num(r[ix.u]),t=num(r[ix.t]),i=num(r[ix.i]);const uplift=a+b+c;const closing=o===null||p===null?null:o+uplift-p;const check=(label:string,actual:number|null,expected:number|null)=>{if(actual!==null&&expected!==null&&Math.abs(actual-expected)>0.011)throw Error(dt+" "+team+": "+label+" mismatch (expected "+expected.toFixed(2)+")");};check("Uplift",u,uplift);check("Total in Hand",t,o===null?null:o+uplift);check("In Hand",i,closing);data.push({report_date:dt,team,model_town:a,new_city:b,haider:c,opening_balance:o,dispersion:p,in_hand:closing,remarks:String(r[ix.r]??"")});}if(!data.length)throw Error("No populated records");if(!window.confirm("Import "+data.length+" records? Existing matching dates and teams will be updated."))return;const token=await fuelAccessToken(base,key);const res=await fetch(base+"/rest/v1/rpc/upload_pump_uplift",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({p_rows:data})});if(!res.ok)throw Error(await res.text());setStatus("Successfully uploaded "+await res.json()+" records. Skipped "+skipped+" blank, current-day or future-date rows.");}catch(e){setStatus(String(e));}finally{setBusy(false);}};
 const teams=["Lahore 1","Lahore 2","Lahore 3","Kasur","Sheikhupura"];const summary=teams.map(team=>{const a=rows.filter(r=>r.team===team);const sum=(k:"model_town"|"new_city"|"haider"|"dispersion")=>a.reduce((n,r)=>n+Number(r[k]??0),0);return {Team:team,"Shell Model Town LHR":sum("model_town"),"NEW CITY Kasur":sum("new_city"),"Haider Sheikhupura":sum("haider"),"Total Uplift":sum("model_town")+sum("new_city")+sum("haider"),"Last Day Carry Forward":a[0]?.opening_balance??"","Total in Hand":a.length&&a[0].opening_balance!=null?Number(a[0].opening_balance)+sum("model_town")+sum("new_city")+sum("haider"):"",Dispersion:a.length&&a.every(r=>r.dispersion!=null)?sum("dispersion"):"","In Hand (Carry Forward)":a[a.length-1]?.in_hand??"","Balance Date":a[a.length-1]?.report_date??""};});const detail=rows.map(r=>({Date:r.report_date,Team:r.team,"Shell Model Town LHR":r.model_town,"NEW CITY Kasur":r.new_city,"Haider Sheikhupura":r.haider,"Total Uplift":Number(r.model_town)+Number(r.new_city)+Number(r.haider),"Last Day Carry Forward":r.opening_balance,"Total in Hand":r.opening_balance==null?null:Number(r.opening_balance)+Number(r.model_town)+Number(r.new_city)+Number(r.haider),Dispersion:r.dispersion,"In Hand (Carry Forward)":r.in_hand,Remarks:r.remarks}));const total=(a:PumpRow[])=>a.reduce((n,r)=>n+Number(r.model_town)+Number(r.new_city)+Number(r.haider),0);
 const dispersion=(a:PumpRow[])=>a.length&&a.every(r=>r.dispersion!=null)?a.reduce((n,r)=>n+Number(r.dispersion),0):null;
 const balance=(a:PumpRow[])=>{const latest=teams.map(t=>a.filter(r=>r.team===t).slice(-1)[0]);const available=latest.filter((r):r is PumpRow=>!!r&&r.in_hand!=null);return available.length?available.reduce((n,r)=>n+Number(r.in_hand),0):null;};
 const balanceCount=teams.filter(t=>rows.filter(r=>r.team===t).slice(-1)[0]?.in_hand!=null).length;
 const monthly=[...new Set(rows.map(r=>r.report_date))].map(d=>{const a=rows.filter(r=>r.report_date===d);return {Date:d,"Reporting Teams":a.length,"Shell Model Town LHR":a.reduce((n,r)=>n+Number(r.model_town),0),"NEW CITY Kasur":a.reduce((n,r)=>n+Number(r.new_city),0),"Haider Sheikhupura":a.reduce((n,r)=>n+Number(r.haider),0),"Total Uplift":total(a),"Last Day Carry Forward":a.length===teams.length&&a.every(r=>r.opening_balance!=null)?a.reduce((n,r)=>n+Number(r.opening_balance),0):null,"Total in Hand":a.length===teams.length&&a.every(r=>r.opening_balance!=null)?total(a)+a.reduce((n,r)=>n+Number(r.opening_balance),0):null,Dispersion:dispersion(a),"In Hand (Carry Forward)":balance(a)};});
 const pumps=(["model_town","new_city","haider"] as const).map((k,i)=>{const v=rows.reduce((n,r)=>n+Number(r[k]),0);return {"Filling Station":["Shell Model Town LHR","NEW CITY Kasur","Haider Sheikhupura"][i],...Object.fromEntries(teams.map(t=>[t,rows.filter(r=>r.team===t).reduce((n,r)=>n+Number(r[k]),0)])),"Total Uplift":v,"Share (%)":total(rows)?Number((100*v/total(rows)).toFixed(1)):0};});
 const table=mode==="monthly"?monthly:mode==="team"?summary:mode==="pump"?pumps:detail;
 const heat=(k:string,v:unknown)=>{if(v==null||v==="")return {backgroundColor:"#f1f5f9",color:"#64748b"};if(typeof v!=="number")return {};if(v<0&&/balance|in hand|carry forward/i.test(k))return {backgroundColor:"#fecaca",color:"#991b1b",fontWeight:800};if(v===0)return {backgroundColor:"#f1f5f9",color:"#475569"};const max=Math.max(1,...table.map(r=>Number((r as Record<string,unknown>)[k])||0));const hue=/total in hand/i.test(k)?265:/in hand/i.test(k)?145:/carry forward|balance/i.test(k)?42:/dispersion/i.test(k)?174:/shell/i.test(k)?215:/new city/i.test(k)?275:/haider/i.test(k)?28:/reporting teams/i.test(k)?160:205;return {backgroundColor:`hsl(${hue} 78% ${94-24*Math.min(1,Math.max(0,v/max))}%)`,color:`hsl(${hue} 75% 20%)`,fontWeight:700};};
 if(upload)return <section className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm"><div className="flex items-center gap-3"><div className="rounded-xl bg-emerald-100 p-3 text-emerald-800"><Fuel className="h-6 w-6"/></div><div><h3 className="text-lg font-black text-emerald-950">Pump Uplift Daily Upload</h3><p className="text-sm text-slate-600">Daily pump uplift, dispersion and in-hand fuel balance</p></div></div><div className="mt-4 flex flex-wrap items-center gap-4 rounded-xl border border-dashed border-emerald-300 bg-emerald-50 p-4"><label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 font-bold text-white shadow-sm hover:bg-emerald-800"><FileSpreadsheet className="h-5 w-5"/>{busy?"Uploading…":"Upload Pump Uplift Excel"}<input className="sr-only" type="file" accept=".xlsx,.xls" disabled={busy} onChange={e=>{const f=e.target.files?.[0];if(f)void send(f);e.target.value="";}}/></label><div className="text-sm text-emerald-950"><div className="font-bold">Uplift Daily.xlsx</div><div>11-column Excel format · Completed days only (through yesterday) · Existing date and team records updated automatically</div></div></div>{status&&<p role="status" className="mt-3 rounded-lg bg-slate-100 p-3 text-sm font-semibold text-slate-800">{status}</p>}<p className="mt-3 text-xs text-slate-500">Central administrator authorization required.</p></section>;
 return <section className="space-y-4 rounded-xl bg-white p-4"><div className="flex flex-wrap gap-3"><div className="flex flex-wrap gap-2">{[["daily","Daily"],["monthly","Monthly"],["team","Team-wise"],["pump","Pump-wise"]].map(([k,label])=><button key={k} onClick={()=>setMode(k)} className={`rounded-lg px-5 py-2 font-bold ${mode===k?"bg-emerald-800 text-white":"border border-emerald-200 bg-white text-emerald-900"}`}>{label}</button>)}</div>{mode==="daily"?<><input className="rounded-lg border p-2" type="date" value={date} onChange={e=>setDate(e.target.value)}/><button className="rounded-lg border px-3" onClick={()=>setDate(pumpDate(new Date(Date.now()-86400000)))}>Yesterday</button></>:<><label className="flex items-center gap-2 font-bold">From Date<input className="rounded-lg border p-2 font-normal" type="date" value={fromDate} max={toDate} onChange={e=>setFromDate(e.target.value)}/></label><label className="flex items-center gap-2 font-bold">To Date<input className="rounded-lg border p-2 font-normal" type="date" value={toDate} min={fromDate} onChange={e=>setToDate(e.target.value)}/></label></>}<ExportButtonComponent data={busy||status||!rows.length?[]:table} filename={`Pump_Uplift_${mode==="daily"?date:fromDate+"_"+toDate}`} label="Export Excel" format="excel" variant="success"/></div>{busy?<p>Loading…</p>:status?<div role="alert" className="rounded-lg bg-red-50 p-4 text-red-900"><p>{status.includes("Failed to fetch")?"Unable to connect to Supabase. Saved records remain in the backend. Check connectivity and retry.":status}</p><button className="mt-2 rounded-lg bg-emerald-800 px-4 py-2 font-bold text-white" onClick={()=>void load()}>Retry Live Data</button></div>:<><div className="grid grid-cols-3 gap-3">{[["Uplift (L)",summary.reduce((n,r)=>n+r["Total Uplift"],0)],["Dispersion (L)",dispersion(rows)],["In Hand (Carry Forward) (L)",balance(rows)]].map(([k,v])=><div key={k} className="rounded-xl border p-4 shadow-sm" style={{background:!rows.length||v==null?"linear-gradient(120deg,#64748b,#334155)":Number(v)<0?"linear-gradient(120deg,#dc2626,#991b1b)":k==="Uplift (L)"?"linear-gradient(120deg,#2563eb,#1e40af)":k==="Dispersion (L)"?"linear-gradient(120deg,#0d9488,#115e59)":"linear-gradient(120deg,#059669,#065f46)",borderColor:"transparent",color:"#fff",boxShadow:"0 5px 14px #0f172a26"}}><div style={{color:"#fff",fontWeight:700,fontSize:15}}>{k}</div><div style={{color:"#fff",WebkitTextFillColor:"#fff",fontSize:36,fontWeight:900}}>{rows.length&&v!=null?Number(v).toLocaleString(undefined,{maximumFractionDigits:2}):"—"}</div>{k==="In Hand (Carry Forward) (L)"&&<div style={{color:"#fff",fontSize:13}}>{balanceCount} / {teams.length} teams with balance{balanceCount<teams.length?" · Partial total":""}</div>}</div>)}</div><div className="overflow-auto"><table className="w-full text-sm"><thead className="bg-emerald-900 text-white"><tr>{Object.keys(table[0]||{}).map(h=><th key={h} className="p-3">{h}</th>)}</tr></thead><tbody>{table.map((r,i)=><tr key={i} className="border-b even:bg-emerald-50">{Object.entries(r).map(([k,v])=><td key={k} style={heat(k,v)} className="p-3 text-center">{v==null||v===""?"—":typeof v==="number"?v.toLocaleString(undefined,{maximumFractionDigits:2}):v}</td>)}</tr>)}</tbody></table></div>{!rows.length&&<p>No uploaded records for this period.</p>}<h3 className="font-bold">Pump-wise Uplift</h3>{["Shell Model Town LHR","NEW CITY Kasur","Haider Sheikhupura"].map(k=><div key={k}>{k}: {summary.reduce((n,r)=>n+Number(r[k as "Shell Model Town LHR"|"NEW CITY Kasur"|"Haider Sheikhupura"]),0).toLocaleString()} L</div>)}</>}</section>;
}
import CurrentFuelAvailability from "./components/CurrentFuelAvailability";
import DGMonthlyInstanceCheck from "./components/DGMonthlyInstanceCheck";
import {fuelAuthenticatedFetch} from "./fuelAuth";
import React, { useState, useMemo, useEffect, Fragment } from "react";
import GridFuelMonthly from "./components/GridFuelMonthly";
import { AlertTriangle, CalendarDays, ChevronDown, ChevronUp, Fuel, Gauge, BarChart3, ShieldCheck, LayoutDashboard, Search, TrendingDown, RefreshCw, FileSpreadsheet } from "lucide-react";
import { ComposedChart, BarChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, LabelList } from "recharts";
import type { SheetPayload } from "./types";
import DGModeMonitoring from "./components/DGModeMonitoring";
import DGAlarmImporter from "./components/DGAlarmImporter";
import PowerDurationDashboard from "./components/PowerDurationDashboard";
import FuelSiteQuery from "./components/FuelSiteQuery";
import FuelReconciliationDashboard from "./components/FuelReconciliationDashboard";
import WeatherRadar from "./components/WeatherRadar";
import RainAlertWidget from "./components/RainAlertWidget";
import { CloudRain, Settings2 } from "lucide-react";

// Fuel-only dashboard, extracted from App.tsx. Shared visual theme is loaded by App.tsx.

function exportToCSV(data: any[], filename: string) {
  if (!data || data.length === 0) {
    alert("No data to export");
    return;
  }
  const headers = Object.keys(data[0]);
  const csvRows = [
    headers.join(","),
    ...data.map((row) =>
      headers
        .map((header) => {
          const value = row[header] ?? "";
          if (typeof value === "string" && (value.includes(",") || value.includes('"') || value.includes("\n"))) {
            return `"${value.replace(/"/g, '""')}"`;
          }
          return value;
        })
        .join(",")
    ),
  ];
  const csvString = csvRows.join("\n");
  const blob = new Blob([csvString], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.setAttribute("href", url);
  link.setAttribute("download", `${filename}_${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function exportToExcel(data: any[], filename: string) {
  if (!data || data.length === 0) {
    alert("No data to export");
    return;
  }
  const headers = Object.keys(data[0]);
  let html = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" 
          xmlns:x="urn:schemas-microsoft-com:office:excel" 
          xmlns="http://www.w3.org/TR/REC-html40">
    <head>
      <meta charset="UTF-8">
      <!--[if gte mso 9]>
      <xml>
        <x:ExcelWorkbook>
          <x:ExcelWorksheets>
            <x:ExcelWorksheet>
              <x:Name>Sheet1</x:Name>
              <x:WorksheetOptions>
                <x:DisplayGridlines/>
              </x:WorksheetOptions>
            </x:ExcelWorksheet>
          </x:ExcelWorksheets>
        </x:ExcelWorkbook>
      </xml>
      <![endif]-->
      <style>
        table { border-collapse: collapse; width: 100%; }
        th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
        th { background-color: #f2f2f2; font-weight: bold; }
        tr:nth-child(even) { background-color: #f9f9f9; }
      </style>
    </head>
    <body>
      <table>
        <thead>
          <tr>
            ${headers.map((h) => `<th>${h}</th>`).join("")}
          </tr>
        </thead>
        <tbody>
          ${data
            .map(
              (row) => `
            <tr>
              ${headers.map((h) => `<td>${row[h] ?? ""}</td>`).join("")}
            </tr>
          `
            )
            .join("")}
        </tbody>
      </table>
    </body>
    </html>
  `;
  const blob = new Blob([html], { type: "application/vnd.ms-excel;charset=utf-8" });
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.setAttribute("href", url);
  link.setAttribute("download", `${filename}_${new Date().toISOString().slice(0, 10)}.xls`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}


function ExportButtonComponent({
  data,
  filename,
  label = "Export",
  format = "excel",
  variant = "primary",
}: {
  data: any[];
  filename: string;
  label?: string;
  format?: "excel" | "csv";
  variant?: "primary" | "secondary" | "danger" | "success";
}) {
  const [isExporting, setIsExporting] = useState(false);

  const handleExport = () => {
    if (!data || data.length === 0) {
      alert("No data available to export");
      return;
    }
    setIsExporting(true);
    try {
      if (format === "csv") {
        exportToCSV(data, filename);
      } else {
        exportToExcel(data, filename);
      }
    } catch (error) {
      console.error("Export failed:", error);
      alert("Failed to export data. Please try again.");
    } finally {
      setIsExporting(false);
    }
  };

  const variantStyles = {
    primary: "bg-cyan-500 hover:bg-cyan-400 text-slate-950",
    secondary: "bg-slate-700 hover:bg-slate-600 text-slate-200",
    danger: "bg-red-500 hover:bg-red-400 text-white",
    success: "bg-emerald-500 hover:bg-emerald-400 text-white",
  };

  return (
    <button
      onClick={handleExport}
      disabled={isExporting || !data || data.length === 0}
      className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium transition-colors ${
        variantStyles[variant]
      } ${isExporting || !data || data.length === 0 ? "opacity-50 cursor-not-allowed" : ""}`}
    >
      {isExporting ? (
        <>
          <RefreshCw className="w-4 h-4 animate-spin" />
          Exporting...
        </>
      ) : (
        <>
          <FileSpreadsheet className="w-4 h-4" />
          {label}
        </>
      )}
    </button>
  );
}


// ============================================================
//  FUEL HISTORY — YEAR-ON-YEAR / WORST SITES / DAILY MONITORING
// ============================================================

function YesterdayFuelPage({rows, deviationData}:{rows:FuelRow[]; deviationData:SheetPayload|null}) {
  const deviationBySite = useMemo(() => new Map(parseDeviationSites(deviationData).map(s => [s.siteId.trim().toUpperCase(),s])),[deviationData]);
  const [gridFilter,setGridFilter]=useState("__all");
  const [search,setSearch]=useState("");
  const [selectedDate,setSelectedDate]=useState(()=>{
    const d=new Date();d.setDate(d.getDate()-1);
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  });
  const localDay=(d:Date)=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  // This tab reads the backend ticket reconciliation view directly.
  const [backendRows,setBackendRows]=useState<any[]>([]);
  const [backendError,setBackendError]=useState("");
  const [backendLoading,setBackendLoading]=useState(false);
  useEffect(()=>{
    let active=true;
    const run=async()=>{
      setBackendLoading(true);
      setBackendError("");
      try {
        const env=(import.meta as any).env || {};
        const base=String(env.VITE_SUPABASE_URL||"").replace(/\/$/,"");
        const key=String(env.VITE_SUPABASE_PUBLISHABLE_KEY||env.VITE_SUPABASE_ANON_KEY||"");
        const raw=sessionStorage.getItem("cell_avb_supabase_session");
        const session=raw?JSON.parse(raw):null;
        if(!base||!key||!session?.access_token)throw new Error("Supabase session unavailable");
        const params=new URLSearchParams({select:"*",fuel_date:`eq.${selectedDate}`,limit:"10000"});
        const response=await fetch(`${base}/rest/v1/v_fuel_ticket_consumption?${params}`,{headers:{apikey:key,Authorization:`Bearer ${session.access_token}`}});
        if(!response.ok)throw new Error(`Fuel reconciliation HTTP ${response.status}`);
        const data=await response.json();
        if(active)setBackendRows(data);
      }catch(e){if(active){setBackendRows([]);setBackendError(e instanceof Error?e.message:String(e));}}
      finally{if(active)setBackendLoading(false);}
    };
    run();
    return()=>{active=false;};
  },[selectedDate]);
  const daily=useMemo(()=>backendRows.map(r=>({
    siteId:String(r.site_id),grid:String(r.grid||""),events:Number(r.fill_events||0),filled:Number(r.fuel_filled_liters||0),
    before:Number(r.before_first_fill_liters||0),after:Number(r.latest_after_fill_liters||0),
    previousDate:r.previous_fuel_date?String(r.previous_fuel_date):"—",
    previousTotal:r.previous_total_liters==null?null:Number(r.previous_total_liters),
    consumption:r.consumption_liters==null?null:Number(r.consumption_liters),
    days:r.elapsed_days==null?null:Number(r.elapsed_days),
    dailyConsumption:r.consumption_per_day_liters==null?null:Number(r.consumption_per_day_liters),
    lastDate:new Date(`${r.fuel_date}T12:00:00`)
  })).sort((a,b)=>b.filled-a.filled),[backendRows]);
  const grids=[...new Set(daily.map(r=>r.grid))].sort();
  const filtered=daily.filter(r=>(gridFilter==="__all"||r.grid===gridFilter)&&(!search||`${r.siteId} ${r.grid}`.toLowerCase().includes(search.toLowerCase())));
  const total=filtered.reduce((n,r)=>n+r.filled,0);
  const known=filtered.filter(r=>r.dailyConsumption!==null);
  const fmt=(n:number|null)=>n===null?"—":n.toLocaleString(undefined,{maximumFractionDigits:2});
  const reconFor = (siteId:string) => {
    const site=deviationBySite.get(siteId.trim().toUpperCase());
    if(!site) return {site:null, ticket:null, status:"Pending Recon", count:0};
    const end=new Date(`${selectedDate}T23:59:59`);
    const dated=site.tickets.map(t=>({ticket:t,date:fuelDate(t.reconDate)}))
      .filter(x=>x.date && x.date.getTime()<=end.getTime())
      .sort((a,b)=>b.date!.getTime()-a.date!.getTime());
    const ticket=dated[0]?.ticket ?? null;
    const isSameDay=dated[0]?.date?.getFullYear()===end.getFullYear() && dated[0]?.date?.getMonth()===end.getMonth() && dated[0]?.date?.getDate()===end.getDate();
    return {site,ticket,status:ticket ? (isSameDay ? ticket.status : `Previous: ${ticket.status}`) : "Pending Recon",count:site.tickets.filter(t=>t.status==="Positive"||t.status==="Negative").length};
  };
  const exportData=filtered.map(r=>({...(() => {const x=reconFor(r.siteId);return {"Recon Date":x.ticket?.reconDate??"","Latest Deviation (L)":x.ticket?.deviation??"","Deviation Status":x.status,"Abnormal Tickets (4)":x.count,"BM (L/hr)":x.site?.benchmark??"",...Object.fromEntries((x.site?.tickets??[]).map((t,i)=>[`Ticket ${i+1} Deviation (L)`,t.deviation??""]))};})(),"Site ID":r.siteId,Grid:r.grid,"Fill Events":r.events,"Fuel Filled L":r.filled,"Before First Fill L":r.before,"Latest After Fill L":r.after,"Previous Ticket Date":r.previousDate,"Previous Total L":r.previousTotal??"","Consumption Since Previous Ticket L":r.consumption??"","Elapsed Days":r.days??"","Consumed Per Day L":r.dailyConsumption??""}));
  return <div className="space-y-4">
    <section className="rounded-xl border border-emerald-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-black text-emerald-950">Yesterday Fuel Filled & Consumption Story</h2><p className="mt-1 text-xs text-slate-600">Default: yesterday (local date) · positive fuel tickets only · one row per site · consumption estimated from previous ticket</p></div>
      <ExportButtonComponent data={exportData} filename={`Yesterday_Fuel_Consumption_${selectedDate}`} label="Export Report" format="excel" variant="success"/></div>
      <div className="mt-4 flex flex-wrap gap-3"><input type="date" value={selectedDate} onChange={e=>setSelectedDate(e.target.value)} className="rounded-lg border border-emerald-200 px-3 py-2 text-sm font-bold"/>
      <select value={grids.includes(gridFilter)?gridFilter:"__all"} onChange={e=>setGridFilter(e.target.value)} className="rounded-lg border border-emerald-200 px-3 py-2 text-sm"><option value="__all">All Grids</option>{grids.map(g=><option key={g} value={g}>{g}</option>)}</select>
      <input type="search" placeholder="Search site / grid" value={search} onChange={e=>setSearch(e.target.value)} className="rounded-lg border border-emerald-200 px-3 py-2 text-sm"/></div>
    </section>
    {backendLoading&&<p className="text-sm text-emerald-800">Loading selected day from Supabase…</p>}
    {backendError&&<p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Unable to load live fueling: {backendError}</p>}
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[
      ["Fueled Sites",fmt(filtered.length),"Unique sites"],
      ["Fuel Filled",`${fmt(total)} L`,"All fill events"],
      ["Refueling Tickets",fmt(filtered.reduce((n,r)=>n+r.events,0)),"Selected date"],
      ["Consumption Available",`${known.length} / ${filtered.length}`,"Sites with prior dated ticket"]
    ].map(([label,value,detail])=><div key={label} className="rounded-xl border border-emerald-200 bg-white p-4"><p className="text-xs font-semibold text-slate-600">{label}</p><p className="mt-2 text-2xl font-black text-emerald-900">{value}</p><p className="text-xs text-slate-500">{detail}</p></div>)}</div>
    <section className="rounded-xl border border-emerald-200 bg-white p-4 shadow-sm"><h3 className="mb-3 font-black text-emerald-950">Site-wise Fueling & Consumption · {selectedDate}</h3>
      <div className="max-h-[650px] overflow-auto"><table className="w-full min-w-[1800px] border-collapse text-sm"><thead className="sticky top-0 bg-[#075B39] text-white"><tr>{["Site ID","Grid","Fill Events","Fuel Filled (L)","Before First Fill (L)","Latest After Fill (L)","Previous Ticket","Previous Total (L)","Consumption (L)","Elapsed Days","Consumed / Day (L)","Recon Date","Latest Deviation (L)","Deviation Status","Abnormal / 4","BM (L/hr)","Ticket 1 (L)","Ticket 2 (L)","Ticket 3 (L)","Ticket 4 (L)"].map(h=><th key={h} className="whitespace-nowrap px-3 py-3 text-right">{h}</th>)}</tr></thead><tbody>{filtered.map(r=>{const x=reconFor(r.siteId);return <tr key={r.siteId} className="border-b border-slate-200 even:bg-emerald-50/50">{[r.siteId,r.grid,r.events,fmt(r.filled),fmt(r.before),fmt(r.after),r.previousDate,fmt(r.previousTotal),fmt(r.consumption),fmt(r.days),fmt(r.dailyConsumption),x.ticket?.reconDate??"—",x.ticket?.deviation==null?"—":fmt(x.ticket.deviation),x.status,x.count,x.site?.benchmark==null?"—":fmt(x.site.benchmark),...[0,1,2,3].map(i=>x.site?.tickets[i]?.deviation==null?"—":fmt(x.site!.tickets[i].deviation!))].map((v,i)=><td key={i} className={`whitespace-nowrap px-3 py-2 text-right ${i===0?"font-black text-emerald-900":""} ${i===12 && x.ticket?.status==="Positive"?"font-bold text-red-700":""} ${i===12 && x.ticket?.status==="Negative"?"font-bold text-amber-700":""}`}>{v}</td>)}</tr>})}</tbody></table>{!filtered.length&&<p className="p-5 text-sm text-amber-800">No positive refueling tickets for the selected date and filters.</p>}</div>
      <p className="text-xs text-slate-600">Reconciliation is matched by Site ID. A previous reconciliation is labeled Previous; Pending Recon means no dated reconciliation on or before the selected day. Historical ticket values are provided for reference, not attributed to the selected day's refill.</p>
      <p className="mt-3 text-xs text-slate-500">Consumption = previous ticket's post-fill total − current day's first before-fill quantity; daily rate = consumption ÷ elapsed days. A negative value indicates an inventory discrepancy or unrecorded addition, not negative physical consumption. Multiple fills on the selected date are summed. This is a ticket-based estimate, not EASS-measured DG consumption.</p>
    </section>
  </div>;
}

type DailyFuelEvent={source_row:number;site_id:string;grid:string;fuel_date:string;refueling_time:string;before_qty:number|null;filled_qty:number|null};
function DailyFuelHistory({site,grid,region}:{site:string;grid:string;region:FuelView}){
  const [from,setFrom]=useState("2025-01-01");
  const [to,setTo]=useState(new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Karachi",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date()));
  const [events,setEvents]=useState<DailyFuelEvent[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [page,setPage]=useState(0);
  useEffect(()=>{
    let active=true;
    setLoading(true);setError("");setEvents([]);setPage(0);
    const load=async()=>{
      try{
        if(!from||!to||from>to)throw Error("Select a valid date range.");
        const env=(import.meta as any).env||{};
        const base=String(env.VITE_SUPABASE_URL||"").replace(/\/$/,"");
        const key=String(env.VITE_SUPABASE_PUBLISHABLE_KEY||env.VITE_SUPABASE_ANON_KEY||"");
        if(!base||!key)throw Error("Supabase configuration unavailable");
        const result:DailyFuelEvent[]=[];
        for(let offset=0;;offset+=1000){
          const p=new URLSearchParams({select:"source_row,site_id,grid,fuel_date,refueling_time,before_qty,filled_qty",order:"fuel_date.desc,source_row.asc",limit:"1000",offset:String(offset)});
          p.append("fuel_date","gte."+from);p.append("fuel_date","lte."+to);
          if(site.trim())p.set("site_id","eq."+site.trim());
          if(grid!=="__all")p.set("grid","eq."+grid);
          const response=await fuelAuthenticatedFetch(base,key,base+"/rest/v1/v_fuel_events?"+p);
          if(!response.ok)throw Error("Fuel history HTTP "+response.status);
          const batch:DailyFuelEvent[]=await response.json();
          if(!active)return;
          result.push(...batch);
          if(batch.length<1000)break;
        }
        if(active)setEvents(result);
      }catch(e){if(active)setError(e instanceof Error?e.message:String(e));}
      finally{if(active)setLoading(false);}
    };
    const timer=window.setTimeout(()=>void load(),300);
    return()=>{active=false;window.clearTimeout(timer);};
  },[from,to,site,grid]);
  const filtered=events.filter(r=>region==="overall"||fuelRegion(r.grid)===region);
  const exported=filtered.map(r=>({"Site ID":r.site_id,Grid:r.grid,"Refueling Date":r.fuel_date,"Refueling Time":r.refueling_time,"Before Fuel (L)":r.before_qty??"","Fuel Filled (L)":r.filled_qty??"","After Fuel (L)":r.before_qty==null||r.filled_qty==null?"":Number(r.before_qty)+Number(r.filled_qty)}));
  const headers=["Site ID","Grid","Refueling Date","Refueling Time","Before Fuel (L)","Fuel Filled (L)","After Fuel (L)"];
  const pageSize=100;
  return <section className="space-y-4 rounded-xl border border-emerald-200 bg-white p-4">
    <div className="flex flex-wrap items-end gap-3"><label className="text-sm font-bold">From Date<input type="date" className="block rounded border p-2" value={from} onChange={e=>setFrom(e.target.value)}/></label><label className="text-sm font-bold">To Date<input type="date" className="block rounded border p-2" value={to} onChange={e=>setTo(e.target.value)}/></label><ExportButtonComponent data={loading||error?[]:exported} filename={`Daily_Fuel_${from}_${to}`} label="Export Excel" format="excel" variant="success"/></div>
    {loading?<p>Loading dated fuel records…</p>:error?<p className="text-red-700">{error}</p>:<>
      <div className="grid grid-cols-3 gap-3">{[["Fueled Sites",new Set(filtered.filter(r=>Number(r.filled_qty)>0).map(r=>r.site_id)).size],["Fuel Filled (L)",filtered.reduce((n,r)=>n+Number(r.filled_qty||0),0).toLocaleString()],["Fueling Records",filtered.length]].map(([label,value])=><div key={label} className="rounded-lg border p-3"><div className="text-xs font-bold">{label}</div><div className="text-2xl font-black text-emerald-900">{value}</div></div>)}</div>
      <div className="max-h-[650px] overflow-auto"><table className="w-full min-w-[850px] text-sm"><thead className="sticky top-0 bg-emerald-900 text-white"><tr>{headers.map(h=><th key={h} className="p-3">{h}</th>)}</tr></thead><tbody>{exported.slice(page*pageSize,(page+1)*pageSize).map((r,i)=><tr key={i} className="border-b even:bg-emerald-50">{Object.values(r).map((v,j)=><td key={j} className="p-2 text-center">{v===""?"—":v}</td>)}</tr>)}</tbody></table></div>
      <div className="flex items-center justify-between"><button disabled={!page} onClick={()=>setPage(p=>p-1)} className="rounded border px-3 py-2 disabled:opacity-40">Previous</button><span>{exported.length? page*pageSize+1:0}–{Math.min((page+1)*pageSize,exported.length)} of {exported.length}</span><button disabled={(page+1)*pageSize>=exported.length} onClick={()=>setPage(p=>p+1)} className="rounded border px-3 py-2 disabled:opacity-40">Next</button></div>
    </>}
  </section>;
}
function MonthlyFuelQueryPage({ payload, ownership, fuelRows, region }: { payload: SheetPayload | null; ownership: SheetPayload | null; fuelRows: FuelRow[]; region:FuelView }) {
  const [historyMode,setHistoryMode]=useState<"monthly"|"daily">("monthly");
  const [site, setSite] = useState("");
  const [grid, setGrid] = useState("__all");
  const [year, setYear] = useState("__all");
  const [month, setMonth] = useState("__all");
  const norm = (v: unknown) => String(v ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const lookup = (r: Record<string, any>, names: string[]) => {
    const entry = Object.entries(r).find(([key]) => names.some(name => norm(key) === norm(name)));
    return entry?.[1] ?? "";
  };
  // Build a reliable Site ID -> Grid lookup from BOTH Sheet1 and Fuel History.
  // Sheet1 column naming differs between workbook versions; Fuel History already
  // has site/grid pairs and is a safe fallback when Sheet1 is incomplete.
  const siteKey = (value: unknown) => {
    const raw = String(value ?? "").trim();
    return raw.match(/\b\d{3,6}\b/)?.[0] || raw.toUpperCase();
  };
  const gridBySite = useMemo(() => {
    const map = new Map<string,string>();
    const add = (id: unknown, gridValue: unknown) => {
      const key = siteKey(id);
      const match = String(gridValue ?? "").toUpperCase().match(/C\s*[-]?\s*[16]\s*0?\d{3,4}/);
      const grid = match ? match[0].replace(/[\s-]/g, "") : String(gridValue ?? "").trim();
      if (key && grid && grid !== "-" && !/unmapped|unassigned/i.test(grid)) map.set(key,grid);
    };
    (ownership?.rows ?? []).forEach((r: Record<string,any>) => {
      const id = lookup(r,["Site ID Name","Site ID","Site","SID","Site_ID_Name","Site ID/Name","Site_ID"]);
      const grid = lookup(r,["Grid","Grid ID","Grid Name","Grid_ID","MS Grid","Grid Code"]);
      add(id,grid);
    });
    // Fuel History is the primary fallback for any sites missing from Sheet1.
    fuelRows.forEach(r => add(r.siteId,r.grid));
    return map;
  },[ownership,fuelRows]);
  const records = useMemo(() => {
    const result: {siteId:string;grid:string;year:number;month:string;filled:number}[] = [];
    (payload?.rows ?? []).forEach((r: Record<string,any>) => {
      const siteId = String(lookup(r,["Site ID Name","Site ID","Site","SID","Site_ID_Name"])).trim();
      if (!siteId || norm(siteId) === "total") return;
      const gridId = String(lookup(r,["Grid","Grid ID"]) || gridBySite.get(siteKey(siteId)) || "").trim();
      // Monthly Fuel History uses a WIDE format: one site per row, Jan-25, Feb-25 ... Oct-26 columns.
      Object.entries(r).forEach(([header,value]) => {
        const match = header.trim().match(/^(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t|tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)[\s._-]*(20\d{2}|\d{2})$/i);
        if (!match) return;
        const monthIndex = FUEL_MONTH_ORDER.findIndex(m => m.toLowerCase() === match[1].slice(0,3).toLowerCase());
        if (monthIndex < 0) return;
        const yearValue = match[2].length === 2 ? 2000 + Number(match[2]) : Number(match[2]);
        const filled = Number(String(value ?? "0").replace(/,/g, ""));
        if (!Number.isFinite(filled)) return;
        result.push({siteId,grid:gridId,year:yearValue,month:FUEL_MONTH_ORDER[monthIndex],filled});
      });
      // Also accept ticket/long-format rows if the source changes later.
      if (!Object.keys(r).some(h => /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[\s._-]*\d{2,4}$/i.test(h.trim()))) {
        const monthRaw = String(lookup(r,["Month"]));
        const yearValue = Number(lookup(r,["Year"])) || Number(monthRaw.match(/20\d{2}/)?.[0] ?? 0);
        const monthName = FUEL_MONTH_ORDER.find(m => monthRaw.toLowerCase().startsWith(m.toLowerCase()));
        const filled = Number(String(lookup(r,["Fuel Quantity Filled","Fuel Filled","Fuel Filled Quantity","Litres","Liters"])).replace(/,/g,""));
        if (monthName && yearValue && Number.isFinite(filled)) result.push({siteId,grid:gridId,year:yearValue,month:monthName,filled});
      }
    });
    return result;
  },[payload,gridBySite]);
  const grids = [...new Set([...records.map(r=>r.grid),...fuelRows.map(r=>r.grid)].filter(Boolean))].sort();
  const years = [...new Set(records.map(r=>r.year))].sort((a,b)=>b-a);
  const filtered = records.filter(r => (!site.trim() || r.siteId.toLowerCase().includes(site.trim().toLowerCase())) && (grid==="__all" || r.grid===grid) && (year==="__all" || String(r.year)===year) && (month==="__all" || r.month===month));
  const summary = [...filtered].sort((a,b)=>Number(a.siteId)-Number(b.siteId) || a.year-b.year || FUEL_MONTH_ORDER.indexOf(a.month)-FUEL_MONTH_ORDER.indexOf(b.month));
  const exported = summary.map(r=>({"Site ID":r.siteId,"Grid":r.grid,"Year":r.year,"Month":r.month,"Fuel Filled (L)":r.filled}));
  return <div className="space-y-4">
    <section className="rounded-xl border border-emerald-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-black text-emerald-950">Fuel History Query</h2><p className="text-xs text-slate-600">Source: Monthly Fuel History · site-wise monthly refueling totals</p></div>{historyMode==="monthly"&&<ExportButtonComponent data={exported} filename="Monthly_Fuel_Query" label="Export Results" format="excel" variant="success"/>}</div>
      <div className="mt-3 flex gap-2">{(["monthly","daily"] as const).map(m=><button key={m} onClick={()=>setHistoryMode(m)} className={`rounded-lg px-4 py-2 font-bold ${historyMode===m?"bg-emerald-800 text-white":"border text-emerald-900"}`}>{m==="monthly"?"Monthly View":"Day-wise View"}</button>)}</div><div className="mt-4 grid gap-3 sm:grid-cols-4">
        <input className="rounded-lg border p-2" placeholder="Search Site ID" value={site} onChange={e=>setSite(e.target.value)}/>
        <select className="rounded-lg border p-2" value={grid} onChange={e=>setGrid(e.target.value)}><option value="__all">All Grids</option>{grids.map(g=><option key={g} value={g}>{g}</option>)}</select>
        <select disabled={historyMode==="daily"} className="rounded-lg border p-2" value={year} onChange={e=>setYear(e.target.value)}><option value="__all">All Years</option>{years.map(y=><option key={y} value={y}>{y}</option>)}</select>
        <select disabled={historyMode==="daily"} className="rounded-lg border p-2" value={month} onChange={e=>setMonth(e.target.value)}><option value="__all">All Months</option>{FUEL_MONTH_ORDER.map(m=><option key={m} value={m}>{m}</option>)}</select>
      </div>
    </section>
    {historyMode==="daily"?<DailyFuelHistory site={site} grid={grid} region={region}/>:!payload ? <div className="rounded-xl border border-amber-300 bg-amber-50 p-5 text-amber-900">Monthly Fuel History is not loaded. Check the Google Sheets connection in App.tsx.</div> : <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">{[["Fueled Sites",new Set(filtered.filter(r=>r.filled>0).map(r=>r.siteId)).size],["Fuel Filled (L)",filtered.reduce((n,r)=>n+r.filled,0).toLocaleString()],["Monthly Records",filtered.length]].map(([label,value])=><div key={String(label)} className="rounded-xl border border-emerald-200 bg-white p-4"><p className="text-xs font-bold text-slate-600">{label}</p><p className="mt-2 text-2xl font-black text-emerald-900">{value}</p></div>)}</div>
      <div className="max-h-[650px] overflow-auto rounded-xl border border-emerald-200 bg-white"><table className="w-full min-w-[750px] text-sm"><thead className="sticky top-0 bg-[#075B39] text-white"><tr>{["Site ID","Grid","Year","Month","Fuel Filled (L)"].map(h=><th key={h} className="px-3 py-3 text-center">{h}</th>)}</tr></thead><tbody>{summary.map(r=><tr key={`${r.siteId}-${r.year}-${r.month}`} className="border-b even:bg-emerald-50/40"><td className="px-3 py-2 text-center font-bold">{r.siteId}</td><td className="px-3 py-2 text-center">{r.grid||"-"}</td><td className="px-3 py-2 text-center">{r.year}</td><td className="px-3 py-2 text-center">{r.month}</td><td className="px-3 py-2 text-center font-bold">{r.filled.toLocaleString()}</td></tr>)}</tbody></table>{!summary.length&&<p className="p-5 text-sm text-slate-600">No monthly fuel records match the filters. Check that the sheet headers use Jan-25, Feb-25, etc.</p>}</div>
    </>}
  </div>;
}

type FuelSubTab = "pumpUplift" | "dispersion" | "summary" | "yoy" | "currentMonth" | "monthlyQuery" | "deviation" | "tprime" | "yesterday" | "weather" | "dg" | "alarmUpload" | "powerDuration" | "siteQuery" | "reconciliation" | "fuelAvailability";
type FuelView = "overall" | "C-1" | "C-6";

type FuelRow = {
  siteId: string;
  grid: string;
  month: string;
  refuelingTime: string;
  beforeQty: number;
  filledQty: number;
  year: number;
  date: Date | null;
};

const FUEL_MONTH_ORDER = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

// Google Fuel History uses both "Sep" and "Sept". Normalize before ALL calculations.
function fuelMonthLabel(raw: any): string {
  const token = String(raw ?? "").trim().split("-")[0].trim().toLowerCase();
  if (!token) return "";
  const i = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"].findIndex(m => token.startsWith(m));
  return i >= 0 ? FUEL_MONTH_ORDER[i] : "";
}

function fuelNumber(value: any): number {
  const n = Number(String(value ?? "").replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : 0;
}

function fuelRegion(grid: string): "C-1" | "C-6" | "Other" {
  const g = String(grid ?? "").trim().toUpperCase().replace(/[\s_-]/g, "");
  if (/^C1\d{3}$/.test(g)) return "C-1";
  if (/^C6\d{3}$/.test(g)) return "C-6";
  return "Other";
}

function fuelDate(value: any): Date | null {
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value : null;
  const raw = String(value ?? "").trim();
  if (!raw) return null;

  // Google Sheets can provide DD/MM/YYYY HH:mm:ss, a comma before time,
  // 12-hour AM/PM timestamps, ISO timestamps, or numeric spreadsheet serials.
  if (/^\d{5}(?:\.\d+)?$/.test(raw)) {
    const serial = Number(raw);
    const d = new Date(Date.UTC(1899, 11, 30) + serial * 86400000);
    return Number.isFinite(d.getTime()) ? new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()) : null;
  }
  const cleaned = raw.replace(/,\s*(?=\d{1,2}:\d{2})/, " ").replace(/\s+/g, " ").trim();
  // Accept Google Sheets text dates such as 04-Oct-2026, 4 Oct 2026,
  // and DD/MM/YYYY with a comma or 12-hour timestamp.
  const named = cleaned.match(/^(\d{1,2})[- /]([A-Za-z]{3,9})[- /](\d{2,4})(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?$/i);
  if (named) {
    const monthIndex = FUEL_MONTH_ORDER.findIndex(m => named[2].toLowerCase().startsWith(m.toLowerCase()));
    if (monthIndex >= 0) {
      const year = Number(named[3].length === 2 ? `20${named[3]}` : named[3]);
      let hour = Number(named[4] || 0);
      const ampm = (named[7] || "").toUpperCase();
      if (ampm) hour = hour % 12 + (ampm === "PM" ? 12 : 0);
      const d = new Date(year, monthIndex, Number(named[1]), hour, Number(named[5] || 0), Number(named[6] || 0));
      return d.getFullYear() === year && d.getMonth() === monthIndex && d.getDate() === Number(named[1]) ? d : null;
    }
  }
  const dayFirst = cleaned.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?\s*(AM|PM)?)?$/i);
  const isoLocal = cleaned.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{1,2})(?::(\d{1,2})(?:\.\d+)?)?\s*(AM|PM)?)?$/i);
  const m = dayFirst || isoLocal;
  if (m) {
    const year = Number(dayFirst ? (m[3].length === 2 ? `20${m[3]}` : m[3]) : m[1]);
    // DD/MM is default; when the first component exceeds 12 it is unambiguous.
    // Explicit MM/DD values must be normalized in the source to avoid ambiguity.
    const month = Number(m[2]) - 1;
    const day = Number(dayFirst ? m[1] : m[3]);
    let hour = Number(m[4] ?? 0);
    const minute = Number(m[5] ?? 0);
    const second = Number(m[6] ?? 0);
    const meridiem = (m[7] || "").toUpperCase();
    if (meridiem) {
      if (hour < 1 || hour > 12) return null;
      hour = (hour % 12) + (meridiem === "PM" ? 12 : 0);
    }
    const d = new Date(year, month, day, hour, minute, second);
    return d.getFullYear() === year && d.getMonth() === month && d.getDate() === day &&
      d.getHours() === hour && d.getMinutes() === minute && d.getSeconds() === second ? d : null;
  }
  // ISO 8601 timestamps with an explicit timezone offset or Z.
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(cleaned) && /(?:Z|[+-]\d{2}:?\d{2})$/i.test(cleaned)) {
    const d = new Date(cleaned);
    return Number.isFinite(d.getTime()) ? d : null;
  }
  return null;
}

function parseFuelRows(data: SheetPayload | null): FuelRow[] {
  if (!data?.rows?.length) return [];
  return data.rows.map((row: Record<string, any>) => {
    const siteId = String(row["Site ID Name"] ?? row["Site ID"] ?? row["Site"] ?? "").trim();
    const grid = String(row["Grid"] ?? "").trim();
    const rawMonth = String(row["Month"] ?? row["Month_1"] ?? row["Month 2"] ?? "").trim();
    const month = fuelMonthLabel(rawMonth) || fuelMonthLabel(row["Month_1"]) || fuelMonthLabel(row["Month 2"]);
    const refuelingTime = String(row["Refueling Time"] ?? row["Refilling Time"] ?? "").trim();
    const yearFromCol = fuelNumber(row["Year"]);
    const yearFromMonth = rawMonth.match(/-(\d{2,4})$/);
    const parsedDate = fuelDate(refuelingTime);
    const year = yearFromCol || (yearFromMonth ? Number(yearFromMonth[1].length === 2 ? `20${yearFromMonth[1]}` : yearFromMonth[1]) : 0) || parsedDate?.getFullYear() || 0;
    return {
      siteId,
      grid,
      month: month || (parsedDate ? FUEL_MONTH_ORDER[parsedDate.getMonth()] : ""),
      refuelingTime,
      beforeQty: fuelNumber(row["Before Filling Fuel Quantity"]),
      filledQty: fuelNumber(row["Fuel Quantity Filled"]),
      year,
      date: parsedDate,
    };
  }).filter(r => r.filledQty >= 0 && r.year > 0);
}

// Ticket-to-ticket Fueler vs EASS reconciliation (live "Deviation Fuel" sheet).
type FuelDeviationTicket = {
  reconDate: string; lfd: string; fuelToRecon: number | null; beforeFuel: number | null;
  fueler: number | null; hours: number | null; eass: number | null;
  deviation: number | null; status: "Positive" | "Negative" | "Normal" | "Missing";
};
type FuelDeviationSite = {
  siteId: string; grid: string; region: string; revenue: string; hubType: string;
  owner: string; gtl: string; lead: string; rating: string; benchmark: number | null;
  tickets: FuelDeviationTicket[]; positiveLitres: number; negativeLitres: number;
  positiveCount: number; netDeviation: number; latestStatus: FuelDeviationTicket["status"];
};
const deviationNumeric = (value: unknown): number | null => {
  const raw = String(value ?? "").replace(/,/g, "").trim();
  if (!raw || raw === "-" || raw.toLowerCase() === "n/a") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
};
const deviationStatus = (value: number | null): FuelDeviationTicket["status"] =>
  value === null ? "Missing" : value > 10 ? "Positive" : value < -20 ? "Negative" : "Normal";

function parseDeviationSites(payload: SheetPayload | null): FuelDeviationSite[] {
  if (!payload?.rows?.length) return [];
  return payload.rows.map((row: Record<string, any>) => {
    const values = Object.values(row);
    // Sheets containing repeated header labels may be returned as indexed or suffixed keys.
    // When all 72 source columns survive, use the stable Google Sheet column positions.
    const complete = values.length >= 72;
    const get = (index: number, ...names: string[]) => {
      if (complete) return values[index];
      for (const name of names) if (Object.prototype.hasOwnProperty.call(row, name)) return row[name];
      return undefined;
    };
    const groups = [
      [34,35,36,37,38,39,40,41],
      [43,44,45,46,47,48,49,50],
      [52,53,54,55,56,57,58,59],
      [61,62,63,64,65,66,67,68],
    ];
    const tickets: FuelDeviationTicket[] = groups.map((idx, i) => {
      const suffix = i === 0 ? "" : `_${i}`;
      const alt = i === 0 ? "" : `_${i+1}`;
      const read = (offset: number, key: string) => get(idx[offset], `${key}${suffix}`, `${key}${alt}`, `${key} ${i+1}`);
      const fueler = deviationNumeric(read(4, "Fuel Consumed as per Fueler"));
      const eass = deviationNumeric(read(6, "Fuel consumed as per EASS"));
      const rawDev = deviationNumeric(read(7, "Deviaiton"));
      const dev = rawDev ?? (fueler !== null && eass !== null ? fueler - eass : null);
      return {
        reconDate: String(read(0, "Fuel Recon Date") ?? "-").trim(),
        lfd: String(read(1, i === 0 ? "LFD" : `${i+1}${i===1?"nd":i===2?"rd":"th"} LFD`) ?? "-").trim(),
        fuelToRecon: deviationNumeric(read(2, "Fuel to Recon")),
        beforeFuel: deviationNumeric(read(3, "Before Fuel")),
        fueler, hours: deviationNumeric(read(5, "EASS DG running")), eass,
        deviation: dev, status: deviationStatus(dev),
      };
    });
    const siteId = String(get(0, "SITE ID", "Site ID") ?? "").trim();
    const grid = String(get(26, "Grid") ?? "").trim().toUpperCase();
    const positive = tickets.filter(t => t.status === "Positive");
    const negative = tickets.filter(t => t.status === "Negative");
    return {
      siteId, grid,
      hubType: String(get(24, "HUB/Single", "Hub/Single") ?? "").trim(),
      region: String(get(6, "Sub-Region") ?? "").trim(),
      revenue: String(get(1, "Revenue Category") ?? "").trim(),
      owner: String(get(15, "Cluster Owner") ?? "").trim(),
      gtl: String(get(16, "MS GTL") ?? "").trim(),
      lead: String(get(17, "Zone Lead") ?? "").trim(),
      rating: String(get(13, "DG Rating") ?? "").trim(),
      benchmark: deviationNumeric(get(27, "BM")), tickets,
      positiveLitres: positive.reduce((sum,t) => sum + (t.deviation ?? 0),0),
      negativeLitres: negative.reduce((sum,t) => sum + (t.deviation ?? 0),0),
      positiveCount: positive.length,
      netDeviation: tickets.reduce((sum,t) => sum + (t.deviation ?? 0),0),
      latestStatus: tickets[0].status,
    };
  }).filter(s => s.siteId && s.grid);
}

function FuelDeviationPage({ payload, region, onRegionChange }: { payload: SheetPayload | null; region: FuelView; onRegionChange: (next: FuelView) => void }) {
  const sites = useMemo(() => parseDeviationSites(payload), [payload]);
  const [grid, setGrid] = useState("__all");
  const [category, setCategory] = useState("__all");
  const [owner, setOwner] = useState("__all");
  const [query, setQuery] = useState("");
  const [siteQuery, setSiteQuery] = useState("");
  const [deviationMode, setDeviationMode] = useState<"positive" | "negative">("positive");
  const [worstLimit, setWorstLimit] = useState(20);
  const [expandedGrid, setExpandedGrid] = useState<string | null>(null);
  const [expandedOwner, setExpandedOwner] = useState<string | null>(null);
  const [ticketView, setTicketView] = useState<"all" | "latest">("all");
  const [fuelMonthFilter, setFuelMonthFilter] = useState<"oct26" | "all">("oct26");
  const isOct26 = (raw: string) => {
    const d = fuelDate(raw);
    return !!d && d.getFullYear() === 2026 && d.getMonth() === 9;
  };
  const fmt = (n: number) => n.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});
  const scoped = useMemo(() => sites.filter(s => region === "overall" || fuelRegion(s.grid) === region),[sites,region]);
  const gridList = useMemo(() => [...new Set(scoped.map(s => s.grid))].sort(), [scoped]);
  const categories = useMemo(() => [...new Set(scoped.map(s => s.revenue))].filter(Boolean).sort(),[scoped]);
  const owners = useMemo(() => [...new Set(scoped.map(s => s.owner))].filter(Boolean).sort(),[scoped]);
  const base = useMemo(() => scoped.filter(s => (fuelMonthFilter === "all" || s.tickets.some(t => isOct26(t.lfd))) && (grid === "__all" || s.grid === grid) && (category === "__all" || s.revenue === category) && (owner === "__all" || s.owner === owner) && (!query || [s.siteId,s.grid,s.owner,s.gtl,s.lead].some(v=>v.toLowerCase().includes(query.toLowerCase())))),[scoped,grid,category,owner,query,fuelMonthFilter]);
  // One selected ticket window drives every summary, ranking, table and export.
  const selectedTickets = (s: FuelDeviationSite) => {
    const eligible = fuelMonthFilter === "oct26"
      ? s.tickets.filter(t => isOct26(t.lfd) && isOct26(t.reconDate))
      : s.tickets;
    return ticketView === "latest" ? eligible.slice(0, 1) : eligible;
  };
  const posCount = (s: FuelDeviationSite) => selectedTickets(s).filter(t => t.status === "Positive").length;
  const negCount = (s: FuelDeviationSite) => selectedTickets(s).filter(t => t.status === "Negative").length;
  const posLitres = (s: FuelDeviationSite) => selectedTickets(s).reduce((n,t)=>n+(t.status === "Positive" ? t.deviation ?? 0 : 0),0);
  const negLitres = (s: FuelDeviationSite) => selectedTickets(s).reduce((n,t)=>n+(t.status === "Negative" ? Math.abs(t.deviation ?? 0) : 0),0);
  const positiveOf = posLitres;
  const grossPositive = base.reduce((sum,s)=>sum+posLitres(s),0);
  const latestPositive = base.reduce((sum,s) => sum + (selectedTickets(s)[0]?.status === "Positive" ? selectedTickets(s)[0]?.deviation ?? 0 : 0),0);
  const latestPositiveSites = base.filter(s => selectedTickets(s)[0]?.status === "Positive").length;
  const historicalPositiveSites = base.filter(s => posCount(s)>0).length;
  const recurring = base.filter(s => posCount(s)>=2).length;
  const worst = [...base].filter(s=>posLitres(s)>0).sort((a,b)=>posLitres(b)-posLitres(a)).slice(0,worstLimit);
  const grids = gridList.map(g => {
    const rows = base.filter(s=>s.grid===g);
    return {grid:g, sites:rows.length, positiveSites:rows.filter(s=>posCount(s)>0).length,
      latestSites:rows.filter(s=>s.latestStatus==="Positive").length,
      positiveLitres:rows.reduce((sum,s)=>sum+posLitres(s),0),
      chartLitres:rows.reduce((sum,s)=>sum+positiveOf(s),0),
      latestLitres:rows.reduce((sum,s)=>sum+(s.latestStatus==="Positive" ? s.tickets[0].deviation ?? 0:0),0)};
  }).filter(g=>g.sites).sort((a,b)=>b.positiveLitres-a.positiveLitres);
  // Regional management snapshot uses the same filtered grid calculations as Grid Summary.
  const regionalOverview = (["C-1", "C-6"] as const).map(r => {
    const regionGrids = grids.filter(g => fuelRegion(g.grid) === r);
    const worstGrid = regionGrids[0]; // grids are already sorted by gross positive liters
    return {
      region: r,
      sites: regionGrids.reduce((n,g)=>n+g.sites,0),
      gross: regionGrids.reduce((n,g)=>n+g.positiveLitres,0),
      latest: regionGrids.reduce((n,g)=>n+g.latestLitres,0),
      affected: regionGrids.reduce((n,g)=>n+g.positiveSites,0),
      worstGrid,
    };
  });
  // Advisory-only audit triage. Historical deviation is not a fuel-level measurement.
  // Never automatically stop an approved refill or essential DG supply on this basis.
  const fuelAuditRecommendations = useMemo(() => base.map(s => {
    const valid = s.tickets.filter(t => t.deviation !== null);
    const latest = s.tickets[0];
    const priorPositive = s.tickets.slice(1).filter(t => t.status === "Positive").length;
    const latestPositive = latest.status === "Positive";
    const recurringPositive = posCount(s) >= 2;
    const elevated = latestPositive && recurringPositive;
    const historical = !latestPositive && priorPositive >= 2;
    const priority = elevated ? 0 : latestPositive ? 1 : historical ? 2 : 3;
    const recommendation = elevated ? "Verify before next routine refill" : latestPositive ? "Check latest ticket before refill" : historical ? "Monitor; review earlier tickets" : "Routine refueling policy";
    const reason = elevated ? `Latest +ive ticket; ${posCount(s)}/4 tickets positive` : latestPositive ? "Latest ticket exceeds +10 L" : historical ? `${priorPositive} earlier positive tickets; latest not positive` : "No current positive-deviation trigger";
    return {site:s, validCount:valid.length, priority, recommendation, reason};
  }).sort((a,b)=>a.priority-b.priority || b.site.positiveLitres-a.site.positiveLitres),[base]);
  const hubCategories = ["PTN Node", "Critical Hub (10 ++)", "Major Hub(5~10)", "Minor Hub (1~4)", "Single"];
  const normalizeHub = (raw: string) => {
    const name = raw.toLowerCase().replace(/\s+/g, " ").trim();
    if (name.includes("ptn")) return "PTN Node";
    if (name.includes("critical")) return "Critical Hub (10 ++)";
    if (name.includes("major")) return "Major Hub(5~10)";
    if (name.includes("minor")) return "Minor Hub (1~4)";
    if (name.includes("single")) return "Single";
    return "Unclassified";
  };
  const hubSummary = [...hubCategories, "Unclassified"].map(hub => {
    const rows = base.filter(s => normalizeHub(s.hubType) === hub);
    return {hub, sites:rows.length, affected:rows.filter(s=>posCount(s)>0).length,
      latestSites:rows.filter(s=>s.latestStatus==="Positive").length,
      recurring:rows.filter(s=>posCount(s)>=2).length,
      gross:rows.reduce((sum,s)=>sum+posLitres(s),0),
      latest:rows.reduce((sum,s)=>sum+(s.latestStatus==="Positive"?(s.tickets[0].deviation??0):0),0),
      lowPriority: hub !== "PTN Node" && hub !== "Critical Hub (10 ++)",
    };
  }).filter(r=>r.sites>0).sort((a,b)=>b.gross-a.gross);
  const worstHub = hubSummary[0];
  const [hubFocus,setHubFocus] = useState("__all");
  const auditByHub = fuelAuditRecommendations.filter(r=>hubFocus==="__all" || normalizeHub(r.site.hubType)===hubFocus);
  const verificationCount = fuelAuditRecommendations.filter(r=>r.priority <= 1).length;
  const [auditShowAll,setAuditShowAll] = useState(false);
  const exportRows = base.map(s=>({"Site ID":s.siteId,Grid:s.grid,"Revenue Category":s.revenue,"Cluster Owner":s.owner,"MS GTL":s.gtl,"Zone Lead":s.lead,"DG Rating":s.rating,"HUB/Single":s.hubType,"BM":s.benchmark,
    ...Object.fromEntries(s.tickets.flatMap((t,i)=>[[`Ticket ${i+1} LFD`,t.lfd],[`Ticket ${i+1} Recon Date`,t.reconDate],[`Ticket ${i+1} Fueler L`,t.fueler],[`Ticket ${i+1} EASS L`,t.eass],[`Ticket ${i+1} Deviation L`,t.deviation],[`Ticket ${i+1} Status`,t.status]])),
    "Gross Positive L":posLitres(s),"Gross Negative L":s.negativeLitres,"Net Deviation L":s.netDeviation,"Positive Ticket Count":posCount(s),"Latest Status":s.latestStatus}));
  // Site query always searches the full live Deviation Fuel payload, regardless of page filters.
  const siteQueryMatches = useMemo(() => {
    const id = siteQuery.trim().toLowerCase();
    return id ? sites.filter(s => s.siteId.toLowerCase() === id) : [];
  }, [sites, siteQuery]);
  const siteQueryExport = useMemo(() => siteQueryMatches.flatMap(s => s.tickets.map((t,i) => ({
    "Site ID":s.siteId, "Grid":s.grid, "Sub-Region":s.region, "Revenue Category":s.revenue,
    "Cluster Owner":s.owner, "MS GTL":s.gtl, "Zone Lead":s.lead, "DG Rating":s.rating,
    "Hub Category":s.hubType, "Benchmark":s.benchmark ?? "", "Ticket":i+1,
    "Fuel Recon Date":t.reconDate, "Last Fueling Date":t.lfd,
    "Fuel to Reconcile (L)":t.fuelToRecon ?? "", "Before Fuel (L)":t.beforeFuel ?? "",
    "Fueler Consumption (L)":t.fueler ?? "", "EASS DG Running (Hrs)":t.hours ?? "",
    "EASS Consumption (L)":t.eass ?? "", "Deviation (L)":t.deviation ?? "", "Status":t.status,
  }))), [siteQueryMatches]);
  const selectClass = "h-11 w-full min-w-0 rounded-xl border border-emerald-200 bg-white/90 px-3 text-[14px] font-semibold text-slate-800 shadow-sm outline-none transition-all duration-200 focus:border-emerald-600 focus:bg-white focus:ring-2 focus:ring-emerald-200";
  const headClass = "sticky top-0 z-10 whitespace-nowrap bg-[#075B39] px-4 py-3 text-left text-[13px] font-bold tracking-[0.01em] text-white";
  const numberHead = headClass + " text-right";
  const cellClass = "whitespace-nowrap px-4 py-3 text-[14px] font-medium text-slate-800";
  const numClass = cellClass + " text-right tabular-nums";
  const statusBadge = (status: FuelDeviationTicket["status"]) => <span className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold ${status==="Positive"?"bg-red-50 text-red-700":status==="Negative"?"bg-slate-100 text-slate-700":status==="Normal"?"bg-emerald-50 text-emerald-700":"bg-slate-100 text-slate-500"}`}>{status==="Missing"?"N/A":status}</span>;
  const renderSiteTable = (rows: FuelDeviationSite[], showGrid: boolean) => <div className="max-w-full overflow-x-auto rounded-md border border-slate-200"><table className="w-full min-w-[1250px] border-separate border-spacing-0 text-[13px]"><thead><tr>
    <th className={headClass}>Site ID</th>{showGrid&&<th className={headClass}>Grid</th>}<th className={headClass}>Revenue</th><th className={headClass}>CO</th>
    <th className={headClass}>Latest Fuel Date</th><th className={numberHead}>Latest (L)</th><th className={numberHead}>2nd (L)</th><th className={numberHead}>3rd (L)</th><th className={numberHead}>4th (L)</th><th className={numberHead}>Gross +ive (L)</th><th className={numberHead}>+ive Tickets</th><th className={headClass}>Latest Remarks</th>
  </tr></thead><tbody>{rows.map(s=><tr key={`${s.grid}-${s.siteId}`} className="border-b border-slate-100 even:bg-[#f8faf9] hover:bg-emerald-50/80 transition-colors">
    <td className={cellClass+" font-bold text-slate-900"}>{s.siteId}</td>{showGrid&&<td className={cellClass}>{s.grid}</td>}<td className={cellClass}>{s.revenue||"—"}</td><td className={cellClass}>{s.owner||"—"}</td>
    <td className={cellClass+" font-medium"}>{s.tickets[0].reconDate && s.tickets[0].reconDate!=="-" ? s.tickets[0].reconDate : "—"}</td>
    {s.tickets.map((t,i)=><td key={i} className={`${numClass} ${t.status==="Positive"?"font-bold text-red-700":""}`}><div>{(ticketView==="latest" && i>0)||t.deviation===null?"—":fmt(t.deviation)}</div><div className="mt-0.5 text-[11px] font-normal text-slate-500" title={`Fuel reconciliation date · LFD: ${t.lfd}`}>{t.reconDate && t.reconDate!=="-" ? t.reconDate : "No date"}</div></td>)}
    <td className={numClass+" font-bold text-red-700"}>{fmt(posLitres(s))}</td><td className={numClass+" font-semibold"}>{posCount(s)}</td><td className={cellClass}>{statusBadge(s.latestStatus)}</td>
  </tr>)}</tbody></table>{!rows.length&&<div className="p-4 text-sm text-slate-500">No sites match the selected filters.</div>}</div>;
  if (!payload) return <div className="rounded-lg border border-amber-200 bg-amber-50 p-5 text-amber-900">Deviation Fuel tab could not be loaded. Confirm the tab is named <b>Deviation Fuel</b> in the October Google Sheet.</div>;
  if (!sites.length) return <div className="rounded-lg border border-amber-200 bg-amber-50 p-5 text-amber-900">No valid site records found in Deviation Fuel. Verify SITE ID, Grid and ticket columns.</div>;
  // Negative deviation is presented as a positive magnitude for ranking, while
  // individual ticket values retain their original negative sign.
  const negativeMagnitude = (s: FuelDeviationSite) => Math.abs(s.negativeLitres);
  const latestNegative = (s: FuelDeviationSite) => s.tickets[0]?.status === "Negative" ? Math.abs(s.tickets[0].deviation ?? 0) : 0;
  const negativeCount = (s: FuelDeviationSite) => s.tickets.filter(t => t.status === "Negative").length;
  const negativeGross = base.reduce((n,s) => n + negLitres(s), 0);
  const negativeLatestGross = base.reduce((n,s) => n + latestNegative(s), 0);
  const negativeAffected = base.filter(s => negCount(s)>0).length;
  const negativeRecurring = base.filter(s => negCount(s)>=2).length;
  const negativeGrids = gridList.map(g => {
    const group = base.filter(s=>s.grid===g);
    return {grid:g,sites:group.length,affected:group.filter(s=>negCount(s)>0).length,
      latestSites:group.filter(s=>s.latestStatus==="Negative").length,
      gross:group.reduce((n,s)=>n+negLitres(s),0),
      latest:group.reduce((n,s)=>n+latestNegative(s),0),
      chartLitres:group.reduce((n,s)=>n+(ticketView==="latest"?latestNegative(s):negLitres(s)),0)};
  }).filter(g=>g.sites).sort((a,b)=>b.gross-a.gross);
  const negativeWorst = [...base].filter(s=>negLitres(s)>0).sort((a,b)=>negativeMagnitude(b)-negativeMagnitude(a)).slice(0,worstLimit);
  // Recurring-site exports use the same >+10 L / <-20 L exception rules as the KPI cards.
  // Include only sites with at least two qualifying tickets, independent of latest status.
  const recurringSiteExport = (mode: "positive" | "negative") => {
    const isNegative = mode === "negative";
    return base.filter(s => isNegative ? negCount(s) >= 2 : posCount(s) >= 2)
      .sort((a,b) => isNegative ? negativeMagnitude(b)-negativeMagnitude(a) : b.positiveLitres-a.positiveLitres)
      .map(s => ({
        "Site ID":s.siteId,"Grid":s.grid,"Sub-Region":s.region,"Revenue Category":s.revenue,
        "Cluster Owner":s.owner,"MS GTL":s.gtl,"Zone Lead":s.lead,
        "DG Rating":s.rating,"Hub Category":s.hubType,"BM":s.benchmark,
        "Recurring Tickets":isNegative ? negCount(s) : posCount(s),
        "Gross Positive (L)":posLitres(s),
        "Gross Negative Magnitude (L)":negLitres(s),
        "Net Deviation (L)":s.netDeviation,"Latest Ticket Status":s.latestStatus,
        ...Object.fromEntries(s.tickets.flatMap((t,i) => [
          [`Ticket ${i+1} Recon Date`,t.reconDate],[`Ticket ${i+1} LFD`,t.lfd],
          [`Ticket ${i+1} Fueler (L)`,t.fueler],[`Ticket ${i+1} DG Hours`,t.hours],
          [`Ticket ${i+1} EASS (L)`,t.eass],[`Ticket ${i+1} Deviation (L)`,t.deviation],
          [`Ticket ${i+1} Status`,t.status]
        ]))
      }));
  };
  const negativeExport = base.map(s=>({"Site ID":s.siteId,Grid:s.grid,"Revenue Category":s.revenue,"Cluster Owner":s.owner,"MS GTL":s.gtl,"Zone Lead":s.lead,
    "Latest Ticket Deviation L":s.tickets[0]?.deviation ?? "", "Latest Ticket Status":s.latestStatus,
    "Negative Tickets":negCount(s),"Gross Negative L (signed)":s.negativeLitres,"Gross Negative Magnitude L":negLitres(s),
    ...Object.fromEntries(s.tickets.flatMap((t,i)=>[[`Ticket ${i+1} Date`,t.reconDate],[`Ticket ${i+1} Deviation L`,t.deviation ?? ""],[`Ticket ${i+1} Status`,t.status]]))}));
  const modeSwitcher = <div className="flex flex-wrap gap-2 rounded-xl border border-blue-200 bg-blue-50 p-2">
    <button type="button" onClick={()=>{setDeviationMode("positive");setExpandedGrid(null);}} className={`rounded-lg px-5 py-2.5 text-sm font-extrabold ${deviationMode==="positive"?"bg-blue-800 text-white shadow":"bg-white text-blue-900"}`}>Positive Variance</button>
    <button type="button" onClick={()=>{setDeviationMode("negative");setExpandedGrid(null);}} className={`rounded-lg px-5 py-2.5 text-sm font-extrabold ${deviationMode==="negative"?"bg-blue-800 text-white shadow":"bg-white text-blue-900"}`}>Negative Variance</button>
  </div>;
  const negativeTable = (list: FuelDeviationSite[], showGrid=true) => <div className="max-w-full overflow-x-auto rounded-lg border border-slate-300"><table className="w-full min-w-[1150px] border-collapse text-sm"><thead><tr>
    {(["Site ID",...(showGrid?["Grid"]:[]),"Revenue","CO","Latest Date","Latest (L)","2nd (L)","3rd (L)","4th (L)","Gross Negative (L)","Negative Tickets","Latest Status"] as string[]).map(h=><th key={h} className="border border-blue-700 bg-blue-900 px-3 py-3 text-center align-middle font-bold text-white">{h}</th>)}
    </tr></thead><tbody>{list.map(s=><tr key={`${s.grid}-${s.siteId}`} className="border-b border-slate-100 even:bg-blue-50/40">
      <td className="border border-slate-300 px-3 py-3 text-center align-middle font-bold text-blue-900">{s.siteId}</td>{showGrid&&<td className="border border-slate-300 px-3 py-3 text-center align-middle">{s.grid}</td>}<td className="border border-slate-300 px-3 py-3 text-center align-middle">{s.revenue||"—"}</td><td className="border border-slate-300 px-3 py-3 text-center align-middle">{s.owner||"—"}</td>
      <td className="border border-slate-300 px-3 py-3 text-center align-middle">{s.tickets[0]?.reconDate||"—"}</td>{s.tickets.map((t,i)=><td key={i} className={`border border-slate-300 px-3 py-3 text-center align-middle font-semibold tabular-nums ${t.status==="Negative"?"text-amber-800":"text-slate-700"}`}>{(ticketView==="latest" && i>0)||t.deviation===null?"—":fmt(t.deviation)}</td>)}
      <td className="border border-slate-300 px-3 py-3 text-center align-middle text-center font-extrabold text-amber-800">{fmt(negLitres(s))}</td><td className="border border-slate-300 px-3 py-3 text-center align-middle text-center font-bold">{negCount(s)}</td><td className="border border-slate-300 px-3 py-3 text-center align-middle">{statusBadge(s.latestStatus)}</td>
    </tr>)}</tbody></table>{!list.length&&<p className="p-4 text-sm text-slate-500">No negative-deviation sites found.</p>}</div>;
  // CO accountability: calculate exceptions from all four tickets without netting opposite signs.
  // The table is shared by Positive and Negative Variance views.
  const coGroups = [...new Set(base.map(s => s.owner.trim() || "Unassigned"))].map(name => {
    const group = base.filter(s => (s.owner.trim() || "Unassigned") === name);
    const negative = deviationMode === "negative";
    const amount = (s: FuelDeviationSite) => negative ? negLitres(s) : posLitres(s);
    const latest = (s: FuelDeviationSite) => negative ? latestNegative(s) : (selectedTickets(s)[0]?.status === "Positive" ? (s.tickets[0]?.deviation ?? 0) : 0);
    const count = (s: FuelDeviationSite) => negative ? negCount(s) : posCount(s);
    return {name, group, sites:group.length, affected:group.filter(s=>count(s)>0).length,
      latestSites:group.filter(s=>latest(s)>0).length, recurring:group.filter(s=>count(s)>=2).length,
      gross:group.reduce((n,s)=>n+amount(s),0), latest:group.reduce((n,s)=>n+latest(s),0)};
  }).filter(c=>c.affected>0).sort((a,b)=>b.latest-a.latest || b.gross-a.gross);
  const coExport = coGroups.map(c=>({"Cluster Owner":c.name,"Total Sites":c.sites,"Affected Sites":c.affected,
    "Gross Deviation (L)":c.gross,"Latest Deviation (L)":c.latest,"Latest Affected Sites":c.latestSites,"Recurring Sites":c.recurring}));
  const coSummaryView = <section className="min-w-0 overflow-hidden rounded-xl border border-blue-200 bg-white shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-blue-100 px-5 py-4">
      <div><h3 className="text-base font-extrabold text-blue-950">Cluster Owner Performance · Worst First</h3>
      <p className="mt-1 text-xs text-slate-600">{deviationMode === "negative" ? "Negative below −20 L · absolute litres" : "Positive above +10 L"} · Click View Sites for CO-wise investigation</p></div>
      <ExportButtonComponent data={coExport} filename={`Fuel_${deviationMode}_CO_Performance`} label="Export CO Summary" format="excel" variant="success"/>
    </div>
    <div className="overflow-x-auto"><table className="w-full min-w-[930px] border-collapse text-sm">
      <thead><tr>{["Rank","Cluster Owner","Sites","Affected Sites","Gross Deviation (L)","Latest Deviation (L)","Latest Sites","Recurring Sites","Action"].map(h=><th key={h} className="border border-blue-700 bg-blue-900 px-3 py-3 text-center align-middle font-bold text-white">{h}</th>)}</tr></thead>
      <tbody>{coGroups.map((c,i)=><React.Fragment key={c.name}>
        <tr className="even:bg-blue-50/40 hover:bg-blue-50">
          <td className="border border-slate-300 px-3 py-3 text-center font-bold">{i+1}</td>
          <td className="border border-slate-300 px-3 py-3 text-center font-bold text-blue-900">{c.name}</td>
          <td className="border border-slate-300 px-3 py-3 text-center">{c.sites}</td>
          <td className="border border-slate-300 px-3 py-3 text-center">{c.affected}</td>
          <td className={`border border-slate-300 px-3 py-3 text-center font-extrabold ${deviationMode === "negative" ? "text-amber-800" : "text-red-700"}`}>{fmt(c.gross)}</td>
          <td className="border border-slate-300 px-3 py-3 text-center font-bold">{fmt(c.latest)}</td>
          <td className="border border-slate-300 px-3 py-3 text-center">{c.latestSites}</td>
          <td className="border border-slate-300 px-3 py-3 text-center">{c.recurring}</td>
          <td className="border border-slate-300 px-3 py-3 text-center"><button type="button" onClick={()=>setExpandedOwner(expandedOwner===c.name?null:c.name)} className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-bold text-blue-900 hover:bg-blue-100">{expandedOwner===c.name?"Hide Sites ↑":"View Sites ↓"}</button></td>
        </tr>
        {expandedOwner===c.name&&<tr><td colSpan={9} className="border border-slate-300 bg-blue-50 p-3">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><strong className="text-sm text-blue-950">{c.name} · {c.affected} affected sites · Worst first</strong>
            <ExportButtonComponent data={c.group.map(s=>({"Site ID":s.siteId,"Grid":s.grid,"CO":s.owner,"Latest Deviation (L)":s.tickets[0]?.deviation??"","Gross Positive (L)":posLitres(s),"Gross Negative Magnitude (L)":negLitres(s),"Positive Tickets":posCount(s),"Negative Tickets":negCount(s)}))} filename={`Fuel_${deviationMode}_CO_${c.name.replace(/[^a-z0-9]/gi,"_")}`} label="Export Sites" format="excel" variant="success"/></div>
          {deviationMode==="negative" ? negativeTable(c.group.filter(s=>negLitres(s)>0).sort((a,b)=>negativeMagnitude(b)-negativeMagnitude(a)),true)
            : renderSiteTable(c.group.filter(s=>posLitres(s)>0).sort((a,b)=>b.positiveLitres-a.positiveLitres),true)}
        </td></tr>}
      </React.Fragment>)}</tbody>
    </table>{!coGroups.length&&<p className="p-4 text-sm text-slate-500">No cluster owners with deviations under the selected filters.</p>}</div>
  </section>;
  if (deviationMode === "negative") return <div className="fuel-deviation-premium min-w-0 space-y-4 p-2 text-slate-900 sm:p-4">
    {modeSwitcher}
    <section className="rounded-xl border border-blue-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-2xl font-extrabold text-blue-950">Negative Fuel Variance <span className="text-sm font-medium text-slate-500">· Fueler vs EASS</span></h2><p className="mt-1 text-xs text-slate-600">Negative exception: deviation below −20 L · Worst ranked by absolute negative litres, without offsetting positives</p></div>
        <div className="flex gap-1 rounded-lg border border-blue-200 bg-blue-50 p-1">{(["overall","C-1","C-6"] as FuelView[]).map(v=><button key={v} onClick={()=>{onRegionChange(v);setGrid("__all");setExpandedGrid(null);}} className={`rounded-md px-3 py-2 text-sm font-bold ${region===v?"bg-blue-800 text-white":"text-blue-900"}`}>{v==="overall"?"Overall":v}</button>)}</div></div>
      <div className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-100 pt-4 lg:grid-cols-5">
        <select aria-label="Fuel month" value={fuelMonthFilter} onChange={e=>{setFuelMonthFilter(e.target.value as "oct26"|"all");setExpandedGrid(null);}} className={selectClass}><option value="oct26">Oct-26 Fueled Sites</option><option value="all">All Fuel Months</option></select>
        <select aria-label="Ticket period" value={ticketView} onChange={e=>setTicketView(e.target.value as "all"|"latest")} className={selectClass}><option value="all">Last 4 Tickets</option><option value="latest">Latest Ticket</option></select>
        <select aria-label="Grid" value={gridList.includes(grid)?grid:"__all"} onChange={e=>{setGrid(e.target.value);setExpandedGrid(null);}} className={selectClass}><option value="__all">All Grids</option>{gridList.map(g=><option key={g}>{g}</option>)}</select>
        <select aria-label="Revenue" value={category} onChange={e=>setCategory(e.target.value)} className={selectClass}><option value="__all">All Revenue Categories</option>{categories.map(c=><option key={c}>{c}</option>)}</select>
        <select aria-label="Cluster Owner" value={owner} onChange={e=>setOwner(e.target.value)} className={selectClass}><option value="__all">All Cluster Owners</option>{owners.map(o=><option key={o}>{o}</option>)}</select>
        <input aria-label="Search sites" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search site / CO" className={selectClass}/>
      </div>
    </section>
    <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[
      ["Gross Negative Deviation",`${fmt(negativeGross)} L`,ticketView==="latest"?"Latest ticket · negative only":"Last 4 tickets · negative only"],
      ["Latest Ticket Negative",`${fmt(negativeLatestGross)} L`,"Latest negative exceptions"],
      ["Affected Sites",String(negativeAffected),`Of ${base.length} selected sites`],
      ["Recurring Sites",String(negativeRecurring),ticketView==="latest"?"Not applicable to one ticket":"Negative in 2+ tickets"]
    ].map(([label,value,sub])=><div key={label} className="rounded-xl border border-blue-200 border-l-4 border-l-amber-500 bg-white p-4 shadow-sm"><p className="text-xs font-semibold text-slate-600">{label}</p><p className="mt-2 text-2xl font-black tabular-nums text-amber-800">{value}</p><p className="mt-1 text-xs text-slate-500">{sub}</p>{label==="Recurring Sites"&&<div className="mt-3"><ExportButtonComponent data={recurringSiteExport("negative")} filename="Fuel_Negative_Recurring_Sites" label="Export Recurring Sites" format="excel" variant="success"/></div>}</div>)}</section>
    {region==="overall"&&<section className="grid grid-cols-1 gap-3 md:grid-cols-2">{(["C-1","C-6"] as const).map(r=>{const x=negativeGrids.filter(g=>fuelRegion(g.grid)===r);return <div key={r} className="rounded-xl border border-blue-200 bg-white p-4"><div className="flex items-center justify-between"><h3 className="font-extrabold text-blue-900">Central-{r.slice(-1)}</h3><button className="text-sm font-bold text-blue-800 underline" onClick={()=>onRegionChange(r)}>View {r}</button></div><p className="mt-2 text-xl font-extrabold text-amber-800">{fmt(x.reduce((n,g)=>n+g.gross,0))} L</p><p className="text-sm text-slate-600">Worst grid: {x[0]?.grid??"—"} · {x.reduce((n,g)=>n+g.affected,0)} affected sites</p></div>})}</section>}
    {coSummaryView}
    <section className="rounded-xl border border-blue-200 bg-white shadow-sm"><div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 p-4"><h3 className="font-extrabold text-blue-950">Grid Summary · Worst Negative First</h3><ExportButtonComponent data={negativeGrids} filename="Fuel_Negative_Grid_Summary" label="Export Grids" format="excel" variant="success"/></div><div className="overflow-x-auto"><table className="w-full min-w-[780px] border-collapse text-sm"><thead><tr>{["Grid","Sites","Negative Sites","Gross Negative (L)","Latest Negative (L)","Latest Sites","Action"].map(h=><th key={h} className="border border-blue-700 bg-blue-900 px-3 py-3 text-center align-middle font-bold text-white">{h}</th>)}</tr></thead><tbody>{negativeGrids.map(g=><React.Fragment key={g.grid}><tr className="border-b border-slate-100 even:bg-blue-50/40"><td className="border border-slate-300 px-3 py-3 text-center align-middle font-bold">{g.grid}</td><td className="border border-slate-300 px-3 py-3 text-center align-middle">{g.sites}</td><td className="border border-slate-300 px-3 py-3 text-center align-middle">{g.affected}</td><td className="border border-slate-300 px-3 py-3 text-center align-middle font-extrabold text-amber-800">{fmt(g.gross)}</td><td className="border border-slate-300 px-3 py-3 text-center align-middle">{fmt(g.latest)}</td><td className="border border-slate-300 px-3 py-3 text-center align-middle">{g.latestSites}</td><td className="border border-slate-300 px-3 py-3 text-center align-middle"><button onClick={()=>setExpandedGrid(expandedGrid===g.grid?null:g.grid)} className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 font-bold text-blue-900">{expandedGrid===g.grid?"Hide Sites ↑":"View Sites ↓"}</button></td></tr>{expandedGrid===g.grid&&<tr><td colSpan={7} className="bg-blue-50 p-3"><div className="mb-2 flex justify-end"><ExportButtonComponent data={negativeExport.filter(x=>x.Grid===g.grid)} filename={`Fuel_Negative_${g.grid}`} label="Export Sites" format="excel" variant="success"/></div>{negativeTable([...base].filter(s=>s.grid===g.grid).sort((a,b)=>negativeMagnitude(b)-negativeMagnitude(a)),false)}</td></tr>}</React.Fragment>)}</tbody></table></div></section>
    <section className="rounded-xl border border-blue-200 bg-white p-4 shadow-sm"><h3 className="mb-2 font-extrabold text-blue-950">Grid-wise Negative Fuel Deviation</h3><div className="h-[220px]"><ResponsiveContainer width="100%" height="100%"><BarChart data={[...negativeGrids].sort((a,b)=>b.chartLitres-a.chartLitres)} margin={{top:22,right:8,left:0,bottom:4}}><CartesianGrid stroke="#e5e7eb" strokeDasharray="3 3" vertical={false}/><XAxis dataKey="grid" tick={{fontSize:12}}/><YAxis tick={{fontSize:11}}/><Tooltip formatter={(v:any)=>`${fmt(Number(v))} L`}/><Bar dataKey="chartLitres" name="Negative Magnitude (L)" fill="#d97706" maxBarSize={56} radius={[4,4,0,0]}><LabelList dataKey="chartLitres" position="top" formatter={(v:any)=>Number(v)>0?Math.round(Number(v)).toLocaleString():""}/></Bar></BarChart></ResponsiveContainer></div></section>
    <section className="rounded-xl border border-blue-200 bg-white p-4 shadow-sm"><div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h3 className="font-extrabold text-blue-950">Worst Sites · Negative Fuel Deviation</h3><div className="flex gap-2"><select aria-label="Worst sites count" value={worstLimit} onChange={e=>setWorstLimit(Number(e.target.value))} className={selectClass}>{[10,20,50,100].map(n=><option key={n} value={n}>Top {n}</option>)}</select><ExportButtonComponent data={negativeExport} filename="Fuel_Negative_Worst_Sites" label="Export" format="excel" variant="success"/></div></div>{negativeTable(negativeWorst)}</section>
    <section className="rounded-xl border border-blue-200 bg-white p-4 shadow-sm"><h3 className="font-extrabold text-blue-950">Site Query · Four-Ticket Reconciliation</h3><p className="mb-3 text-xs text-slate-500">Exact Site ID · Searches all Deviation Fuel records independently of region and grid filters</p><div className="flex flex-wrap gap-2"><input aria-label="Site ID query" type="search" value={siteQuery} onChange={e=>setSiteQuery(e.target.value)} placeholder="Enter Site ID" className="rounded-lg border border-blue-200 px-4 py-3 font-semibold text-slate-900"/><ExportButtonComponent data={siteQueryExport} filename={`Fuel_Deviation_Site_${siteQuery.trim()||"Query"}`} label="Export 4 Tickets" format="csv" variant="secondary"/></div>{siteQuery.trim()&&(!siteQueryMatches.length?<p className="mt-3 text-sm text-amber-800">No site found in Deviation Fuel sheet.</p>:siteQueryMatches.map(s=><div key={`${s.grid}-${s.siteId}`} className="mt-4"><p className="mb-2 font-bold text-blue-950">Site {s.siteId} · {s.grid} · {s.owner} · {s.gtl} · {s.rating}</p><div className="overflow-x-auto"><table className="w-full min-w-[1050px] text-sm"><thead><tr>{["Ticket","Recon Date","LFD","Fuel to Recon","Before Fuel","Fueler (L)","DG Hours","EASS (L)","Deviation (L)","Status"].map(h=><th key={h} className="bg-blue-900 px-3 py-3 text-left text-white">{h}</th>)}</tr></thead><tbody>{s.tickets.map((t,i)=><tr key={i} className="border-b"><td className="px-3 py-2">{i===0?"Latest":`Ticket ${i+1}`}</td><td className="px-3 py-2">{t.reconDate}</td><td className="px-3 py-2">{t.lfd}</td>{[t.fuelToRecon,t.beforeFuel,t.fueler,t.hours,t.eass,t.deviation].map((v,j)=><td key={j} className="px-3 py-2 tabular-nums">{v===null?"—":fmt(v)}</td>)}<td className="px-3 py-2">{statusBadge(t.status)}</td></tr>)}</tbody></table></div></div>))}</section>
    <p className="text-xs text-slate-500">Negative threshold &lt; −20 L. Totals and rankings show absolute negative litres; ticket details preserve signed values. Positive tickets are not offset against negative exceptions.</p>
  </div>;

  return <div className="fuel-deviation-premium min-w-0 space-y-4 bg-transparent p-2 text-slate-900 sm:p-4">
    {modeSwitcher}
    <section className="rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0"><h2 className="text-[25px] font-black tracking-tight text-emerald-900">Fuel Deviation <span className="font-medium text-slate-400">|</span> <span className="text-slate-900">Fueler vs EASS</span></h2><p className="text-[13px] font-medium text-slate-600">Ticket-to-ticket fuel reconciliation · Positive threshold &gt;10 L</p></div>
        <div className="inline-flex shrink-0 rounded-md border border-emerald-200 bg-emerald-50 p-0.5">{(["overall","C-1","C-6"] as FuelView[]).map(v=><button key={v} onClick={()=>{onRegionChange(v);setGrid("__all");setExpandedGrid(null);}} className={`rounded px-3 py-1.5 text-[13px] font-semibold transition ${region===v?"bg-[#075B39] text-white shadow-sm":"text-emerald-900 hover:bg-white"}`}>{v==="overall"?"Overall":v}</button>)}</div>
      </div>
      <div className="mt-4 grid grid-cols-2 items-center gap-2 border-t border-slate-100 pt-3 md:grid-cols-3 xl:grid-cols-[1fr_1fr_1.25fr_1.5fr_1.25fr_auto]">
        <select aria-label="Fuel month" value={fuelMonthFilter} onChange={e=>{setFuelMonthFilter(e.target.value as "oct26"|"all");setExpandedGrid(null);}} className={selectClass}><option value="oct26">Oct-26 Fueled Sites</option><option value="all">All Fuel Months</option></select>
        <label className="sr-only" htmlFor="fuel-dev-period">Period</label><select id="fuel-dev-period" aria-label="Ticket period" value={ticketView} onChange={e=>setTicketView(e.target.value as "all"|"latest")} className={selectClass}><option value="all">Last 4 Tickets</option><option value="latest">Latest Ticket</option></select>
        <select aria-label="Grid" value={gridList.includes(grid)?grid:"__all"} onChange={e=>{setGrid(e.target.value);setExpandedGrid(null);}} className={selectClass}><option value="__all">All Grids</option>{gridList.map(g=><option key={g} value={g}>{g}</option>)}</select>
        <select aria-label="Revenue category" value={category} onChange={e=>setCategory(e.target.value)} className={selectClass}><option value="__all">All Revenue Categories</option>{categories.map(x=><option key={x} value={x}>{x}</option>)}</select>
        <select aria-label="Cluster owner" value={owner} onChange={e=>setOwner(e.target.value)} className={selectClass}><option value="__all">All Cluster Owners</option>{owners.map(x=><option key={x} value={x}>{x}</option>)}</select>
        <input aria-label="Search site" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search site / CO" className={selectClass}/>
        <span className="whitespace-nowrap text-right text-xs font-semibold text-slate-500">{base.length} of {scoped.length} sites</span>
      </div>
    </section>
    <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {[
        {label:"Gross Positive Deviation",value:`${fmt(grossPositive)} L`,sub:ticketView==="latest"?"Latest ticket · positive only":"Last 4 tickets · positive only",risk:true},
        {label:"Latest Ticket Positive",value:`${fmt(latestPositive)} L`,sub:`${latestPositiveSites} sites on latest ticket`,risk:true},
        {label:"Affected Sites",value:String(historicalPositiveSites),sub:`Of ${base.length} selected sites`,risk:false},
        {label:"Recurring Sites",value:String(recurring),sub:ticketView==="latest"?"Not applicable to one ticket":"Positive in 2+ tickets",risk:false},
      ].map(k=><div key={k.label} className={`flex min-h-[114px] flex-col justify-between rounded-xl border border-slate-200 border-l-4 bg-white px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${k.risk?"border-l-red-500":"border-l-[#07804d]"}`}><div className="text-[13px] font-semibold text-slate-600">{k.label}</div><div className={`mt-1 text-[clamp(23px,2.3vw,32px)] font-extrabold leading-tight tracking-tight tabular-nums ${k.risk?"text-red-700":"text-slate-900"}`}>{k.value}</div><div className="mt-1 text-[11px] text-slate-500">{k.sub}</div>{k.label==="Recurring Sites"&&<div className="mt-3"><ExportButtonComponent data={recurringSiteExport("positive")} filename="Fuel_Positive_Recurring_Sites" label="Export Recurring Sites" format="excel" variant="success"/></div>}</div>)}
    </section>
    {region === "overall" && <section className="grid grid-cols-1 gap-3 lg:grid-cols-2" aria-label="C-1 and C-6 regional fuel deviation summary">
      {regionalOverview.map(r=><div key={r.region} className="min-w-0 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="mb-3 flex items-center justify-between"><h3 className="text-[15px] font-extrabold text-[#075B39]">{r.region === "C-1" ? "Central-1" : "Central-6"} <span className="font-medium text-slate-500">· {r.sites} sites</span></h3><button onClick={()=>{onRegionChange(r.region);setGrid("__all");setExpandedGrid(null);}} className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-[#075B39] hover:bg-emerald-100">View {r.region} →</button></div>
        <div className="grid grid-cols-3 gap-3 border-b border-slate-100 pb-3">
          <div><p className="text-[11px] font-semibold text-slate-500">Gross +ive</p><p className="text-[22px] font-extrabold tabular-nums text-red-700">{fmt(r.gross)} <span className="text-xs">L</span></p></div>
          <div><p className="text-[11px] font-semibold text-slate-500">Latest +ive</p><p className="text-[22px] font-extrabold tabular-nums text-red-700">{fmt(r.latest)} <span className="text-xs">L</span></p></div>
          <div><p className="text-[11px] font-semibold text-slate-500">Affected sites</p><p className="text-[22px] font-extrabold tabular-nums text-slate-900">{r.affected}</p></div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><div className="text-[13px] text-slate-600">Worst grid: <span className="font-extrabold text-slate-900">{r.worstGrid?.grid ?? "—"}</span> <span className="font-bold text-red-700">{r.worstGrid ? `${fmt(r.worstGrid.positiveLitres)} L` : ""}</span></div>{r.worstGrid&&<button onClick={()=>{onRegionChange(r.region);setGrid(r.worstGrid.grid);setExpandedGrid(r.worstGrid.grid);}} className="rounded-md border border-slate-200 px-3 py-1 text-xs font-bold text-[#075B39] hover:bg-emerald-50">Investigate grid ↓</button>}</div>
      </div>)}
    </section>}
    <section className="flex min-w-0 flex-col gap-4">
      {coSummaryView}
      <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.05)]"><div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><h3 className="text-base font-bold text-slate-900">Grid Summary <span className="font-normal text-slate-500">· Worst first</span></h3><div className="flex flex-wrap items-center gap-2"><span className="text-[11px] text-slate-500">Select View Sites to investigate</span><ExportButtonComponent data={grids.map(g=>({Grid:g.grid,Sites:g.sites,"Positive Sites":g.positiveSites,"Gross Positive L":g.positiveLitres,"Latest Positive L":g.latestLitres,"Latest Positive Sites":g.latestSites}))} filename={`Fuel_Deviation_Grid_Summary_${region}`} label="Export Grids" format="excel" variant="success"/></div></div>
        <div className="max-w-full overflow-x-auto"><table className="w-full min-w-[750px] border-separate border-spacing-0"><thead><tr><th className={headClass}>Grid</th><th className={numberHead}>Sites</th><th className={numberHead}>+ive Sites</th><th className={numberHead}>Gross +ive (L)</th><th className={numberHead}>Latest +ive (L)</th><th className={numberHead}>Latest +ive Sites</th><th className={headClass}>Action</th></tr></thead><tbody>{grids.map(g=><React.Fragment key={g.grid}><tr className="border-b border-slate-100 even:bg-[#f8faf9] hover:bg-emerald-50/80 transition-colors"><td className={cellClass+" font-bold text-[#075B39]"}>{g.grid}</td><td className={numClass}>{g.sites}</td><td className={numClass}>{g.positiveSites}</td><td className={numClass+" font-bold text-red-700"}>{fmt(g.positiveLitres)}</td><td className={numClass+" font-semibold text-red-700"}>{fmt(g.latestLitres)}</td><td className={numClass}>{g.latestSites}</td><td className={cellClass}><button aria-expanded={expandedGrid===g.grid} onClick={()=>setExpandedGrid(expandedGrid===g.grid?null:g.grid)} className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-[#075B39] transition hover:bg-emerald-100">{expandedGrid===g.grid?"Hide Sites ↑":"View Sites ↓"}</button></td></tr>
          {expandedGrid===g.grid&&<tr><td colSpan={7} className="bg-slate-50 p-3"><div className="mb-2 flex items-center justify-between gap-2"><div className="text-sm font-bold text-slate-800">{g.grid} · All Sites ({g.sites})</div><div className="flex items-center gap-2"><ExportButtonComponent data={exportRows.filter(row=>row.Grid===g.grid)} filename={`Fuel_Deviation_${g.grid}_Sites`} label="Export Sites" format="excel" variant="success"/><button onClick={()=>setExpandedGrid(null)} className="text-xs font-semibold text-[#075B39]">Close ×</button></div></div><div className="max-h-[430px] overflow-auto rounded-lg bg-white">{renderSiteTable([...base].filter(s=>s.grid===g.grid).sort((a,b)=>b.positiveLitres-a.positiveLitres),false)}</div></td></tr>}
        </React.Fragment>)}</tbody></table>{!grids.length&&<p className="p-4 text-sm text-slate-500">No grid records match these filters.</p>}</div>
      </div>
      <section className="min-w-0 overflow-hidden rounded-xl border border-emerald-200 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-100 bg-[#f1f8f4] px-5 py-3">
          <div><h3 className="text-[15px] font-extrabold text-[#075B39]">AI-assisted Refueling Control · Audit Recommendations</h3><p className="mt-0.5 text-xs text-slate-600">Prioritize sites for fuel verification using existing ticket-to-ticket deviations</p></div>
          <div className="flex items-center gap-2"><span className="rounded-md bg-white px-3 py-1.5 text-xs font-bold text-red-700 ring-1 ring-red-100">{verificationCount} sites to verify</span><button onClick={()=>setAuditShowAll(v=>!v)} className="rounded-md border border-emerald-200 bg-white px-3 py-1.5 text-xs font-bold text-[#075B39]">{auditShowAll?"Show priority sites":"Show all sites"}</button></div>
        </div>
        <div className="border-b border-amber-100 bg-amber-50 px-5 py-2 text-[12px] leading-5 text-amber-900"><strong>Decision support only:</strong> Positive variance is not proof of excess fuel in the tank. Do not automatically stop DG refueling. Before delaying any refill, verify current tank level, last delivery, DG running, expected consumption, forecast power outages and minimum safe reserve. Critical/PTN sites must retain uninterrupted backup.</div>
        <div className="border-b border-slate-100 px-4 py-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><div><h4 className="text-sm font-bold text-slate-900">Deviation by Site Dependency Category</h4><p className="text-[11px] text-slate-500">Highest gross positive liters first · PTN/Critical backup protected · Other DGs lower refueling priority subject to safe reserve</p></div><div className="text-xs font-semibold text-red-700">Highest deviation: {worstHub ? `${worstHub.hub} · ${fmt(worstHub.gross)} L` : "—"}</div></div>
          <div className="overflow-x-auto rounded-lg border border-slate-200"><table className="w-full min-w-[760px] border-collapse text-[13px]"><thead><tr><th className={headClass}>Category</th><th className={numberHead}>Sites</th><th className={numberHead}>+ive Sites</th><th className={numberHead}>Gross +ive (L)</th><th className={numberHead}>Latest +ive (L)</th><th className={numberHead}>Latest Sites</th><th className={numberHead}>Recurring</th><th className={headClass}>Fuel Priority</th><th className={headClass}>Action</th></tr></thead><tbody>{hubSummary.map(r=><tr key={r.hub} className="border-t border-slate-100 even:bg-slate-50 hover:bg-emerald-50/60"><td className={cellClass+" font-bold"}>{r.hub}</td><td className={numClass}>{r.sites}</td><td className={numClass}>{r.affected}</td><td className={numClass+" font-bold text-red-700"}>{fmt(r.gross)}</td><td className={numClass+" font-semibold text-red-700"}>{fmt(r.latest)}</td><td className={numClass}>{r.latestSites}</td><td className={numClass}>{r.recurring}</td><td className={cellClass}><span className={r.lowPriority?"rounded bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700":"rounded bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-800"}>{r.lowPriority?"Lower · Verify reserve":"Protected · Priority supply"}</span></td><td className={cellClass}><button onClick={()=>setHubFocus(hubFocus===r.hub?"__all":r.hub)} className="rounded-md border border-emerald-200 px-2 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-50">{hubFocus===r.hub?"Show All":"View Sites"}</button></td></tr>)}</tbody></table></div>
          {hubFocus!=="__all"&&<div className="mt-2 text-xs font-semibold text-emerald-800">Showing {hubFocus} sites below · <button className="underline" onClick={()=>setHubFocus("__all")}>Clear category</button></div>}
        </div>
        <div className="max-h-[335px] overflow-auto"><table className="w-full min-w-[850px] border-separate border-spacing-0 text-[13px]"><thead><tr><th className={headClass}>Site</th><th className={headClass}>Grid</th><th className={headClass}>Category</th><th className={headClass}>Fuel Priority</th><th className={headClass}>Audit Priority</th><th className={numberHead}>Latest Dev. (L)</th><th className={numberHead}>+ive Tickets</th><th className={numberHead}>Gross +ive (L)</th><th className={headClass}>Recommendation</th><th className={headClass}>Reason</th></tr></thead><tbody>{auditByHub.filter(r=>auditShowAll || r.priority<=2).slice(0,auditShowAll?base.length:30).map(r=><tr key={`${r.site.grid}-${r.site.siteId}`} className="border-b border-slate-100 even:bg-slate-50 hover:bg-emerald-50/60"><td className={cellClass+" font-bold"}>{r.site.siteId}</td><td className={cellClass}>{r.site.grid}</td><td className={cellClass}>{normalizeHub(r.site.hubType)}</td><td className={cellClass+" font-semibold"}>{["PTN Node","Critical Hub (10 ++)"].includes(normalizeHub(r.site.hubType))?"Protected":"Lower priority"}</td><td className={cellClass}><span className={`rounded-md px-2 py-1 text-xs font-bold ${r.priority===0?"bg-red-50 text-red-700":r.priority===1?"bg-amber-50 text-amber-800":r.priority===2?"bg-slate-100 text-slate-700":"bg-emerald-50 text-emerald-700"}`}>{r.priority===0?"High · Recurring":r.priority===1?"Check Latest":r.priority===2?"History Review":"Routine"}</span></td><td className={numClass}>{r.site.tickets[0].deviation===null?"—":fmt(r.site.tickets[0].deviation)}</td><td className={numClass}>{r.site.positiveCount}</td><td className={numClass+" font-semibold text-red-700"}>{fmt(r.site.positiveLitres)}</td><td className={cellClass+" font-semibold"}>{r.recommendation}</td><td className={cellClass}>{r.reason}</td></tr>)}</tbody></table>{!auditByHub.some(r=>r.priority<=2)&&!auditShowAll&&<p className="p-4 text-sm text-slate-500">No positive-variance sites require additional historical review under the selected filters.</p>}</div>
        <div className="border-t border-slate-100 px-5 py-2 text-[11px] text-slate-500">Rule-based AI-assisted triage; no automatic fuel stop orders. Recommendations use the same &gt;+10 L ticket classification already defined in the sheet.</div>
      </section>
      <div className="min-w-0 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-[0_1px_3px_rgba(15,23,42,0.05)]"><div className="flex items-center justify-between gap-2"><h3 className="text-sm font-bold text-slate-900">Grid-wise Positive Fuel Deviation</h3><span className="text-[11px] text-slate-500">{ticketView==="all"?"Last 4 tickets":"Latest ticket"} · Liters</span></div>
        <div className="mt-2 h-[215px] min-w-0"><ResponsiveContainer width="100%" height="100%"><BarChart data={[...grids].sort((a,b)=>b.chartLitres-a.chartLitres)} margin={{top:24,right:8,left:0,bottom:3}}><CartesianGrid stroke="#e5e7eb" strokeDasharray="3 3" vertical={false}/><XAxis dataKey="grid" interval={0} tick={{fontSize:12,fill:"#334155"}} axisLine={{stroke:"#cbd5e1"}} tickLine={false}/><YAxis width={42} tick={{fontSize:11,fill:"#64748b"}} axisLine={false} tickLine={false}/><Tooltip formatter={(v:any)=>`${fmt(Number(v))} L`}/><Bar dataKey="chartLitres" name="Positive Deviation" fill="#dc3545" maxBarSize={56} radius={[3,3,0,0]}><LabelList dataKey="chartLitres" position="top" formatter={(v:any)=>Number(v)>0?Math.round(Number(v)).toLocaleString():""} style={{fontSize:11,fontWeight:600,fill:"#334155"}}/></Bar></BarChart></ResponsiveContainer></div>
      </div>
    </section>
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.05)]"><div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4"><div><h3 className="text-base font-bold text-slate-900">Worst Sites · Positive Fuel Deviation</h3><p className="text-[11px] text-slate-500">Highest gross positive liters first · Latest ticket shown first</p></div><div className="flex items-center gap-2"><select aria-label="Worst sites count" value={worstLimit} onChange={e=>setWorstLimit(Number(e.target.value))} className={selectClass}>{[10,20,50,100].map(n=><option key={n} value={n}>Top {n}</option>)}</select><ExportButtonComponent data={exportRows} filename="Fuel_Deviation_Sites" label="Export" format="excel" variant="success"/></div></div><div className="p-3">{renderSiteTable(worst,true)}</div></section>
    <section className="min-w-0 overflow-hidden rounded-xl border border-blue-200 bg-white shadow-sm" aria-label="Fuel deviation site query">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-blue-100 bg-blue-50 px-5 py-4">
        <div><h3 className="text-lg font-extrabold text-blue-950">Site Query · Four-Ticket Fuel Reconciliation</h3><p className="mt-1 text-xs font-medium text-slate-600">Search by exact Site ID · Live Deviation Fuel sheet · Independent of all dashboard filters</p></div>
        <ExportButtonComponent data={siteQueryExport} filename={`Fuel_Deviation_Site_${siteQuery.trim() || "Query"}`} label="Export 4 Tickets CSV" format="csv" variant="secondary"/>
      </div>
      <div className="p-5">
        <div className="relative max-w-lg"><Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-blue-600"/><input type="search" aria-label="Site ID for four-ticket deviation query" value={siteQuery} onChange={e=>setSiteQuery(e.target.value)} placeholder="Enter Site ID (e.g. 4130)" className="w-full rounded-lg border border-blue-200 bg-white py-3 pl-11 pr-4 text-base font-semibold text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"/></div>
        {!siteQuery.trim() && <p className="mt-4 text-sm text-slate-500">Enter a Site ID to view all four fuel reconciliation tickets and their deviation details.</p>}
        {siteQuery.trim() && !siteQueryMatches.length && <p role="status" className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-900">No site found for ID “{siteQuery.trim()}” in the Deviation Fuel sheet. Check the Site ID.</p>}
        {siteQueryMatches.map((s,matchIndex) => {
          const negativeTickets = s.tickets.filter(t=>t.status==="Negative").length;
          const validTickets = s.tickets.filter(t=>t.deviation!==null).length;
          return <div key={`${s.grid}-${s.siteId}-${matchIndex}`} className="mt-5 space-y-4">
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-3 lg:grid-cols-5">
              {[["Site ID",s.siteId],["Grid",s.grid],["Sub-Region",s.region],["Revenue Category",s.revenue],["Cluster Owner",s.owner],["GTL",s.gtl],["Zone Lead",s.lead],["DG Rating",s.rating],["Hub Category",s.hubType],["Benchmark",s.benchmark===null?"—":String(s.benchmark)]].map(([label,value])=><div key={label}><div className="text-xs font-semibold text-slate-500">{label}</div><div className="mt-1 break-words font-bold text-slate-900">{value||"—"}</div></div>)}
            </div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              {[["Gross Positive",`${fmt(s.positiveLitres)} L`,"text-red-700"],["Gross Negative",`${fmt(s.negativeLitres)} L`,"text-amber-700"],["Net Deviation",`${fmt(s.netDeviation)} L`,"text-slate-900"],["Positive / Negative",`${s.positiveCount} / ${negativeTickets}`,"text-slate-900"],["Latest Ticket",s.latestStatus,"text-blue-900"]].map(([label,value,color])=><div key={label} className="rounded-lg border border-slate-200 bg-white p-3"><div className="text-xs font-semibold text-slate-500">{label}</div><div className={`mt-1 text-xl font-extrabold tabular-nums ${color}`}>{value}</div></div>)}
            </div>
            <div className="overflow-x-auto rounded-lg border border-slate-200"><table className="w-full min-w-[1260px] border-collapse text-sm"><thead><tr>{["Ticket","Recon Date","Last Fueling Date","Fuel to Recon (L)","Before Fuel (L)","Fueler Consumption (L)","EASS DG Hours","EASS Consumption (L)","Deviation (L)","Status"].map(h=><th key={h} className={headClass}>{h}</th>)}</tr></thead><tbody>{s.tickets.map((t,i)=><tr key={i} className="border-t border-slate-100 even:bg-slate-50"><td className={cellClass+" font-bold"}>{i===0?"Latest":`Ticket ${i+1}`}</td><td className={cellClass}>{t.reconDate||"—"}</td><td className={cellClass}>{t.lfd||"—"}</td>{[t.fuelToRecon,t.beforeFuel,t.fueler,t.hours,t.eass].map((v,j)=><td key={j} className={numClass}>{v===null?"—":fmt(v)}</td>)}<td className={`${numClass} font-extrabold ${t.status==="Positive"?"text-red-700":t.status==="Negative"?"text-amber-700":t.status==="Normal"?"text-emerald-700":"text-slate-500"}`}>{(ticketView==="latest" && i>0)||t.deviation===null?"—":fmt(t.deviation)}</td><td className={cellClass}>{statusBadge(t.status)}</td></tr>)}</tbody></table></div>
            <p className="text-xs text-slate-500">{validTickets} of 4 tickets contain deviation values. Positive &gt; +10 L · Negative &lt; −20 L · Normal otherwise. Missing data is shown as —.</p>
          </div>;
        })}
      </div>
    </section>
    <p className="px-1 text-[11px] text-slate-500">Positive &gt; +10 L · Negative &lt; −20 L · Missing tickets excluded. Gross positive deviation does not offset negative values; deviations are reconciliation exceptions, not confirmed fuel losses.</p>
  </div>;
}


// T-Prime penalty policy: first qualifying fueling date starts four calendar days
// (start date + 3 following dates). Later fills are vendor penalty candidates.
// Validate worksheet identity: some Google Sheets endpoints silently return Sheet-1
// even when a different tab was requested. Never treat AVB rows as T-Prime.
// T_prime uses positional fields: A = Site ID, E = Fuel Date, K = Fuel Filled.
// Do not depend on worksheet header names, which vary between exports.
function tpCells(row: Record<string, any>): any[] {
  if (Array.isArray(row)) return row;
  const keys = Object.keys(row ?? {});
  const indexed = keys.every(k => /^\d+$/.test(k));
  return indexed ? keys.sort((a,b)=>Number(a)-Number(b)).map(k=>row[k]) : Object.values(row ?? {});
}
function tpGet(row: Record<string, any>, index: number, aliases: string[]): any {
  const normal = (x:string) => x.toLowerCase().replace(/[^a-z0-9]/g, "");
  for (const alias of aliases) {
    const key = Object.keys(row ?? {}).find(k=>normal(k)===normal(alias));
    if (key !== undefined) return row[key];
  }
  return tpCells(row)[index];
}
function isTPrimeWorksheet(payload: SheetPayload | null): boolean {
  if (!payload?.rows?.length) return false;
  const rows = payload.rows.slice(0, Math.min(30, payload.rows.length));
  return rows.some(r => {
    const id = String(tpGet(r, 0, ["Site ID", "SITE ID"]) ?? "").trim();
    const date = String(tpGet(r, 4, ["Fuel Date", "T-Prime Date"]) ?? "").trim();
    const fuel = tpGet(r, 10, ["Fuel Filled", "Fuel Quantity Filled"]);
    return /^\d{3,7}$/.test(id) && /\d/.test(date) && fuel !== undefined && fuel !== null && String(fuel).trim() !== "";
  });
}

// Parse the Google Visualization CSV response without assuming its header labels.
function tpParseCsv(csv:string):string[][] {
  const result:string[][]=[];let row:string[]=[],cell="",quoted=false;
  for(let i=0;i<csv.length;i++){
    const c=csv[i];
    if(c==='"') {if(quoted&&csv[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}
    else if(c===','&&!quoted){row.push(cell);cell="";}
    else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&csv[i+1]==='\n')i++;row.push(cell);if(row.some(v=>v.trim()))result.push(row);row=[];cell="";}
    else cell+=c;
  }
  row.push(cell);if(row.some(v=>v.trim()))result.push(row);
  return result;
}
async function tpFetchWorksheetCsv(workbook:string,tab:string):Promise<SheetPayload|null>{
  const url=`https://docs.google.com/spreadsheets/d/${encodeURIComponent(workbook)}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tab)}`;
  const response=await fetch(url,{credentials:"omit"});
  if(!response.ok)throw new Error(`HTTP ${response.status}`);
  const raw=await response.text();
  if(/^\s*</.test(raw))throw new Error("Google returned HTML instead of CSV (permissions or incorrect tab)");
  const matrix=tpParseCsv(raw);
  if(matrix.length<2)return null;
  // Keep all columns, including blank header cells, so A/E/K remain stable.
  const rows=matrix.slice(1).map(cells=>Object.fromEntries(cells.map((v,i)=>[String(i),v])));
  return {rows} as SheetPayload;
}

const TPRIME_WORKBOOKS = [
  "1po40LvnGZL8Nnd4BBk-P6uC_tL4Fi9Q8PuMQZ7aQSdc", // October
  "1vyHPFzh28wf0a4b__Cv65bcuFh-pylnkGRcUuX1XpEA", // September
  "1ds17me8tjnsV-JoQnx6SThCSGM3AkULPsnqP3H0M30w", // August
  "1aLTAisv5jjRuIkTVa6MjWZ-QFOSYn8FvMlJ09GWUpX0", // July
];

type TPrimeEvent = { siteId:string; date:Date; rawDate:string; grid:string; row:Record<string,any>; filledQty:number; beforeQty:number; team:string };
const tpDateLabel = (d:Date) => `${String(d.getDate()).padStart(2,"0")}-${FUEL_MONTH_ORDER[d.getMonth()]}-${String(d.getFullYear()).slice(-2)}`;
const tpDay = (d:Date) => Date.UTC(d.getFullYear(),d.getMonth(),d.getDate()) / 86400000;
function parseTPrimeEvents(payload:SheetPayload|null):TPrimeEvent[] {
  if (!payload?.rows?.length) return [];
  const norm = (s:string) => s.toLowerCase().replace(/[^a-z0-9]/g,"");
  const find = (r:Record<string,any>, candidates:string[]) => {
    const entries = Object.entries(r);
    for (const name of candidates) { const entry=entries.find(([k])=>norm(k)===norm(name)); if(entry && String(entry[1]??"").trim()) return entry[1]; }
    return undefined;
  };
  const monthNumber = (name:string) => {
    const token=name.toLowerCase().slice(0,3);
    return FUEL_MONTH_ORDER.findIndex(m=>m.toLowerCase()===token);
  };
  return payload.rows.map((row:Record<string,any>)=>{
    const siteId=String(tpGet(row,0,["Site ID","SITE ID"])??"").trim();
    // Operational T_prime sheet labels the incident date as "Fuel Date".
    // "Last Fuelling Date" is historical reference, NOT the incident date.
    const rawDate=String(tpGet(row,4,["Fuel Date","T-Prime Date"])??"").trim();
    const lastFuelRaw=String(find(row,["Last Fuelling Date","Last Fueling Date","LFD"])??"").trim();
    let date=fuelDate(rawDate);
    // Fuel Date may be "14-Sept" / "04-Oct" without a year.
    const shortDate=rawDate.match(/^(\d{1,2})[- /]([A-Za-z]{3,9})(?:[- /](\d{2,4}))?$/i);
    if (!date && shortDate) {
      const month=monthNumber(shortDate[2]);
      const fromLfd=lastFuelRaw.match(/(?:^|[/-])((?:19|20)\d{2})(?:$|\s)/);
      const year=shortDate[3] ? Number(shortDate[3].length===2?`20${shortDate[3]}`:shortDate[3]) : (fromLfd?Number(fromLfd[1]):new Date().getFullYear());
      if (month>=0) {
        const candidate=new Date(year,month,Number(shortDate[1]));
        if(candidate.getFullYear()===year && candidate.getMonth()===month && candidate.getDate()===Number(shortDate[1])) date=candidate;
      }
    }
    return {siteId,rawDate,date,grid:String(find(row,["Grid"])??"").trim(),row,filledQty:fuelNumber(tpGet(row,10,["Fuel Filled","Fuel Quantity Filled"])),beforeQty:fuelNumber(find(row,["Previous Fuel","Before Filling Fuel Quantity"])),team:String(find(row,["Fuelling Team","Fueling Team"])??"").trim()};
  }).filter((e):e is TPrimeEvent=>!!e.siteId && !!e.date && Number.isFinite(e.date.getTime()))
    .sort((x,y)=>x.date.getTime()-y.date.getTime());
}
type TPrimeResult = {siteId:string;grid:string;owner:string;gtl:string;event:TPrimeEvent;firstFuel:FuelRow|null;graceEnd:Date|null;allowed:number;penalty:number;history:{fuel:FuelRow;classification:"Allowed"|"Penalty"}[]};
function TPrimePenaltyPage({fuelRows,primeData,deviationData}:{fuelRows:FuelRow[];primeData:SheetPayload|null;deviationData:SheetPayload|null}) {
  const [gridFilter,setGridFilter]=useState("__all");
  const [ownerFilter,setOwnerFilter]=useState("__all");
  const [siteQuery,setSiteQuery]=useState("");
  const [expanded,setExpanded]=useState<string|null>(null);
  const [expandedHistory,setExpandedHistory]=useState<string|null>(null);
  const [verifiedPrimeData, setVerifiedPrimeData] = useState<SheetPayload | null>(null);
  const [primeLoading, setPrimeLoading] = useState(false);
  const [primeLoadError, setPrimeLoadError] = useState("");
  const sourceData = isTPrimeWorksheet(primeData) ? primeData : verifiedPrimeData;
  useEffect(() => {
    if (isTPrimeWorksheet(primeData)) {
      setVerifiedPrimeData(null);
      setPrimeLoadError("");
      return;
    }
    let cancelled = false;
    setPrimeLoading(true);
    setPrimeLoadError("");
    (async () => {
      const failures: string[] = [];
      for (const workbook of TPRIME_WORKBOOKS) {
        for (const tab of ["T_prime", "T-Prime", "T Prime", "T_Prime"]) {
          try {
            const result = await tpFetchWorksheetCsv(workbook, tab);
            if (cancelled) return;
            if (isTPrimeWorksheet(result)) {
              setVerifiedPrimeData(result);
              setPrimeLoading(false);
              return;
            }
            failures.push(`${workbook.slice(0, 8)} / ${tab}: not A/E/K T-Prime data`);
          } catch (error) {
            failures.push(`${workbook.slice(0, 8)} / ${tab}: ${String(error)}`);
          }
        }
      }
      if (!cancelled) {
        setVerifiedPrimeData(null);
        setPrimeLoadError(`T_prime could not be retrieved. ${failures.slice(0, 3).join("; ")}`);
        setPrimeLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [primeData]);
  const events=useMemo(()=>parseTPrimeEvents(sourceData),[sourceData]);
  const results=useMemo(()=>{
    const ownerMap=new Map(parseDeviationSites(deviationData).map(s=>[s.siteId.trim().toUpperCase(),s]));
    const bySite=new Map<string,TPrimeEvent[]>();
    events.forEach(e=>{const id=e.siteId.toUpperCase();bySite.set(id,[...(bySite.get(id)||[]),e]);});
    return [...bySite.entries()].map(([id,evs])=>{
      // Use actual Fuel Filled from the T_prime operational sheet, not a separate
      // Fuel History workbook (which may be unavailable or use different dates).
      // Preserve multiple genuine entries on the same day.
      const fuels=evs.filter(e=>e.filledQty>0).map(e=>({
        siteId:e.siteId,grid:e.grid,month:FUEL_MONTH_ORDER[e.date.getMonth()],
        refuelingTime:e.rawDate,beforeQty:e.beforeQty,filledQty:e.filledQty,
        year:e.date.getFullYear(),date:e.date
      } as FuelRow));
      // Consecutive T-Prime sheet entries are observations of ONE incident,
      // not fresh SLA starts. A gap >1 calendar day starts a new incident.
      const incidents:TPrimeEvent[][]=[];
      for(const e of evs){
        const last=incidents[incidents.length-1];
        if(last && tpDay(e.date)-tpDay(last[last.length-1].date)<=1) last.push(e);
        else incidents.push([e]);
      }
      const perEvent=incidents.map((incident,i)=>{
        const event=incident[0];
        const lastObserved=incident[incident.length-1].date;
        const next=incidents[i+1]?.[0].date;
        // Only count refills within the evidenced incident window. The sheet's
        // last T-Prime observation is not proof of a later unresolved outage.
        const eligible=fuels.filter(f=>tpDay(f.date!)>=tpDay(event.date) &&
          tpDay(f.date!)<=tpDay(lastObserved) && (!next||tpDay(f.date!)<tpDay(next)));
        const firstFuel=eligible[0]||null;
        const graceEnd=new Date(event.date.getFullYear(),event.date.getMonth(),event.date.getDate()+3);
        const history=eligible.map(f=>({fuel:f,classification:(tpDay(f.date!)-tpDay(event.date)<4?"Allowed":"Penalty") as "Allowed"|"Penalty"}));
        return {siteId:evs[0].siteId,grid:event.grid||ownerMap.get(id)?.grid||fuels[0]?.grid||"Unmapped",owner:ownerMap.get(id)?.owner||"Unassigned",gtl:ownerMap.get(id)?.gtl||"—",event,firstFuel,graceEnd,allowed:history.filter(h=>h.classification==="Allowed").reduce((s,h)=>s+h.fuel.filledQty,0),penalty:history.filter(h=>h.classification==="Penalty").reduce((s,h)=>s+h.fuel.filledQty,0),history};
      });
      return perEvent;
    }).flat().sort((x,y)=>y.penalty-x.penalty);
  },[events,fuelRows,deviationData]);
  const grids=[...new Set(results.map(r=>r.grid))].sort();
  const owners=[...new Set(results.map(r=>r.owner))].sort();
  const filtered=results.filter(r=>(gridFilter==="__all"||r.grid===gridFilter)&&(ownerFilter==="__all"||r.owner===ownerFilter));
  const summary=(key:"grid"|"owner")=>[...new Set(filtered.map(r=>r[key]))].map(name=>{const rows=filtered.filter(r=>r[key]===name);return {name,sites:new Set(rows.map(r=>r.siteId)).size,events:rows.length,affected:new Set(rows.filter(r=>r.penalty>0).map(r=>r.siteId)).size,allowed:rows.reduce((s,r)=>s+r.allowed,0),penalty:rows.reduce((s,r)=>s+r.penalty,0),rows};}).sort((x,y)=>y.penalty-x.penalty);
  const gridSummary=summary("grid"),ownerSummary=summary("owner");
  const [worstLimit,setWorstLimit]=useState(20);
  const worstSites=useMemo(()=>[...new Set(filtered.filter(r=>r.penalty>0).map(r=>r.siteId))].map(siteId=>{
    const incidents=filtered.filter(r=>r.siteId===siteId);
    return {siteId,grid:incidents[0]?.grid||"Unmapped",owner:incidents[0]?.owner||"Unassigned",events:incidents.length,
      penaltyEvents:incidents.filter(r=>r.penalty>0).length,
      allowed:incidents.reduce((s,r)=>s+r.allowed,0),penalty:incidents.reduce((s,r)=>s+r.penalty,0),incidents};
  }).sort((a,b)=>b.penalty-a.penalty||a.siteId.localeCompare(b.siteId)),[filtered]);
  const queried=siteQuery.trim()?results.filter(r=>r.siteId.toLowerCase()===siteQuery.trim().toLowerCase()):[];
  const fmt=(n:number)=>n.toLocaleString(undefined,{maximumFractionDigits:2,minimumFractionDigits:2});
  const header="border border-slate-300 bg-[#203b86] px-3 py-2 text-center text-xs font-bold text-white";
  const cell="border border-slate-200 px-3 py-2 text-center text-xs text-slate-800";
  const exportData=(rows:TPrimeResult[])=>rows.flatMap(r=>r.history.map(h=>({Site:r.siteId,Grid:r.grid,CO:r.owner,GTL:r.gtl,"T-Prime Date":tpDateLabel(r.event.date),"First Fuel Date":r.firstFuel?.date?tpDateLabel(r.firstFuel.date):"","Grace End":r.graceEnd?tpDateLabel(r.graceEnd):"","Fuel Date":h.fuel.date?tpDateLabel(h.fuel.date):"","Fuel Filled L":h.fuel.filledQty,"Before Fuel L":h.fuel.beforeQty,Classification:h.classification})));
  const renderHistory=(rows:TPrimeResult[])=> <div className="overflow-x-auto"><table className="w-full min-w-[900px] border-collapse"><thead><tr>{["Site","Grid","CO","T-Prime Date","First Fuel","Grace End","Allowed (L)","Penalty (L)","Action"].map(h=><th key={h} className={header}>{h}</th>)}</tr></thead><tbody>{rows.map((r,i)=><Fragment key={`${r.siteId}-${r.event.date.getTime()}-${i}`}><tr className="even:bg-slate-50"><td className={cell}>{r.siteId}</td><td className={cell}>{r.grid}</td><td className={cell}>{r.owner}</td><td className={cell}>{tpDateLabel(r.event.date)}</td><td className={cell}>{r.firstFuel?.date?tpDateLabel(r.firstFuel.date):"No refill"}</td><td className={cell}>{r.graceEnd?tpDateLabel(r.graceEnd):"—"}</td><td className={cell}>{fmt(r.allowed)}</td><td className={cell+" font-bold text-red-700"}>{fmt(r.penalty)}</td><td className={cell}><button className="rounded border border-blue-300 px-2 py-1 font-bold text-blue-800" onClick={()=>setExpandedHistory(expandedHistory===`${r.siteId}-${r.event.date.getTime()}-${i}`?null:`${r.siteId}-${r.event.date.getTime()}-${i}`)}>{expandedHistory===`${r.siteId}-${r.event.date.getTime()}-${i}`?"Hide":"Fuel History"}</button></td></tr>{expandedHistory===`${r.siteId}-${r.event.date.getTime()}-${i}`&&<tr><td colSpan={9} className="bg-blue-50 p-3"><div className="mb-2 flex justify-end"><ExportButtonComponent data={exportData([r])} filename={`TPrime_${r.siteId}`} label="Export Fuel History" format="csv"/></div><table className="w-full border-collapse"><thead><tr>{["Refueling Date","Before Fuel (L)","Fuel Filled (L)","Day from First Fill","Classification"].map(h=><th key={h} className={header}>{h}</th>)}</tr></thead><tbody>{r.history.map((h,j)=><tr key={j}><td className={cell}>{h.fuel.date?tpDateLabel(h.fuel.date):"—"}</td><td className={cell}>{fmt(h.fuel.beforeQty)}</td><td className={cell}>{fmt(h.fuel.filledQty)}</td><td className={cell}>{r.firstFuel?.date&&h.fuel.date?tpDay(h.fuel.date)-tpDay(r.firstFuel.date)+1:"—"}</td><td className={cell+(h.classification==="Penalty"?" font-bold text-red-700":" font-semibold text-green-700")}>{h.classification}</td></tr>)}</tbody></table>{!r.history.length&&<p className="p-3 text-sm">No refueling after this T-Prime event.</p>}</td></tr>}</Fragment>)}</tbody></table></div>;
  if(primeLoading && !sourceData)return <div className="rounded-xl border border-blue-200 bg-white p-5 text-blue-900">Loading verified T_prime worksheet…</div>;
  if(!sourceData)return <div className="rounded-xl border border-amber-300 bg-amber-50 p-5 text-amber-900">T-Prime sheet not loaded or the requested tab returned Sheet-1. {primeLoadError && <p className="mt-2 text-xs">{primeLoadError}</p>} Verify that <b>T_prime</b> exists in a configured workbook and its A/E/K columns contain Site ID, Fuel Date and Fuel Filled. Direct CSV access may require Google Sheet sharing permissions. The app rejects incorrect worksheet data.</div>;
  if(!events.length)return <div className="rounded-xl border border-amber-300 bg-amber-50 p-5 text-amber-900"><p className="font-bold">No valid T-Prime events found.</p><p className="mt-1 text-sm">T-Prime reads column A (Site ID), E (Fuel Date) and K (Fuel Filled). The retrieved worksheet did not contain valid records. Invalid dates are never treated as penalties.</p><p className="mt-2 text-xs">Rows received: {sourceData.rows?.length??0}</p><p className="mt-1 break-all text-xs">Detected columns: {Object.keys(sourceData.rows?.[0]??{}).join(" | ")||"None"}</p><p className="mt-1 break-all text-xs">First row: {JSON.stringify(sourceData.rows?.[0]??{}).slice(0,500)}</p></div>;
  return <div className="space-y-5"><div className="rounded-xl border border-blue-200 bg-white p-5"><h2 className="text-xl font-black text-blue-950">T-Prime Fuel Penalty · Vendor Control · Sep–Oct 2026</h2><p className="mt-1 text-xs text-slate-600">Policy: four calendar days from incident start. Consecutive daily T-Prime records are grouped into one incident; a gap starts a new incident. Fuel Filled is read directly from the T_prime sheet. Only entries within the documented incident period are assessed. Confirm closure dates before imposing deductions.</p><div className="mt-3 grid gap-3 sm:grid-cols-2"><select className="rounded-lg border border-blue-200 p-2 text-sm" value={gridFilter} onChange={e=>setGridFilter(e.target.value)}><option value="__all">All Grids</option>{grids.map(g=><option key={g}>{g}</option>)}</select><select className="rounded-lg border border-blue-200 p-2 text-sm" value={ownerFilter} onChange={e=>setOwnerFilter(e.target.value)}><option value="__all">All Cluster Owners</option>{owners.map(o=><option key={o}>{o}</option>)}</select></div></div><div className="grid gap-3 sm:grid-cols-4">{[{label:"T-Prime Sites",value:String(new Set(filtered.map(r=>r.siteId)).size)},{label:"T-Prime Events",value:String(filtered.length)},{label:"Justified Fuel",value:`${fmt(filtered.reduce((s,r)=>s+r.allowed,0))} L`},{label:"Penalty Fuel",value:`${fmt(filtered.reduce((s,r)=>s+r.penalty,0))} L`}].map(c=><div key={c.label} className="rounded-xl border border-blue-200 bg-white p-4"><div className="text-xs font-semibold text-slate-600">{c.label}</div><div className="mt-2 text-2xl font-black text-blue-950">{c.value}</div></div>)}</div><section className="rounded-xl border border-blue-200 bg-white p-4"><div className="mb-3 flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-lg font-black text-blue-950">Worst Sites · T-Prime Fuel Penalty · Sep–Oct 2026</h3><p className="text-xs text-slate-600">Sites with penalty litres only, ranked highest first. Select View to inspect each incident and fueling history.</p></div><div className="flex flex-wrap items-center gap-2"><select aria-label="Worst T-Prime sites count" value={worstLimit} onChange={e=>setWorstLimit(Number(e.target.value))} className="rounded-lg border border-blue-200 bg-white px-3 py-2 text-sm">{[10,20,50,100].map(n=><option key={n} value={n}>Top {n}</option>)}</select><ExportButtonComponent data={worstSites.map((r,i)=>({Rank:i+1,"Site ID":r.siteId,Grid:r.grid,"Cluster Owner":r.owner,Incidents:r.events,"Penalty Incidents":r.penaltyEvents,"Justified Fuel (L)":r.allowed,"Penalty Fuel (L)":r.penalty}))} filename="TPrime_Worst_Penalty_Sites_Sep_Oct_2026" label="Export Worst Sites" format="csv"/></div></div><div className="overflow-x-auto"><table className="w-full min-w-[800px] border-collapse"><thead><tr>{["Rank","Site ID","Grid","Cluster Owner","Incidents","Penalty Incidents","Justified (L)","Penalty (L)","Action"].map(h=><th key={h} className={header}>{h}</th>)}</tr></thead><tbody>{worstSites.slice(0,worstLimit).map((r,i)=><Fragment key={r.siteId}><tr className="even:bg-slate-50"><td className={cell}>{i+1}</td><td className={cell+" font-bold"}>{r.siteId}</td><td className={cell}>{r.grid}</td><td className={cell}>{r.owner}</td><td className={cell}>{r.events}</td><td className={cell}>{r.penaltyEvents}</td><td className={cell}>{fmt(r.allowed)}</td><td className={cell+" font-bold text-red-700"}>{fmt(r.penalty)}</td><td className={cell}><button className="rounded border border-blue-300 px-2 py-1 font-bold text-blue-800" onClick={()=>setExpanded(expanded===`worst-${r.siteId}`?null:`worst-${r.siteId}`)}>{expanded===`worst-${r.siteId}`?"Hide":"View"}</button></td></tr>{expanded===`worst-${r.siteId}`&&<tr><td colSpan={9} className="bg-blue-50 p-3">{renderHistory(r.incidents)}</td></tr>}</Fragment>)}{worstSites.length===0&&<tr><td colSpan={9} className="p-6 text-center text-sm font-semibold text-emerald-800">No penalty sites found for the selected filters.</td></tr>}</tbody></table></div></section>{([ ["Grid-wise Penalty · Worst First",gridSummary],["Cluster Owner-wise Penalty · Worst First",ownerSummary] ] as const).map(([title,items])=><section key={title} className="rounded-xl border border-blue-200 bg-white p-4"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="font-black text-blue-950">{title}</h3><ExportButtonComponent data={items.map(x=>({Name:x.name,Sites:x.sites,Events:x.events,"Penalty Sites":x.affected,"Justified L":x.allowed,"Penalty L":x.penalty}))} filename={title.startsWith("Grid")?"TPrime_Grid":"TPrime_CO"} label="Export Summary" format="csv"/></div><div className="overflow-x-auto"><table className="w-full border-collapse"><thead><tr>{[title.startsWith("Grid")?"Grid":"Cluster Owner","Sites","Events","Penalty Sites","Justified (L)","Penalty (L)","Action"].map(h=><th key={h} className={header}>{h}</th>)}</tr></thead><tbody>{items.map(x=><Fragment key={x.name}><tr><td className={cell+" font-bold"}>{x.name}</td><td className={cell}>{x.sites}</td><td className={cell}>{x.events}</td><td className={cell}>{x.affected}</td><td className={cell}>{fmt(x.allowed)}</td><td className={cell+" font-bold text-red-700"}>{fmt(x.penalty)}</td><td className={cell}><button className="rounded border border-blue-300 px-2 py-1 font-bold text-blue-800" onClick={()=>setExpanded(expanded===`${title}-${x.name}`?null:`${title}-${x.name}`)}>View Sites</button></td></tr>{expanded===`${title}-${x.name}`&&<tr><td colSpan={7} className="bg-blue-50 p-3"><div className="mb-2 flex justify-end"><ExportButtonComponent data={exportData(x.rows)} filename={`TPrime_${x.name}`} label="Export Sites" format="csv"/></div>{renderHistory(x.rows)}</td></tr>}</Fragment>)}</tbody></table></div></section>)}<section className="rounded-xl border border-blue-200 bg-white p-4"><h3 className="text-lg font-black text-blue-950">Site Query · T-Prime Fuel History</h3><p className="mb-3 text-xs text-slate-600">Search all T-Prime sites regardless of grid and CO filters.</p><div className="flex flex-wrap gap-2"><input aria-label="T-Prime site ID" className="min-w-[230px] flex-1 rounded-lg border border-blue-300 px-3 py-2" value={siteQuery} onChange={e=>setSiteQuery(e.target.value)} placeholder="Enter exact Site ID (e.g. 4130)"/><button className="rounded-lg border border-blue-300 px-3 py-2 text-sm font-bold text-blue-800" onClick={()=>setSiteQuery("")}>Clear</button>{queried.length>0&&<ExportButtonComponent data={exportData(queried)} filename={`TPrime_Site_${siteQuery.trim()}`} label="Export Fuel History" format="csv"/>}</div>{siteQuery.trim()&&<div className="mt-4">{queried.length?renderHistory(queried):<p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">No T-Prime event found for this Site ID.</p>}</div>}</section></div>;
}

function FuelDashboardLegacy({ data, deviationData, tPrimeData, sheet1Data, monthlyFuelData = null, onBack }: { data: SheetPayload | null; deviationData: SheetPayload | null; tPrimeData: SheetPayload | null; sheet1Data: SheetPayload | null; monthlyFuelData?: SheetPayload | null; onBack: () => void }) {
  const [tab, setTab] = useState<FuelSubTab>("reconciliation");
  const [fuelMenuOpen, setFuelMenuOpen] = useState(false);
  const [expandedZoneLead,setExpandedZoneLead]=useState<string|null>(null);
  const [view, setView] = useState<FuelView>("overall");
  const [gridFilter, setGridFilter] = useState("__all");
  const [fuelMonthFilter, setFuelMonthFilter] = useState("__all");
  const [siteSearch, setSiteSearch] = useState("");
  const [gridTableView, setGridTableView] = useState<"all" | "saving" | "increase">("all");
  const [allSitesGrid, setAllSitesGrid] = useState("__all");
  const [allSitesSearch, setAllSitesSearch] = useState("");
  const [drillGrid, setDrillGrid] = useState<string | null>(null);
  const [monthDrillGrid, setMonthDrillGrid] = useState<string | null>(null);
  const [categoryDrillGrid, setCategoryDrillGrid] = useState<string | null>(null);
  const [selectedFuelDay, setSelectedFuelDay] = useState<number | null>(null);

  const rows = useMemo(() => parseFuelRows(data), [data]);
  // Show the latest actual refueling record date, not today's date or the sheet fetch timestamp.
  const latestFuelUpdateDate = useMemo(() => {
    const valid = rows.map(row => row.date).filter((date): date is Date => !!date && Number.isFinite(date.getTime()) && date.getTime() <= Date.now() + 86400000);
    if (!valid.length) return null;
    const latest = valid.reduce((max,date) => date.getTime()>max.getTime()?date:max);
    return new Intl.DateTimeFormat("en-GB",{day:"2-digit",month:"short",year:"numeric",timeZone:"Asia/Karachi"}).format(latest);
  },[rows]);

  const exportActiveTab = () => {
    const container = document.getElementById("fuel-active-tab-content");
    if (!container) return;
    const tables = Array.from(container.querySelectorAll("table"));
    const result: Record<string,string | number>[] = [];
    tables.forEach((table, tableIndex) => {
      const section = table.closest("section, div.rounded-xl, div.rounded-2xl");
      const title = section?.querySelector("h2,h3,h4")?.textContent?.trim() || `Table ${tableIndex + 1}`;
      const headerRow = table.querySelector("thead tr:last-child");
      const headers = headerRow ? Array.from(headerRow.querySelectorAll("th")).map(x=>x.textContent?.trim() || "") : [];
      Array.from(table.querySelectorAll("tbody tr")).forEach(tr => {
        if (tr.querySelector("table")) return; // Skip expandable nested containers.
        const cells = Array.from(tr.children).filter(el=>el.tagName === "TD" || el.tagName === "TH");
        if (!cells.length) return;
        const row: Record<string,string | number> = { Section: title };
        cells.forEach((cell,i)=> { row[`Column ${i+1}${headers[i] ? ` - ${headers[i]}` : ""}`] = cell.textContent?.trim() || ""; });
        result.push(row);
      });
    });
    if (!result.length) { alert("No visible table records available to export in this tab."); return; }
    // CSV handles heterogeneous table structures (different columns per section).
    const columns = Array.from(new Set(result.flatMap(r=>Object.keys(r))));
    const aligned = result.map(r=>Object.fromEntries(columns.map(k=>[k,r[k]??""])));
    exportToCSV(aligned, `Fuel_${tab}_All_Visible_Tables`);
  };

  const siteRows = useMemo(() => rows.filter(r => !r.siteId.toLowerCase().startsWith("mobile dg")), [rows]);

  const years = useMemo(() => Array.from(new Set(rows.map(r => r.year).filter(Boolean))).sort(), [rows]);
  const currentYear = years[years.length - 1] || new Date().getFullYear();
  const previousYear = currentYear - 1;

  const latestMonthIndex = useMemo(() => {
    const indexes = rows.filter(r => r.year === currentYear).map(r => {
      const label = fuelMonthLabel(r.month);
      return FUEL_MONTH_ORDER.indexOf(label);
    }).filter(i => i >= 0);
    return indexes.length ? Math.max(...indexes) : 8;
  }, [rows, currentYear]);

  const comparableMonths = fuelMonthFilter === "__all" ? FUEL_MONTH_ORDER.slice(0, latestMonthIndex + 1) : [fuelMonthFilter];
  const lastTwoMonths = comparableMonths.slice(-2);

  const inView = (r: FuelRow) => view === "overall" || fuelRegion(r.grid) === view;
  const inGrid = (r: FuelRow) => gridFilter === "__all" || r.grid === gridFilter;
  const scoped = useMemo(() => rows.filter(r => inView(r) && inGrid(r)), [rows, view, gridFilter]);
  const scopedSites = useMemo(() => siteRows.filter(r => inView(r) && inGrid(r)), [siteRows, view, gridFilter]);

  const grids = useMemo(() => Array.from(new Set(rows.filter(inView).map(r => r.grid).filter(g => g && g !== "MDV"))).sort(), [rows, view]);

  useEffect(() => {
    if (gridFilter !== "__all" && !grids.includes(gridFilter)) setGridFilter("__all");
  }, [view, grids, gridFilter]);
  useEffect(() => {
    if (allSitesGrid !== "__all" && !grids.includes(allSitesGrid)) setAllSitesGrid("__all");
  }, [view, grids, allSitesGrid]);

  const isComparable = (r: FuelRow) => comparableMonths.includes(fuelMonthLabel(r.month));
  const totalFor = (source: FuelRow[], year: number) => source.filter(r => r.year === year && isComparable(r)).reduce((s, r) => s + r.filledQty, 0);

  // Reconciliation: every record is assigned to C-1, C-6 or Unmapped / Other.
  // MTD comparisons use the latest recorded date in the current-year month.
  const latestFuelDate = useMemo(() => rows.filter(r => r.year === currentYear && r.date && fuelMonthLabel(r.month) === FUEL_MONTH_ORDER[latestMonthIndex]).reduce<Date | null>((latest,r) => !latest || (r.date && r.date > latest) ? r.date : latest, null), [rows,currentYear,latestMonthIndex]);
  const sameDay = latestFuelDate?.getDate() ?? 31;
  const currentMonthKey = FUEL_MONTH_ORDER[latestMonthIndex];
  // Fixed previous-year full-month baseline; current-year remains month-to-date.
  const sameDateTotals = useMemo(() => {
    const eligible = scoped.filter(r => comparableMonths.includes(fuelMonthLabel(r.month)));
    return {
      previous: eligible.filter(r => r.year === previousYear).reduce((a,r)=>a+r.filledQty,0),
      current: eligible.filter(r => r.year === currentYear && (fuelMonthLabel(r.month) !== currentMonthKey || (r.date && r.date.getDate() <= sameDay))).reduce((a,r)=>a+r.filledQty,0),
    };
  }, [scoped, comparableMonths.join("|"), currentMonthKey, sameDay, previousYear,currentYear]);
  const sameDateSaving = sameDateTotals.previous - sameDateTotals.current;
  const sameDatePct = sameDateTotals.previous ? sameDateSaving / sameDateTotals.previous * 100 : 0;
  const previousMonthKey = FUEL_MONTH_ORDER[Math.max(0, latestMonthIndex - 1)];
  const momCurrent = scoped.filter(r => r.year === currentYear && fuelMonthLabel(r.month) === currentMonthKey && r.date && r.date.getDate() <= sameDay).reduce((a,r)=>a+r.filledQty,0);
  const momPrevious = scoped.filter(r => r.year === currentYear && fuelMonthLabel(r.month) === previousMonthKey && r.date && r.date.getDate() <= sameDay).reduce((a,r)=>a+r.filledQty,0);
  const prevTotal = totalFor(scoped, previousYear);
  const currTotal = totalFor(scoped, currentYear);
  const saving = prevTotal - currTotal;
  const savingPct = prevTotal ? (saving / prevTotal) * 100 : 0;
  // Reconcile displayed totals with the raw Google Sheet records.
  const reconciliation = useMemo(() => {
    const raw = (data?.rows ?? []) as Record<string, any>[];
    const result = { previous: 0, current: 0, excluded: 0, excludedLitres: 0, missingGridLitres: 0 };
    raw.forEach(row => {
      const yr = fuelNumber(row["Year"]);
      const month = fuelMonthLabel(row["Month"]) || fuelMonthLabel(row["Month_1"]) || fuelMonthLabel(row["Month 2"]);
      const qty = fuelNumber(row["Fuel Quantity Filled"]);
      if (yr !== previousYear && yr !== currentYear) return;
      if (!month || !comparableMonths.includes(month)) { result.excluded++; result.excludedLitres += qty; return; }
      if (yr === previousYear) result.previous += qty;
      if (yr === currentYear) result.current += qty;
      if (!String(row["Grid"] ?? "").trim()) result.missingGridLitres += qty;
    });
    return result;
  }, [data, previousYear, currentYear, comparableMonths.join("|")]);
  const reconciliationMismatch = view === "overall" && gridFilter === "__all" && (Math.abs(prevTotal-reconciliation.previous)>0.01 || Math.abs(currTotal-reconciliation.current)>0.01);


  const monthData = useMemo(() => comparableMonths.map(month => {
    const p = scoped.filter(r => r.year === previousYear && fuelMonthLabel(r.month) === month).reduce((s,r) => s + r.filledQty,0);
    const c = scoped.filter(r => r.year === currentYear && fuelMonthLabel(r.month) === month).reduce((s,r) => s + r.filledQty,0);
    return { month, previous: p, current: c, saving: p - c };
  }), [scoped, previousYear, currentYear, comparableMonths.join("|")]);

  const groupSummary = (source: FuelRow[], keyFn: (r: FuelRow) => string) => {
    const map = new Map<string, { key: string; previous: number; current: number }>();
    source.filter(isComparable).forEach(r => {
      const key = keyFn(r);
      if (!key) return;
      if (!map.has(key)) map.set(key, { key, previous: 0, current: 0 });
      const x = map.get(key)!;
      if (r.year === previousYear) x.previous += r.filledQty;
      if (r.year === currentYear) x.current += r.filledQty;
    });
    return Array.from(map.values()).map(x => ({
      ...x,
      saving: x.previous - x.current,
      savingPct: x.previous ? ((x.previous - x.current) / x.previous) * 100 : 0,
    }));
  };

  const regionSummary = useMemo(() => {
    const eligible = scoped.filter(r => comparableMonths.includes(fuelMonthLabel(r.month)) &&
      (fuelMonthLabel(r.month) !== currentMonthKey || (r.date && r.date.getDate() <= sameDay)));
    return groupSummary(eligible, r => fuelRegion(r.grid) === "Other" ? "Unmapped / Other" : fuelRegion(r.grid));
  }, [scoped, previousYear, currentYear, comparableMonths.join("|"), currentMonthKey, sameDay]);
  const gridSummary = useMemo(() => groupSummary(rows.filter(r => r.grid !== "MDV"), r => r.grid).sort((a,b) => a.key.localeCompare(b.key)), [rows, previousYear, currentYear, comparableMonths.join("|")]);
  const scopedGridSummary = useMemo(() => gridSummary.filter(x => view === "overall" || fuelRegion(x.key) === view), [gridSummary, view]);
  const visibleGridSummary = useMemo(() => scopedGridSummary.filter(x => {
    if (gridTableView === "saving") return x.saving > 0;
    if (gridTableView === "increase") return x.saving < 0;
    return true;
  }), [scopedGridSummary, gridTableView]);

  const siteSummary = useMemo(() => {
    const map = new Map<string, { siteId:string; grid:string; previous:number; current:number; lastTwo:number }>();
    scopedSites.forEach(r => {
      const key = `${r.siteId}|${r.grid}`;
      if (!map.has(key)) map.set(key,{siteId:r.siteId,grid:r.grid,previous:0,current:0,lastTwo:0});
      const x=map.get(key)!;
      if (r.year === previousYear && isComparable(r)) x.previous += r.filledQty;
      if (r.year === currentYear && isComparable(r)) x.current += r.filledQty;
      if (r.year === currentYear && lastTwoMonths.includes(fuelMonthLabel(r.month))) x.lastTwo += r.filledQty;
    });
    return Array.from(map.values()).map(x => ({
      ...x,
      variance: x.current - x.previous,
      saving: x.previous - x.current,
      yoyPct: x.previous ? ((x.current - x.previous) / x.previous) * 100 : 0,
    }));
  }, [scopedSites, previousYear, currentYear, comparableMonths.join("|"), lastTwoMonths.join("|")]);

  const allGridSites = useMemo(() => {
    const base = siteSummary.filter(x => allSitesGrid === "__all" || x.grid === allSitesGrid);
    return base
      .filter(x => !allSitesSearch.trim() || `${x.siteId} ${x.grid}`.toLowerCase().includes(allSitesSearch.trim().toLowerCase()))
      .sort((a,b) => b.current - a.current);
  }, [siteSummary, allSitesGrid, allSitesSearch]);

  const allGridSitesExport = useMemo(() => allGridSites.map((x,i) => ({
    Rank: i + 1,
    "Site ID": x.siteId,
    Grid: x.grid,
    [`${previousYear} Fuel (L)`]: Math.round(x.previous),
    [`${currentYear} Fuel (L)`]: Math.round(x.current),
    "Saving / (Increase) L": Math.round(x.saving),
    "Saving %": x.previous ? `${((x.saving/x.previous)*100).toFixed(2)}%` : "0.00%",
    "Last 2 Months (L)": Math.round(x.lastTwo),
    Status: x.saving > 0 ? "Saving" : x.saving < 0 ? "Increase" : "Flat",
  })), [allGridSites, previousYear, currentYear]);

  const gridDrillSummary = useMemo(() => {
    return scopedGridSummary.map(g => {
      const sites = siteSummary.filter(x => x.grid === g.key);
      return {
        ...g,
        siteCount: sites.length,
        lastTwo: sites.reduce((a,x)=>a+x.lastTwo,0),
      };
    }).sort((a,b) => a.key.localeCompare(b.key));
  }, [scopedGridSummary, siteSummary]);

  const drilledSites = useMemo(() => {
    if (!drillGrid) return [];
    return siteSummary
      .filter(x => x.grid === drillGrid)
      .filter(x => !allSitesSearch.trim() || x.siteId.toLowerCase().includes(allSitesSearch.trim().toLowerCase()))
      .sort((a,b) => b.current - a.current);
  }, [siteSummary, drillGrid, allSitesSearch]);


  const worstYtd = useMemo(() => [...siteSummary].sort((a,b) => b.current - a.current).slice(0,20), [siteSummary]);
  const worstLastTwo = useMemo(() => [...siteSummary].sort((a,b) => b.lastTwo - a.lastTwo).slice(0,20), [siteSummary]);
  const persistent = useMemo(() => {
    const prevTop = new Set([...siteSummary].sort((a,b) => b.previous - a.previous).slice(0,20).map(x => x.siteId));
    return [...siteSummary].filter(x => prevTop.has(x.siteId)).sort((a,b) => b.current - a.current).slice(0,20);
  }, [siteSummary]);

  // Default to the actual calendar month even when the latest imported Fuel History
  // has not yet received records for that month. Allow historical month review.
  const [selectedFuelMonth, setSelectedFuelMonth] = useState<string | null>(null);
  const calendarMonthIndex = currentYear === new Date().getFullYear()
    ? new Date().getMonth()
    : latestMonthIndex;
  const availableFuelMonthIndex = Math.max(latestMonthIndex, calendarMonthIndex);
  // Current month fuel summary — calendar month by default, historical selection optional.
  const currentMonthName = selectedFuelMonth || FUEL_MONTH_ORDER[calendarMonthIndex] || "Nov";
  const currentMonthLabel = `${currentMonthName}-${String(currentYear).slice(-2)}`;

  // Ownership mapping from Deviation Fuel site master; current-month filters cascade.
  const [monthCO,setMonthCO]=useState("__all");
  const [monthGTL,setMonthGTL]=useState("__all");
  const [monthLead,setMonthLead]=useState("__all");
  // Site ownership MUST come from Cell AVB Sheet1, not Deviation Fuel.
  const normalizeSiteKey=(value:unknown)=>String(value??"").trim().match(/\d{3,6}/)?.[0]||String(value??"").trim().toLowerCase();
  const ownership = useMemo(()=>{
    const map=new Map<string,{co:string;gtl:string;lead:string}>();
    (sheet1Data?.rows||[]).forEach((row:Record<string,any>)=>{
      const pick=(...names:string[])=>{
        for(const name of names){
          const key=Object.keys(row).find(k=>k.trim().toLowerCase()===name.toLowerCase());
          if(key && String(row[key]??"").trim())return String(row[key]).trim();
        }
        return "";
      };
      const rawId=pick("Site ID","SITE ID","Site ID Name","Site","Site_ID");
      const id=rawId.match(/\d{3,6}/)?.[0]||rawId.trim();
      if(!id)return;
      map.set(normalizeSiteKey(id),{
        co:pick("Cluster Owner","CO")||"Unassigned",
        gtl:pick("MS GTL","GTL")||"Unassigned",
        lead:pick("Zone Lead","ZoneLead")||"Unassigned"
      });
    });
    return map;
  },[sheet1Data]);
  // Authoritative ownership mapping from the live Cell AVB site master.
  const [liveZoneLeads,setLiveZoneLeads]=useState<Map<string,string>>(new Map());
  useEffect(()=>{
    let active=true;
    const load=async()=>{
      try{
        const env=(import.meta as any).env||{};
        const base=String(env.VITE_SUPABASE_URL||"").replace(/\/$/,"");
        const key=String(env.VITE_SUPABASE_PUBLISHABLE_KEY||env.VITE_SUPABASE_ANON_KEY||"");
        const raw=sessionStorage.getItem("cell_avb_supabase_session");
        const session=raw?JSON.parse(raw):null;
        if(!base||!key)return;
        // PostgREST caps a single response (typically 1,000 rows), even with
        // limit=10000. Page through the entire master or late-listed sites
        // silently appear as "Unassigned" in the dispersion report.
        const map=new Map<string,string>();
        for(let offset=0;offset<20000;offset+=1000){
          const params=new URLSearchParams({select:'"Site ID","Zone Lead"',order:'"Site ID".asc',limit:"1000",offset:String(offset)});
          const response=await fetch(`${base}/rest/v1/cell_avb_c1_c6_site_master?${params}`,{headers:{apikey:key,Authorization:`Bearer ${session?.access_token||key}`}});
          if(!response.ok)throw new Error(`Cell AVB ownership HTTP ${response.status}`);
          const records=await response.json();
          for(const record of records){const id=normalizeSiteKey(record["Site ID"]);const lead=String(record["Zone Lead"]||"").trim();if(id&&lead)map.set(id,lead)}
          if(records.length<1000)break;
        }
        if(active)setLiveZoneLeads(map);
      }catch(e){console.warn("Zone Lead master could not load",e)}
    };
    load();
    const timer=window.setInterval(()=>{if(document.visibilityState==="visible")load()},60000);
    return()=>{active=false;window.clearInterval(timer)};
  },[]);
  const monthUnfiltered = useMemo(()=>rows.filter(r=>r.year===currentYear &&
    fuelMonthLabel(r.month)===currentMonthName &&
    (view==="overall"||fuelRegion(r.grid)===view) &&
    (gridFilter==="__all"||r.grid===gridFilter)),[rows,currentYear,currentMonthName,view,gridFilter]);
  const monthOwnerRows=useMemo(()=>monthUnfiltered.map(r=>({r,o:ownership.get(normalizeSiteKey(r.siteId))||
    {co:"Unassigned",gtl:"Unassigned",lead:"Unassigned"}})),[monthUnfiltered,ownership]);
  const monthCOOptions=useMemo(()=>[...new Set(monthOwnerRows.map(x=>x.o.co).filter(x=>x!=="Unassigned"))].sort(),[monthOwnerRows]);
  const monthGTLOptions=useMemo(()=>[...new Set(monthOwnerRows.filter(x=>monthCO==="__all"||x.o.co===monthCO).map(x=>x.o.gtl).filter(x=>x!=="Unassigned"))].sort(),[monthOwnerRows,monthCO]);
  const monthLeadOptions=useMemo(()=>[...new Set(monthOwnerRows.filter(x=>(monthCO==="__all"||x.o.co===monthCO)&&(monthGTL==="__all"||x.o.gtl===monthGTL)).map(x=>x.o.lead).filter(x=>x!=="Unassigned"))].sort(),[monthOwnerRows,monthCO,monthGTL]);
  const currentMonthRows = useMemo(() => rows.filter(r =>
    r.year === currentYear &&
    fuelMonthLabel(r.month) === currentMonthName &&
    (view === "overall" || fuelRegion(r.grid) === view) &&
    (gridFilter === "__all" || r.grid === gridFilter) &&
    (monthCO==="__all"||ownership.get(normalizeSiteKey(r.siteId))?.co===monthCO) &&
    (monthGTL==="__all"||ownership.get(normalizeSiteKey(r.siteId))?.gtl===monthGTL) &&
    (monthLead==="__all"||ownership.get(normalizeSiteKey(r.siteId))?.lead===monthLead)
  ), [rows, currentYear, currentMonthName, view, gridFilter, monthCO,monthGTL,monthLead,ownership]);

  const currentMonthSiteRows = useMemo(() =>
    currentMonthRows.filter(r => !r.siteId.toLowerCase().startsWith("mobile dg")),
    [currentMonthRows]
  );

  const [topFuelLimit,setTopFuelLimit]=useState(20);
  const topCurrentMonthSites=useMemo(()=>{
    const grouped=new Map<string,{siteId:string;grid:string;total:number;fills:number;latest:Date|null}>();
    currentMonthSiteRows.filter(r=>r.siteId.trim()&&r.filledQty>0).forEach(r=>{
      const key=`${r.grid.trim().toUpperCase()}|${r.siteId.trim().toUpperCase()}`;
      const item=grouped.get(key)||{siteId:r.siteId.trim(),grid:r.grid,total:0,fills:0,latest:null};
      item.total+=r.filledQty;item.fills++;
      if(r.date&&(!item.latest||r.date>item.latest))item.latest=r.date;
      grouped.set(key,item);
    });
    return [...grouped.values()].sort((a,b)=>b.total-a.total||a.siteId.localeCompare(b.siteId));
  },[currentMonthSiteRows]);
  const topFuelExport=topCurrentMonthSites.map((r,i)=>({Rank:i+1,"Site ID":r.siteId,Grid:r.grid,"Fuel Filled (L)":r.total,"Fill Events":r.fills,"Latest Fuel Date":r.latest?.toLocaleDateString("en-GB")||"—"}));
  // Current Month site query searches the complete Fuel History, across all months/years.
  const [currentFuelSiteQuery, setCurrentFuelSiteQuery] = useState("");
  const fuelSiteHistory = useMemo(() => {
    const q = currentFuelSiteQuery.trim().toLowerCase();
    if (!q) return [];
    return rows.filter(r => r.siteId.trim().toLowerCase() === q)
      .sort((a,b) => (b.date?.getTime() ?? 0)-(a.date?.getTime() ?? 0));
  }, [rows,currentFuelSiteQuery]);
  const fuelSiteHistoryDetails = useMemo(() => fuelSiteHistory.map((r,i) => {
    const older = fuelSiteHistory.slice(i+1).find(x=>x.date && r.date && x.date.getTime()<r.date.getTime());
    const daysBetween = older?.date && r.date
      ? (r.date.getTime()-older.date.getTime()) / 86400000 : null;
    const estimatedUsed = older ? Math.max(0,older.beforeQty+older.filledQty-r.beforeQty) : null;
    return {...r, afterQty:r.beforeQty+r.filledQty, estimatedUsed, daysBetween,
      consumedPerDay:estimatedUsed!==null && daysBetween!==null && daysBetween>0
        ? estimatedUsed/daysBetween : null};
  }),[fuelSiteHistory]);
  const fuelSiteHistoryExport = useMemo(() => fuelSiteHistoryDetails.map((r,i)=>({
    "No":i+1,"Site ID":r.siteId,"Grid":r.grid,"Month":r.month,"Year":r.year,
    "Refueling Date":r.refuelingTime,"Before Fuel (L)":r.beforeQty,
    "Fuel Filled (L)":r.filledQty,"Total After Fill (L)":r.afterQty,
    "Estimated Consumption Since Previous Ticket (L)":r.estimatedUsed??"",
    "Days Between Refills":r.daysBetween??"",
    "Consumption Per Day (L/day)":r.consumedPerDay??""
  })),[fuelSiteHistoryDetails]);
  const currentMonthUnknownDateRows = currentMonthRows.filter(r => !r.date && r.filledQty > 0);
  const currentMonthDates = useMemo(() => {
    const days = new Set<number>();
    currentMonthRows.forEach(r => { if (r.date) days.add(r.date.getDate()); });
    return Array.from(days).sort((a,b) => a-b);
  }, [currentMonthRows]);

  const currentMonthGridMatrix = useMemo(() => {
    const map = new Map<string, Record<string, number>>();
    currentMonthRows.filter(r => r.grid && r.grid !== "MDV").forEach(r => {
      if (!map.has(r.grid)) map.set(r.grid, {});
      const obj = map.get(r.grid)!;
      const key = r.date ? String(r.date.getDate()) : "Unknown";
      obj[key] = (obj[key] || 0) + r.filledQty;
    });
    return Array.from(map.entries()).map(([grid, days]) => ({
      grid, days, total: Object.values(days).reduce((a,b) => a + Number(b), 0)
    })).sort((a,b) => a.grid.localeCompare(b.grid));
  }, [currentMonthRows]);

  const currentMonthDaySummary = useMemo(() => currentMonthDates.map(day => {
    const dayRows = currentMonthRows.filter(r => r.date?.getDate() === day);
    return {
      day,
      date: `${String(day).padStart(2,"0")}-${currentMonthName}-${String(currentYear).slice(-2)}`,
      fuel: dayRows.reduce((a,r) => a + r.filledQty, 0),
      fills: dayRows.filter(r => r.filledQty > 0).length,
      sites: new Set(dayRows.filter(r => !r.siteId.toLowerCase().startsWith("mobile dg")).map(r => r.siteId)).size,
    };
  }), [currentMonthRows, currentMonthDates, currentMonthName, currentYear]);

  const currentMonthTotal = currentMonthRows.reduce((a,r) => a + r.filledQty, 0);
  const currentMonthSites = new Set(currentMonthSiteRows.map(r => r.siteId)).size;
  const currentMonthFills = currentMonthRows.filter(r => r.filledQty > 0).length;
  const currentMonthAvgDay = currentMonthDates.length ? currentMonthTotal / currentMonthDates.length : 0;

  // October fuel control: regional budget and per-DG planning benchmark are distinct.
  // DG category inventory is sourced from Deviation Fuel (reconciliation-covered sites),
  // not inferred from refueling events, which omit DGs that received no fuel.
  const octoberFuelBudget = 28000;
  const perDgMonthlyTarget = 170;
  const [currentFuelSeverity,setCurrentFuelSeverity]=useState<Map<string,string>>(new Map());
  const [fuelSeverityRevision,setFuelSeverityRevision]=useState(0);
  useEffect(()=>{
    let active=true;
    const load=async()=>{
      try{
        const env=(import.meta as any).env||{};
        const base=String(env.VITE_SUPABASE_URL||"").replace(/\/$/,"");
        const key=String(env.VITE_SUPABASE_PUBLISHABLE_KEY||env.VITE_SUPABASE_ANON_KEY||"");
        const raw=sessionStorage.getItem("cell_avb_supabase_session");
        const session=raw?JSON.parse(raw):null;
        if(!base||!key||!session?.access_token)return;
        const map=new Map<string,string>();
        for(let offset=0;offset<20000;offset+=1000){
          const p=new URLSearchParams({select:"site_id,severity",order:"site_id.asc",limit:"1000",offset:String(offset)});
          const response=await fetch(base+"/rest/v1/cell_avb_fuel_site_severity?"+p,{headers:{apikey:key,Authorization:"Bearer "+session.access_token}});
          if(!response.ok)throw Error("Severity HTTP "+response.status);
          const records=await response.json();
          records.forEach((x:{site_id:string;severity:string})=>map.set(normalizeSiteKey(x.site_id),x.severity));
          if(records.length<1000)break;
        }
        if(active){setCurrentFuelSeverity(previous=>{const changed=previous.size!==map.size||[...map].some(([id,value])=>previous.get(id)!==value);if(changed)setFuelSeverityRevision(v=>v+1);return changed?map:previous;});}
      }catch(e){console.warn("Current fuel severity unavailable",e)}
    };
    void load();
    window.addEventListener("cell-avb-fuel-severity-updated",load);
    const timer=window.setInterval(()=>{if(document.visibilityState==="visible")void load()},60000);
    return()=>{active=false;window.removeEventListener("cell-avb-fuel-severity-updated",load);window.clearInterval(timer)};
  },[]);
  const dgInventory = useMemo(() => {
    const unique = new Map<string, FuelDeviationSite>();
    parseDeviationSites(deviationData).forEach(site => {
      if (!site.grid || !site.siteId) return;
      if (view !== "overall" && fuelRegion(site.grid) !== view) return;
      if (gridFilter !== "__all" && site.grid !== gridFilter) return;
      if (monthCO!=="__all" && (ownership.get(normalizeSiteKey(site.siteId))?.co||"Unassigned")!==monthCO) return;
      if (monthGTL!=="__all" && (ownership.get(normalizeSiteKey(site.siteId))?.gtl||"Unassigned")!==monthGTL) return;
      if (monthLead!=="__all" && (ownership.get(normalizeSiteKey(site.siteId))?.lead||"Unassigned")!==monthLead) return;
      unique.set(`${site.grid}:${site.siteId}`, {...site,hubType:currentFuelSeverity.get(normalizeSiteKey(site.siteId))||site.hubType});
    });
    return Array.from(unique.values());
  }, [deviationData, view, gridFilter, monthCO, monthGTL, monthLead, ownership, currentFuelSeverity]);
  const [monthPanel,setMonthPanel]=useState<"summary"|"zero">("summary");
  const [zeroRevenue,setZeroRevenue]=useState<string[]>([]);
  const zeroMonthNow=new Date();
  const zeroMonthYear=zeroMonthNow.getFullYear();
  const zeroMonthName=FUEL_MONTH_ORDER[zeroMonthNow.getMonth()];
  const zeroMonthRows=useMemo(()=>{
    const totals=new Map<string,number>();
    const latest=new Map<string,typeof rows[number]>();
    for(const r of rows){
      const id=normalizeSiteKey(r.siteId);
      if(r.year===zeroMonthYear&&fuelMonthLabel(r.month)===zeroMonthName) totals.set(id,(totals.get(id)||0)+r.filledQty);
      const old=latest.get(id);
      if(r.filledQty>0&&r.date&&r.date.getTime()<=Date.now()&&(!old?.date||r.date>old.date))latest.set(id,r);
    }
    const unique=new Map<string,FuelDeviationSite>();
    for(const site of dgInventory)if(fuelRegion(site.grid)!=="Other")unique.set(normalizeSiteKey(site.siteId),site);
    return [...unique.entries()].filter(([id])=>(totals.get(id)||0)===0).map(([id,site])=>{
      const last=latest.get(id),o=ownership.get(id);
      return {"Site ID":site.siteId,"Revenue Category":site.revenue||"Unassigned","Sub-region":fuelRegion(site.grid),Grid:site.grid,CO:o?.co||site.owner,GTL:o?.gtl||site.gtl,"Zone Lead":liveZoneLeads.get(id)||o?.lead||site.lead,"Last Fueling Date":last?.date?.toLocaleDateString("en-GB")||"","Last Fuel Filled (L)":last?.filledQty??"","Days Since Last Fueling":last?.date?Math.floor((Date.now()-last.date.getTime())/86400000):"","Current Month Fuel (L)":0};
    });
  },[rows,dgInventory,ownership,liveZoneLeads,zeroMonthYear,zeroMonthName]);
  const zeroRevenueOptions=[...new Set(zeroMonthRows.map(r=>r["Revenue Category"]))].sort();
  const zeroFiltered=zeroMonthRows.filter(r=>!zeroRevenue.length||zeroRevenue.includes(r["Revenue Category"]));
  const dgCategory = (raw: string) => {
    const v = raw.toLowerCase().replace(/\s+/g, " ").trim();
    if (v.includes("ptn")) return "PTN Node";
    if (v.includes("critical")) return "Critical Hub";
    if (v.includes("major")) return "Major Hub";
    if (v.includes("minor")) return "Minor Hub";
    if (v.includes("single")) return "Single";
    return "Other";
  };
  const fuelDayDetail = useMemo(() => {
    if (selectedFuelDay === null) return [];
    const categoryMap = new Map(dgInventory.map(s => [normalizeSiteKey(s.siteId), dgCategory(s.hubType)]));
    const sites = new Map<string, {siteId:string;grid:string;category:string;fuel:number;fills:number;lastTime:string}>();
    currentMonthRows.filter(r => r.date?.getDate() === selectedFuelDay && r.filledQty > 0).forEach(r => {
      const key = normalizeSiteKey(r.siteId);
      const existing = sites.get(key);
      if (existing) {
        existing.fuel += r.filledQty;
        existing.fills++;
        if (r.date && r.date.getTime() > (fuelDate(existing.lastTime)?.getTime() ?? 0)) existing.lastTime = r.refuelingTime;
      } else sites.set(key, {siteId:r.siteId,grid:r.grid,category:categoryMap.get(key) || "Unmatched",fuel:r.filledQty,fills:1,lastTime:r.refuelingTime});
    });
    return [...sites.values()].sort((a,b)=>b.fuel-a.fuel);
  }, [selectedFuelDay,currentMonthRows,dgInventory]);
  const selectedFuelDayLabel = selectedFuelDay === null ? "" : `${String(selectedFuelDay).padStart(2,"0")}-${currentMonthName}-${String(currentYear).slice(-2)}`;
  const currentMonthDgGridSummary = useMemo(() => {
    const byGrid = new Map<string, {grid:string; ids:Set<string>; ptn:number; critical:number; single:number; minor:number; major:number; other:number}>();
    dgInventory.forEach(site => {
      const g = byGrid.get(site.grid) || {grid:site.grid,ids:new Set<string>(),ptn:0,critical:0,single:0,minor:0,major:0,other:0};
      if (g.ids.has(site.siteId)) return;
      g.ids.add(site.siteId);
      const type = dgCategory(site.hubType);
      if (type === "PTN Node") g.ptn++;
      else if (type === "Critical Hub") g.critical++;
      else if (type === "Single") g.single++;
      else if (type === "Minor Hub") g.minor++;
      else if (type === "Major Hub") g.major++;
      else g.other++;
      byGrid.set(site.grid,g);
    });
    const fuel = new Map(currentMonthGridMatrix.map(r=>[r.grid,r.total]));
    // Count each DG site only once, and only if it received positive fuel this month.
    const fueledIdsByGrid = new Map<string, Set<string>>();
    currentMonthSiteRows.filter(r => r.filledQty > 0).forEach(r => {
      const key = r.grid.trim().toUpperCase();
      const id = r.siteId.trim().toLowerCase();
      if (!key || !id || id.startsWith("mobile dg")) return;
      if (!fueledIdsByGrid.has(key)) fueledIdsByGrid.set(key, new Set());
      fueledIdsByGrid.get(key)!.add(id);
    });
    return Array.from(byGrid.values()).map(g=>{
      const totalDGs = g.ids.size;
      const fueled = fuel.get(g.grid) || 0;
      const fueledDGs = fueledIdsByGrid.get(g.grid.trim().toUpperCase())?.size ?? 0;
      return {...g,totalDGs,fueledDGs,fueled,target:fueledDGs*perDgMonthlyTarget,perDG:fueledDGs?fueled/fueledDGs:0};
    }).sort((a,b)=>a.grid.localeCompare(b.grid));
  }, [dgInventory,currentMonthGridMatrix,currentMonthSiteRows]);
  const currentMonthDgExport = currentMonthDgGridSummary.map(g=>({
    Grid:g.grid,"Total DGs (Recon Sheet)":g.totalDGs,"Unique Fueled DGs":g.fueledDGs,"PTN Node":g.ptn,
    "Critical Hub (10++)":g.critical,Single:g.single,"Minor Hub (1-4)":g.minor,
    "Major Hub (5-10)":g.major,"Other / Unclassified":g.other,
    "Monthly Fuel Filled (L)":g.fueled,"Fuel / DG (L)":Number(g.perDG.toFixed(2)),
    "Benchmark / DG (L)":perDgMonthlyTarget,"DG Benchmark Total (L)":g.target,
    "Difference vs DG Benchmark (L)":Number((g.fueled-g.target).toFixed(2)),
  }));
  // Attribute ACTUAL monthly refueling litres by matching Fuel History site IDs to
  // Deviation Fuel HUB/Single. Unmatched records remain visible, not silently assigned.
  const currentMonthCategoryFuel = useMemo(() => {
    const bySite = new Map(dgInventory.map(s => [s.siteId.trim().toLowerCase(), dgCategory(s.hubType)]));
    const categories = ["PTN Node", "Critical Hub", "Single", "Minor Hub", "Major Hub", "Other", "Unmatched / Mobile DG"];
    const gridNames = [...new Set([...currentMonthDgGridSummary.map(g=>g.grid), ...currentMonthRows.map(r=>r.grid).filter(Boolean)])].sort();
    const matrix = gridNames.map(grid => {
      const values: Record<string,number> = Object.fromEntries(categories.map(c=>[c,0]));
      currentMonthRows.filter(r=>r.grid===grid).forEach(r=>{
        const category = bySite.get(r.siteId.trim().toLowerCase()) || "Unmatched / Mobile DG";
        values[category] += r.filledQty;
      });
      const total = categories.reduce((sum,c)=>sum+values[c],0);
      const dominant = [...categories].sort((a,b)=>values[b]-values[a])[0];
      return {grid,values,total,dominant};
    });
    const totals: Record<string,number> = Object.fromEntries(categories.map(c=>[c,0]));
    matrix.forEach(row=>categories.forEach(c=>{totals[c]+=row.values[c]}));
    return {categories,matrix,totals};
  }, [dgInventory,currentMonthDgGridSummary,currentMonthRows]);
  const currentMonthCategoryExport = currentMonthCategoryFuel.matrix.map(r=>({Grid:r.grid,...Object.fromEntries(currentMonthCategoryFuel.categories.map(c=>[`${c} Fuel (L)`,Number(r.values[c].toFixed(2))])),"Total Fuel (L)":Number(r.total.toFixed(2)),"Highest Fuel Category":r.dominant}));
  // Category grid drill-down: show all recon inventory sites, plus unmatched fuel-history sites.
  const categoryGridSites = useMemo(() => {
    if (!categoryDrillGrid) return [];
    const inventory = dgInventory.filter(s => s.grid === categoryDrillGrid);
    const siteMap = new Map<string, {siteId:string; category:string; total:number; fills:number; lastDate:string; source:string}>();
    inventory.forEach(s => siteMap.set(s.siteId.trim().toLowerCase(), {siteId:s.siteId,category:dgCategory(s.hubType),total:0,fills:0,lastDate:"",source:"DG inventory"}));
    currentMonthRows.filter(r => r.grid === categoryDrillGrid).forEach(r => {
      const key = r.siteId.trim().toLowerCase();
      const item = siteMap.get(key) || {siteId:r.siteId,category:"Unmatched / Mobile DG",total:0,fills:0,lastDate:"",source:"Fuel History only"};
      item.total += r.filledQty;
      if (r.filledQty > 0) item.fills++;
      if (r.date) {
        const dateText = r.date.toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric"});
        const dateKey = r.date.getTime();
        const prior = (item as any)._lastTimestamp || 0;
        if (dateKey > prior) {item.lastDate=dateText;(item as any)._lastTimestamp=dateKey;}
      }
      siteMap.set(key,item);
    });
    return Array.from(siteMap.values()).sort((a,b)=>b.total-a.total || a.siteId.localeCompare(b.siteId));
  }, [categoryDrillGrid,dgInventory,currentMonthRows]);
  const categoryFuelHistory = useMemo(() => {
    const map = new Map<string, {previousDate:string; previousFilled:number|null; previousBefore:number|null; previousTotal:number|null; latestBefore:number|null; latestTotal:number|null; estimatedConsumption:number|null; previousMonthFuel:number; previousMonth:string}>();
    if (!categoryDrillGrid) return map;
    const monthIndex = FUEL_MONTH_ORDER.indexOf(currentMonthName);
    const previousMonth = FUEL_MONTH_ORDER[(monthIndex+11)%12];
    const previousYear = monthIndex===0 ? currentYear-1 : currentYear;
    const ids = new Set(categoryGridSites.map(s=>s.siteId.trim().toLowerCase()));
    ids.forEach(id => {
      const all = rows.filter(r=>r.siteId.trim().toLowerCase()===id && r.date && r.filledQty>0)
        .sort((a,b)=>a.date!.getTime()-b.date!.getTime());
      const current = all.filter(r=>r.year===currentYear && r.month===currentMonthName);
      const last = current[current.length-1];
      const preceding = last ? all.filter(r=>r.date!.getTime()<last.date!.getTime()).slice(-1)[0] : all.slice(-1)[0];
      const consumption = last && preceding ? Math.max(0,preceding.beforeQty+preceding.filledQty-last.beforeQty) : null;
      map.set(id,{
        previousDate:preceding?.date?.toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric"})||"—",
        previousFilled:preceding?.filledQty??null,
        previousBefore:preceding?.beforeQty??null,
        previousTotal:preceding?preceding.beforeQty+preceding.filledQty:null,
        latestBefore:last?.beforeQty??null,
        latestTotal:last?last.beforeQty+last.filledQty:null,
        estimatedConsumption:consumption,
        previousMonthFuel:all.filter(r=>r.year===previousYear&&r.month===previousMonth).reduce((n,r)=>n+r.filledQty,0),
        previousMonth
      });
    });
    return map;
  },[categoryDrillGrid,categoryGridSites,rows,currentMonthName,currentYear]);
  const fuelHistoryNumber = (n:number|null|undefined) => n==null?"—":n.toLocaleString(undefined,{maximumFractionDigits:2});
  const categoryGridExport = useMemo(() => categoryGridSites.map((s,i)=>({
    Rank:i+1, Grid:categoryDrillGrid || "", "Site ID":s.siteId, "DG Category":s.category,
    "Fuel Poured (L)":Number(s.total.toFixed(2)), "Fill Events":s.fills,
    "Latest Fuel Date":s.lastDate || "—", "Previous Fuel Date":categoryFuelHistory.get(s.siteId.trim().toLowerCase())?.previousDate||"—", "Previous Filled (L)":categoryFuelHistory.get(s.siteId.trim().toLowerCase())?.previousFilled??"", "Previous Before (L)":categoryFuelHistory.get(s.siteId.trim().toLowerCase())?.previousBefore??"", "Previous Total (L)":categoryFuelHistory.get(s.siteId.trim().toLowerCase())?.previousTotal??"", "Latest Before (L)":categoryFuelHistory.get(s.siteId.trim().toLowerCase())?.latestBefore??"", "Latest Total (L)":categoryFuelHistory.get(s.siteId.trim().toLowerCase())?.latestTotal??"", "Estimated Consumption (L)":categoryFuelHistory.get(s.siteId.trim().toLowerCase())?.estimatedConsumption??"",
    "Monthly Target / DG (L)":perDgMonthlyTarget,
    "Over 170 L":s.total>perDgMonthlyTarget?"YES":"NO"
  })),[categoryGridSites,categoryDrillGrid,categoryFuelHistory]);
  const octoberBudgetRemaining = octoberFuelBudget - currentMonthTotal;

  const currentMonthMatrixExport = useMemo(() => currentMonthGridMatrix.map(row => {
    const obj: Record<string, any> = { Grid: row.grid };
    currentMonthDates.forEach(day => { obj[`${day}-${currentMonthName}`] = Math.round(row.days[String(day)] || 0); });
    obj["Total L"] = Math.round(row.total);
    return obj;
  }), [currentMonthGridMatrix, currentMonthDates, currentMonthName]);

  const currentMonthDrillSites = useMemo(() => {
    if (!monthDrillGrid) return [];
    const gridRows = currentMonthSiteRows.filter(r => r.grid === monthDrillGrid);
    const map = new Map<string, {siteId:string; days:Record<string,number>; total:number; fills:number}>();
    gridRows.forEach(r => {
      if (!r.date) return;
      const x = map.get(r.siteId) || {siteId:r.siteId,days:{},total:0,fills:0};
      const day = String(r.date.getDate());
      x.days[day] = (x.days[day] || 0) + r.filledQty;
      x.total += r.filledQty;
      if (r.filledQty > 0) x.fills += 1;
      map.set(r.siteId,x);
    });
    return Array.from(map.values()).sort((a,b)=>b.total-a.total);
  }, [currentMonthSiteRows, monthDrillGrid]);

  const currentMonthDrillTotal = currentMonthDrillSites.reduce((a,x)=>a+x.total,0);

  const currentMonthDrillExport = useMemo(() => currentMonthDrillSites.map((row,i) => {
    const out:any = {
      Rank:i+1,
      "Site ID":row.siteId,
      Grid:monthDrillGrid || "",
    };
    currentMonthDates.forEach(day => { out[`${day}-${currentMonthName}`] = Math.round(row.days[String(day)] || 0); });
    out[`${currentMonthName} Total L`] = Math.round(row.total);
    out["Fill Events"] = row.fills;
    out["Avg / Fill L"] = row.fills ? Math.round(row.total/row.fills) : 0;
    out["Grid Contribution %"] = currentMonthDrillTotal ? `${((row.total/currentMonthDrillTotal)*100).toFixed(1)}%` : "0.0%";
    return out;
  }), [currentMonthDrillSites,currentMonthDates,currentMonthName,monthDrillGrid,currentMonthDrillTotal]);

  const exportSummary = visibleGridSummary.map(x => ({
    Grid:x.key, [`${previousYear} Fuel (L)`]:Math.round(x.previous), [`${currentYear} Fuel (L)`]:Math.round(x.current),
    "Saving / (Increase) L":Math.round(x.saving), "Saving %":`${x.savingPct.toFixed(2)}%`,
  }));
  const exportWorst = worstYtd.map((x,i) => ({
    Rank:i+1,"Site ID":x.siteId,Grid:x.grid,[`${previousYear} Fuel (L)`]:Math.round(x.previous),
    [`${currentYear} Fuel (L)`]:Math.round(x.current),"YoY Increase / (Reduction)":Math.round(x.variance),
    "Last 2 Months (L)":Math.round(x.lastTwo)
  }));

  const tableClass = "w-full text-[15px]";
  const th = "px-4 py-3.5 text-left text-[12px] font-black uppercase tracking-wide text-white whitespace-nowrap";
  const td = "px-4 py-3 text-[14px] font-medium text-slate-800 whitespace-nowrap";

  // Fuel Management no longer requires a Google Sheet named Fuel History.\n  // The dashboard can render with an empty event payload while backend data is loading.

  return (
    <div className="fuel-premium min-h-screen bg-[#073B2A] text-slate-100 flex">

      <style>{`
        .fuel-premium .fuel-dashboard-main { position:relative; }
        .fuel-premium .fuel-dashboard-main::before { content:""; position:fixed; pointer-events:none; z-index:0; inset:0; opacity:.28;
          background-image:radial-gradient(circle at 1px 1px,rgba(37,99,235,.16) 1px,transparent 0),linear-gradient(125deg,rgba(59,130,246,.13),rgba(14,165,233,.09) 55%,rgba(99,102,241,.065));
          background-size:19px 19px,100% 100%; }
        .fuel-premium .fuel-dashboard-main > * {position:relative;z-index:1;}
        .fuel-premium .fuel-dashboard-main .bg-white,
        .fuel-premium .fuel-deviation-premium .bg-white { background-color:#fff !important; }
        .fuel-premium .fuel-dashboard-main > div.rounded-xl.bg-white,
        .fuel-premium .fuel-dashboard-main > section.rounded-xl.bg-white,
        .fuel-premium .fuel-dashboard-main > div.grid > div.rounded-xl.bg-white,
        .fuel-premium .fuel-dashboard-main > div.grid > div > div.rounded-xl.bg-white,
        .fuel-premium .fuel-deviation-premium > section.rounded-xl,
        .fuel-premium .fuel-deviation-premium > div.rounded-xl { 
          background-image:linear-gradient(138deg,#ffffff 0%,#eff6ff 65%,#dbeafe 100%) !important;
          border-color:#bfdbfe !important; border-radius:16px !important;
          box-shadow:0 3px 14px rgba(15,75,55,.075),0 1px 3px rgba(15,23,42,.035) !important;
        }
        .fuel-premium .fuel-deviation-premium > section.grid > div,
        .fuel-premium .fuel-deviation-premium > section.grid > div.rounded-xl {
          background-image:linear-gradient(125deg,#ffffff 0%,#dbeafe 100%) !important;
          border-radius:16px !important; border-color:#bfdbfe !important;
          box-shadow:0 3px 12px rgba(6,95,70,.07) !important;
        }
        .fuel-premium .fuel-deviation-premium > section.grid > div:nth-child(1),
        .fuel-premium .fuel-deviation-premium > section.grid > div:nth-child(2) {
          background-image:linear-gradient(125deg,#fff 0%,#fff0ef 100%) !important;
          border-color:#fecaca !important;
        }
        .fuel-premium .fuel-dashboard-main h2,
        .fuel-premium .fuel-dashboard-main h3 {letter-spacing:-.018em;}
        .fuel-premium .fuel-dashboard-main h3 {font-size:16px;font-weight:800;color:#0f3d31;}
        .fuel-premium .fuel-dashboard-main p.text-xs,
        .fuel-premium .fuel-dashboard-main .text-\[11px\] {color:#536579;}
        .fuel-premium .fuel-dashboard-main table {font-size:14px;}
        .fuel-premium .fuel-dashboard-main table thead {background:#065f46;color:#fff;}
        .fuel-premium .fuel-dashboard-main table tbody tr {transition:background-color .18s ease;}
        .fuel-premium .fuel-dashboard-main table tbody tr:hover {background:#e7f6ef !important;}
        .fuel-premium .fuel-dashboard-main button,
        .fuel-premium .fuel-dashboard-main select {transition:all .2s ease;}
        .fuel-premium .fuel-dashboard-main button:focus-visible,
        .fuel-premium .fuel-dashboard-main select:focus-visible,
        .fuel-premium .fuel-dashboard-main input:focus-visible {outline:2px solid #06b6d4;outline-offset:2px;}
        @media(max-width:1023px){.fuel-premium .fuel-dashboard-main::before{inset:0;}}
      `}</style>
      {fuelMenuOpen && <button type="button" aria-label="Close navigation" onClick={()=>setFuelMenuOpen(false)} className="fixed inset-0 z-40 bg-slate-950/50" />}
      {/* Fuel navigation is a temporary drawer; main dashboard always uses full width */}
      <aside className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col transition-transform duration-200 ${fuelMenuOpen ? "translate-x-0" : "-translate-x-full"} border-r border-emerald-900/60 bg-gradient-to-b from-[#064E3B] via-[#075E36] to-[#043927] `}>
        <div className="border-b border-emerald-300/15 p-5">
          <div className="mb-4 flex items-center justify-between"><button onClick={onBack} className="text-xs font-bold text-emerald-100/70 hover:text-white">← Home</button><button type="button" onClick={()=>setFuelMenuOpen(false)} aria-label="Close menu" className="rounded-lg border border-white/30 px-3 py-1 text-lg font-bold text-white">×</button></div>
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10"><Fuel className="h-6 w-6 text-emerald-400" /></div>
            <div><h1 className="font-black text-white">Fuel Management</h1><p className="text-[11px] text-slate-500">{previousYear} vs {currentYear} · Jan–{comparableMonths[comparableMonths.length-1]}</p></div>
          </div>
        </div>
        <nav className="flex-1 space-y-1 p-3">
          {([
            ["siteQuery","Site Query · Fuel Balance",FileSpreadsheet],
            ["summary","Overall Summary",LayoutDashboard],
            ["dispersion","Dispersion Summary",FileSpreadsheet],
            ["currentMonth",`Current Month · ${currentMonthLabel}`,CalendarDays],
            ["fuelAvailability","Current Fuel Availability",AlertTriangle],
            ["dg","DG Auto / Manual",FileSpreadsheet],
            ["reconciliation","Fuel Reconciliation",AlertTriangle],
            ["monthlyQuery","Monthly Fuel Query",Search],["pumpUplift","Pump Uplift & Dispersion",Fuel],
            ["alarmUpload","Data Upload",FileSpreadsheet],
            ["powerDuration","Power Duration · EASS",FileSpreadsheet],
            ["tprime","T-Prime Penalty",AlertTriangle],
            ["yesterday","Yesterday Fuel & Consumption",CalendarDays],
            ["weather","Weather & Rain Alerts",CloudRain],
          ] as const).map(([id,label,Icon]) => <button key={id} onClick={()=>{setTab(id as FuelSubTab);setFuelMenuOpen(false)}} className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-bold transition ${tab===id?"bg-white text-[#075E36] shadow-lg shadow-black/10":"text-emerald-50/75 hover:bg-white/10 hover:text-white"}`}><Icon className="h-4 w-4"/><span>{label}</span></button>)}
        </nav>
        <div className="border-t border-slate-800 p-4 text-[11px] text-emerald-100/60">Fuel History · Live Google Sheet</div>
      </aside>

      <div className="min-w-0 flex-1 bg-gradient-to-br from-[#dbeafe] via-[#eaf4ff] to-[#bfdbfe] text-slate-900">
        <header className="sticky top-0 z-30 border-b border-emerald-100 bg-white/95 shadow-sm backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
            <div>
              <div className="flex items-center gap-2"><button type="button" aria-label="Open Fuel Management menu" aria-expanded={fuelMenuOpen} onClick={()=>setFuelMenuOpen(true)} className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-black text-white">☰ Menu</button><button onClick={onBack} className="rounded-lg border px-3 py-2 text-sm font-bold text-emerald-800">Home</button></div>
              <h2 className="mt-1 text-xl font-black text-slate-950">{tab==="pumpUplift"?"Pump Uplift & Dispersion":tab==="summary"?"Overall Fuel Summary":tab==="dispersion"?"Dispersion Summary":tab==="yoy"?"YoY & Worst Sites":tab==="monthlyQuery"?"Monthly Fuel Query":tab==="deviation"?"Fuel Deviation":tab==="tprime"?"T-Prime Fuel Penalty":tab==="yesterday"?"Yesterday Fuel & Consumption":tab==="weather"?"Weather & Rain Alerts":tab==="dg"?"DG Auto / Manual":tab==="alarmUpload"?"Data Upload":tab==="powerDuration"?"Power Duration · DG EASS Status":tab==="siteQuery"?"Site Query · DG Fuel Balance":tab==="fuelAvailability"?"Current Fuel Availability":tab==="reconciliation"?"Fuel Reconciliation & Accountability":`${currentMonthLabel} Fuel Summary`}</h2>
              <p className="text-xs text-slate-500">Fuel History · {previousYear} vs {currentYear} · comparable through {comparableMonths[comparableMonths.length-1]}</p>
            </div>
            <button type="button" onClick={exportActiveTab} disabled={tab==="pumpUplift"||tab==="weather"||tab==="dg"||tab==="alarmUpload"||tab==="powerDuration"||tab==="siteQuery"||tab==="fuelAvailability"||tab==="reconciliation"} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-black text-white hover:bg-emerald-800 flex items-center gap-2"><FileSpreadsheet className="h-4 w-4"/> Export This Tab</button>
            {tab!=="deviation" && tab!=="tprime" && tab!=="yesterday" && tab!=="weather" && tab!=="dg" && tab!=="alarmUpload" && tab!=="reconciliation" && <div className="flex flex-wrap gap-2">
              {(["overall","C-1","C-6"] as FuelView[]).map(v => <button key={v} onClick={()=>{setView(v);setGridFilter("__all");}} className={`rounded-lg px-4 py-2 text-sm font-black ${view===v?"bg-[#006B3C] text-white":"bg-slate-200 text-slate-700"}`}>{v==="overall"?"Overall":v}</button>)}
              <select aria-label="Fuel month" value={fuelMonthFilter} onChange={e=>setFuelMonthFilter(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold"><option value="__all">YTD (Jan–{FUEL_MONTH_ORDER[latestMonthIndex]})</option>{FUEL_MONTH_ORDER.slice(0,latestMonthIndex+1).map(m=><option key={m} value={m}>{m} · YoY</option>)}</select>
              <select value={gridFilter} onChange={e=>setGridFilter(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold"><option value="__all">All Grids</option>{grids.map(g=><option key={g}>{g}</option>)}</select>
            </div>}
          </div>

        </header>

        <main id="fuel-active-tab-content" className="space-y-5 p-4 sm:p-6 fuel-dashboard-main">
        <section aria-label="Fuel Management banner" className="relative isolate min-h-[220px] overflow-hidden rounded-2xl border border-emerald-700/30 bg-[#053f3b] text-white shadow-md sm:min-h-[240px]">
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#043c34] via-[#064a4a] to-[#0b6b55]"/>
          <img src="/fuel-operations-illustration.svg" alt="Telecom tower, diesel generator, fuel pump and storage tank" className="pointer-events-none absolute inset-y-0 right-0 h-full w-[70%] object-cover object-right opacity-95" />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#043c34] via-[#043c34]/85 via-45% to-transparent"/>
          <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-3 bg-gradient-to-r from-[#0e9d64] via-[#b8ee06] to-[#00875d]"/>
          <div className="relative z-10 flex min-h-[220px] flex-wrap items-start justify-between gap-4 px-5 py-5 sm:min-h-[240px] sm:px-8">
            <div className="max-w-[68%] min-w-[270px]">
              <div className="flex items-center gap-3"><div className="rounded-xl border border-lime-400 bg-emerald-700/90 p-3 text-lime-300 shadow-lg"><Fuel size={31}/></div><div><h2 className="text-[25px] font-black leading-none tracking-tight sm:text-[38px]"><span className="text-white">FUEL </span><span className="text-[#b9ef08]">MANAGEMENT</span></h2><div className="mt-2 inline-block rounded-md bg-gradient-to-r from-green-700 to-emerald-600/50 px-3 py-1 text-base font-black tracking-wide text-white sm:text-xl">CENTRAL C-1 &amp; C-6</div></div></div>
              <div className="mt-5 grid grid-cols-2 gap-3 text-center text-[11px] font-bold text-white sm:grid-cols-4 sm:text-xs">
                <div className="flex flex-col items-center gap-1 border-r border-white/20"><Gauge size={23}/><span>Fuel Availability</span></div>
                <div className="flex flex-col items-center gap-1 border-r border-white/20"><Fuel size={23}/><span>DG Operations</span></div>
                <div className="flex flex-col items-center gap-1 border-r border-white/20"><BarChart3 size={23}/><span>Consumption Analytics</span></div>
                <div className="flex flex-col items-center gap-1"><ShieldCheck size={23}/><span>Power Resilience</span></div>
              </div>
            </div>
            <div className="ml-auto rounded-xl border border-white/30 bg-[#043c34]/90 px-4 py-3 text-right shadow-xl backdrop-blur-md"><div className="flex items-center justify-end gap-2 text-[11px] font-black uppercase tracking-wide text-white"><CalendarDays size={16}/> Last Fuel Update</div><div className="mt-2 rounded-lg bg-[#b8ed06] px-3 py-1 text-lg font-black tabular-nums text-[#053b30] sm:text-xl">{latestFuelUpdateDate ?? "Awaiting fuel records"}</div><div className="mt-1 text-[10px] text-emerald-100">Latest recorded refueling date</div></div>
          </div>
        </section>
        {tab==="weather" && <section className="space-y-4"><div className="rounded-xl border border-emerald-200 bg-white p-5"><h2 className="text-xl font-black text-emerald-950">Weather & Rain Alerts</h2><p className="text-sm text-slate-600">Weather radar and available rain alert widgets. Site-specific Windy API forecasts require a configured API and site coordinates.</p></div><RainAlertWidget/><WeatherRadar/></section>}
        {tab==="dg" && <DGMonthlyInstanceCheck key={fuelSeverityRevision}/>}
        {tab==="alarmUpload" && <><DGAlarmImporter/><PumpUplift upload/></>}{tab==="pumpUplift" && <PumpUplift/>}
        {tab==="powerDuration" && <PowerDurationDashboard/>}
        {tab==="siteQuery" && <FuelSiteQuery key={fuelSeverityRevision}/>}
        {tab==="fuelAvailability" && <CurrentFuelAvailability key={fuelSeverityRevision}/>}
        {tab==="reconciliation" && <FuelReconciliationDashboard key={fuelSeverityRevision} regionFilter={view}/>}
        {tab==="monthlyQuery" && <MonthlyFuelQueryPage key={fuelSeverityRevision} payload={monthlyFuelData} ownership={sheet1Data} fuelRows={rows} region={view} />}
        {tab==="deviation" && <FuelDeviationPage key={fuelSeverityRevision} payload={deviationData} region={view} onRegionChange={setView} />}
        {tab==="yesterday" && <YesterdayFuelPage key={fuelSeverityRevision} rows={rows} deviationData={deviationData} />}
        {tab==="tprime" && <TPrimePenaltyPage key={fuelSeverityRevision} fuelRows={rows} primeData={tPrimeData} deviationData={deviationData} />}
        {tab==="dispersion" && <section className="mb-5 space-y-4 rounded-xl border border-emerald-200 bg-white p-4 shadow-sm">
  <div><h3 className="text-lg font-black text-emerald-950">Fuel Dispersion Summary · {fuelMonthFilter === "__all" ? currentMonthName : fuelMonthFilter} {currentYear}</h3><p className="text-xs text-slate-500">Live AVB Fuel History · selected region and grid filters · not the historical Excel snapshot</p></div>
  {(()=>{const data=rows.filter(r=>r.year===currentYear && fuelMonthLabel(r.month)===(fuelMonthFilter==="__all"?currentMonthName:fuelMonthFilter) && (view==="overall"||fuelRegion(r.grid)===view) && (gridFilter==="__all"||r.grid===gridFilter));const fixed=data.filter(x=>!x.siteId.toLowerCase().startsWith("mobile dg"));const mobile=data.filter(x=>x.siteId.toLowerCase().startsWith("mobile dg"));const total=data.reduce((a,x)=>a+x.filledQty,0);const siteLiters=fixed.reduce((a,x)=>a+x.filledQty,0);const mobileLiters=mobile.reduce((a,x)=>a+x.filledQty,0);const n=(v:number)=>v.toLocaleString(undefined,{maximumFractionDigits:1});const regions=["C-1","C-6"];const groups=regions.map(region=>{const items=fixed.filter(x=>fuelRegion(x.grid)===region);return {name:region,sites:new Set(items.map(x=>x.siteId)).size,liters:items.reduce((a,x)=>a+x.filledQty,0),events:items.length}});const owners=new Map<string,{sites:Set<string>;liters:number;events:number}>();fixed.forEach(x=>{const name=liveZoneLeads.get(normalizeSiteKey(x.siteId))||ownership.get(normalizeSiteKey(x.siteId))?.lead||"Unassigned";const g=owners.get(name)||{sites:new Set<string>(),liters:0,events:0};g.sites.add(x.siteId);g.liters+=x.filledQty;g.events++;owners.set(name,g)});if(mobile.length){owners.set("MDV",{sites:new Set(mobile.map(x=>x.siteId)),liters:mobileLiters,events:mobile.length})}return <><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[...((fuelMonthFilter==="__all"?currentMonthName:fuelMonthFilter)==="Nov"?[["November Fuel Target",28000,"L"]]:[]),["Total Fuel Filled",total,"L"],["Access Site Pouring",siteLiters,"L"],["Mobile DG Fuel",mobileLiters,"L"],["Fueling Events",data.length,""]].map(([label,value,unit])=><div key={String(label)} className="rounded-lg border bg-slate-50 p-3"><p className="text-xs font-bold text-slate-600">{label}</p><p className="text-2xl font-black text-emerald-800">{n(Number(value))} {unit}</p></div>)}</div><p className="text-xs text-amber-800">Fuel uplift, team stock and available fuel cannot be inferred from fueling tickets. Monthly budget is a planning benchmark, not recorded uplift.</p><div className="overflow-x-auto"><h4 className="mb-2 font-black text-emerald-900">Sub-Regional Fuel Dispersion</h4><table className="w-full text-sm"><thead className="bg-emerald-800 text-white"><tr>{["Sub Region","Fueled DG Sites","Fuel Events","Site Fuel Dispersion (L)","Share %"].map(h=><th key={h} className="p-2 text-left">{h}</th>)}</tr></thead><tbody>{groups.map(g=><tr key={g.name} className="border-b"><td className="p-2 font-bold">{g.name}</td><td className="p-2">{g.sites}</td><td className="p-2">{g.events}</td><td className="p-2">{n(g.liters)}</td><td className="p-2">{siteLiters?(100*g.liters/siteLiters).toFixed(1):"0"}%</td></tr>)}<tr className="bg-emerald-900 font-bold text-white"><td className="p-2">Grand Total</td><td className="p-2">{new Set(fixed.map(x=>x.siteId)).size}</td><td className="p-2">{fixed.length}</td><td className="p-2">{n(siteLiters)}</td><td className="p-2">100%</td></tr></tbody></table></div><div className="overflow-x-auto"><h4 className="mb-2 font-black text-emerald-900">Zone Lead-wise Fuel Dispersion</h4><table className="w-full text-sm"><thead className="bg-emerald-800 text-white"><tr>{["Zone Lead","Fueled DG Sites","Fuel Events","Site Fuel Dispersion (L)","Share %","Details"].map(h=><th key={h} className="p-2 text-left">{h}</th>)}</tr></thead><tbody>{[...owners.entries()].sort((a,b)=>b[1].liters-a[1].liters).map(([name,g])=><React.Fragment key={name}><tr className="border-b"><td className="p-2 font-bold">{name}</td><td className="p-2">{g.sites.size}</td><td className="p-2">{g.events}</td><td className="p-2">{n(g.liters)}</td><td className="p-2">{total?(100*g.liters/total).toFixed(1):"0"}%</td><td className="p-2"><button type="button" className="rounded bg-emerald-700 px-3 py-1 font-bold text-white" onClick={()=>setExpandedZoneLead(expandedZoneLead===name?null:name)}>{expandedZoneLead===name?"Hide":"View"}</button></td></tr>{expandedZoneLead===name&&<tr><td colSpan={6} className="bg-emerald-50 p-3"><div className="max-h-80 overflow-auto"><table className="w-full text-xs"><thead><tr>{["Site ID / MDV","Grid","Fuel Date","Filled (L)"].map(h=><th key={h} className="border-b p-2 text-left">{h}</th>)}</tr></thead><tbody>{data.filter(x=>name==="MDV"?x.siteId.toLowerCase().startsWith("mobile dg"):( !x.siteId.toLowerCase().startsWith("mobile dg")&&(liveZoneLeads.get(normalizeSiteKey(x.siteId))||ownership.get(normalizeSiteKey(x.siteId))?.lead||"Unassigned")===name)).sort((x,y)=>(y.date?.getTime()||0)-(x.date?.getTime()||0)).map((x,i)=><tr key={i}><td className="border-b p-2">{x.siteId}</td><td className="border-b p-2">{x.grid}</td><td className="border-b p-2">{x.refuelingTime}</td><td className="border-b p-2">{n(x.filledQty)}</td></tr>)}</tbody></table></div></td></tr>}</React.Fragment>)}<tr className="bg-emerald-900 font-bold text-white"><td className="p-2">Grand Total</td><td className="p-2">{new Set(data.map(x=>x.siteId)).size}</td><td className="p-2">{data.length}</td><td className="p-2">{n(total)}</td><td className="p-2">100%</td></tr></tbody></table></div></>})()}
</section>}
        {tab==="summary" && <>
          {reconciliationMismatch && <div className="rounded-xl border-2 border-red-400 bg-red-50 px-4 py-3 text-sm text-red-950"><b>Fuel data reconciliation warning:</b> Source rows total {Math.round(reconciliation.previous).toLocaleString()} L ({previousYear}) and {Math.round(reconciliation.current).toLocaleString()} L ({currentYear}); dashboard aggregation totals {Math.round(prevTotal).toLocaleString()} L and {Math.round(currTotal).toLocaleString()} L. Difference: {Math.round(reconciliation.current-currTotal).toLocaleString()} L in {currentYear}. Check month and year mappings before using savings for management reporting.</div>}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[[`${previousYear} Full-Month Baseline`,sameDateTotals.previous],[`${currentYear} MTD`,sameDateTotals.current],["Fuel Saving vs Baseline",sameDateSaving],["Saving %",sameDatePct]].map(([label,value],i)=> {
              const celebrate = i >= 2 && Number(value) > 0;
              const savingsCard = i >= 2;
              return <div key={String(label)} className={`relative isolate overflow-hidden rounded-2xl border p-4 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-xl ${celebrate ? "border-lime-300 bg-gradient-to-br from-[#064e3b] via-[#047857] to-[#0f766e] text-white shadow-emerald-300/50 ring-1 ring-lime-300/50" : savingsCard ? "border-rose-200 bg-rose-50" : "border-emerald-200 bg-white"}`}>
                {celebrate && <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden" aria-hidden="true">
                  {Array.from({length:14},(_,petalIndex)=><span key={petalIndex} className="absolute -top-5 block h-[11px] w-[7px] rounded-[70%_20%_70%_20%] bg-gradient-to-br from-[#fff5ad] via-[#ffd447] to-[#d99a00] shadow-[0_0_7px_rgba(255,216,65,.55)] motion-reduce:hidden" style={{left:`${(petalIndex*31+9)%96}%`,opacity:.75+(petalIndex%3)*.1,animation:`fuel-golden-petal ${4+(petalIndex%5)*.6}s linear ${-(petalIndex*.71)}s infinite`,transformOrigin:"center"}} />)}
                  <style>{`@keyframes fuel-golden-petal{0%{transform:translate3d(0,-18px,0) rotate(0deg);opacity:0}10%{opacity:.95}55%{transform:translate3d(22px,75px,0) rotate(210deg);opacity:.9}90%{opacity:.75}100%{transform:translate3d(-12px,190px,0) rotate(460deg);opacity:0}}`}</style>
                </div>}
                {celebrate && <><div className="pointer-events-none absolute -right-9 -top-10 h-36 w-36 rounded-full bg-lime-300/20 blur-2xl"/><div className="pointer-events-none absolute bottom-0 right-0 h-16 w-28 bg-gradient-to-t from-lime-300/20 to-transparent"/><div className="pointer-events-none absolute right-3 top-3 text-2xl text-lime-200" aria-hidden="true">✦</div></>}
                <div className="relative flex items-center justify-between gap-2"><div className={`text-xs font-black uppercase tracking-wide ${celebrate ? "text-emerald-50" : "text-slate-600"}`}>{label}</div>{celebrate && <span className="rounded-full border border-lime-200/70 bg-lime-300 px-2 py-1 text-[10px] font-black uppercase tracking-wide text-emerald-950">★ Savings achieved</span>}</div>
                <div className={`relative mt-2 text-3xl font-black tabular-nums tracking-tight ${celebrate ? "text-lime-200" : i>1 ? "text-red-600" : "text-slate-950"}`}>{i===3?`${Number(value).toFixed(2)}%`:`${Math.round(Number(value)).toLocaleString()} L`}</div>
                <div className={`relative mt-1 text-[11px] ${celebrate ? "text-emerald-50" : "text-slate-500"}`}>{i===0 ? `Full ${fuelMonthFilter === "__all" ? `Jan–${currentMonthKey}` : fuelMonthFilter} ${previousYear} · fixed baseline` : i===1 ? `Through ${sameDay} ${currentMonthKey} ${currentYear}` : `Full ${previousYear} baseline vs ${currentYear} MTD`}</div>
                {celebrate && <div className="pointer-events-none absolute bottom-3 right-4 text-xl text-lime-200/80" aria-hidden="true">✧</div>}
              </div>;
            })}
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-800"><b>MoM · {previousMonthKey} vs {currentMonthKey} {currentYear}, days 1–{sameDay}:</b> {Math.round(momPrevious).toLocaleString()} L vs {Math.round(momCurrent).toLocaleString()} L · Change {(momCurrent-momPrevious>=0?"+":"")}{Math.round(momCurrent-momPrevious).toLocaleString()} L. {fuelMonthFilter !== "__all" ? "MoM is independent of the selected YoY month filter." : ""}</div>

          {currentMonthUnknownDateRows.length > 0 && <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">{currentMonthUnknownDateRows.length} fuel fill records have unrecognized refueling timestamps. Their liters remain included in grid totals and the matrix under Date N/A; dated daily figures exclude these records. Check the Refueling Time column format.</div>}

          <div className="grid gap-5 xl:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><div className="mb-4 flex items-center justify-between"><div><h3 className="font-black">Monthly YoY Fuel</h3><p className="text-xs text-slate-500">Comparable months only</p></div><ExportButtonComponent data={monthData} filename="Fuel_Monthly_YoY" label="Export" format="excel" variant="success"/></div><div className="h-[330px]"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={monthData} margin={{top:35,right:20,left:10,bottom:20}}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="month"/><YAxis/><Tooltip formatter={(v:any)=>`${Number(v).toLocaleString()} L`}/><Legend/><Line type="monotone" dataKey="previous" name={`${previousYear}`} stroke="#64748b" strokeWidth={3} dot={{r:5,fill:"#94a3b8",stroke:"#475569",strokeWidth:2}} activeDot={{r:7}}><LabelList dataKey="previous" position="top" offset={15} formatter={(v:any)=>Math.round(Number(v)/1000)+"K"} style={{fontSize:13,fontWeight:800,fill:"#475569"}}/></Line><Line type="monotone" dataKey="current" name={`${currentYear}`} stroke="#059669" strokeWidth={3} dot={{r:5,fill:"#10b981",stroke:"#047857",strokeWidth:2}} activeDot={{r:7}}><LabelList dataKey="current" position="bottom" offset={13} formatter={(v:any)=>Math.round(Number(v)/1000)+"K"} style={{fontSize:13,fontWeight:800,fill:"#047857"}}/></Line></ComposedChart></ResponsiveContainer></div></div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><h3 className="font-black">Sub-Region Control · Apple-to-Apple YoY</h3><p className="text-xs text-slate-500">Same comparison period as top saving cards · through {sameDay} {currentMonthKey}</p><div className="mt-4 overflow-x-auto"><table className={tableClass}><thead className="bg-emerald-900 text-white"><tr>{["Sub-Region",previousYear,currentYear,"Saving L","Saving %"].map(h=><th key={String(h)} className={th}>{h}</th>)}</tr></thead><tbody>{regionSummary.map(x=><tr key={x.key} className="border-b border-slate-200"><td className={td+" font-black"}>{x.key}</td><td className={td}>{Math.round(x.previous).toLocaleString()}</td><td className={td}>{Math.round(x.current).toLocaleString()}</td><td className={`${td} font-black ${x.saving>=0?"text-emerald-700":"text-red-600"}`}>{Math.round(x.saving).toLocaleString()}</td><td className={`${td} font-black ${x.savingPct>=0?"text-emerald-700":"text-red-600"}`}>{x.savingPct.toFixed(2)}%</td></tr>)}</tbody></table></div></div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4"><div><h3 className="font-black">Grid-wise Fuel Control</h3><p className="text-xs text-slate-500">Positive saving = lower fuel than last year</p></div><div className="flex flex-wrap items-center gap-2"><div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1"><span className="px-2 text-[11px] font-black uppercase text-slate-500">View</span>{(["all","saving","increase"] as const).map(v => <button key={v} onClick={()=>setGridTableView(v)} className={`rounded-md px-3 py-1.5 text-xs font-black transition ${gridTableView===v ? (v==="increase"?"bg-red-600 text-white":v==="saving"?"bg-emerald-600 text-white":"bg-slate-800 text-white") : "bg-white text-slate-600 hover:bg-slate-200"}`}>{v==="all"?"All":v==="saving"?"Saving":"Increase"}</button>)}</div><ExportButtonComponent data={exportSummary} filename={`Fuel_Grid_Summary_${view}_${gridTableView}`} label="Export Grid View" format="excel" variant="success"/></div></div><div className="overflow-x-auto"><table className={tableClass}><thead className="bg-emerald-900 text-white"><tr>{["Grid",`${previousYear} L`,`${currentYear} L`,"Saving / (Increase)","Saving %","Status"].map(h=><th key={h} className={th}>{h}</th>)}</tr></thead><tbody>{visibleGridSummary.map(x=><tr key={x.key} className="border-b border-slate-200 even:bg-slate-50"><td className={td+" font-black"}>{x.key}</td><td className={td}>{Math.round(x.previous).toLocaleString()}</td><td className={td}>{Math.round(x.current).toLocaleString()}</td><td className={`${td} font-black ${x.saving>=0?"text-emerald-700":"text-red-600"}`}>{x.saving>=0?"+":""}{Math.round(x.saving).toLocaleString()}</td><td className={`${td} font-black ${x.savingPct>=0?"text-emerald-700":"text-red-600"}`}>{x.savingPct.toFixed(2)}%</td><td className={td}>{x.saving>0?"Saving":x.saving<0?"Increase":"Flat"}</td></tr>)}</tbody></table></div></div>

          {/* GRID-FIRST ALL SITES DRILL-DOWN */}
          <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
              <div>
                <h3 className="font-black">Grid-wise All Sites View</h3>
                <p className="text-xs text-slate-500">Grid ID first · use View in the last column to open all sites of that grid</p>
              </div>
              <ExportButtonComponent
                data={drillGrid
                  ? drilledSites.map((x,i)=>({Rank:i+1,"Site ID":x.siteId,Grid:x.grid,[`${previousYear} Fuel (L)`]:Math.round(x.previous),[`${currentYear} Fuel (L)`]:Math.round(x.current),"Saving / (Increase) L":Math.round(x.saving),"Saving %":x.previous?`${((x.saving/x.previous)*100).toFixed(2)}%`:"0.00%","Last 2M L":Math.round(x.lastTwo),Status:x.saving>0?"Saving":x.saving<0?"Increase":"Flat"}))
                  : gridDrillSummary.map(x=>({Grid:x.key,Sites:x.siteCount,[`${previousYear} Fuel (L)`]:Math.round(x.previous),[`${currentYear} Fuel (L)`]:Math.round(x.current),"Saving / (Increase) L":Math.round(x.saving),"Saving %":`${x.savingPct.toFixed(2)}%`,"Last 2M L":Math.round(x.lastTwo)}))
                }
                filename={drillGrid?`Fuel_Sites_${drillGrid}`:`Fuel_All_Grid_Summary_${view}`}
                label={drillGrid?`Export ${drillGrid} Sites`:"Export Grid Summary"}
                format="excel"
                variant="success"
              />
            </div>

            {!drillGrid ? (
              <div className="overflow-x-auto">
                <table className={tableClass}>
                  <thead className="bg-emerald-900 text-white">
                    <tr>{["Grid ID","Sites",`${previousYear} L`,`${currentYear} L`,"Saving / (Increase)","Saving %","Last 2M L","Status","View"].map(h=><th key={h} className={th}>{h}</th>)}</tr>
                  </thead>
                  <tbody>
                    {gridDrillSummary.map(x => <tr key={x.key} className="border-b border-slate-200 even:bg-slate-50">
                      <td className={td+" text-base font-black text-[#006B3C]"}>{x.key}</td>
                      <td className={td+" font-black"}>{x.siteCount}</td>
                      <td className={td}>{Math.round(x.previous).toLocaleString()}</td>
                      <td className={td+" font-black"}>{Math.round(x.current).toLocaleString()}</td>
                      <td className={`${td} font-black ${x.saving>=0?"text-emerald-700":"text-red-600"}`}>{x.saving>=0?"+":""}{Math.round(x.saving).toLocaleString()}</td>
                      <td className={`${td} font-black ${x.savingPct>=0?"text-emerald-700":"text-red-600"}`}>{x.savingPct.toFixed(2)}%</td>
                      <td className={td+" font-black"}>{Math.round(x.lastTwo).toLocaleString()}</td>
                      <td className={td}><span className={`rounded-full px-2 py-1 text-[11px] font-black ${x.saving>0?"bg-emerald-100 text-emerald-700":x.saving<0?"bg-red-100 text-red-700":"bg-slate-100 text-slate-600"}`}>{x.saving>0?"Saving":x.saving<0?"Increase":"Flat"}</span></td>
                      <td className={td}>
                        <button onClick={()=>{setDrillGrid(x.key);setAllSitesSearch("");}} className="rounded-lg bg-[#006B3C] px-4 py-2 text-xs font-black text-white shadow-sm hover:bg-emerald-800">View Sites →</button>
                      </td>
                    </tr>)}
                  </tbody>
                </table>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-emerald-50 p-4">
                  <div className="flex items-center gap-3">
                    <button onClick={()=>{setDrillGrid(null);setAllSitesSearch("");}} className="rounded-lg border border-emerald-300 bg-white px-3 py-2 text-xs font-black text-emerald-800">← All Grids</button>
                    <div><div className="text-[10px] font-black uppercase text-emerald-700">Selected Grid</div><div className="text-2xl font-black text-[#006B3C]">{drillGrid}</div></div>
                    <div className="rounded-lg bg-white px-3 py-2"><div className="text-[10px] font-black uppercase text-slate-500">Sites</div><div className="font-black">{drilledSites.length}</div></div>
                  </div>
                  <input value={allSitesSearch} onChange={e=>setAllSitesSearch(e.target.value)} placeholder={`Search site in ${drillGrid}`} className="w-56 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"/>
                </div>
                <div className="max-h-[540px] overflow-auto">
                  <table className={tableClass}>
                    <thead className="sticky top-0 z-10 bg-[#006B3C]">
                      <tr>{["#","Site ID","Grid",`${previousYear} L`,`${currentYear} L`,"Saving / (Increase)","Saving %","Last 2M L","Status"].map(h=><th key={h} className={th}>{h}</th>)}</tr>
                    </thead>
                    <tbody>
                      {drilledSites.map((x,i)=>{
                        const pct=x.previous?(x.saving/x.previous)*100:0;
                        return <tr key={`${x.grid}-${x.siteId}`} className="border-b border-slate-200 even:bg-slate-50">
                          <td className={td}>{i+1}</td>
                          <td className={td+" font-black text-blue-700"}>{x.siteId}</td>
                          <td className={td+" font-black"}>{x.grid}</td>
                          <td className={td}>{Math.round(x.previous).toLocaleString()}</td>
                          <td className={td+" font-black"}>{Math.round(x.current).toLocaleString()}</td>
                          <td className={`${td} font-black ${x.saving>=0?"text-emerald-700":"text-red-600"}`}>{x.saving>=0?"+":""}{Math.round(x.saving).toLocaleString()}</td>
                          <td className={`${td} font-black ${pct>=0?"text-emerald-700":"text-red-600"}`}>{pct.toFixed(2)}%</td>
                          <td className={td+" font-black"}>{Math.round(x.lastTwo).toLocaleString()}</td>
                          <td className={td}><span className={`rounded-full px-2 py-1 text-[11px] font-black ${x.saving>0?"bg-emerald-100 text-emerald-700":x.saving<0?"bg-red-100 text-red-700":"bg-slate-100 text-slate-600"}`}>{x.saving>0?"Saving":x.saving<0?"Increase":"Flat"}</span></td>
                        </tr>
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </>}

        {tab==="yoy" && <>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-lg font-black">YoY & Worst Sites</h3><p className="text-xs text-slate-500">YTD high fuel, last two months ({lastTwoMonths.join(" + ")}), and persistent high consumers</p></div><ExportButtonComponent data={exportWorst} filename={`Fuel_Worst_Sites_${view}`} label="Export Worst Sites" format="excel" variant="danger"/></div><div className="mt-4"><input value={siteSearch} onChange={e=>setSiteSearch(e.target.value)} placeholder="Search Site ID / Grid" className="w-full max-w-md rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"/></div></div>
          {[[`${currentYear} YTD Highest Fuel`,worstYtd,"current"],[`Last Two Months · ${lastTwoMonths.join(" + ")}`,worstLastTwo,"lastTwo"],["Persistent High Fuel · Top-20 overlap",persistent,"current"]].map(([title,list,metric]:any)=><div key={title} className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden"><div className="border-b border-slate-200 p-4 font-black">{title}</div><div className="overflow-x-auto"><table className={tableClass}><thead className="bg-emerald-900 text-white"><tr>{["#","Site ID","Grid",`${previousYear} L`,`${currentYear} L`,"YoY Increase/(Reduction)",`Last 2M L`].map(h=><th key={h} className={th}>{h}</th>)}</tr></thead><tbody>{(list as any[]).filter(x=>!siteSearch.trim()||`${x.siteId} ${x.grid}`.toLowerCase().includes(siteSearch.toLowerCase())).map((x,i)=><tr key={`${title}-${x.siteId}`} className="border-b border-slate-200 even:bg-slate-50"><td className={td}>{i+1}</td><td className={td+" font-black text-blue-700"}>{x.siteId}</td><td className={td}>{x.grid}</td><td className={td}>{Math.round(x.previous).toLocaleString()}</td><td className={td+" font-black"}>{Math.round(x.current).toLocaleString()}</td><td className={`${td} font-black ${x.variance>0?"text-red-600":"text-emerald-700"}`}>{x.variance>0?"+":""}{Math.round(x.variance).toLocaleString()}</td><td className={td+" font-black"}>{Math.round(x.lastTwo).toLocaleString()}</td></tr>)}</tbody></table></div></div>)}
        </>}

        {tab==="currentMonth" && <div className="flex flex-wrap gap-2">{(["summary","zero"] as const).map(p=><button key={p} onClick={()=>setMonthPanel(p)} className={`rounded-lg px-4 py-2 font-bold ${monthPanel===p?"bg-emerald-800 text-white":"bg-white border border-emerald-200 text-emerald-900"}`}>{p==="summary"?"Current Month Summary":"Zero Fuel Filled"}</button>)}</div>}
        {tab==="currentMonth" && monthPanel==="zero" && <section className="rounded-xl border border-emerald-200 bg-white p-4 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-xl font-black text-emerald-950">Zero Fuel Filled · {zeroMonthName}-{zeroMonthYear}</h3><ExportButtonComponent data={rows.length?zeroFiltered:[]} filename={`Zero_Fuel_${zeroMonthYear}_${zeroMonthName}`} label="Export Excel" format="excel" variant="success"/></div>
          <div className="grid grid-cols-3 gap-3">{[["Total Zero Fuel DGs",zeroFiltered.length],["C1 Sites",zeroFiltered.filter(r=>r["Sub-region"]==="C-1").length],["C6 Sites",zeroFiltered.filter(r=>r["Sub-region"]==="C-6").length]].map(([label,value])=><div key={label} className="rounded-lg border p-3"><div className="text-xs font-bold text-slate-600">{label}</div><div className="text-2xl font-black text-amber-800">{rows.length?value:"—"}</div></div>)}</div>
          <div className="flex flex-wrap gap-3 items-center"><span className="font-bold">Revenue Category:</span>{zeroRevenueOptions.map(c=><label key={c} className="flex items-center gap-1"><input type="checkbox" checked={zeroRevenue.includes(c)} onChange={e=>setZeroRevenue(old=>e.target.checked?[...old,c]:old.filter(x=>x!==c))}/>{c}</label>)}<button onClick={()=>setZeroRevenue([])} className="text-emerald-800 font-bold">All categories</button></div>
          {!rows.length||!deviationData?.rows?.length?<p className="text-amber-800">Fuel history or DG inventory unavailable. Zero fuel cannot be verified.</p>:<div className="overflow-x-auto"><table className={tableClass}><thead className="bg-emerald-900 text-white"><tr>{Object.keys(zeroMonthRows[0]||{"Site ID":"","Revenue Category":"","Sub-region":"",Grid:"",CO:"",GTL:"","Zone Lead":"","Last Fueling Date":"","Last Fuel Filled (L)":"","Days Since Last Fueling":"","Current Month Fuel (L)":0}).map(h=><th key={h} className={th}>{h}</th>)}</tr></thead><tbody>{zeroFiltered.map(r=><tr key={r["Site ID"]} className="border-b even:bg-slate-50">{Object.entries(r).map(([k,v])=><td key={k} className={td}>{v===""?"—":v}</td>)}</tr>)}</tbody></table>{!zeroFiltered.length&&<p className="p-3">No matching zero-fuel DG sites.</p>}</div>}
        </section>}
        {tab==="currentMonth" && monthPanel==="summary" && <section className="rounded-xl border border-emerald-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-black text-[#075B39]">{selectedFuelMonth ? "Historical Month" : "Current Month"} · Ownership Filters</h3><p className="text-xs text-slate-500">Select the current or any historical reporting month.</p></div><select aria-label="Fuel reporting month" value={currentMonthName} onChange={e=>{setSelectedFuelMonth(e.target.value);setSelectedFuelDay(null);setMonthDrillGrid(null);setCategoryDrillGrid(null);}} className="rounded-lg border border-emerald-300 bg-white px-3 py-2 text-sm font-bold text-emerald-900">{FUEL_MONTH_ORDER.slice(0,availableFuelMonthIndex+1).reverse().map(m=><option key={m} value={m}>{m}-{String(currentYear).slice(-2)}{m===FUEL_MONTH_ORDER[calendarMonthIndex]?" · Current":""}</option>)}</select></div><div className="mb-3"><h3 className="font-black text-[#075B39]">Ownership Filters</h3><p className="text-xs text-slate-500">Filter fuel filling, rankings, DG category and daily consumption by Cluster Owner, MS GTL or Zone Lead. Mapping: Cell AVB Sheet1 (Cluster Owner / MS GTL / CMPAK GTL as Zone Lead).</p></div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <select aria-label="Cluster Owner" value={monthCOOptions.includes(monthCO)?monthCO:"__all"} onChange={e=>{setMonthCO(e.target.value);setMonthGTL("__all");setMonthLead("__all");}} className="rounded-lg border border-emerald-200 bg-white px-3 py-2 text-sm font-semibold"><option value="__all">All Cluster Owners</option>{monthCOOptions.map(x=><option key={x} value={x}>{x}</option>)}</select>
            <select aria-label="MS GTL" value={monthGTLOptions.includes(monthGTL)?monthGTL:"__all"} onChange={e=>{setMonthGTL(e.target.value);setMonthLead("__all");}} className="rounded-lg border border-emerald-200 bg-white px-3 py-2 text-sm font-semibold"><option value="__all">All MS GTLs</option>{monthGTLOptions.map(x=><option key={x} value={x}>{x}</option>)}</select>
            <select aria-label="Zone Lead" value={monthLeadOptions.includes(monthLead)?monthLead:"__all"} onChange={e=>setMonthLead(e.target.value)} className="rounded-lg border border-emerald-200 bg-white px-3 py-2 text-sm font-semibold"><option value="__all">All Zone Leads</option>{monthLeadOptions.map(x=><option key={x} value={x}>{x}</option>)}</select>
            <button type="button" onClick={()=>{setMonthCO("__all");setMonthGTL("__all");setMonthLead("__all");}} className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-900">Reset Ownership Filters</button>
          </div>
          <p className="mt-2 text-xs text-slate-600">{!sheet1Data?.rows?.length ? "⚠ Sheet1 ownership unavailable — check Google Sheet loading. " : `Ownership matched: ${new Set(monthOwnerRows.filter(x=>x.o.co!=="Unassigned").map(x=>normalizeSiteKey(x.r.siteId))).size} of ${new Set(monthOwnerRows.map(x=>normalizeSiteKey(x.r.siteId))).size} fueled sites. `}{new Set(currentMonthRows.filter(r=>r.filledQty>0).map(r=>r.siteId.trim().toLowerCase())).size} fueled sites · {Math.round(currentMonthRows.reduce((n,r)=>n+r.filledQty,0)).toLocaleString()} L filled in selected ownership</p>
        </section>}
        {tab==="currentMonth" && monthPanel==="summary" && <section className="space-y-4">
          <div className="rounded-xl border border-emerald-200 bg-white p-4 shadow-sm">
            <div className="mb-3"><h3 className="text-lg font-black text-[#075B39]">{currentMonthLabel} · Fuel Performance KPIs</h3><p className="text-xs text-slate-500">Live summary based on selected region, grid and ownership filters</p></div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
              {([
                ["Fuel Filled MTD", `${Math.round(currentMonthTotal).toLocaleString()} L`, "Actual refueling", "text-emerald-800"],
                ["DG Fueled Sites", currentMonthSites.toLocaleString(), "Unique fueled sites", "text-blue-800"],
                ["Fill Events", currentMonthFills.toLocaleString(), "Fueling tickets", "text-amber-800"],
                ["Avg / Active Day", `${Math.round(currentMonthAvgDay).toLocaleString()} L`, "Days with dated entries", "text-violet-800"],
                ...(currentMonthName === "Oct" ? [
                  ["Monthly Budget", `${octoberFuelBudget.toLocaleString()} L`, "Overall target, not regional", "text-slate-900"],
                  ["Budget Balance", `${Math.round(octoberBudgetRemaining).toLocaleString()} L`, "Overall budget less displayed fuel*", octoberBudgetRemaining<0?"text-red-700":"text-emerald-800"],
                  ["DG Benchmark", `${perDgMonthlyTarget} L / DG`, "Full-month benchmark", "text-blue-800"],
                  ["Budget Used", `${(octoberFuelBudget>0?currentMonthTotal/octoberFuelBudget*100:0).toFixed(1)}%`, "Filtered fuel / overall budget*", "text-amber-800"]
                ] : [])
              ] as string[][]).map(([label,value,sub,color])=><div key={label} className="rounded-xl border border-slate-200 bg-slate-50 p-3"><div className="text-[11px] font-extrabold uppercase text-slate-600">{label}</div><div className={`mt-1 text-2xl font-black ${color}`}>{value}</div><div className="mt-1 text-[11px] text-slate-500">{sub}</div></div>)}
            </div>
            {currentMonthName==="Oct" && <p className="mt-3 text-xs text-slate-500">*The 28,000 L allocation applies to the entire region. When a grid, region or owner is filtered, budget balance and utilization compare filtered fuel against that unchanged overall allocation; they are not a local budget balance. Budget balance is not physical tank stock.</p>}
          </div>
          <GridFuelMonthly month={currentMonthName.toLowerCase()} region={view} grid={gridFilter} />
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-lg font-black text-[#075B39]">{currentMonthLabel} · Daily Fuel Trend</h3><p className="text-xs text-slate-500">Latest date first · gold gradient bars: fuel litres · amber line: unique fueled sites · values always visible</p></div><ExportButtonComponent data={[...currentMonthDaySummary].sort((a,b)=>b.day-a.day).map(x=>({Date:x.date,"Fuel (L)":Math.round(x.fuel),"Fill Events":x.fills,Sites:x.sites}))} filename={`Fuel_${currentMonthLabel}_Daywise`} label="Export Day-wise" format="excel" variant="success"/></div>
            <p className="mb-2 text-xs font-bold text-amber-800">Click any golden fuel bar to view its site-wise refueling details and hub severity.</p>
            {selectedFuelDay !== null && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/65 p-3" onMouseDown={e=>{if(e.target===e.currentTarget)setSelectedFuelDay(null)}}>
              <div role="dialog" aria-modal="true" aria-label="Daily fuel site details" className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-amber-50 p-5"><div><h3 className="text-xl font-black text-amber-950">Fuel Filled Sites · {selectedFuelDayLabel}</h3><p className="text-sm text-slate-600">{fuelDayDetail.length} sites · {fuelDayDetail.reduce((n,r)=>n+r.fills,0)} tickets · {fuelDayDetail.reduce((n,r)=>n+r.fuel,0).toLocaleString()} L · Hub category from Deviation Fuel inventory</p></div><div className="flex items-center gap-2"><ExportButtonComponent data={fuelDayDetail.map(r=>({"Site ID":r.siteId,Grid:r.grid,"Hub Severity":r.category,"Fuel Filled (L)":r.fuel,"Fill Events":r.fills,"Last Refueling Time":r.lastTime}))} filename={`Daily_Fuel_Sites_${selectedFuelDayLabel}`} label="Export Sites" format="excel" variant="success"/><button type="button" onClick={()=>setSelectedFuelDay(null)} className="rounded-lg bg-slate-800 px-4 py-2 font-bold text-white">Close ×</button></div></div>
                <div className="overflow-auto p-4"><table className="w-full min-w-[700px] border-collapse text-sm"><thead className="sticky top-0 bg-[#075B39] text-white"><tr>{["Site ID","Grid","Hub Severity / Type","Fuel Filled (L)","Fill Events","Last Fuel Time"].map(h=><th key={h} className="px-3 py-3 text-left">{h}</th>)}</tr></thead><tbody>{fuelDayDetail.map(r=><tr key={r.siteId} className="border-b even:bg-amber-50/50"><td className="px-3 py-3 font-extrabold">{r.siteId}</td><td className="px-3 py-3">{r.grid}</td><td className="px-3 py-3"><span className={`rounded-md px-2 py-1 font-bold ${r.category==="PTN Node"?"bg-red-100 text-red-800":r.category==="Critical Hub"?"bg-orange-100 text-orange-800":r.category==="Unmatched"?"bg-slate-100 text-slate-600":"bg-emerald-100 text-emerald-900"}`}>{r.category}</span></td><td className="px-3 py-3 font-black">{r.fuel.toLocaleString()}</td><td className="px-3 py-3">{r.fills}</td><td className="px-3 py-3">{r.lastTime || "—"}</td></tr>)}</tbody></table>{!fuelDayDetail.length&&<p className="p-5">No positive fuel tickets on this date.</p>}<p className="mt-3 text-xs text-slate-500">Unmatched means no corresponding hub classification was found in the loaded Deviation Fuel inventory. It does not imply Single.</p></div>
              </div>
            </div>}
            {currentMonthDaySummary.length ? <div className="h-[340px] w-full"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={[...currentMonthDaySummary].sort((a,b)=>b.day-a.day)} margin={{top:45,right:30,left:8,bottom:15}}><defs><linearGradient id="fuelGoldGradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#FFD76A"/><stop offset="100%" stopColor="#B87908"/></linearGradient></defs><CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0"/><XAxis dataKey="date" angle={-35} textAnchor="end" height={65} tick={{fontSize:11}}/><YAxis yAxisId="litres" tick={{fontSize:11}}/><YAxis yAxisId="sites" orientation="right" tick={{fontSize:11}} allowDecimals={false}/><Tooltip formatter={(value:any,name:any)=>[Number(value).toLocaleString(),name]}/><Legend/><Bar yAxisId="litres" dataKey="fuel" name="Fuel (L)" onClick={(point:any) => { const day = Number(point?.payload?.day ?? point?.day); if (Number.isFinite(day) && day > 0) setSelectedFuelDay(day); }} cursor="pointer" fill="url(#fuelGoldGradient)" radius={[4,4,0,0]} maxBarSize={44}><LabelList dataKey="fuel" position="insideTop" offset={7} formatter={(v:any)=>Number(v).toLocaleString()} fill="#4A2B00" fontSize={14} fontWeight={900} stroke="#FFE9A0" strokeWidth={2} paintOrder="stroke"/></Bar><Line yAxisId="sites" type="monotone" dataKey="sites" name="Unique Sites" stroke="#B7791F" strokeWidth={3} dot={{r:4,fill:"#F6C453",stroke:"#996515",strokeWidth:2}} activeDot={{r:6}}><LabelList dataKey="sites" position="top" offset={18} fill="#8B4513" fontSize={15} fontWeight={900} stroke="#FFFFFF" strokeWidth={4} paintOrder="stroke"/></Line></ComposedChart></ResponsiveContainer></div> : <p className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">No dated fuel entries found. {currentMonthUnknownDateRows.length} records have unrecognized timestamps.</p>}
          </div>
        </section>}
        {tab==="currentMonth" && monthPanel==="summary" && <section className="mb-5 rounded-xl border border-emerald-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h3 className="text-lg font-extrabold text-emerald-950">Site Query · Complete Fueling History</h3>
              <p className="text-xs text-slate-600">Search any Site ID · all available months and years · latest refueling first</p></div>
            <ExportButtonComponent data={fuelSiteHistoryExport} filename={`Fuel_History_Site_${currentFuelSiteQuery.trim()||"Query"}`} label="Export Site History" format="excel" variant="success"/>
          </div>
          <input type="search" aria-label="Fuel history site ID" value={currentFuelSiteQuery} onChange={e=>setCurrentFuelSiteQuery(e.target.value)}
            placeholder="Enter exact Site ID (e.g. 4612)" className="mt-3 w-full max-w-sm rounded-lg border border-emerald-300 bg-white px-4 py-3 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-400"/>
          {currentFuelSiteQuery.trim() && <>
            <div className="mt-3 text-sm font-semibold text-slate-700">{fuelSiteHistoryDetails.length} fueling tickets · {fuelSiteHistoryDetails.reduce((n,r)=>n+r.filledQty,0).toLocaleString()} L total filled across available history</div>
            <div className="mt-3 max-h-[480px] overflow-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[1350px] text-sm"><thead className="sticky top-0 bg-[#075B39] text-white"><tr>
                {["#","Site ID","Grid","Fueling Date","Month","Before Fuel (L)","Filled (L)","Total After Fill (L)","Estimated Consumption (L)","Days Between","Consumed / Day (L)"].map(h=><th key={h} className="px-3 py-3 text-right first:text-left">{h}</th>)}
              </tr></thead><tbody>{fuelSiteHistoryDetails.map((r,i)=><tr key={`${r.siteId}-${r.refuelingTime}-${i}`} className="border-b border-slate-100 even:bg-emerald-50/40">
                <td className="px-3 py-2 font-bold">{i+1}</td><td className="px-3 py-2 text-right font-bold text-emerald-900">{r.siteId}</td><td className="px-3 py-2 text-right">{r.grid}</td>
                <td className="px-3 py-2 text-right">{r.date?r.date.toLocaleString("en-GB"):r.refuelingTime||"—"}</td><td className="px-3 py-2 text-right">{r.month}-{r.year}</td>
                <td className="px-3 py-2 text-right">{r.beforeQty.toLocaleString()}</td><td className="px-3 py-2 text-right font-bold">{r.filledQty.toLocaleString()}</td>
                <td className="px-3 py-2 text-right">{r.afterQty.toLocaleString()}</td><td className="px-3 py-2 text-right">{r.estimatedUsed===null?"—":r.estimatedUsed.toLocaleString()}</td>
                <td className="px-3 py-2 text-right">{r.daysBetween===null?"—":Number(r.daysBetween.toFixed(2)).toLocaleString()}</td>
                <td className="px-3 py-2 text-right font-extrabold text-emerald-800">{r.consumedPerDay===null?"—":r.consumedPerDay.toLocaleString(undefined,{maximumFractionDigits:2})}</td>
              </tr>)}</tbody></table>
              {!fuelSiteHistoryDetails.length && <div className="p-4 text-sm text-amber-800">No fueling records found for this Site ID.</div>}
            </div>
            <p className="mt-2 text-xs text-slate-500">Estimated consumption = preceding ticket's total after fill − current ticket's before fuel. Consumed per day = estimated consumption ÷ elapsed days between refueling tickets. For consecutive dates (15 vs 14 Oct), 73 L consumption = 73 L/day. Missing or unparseable dates may affect chronological order.</p>
          </>}
        </section>}
        {tab==="currentMonth" && monthPanel==="summary" && <section className="mb-5 rounded-xl border border-emerald-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-lg font-black text-emerald-950">{currentMonthLabel} · Highest Fuel Filled Sites</h3><p className="text-xs text-slate-600">Ranked by total fuel delivered this month, highest first · unique sites · follows region and grid filters</p></div><div className="flex flex-wrap gap-2"><select aria-label="Top fueled sites count" value={topFuelLimit} onChange={e=>setTopFuelLimit(Number(e.target.value))} className="rounded-lg border border-emerald-200 bg-white px-3 py-2 text-sm font-bold">{[10,20,50,100].map(n=><option key={n} value={n}>Top {n}</option>)}<option value={999999}>All Sites</option></select><ExportButtonComponent data={topFuelExport} filename={`Fuel_${currentMonthLabel}_Highest_Sites`} label="Export All Ranked Sites" format="excel" variant="success"/></div></div>
          <div className="mt-3 max-h-[520px] overflow-auto rounded-lg border border-slate-200"><table className="w-full min-w-[760px] border-collapse text-sm"><thead className="sticky top-0 bg-[#075B39] text-white"><tr>{["Rank","Site ID","Grid","Total Fuel Filled (L)","Fill Events","Latest Fuel Date","Share of Month"].map(h=><th key={h} className="px-3 py-3 text-center">{h}</th>)}</tr></thead><tbody>{topCurrentMonthSites.slice(0,topFuelLimit).map((r,i)=><tr key={`${r.grid}-${r.siteId}`} className="border-b border-slate-200 even:bg-emerald-50/40"><td className="px-3 py-2 text-center font-bold">{i+1}</td><td className="px-3 py-2 text-center font-black text-emerald-900">{r.siteId}</td><td className="px-3 py-2 text-center">{r.grid}</td><td className="px-3 py-2 text-center font-black text-red-700">{r.total.toLocaleString()}</td><td className="px-3 py-2 text-center">{r.fills}</td><td className="px-3 py-2 text-center">{r.latest?.toLocaleDateString("en-GB")||"—"}</td><td className="px-3 py-2 text-center">{currentMonthTotal?(r.total/currentMonthTotal*100).toFixed(1):"0.0"}%</td></tr>)}</tbody></table>{!topCurrentMonthSites.length&&<p className="p-4 text-sm text-slate-600">No positive fueling records for this month and selection.</p>}</div>
        </section>}
        {tab==="currentMonth" && monthPanel==="summary" && <>
          {currentMonthName === "Oct" && <>

            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                <div><h3 className="text-base font-black text-[#075B39]">Grid-wise DG Category & Fuel / DG</h3><p className="text-xs text-slate-500">Actual fuel poured (liters) by DG category · monthly benchmark 170 L per unique fueled DG · highest category in each grid highlighted</p></div>
                <ExportButtonComponent data={currentMonthCategoryFuel.matrix.map(r=>{const dg=currentMonthDgGridSummary.find(g=>g.grid===r.grid);return {Grid:r.grid,"DG Fueled Sites":dg?.fueledDGs||0,...Object.fromEntries(currentMonthCategoryFuel.categories.map(c=>[`${c} (L)`,Number(r.values[c].toFixed(2))])),"Total Fuel (L)":Number(r.total.toFixed(2)),"Fuel / DG (L)":dg?.fueledDGs?Number((r.total/dg.fueledDGs).toFixed(2)):null,"Target / DG (L)":perDgMonthlyTarget,"Target Breached":dg?.fueledDGs&&r.total/dg.fueledDGs>perDgMonthlyTarget?"YES":"NO"}})} filename={`Fuel_${currentMonthLabel}_DG_Category_Litres_${view}`} label="Export DG Summary" format="excel" variant="success"/>
              </div>
              <div className="overflow-x-auto"><table className="w-full min-w-[1250px] text-[13px]">
                <thead className="bg-emerald-900 text-white"><tr><th className="whitespace-nowrap px-3 py-3 text-left">Grid</th><th className="whitespace-nowrap px-3 py-3 text-right">DG Fueled Sites</th>{currentMonthCategoryFuel.categories.map(c=><th key={c} className="whitespace-nowrap px-3 py-3 text-right">{c} (L)</th>)}<th className="whitespace-nowrap px-3 py-3 text-right">Total Fuel (L)</th><th className="whitespace-nowrap px-3 py-3 text-right">Fuel / DG (L)</th><th className="px-3 py-3 text-center">Action</th></tr></thead>
                <tbody>{currentMonthCategoryFuel.matrix.map(r=>{const dg=currentMonthDgGridSummary.find(g=>g.grid===r.grid);const count=dg?.fueledDGs||0;const perDG=count?r.total/count:0;const expanded=categoryDrillGrid===r.grid;return <React.Fragment key={r.grid}><tr className={`border-b border-slate-100 even:bg-slate-50 hover:bg-emerald-50 ${expanded?"bg-emerald-50":""}`}><td className="px-3 py-2.5 font-bold text-[#075B39]">{r.grid}</td><td className="px-3 py-2.5 text-right tabular-nums">{count||"—"}</td>{currentMonthCategoryFuel.categories.map(c=><td key={c} className={`px-3 py-2.5 text-right tabular-nums ${r.dominant===c&&r.values[c]>0?"bg-emerald-50 font-bold text-emerald-900":""}`}>{Math.round(r.values[c]).toLocaleString()}</td>)}<td className="px-3 py-2.5 text-right font-bold tabular-nums">{Math.round(r.total).toLocaleString()}</td><td className={`px-3 py-2.5 text-right font-extrabold tabular-nums ${count&&perDG>perDgMonthlyTarget?"bg-red-100 text-red-700":"text-emerald-800"}`}>{count?perDG.toFixed(1):"N/A"}{count&&perDG>perDgMonthlyTarget?" ⚠":""}</td><td className="px-3 py-2 text-center"><button type="button" onClick={()=>setCategoryDrillGrid(expanded?null:r.grid)} className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100">{expanded?"Hide Sites":"View Sites"}{expanded?<ChevronUp className="h-3.5 w-3.5"/>:<ChevronDown className="h-3.5 w-3.5"/>}</button></td></tr>
                {expanded&&<tr><td colSpan={currentMonthCategoryFuel.categories.length+5} className="bg-emerald-50 p-3"><div className="overflow-hidden rounded-lg border border-emerald-200 bg-white"><div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2.5"><div><h4 className="text-sm font-extrabold text-slate-900">{r.grid} · All DG Sites ({categoryGridSites.length})</h4><p className="text-xs text-slate-500">Highest fuel poured first · previous and latest ticket quantities; estimated consumption between two tickets</p></div><div className="flex items-center gap-2"><ExportButtonComponent data={categoryGridExport} filename={`Fuel_${currentMonthLabel}_${r.grid}_DG_Sites`} label="Export Sites CSV" format="csv" variant="success"/><button type="button" onClick={()=>setCategoryDrillGrid(null)} className="rounded-md border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100">Close ×</button></div></div><div className="max-h-[430px] overflow-auto"><table className="w-full min-w-[1550px] text-[13px]"><thead className="sticky top-0 z-10 bg-[#075B39] text-white"><tr>{["Site ID","DG Category","Fuel Poured (L)","Fill Events","Latest Fuel Date","Previous Fuel Date","Previous Filled (L)","Previous Before (L)","Previous Total (L)","Latest Before (L)","Latest Total (L)","Estimated Consumption (L)","170 L/DG"].map((h,i)=><th key={h} className={`px-3 py-2.5 ${i===0||i===1?"text-left":"text-right"}`}>{h}</th>)}</tr></thead><tbody>{categoryGridSites.map(site=><tr key={site.siteId} className="border-b border-slate-100 even:bg-slate-50 hover:bg-emerald-50"><td className="px-3 py-2 font-bold text-[#075B39]">{site.siteId}</td><td className="px-3 py-2">{site.category}</td><td className={`px-3 py-2 text-right font-bold tabular-nums ${site.total>perDgMonthlyTarget?"text-red-700":""}`}>{site.total.toLocaleString(undefined,{maximumFractionDigits:2})}</td><td className="px-3 py-2 text-right">{site.fills}</td><td className="px-3 py-2 text-right">{site.lastDate||"—"}</td>{(()=>{const h=categoryFuelHistory.get(site.siteId.trim().toLowerCase());return <><td className="px-3 py-2 text-right">{h?.previousDate||"—"}</td><td className="px-3 py-2 text-right">{fuelHistoryNumber(h?.previousFilled)}</td><td className="px-3 py-2 text-right">{fuelHistoryNumber(h?.previousBefore)}</td><td className="px-3 py-2 text-right font-semibold">{fuelHistoryNumber(h?.previousTotal)}</td><td className="px-3 py-2 text-right">{fuelHistoryNumber(h?.latestBefore)}</td><td className="px-3 py-2 text-right font-semibold">{fuelHistoryNumber(h?.latestTotal)}</td><td className="px-3 py-2 text-right">{fuelHistoryNumber(h?.estimatedConsumption)}</td></>})()}<td className={`px-3 py-2 text-right font-bold ${site.total>perDgMonthlyTarget?"text-red-700":"text-slate-500"}`}>{site.total>perDgMonthlyTarget?"Above target":"—"}</td></tr>)}</tbody></table></div><div className="border-t border-slate-100 px-3 py-2 text-xs text-slate-600">{categoryGridSites.length} sites · {Math.round(categoryGridSites.reduce((sum,s)=>sum+s.total,0)).toLocaleString()} L poured · Estimated consumption = previous post-fill total minus latest before-fill quantity (where both tickets exist). 170 L is a full-month benchmark.</div></div></td></tr>}</React.Fragment>})}
                <tr className="bg-emerald-100 font-black text-emerald-950"><td className="px-3 py-3">Total</td><td className="px-3 py-3 text-right">{currentMonthDgGridSummary.reduce((sum,g)=>sum+g.fueledDGs,0)}</td>{currentMonthCategoryFuel.categories.map(c=><td key={c} className="px-3 py-3 text-right">{Math.round(currentMonthCategoryFuel.totals[c]).toLocaleString()}</td>)}<td className="px-3 py-3 text-right">{Math.round(currentMonthCategoryFuel.matrix.reduce((sum,r)=>sum+r.total,0)).toLocaleString()}</td><td className="px-3 py-3 text-right">{currentMonthDgGridSummary.reduce((sum,g)=>sum+g.fueledDGs,0)?(currentMonthCategoryFuel.matrix.reduce((sum,r)=>sum+r.total,0)/currentMonthDgGridSummary.reduce((sum,g)=>sum+g.fueledDGs,0)).toFixed(1):"N/A"}</td><td className="px-3 py-3 text-center">—</td></tr></tbody>
              </table></div>
              <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">Fuel / DG = total grid fuel poured ÷ unique DG sites actually fueled during the selected month. Values above 170 L/DG are highlighted red. Inventory DG counts come from Deviation Fuel; unique fueled DG counts and actual fill liters come from Fuel History. Unmatched fuel remains separate to preserve reconciliation. The 170 L target is a monthly benchmark; an in-progress month is not a full-month comparison.</p>
            </section>
          </>}

          <div className="rounded-2xl border border-emerald-200 bg-white shadow-lg overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-100 bg-gradient-to-r from-[#ecfdf5] via-white to-[#f0fdfa] p-5">
              <div><h3 className="text-lg font-black text-slate-950">{currentMonthLabel} · Grid × Date Fuel Matrix</h3><p className="text-xs text-slate-500">Grid IDs in rows · calendar dates in columns · values are Fuel Quantity Filled (L)</p></div>
              <ExportButtonComponent data={currentMonthMatrixExport} filename={`Fuel_${currentMonthLabel}_Grid_Day_Matrix_${view}`} label="Export Matrix" format="excel" variant="success"/>
            </div>
            <div className="max-h-[570px] overflow-auto">
              <table className="min-w-max w-full text-[13px]">
                <thead className="sticky top-0 z-20 bg-[#006B3C] text-white">
                  <tr>
                    <th className="sticky left-0 z-30 bg-[#005c36] px-4 py-4 text-left text-[13px] font-black uppercase tracking-wide">Grid ID</th>
                    {currentMonthUnknownDateRows.length > 0 && <th className="min-w-[110px] px-2 py-4 text-center font-black" title="Fuel records with unrecognized refueling dates">Date N/A</th>}
                    {currentMonthDates.map(day=><th key={day} className="min-w-[72px] border-l border-white/10 px-2 py-4 text-center text-[13px] font-black">{day}</th>)}
                    <th className="sticky right-0 z-30 bg-[#004f30] px-4 py-4 text-center text-[13px] font-black uppercase">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {currentMonthGridMatrix.map(row=><React.Fragment key={row.grid}><tr className="border-b border-slate-200 even:bg-slate-50">
                    <td className="sticky left-0 z-10 bg-white px-3 py-2.5 font-black text-[#006B3C]"><button type="button" onClick={()=>setMonthDrillGrid(monthDrillGrid===row.grid?null:row.grid)} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[14px] font-black text-[#006B3C] hover:bg-emerald-100 hover:text-emerald-900" title={`View all fueled sites in ${row.grid}`}>{row.grid}<ChevronDown className="h-3.5 w-3.5"/></button></td>
                    {currentMonthUnknownDateRows.length > 0 && <td className="bg-amber-50 px-2 py-3 text-center font-bold text-amber-800">{row.days.Unknown ? Math.round(row.days.Unknown).toLocaleString() : "-"}</td>}
                    {currentMonthDates.map(day=>{const v=row.days[String(day)]||0;const heat=v>=500?"bg-rose-50 text-rose-800":v>=300?"bg-amber-50 text-amber-800":v>=150?"bg-emerald-50 text-emerald-800":v>0?"text-slate-900":"text-slate-300";return <td key={day} className={`border-l border-slate-100 px-2 py-3.5 text-center text-[13px] font-bold ${heat}`}>{v>0?Math.round(v).toLocaleString():"-"}</td>})}
                    <td className="sticky right-0 z-10 bg-emerald-100 px-4 py-3.5 text-center text-[14px] font-black text-emerald-900">{Math.round(row.total).toLocaleString()}</td>
                  </tr>
          {monthDrillGrid===row.grid && (
            <tr><td colSpan={currentMonthDates.length+2+(currentMonthUnknownDateRows.length>0?1:0)} className="bg-emerald-50 p-3"><div className="rounded-xl border-2 border-emerald-300 bg-white shadow-sm overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-200 bg-emerald-50 p-4">
                <div className="flex items-center gap-3">
                  <button type="button" onClick={()=>setMonthDrillGrid(null)} className="rounded-lg border border-emerald-300 bg-white px-3 py-2 text-xs font-black text-emerald-800">× Close</button>
                  <div>
                    <div className="text-[10px] font-black uppercase tracking-wide text-emerald-700">{currentMonthName}-{String(currentYear).slice(-2)} Site Drill-down</div>
                    <h3 className="text-xl font-black text-slate-950">{monthDrillGrid} · Which Sites Consumed More Fuel?</h3>
                    <p className="text-xs text-slate-600">{currentMonthDrillSites.length} fueled sites · ranked highest current-month consumption first · daily liters shown by date</p>
                  </div>
                </div>
                <ExportButtonComponent data={currentMonthDrillExport} filename={`Fuel_${currentMonthLabel}_${monthDrillGrid}_Site_Daily`} label={`Export ${monthDrillGrid} Sites`} format="excel" variant="success"/>
              </div>

              <div className="grid grid-cols-2 gap-3 border-b border-slate-200 p-4 sm:grid-cols-4">
                <div><div className="text-[10px] font-black uppercase text-slate-500">Grid Fuel</div><div className="text-2xl font-black text-[#006B3C]">{Math.round(currentMonthDrillTotal).toLocaleString()} L</div></div>
                <div><div className="text-[10px] font-black uppercase text-slate-500">Fueled Sites</div><div className="text-xl font-black">{currentMonthDrillSites.length}</div></div>
                <div><div className="text-[10px] font-black uppercase text-slate-500">Highest Fuel Site</div><div className="text-2xl font-black text-red-600">{currentMonthDrillSites[0]?.siteId || "-"}</div></div>
                <div><div className="text-[10px] font-black uppercase text-slate-500">Highest Site Fuel</div><div className="text-2xl font-black text-red-600">{Math.round(currentMonthDrillSites[0]?.total || 0).toLocaleString()} L</div></div>
              </div>

              <div className="max-h-[600px] overflow-auto">
                <table className="min-w-max w-full text-[13px]">
                  <thead className="sticky top-0 z-20 bg-[#006B3C] text-white">
                    <tr>
                      <th className="sticky left-0 z-30 bg-[#006B3C] px-3 py-3 text-left font-black">Site ID</th>
                      {currentMonthDates.map(day=><th key={day} className="min-w-[60px] px-2 py-3 text-center font-black">{day}</th>)}
                      <th className="bg-[#005A33] px-3 py-3 text-center font-black">{currentMonthName} Total</th>
                      <th className="bg-[#005A33] px-3 py-3 text-center font-black">Fills</th>
                      <th className="bg-[#005A33] px-3 py-3 text-center font-black">Avg/Fill</th>
                      <th className="sticky right-0 z-30 bg-[#004C2B] px-3 py-3 text-center font-black">Grid %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {currentMonthDrillSites.map((row,i)=>{
                      const contribution=currentMonthDrillTotal?(row.total/currentMonthDrillTotal)*100:0;
                      return <tr key={row.siteId} className={`border-b border-slate-200 ${i<3?"bg-red-50":"even:bg-slate-50"}`}>
                        <td className="sticky left-0 z-10 bg-inherit px-3 py-2.5 font-black text-blue-700">{row.siteId}{i<3?<span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-[9px] font-black text-red-700">TOP {i+1}</span>:null}</td>
                        {currentMonthUnknownDateRows.length > 0 && <td className="bg-amber-50 px-2 py-3 text-center font-bold text-amber-800">{row.days.Unknown ? Math.round(row.days.Unknown).toLocaleString() : "-"}</td>}
                    {currentMonthDates.map(day=>{const v=row.days[String(day)]||0;return <td key={day} className={`px-2 py-2.5 text-center font-bold ${v>0?"text-slate-950":"text-slate-300"}`}>{v>0?Math.round(v).toLocaleString():"-"}</td>})}
                        <td className="bg-emerald-50 px-3 py-2.5 text-center font-black text-emerald-900">{Math.round(row.total).toLocaleString()}</td>
                        <td className="px-3 py-2.5 text-center font-black">{row.fills}</td>
                        <td className="px-3 py-2.5 text-center font-black">{row.fills?Math.round(row.total/row.fills).toLocaleString():"-"}</td>
                        <td className="sticky right-0 z-10 bg-emerald-50 px-3 py-2.5 text-center font-black text-emerald-900">{contribution.toFixed(1)}%</td>
                      </tr>
                    })}
                    <tr className="sticky bottom-0 z-20 bg-slate-900 text-white">
                      <td className="sticky left-0 bg-slate-900 px-3 py-3 font-black">Grid Daily Total</td>
                      {currentMonthDates.map(day=>{const v=currentMonthDrillSites.reduce((a,r)=>a+(r.days[String(day)]||0),0);return <td key={day} className="px-2 py-3 text-center font-black">{v?Math.round(v).toLocaleString():"-"}</td>})}
                      <td className="bg-emerald-700 px-3 py-3 text-center font-black">{Math.round(currentMonthDrillTotal).toLocaleString()}</td>
                      <td className="px-3 py-3 text-center font-black">{currentMonthDrillSites.reduce((a,r)=>a+r.fills,0)}</td>
                      <td className="px-3 py-3 text-center font-black">-</td>
                      <td className="sticky right-0 bg-emerald-700 px-3 py-3 text-center font-black">100%</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div></td></tr>
          )}
                  </React.Fragment>)}
                  <tr className="sticky bottom-0 z-20 bg-[#12372a] text-white">
                    <td className="sticky left-0 bg-[#12372a] px-4 py-4 text-[13px] font-black uppercase">Daily Total</td>
                    {currentMonthDates.map(day=>{const v=currentMonthGridMatrix.reduce((a,r)=>a+(r.days[String(day)]||0),0);return <td key={day} className="border-l border-white/10 px-2 py-4 text-center text-[13px] font-black">{Math.round(v).toLocaleString()}</td>})}
                    <td className="sticky right-0 bg-emerald-700 px-3 py-3 text-center font-black">{Math.round(currentMonthTotal).toLocaleString()}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>


        </>}

        </main>
      </div>
    </div>
  );
}
// Supabase-backed Fuel dashboard: PostgreSQL calculates KPIs, daily/grid/site totals.
type BackendFuelProps = Parameters<typeof FuelDashboardLegacy>[0];
type BackendMonth = { fuel_year: number; fuel_month: number; region: string; grid: string; fuel_liters: number; fill_events: number; dg_fueled_sites: number; active_days: number; avg_liters_active_day: number };
type BackendDaily = { fuel_date: string; region: string; grid: string; fuel_liters: number; fill_events: number; dg_fueled_sites: number };
type BackendSite = { site_id: string; region: string; grid: string; fuel_liters: number; fill_events: number; latest_fuel_date: string; is_mobile_dg: boolean };
function BackendFuelDashboard({onBack, onAdvanced}:{onBack:()=>void;onAdvanced:()=>void}) {
  const [month,setMonth]=useState(()=>new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Karachi'}).slice(0,7));
  const [region,setRegion]=useState('overall');
  const [grid,setGrid]=useState('all');
  const [siteQuery,setSiteQuery]=useState('');
  const [data,setData]=useState<{monthly:BackendMonth[];daily:BackendDaily[];sites:BackendSite[]}>({monthly:[],daily:[],sites:[]});
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [refresh,setRefresh]=useState(0);
  const [year,mon]=month.split('-').map(Number);
  useEffect(()=>{
    let active=true;
    const load=async()=>{
      setLoading(true);setError('');
      try {
        const env=(import.meta as any).env||{};
        const base=String(env.VITE_SUPABASE_URL||'').replace(/\/$/,'');
        const key=String(env.VITE_SUPABASE_PUBLISHABLE_KEY||env.VITE_SUPABASE_ANON_KEY||'');
        const saved=sessionStorage.getItem('cell_avb_supabase_session');
        const session=saved?JSON.parse(saved):null;
        if(!base||!key||!session?.access_token) throw new Error('Supabase sign-in required');
        const query=(table:string)=>{
          const params=new URLSearchParams({select:'*',fuel_year:`eq.${year}`,fuel_month:`eq.${mon}`,limit:'10000'});
          return fetch(`${base}/rest/v1/${table}?${params}`,{headers:{apikey:key,Authorization:`Bearer ${session.access_token}`}}).then(async r=>{
            if(!r.ok) throw new Error(`${table}: HTTP ${r.status}: ${(await r.text()).slice(0,120)}`);
            return r.json();
          });
        };
        const [monthly,daily,sites]=await Promise.all([query('v_fuel_monthly'),query('v_fuel_daily'),query('v_fuel_site_month')]);
        if(active) setData({monthly,daily,sites});
      }catch(e){if(active)setError(e instanceof Error?e.message:String(e));}
      finally{if(active)setLoading(false);}
    };
    load();return()=>{active=false;};
  },[year,mon,refresh]);
  const grids=useMemo(()=>Array.from(new Set(data.monthly.filter(r=>region==='overall'||r.region===region).map(r=>r.grid))).sort(),[data.monthly,region]);
  useEffect(()=>{if(grid!=='all'&&!grids.includes(grid))setGrid('all');},[grid,grids]);
  const match=(r:{region:string;grid:string})=>(region==='overall'||r.region===region)&&(grid==='all'||r.grid===grid);
  const monthly=data.monthly.filter(match);
  const sites=data.sites.filter(match);
  const daily=data.daily.filter(match);
  const liters=monthly.reduce((a,r)=>a+Number(r.fuel_liters),0);
  const events=monthly.reduce((a,r)=>a+Number(r.fill_events),0);
  const uniqueSites=new Set(sites.filter(s=>!s.is_mobile_dg&&Number(s.fuel_liters)>0).map(s=>s.site_id)).size;
  const dayRows=Array.from(daily.reduce((m,r)=>{const v=m.get(r.fuel_date)||{date:r.fuel_date,liters:0,events:0};v.liters+=Number(r.fuel_liters);v.events+=Number(r.fill_events);m.set(r.fuel_date,v);return m;},new Map<string,{date:string;liters:number;events:number}>()).values()).sort((a,b)=>a.date.localeCompare(b.date));
  const avg=dayRows.length?liters/dayRows.length:0;
  const siteRows=sites.filter(s=>s.site_id.toLowerCase().includes(siteQuery.toLowerCase())).sort((a,b)=>Number(b.fuel_liters)-Number(a.fuel_liters));
  const gridRows=Array.from(monthly.reduce((m,r)=>{const v=m.get(r.grid)||{grid:r.grid,liters:0,events:0,sites:0};v.liters+=Number(r.fuel_liters);v.events+=Number(r.fill_events);v.sites+=Number(r.dg_fueled_sites);m.set(r.grid,v);return m;},new Map<string,{grid:string;liters:number;events:number;sites:number}>()).values()).sort((a,b)=>b.liters-a.liters);
  const fmt=(v:number)=>v.toLocaleString(undefined,{maximumFractionDigits:1});
  const download=(name:string,rows:Record<string,unknown>[])=>{
    if(!rows.length)return;
    const cols=Object.keys(rows[0]);
    const escape=(v:unknown)=>`"${String(v??'').replace(/"/g,'""')}"`;
    const csv=[cols.map(escape).join(','),...rows.map(r=>cols.map(c=>escape(r[c])).join(','))].join('\n');
    const a=document.createElement('a');const u=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.href=u;a.download=`Fuel_${name}_${month}.csv`;a.click();URL.revokeObjectURL(u);
  };
  const boxStyle='rounded-xl border border-emerald-200 bg-white p-4 shadow-sm';
  return <div className="min-h-screen bg-sky-50 p-4 text-slate-800 md:p-6">
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-black text-emerald-900">Fuel Management · {month}</h1><p className="text-xs text-slate-500">Live Supabase reporting views · calculations run in PostgreSQL</p></div><div className="flex flex-wrap gap-2"><button onClick={onBack} className="rounded-lg bg-slate-700 px-4 py-2 text-white">← Home</button><button onClick={onAdvanced} className="rounded-lg bg-emerald-800 px-4 py-2 text-white">Historical & Advanced Analysis</button></div></div>
    <div className={`${boxStyle} mb-4 flex flex-wrap gap-3`}>
      <label className="text-sm font-semibold">Month <select className="ml-2 rounded border p-2" value={month} onChange={e=>setMonth(e.target.value)}>{Array.from({length:36},(_,i)=>{const d=new Date(new Date().getFullYear(),new Date().getMonth()-i,1);const key=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;return <option key={key} value={key}>{d.toLocaleDateString('en-GB',{month:'long',year:'numeric'})}</option>})}</select></label>
      <label className="text-sm font-semibold">Region <select className="ml-2 rounded border p-2" value={region} onChange={e=>{setRegion(e.target.value);setGrid('all');}}><option value="overall">Overall</option><option value="C-1">C-1</option><option value="C-6">C-6</option></select></label>
      <label className="text-sm font-semibold">Grid <select className="ml-2 rounded border p-2" value={grid} onChange={e=>setGrid(e.target.value)}><option value="all">All Grids</option>{grids.map(g=><option key={g} value={g}>{g}</option>)}</select></label>
      <button onClick={()=>setRefresh(x=>x+1)} className="rounded-lg border border-emerald-600 px-4 py-2 text-sm font-bold text-emerald-800">Refresh live data</button>
    </div>
    {error&&<div className="mb-4 rounded-lg border border-red-300 bg-red-50 p-4 text-red-800">{error}</div>}
    {loading?<p className="p-6">Loading calculated fuel views…</p>:<>
    <div className="mb-4 grid gap-3 md:grid-cols-4">{[['Fuel Filled MTD',`${fmt(liters)} L`],['DG Fueled Sites',fmt(uniqueSites)],['Fill Events',fmt(events)],['Average / Active Day',`${fmt(avg)} L`]].map(([label,value])=><div className={boxStyle} key={label}><div className="text-xs font-bold uppercase text-slate-500">{label}</div><div className="mt-2 text-2xl font-black text-emerald-800">{value}</div></div>)}</div>
    <section className={`${boxStyle} mb-4`}><div className="mb-3 flex items-center justify-between"><h2 className="font-bold text-emerald-900">Daily Fuel Trend</h2><button onClick={()=>download('Daily',dayRows)} className="text-sm font-bold text-emerald-700">Export CSV</button></div>{dayRows.length?<div className="h-64"><ResponsiveContainer width="100%" height="100%"><BarChart data={dayRows}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="date"/><YAxis/><Tooltip/><Bar dataKey="liters" name="Fuel (L)" fill="#d59b24"/></BarChart></ResponsiveContainer></div>:<p>No dated fuel entries found for this month.</p>}</section>
    <section className={`${boxStyle} mb-4`}><div className="mb-3 flex justify-between"><h2 className="font-bold text-emerald-900">Grid Fuel Summary</h2><button onClick={()=>download('Grid',gridRows)} className="text-sm font-bold text-emerald-700">Export CSV</button></div><div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-emerald-800 text-white"><tr>{['Grid','Fuel (L)','Fill Events','DG Fueled Sites'].map(h=><th key={h} className="p-2 text-left">{h}</th>)}</tr></thead><tbody>{gridRows.map(r=><tr key={r.grid} className="border-b"><td className="p-2">{r.grid}</td><td>{fmt(r.liters)}</td><td>{r.events}</td><td>{r.sites}</td></tr>)}</tbody></table></div></section>
    <section className={boxStyle}><div className="mb-3 flex flex-wrap justify-between gap-2"><h2 className="font-bold text-emerald-900">Site-wise Fuel History · Selected Month</h2><div className="flex gap-2"><input className="rounded border p-2 text-sm" placeholder="Search Site ID" value={siteQuery} onChange={e=>setSiteQuery(e.target.value)}/><button onClick={()=>download('Sites',siteRows)} className="text-sm font-bold text-emerald-700">Export CSV</button></div></div><div className="max-h-[420px] overflow-auto"><table className="w-full text-sm"><thead className="sticky top-0 bg-emerald-800 text-white"><tr>{['Site ID','Grid','Fuel (L)','Fill Events','Last Fuel Date'].map(h=><th key={h} className="p-2 text-left">{h}</th>)}</tr></thead><tbody>{siteRows.map((r,i)=><tr key={`${r.grid}-${r.site_id}-${i}`} className="border-b"><td className="p-2">{r.site_id}</td><td>{r.grid}</td><td>{fmt(Number(r.fuel_liters))}</td><td>{r.fill_events}</td><td>{r.latest_fuel_date||'—'}</td></tr>)}</tbody></table></div></section>
    </>}
  </div>;
}
// The original Fuel Management presentation is the primary screen.
// Supabase remains the source of truth for new fueling events. The detailed
// dashboard receives only the latest event rows; PostgreSQL reporting views
// remain available for aggregated reports without a full browser-side scan.
export default function FuelDashboard(props: BackendFuelProps) {
  const [liveRows, setLiveRows] = useState<Record<string, any>[]>([]);
  const [liveError, setLiveError] = useState("");
  const [liveLoaded,setLiveLoaded]=useState(false);
  useEffect(() => {
    let active = true;
    const fetchLive = async () => {
      try {
        const env = (import.meta as any).env || {};
        const base = String(env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
        const key = String(env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || "");
        if (!base || !key) throw new Error("Supabase configuration unavailable");
        const events:any[]=[];
        for(let offset=0;;offset+=1000){
          const params=new URLSearchParams({select:"site_id,grid,month_label,refueling_time,before_qty,filled_qty,fuel_year,fuel_month,source_row",or:"(fuel_year.gt.2026,and(fuel_year.eq.2026,fuel_month.gte.11))",order:"fuel_year.asc,fuel_month.asc,source_row.asc",limit:"1000",offset:String(offset)});
          const response=await fuelAuthenticatedFetch(base,key,`${base}/rest/v1/v_fuel_events?${params}`);
          if(!response.ok) throw new Error(`Supabase fuel events: HTTP ${response.status}`);
          const page=await response.json();events.push(...page);if(page.length<1000)break;
        }
        if (active) {
          setLiveRows(events.map((r: any) => ({
            "Site ID Name": r.site_id, "Grid": r.grid, "Month": r.month_label,
            "Refueling Time": r.refueling_time, "Before Filling Fuel Quantity": r.before_qty,
            "Fuel Quantity Filled": r.filled_qty, "Year": r.fuel_year,
            "Month_1": FUEL_MONTH_ORDER[Number(r.fuel_month)-1], "Sub Region": String(r.grid || "").startsWith("C1") ? "C1" : "C6",
          })));
          setLiveLoaded(true);
          setLiveError("");
        }
      } catch (err) {
        if (active) setLiveError(err instanceof Error ? err.message : String(err));
      }
    };
    fetchLive();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") fetchLive(); }, 60000);
    const onVisible = () => { if (document.visibilityState === "visible") fetchLive(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { active = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, []);
  const merged = useMemo<SheetPayload | null>(() => {
    const old = props.data?.rows || [];
    if (!old.length && !liveRows.length) return props.data ?? { sheetTitle: "Fuel History", tabTitle: "Fuel History", totalRows: 0, fetchedAt: new Date().toISOString(), headers: [], rows: [] } as SheetPayload;
    // Supabase is authoritative from November 2026 onward (historical cutover). Preserve every source event,
    // including legitimately repeated refuelings with identical quantities.
    // Never deduplicate live tickets by site/date/quantity.
    const isLivePeriod = (r: Record<string, any>) => {
      const year = Number(r["Year"] ?? r["year"]);
      const month = String(r["Month"] ?? r["Month_1"] ?? r["month"] ?? "").trim().toLowerCase();
      const date = String(r["Refueling Time"] ?? "").trim().toLowerCase();
      return year > 2026 || (year === 2026 && (month.includes("nov") || date.includes("-nov") || month.includes("dec") || date.includes("-dec")));
    };
    const rows = liveLoaded
      ? [...old.filter(r => !isLivePeriod(r)), ...liveRows]
      : old;
    return { headers: props.data?.headers || Object.keys(rows[0] || {}), rows } as SheetPayload;
  }, [props.data, liveRows,liveLoaded]);
  return <>
    {liveError && <div className="border-b border-amber-200 bg-amber-50 px-5 py-2 text-xs text-amber-900">Live fuel data unavailable: {liveError}. {liveError.includes("401") ? "Your Supabase session may have expired. Please sign out and sign in again to reload fuel records." : "Please check the backend connection; historical data may be incomplete."}</div>}
    <FuelDashboardLegacy {...props} data={merged} />
  </>;
}
