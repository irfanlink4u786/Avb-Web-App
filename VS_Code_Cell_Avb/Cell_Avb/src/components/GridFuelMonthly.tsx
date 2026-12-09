import React, { useEffect, useMemo, useState } from "react";

type FuelGrid = { grid: string; fueled_dgs: number; fuel_filled_liters: number; average_liters_per_dg: number | null; monthly_target_liters: number; target_utilization_pct: number | null; balance_liters: number };
export default function GridFuelMonthly({ month, region = "overall", grid = "__all" }: { month: string; region?: string; grid?: string }) {
  const [allRows, setRows] = useState<FuelGrid[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const date = useMemo(() => (["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"].indexOf(month.trim().toLowerCase().slice(0,3)) + 1), [month]);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true); setError(""); setRows([]);
      try {
        if (!date) throw new Error("Invalid selected fuel month");
        const env = (import.meta as any).env || {};
        const base = String(env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
        const key = String(env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || "");
        const raw = sessionStorage.getItem("cell_avb_supabase_session");
        const token = raw ? JSON.parse(raw)?.access_token : null;
        if (!base || !key || !token) throw new Error("Sign in to load fuel performance.");
        const params = new URLSearchParams({ select: "grid,fueled_dgs,fuel_filled_liters,average_liters_per_dg,monthly_target_liters,target_utilization_pct,balance_liters", fuel_year: "eq." + new Date().toLocaleString("en-GB", {year:"numeric",timeZone:"Asia/Karachi"}), fuel_month: "eq." + date, order: "grid.asc" });
        const response = await fetch(base + "/rest/v1/cell_avb_grid_fuel_monthly?" + params, { headers: { apikey: key, Authorization: "Bearer " + token }, cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Supabase fuel summary: HTTP " + response.status + " " + (await response.text()).slice(0,200));
        const data = await response.json();
        if (!controller.signal.aborted) setRows(data.filter((r: FuelGrid) => /^C(?:1|6)\d{3}$/.test(r.grid)));
      } catch (e: any) { if (!controller.signal.aborted) setError(e?.message || "Unable to load fuel summary"); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }
    load();
    return () => controller.abort();
  }, [date]);
  const rows = allRows.filter(r => (region === "overall" || r.grid.startsWith(region.replace("-",""))) && (grid === "__all" || r.grid === grid));
  const totalDG = rows.reduce((n,r)=>n+Number(r.fueled_dgs||0),0);
  const totalFuel = rows.reduce((n,r)=>n+Number(r.fuel_filled_liters||0),0);
  const average = totalDG ? totalFuel/totalDG : 0;
  const fmt = (n:number)=>n.toLocaleString("en-GB",{minimumFractionDigits:2,maximumFractionDigits:2});
  return <section className="rounded-xl border border-slate-200 bg-white p-5 mt-5 text-slate-900">
    <h3 className="text-lg font-extrabold">Monthly DG Fuel Summary — {date ? new Date(2000,date-1,1).toLocaleString("en-GB",{month:"long"}) : "Invalid Month"} {new Date().toLocaleString("en-GB",{year:"numeric",timeZone:"Asia/Karachi"})}</h3>
    <p className="text-sm text-slate-600 mb-3">Grid-wise distinct fueled DG sites and actual fuel consumption</p>
    {loading ? <p>Loading grid fuel performance…</p> : error ? <p className="text-red-600">{error}</p> : rows.length === 0 ? <p>No grid fuel records available for this month.</p> : (
      <div className="space-y-3"><div className="grid grid-cols-2 gap-2 lg:grid-cols-4">{[{label:"Fueled DGs",value:totalDG.toLocaleString(),color:"from-blue-600 to-indigo-800"},{label:"Total Fuel Filled",value:fmt(totalFuel)+" L",color:"from-emerald-500 to-teal-800"},{label:"Average / DG",value:fmt(average)+" L",color:"from-amber-500 to-orange-700"},{label:"Grids",value:String(rows.length),color:"from-violet-500 to-purple-800"}].map(k=><div key={k.label} className={"rounded-xl bg-gradient-to-br "+k.color+" px-4 py-3 text-white shadow-md"}><div className="text-xs font-bold text-white">{k.label}</div><div className="text-2xl font-black text-white">{k.value}</div></div>)}</div><div className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-100">
            <tr>{["Grid", "Fueled DGs", "Fuel Filled (L)", "Average/DG (L)"].map(label => <th key={label} className="p-2">{label}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map(r => <tr key={r.grid} className="border-t border-slate-200">
              <td className="p-2 font-bold">{r.grid}</td>
              <td className="p-2">{r.fueled_dgs}</td>
              <td className="p-2">{Number(r.fuel_filled_liters).toFixed(2)}</td>
              <td className="p-2">{r.average_liters_per_dg == null ? "—" : Number(r.average_liters_per_dg).toFixed(2)}</td>
            </tr>)}
          </tbody><tfoot>{(region==="overall"?["C1","C6","Grand Total"]:[region.replace("-",""),"Grand Total"]).map(region=>{const group=region==="Grand Total"?rows:rows.filter(r=>r.grid.startsWith(region));const dg=group.reduce((n,r)=>n+Number(r.fueled_dgs||0),0);const fuel=group.reduce((n,r)=>n+Number(r.fuel_filled_liters||0),0);return <tr key={region} className={region==="Grand Total"?"bg-emerald-900 text-white font-black":"bg-emerald-100 text-emerald-950 font-bold"}><td className="p-2">{region==="Grand Total"?region:region+" Total"}</td><td className="p-2">{dg}</td><td className="p-2">{fmt(fuel)}</td><td className="p-2">{dg?fmt(fuel/dg):"—"}</td></tr>})}</tfoot>
        </table>
      </div></div>
    )}
  </section>;
}
