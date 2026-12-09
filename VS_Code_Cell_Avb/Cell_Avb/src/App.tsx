import "./overall-summary-readability.css";
import "./enterprise-polish.css";
const CrucialBelowBase = React.lazy(() => import("./CrucialBelowBase"));
const SSLUpgradeMonitor = React.lazy(() => import("./SSLUpgradeMonitor"));
const FuelDashboard = React.lazy(() => import("./FuelDashboard"));
const CellAvbPowerModules = React.lazy(() => import("./CellAvbPowerModules"));
import React, { useState, useEffect, useMemo, Fragment, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  LayoutDashboard,
  Users,
  Crown,
  TrendingUp,
  TrendingDown,
  Sparkles,
  Zap,
  Battery,
  AlertTriangle,
  BatteryWarning,
  Radio,
  RefreshCw,
  Database,
  AlertCircle,
  Menu,
  Activity,
  MapPin,
  ChevronDown,
  ChevronUp,
  Award,
  Search,
  X,
  Cpu,
  FileSpreadsheet,
  Network,
  Share2,
  Building2,
  Fuel,
  ListChecks,
  Clock,
  CalendarDays,
  CheckCircle2,
  GitCompare,
  CircleDollarSign,
} from "lucide-react";
import {
  ComposedChart,
  BarChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  Cell,
  Area,
  LabelList,
} from "recharts";
import ErrorBoundary from "./components/ErrorBoundary";
import OverallSummaryComponent from "./components/OverallSummary";
import ExportButton from "./components/ExportButton";
import { type SheetPayload } from "./types";
import {
  type SiteData,
  PGS_GROUP,
  SB_GROUP,
  CATEGORY_COLORS,
  CATEGORY_THRESHOLDS,
  normalizeRow,
  hasDG,
  hasLiIon,
  hasAGM,
  isBelowBase,
  isNPSSite,
} from "./types";


// Current-month CA bands; missing/zero CA is excluded from these bands.
type CaBand = "all" | "below95" | "95to98" | "above98";
const matchesCaBand = (value: number, band: CaBand) => {
  if (band === "all") return true;
  if (!Number.isFinite(value) || value <= 0) return false;
  if (band === "below95") return value < 95;
  if (band === "95to98") return value >= 95 && value < 98;
  return value >= 98;
};
const caBandOptions: { value: CaBand; label: string }[] = [
  { value: "all", label: "All CA" },
  { value: "below95", label: "Below 95%" },
  { value: "95to98", label: "95% to <98%" },
  { value: "above98", label: "98% & Above" },
];

// ============================================================
//  EMPLOYEE PERFORMANCE — INLINE / SELF-CONTAINED
//  Expanded All Sites includes latest 3 actual populated Cell AVB days.
// ============================================================

type EmployeePerformanceProps = {
  sites: SiteData[];
  lastUpdatedDate?: string;
};

type EmployeePerformanceLevel = "zongLead" | "msGtl" | "clusterOwner";

const EMP_MONTHS: Record<string, number> = {
  Jan: 0,
  Feb: 1,
  Mar: 2,
  Apr: 3,
  May: 4,
  Jun: 5,
  Jul: 6,
  Aug: 7,
  Sep: 8,
  Oct: 9,
  Nov: 10,
  Dec: 11,
};

const MONTH_LABELS: Record<string, string> = {
  Jan: "Jan",
  Feb: "Feb",
  Mar: "Mar",
  Apr: "Apr",
  May: "May",
  Jun: "Jun",
  Jul: "Jul",
  Aug: "Aug",
  Sep: "Sep",
  Oct: "Oct",
  Nov: "Nov",
  Dec: "Dec",
};

/**
 * Normalize supported sheet date headers such as:
 * 18-Sep-26
 * 18 Sep 26
 * 18/SEP/2026
 *
 * Returns D-Mmm-YY, e.g. 18-Sep-26.
 */
function empNormalizeDailyDateKey(raw: string): string | null {
  const text = String(raw ?? "").trim();
  if (!text) return null;

  const match = text.match(
    /^(\d{1,2})[-\s/]([A-Za-z]{3,9})[-\s/](\d{2,4})$/
  );
  if (!match) return null;

  const day = Number(match[1]);
  const rawMonth = match[2].slice(0, 3);
  const month =
    rawMonth.charAt(0).toUpperCase() + rawMonth.slice(1).toLowerCase();

  if (
    !Number.isFinite(day) ||
    day < 1 ||
    day > 31 ||
    EMP_MONTHS[month] === undefined
  ) {
    return null;
  }

  const year =
    match[3].length === 4 ? match[3].slice(-2) : match[3].padStart(2, "0");

  return `${day}-${month}-${year}`;
}

function empDateKeyToTime(key: string): number {
  const normalized = empNormalizeDailyDateKey(key);
  if (!normalized) return Number.NaN;

  const [dayText, month, yearText] = normalized.split("-");
  return new Date(
    2000 + Number(yearText),
    EMP_MONTHS[month],
    Number(dayText)
  ).getTime();
}

function empFormatDailyDateHeader(key: string): string {
  const normalized = empNormalizeDailyDateKey(key);
  if (!normalized) return key;

  const [day, month] = normalized.split("-");
  return `${day}-${MONTH_LABELS[month] ?? month}`;
}

/**
 * dailyData may contain the same logical date in a slightly different format
 * than the normalized key. This helper makes the lookup robust.
 */
function empGetDailyAvb(site: SiteData, normalizedDate: string): number {
  const dailyData = site.dailyData ?? {};

  if (
    Object.prototype.hasOwnProperty.call(dailyData, normalizedDate) &&
    Number.isFinite(Number(dailyData[normalizedDate]))
  ) {
    return Number(dailyData[normalizedDate]);
  }

  for (const [rawKey, rawValue] of Object.entries(dailyData)) {
    const normalized = empNormalizeDailyDateKey(rawKey);
    const value = Number(rawValue);

    if (
      normalized === normalizedDate &&
      Number.isFinite(value)
    ) {
      return value;
    }
  }

  return 0;
}

function empCaTextClass(value: number): string {
  if (value <= 0) return "text-slate-400";
  if (value < 98) return "text-red-600";
  if (value < 99) return "text-amber-700";
  return "text-emerald-700";
}

// Shared enterprise-style availability badge; visual-only, no KPI logic changes.
function AvailabilityBadge({ value, digits = 2 }: { value: number; digits?: number }) {
  const valid = Number.isFinite(value) && value > 0;
  const tone = !valid
    ? "bg-slate-100 text-slate-500 ring-slate-200"
    : value < 98
      ? "bg-rose-50 text-rose-700 ring-rose-200"
      : value < 99
        ? "bg-amber-50 text-amber-800 ring-amber-200"
        : "bg-emerald-50 text-emerald-800 ring-emerald-200";
  return <span className={`inline-flex min-w-[74px] justify-center rounded-full px-2.5 py-1 text-xs font-bold tabular-nums ring-1 ring-inset ${tone}`}>{valid ? `${value.toFixed(digits)}%` : "–"}</span>;
}

function EmployeePerformance({
  sites,
  lastUpdatedDate = "",
}: EmployeePerformanceProps) {
  const [level, setLevel] = useState<EmployeePerformanceLevel>("zongLead");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [caBand, setCaBand] = useState<CaBand>("all");

  const activeSites = useMemo(
    () => sites.filter((site) => Number(site.currentAvb) > 0 && matchesCaBand(Number(site.currentAvb), caBand)),
    [sites, caBand]
  );

  /**
   * Latest 3 ACTUAL populated Cell AVB dates.
   *
   * Rules:
   * 1. Date must exist in dailyData.
   * 2. At least one site must contain a valid >0 value for that date.
   * 3. Date cannot be later than lastUpdatedDate.
   * 4. When lastUpdatedDate is supplied, only the same month/year is used.
   * 5. Return the latest three dates in chronological order.
   */
  const latest3Dates = useMemo(() => {
    const availableDates = new Set<string>();
    const cutoff = empNormalizeDailyDateKey(lastUpdatedDate);

    const cutoffParts = cutoff?.split("-") ?? [];
    const cutoffMonth = cutoffParts[1] ?? "";
    const cutoffYear = cutoffParts[2] ?? "";
    const cutoffTime = cutoff ? empDateKeyToTime(cutoff) : Number.POSITIVE_INFINITY;

    activeSites.forEach((site) => {
      Object.entries(site.dailyData ?? {}).forEach(([rawKey, rawValue]) => {
        const normalized = empNormalizeDailyDateKey(rawKey);
        const value = Number(rawValue);

        if (!normalized) return;
        if (!Number.isFinite(value) || value <= 0) return;

        const currentTime = empDateKeyToTime(normalized);
        if (!Number.isFinite(currentTime)) return;
        if (currentTime > cutoffTime) return;

        if (cutoff) {
          const [, month, year] = normalized.split("-");
          if (month !== cutoffMonth || year !== cutoffYear) return;
        }

        availableDates.add(normalized);
      });
    });

    return Array.from(availableDates)
      .sort((a, b) => empDateKeyToTime(a) - empDateKeyToTime(b))
      .slice(-3);
  }, [activeSites, lastUpdatedDate]);

  const employeeRows = useMemo(() => {
    const employeeMap = new Map<string, SiteData[]>();

    activeSites.forEach((site) => {
      const employee =
        String(site[level] ?? "Unassigned").trim() || "Unassigned";

      if (!employeeMap.has(employee)) {
        employeeMap.set(employee, []);
      }

      employeeMap.get(employee)!.push(site);
    });

    return Array.from(employeeMap.entries())
      .map(([name, employeeSites]) => {
        const avg =
          employeeSites.length > 0
            ? employeeSites.reduce(
                (sum, site) => sum + Number(site.currentAvb || 0),
                0
              ) / employeeSites.length
            : 0;

        return {
          name,
          sites: employeeSites,
          avg,
        };
      })
      .sort((a, b) => a.avg - b.avg);
  }, [activeSites, level]);

  const employeeSummaryExport = employeeRows.map(row => ({
    Employee: row.name, "Total Sites": row.sites.length,
    "Current CA (%)": Number(row.avg.toFixed(2)), "Employee Level": level,
  }));
  const employeeSiteExport = (employeeSites: SiteData[], employeeName: string) =>
    employeeSites.map(site => {
      const result: Record<string, string | number> = {
        Employee: employeeName, "Site ID": site.siteName,
        "Cluster Owner": site.clusterOwner || "-", "CMPAK GTL": site.zongLead || "-",
        "Revenue Category": site.revenueCategory || "-",
        "Current Month CA (%)": Number(site.currentAvb || 0),
        "Sub-Region": site.subRegion || "-", Grid: site.grid || "-",
        DG: site.dgStatus || site.dgInstalled || "-",
        "Li-ion": site.liIonInstalled || "-", "BB Status": site.bbStatus || "-",
      };
      latest3Dates.forEach(date => {
        result[`${empFormatDailyDateHeader(date)} Cell AVB (%)`] = empGetDailyAvb(site, date);
      });
      return result;
    });

  const levelButtons: { id: EmployeePerformanceLevel; label: string }[] = [
    { id: "zongLead", label: "CMPAK GTL" },
    { id: "msGtl", label: "MPL GTL" },
    { id: "clusterOwner", label: "Cluster Owner" },
  ];

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-5">
        <div>
          <h3 className="text-lg font-extrabold text-slate-950">
            Employee Performance
          </h3>
          <p className="mt-1 text-xs font-medium text-slate-600">
            Open an employee to view all sites with latest 3 days Cell AVB.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExportButtonComponent data={employeeSummaryExport} filename={`employees_${level}_summary`} label="Export Summary" format="excel" variant="primary" />
          <ExportButtonComponent data={employeeRows.flatMap(row => employeeSiteExport(row.sites, row.name))} filename={`employees_${level}_all_sites`} label="Export All Sites" format="excel" variant="success" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="employee-ca-band" className="text-xs font-bold text-slate-700">Current CA</label>
          <select id="employee-ca-band" value={caBand} onChange={e => { setCaBand(e.target.value as CaBand); setExpanded(null); }} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900">
            {caBandOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
        <div className="flex gap-1 rounded-lg bg-slate-100 p-1">
          {levelButtons.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setLevel(item.id);
                setExpanded(null);
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-extrabold transition-colors ${
                level === item.id
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-slate-800 hover:bg-white"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Employee summary */}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-900 text-white">
            <tr>
              <th className="px-4 py-3 text-left font-extrabold uppercase tracking-wide text-white">
                Employee
              </th>
              <th className="px-4 py-3 text-center font-extrabold uppercase tracking-wide text-white">
                Sites
              </th>
              <th className="px-4 py-3 text-center font-extrabold uppercase tracking-wide text-white">
                Current CA
              </th>
              <th className="px-4 py-3 text-center font-extrabold uppercase tracking-wide text-white">
                View Sites
              </th>
            </tr>
          </thead>

          <tbody>
            {employeeRows.map((row) => {
              const isExpanded = expanded === row.name;

              return (
                <React.Fragment key={row.name}>
                  <tr className="border-t border-slate-100 even:bg-slate-50/60 transition-colors duration-200 hover:bg-emerald-50/50">
                    <td className="px-4 py-3 font-bold text-slate-950">
                      {row.name}
                    </td>

                    <td className="px-4 py-3 text-center font-extrabold text-slate-950">
                      {row.sites.length}
                    </td>

                    <td
                      className={`px-4 py-3 text-center text-base font-black ${empCaTextClass(
                        row.avg
                      )}`}
                    >
                      <AvailabilityBadge value={row.avg} />
                    </td>

                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        onClick={() =>
                          setExpanded(isExpanded ? null : row.name)
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-extrabold text-emerald-800 transition-all duration-200 hover:bg-emerald-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                      >
                        View
                        {isExpanded ? (
                          <ChevronUp size={15} />
                        ) : (
                          <ChevronDown size={15} />
                        )}
                      </button>
                    </td>
                  </tr>

                  {/* Expanded All Sites */}
                  {isExpanded && (
                    <tr>
                      <td colSpan={4} className="bg-slate-50 p-4">
                        <div className="overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm">
                          <div className="border-b border-slate-200 bg-white px-4 py-3">
                            <h4 className="text-sm font-black text-black">
                              All Sites ({row.sites.length})
                            </h4>

                            <div className="mt-2">
                              <ExportButtonComponent data={employeeSiteExport(row.sites, row.name)} filename={`employee_${row.name.replace(/[^a-z0-9]+/gi, "_")}_sites`} label="Export Employee Sites" format="excel" variant="success" />
                            </div>
                            <p className="mt-1 text-xs font-semibold text-slate-700">
                              Latest 3 days Cell AVB:
                              {latest3Dates.length > 0 ? (
                                <span className="ml-1 font-extrabold text-black">
                                  {latest3Dates
                                    .map(empFormatDailyDateHeader)
                                    .join(" | ")}
                                </span>
                              ) : (
                                <span className="ml-1 text-red-600">
                                  No populated daily AVB dates found
                                </span>
                              )}
                            </p>
                          </div>

                          <div className="overflow-x-auto">
                            <table className="min-w-[1350px] w-full text-sm">
                              <thead
                                className="employee-all-sites-header bg-emerald-900 text-white"
                              >
                                <tr className="border-b border-sky-200">
                                  <th className="px-3 py-3 text-left text-[12px] font-black !text-white whitespace-nowrap">
                                    Site ID
                                  </th>
                                  <th className="px-3 py-3 text-left text-[12px] font-black !text-white whitespace-nowrap">Cluster Owner</th>
                                  <th className="px-3 py-3 text-left text-[12px] font-black !text-white whitespace-nowrap">CMPAK GTL</th>
                                  <th className="px-3 py-3 text-left text-[12px] font-black !text-white whitespace-nowrap">
                                    Revenue Category
                                  </th>
                                  <th className="px-3 py-3 text-center text-[12px] font-black !text-white whitespace-nowrap">
                                    Current Month
                                  </th>
                                  <th className="px-3 py-3 text-center text-[12px] font-black !text-white whitespace-nowrap">
                                    Sub-Region
                                  </th>
                                  <th className="px-3 py-3 text-center text-[12px] font-black !text-white whitespace-nowrap">
                                    DG
                                  </th>
                                  <th className="px-3 py-3 text-center text-[12px] font-black !text-white whitespace-nowrap">
                                    Li-ion
                                  </th>
                                  <th className="px-3 py-3 text-center text-[12px] font-black !text-white whitespace-nowrap">
                                    BB Status
                                  </th>

                                  {latest3Dates.map((date) => (
                                    <th
                                      key={date}
                                      className="min-w-[120px] px-3 py-3 text-center text-[12px] font-black !text-white whitespace-nowrap"
                                    >
                                      <div>
                                        {empFormatDailyDateHeader(date)}
                                      </div>
                                      <div className="mt-0.5 text-[10px] font-black uppercase tracking-wide !text-white">
                                        Cell AVB
                                      </div>
                                    </th>
                                  ))}
                                </tr>
                              </thead>

                              <tbody>
                                {[...row.sites]
                                  .sort(
                                    (a, b) =>
                                      Number(a.currentAvb || 0) -
                                      Number(b.currentAvb || 0)
                                  )
                                  .map((site) => (
                                    <tr
                                      key={site.siteName}
                                      className="border-t border-slate-100 even:bg-slate-50/60 transition-colors duration-200 hover:bg-emerald-50/60"
                                    >
                                      <td className="px-3 py-3 font-extrabold text-blue-700 whitespace-nowrap">
                                        {site.siteName}
                                      </td>
                                      <td className="px-3 py-3 font-semibold text-slate-900 whitespace-nowrap">{site.clusterOwner || "-"}</td>
                                      <td className="px-3 py-3 font-semibold text-slate-900 whitespace-nowrap">{site.zongLead || "-"}</td>

                                      <td className="px-3 py-3 font-bold text-slate-950 whitespace-nowrap">
                                        {site.revenueCategory || "-"}
                                      </td>

                                      <td
                                        className={`px-3 py-3 text-center text-[15px] font-black whitespace-nowrap ${empCaTextClass(
                                          Number(site.currentAvb || 0)
                                        )}`}
                                      >
                                        <AvailabilityBadge value={Number(site.currentAvb || 0)} />
                                      </td>

                                      <td className="px-3 py-3 text-center font-bold text-slate-950 whitespace-nowrap">
                                        {site.subRegion || "-"}
                                      </td>

                                      <td className="px-3 py-3 text-center font-semibold text-slate-900 whitespace-nowrap">
                                        {site.dgStatus ||
                                          site.dgInstalled ||
                                          "-"}
                                      </td>

                                      <td className="px-3 py-3 text-center font-semibold text-slate-900 whitespace-nowrap">
                                        {site.liIonInstalled || "-"}
                                      </td>

                                      <td className="px-3 py-3 text-center font-semibold text-slate-900 whitespace-nowrap">
                                        {site.bbStatus || "-"}
                                      </td>

                                      {latest3Dates.map((date) => {
                                        const value = empGetDailyAvb(site, date);

                                        return (
                                          <td
                                            key={`${site.siteName}-${date}`}
                                            className={`px-3 py-3 text-center text-[15px] font-black whitespace-nowrap ${empCaTextClass(
                                              value
                                            )}`}
                                          >
                                            <AvailabilityBadge value={value} />
                                          </td>
                                        );
                                      })}
                                    </tr>
                                  ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}

            {employeeRows.length === 0 && (
              <tr>
                <td
                  colSpan={4}
                  className="px-4 py-12 text-center font-semibold text-slate-500"
                >
                  No employee/site data available.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ============================================================
//  REVENUE LOST SITES — SEPTEMBER DAILY CELL AVB MONITORING
// ============================================================
function RevenueLostSitesPage({
  sites,
  revenueLostData,
  lastUpdatedDate,
}: {
  sites: SiteData[];
  revenueLostData: SheetPayload | null;
  lastUpdatedDate?: string;
}) {
  const [search, setSearch] = useState("");

  const revenueSiteIds = useMemo(() => {
    if (!revenueLostData?.rows?.length) return [] as string[];

    // Revenue Lost tab may use Site ID / SITE_ID / Site-ID / Site Id / SiteID,
    // or may contain the site number in the first populated column.
    // Normalize headers so Google Sheet formatting differences do not hide sites.
    const normalizeHeader = (value: any) =>
      String(value ?? "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");

    const siteHeaderAliases = new Set([
      "siteid",
      "site",
      "sitecode",
      "siteids",
      "sitesid",
      "cellsiteid",
      "btsid",
    ]);

    const ids: string[] = [];

    revenueLostData.rows.forEach((row: Record<string, any>) => {
      const entries = Object.entries(row ?? {});

      // 1) Prefer a column whose normalized header clearly means Site ID.
      let raw: any = undefined;
      for (const [key, value] of entries) {
        if (siteHeaderAliases.has(normalizeHeader(key))) {
          raw = value;
          break;
        }
      }

      // 2) Fallback: find the first populated value that looks like a CMPAK site ID.
      if (raw === undefined || raw === null || String(raw).trim() === "") {
        const candidate = entries.find(([, value]) => {
          const text = String(value ?? "").trim();
          return /^\d{3,6}$/.test(text) || /^[A-Za-z]{0,4}\d{3,6}$/.test(text);
        });
        raw = candidate?.[1];
      }

      // 3) Last fallback: first non-empty cell in the row.
      if (raw === undefined || raw === null || String(raw).trim() === "") {
        raw = entries.find(([, value]) => String(value ?? "").trim() !== "")?.[1];
      }

      const id = String(raw ?? "").trim();
      if (id) ids.push(id);
    });

    return Array.from(new Set(ids));
  }, [revenueLostData]);

  const siteMap = useMemo(() => {
    const map = new Map<string, SiteData>();
    sites.forEach((site) => map.set(String(site.siteName ?? "").trim().toLowerCase(), site));
    return map;
  }, [sites]);

  const latestDates = useMemo(() => {
    const cutoff = normalizeDailyDateKey(lastUpdatedDate || "");
    const cutoffTime = cutoff ? empDateKeyToTime(cutoff) : Number.POSITIVE_INFINITY;
    const cutoffParts = cutoff?.split("-") ?? [];
    const available = new Set<string>();

    revenueSiteIds.forEach((id) => {
      const site = siteMap.get(id.toLowerCase());
      if (!site) return;
      Object.entries(site.dailyData ?? {}).forEach(([rawKey, rawValue]) => {
        const key = normalizeDailyDateKey(rawKey);
        const value = Number(rawValue);
        if (!key || !Number.isFinite(value)) return;
        if (empDateKeyToTime(key) > cutoffTime) return;
        if (cutoff) {
          const [, month, year] = key.split("-");
          if (month !== cutoffParts[1] || year !== cutoffParts[2]) return;
        }
        available.add(key);
      });
    });

    return Array.from(available).sort((a, b) => empDateKeyToTime(a) - empDateKeyToTime(b));
  }, [revenueSiteIds, siteMap, lastUpdatedDate]);

  const rows = useMemo(() => revenueSiteIds.map((id) => {
    const site = siteMap.get(id.toLowerCase());
    return { id, site };
  }).filter(({ id, site }) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [id, site?.grid, site?.subRegion, site?.revenueCategory, site?.zongLead, site?.msGtl, site?.clusterOwner]
      .some((v) => String(v ?? "").toLowerCase().includes(q));
  }), [revenueSiteIds, siteMap, search]);

  const latestDate = latestDates[latestDates.length - 1];
  const latestValues = rows.map(({ site }) => site && latestDate ? empGetDailyAvb(site, latestDate) : 0).filter(v => v > 0);
  const avgLatest = latestValues.length ? latestValues.reduce((a, b) => a + b, 0) / latestValues.length : 0;
  const below98 = latestValues.filter(v => v < 98).length;
  const missing = revenueSiteIds.filter(id => !siteMap.has(id.toLowerCase())).length;

  const exportData = rows.map(({ id, site }) => {
    const out: Record<string, any> = {
      "Site ID": id,
      "Revenue Category": site?.revenueCategory || "-",
      "Sub-Region": site?.subRegion || "-",
      "Grid": site?.grid || "-",
      "Current Month CA": site?.currentAvb ? site.currentAvb.toFixed(2) + "%" : "-",
      "CMPAK GTL": site?.zongLead || "-",
      "MPL GTL": site?.msGtl || "-",
      "Cluster Owner": site?.clusterOwner || "-",
    };
    latestDates.forEach(date => {
      const value = site ? empGetDailyAvb(site, date) : 0;
      out[empFormatDailyDateHeader(date)] = value > 0 ? value.toFixed(2) + "%" : "-";
    });
    return out;
  });

  if (!revenueLostData) {
    return <div className="rounded-xl border border-amber-300 bg-amber-50 p-8 text-center text-amber-900 font-semibold">Revenue Lost sites sheet tab is not available. Please confirm the active-month Google Sheet tab name is exactly <b>Revenue Lost sites</b>.</div>;
  }

  return (
    <div className="space-y-5">
      <SectionBanner icon={<CircleDollarSign className="w-6 h-6 text-red-500" />} title="Revenue Lost Sites — Daily Cell AVB" subtitle={`${revenueSiteIds.length} revenue-lost sites under daily availability monitoring`} gradient="from-red-500/10 to-amber-500/10" />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4"><div className="text-xs font-bold text-slate-500 uppercase">Revenue Lost Sites</div><div className="mt-1 text-2xl font-black text-slate-950">{revenueSiteIds.length}</div></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><div className="text-xs font-bold text-slate-500 uppercase">Latest Daily Avg</div><div className={`mt-1 text-2xl font-black ${empCaTextClass(avgLatest)}`}>{avgLatest > 0 ? `${avgLatest.toFixed(2)}%` : "-"}</div><div className="text-[11px] text-slate-500">{latestDate ? empFormatDailyDateHeader(latestDate) : "No daily date"}</div></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><div className="text-xs font-bold text-slate-500 uppercase">Below 98% Today</div><div className="mt-1 text-2xl font-black text-red-600">{below98}</div></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><div className="text-xs font-bold text-slate-500 uppercase">Not Matched in AVB</div><div className={`mt-1 text-2xl font-black ${missing ? "text-amber-700" : "text-emerald-700"}`}>{missing}</div></div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div><h3 className="font-black text-slate-950">Daily Cell AVB Monitoring</h3><p className="text-xs text-slate-500 mt-1">Daily CA is matched from the active month Cell AVB sheet by Site ID.</p></div>
          <div className="flex flex-wrap gap-2">
            <div className="relative"><Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search site / grid / owner" className="pl-9 pr-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 outline-none transition-all duration-200 focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/30" /></div>
            <ExportButtonComponent data={exportData} filename="Revenue_Lost_Sites_Daily_Cell_AVB" label="Export" format="excel" variant="success" />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-[1400px] w-full text-sm">
            <thead className="bg-emerald-900 text-white">
              <tr>
                {["Site ID","Category","Sub-Region","Grid","Current Month","CMPAK GTL","MPL GTL","Cluster Owner"].map(h => <th key={h} className="px-3 py-3 text-left text-xs font-black text-white whitespace-nowrap">{h}</th>)}
                {latestDates.map(date => <th key={date} className="px-3 py-3 text-center text-xs font-black text-white whitespace-nowrap">{empFormatDailyDateHeader(date)}<div className="text-[9px] uppercase">Cell AVB</div></th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ id, site }) => <tr key={id} className="border-t border-slate-100 even:bg-slate-50/60 transition-colors duration-200 hover:bg-emerald-50/60">
                <td className="px-3 py-3 font-black text-blue-700 whitespace-nowrap">{id}</td>
                <td className="px-3 py-3 font-semibold text-slate-900 whitespace-nowrap">{site?.revenueCategory || "-"}</td>
                <td className="px-3 py-3 font-semibold text-slate-900 whitespace-nowrap">{site?.subRegion || "-"}</td>
                <td className="px-3 py-3 font-semibold text-slate-900 whitespace-nowrap">{site?.grid || "-"}</td>
                <td className={`px-3 py-3 text-center font-black ${empCaTextClass(Number(site?.currentAvb || 0))}`}><AvailabilityBadge value={Number(site?.currentAvb || 0)} /></td>
                <td className="px-3 py-3 text-slate-900 whitespace-nowrap">{site?.zongLead || "-"}</td>
                <td className="px-3 py-3 text-slate-900 whitespace-nowrap">{site?.msGtl || "-"}</td>
                <td className="px-3 py-3 text-slate-900 whitespace-nowrap">{site?.clusterOwner || "-"}</td>
                {latestDates.map(date => { const value = site ? empGetDailyAvb(site, date) : 0; return <td key={`${id}-${date}`} className={`px-3 py-3 text-center font-black whitespace-nowrap ${empCaTextClass(value)}`}><AvailabilityBadge value={value} /></td>; })}
              </tr>)}
              {rows.length === 0 && <tr><td colSpan={8 + latestDates.length} className="px-4 py-12 text-center text-slate-500">No Revenue Lost sites found. Google Sheet rows received: {revenueLostData?.rows?.length ?? 0}. Check the Site ID column if this remains zero.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}


// ============================================================
//  3 BASICS KPIs — OCTOBER 2026
//  Joins "3 Basics KPIs" with Sheet1 by SID and shows current CA + latest 3 days.
// ============================================================
const THREE_BASIC_KPIS = [
  "Below Base",
  "Down Cells",
  "Zero Traffic",
  "High Fluctuation Sites",
  "VSWR",
  "High Temp",
  "Phase Missing Cases",
] as const;

function ThreeBasicsKpiPage({
  kpiData,
  sites,
  lastUpdatedDate,
}: {
  kpiData: SheetPayload | null;
  sites: SiteData[];
  lastUpdatedDate?: string;
}) {
  const [expandedGrid, setExpandedGrid] = useState<string | null>(null);
  const [kpiFilter, setKpiFilter] = useState<string>("All");
  const [revenueFilter, setRevenueFilter] = useState<string>("All");
  const [statusFilter, setStatusFilter] = useState<string>("All");
  const [coFilter, setCoFilter] = useState<string>("All");
  const [gtlFilter, setGtlFilter] = useState<string>("All");
  const [zoneLeadFilter, setZoneLeadFilter] = useState<string>("All");
  const [search, setSearch] = useState("");

  const norm = (v: any) => String(v ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  const get = (row: Record<string, any>, names: string[]) => {
    const keys = Object.keys(row ?? {});
    for (const name of names) {
      const exact = keys.find(k => norm(k) === norm(name));
      if (exact) return row[exact];
    }
    return "";
  };

  const siteMap = useMemo(() => {
    const m = new Map<string, SiteData>();
    sites.forEach(site => m.set(String(site.siteName ?? "").trim(), site));
    return m;
  }, [sites]);

  const latest3Dates = useMemo(() => {
    const available = new Set<string>();
    const cutoff = empNormalizeDailyDateKey(lastUpdatedDate || "");
    const cutoffTime = cutoff ? empDateKeyToTime(cutoff) : Number.POSITIVE_INFINITY;
    const cutoffParts = cutoff?.split("-") ?? [];
    sites.forEach(site => {
      Object.entries(site.dailyData ?? {}).forEach(([raw, rawValue]) => {
        const key = empNormalizeDailyDateKey(raw);
        const value = Number(rawValue);
        if (!key || !Number.isFinite(value) || value <= 0) return;
        if (empDateKeyToTime(key) > cutoffTime) return;
        if (cutoff) {
          const [, month, year] = key.split("-");
          if (month !== cutoffParts[1] || year !== cutoffParts[2]) return;
        }
        available.add(key);
      });
    });
    return Array.from(available)
      .sort((a,b) => empDateKeyToTime(a) - empDateKeyToTime(b))
      .slice(-3);
  }, [sites, lastUpdatedDate]);

  const rows = useMemo(() => (kpiData?.rows ?? []).map((raw: Record<string, any>, idx: number) => {
    const sid = String(get(raw, ["SID","Site ID","SiteID","Site"]) ?? "").trim();
    const site = siteMap.get(sid);
    const rawKpi = String(get(raw, ["KPI","3 Basic KPI","3 Basics KPI"]) ?? "").trim();
    const kpiAliases: Record<string, string> = {
      [norm("Fluctuated Sites")]: "High Fluctuation Sites",
      [norm("High TempAlm")]: "High Temp",
    };
    const canonicalKpi = kpiAliases[norm(rawKpi)] || THREE_BASIC_KPIS.find(k => norm(k) === norm(rawKpi)) || rawKpi || "Unspecified";
    const subRegion = String(get(raw, ["SubRegion","Sub-Region","Sub Region"]) || site?.subRegion || "").trim();
    const grid = String(get(raw, ["Grid"]) || site?.grid || "").trim();
    return {
      key: `${sid}-${canonicalKpi}-${idx}`,
      sid,
      site,
      subRegion,
      grid,
      revenue: String(get(raw, ["Revenue","Revenue Category","Category"]) || site?.revenueCategory || "").trim(),
      kpi: canonicalKpi,
      co: String(get(raw, ["CO","Cluster Owner"]) || site?.clusterOwner || "").trim(),
      gtl: String(get(raw, ["GTL","MS GTL","MPL GTL"]) || site?.msGtl || "").trim(),
      cmpak: String(get(raw, ["CMPAK","CMPAK GTL","Zone Lead","Zong Lead"]) || site?.zongLead || "").trim(),
      status: String(get(raw, ["Open/Close","Open Close","Status"]) || "Open").trim(),
      category: String(get(raw, ["Category","Issue Category"]) || "").trim(),
      rca: String(get(raw, ["RCA","Root Cause"]) || "").trim(),
      action: String(get(raw, ["Action","Action Required","Plan"]) || "").trim(),
      currentCa: Number(site?.currentAvb || 0),
    };
  }).filter(r => r.sid), [kpiData, siteMap]);

  const regionKey = (r: any) => {
    const sr = String(r.subRegion || "").toUpperCase().replace(/\s+/g,"");
    const g = String(r.grid || "").toUpperCase();
    if (sr.includes("CENTRAL-1") || sr === "C-1" || sr === "C1" || g.startsWith("C1")) return "C-1";
    if (sr.includes("CENTRAL-6") || sr === "C-6" || sr === "C6" || g.startsWith("C6")) return "C-6";
    return r.subRegion || "Other";
  };

  const statusIsOpen = (v: string) => !/clos|resolv|done/i.test(v);

  const revenueLabel = (value: string) => {
    const n = norm(value);
    if (n === "platinum" && /\+/.test(value)) return "Plat+";
    if (n === "platinumplus") return "Plat+";
    if (n === "platinum") return "Plat";
    return value;
  };

  const revenueOptions = useMemo(() => {
    const preferred = ["platinumplus", "platinum", "gold", "silver", "bronze"];
    const values = Array.from(new Set(rows.map(r => r.revenue).filter(Boolean)));
    return values.sort((a, b) => {
      const key = (v: string) => /\+/.test(v) && norm(v) === "platinum" ? "platinumplus" : norm(v);
      const ai = preferred.indexOf(key(a));
      const bi = preferred.indexOf(key(b));
      if (ai >= 0 && bi >= 0) return ai - bi;
      if (ai >= 0) return -1;
      if (bi >= 0) return 1;
      return a.localeCompare(b);
    });
  }, [rows]);

  const ownerFilteredRows = useMemo(() => rows.filter(r =>
    (revenueFilter === "All" || norm(r.revenue) === norm(revenueFilter)) &&
    (coFilter === "All" || r.co === coFilter) &&
    (gtlFilter === "All" || r.gtl === gtlFilter) &&
    (zoneLeadFilter === "All" || r.cmpak === zoneLeadFilter)
  ), [rows, revenueFilter, coFilter, gtlFilter, zoneLeadFilter]);

  const regionSummary = useMemo(() => ["C-1","C-6"].map(region => {
    const rr = ownerFilteredRows.filter(r => regionKey(r) === region);
    const counts: Record<string, number> = {};
    THREE_BASIC_KPIS.forEach(k => counts[k] = rr.filter(r => r.kpi === k).length);
    return {
      region,
      total: rr.length,
      open: rr.filter(r => statusIsOpen(r.status)).length,
      closed: rr.filter(r => !statusIsOpen(r.status)).length,
      counts,
    };
  }), [ownerFilteredRows]);

  const gridSummary = useMemo(() => {
    const map = new Map<string, any>();
    ownerFilteredRows.forEach(r => {
      const grid = r.grid || "Unassigned";
      if (!map.has(grid)) {
        const counts: Record<string, number> = {};
        THREE_BASIC_KPIS.forEach(k => counts[k] = 0);
        map.set(grid, { grid, region: regionKey(r), total: 0, open: 0, closed: 0, counts });
      }
      const x = map.get(grid);
      x.total += 1;
      if (statusIsOpen(r.status)) x.open += 1; else x.closed += 1;
      if (x.counts[r.kpi] !== undefined) x.counts[r.kpi] += 1;
    });
    return Array.from(map.values()).sort((a,b) => b.open - a.open || b.total - a.total || a.grid.localeCompare(b.grid));
  }, [ownerFilteredRows]);

  // Ownership dropdowns cascade from Revenue Category -> CO -> GTL -> Zone Lead.
  const coOptions = useMemo(() => Array.from(new Set(
    rows.filter(r => revenueFilter === "All" || norm(r.revenue) === norm(revenueFilter))
      .map(r => r.co).filter(Boolean)
  )).sort(), [rows, revenueFilter]);

  const gtlOptions = useMemo(() => Array.from(new Set(
    rows.filter(r =>
      (revenueFilter === "All" || norm(r.revenue) === norm(revenueFilter)) &&
      (coFilter === "All" || r.co === coFilter)
    ).map(r => r.gtl).filter(Boolean)
  )).sort(), [rows, revenueFilter, coFilter]);

  const zoneLeadOptions = useMemo(() => Array.from(new Set(
    rows.filter(r =>
      (revenueFilter === "All" || norm(r.revenue) === norm(revenueFilter)) &&
      (coFilter === "All" || r.co === coFilter) &&
      (gtlFilter === "All" || r.gtl === gtlFilter)
    ).map(r => r.cmpak).filter(Boolean)
  )).sort(), [rows, revenueFilter, coFilter, gtlFilter]);

  useEffect(() => {
    if (coFilter !== "All" && !coOptions.includes(coFilter)) setCoFilter("All");
  }, [revenueFilter, coOptions, coFilter]);

  useEffect(() => {
    if (gtlFilter !== "All" && !gtlOptions.includes(gtlFilter)) setGtlFilter("All");
  }, [revenueFilter, coFilter, gtlOptions, gtlFilter]);

  useEffect(() => {
    if (zoneLeadFilter !== "All" && !zoneLeadOptions.includes(zoneLeadFilter)) setZoneLeadFilter("All");
  }, [revenueFilter, coFilter, gtlFilter, zoneLeadOptions, zoneLeadFilter]);

  const visibleRows = useMemo(() => rows.filter(r => {
    if (expandedGrid && r.grid !== expandedGrid) return false;
    if (kpiFilter !== "All" && r.kpi !== kpiFilter) return false;
    if (revenueFilter !== "All" && norm(r.revenue) !== norm(revenueFilter)) return false;
    if (statusFilter === "Open" && !statusIsOpen(r.status)) return false;
    if (statusFilter === "Closed" && statusIsOpen(r.status)) return false;
    if (coFilter !== "All" && r.co !== coFilter) return false;
    if (gtlFilter !== "All" && r.gtl !== gtlFilter) return false;
    if (zoneLeadFilter !== "All" && r.cmpak !== zoneLeadFilter) return false;
    const q = search.trim().toLowerCase();
    if (q && ![r.sid,r.grid,r.subRegion,r.revenue,r.kpi,r.co,r.gtl,r.cmpak,r.category,r.rca,r.action]
      .some(v => String(v ?? "").toLowerCase().includes(q))) return false;
    return true;
  }), [rows, expandedGrid, kpiFilter, revenueFilter, statusFilter, coFilter, gtlFilter, zoneLeadFilter, search]);

  const exportRows = visibleRows.map(r => {
    const out: Record<string, any> = {
      SID: r.sid, SubRegion: r.subRegion, Revenue: r.revenue, Grid: r.grid, KPI: r.kpi,
      "Current Month CA": r.currentCa > 0 ? `${r.currentCa.toFixed(2)}%` : "-",
      CO: r.co, GTL: r.gtl, CMPAK: r.cmpak, Status: r.status,
      Category: r.category, RCA: r.rca, Action: r.action,
    };
    latest3Dates.forEach(d => {
      const v = r.site ? empGetDailyAvb(r.site, d) : 0;
      out[`${empFormatDailyDateHeader(d)} AVB`] = v > 0 ? `${v.toFixed(2)}%` : "-";
    });
    return out;
  });

  if (!kpiData) return (
    <div className="rounded-xl border border-amber-300 bg-amber-50 p-8 text-center font-bold text-amber-900">
      3 Basics KPIs data has not loaded. The tab exists in the October workbook. Please refresh; if the issue continues, inspect the Google Sheets request error in the browser console.
    </div>
  );

  return (
    <div className="space-y-6">
      <SectionBanner
        icon={<Activity className="w-6 h-6 text-blue-600" />}
        title="3 Basics KPIs — October 2026"
        subtitle={`${rows.length} KPI cases · Joined with Sheet1 Cell AVB by SID · Current month + latest 3 days`}
        gradient="from-blue-500/10 to-cyan-500/10"
      />

      {/* Revenue Category — top-level 3 Basics filter */}
      <div className="rounded-xl border border-emerald-200 bg-white p-4 shadow-sm">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-black uppercase tracking-wide text-slate-500">Revenue Category</div>
            <div className="text-xs font-semibold text-slate-600">Filter all 3 Basics KPI cards, sub-region, grid and site detail.</div>
          </div>
          <div className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-black text-emerald-800">
            {revenueFilter === "All" ? "All Revenue Categories" : revenueLabel(revenueFilter)}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {["All", ...revenueOptions].map(category => (
            <button key={category} type="button" onClick={() => { setRevenueFilter(category); setExpandedGrid(null); }}
              className={`rounded-lg border px-4 py-2 text-sm font-black transition ${revenueFilter === category ? "border-emerald-600 bg-[#006B3C] text-white shadow-sm" : "border-slate-300 bg-white text-slate-800 hover:bg-emerald-50"}`}>
              {category === "All" ? "All Categories" : revenueLabel(category)}
            </button>
          ))}
        </div>
      </div>

      {/* CO / GTL / Zone Lead ownership filters — selection updates KPI cards + grid view */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1 block text-[11px] font-black uppercase tracking-wide text-slate-500">CO</label>
            <select value={coFilter} onChange={e => { setCoFilter(e.target.value); setExpandedGrid(null); }}
              className="min-w-[220px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900">
              <option value="All">All COs</option>
              {coOptions.map(v => <option key={v} value={v}>{v}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-black uppercase tracking-wide text-slate-500">GTL</label>
            <select value={gtlFilter} onChange={e => { setGtlFilter(e.target.value); setExpandedGrid(null); }}
              className="min-w-[220px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900">
              <option value="All">All GTLs</option>
              {gtlOptions.map(v => <option key={v} value={v}>{v}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-black uppercase tracking-wide text-slate-500">Zone Lead</label>
            <select value={zoneLeadFilter} onChange={e => { setZoneLeadFilter(e.target.value); setExpandedGrid(null); }}
              className="min-w-[220px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900">
              <option value="All">All Zone Leads</option>
              {zoneLeadOptions.map(v => <option key={v} value={v}>{v}</option>)}
            </select>
          </div>
          <button onClick={() => { setCoFilter("All"); setGtlFilter("All"); setZoneLeadFilter("All"); setKpiFilter("All"); setRevenueFilter("All"); setStatusFilter("All"); setSearch(""); setExpandedGrid(null); }}
            className="rounded-lg border border-slate-300 bg-slate-50 px-4 py-2 text-sm font-black text-slate-700 hover:bg-slate-100">
            Clear Filters
          </button>
          <div className="ml-auto rounded-lg bg-blue-50 px-4 py-2 text-xs font-bold text-blue-900">
            Showing KPIs for: {revenueFilter === "All" ? "All Revenue" : revenueLabel(revenueFilter)} · {coFilter === "All" ? "All COs" : coFilter} · {gtlFilter === "All" ? "All GTLs" : gtlFilter} · {zoneLeadFilter === "All" ? "All Zone Leads" : zoneLeadFilter}
          </div>
        </div>
      </div>

      {/* KPI visibility cards */}
      <div className="basics-kpi-color-grid grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        {THREE_BASIC_KPIS.map(k => {
          const total = ownerFilteredRows.filter(r => r.kpi === k).length;
          const open = ownerFilteredRows.filter(r => r.kpi === k && statusIsOpen(r.status)).length;
          return <button key={k} onClick={() => setKpiFilter(kpiFilter === k ? "All" : k)}
            className={`rounded-xl border p-4 text-left shadow-sm transition ${kpiFilter===k?"border-blue-500 bg-blue-50 ring-2 ring-blue-200":"border-slate-200 bg-white hover:bg-slate-50"}`}>
            <div className="text-[11px] font-black text-slate-600">{k}</div>
            <div className="mt-1 text-2xl font-black text-slate-950">{total}</div>
            <div className="text-[11px] font-bold text-red-600">{open} Open</div>
          </button>;
        })}
      </div>

      {/* Sub-region summary first, as requested */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200">
          <h3 className="font-black text-slate-950">Sub-Region Wise 3 Basics Summary</h3>
          <p className="text-xs text-slate-500">C-1 vs C-6 · KPI-wise case visibility</p>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-[1200px] w-full text-sm">
            <thead><tr>
              <th className="px-3 py-3 text-left">Sub-Region</th>
              {THREE_BASIC_KPIS.map(k => <th key={k} className="px-3 py-3 text-center whitespace-nowrap">{k}</th>)}
              <th className="px-3 py-3 text-center">Open</th><th className="px-3 py-3 text-center">Closed</th><th className="px-3 py-3 text-center">Total</th>
            </tr></thead>
            <tbody>{regionSummary.map(r => <tr key={r.region}>
              <td className="px-3 py-3 font-black">{r.region}</td>
              {THREE_BASIC_KPIS.map(k => <td key={k} className="px-3 py-3 text-center font-bold">{r.counts[k]}</td>)}
              <td className="px-3 py-3 text-center font-black text-red-600">{r.open}</td>
              <td className="px-3 py-3 text-center font-black text-emerald-700">{r.closed}</td>
              <td className="px-3 py-3 text-center font-black">{r.total}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </div>

      {/* Grid summary with View drill-down */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200">
          <h3 className="font-black text-slate-950">Grid Wise KPI Summary</h3>
          <p className="text-xs text-slate-500">Worst/open grids first · use View for complete site-level details</p>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-[1300px] w-full text-sm">
            <thead><tr>
              <th className="px-3 py-3 text-left">Grid</th><th className="px-3 py-3 text-center">Region</th>
              {THREE_BASIC_KPIS.map(k => <th key={k} className="px-3 py-3 text-center whitespace-nowrap">{k}</th>)}
              <th className="px-3 py-3 text-center">Open</th><th className="px-3 py-3 text-center">Total</th><th className="px-3 py-3 text-center">View</th>
            </tr></thead>
            <tbody>{gridSummary.map(g => <Fragment key={g.grid}>
              <tr>
                <td className="px-3 py-3 font-black">{g.grid}</td><td className="px-3 py-3 text-center font-bold">{g.region}</td>
                {THREE_BASIC_KPIS.map(k => <td key={k} className="px-3 py-3 text-center font-bold">{g.counts[k]}</td>)}
                <td className="px-3 py-3 text-center font-black text-red-600">{g.open}</td>
                <td className="px-3 py-3 text-center font-black">{g.total}</td>
                <td className="px-3 py-3 text-center"><button onClick={() => setExpandedGrid(expandedGrid===g.grid?null:g.grid)}
                  className="rounded-lg bg-sky-100 px-3 py-1.5 text-xs font-black text-blue-800">{expandedGrid===g.grid?"Hide":"View"}</button></td>
              </tr>
              {expandedGrid===g.grid && <tr><td colSpan={12} className="bg-slate-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                  <div><div className="font-black text-slate-950">{g.grid} · Site KPI Detail</div>
                    <div className="text-xs text-slate-500">Latest AVB: {latest3Dates.map(empFormatDailyDateHeader).join(" | ") || "-"}</div></div>
                  <div className="flex flex-wrap gap-2">
                    <select value={kpiFilter} onChange={e=>setKpiFilter(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900">
                      <option>All</option>{THREE_BASIC_KPIS.map(k=><option key={k}>{k}</option>)}
                    </select>
                    <select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900">
                      <option>All</option><option>Open</option><option>Closed</option>
                    </select>
                    <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search site / owner / RCA"
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"/>
                    <ExportButtonComponent data={exportRows} filename={`3_Basics_${g.grid}`} label="Export" format="excel" variant="success"/>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="grid-performance-detail-table min-w-[1900px] w-full text-sm">
                    <thead><tr>
                      {["SID","SubRegion","Revenue","Grid","KPI","Current Month CA",...latest3Dates.map(d=>`${empFormatDailyDateHeader(d)} AVB`),"CO","GTL","CMPAK","Open/Close","Category","RCA","Action"].map(h=>
                        <th key={h} className="px-3 py-3 text-left text-xs font-black whitespace-nowrap">{h}</th>)}
                    </tr></thead>
                    <tbody>{visibleRows.map(r => <tr key={r.key}>
                      <td className="px-3 py-3 font-black text-blue-700">{r.sid}</td><td className="px-3 py-3">{r.subRegion||"-"}</td>
                      <td className="px-3 py-3">{r.revenue||"-"}</td><td className="px-3 py-3 font-bold">{r.grid||"-"}</td>
                      <td className="px-3 py-3 font-black">{r.kpi}</td>
                      <td className={`px-3 py-3 text-center font-black ${empCaTextClass(r.currentCa)}`}>{r.currentCa>0?`${r.currentCa.toFixed(2)}%`:"-"}</td>
                      {latest3Dates.map(d=>{const v=r.site?empGetDailyAvb(r.site,d):0;return <td key={d} className={`px-3 py-3 text-center font-black ${empCaTextClass(v)}`}>{v>0?`${v.toFixed(2)}%`:"-"}</td>})}
                      <td className="px-3 py-3">{r.co||"-"}</td><td className="px-3 py-3">{r.gtl||"-"}</td><td className="px-3 py-3">{r.cmpak||"-"}</td>
                      <td className={`px-3 py-3 font-black ${statusIsOpen(r.status)?"text-red-600":"text-emerald-700"}`}>{r.status}</td>
                      <td className="px-3 py-3">{r.category||"-"}</td><td className="px-3 py-3 max-w-[360px] whitespace-normal">{r.rca||"-"}</td>
                      <td className="px-3 py-3 max-w-[360px] whitespace-normal">{r.action||"-"}</td>
                    </tr>)}
                    {visibleRows.length===0 && <tr><td colSpan={15+latest3Dates.length} className="px-4 py-10 text-center text-slate-500">No matching KPI cases.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </td></tr>}
            </Fragment>)}</tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ============================================================
//  CELL AVB SUPABASE DATA LAYER (C-1 / C-6 ONLY)
//  Supabase is the only external data source.
// ============================================================
const CELL_MASTER_TABLE = "cell_avb_c1_c6_site_master";
const CELL_CA_TABLE = "ca_tracker_oct2026";

/**
 * October CA and technology availability come exclusively from Supabase.
 * The 27-field C-1/C-6 master is the site population; supporting Google
 * All available data comes from Supabase.
 *
 * Access: the site master requires an authenticated Supabase session.
 * Never put a service-role key in a browser application.
 */
async function fetchCellAvbFromSupabase(): Promise<SheetPayload> {
  const env = (import.meta as any).env || {};
  const base = String(env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
  const key = String(env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || "");
  if (!base || !key) throw new Error("Missing Supabase URL or publishable key in Vite configuration");

  // Dashboard login must be a real Supabase Auth session, not a local UI flag.
  const sessionRaw = sessionStorage.getItem("cell_avb_supabase_session");
  const session = sessionRaw ? JSON.parse(sessionRaw) : null;
  if (!session?.access_token) throw new Error("Supabase authentication required. Please sign in using your Supabase Auth email and password.");
  let token = String(session.access_token);
  if (Number(session.expires_at || 0) * 1000 < Date.now() + 60000) {
    if (!session.refresh_token) throw new Error("Supabase session expired. Please sign in again.");
    const refreshed = await fetch(`${base}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST", headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: session.refresh_token })
    });
    if (!refreshed.ok) { sessionStorage.removeItem("cell_avb_supabase_session"); throw new Error("Supabase session expired. Please sign in again."); }
    const next = await refreshed.json();
    next.expires_at = Math.floor(Date.now() / 1000) + Number(next.expires_in || 3600);
    sessionStorage.setItem("cell_avb_supabase_session", JSON.stringify(next));
    token = next.access_token;
  }
  const headers = { apikey: key, Authorization: `Bearer ${token}`, Accept: "application/json" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);

  const fetchPages = async (table: string, columns: string, filter = "", maxRows = 8000) => {
    const pageSize = 1000;
    const offsets = Array.from({ length: Math.ceil(maxRows / pageSize) }, (_, i) => i * pageSize);
    const load = async (offset: number) => {
      const url = `${base}/rest/v1/${table}?select=${encodeURIComponent(columns)}${filter}&limit=${pageSize}&offset=${offset}`;
      const response = await fetch(url, { headers, signal: controller.signal });
      if (!response.ok) throw new Error(`Supabase ${table}: HTTP ${response.status}: ${(await response.text()).slice(0, 240)}`);
      return await response.json() as Record<string, any>[];
    };
    // Parallel pages: master has ~1,866 records; October CA has ~1,888 for C1/C6.
    // Do not sequentially wait for every page before starting the next.
    const pages = await Promise.all(offsets.map(load));
    return pages.flat();
  };

  try {
    const masterPromise = fetchPages(CELL_MASTER_TABLE, "*", "", 2000);
    const dayNames = Array.from({ length: 31 }, (_, i) => `${i + 1}-Oct`);
    const caFields = ["SITE_ID", "OCT'26 Cell A", "OCT'26 LS", "OCT'26 TCH", "OCT'26 Utran", "OCT'26 Eutran", "OCT'26 NR Cell", ...dayNames];
    const columns = caFields.map(name => `"${name.replace(/"/g, '\\"')}"`).join(",");
    const caPromise = fetchPages(CELL_CA_TABLE, columns, `&${encodeURIComponent("Sub-Region")}=in.(Central-1,Central-6)`, 3000);
    const [master, caRows] = await Promise.all([masterPromise, caPromise]);
    if (!master.length) {
      throw new Error("C-1/C-6 Site Master returned no records. Sign in with an authorized Supabase account; the table has 1,866 imported sites and its RLS does not permit anonymous access.");
    }
    if (!caRows.length) throw new Error("No CA records found for Central-1 and Central-6. Check the Supabase CA table and sub-region values.");
    const byId = new Map(caRows.map(r => [String(r.SITE_ID ?? "").trim().replace(/\.0+$/, ""), r]));
    const matchedCount = master.filter(site => byId.has(String(site["Site ID"] ?? "").trim().replace(/\.0+$/, ""))).length;
    if (!matchedCount) throw new Error("Site Master and CA tracker have no matching Site IDs; cannot display zero-valued KPIs as valid data.");
    console.info(`[Cell AVB] Supabase matched ${matchedCount}/${master.length} Site Master records with ${caRows.length} CA tracker records`);

    const result = master.map(site => {
      const id = String(site["Site ID"] ?? "").trim().replace(/\.0+$/, "");
      const ca = byId.get(id) || {};
      const monthly = ca["OCT'26 Cell A"] ?? "";
      const merged: Record<string, any> = {
        ...site,
        "Site ID": id,
        "Current Month": monthly,
        "Oct'26 Cell A": monthly,
        "OCT'26 Cell A": monthly,
        "OCT'26 LS": ca["OCT'26 LS"] ?? "",
        "OCT'26 TCH": ca["OCT'26 TCH"] ?? "",
        "OCT'26 Utran": ca["OCT'26 Utran"] ?? "",
        "OCT'26 Eutran": ca["OCT'26 Eutran"] ?? "",
        "OCT'26 NR Cell": ca["OCT'26 NR Cell"] ?? "",
        "TCH": ca["OCT'26 TCH"] ?? "",
        "Cell_U": ca["OCT'26 Utran"] ?? "",
        "Cell_EU": ca["OCT'26 Eutran"] ?? "",
        "NR Cell": ca["OCT'26 NR Cell"] ?? "",
      };
      for (let i = 1; i <= 31; i++) {
        const value = ca[`${i}-Oct`] ?? "";
        merged[`${i}-Oct`] = value;
        merged[`${i}-Oct-26`] = value;
        merged[`${String(i).padStart(2, "0")}-Oct-26`] = value;
      }
      return merged;
    });
    const headersOut = Array.from(new Set(result.flatMap(row => Object.keys(row))));
    return { headers: headersOut, rows: result } as SheetPayload;
  } finally {
    clearTimeout(timer);
  }
}


// Fast October/November dashboard: read a pre-aggregated Supabase view,
// rather than downloading and averaging tens of thousands of daily records.
// Original fetch functions remain available as a compatibility fallback.
async function fetchFastMonthCellAvb(month: "october" | "november" | "december"): Promise<SheetPayload> {
  const env = (import.meta as any).env || {};
  const base = String(env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
  const key = String(env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || "");
  if (!base || !key) throw new Error("Supabase configuration is missing");

  const raw = sessionStorage.getItem("cell_avb_supabase_session");
  let session = raw ? JSON.parse(raw) : null;
  if (!session?.access_token) throw new Error("Please sign in to Supabase");
  if (Number(session.expires_at || 0) * 1000 < Date.now() + 60000) {
    if (!session.refresh_token) throw new Error("Supabase session expired");
    const refreshed = await fetch(`${base}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: session.refresh_token })
    });
    if (!refreshed.ok) throw new Error("Supabase session expired; please sign in again");
    session = await refreshed.json();
    session.expires_at = Math.floor(Date.now() / 1000) + Number(session.expires_in || 3600);
    sessionStorage.setItem("cell_avb_supabase_session", JSON.stringify(session));
  }

  const monthStart = month === "december" ? "2026-12-01" : month === "october" ? "2026-10-01" : "2026-11-01";
  const shortMonth = month === "december" ? "Dec" : month === "october" ? "Oct" : "Nov";
  const headers = {
    apikey: key,
    Authorization: `Bearer ${session.access_token}`,
    Accept: "application/json"
  };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const load = async (offset: number) => {
      const url = `${base}/rest/v1/avb_c1_c6_month_fast?select=*&month_start=eq.${monthStart}&order=site_id.asc&limit=1000&offset=${offset}`;
      const response = await fetch(url, { headers, signal: controller.signal });
      if (!response.ok) {
        throw new Error(`Fast AVB view HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`);
      }
      return await response.json() as Record<string, any>[];
    };
    // C1/C6 master contains ~1,866 sites, so two parallel pages are sufficient.
    // If the population grows, fetch further pages without a fixed row cap.
    const firstPages = await Promise.all([load(0), load(1000)]);
    const all = [...firstPages[0], ...firstPages[1]];
    if (firstPages[1].length === 1000) {
      for (let offset = 2000; ; offset += 1000) {
        const page = await load(offset);
        all.push(...page);
        if (page.length < 1000) break;
      }
    }
    if (!all.length) throw new Error(`No ${month} sites found in optimized Supabase view`);

    const result = all.map(item => {
      const site: Record<string, any> = item.site_master || {};
      const id = String(item.site_id || site["Site ID"] || "").trim();
      const monthly = item.ca_pct == null ? "" : Number(item.ca_pct);
      const merged: Record<string, any> = {
        ...site,
        "Site ID": id,
        "Current Month": monthly,
        [`${shortMonth}'26 Cell A`]: monthly,
        [`${shortMonth.toUpperCase()}'26 Cell A`]: monthly,
        "Measured Days": Number(item.measured_days || 0)
      };
      if (month === "october") {
        merged["OCT'26 LS"] = item.ls_pct ?? "";
        merged["OCT'26 TCH"] = item.tch_pct ?? "";
        merged["OCT'26 Utran"] = item.utran_pct ?? "";
        merged["OCT'26 Eutran"] = item.eutran_pct ?? "";
        merged["OCT'26 NR Cell"] = item.nr_pct ?? "";
        merged["TCH"] = item.tch_pct ?? "";
        merged["Cell_U"] = item.utran_pct ?? "";
        merged["Cell_EU"] = item.eutran_pct ?? "";
        merged["NR Cell"] = item.nr_pct ?? "";
      }
      const daily = item.daily_ca && typeof item.daily_ca === "object" ? item.daily_ca : {};
      for (const [dayKey, rawValue] of Object.entries(daily)) {
        const match = String(dayKey).match(/^(\d{1,2})-(Oct|Nov|Dec)$/);
        if (!match || match[2] !== shortMonth) continue;
        const day = Number(match[1]);
        const value = rawValue == null ? "" : Number(rawValue);
        merged[`${day}-${shortMonth}`] = value;
        merged[`${day}-${shortMonth}-26`] = value;
        merged[`${String(day).padStart(2, "0")}-${shortMonth}-26`] = value;
      }
      return merged;
    });
    return { headers: Array.from(new Set(result.flatMap(row => Object.keys(row)))), rows: result } as SheetPayload;
  } finally {
    clearTimeout(timer);
  }
}

// November daily CA is intentionally loaded independently from the October tracker.
// November source has no LS/technology fields: do not invent those metrics.
async function fetchNovemberCellAvb(): Promise<SheetPayload> {
  const env = (import.meta as any).env || {};
  const base = String(env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
  const key = String(env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || "");
  const saved = sessionStorage.getItem("cell_avb_supabase_session");
  const session = saved ? JSON.parse(saved) : null;
  if (!base || !key || !session?.access_token) throw new Error("Supabase login required for November sync");
  let token = String(session.access_token);
  if (Number(session.expires_at || 0) * 1000 < Date.now() + 60000) {
    const response = await fetch(`${base}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST", headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: session.refresh_token })
    });
    if (!response.ok) throw new Error("Session expired. Sign in again to sync November.");
    const renewed = await response.json();
    renewed.expires_at = Math.floor(Date.now() / 1000) + Number(renewed.expires_in || 3600);
    sessionStorage.setItem("cell_avb_supabase_session", JSON.stringify(renewed));
    token = renewed.access_token;
  }
  const headers = { apikey: key, Authorization: `Bearer ${token}`, Accept: "application/json" };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60000);
  const getRows = async (table: string, select: string, offset: number) => {
    const novFilter = table === "ca_daily_nov_history" ? "&report_date=gte.2026-11-01&report_date=lt.2026-12-01&order=report_date.desc,site_id.asc" : "";
    const url = `${base}/rest/v1/${table}?select=${encodeURIComponent(select)}${novFilter}&limit=1000&offset=${offset}`;
    const response = await fetch(url, { headers, signal: controller.signal });
    if (!response.ok) throw new Error(`${table}: HTTP ${response.status}: ${(await response.text()).slice(0, 160)}`);
    return response.json() as Promise<Record<string, any>[]>;
  };
  try {
    const [masterPages, dailyFirst] = await Promise.all([
      Promise.all([0, 1000].map(n => getRows(CELL_MASTER_TABLE, "*", n))),
      getRows("ca_daily_nov_history", "site_id,report_date,ca_pct", 0)
    ]);
    const master = masterPages.flat();
    const daily = [...dailyFirst];
    // Read only November, in bounded parallel batches, and stop at the first short page.
    if (dailyFirst.length === 1000) {
      for (let start = 1000; start < 70000; start += 4000) {
        const pages = await Promise.all([start, start + 1000, start + 2000, start + 3000].map(n => getRows("ca_daily_nov_history", "site_id,report_date,ca_pct", n)));
        pages.forEach(page => daily.push(...page));
        if (pages.some(page => page.length < 1000)) break;
      }
    }
    if (!master.length || !daily.length) throw new Error("November CA or site master is empty");
    const normalizeId = (v: unknown) => String(v ?? "").trim().replace(/\.0+$/, "");
    const byId = new Map<string, Record<string, any>[]>();
    for (const record of daily) {
      if (!String(record.report_date || "").startsWith("2026-11-")) continue;
      const id = normalizeId(record.site_id);
      if (!byId.has(id)) byId.set(id, []);
      byId.get(id)!.push(record);
    }
    const result = master.map(site => {
      const id = normalizeId(site["Site ID"] ?? site.site_id ?? site.SITE_ID);
      const records = byId.get(id) || [];
      const merged: Record<string, any> = { ...site, "Site ID": id };
      let sum = 0, count = 0;
      for (const record of records) {
        const day = Number(String(record.report_date).slice(8, 10));
        const value = record.ca_pct === null || record.ca_pct === undefined ? "" : Number(record.ca_pct);
        if (day >= 1 && day <= 30) {
          merged[`${day}-Nov`] = value;
          merged[`${day}-Nov-26`] = value;
          merged[`${String(day).padStart(2, "0")}-Nov-26`] = value;
        }
        if (value !== "" && Number.isFinite(value)) { sum += value; count++; }
      }
      const average = count ? sum / count : "";
      merged["Current Month"] = average;
      merged["Nov'26 Cell A"] = average;
      merged["NOV'26 Cell A"] = average;
      return merged;
    });
    if (!result.some(r => byId.has(r["Site ID"]))) throw new Error("November site IDs do not match the C1/C6 master");
    return { headers: Array.from(new Set(result.flatMap(row => Object.keys(row)))), rows: result } as SheetPayload;
  } finally { clearTimeout(timeout); }
}

// ============================================================
//  CONSTANTS
// ============================================================

// Month dashboard navigation
const NAV_ITEMS = [
  { id: "overall", label: "Overall Summary", icon: LayoutDashboard },
  { id: "grid-daily", label: "Grid Trend", icon: Activity },
  { id: "ssl-upgrade", label: "SSL Upgrade CA", icon: Crown },
  { id: "ca-below-95", label: "CA Below 95%", icon: TrendingDown },
  { id: "ca-95-to-98", label: "CA 95% to Below 98%", icon: Activity },
  { id: "ca-98-plus", label: "CA 98% and Above", icon: TrendingUp },
  { id: "grid-performance", label: "Grid Score", icon: Award },
  { id: "3-basics-kpis", label: "3 Basics KPIs", icon: Activity },
  { id: "employees", label: "Employees", icon: Users },
  { id: "platinum-plus", label: "Platinum+", icon: Crown },
  { id: "pgs", label: "PGS Sites", icon: TrendingUp },
  { id: "sb", label: "SB Sites", icon: TrendingDown },
  { id: "nps", label: "NPS Sites", icon: Sparkles },
  { id: "dg", label: "DG Sites", icon: Zap },
  { id: "li-ion", label: "Li-ion BB", icon: Battery },
  { id: "agm", label: "AGM BB", icon: BatteryWarning },
  { id: "query", label: "Site Query", icon: Search },
] as const;

type Month = "july" | "august" | "september" | "october" | "november" | "december";
type AppState = "loading" | "dashboard" | "error";
type ViewMode = "crucial" | "home" | "month" | "prepost" | "fuel" | "electricity" | "battery" | "rms" | "wsd-recent";
type PrePostSubView = "analysis" | "query";

// ============================================================
//  UTILITY FUNCTIONS
// ============================================================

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

function indexToColumn(index: number): string {
  let col = "";
  let num = index;
  while (num > 0) {
    const rem = (num - 1) % 26;
    col = String.fromCharCode(65 + rem) + col;
    num = Math.floor((num - 1) / 26);
  }
  return col;
}

// ============================================================
//  MOCK DATA (fallback)
// ============================================================

const MOCK_SITES: SiteData[] = [
  {
    siteName: "SITE-001",
    subRegion: "C-1",
    revenueCategory: "Platinum",
    grid: "Grid-A",
    currentAvb: 97.2,
    monthlyAvb: 96.8,
    latitude: "24.8607",
    longitude: "67.0011",
    dgStatus: "Operational",
    dgInstalled: "Operational",
    dgRating: "100kVA",
    liIonInstalled: "YES",
    liIonCapacity: 200,
    agmBb: "No",
    bbStatus: "Good",
    belowBase: "No",
    msGtl: "Jane Smith",
    zongLead: "Mike Johnson",
    clusterOwner: "John Doe",
    npsSiteDomain: "",
    technology: "4G",
    terrain: "Urban",
    sharingStatus: "Shared",
    indoorOutdoor: "Outdoor",
    hubSingle: "Hub",
    dependentSites: 3,
    chronic: "No",
    dgChronic: "No",
    liIonChronic: "No",
    target: 98.5,
    city: "Karachi",
    ca2G: 98.1,
    ca3G: 97.5,
    ca4G: 96.8,
    dailyData: {
      "23-Jun-26": 97.2,
      "24-Jun-26": 96.8,
      "25-Jun-26": 97.0,
    },
    dailyLs: {
      "23-Jun-26": 2.5,
      "24-Jun-26": 1.8,
      "25-Jun-26": 0.5,
    },
  },
];

// ============================================================
//  SHARED UI COMPONENTS
// ============================================================

function CaBadge({ value, threshold }: { value: number; threshold: number }) {
  const color = value >= threshold ? "bg-white/10 text-emerald-400" : "bg-red-500/15 text-red-400";
  return <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${color}`}>{value.toFixed(2)}%</span>;
}

function CategoryBadge({ category }: { category: string }) {
  const color = CATEGORY_COLORS[category] || "#475569";
  return (
    <span className="inline-block px-2 py-0.5 rounded text-[11px] font-medium" style={{ background: `${color}22`, color }}>
      {category}
    </span>
  );
}

function FilterSelect({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 hover:border-slate-600 text-sm text-slate-200 transition-colors w-full justify-between min-w-[150px]"
      >
        <span className="text-slate-500">{label}:</span>
        <span className="font-medium truncate max-w-[120px]">{value === "__all" ? "All" : value}</span>
        <ChevronDown className={`w-4 h-4 text-slate-500 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute z-20 mt-1 w-full max-h-60 overflow-y-auto rounded-lg bg-slate-900 border border-slate-600 shadow-xl py-1">
            <button
              onClick={() => {
                onChange("__all");
                setOpen(false);
              }}
              className={`w-full text-left px-3 py-1.5 text-sm hover:bg-slate-800 ${value === "__all" ? "text-cyan-400" : "text-slate-300"}`}
            >
              All
            </button>
            {options.map((opt) => (
              <button
                key={opt}
                onClick={() => {
                  onChange(opt);
                  setOpen(false);
                }}
                className={`w-full text-left px-3 py-1.5 text-sm hover:bg-slate-800 truncate ${value === opt ? "text-cyan-400" : "text-slate-300"}`}
              >
                {opt}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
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

function DetailModal({ row, onClose }: { row: SiteData; onClose: () => void }) {
  const fields: { label: string; value: string | number | undefined; type?: "ca" | "category" }[] = [
    { label: "Site ID", value: row.siteName },
    { label: "Revenue Category", value: row.revenueCategory, type: "category" },
    { label: "Current CA%", value: row.currentAvb, type: "ca" },
    { label: "Monthly AVB", value: row.monthlyAvb, type: "ca" },
    { label: "TCH / 2G CA", value: row.ca2G, type: "ca" },
    { label: "Cell_U / 3G CA", value: row.ca3G, type: "ca" },
    { label: "Cell_EU / 4G CA", value: row.ca4G, type: "ca" },
    { label: "Sub-Region", value: row.subRegion },
    { label: "Site Terrain", value: row.terrain },
    { label: "Technology", value: row.technology },
    { label: "Grid", value: row.grid },
    { label: "Sharing Status", value: row.sharingStatus },
    { label: "Indoor / Outdoor", value: row.indoorOutdoor },
    { label: "DG Status", value: row.dgInstalled },
    { label: "DG Rating", value: row.dgRating },
    { label: "Li-ion Installed", value: row.liIonInstalled },
    { label: "Li-ion Capacity", value: row.liIonCapacity ? `${row.liIonCapacity} Ah` : "—" },
    { label: "AGM/LION", value: row.agmBb },
    { label: "BB Status", value: row.bbStatus },
    { label: "Below BASE", value: row.belowBase },
    { label: "HUB/Single", value: row.hubSingle },
    { label: "Dependent Sites", value: row.dependentSites },
    { label: "Cluster Owner", value: row.clusterOwner },
    { label: "MS GTL", value: row.msGtl },
    { label: "Zone Lead", value: row.zongLead },
    { label: "Chronic", value: row.chronic },
    { label: "DG Chronic", value: row.dgChronic },
    { label: "Li-ion Chronic", value: row.liIonChronic },
    { label: "Target", value: row.target ? `${row.target}%` : "—" },
    { label: "City", value: row.city },
  ];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.95, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.95, y: 20 }}
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-800 border border-slate-600 rounded-2xl max-w-2xl w-full max-h-[85vh] overflow-hidden flex flex-col"
      >
        <div className="flex items-center justify-between p-5 border-b border-slate-700">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-cyan-500/15 flex items-center justify-center">
              <Radio className="w-5 h-5 text-cyan-400" />
            </div>
            <div>
              <h3 className="text-white font-bold text-lg">Site {row.siteName}</h3>
              <p className="text-slate-400 text-xs">{row.revenueCategory} · {row.terrain} · {row.subRegion}</p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white p-1">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="overflow-y-auto p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {fields.map((f) => (
            <div key={f.label} className="bg-slate-900/50 rounded-lg p-3 border border-slate-700">
              <p className="text-slate-500 text-[11px] uppercase tracking-wide">{f.label}</p>
              <div className="text-slate-100 text-sm font-medium mt-0.5">
                {f.type === "ca" && typeof f.value === "number" && f.value > 0 ? (
                  <CaBadge value={f.value} threshold={95} />
                ) : f.type === "category" ? (
                  <CategoryBadge category={String(f.value)} />
                ) : (
                  <span className="break-words">{f.value || "—"}</span>
                )}
              </div>
            </div>
          ))}
        </div>
      </motion.div>
    </motion.div>
  );
}

function uniqueVals(rows: SiteData[], key: keyof SiteData): string[] {
  return Array.from(
    new Set(
      rows
        .map((r) => r[key])
        .filter((v): v is string | number => v != null && v.toString().trim() !== "")
        .map((v) => v.toString())
    )
  ).sort();
}

function SiteTable({ rows, onSelect }: { rows: SiteData[]; onSelect: (r: SiteData) => void }) {
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>({});
  const pageSize = 12;

  const filtered = useMemo(() => {
    let r = rows;
    for (const [key, val] of Object.entries(filters)) {
      if (val !== "__all" && val) {
        r = r.filter((row) => (row[key as keyof SiteData] ?? "").toString().trim() === val);
      }
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      r = r.filter((row) => Object.values(row).some((v) => v?.toString().toLowerCase().includes(q)));
    }
    return r;
  }, [rows, filters, search]);

  useEffect(() => {
    setPage(0);
  }, [filters, search, rows.length]);

  const totalPages = Math.ceil(filtered.length / pageSize);
  const paged = filtered.slice(page * pageSize, page * pageSize + pageSize);

  const filterConfigs = [
    { key: "revenueCategory", label: "Category", options: uniqueVals(rows, "revenueCategory") },
    { key: "terrain", label: "Terrain", options: uniqueVals(rows, "terrain") },
    { key: "subRegion", label: "Sub-Region", options: uniqueVals(rows, "subRegion") },
    { key: "sharingStatus", label: "Sharing", options: uniqueVals(rows, "sharingStatus") },
    { key: "dgStatus", label: "DG", options: uniqueVals(rows, "dgStatus") },
  ];

  return (
    <div className="rounded-xl bg-slate-800 border border-slate-700 overflow-hidden">
      <div className="p-4 border-b border-slate-700 flex flex-col gap-3">
        <h3 className="text-white font-semibold flex items-center gap-2">
          <Database className="w-4 h-4 text-cyan-400" />
          Site Inventory
          <span className="text-slate-500 font-normal text-sm">({filtered.length} of {rows.length})</span>
        </h3>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Site ID, owner, OMO, cluster…"
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-900 border border-slate-700 focus:border-cyan-500 outline-none text-sm text-slate-100 placeholder:text-slate-600"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {filterConfigs.map((f) => (
            <FilterSelect
              key={f.key}
              label={f.label}
              options={f.options}
              value={filters[f.key] ?? "__all"}
              onChange={(v) => setFilters((prev) => ({ ...prev, [f.key]: v }))}
            />
          ))}
          {(Object.values(filters).some((v) => v !== "__all") || search) && (
            <button
              onClick={() => {
                setFilters({});
                setSearch("");
              }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 text-sm transition-colors"
            >
              <X className="w-4 h-4" /> Clear
            </button>
          )}
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-900/50 text-left">
              {["Site ID", "Category", "CA%", "Terrain", "Tech", "Sub-Region", "Sharing", "DG", "Li-ion", "Owner"].map((h) => (
                <th key={h} className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 whitespace-nowrap">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {paged.map((row, i) => (
              <motion.tr
                key={row.siteName + i}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: Math.min(i * 0.02, 0.2) }}
                onClick={() => onSelect(row)}
                className="border-t border-slate-700/50 hover:bg-slate-700/30 cursor-pointer transition-colors"
              >
                <td className="px-3 py-2.5 font-mono text-cyan-300 whitespace-nowrap">{row.siteName}</td>
                <td className="px-3 py-2.5">
                  <CategoryBadge category={row.revenueCategory} />
                </td>
                <td className="px-3 py-2.5">
                  {row.currentAvb > 0 ? <CaBadge value={row.currentAvb} threshold={95} /> : <span className="text-slate-600">—</span>}
                </td>
                <td className="px-3 py-2.5 text-slate-300 whitespace-nowrap">{row.terrain}</td>
                <td className="px-3 py-2.5 text-slate-400 whitespace-nowrap">{row.technology}</td>
                <td className="px-3 py-2.5 text-slate-400 whitespace-nowrap">{row.subRegion}</td>
                <td className="px-3 py-2.5 text-slate-400 whitespace-nowrap">{row.sharingStatus}</td>
                <td className="px-3 py-2.5 text-slate-400 whitespace-nowrap">{row.dgStatus}</td>
                <td className="px-3 py-2.5 whitespace-nowrap">
                  {row.liIonInstalled?.toUpperCase() === "YES" ? (
                    <span className="text-emerald-400 text-xs">✓ {row.liIonCapacity ? `${row.liIonCapacity}Ah` : ""}</span>
                  ) : (
                    <span className="text-slate-600">—</span>
                  )}
                </td>
                <td className="px-3 py-2.5 text-slate-400 whitespace-nowrap">{row.clusterOwner}</td>
              </motion.tr>
            ))}
            {paged.length === 0 && (
              <tr>
                <td colSpan={10} className="px-3 py-12 text-center text-slate-500">No sites match.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {totalPages > 1 && (
        <div className="flex items-center justify-between p-4 border-t border-slate-700">
          <p className="text-xs text-slate-500">Page {page + 1} of {totalPages}</p>
          <div className="flex gap-2">
            <button
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={page === 0}
              className="px-3 py-1.5 rounded-lg bg-slate-700 disabled:opacity-40 hover:bg-slate-600 text-sm transition-colors"
            >
              Prev
            </button>
            <button
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              disabled={page >= totalPages - 1}
              className="px-3 py-1.5 rounded-lg bg-slate-700 disabled:opacity-40 hover:bg-slate-600 text-sm transition-colors"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================
//  CATEGORY PAGE (unchanged)
// ============================================================

function CategoryPage({
  sites,
  title,
  description,
  threshold,
  color = "#06b6d4",
  filterFn,
  lastColumnIndex = 0,
  lastUpdatedDate = "",
}: {
  sites: SiteData[];
  title: string;
  description: string;
  threshold: number;
  color?: string;
  filterFn: (site: SiteData) => boolean;
  lastColumnIndex?: number;
  lastUpdatedDate?: string;
}) {
  const [expandedGrid, setExpandedGrid] = useState<string | null>(null);
  const [selectedEmployee, setSelectedEmployee] = useState<string>("all");
  const [selectedSubRegion, setSelectedSubRegion] = useState<string>("all");
  const [caBand, setCaBand] = useState<CaBand>("all");

  // Detail-table headers must stay readable on the light drill-down background.
  // The global light theme intentionally uses white text for the main blue table headers.
  const [selectedLevel, setSelectedLevel] = useState<"zongLead" | "msGtl" | "clusterOwner">("zongLead");

  const filteredSites = useMemo(() => sites.filter(filterFn), [sites, filterFn]);
  const subRegionOptions = useMemo(() => Array.from(new Set(
    filteredSites.map(s => String(s.subRegion || "").trim()).filter(Boolean)
  )).sort(), [filteredSites]);
  const regionFilteredSites = useMemo(() => filteredSites.filter(s =>
    (selectedSubRegion === "all" || String(s.subRegion || "").trim() === selectedSubRegion) &&
    matchesCaBand(Number(s.currentAvb), caBand)
  ), [filteredSites, selectedSubRegion, caBand]);
  const activeSites = useMemo(() => regionFilteredSites.filter((s) => s.currentAvb > 0), [regionFilteredSites]);

  const categoryExportData = useMemo(() => {
    return regionFilteredSites.map((s) => ({
      "Site ID": s.siteName,
      "Revenue Category": s.revenueCategory,
      "Sub-Region": s.subRegion,
      "Current CA%": s.currentAvb?.toFixed(2) || "-",
      "Monthly AVB": s.monthlyAvb?.toFixed(2) || "-",
      Grid: s.grid || "-",
      "DG Status": s.dgInstalled || "-",
      "DG Rating": s.dgRating || "-",
      "Li-ion Installed": s.liIonInstalled || "-",
      "Li-ion Capacity": s.liIonCapacity || "-",
      "AGM/LION": s.agmBb || "-",
      "BB Status": s.bbStatus || "-",
      "Below Base": s.belowBase || "-",
      "Cluster Owner": s.clusterOwner || "-",
      "MS GTL": s.msGtl || "-",
      "Zone Lead": s.zongLead || "-",
      Technology: s.technology || "-",
      Terrain: s.terrain || "-",
      City: s.city || "-",
    }));
  }, [regionFilteredSites]);

  const employeeNames = useMemo(() => {
    const names = new Set<string>();
    activeSites.forEach((site) => {
      const name = (site[selectedLevel] || "Unassigned").trim();
      if (name !== "Unassigned") {
        names.add(name);
      }
    });
    return Array.from(names).sort();
  }, [activeSites, selectedLevel]);

  const employeeFilteredSites = useMemo(() => {
    if (selectedEmployee === "all") {
      return activeSites;
    }
    return activeSites.filter((site) => {
      const name = (site[selectedLevel] || "Unassigned").trim();
      return name === selectedEmployee;
    });
  }, [activeSites, selectedEmployee, selectedLevel]);

  const formatDateKey = (date: Date): string => {
    const day = String(date.getDate());
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const month = monthNames[date.getMonth()];
    const year = String(date.getFullYear()).slice(-2);
    return `${day}-${month}-${year}`;
  };

  const getDaySuffix = (day: number): string => {
    if (day > 3 && day < 21) return "th";
    const r = day % 10;
    if (r === 1) return "st";
    if (r === 2) return "nd";
    if (r === 3) return "rd";
    return "th";
  };

  // Latest 3 ACTUAL daily CA dates for the selected month.
  // IMPORTANT: Google Sheets may already contain future date headers (for example
  // 29-Sep, 30-Sep, 1-Oct). Never use those headers just because they exist.
  // Only dates <= Updated Date, in the SAME month/year, and actually populated
  // in at least one site's dailyData are eligible.
  const lastThreeDays = useMemo(() => {
    const available = new Set<string>();

    const cutoffKey = normalizeDailyDateKey(lastUpdatedDate || "");
    const cutoffParts = cutoffKey?.split("-") || [];
    const cutoffMonth = cutoffParts[1] || "";
    const cutoffYear = cutoffParts[2] || "";

    const monthMap: Record<string, number> = {
      Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5,
      Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11,
    };

    const toTime = (key: string): number => {
      const [dayStr, monthStr, yearStr] = key.split("-");
      const month = monthMap[monthStr];
      if (month === undefined) return Number.NaN;
      return new Date(2000 + parseInt(yearStr, 10), month, parseInt(dayStr, 10)).getTime();
    };

    const cutoffTime = cutoffKey ? toTime(cutoffKey) : Number.POSITIVE_INFINITY;

    regionFilteredSites.forEach((site) => {
      Object.entries(site.dailyData || {}).forEach(([key, value]) => {
        const normalized = normalizeDailyDateKey(key);
        if (!normalized || !Number.isFinite(value)) return;

        const [, monthStr, yearStr] = normalized.split("-");
        if (cutoffKey && (monthStr !== cutoffMonth || yearStr !== cutoffYear)) return;
        if (toTime(normalized) > cutoffTime) return;

        available.add(normalized);
      });
    });

    const monthLong: Record<string, string> = {
      Jan: "January", Feb: "February", Mar: "March", Apr: "April", May: "May", Jun: "June",
      Jul: "July", Aug: "August", Sep: "September", Oct: "October", Nov: "November", Dec: "December",
    };

    return Array.from(available)
      .sort((a, b) => toTime(a) - toTime(b))
      .slice(-3)
      .map((dateKey) => {
        const [dayStr, monthStr] = dateKey.split("-");
        const day = parseInt(dayStr, 10);
        return { dateKey, label: `${day}${getDaySuffix(day)} ${monthLong[monthStr] || monthStr}` };
      });
  }, [regionFilteredSites, lastUpdatedDate]);

  const worstSites = useMemo(() => {
    const sorted = [...employeeFilteredSites].sort((a, b) => a.currentAvb - b.currentAvb);
    const top10 = sorted.slice(0, 10);
    return top10.map((site) => {
      const data = site.dailyData || {};
      const values = lastThreeDays.map(({ dateKey }) => { const v = data[dateKey]; return v == null || !Number.isFinite(Number(v)) ? null : Number(v); });
      const populated = values.filter((v): v is number => v !== null);
      const sum = populated.reduce((a, b) => a + b, 0);
      const count = populated.length;
      const avg = count > 0 ? sum / count : null;
      return { site, values, avg };
    });
  }, [employeeFilteredSites, lastThreeDays]);

  const worstExportData = useMemo(() => {
    return worstSites.map(({ site, values, avg }, i) => {
      const row: Record<string, any> = {
        Rank: i + 1,
        "Site ID": site.siteName,
        "Revenue Category": site.revenueCategory,
        "Sub-Region": site.subRegion,
        Grid: site.grid,
        "Cluster Owner": site.clusterOwner || "-",
        "MS GTL": site.msGtl || "-",
        "Zone Lead": site.zongLead || "-",
      };
      lastThreeDays.forEach(({ label }, idx) => {
        row[label] = values[idx]?.toFixed(2) || "-";
      });
      row["Last 3 Days Avg"] = avg === null ? "—" : `${avg.toFixed(2)}% (${values.filter(v => v !== null).length}/3 days)`;
      row["Current CA%"] = site.currentAvb?.toFixed(2) || "-";
      return row;
    });
  }, [worstSites, lastThreeDays]);

  const gridUnstableSites = useMemo(() => {
    return filteredSites.filter((s) => s.currentAvb > 0 && s.currentAvb < 98);
  }, [filteredSites]);

  const unstableWithDays = useMemo(() => {
    const mapped = gridUnstableSites.map((site) => {
      const data = site.dailyData || {};
      const values = lastThreeDays.map(({ dateKey }) => data[dateKey] || 0);
      const sum = values.reduce((a, b) => a + b, 0);
      const count = values.filter((v) => v > 0).length;
      const avg = count > 0 ? sum / count : 0;
      return { site, values, avg };
    });
    return mapped.sort((a, b) => a.avg - b.avg);
  }, [gridUnstableSites, lastThreeDays]);

  const unstableExportData = useMemo(() => {
    return unstableWithDays.map(({ site, values, avg }) => {
      const row: Record<string, any> = {
        "Site ID": site.siteName,
        "Revenue Category": site.revenueCategory,
        "CO (Cluster Owner)": site.clusterOwner || "-",
        "MS GTL": site.msGtl || "-",
        "Zone Lead": site.zongLead || "-",
      };
      lastThreeDays.forEach(({ label }, idx) => {
        row[label] = values[idx]?.toFixed(2) || "-";
      });
      row["Last 3 Days Avg"] = avg.toFixed(2) + "%";
      return row;
    });
  }, [unstableWithDays, lastThreeDays]);

  const stats = useMemo(() => {
    const total = regionFilteredSites.length;
    const avgCa =
      employeeFilteredSites.length > 0
        ? employeeFilteredSites.reduce((sum, s) => sum + s.currentAvb, 0) / employeeFilteredSites.length
        : 0;
    const critical = employeeFilteredSites.filter((s) => s.currentAvb < threshold).length;
    const healthy = employeeFilteredSites.length - critical;

    const gridMap = new Map<string, SiteData[]>();
    employeeFilteredSites.forEach((site) => {
      const grid = site.grid || "Unknown";
      if (!gridMap.has(grid)) gridMap.set(grid, []);
      gridMap.get(grid)!.push(site);
    });

    const gridStats = Array.from(gridMap.entries())
      .map(([grid, gridSites]) => {
        const active = gridSites.filter((s) => s.currentAvb > 0);
        return {
          grid,
          count: gridSites.length,
          activeCount: active.length,
          avgCa: active.length > 0 ? active.reduce((sum, s) => sum + s.currentAvb, 0) / active.length : 0,
          critical: active.filter((s) => s.currentAvb < threshold).length,
          sites: gridSites,
        };
      })
      .sort((a, b) => a.avgCa - b.avgCa);

    const worstGrid = gridStats.length > 0 ? gridStats[0] : null;
    const bestGrid = gridStats.length > 0 ? gridStats[gridStats.length - 1] : null;

    return {
      total,
      avgCa,
      critical,
      healthy,
      gridStats,
      worstGrid,
      bestGrid,
      totalActive: employeeFilteredSites.length,
    };
  }, [employeeFilteredSites, threshold, regionFilteredSites.length]);

  const gridExport = stats.gridStats.map((g) => ({
    Grid: g.grid,
    "Total Sites": g.count,
    "Active Sites": g.activeCount,
    "Avg CA": `${g.avgCa.toFixed(2)}%`,
    "Critical Sites": g.critical,
    Status: g.avgCa >= threshold ? "Healthy" : "Critical",
  }));

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="category-vibrant max-w-[1600px] mx-auto space-y-6">
      <div
        className="category-page-banner rounded-xl border p-6 flex items-center justify-between flex-wrap gap-4"
        style={{ background: `linear-gradient(to right, ${color}15, transparent)`, borderColor: `${color}40` }}
      >
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 mb-1" style={{ color: "#102a43" }}>{title}</h2>
          <p className="text-slate-700 text-sm" style={{ color: "#475569" }}>{description}</p>
          <p className="text-xs text-slate-600 mt-1">{regionFilteredSites.length} sites in this category</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs font-bold text-slate-700" htmlFor="category-sub-region">Sub-Region</label>
          <select id="category-sub-region" value={selectedSubRegion} onChange={e => { setSelectedSubRegion(e.target.value); setSelectedEmployee("all"); setExpandedGrid(null); }} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900">
            <option value="all">All Sub-Regions</option>
            {subRegionOptions.map(region => <option key={region} value={region}>{region}</option>)}
          </select>
          <label htmlFor="category-ca-band" className="text-xs font-bold text-slate-700">Current CA</label>
          <select id="category-ca-band" value={caBand} onChange={e => { setCaBand(e.target.value as CaBand); setSelectedEmployee("all"); setExpandedGrid(null); }} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900">
            {caBandOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <ExportButtonComponent
            data={categoryExportData}
            filename={`${title.toLowerCase().replace(/\s+/g, "_")}_all_sites`}
            label={`Export ${regionFilteredSites.length} Sites`}
            format="excel"
            variant="primary"
          />
          <ExportButtonComponent
            data={categoryExportData}
            filename={`${title.toLowerCase().replace(/\s+/g, "_")}_all_sites`}
            label="CSV"
            format="csv"
            variant="secondary"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { icon: <MapPin className="w-5 h-5 text-blue-400" />, bg: "bg-blue-500/20", value: stats.total, label: "Total Sites" },
          {
            icon: <TrendingUp className="w-5 h-5 text-emerald-400" />,
            bg: "bg-emerald-500/20",
            value: `${stats.avgCa.toFixed(2)}%`,
            label: "Average CA",
          },
          {
            icon: <AlertTriangle className="w-5 h-5 text-red-400" />,
            bg: "bg-red-500/20",
            value: stats.critical,
            label: `Critical (CA < ${threshold}%)`,
          },
          { icon: <Award className="w-5 h-5 text-green-400" />, bg: "bg-green-500/20", value: stats.healthy, label: "Healthy Sites" },
        ].map((k) => (
          <div key={k.label} className="bg-slate-800 border border-slate-700 rounded-xl p-5">
            <div className="flex items-center gap-3 mb-2">
              <div className={`w-10 h-10 rounded-lg ${k.bg} flex items-center justify-center`}>{k.icon}</div>
              <div>
                <div className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">{k.value}</div>
                <div className="text-xs text-slate-400">{k.label}</div>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-slate-800 border border-slate-700 rounded-xl p-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-slate-400" />
              <span className="text-xs text-slate-400 font-medium">Filter by Employee:</span>
            </div>
            <div className="flex gap-1 bg-slate-900 rounded-lg p-1 border border-slate-700">
              {[
                { id: "zongLead" as const, label: "Zone Lead" },
                { id: "msGtl" as const, label: "MS GTL" },
                { id: "clusterOwner" as const, label: "Cluster Owner" },
              ].map((lvl) => (
                <button
                  key={lvl.id}
                  onClick={() => setSelectedLevel(lvl.id)}
                  className={`px-2 py-1 rounded-md text-[10px] font-medium transition-colors ${
                    selectedLevel === lvl.id ? "bg-cyan-500/20 text-cyan-400" : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {lvl.label}
                </button>
              ))}
            </div>
            <select
              value={selectedEmployee}
              onChange={(e) => setSelectedEmployee(e.target.value)}
              className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-sm text-slate-200 focus:border-cyan-500 outline-none min-w-[180px]"
            >
              <option value="all">All Employees ({employeeNames.length})</option>
              {employeeNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            {selectedEmployee !== "all" && (
              <button
                onClick={() => setSelectedEmployee("all")}
                className="flex items-center gap-1 px-2 py-1 rounded text-xs bg-red-500/10 hover:bg-red-500/20 text-red-400 transition-colors"
              >
                <X className="w-3 h-3" /> Clear
              </button>
            )}
          </div>
          <div className="text-xs text-slate-500">
            Showing {stats.totalActive} sites
            {selectedEmployee !== "all" && <span className="text-cyan-400 ml-1">· Filtered: {selectedEmployee}</span>}
          </div>
        </div>
      </div>

      <div className="bg-slate-800 border border-slate-700 rounded-xl p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-red-400" />
            <h4 className="text-lg font-semibold text-white">Worst 10 Sites by CA%</h4>
            <span className="text-xs text-slate-500">
              ({selectedEmployee === "all" ? "All Employees" : selectedEmployee})
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-500">Sorted by CA% (Lowest to Highest)</span>
            {worstSites.length > 0 && (
              <ExportButtonComponent
                data={worstExportData}
                filename={`${title.toLowerCase().replace(/\s+/g, "_")}_worst_10`}
                label="Export"
                format="excel"
                variant="danger"
              />
            )}
          </div>
        </div>
        {worstSites.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-red-500/30">
                  <th className="text-center py-2 px-2 text-slate-400 font-medium">#</th>
                  <th className="text-left py-2 px-3 text-slate-400 font-medium">Site ID</th>
                  <th className="text-left py-2 px-3 text-slate-400 font-medium">Category</th>
                  <th className="text-left py-2 px-3 text-slate-400 font-medium">Sub-Region</th>
                  <th className="text-left py-2 px-3 text-slate-400 font-medium">Grid</th>
                  <th className="text-left py-2 px-3 text-slate-400 font-medium">Cluster Owner</th>
                  <th className="text-left py-2 px-3 text-slate-400 font-medium">MS GTL</th>
                  <th className="text-left py-2 px-3 text-slate-400 font-medium">Zone Lead</th>
                  {lastThreeDays.map(({ label }, idx) => (
                    <th key={idx} className="text-center py-2 px-3 text-slate-400 font-medium">{label}</th>
                  ))}
                  <th className="text-center py-2 px-3 text-slate-400 font-medium">Last 3 Days Avg</th>
                  <th className="text-center py-2 px-3 text-slate-400 font-medium">Current CA%</th>
                </tr>
              </thead>
              <tbody>
                {worstSites.map(({ site, values, avg }, i) => (
                  <tr key={site.siteName} className="border-b border-slate-700/50 hover:bg-slate-800/50 transition-colors">
                    <td className="py-2 px-2 text-center text-slate-500">{i + 1}</td>
                    <td className="py-2 px-3 text-cyan-300 font-mono">{site.siteName}</td>
                    <td className="py-2 px-3">
                      <CategoryBadge category={site.revenueCategory} />
                    </td>
                    <td className="py-2 px-3 text-slate-400">{site.subRegion}</td>
                    <td className="py-2 px-3 text-slate-300">{site.grid}</td>
                    <td className="py-2 px-3 text-slate-300">{site.clusterOwner || "-"}</td>
                    <td className="py-2 px-3 text-slate-300">{site.msGtl || "-"}</td>
                    <td className="py-2 px-3 text-slate-300">{site.zongLead || "-"}</td>
                    {values.map((val, idx) => (
                      <td key={idx} className="py-2 px-3 text-center text-slate-300">
                        {val == null ? "—" : val.toFixed(2)}
                      </td>
                    ))}
                    <td className={`py-2 px-3 text-center font-bold ${avg !== null && avg < 98 ? "text-red-400" : "text-amber-400"}`}>
                      {avg === null ? "—" : `${avg.toFixed(2)}%`}{values.filter(v => v !== null).length < 3 && <span className="block text-[10px] font-normal text-amber-300">Partial: {values.filter(v => v !== null).length}/3 days</span>}
                    </td>
                    <td className="py-2 px-3 text-center text-slate-300">
                      {site.currentAvb.toFixed(2)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-center py-8 text-slate-500">No sites available for the selected filter.</div>
        )}
      </div>

      <div className="bg-slate-800 border border-slate-700 rounded-xl p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-lg font-semibold text-white">Grid Performance Analysis - Unstable Sites</h3>
            <p className="text-xs text-slate-400 mt-1">
              Showing {gridUnstableSites.length} sites with Last 3 Days Avg &lt; 98% · Sorted from lowest to highest
            </p>
          </div>
          {gridUnstableSites.length > 0 && (
            <ExportButtonComponent
              data={unstableExportData}
              filename={`${title.toLowerCase().replace(/\s+/g, "_")}_unstable_sites`}
              label={`Export ${gridUnstableSites.length} Sites`}
              format="excel"
              variant="danger"
            />
          )}
        </div>
        {gridUnstableSites.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-700">
                  <th className="text-left py-2 px-3 text-slate-400 font-medium">Site ID</th>
                  <th className="text-left py-2 px-3 text-slate-400 font-medium">Rev Category</th>
                  <th className="text-left py-2 px-3 text-slate-400 font-medium">CO (Cluster Owner)</th>
                  <th className="text-left py-2 px-3 text-slate-400 font-medium">MS GTL</th>
                  <th className="text-left py-2 px-3 text-slate-400 font-medium">Zone Lead</th>
                  {lastThreeDays.map(({ label }, idx) => (
                    <th key={idx} className="text-center py-2 px-3 text-slate-400 font-medium">{label}</th>
                  ))}
                  <th className="text-center py-2 px-3 text-slate-400 font-medium">Last 3 Days Avg</th>
                </tr>
              </thead>
              <tbody>
                {unstableWithDays.map(({ site, values, avg }) => (
                  <tr key={site.siteName} className="border-b border-slate-700/50 hover:bg-slate-700/30 transition-colors">
                    <td className="py-2 px-3 text-cyan-300 font-mono">{site.siteName}</td>
                    <td className="py-2 px-3">
                      <CategoryBadge category={site.revenueCategory} />
                    </td>
                    <td className="py-2 px-3 text-slate-300">{site.clusterOwner || "-"}</td>
                    <td className="py-2 px-3 text-slate-300">{site.msGtl || "-"}</td>
                    <td className="py-2 px-3 text-slate-300">{site.zongLead || "-"}</td>
                    {values.map((val, idx) => (
                      <td key={idx} className="py-2 px-3 text-center text-slate-300">
                        {val?.toFixed(2) || "-"}
                      </td>
                    ))}
                    <td className={`py-2 px-3 text-center font-bold ${avg < 98 ? "text-red-400" : "text-amber-400"}`}>
                      {avg.toFixed(2)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-center py-8 text-slate-500">
            <AlertCircle className="w-8 h-8 mx-auto mb-2 opacity-50" />
            <p>All sites are stable! No sites with Last 3 Days Avg &lt; 98%</p>
          </div>
        )}
      </div>

      <div className="bg-slate-800 border border-slate-700 rounded-xl p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-white">Grid Performance Analysis - All Sites</h3>
          <ExportButton data={gridExport} filename={`${title.toLowerCase().replace(/\s+/g, "_")}_grid`} sheetName="Grid" label="Export" />
        </div>
        {stats.worstGrid && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4">
              <div className="flex items-center gap-2 mb-1">
                <TrendingDown className="w-4 h-4 text-red-400" />
                <span className="text-xs text-slate-400 uppercase tracking-wide">Worst Grid</span>
              </div>
              <div className="text-lg font-bold text-white">{stats.worstGrid.grid}</div>
              <div className="text-sm text-red-400">
                {stats.worstGrid.avgCa.toFixed(2)}% avg CA · {stats.worstGrid.critical} critical
              </div>
            </div>
            <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-4">
              <div className="flex items-center gap-2 mb-1">
                <TrendingUp className="w-4 h-4 text-emerald-400" />
                <span className="text-xs text-slate-400 uppercase tracking-wide">Best Grid</span>
              </div>
              <div className="text-lg font-bold text-white">{stats.bestGrid!.grid}</div>
              <div className="text-sm text-emerald-400">
                {stats.bestGrid!.avgCa.toFixed(2)}% avg CA · {stats.bestGrid!.critical} critical
              </div>
            </div>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-700">
                {["Grid", "Sites", "Active", "Avg CA %", "Critical", "Status", ""].map((h, i) => (
                  <th key={h} className={`${i === 0 ? "text-left px-3" : "text-center px-3"} py-3 text-slate-400 font-medium`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {stats.gridStats.map((g) => {
                const isExpanded = expandedGrid === g.grid;
                return (
                  <Fragment key={g.grid}>
                    <tr className="border-b border-slate-700/50 hover:bg-slate-700/30">
                      <td className="py-3 px-3 text-slate-200 font-medium">{g.grid}</td>
                      <td className="py-3 px-3 text-center text-slate-300">{g.count}</td>
                      <td className="py-3 px-3 text-center text-slate-400">{g.activeCount}</td>
                      <td className={`py-3 px-3 text-center font-semibold ${g.avgCa >= threshold ? "text-emerald-400" : "text-red-400"}`}>
                        {g.avgCa.toFixed(2)}%
                      </td>
                      <td className="py-3 px-3 text-center">
                        {g.critical > 0 ? <span className="text-red-400">{g.critical}</span> : <span className="text-slate-600">0</span>}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span
                          className={`text-xs px-2 py-0.5 rounded ${
                            g.avgCa >= threshold ? "bg-white/10 text-emerald-400" : "bg-red-500/15 text-red-400"
                          }`}
                        >
                          {g.avgCa >= threshold ? "Healthy" : "Critical"}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-center">
                        <button
                          onClick={() => setExpandedGrid(isExpanded ? null : g.grid)}
                          className="text-slate-400 hover:text-white"
                        >
                          {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </button>
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr className="bg-slate-900/40">
                        <td colSpan={7} className="px-6 py-3">
                          <div className="overflow-x-auto">
                            <table className="w-full text-xs">
                              <thead>
                                <tr className="border-b border-slate-700">
                                  <th className="text-left py-2 px-2 text-slate-500">Site ID</th>
                                  <th className="text-left py-2 px-2 text-slate-500">Category</th>
                                  <th className="text-center py-2 px-2 text-slate-500">Monthly CA%</th>
                                  {lastThreeDays.map(({ label }) => (
                                    <th key={label} className="text-center py-2 px-2 text-slate-500">{label}</th>
                                  ))}
                                  <th className="text-left py-2 px-2 text-slate-500">DG</th>
                                  <th className="text-left py-2 px-2 text-slate-500">Li-ion</th>
                                </tr>
                              </thead>
                              <tbody>
                                {g.sites
                                  .slice()
                                  .sort((a, b) => a.currentAvb - b.currentAvb)
                                  .map((s) => (
                                    <tr key={s.siteName} className="border-b border-slate-800">
                                      <td className="py-1.5 px-2 text-cyan-300 font-mono">{s.siteName}</td>
                                      <td className="py-1.5 px-2 text-slate-300">{s.revenueCategory}</td>
                                      <td className={`py-1.5 px-2 text-center font-medium ${s.currentAvb < threshold ? "text-red-400" : "text-emerald-400"}`}>
                                        {s.currentAvb > 0 ? `${s.currentAvb.toFixed(2)}%` : "-"}
                                      </td>
                                      {lastThreeDays.map(({ dateKey }) => {
                                        const value = s.dailyData?.[dateKey];
                                        return (
                                          <td key={`${s.siteName}-${dateKey}`} className={`py-1.5 px-2 text-center font-medium ${value != null && value > 0 && value < threshold ? "text-red-400" : value != null && value > 0 ? "text-slate-200" : "text-slate-600"}`}>
                                            {value != null && value > 0 ? `${value.toFixed(2)}%` : "—"}
                                          </td>
                                        );
                                      })}
                                      <td className="py-1.5 px-2 text-slate-400">{s.dgInstalled}</td>
                                      <td className="py-1.5 px-2 text-slate-400">{s.liIonInstalled}</td>
                                    </tr>
                                  ))}
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </motion.div>
  );
}

// ============================================================
//  S2S BB PERFORMANCE — INVESTMENT EFFECTIVENESS
// ============================================================

type S2SPerformanceStatus = "Improved & Stable" | "Improved, Still Vulnerable" | "Stable High" | "No Material Change" | "Needs Attention";

type S2SPerformanceRow = {
  site: SiteData;
  raw: Record<string, any>;
  capacity: string;
  installDate: string;
  baselineLabel: string;
  baselineCa: number;
  pre3Avg: number;
  currentCa: number;
  delta: number;
  outageDays: number;
  observedDays: number;
  latest3Avg: number;
  last5Values: Record<string, number>;
  status: S2SPerformanceStatus;
};

function S2SBBPerformancePage({
  sites,
  s2sData,
  historyData,
  rawData,
  lastUpdatedDate,
}: {
  sites: SiteData[];
  s2sData: SheetPayload | null;
  historyData: SheetPayload | null;
  rawData: SheetPayload | null;
  lastUpdatedDate: string;
}) {
  const [subRegion, setSubRegion] = useState("__all");
  const [grid, setGrid] = useState("__all");
  const [owner, setOwner] = useState("__all");
  const [statusFilter, setStatusFilter] = useState("__all");
  const [search, setSearch] = useState("");

  const normalize = (v: any) =>
    String(v ?? "")
      .replace(/[\u200B-\u200D\uFEFF]/g, "") // zero-width chars from Sheets
      .replace(/\u00A0/g, " ") // non-breaking spaces
      .trim()
      .toLowerCase()
      .replace(/[’‘`]/g, "'")
      .replace(/[_\s-]+/g, " ");

  const parseCa = (value: any) => {
    if (value === null || value === undefined || value === "") return 0;
    const n = Number.parseFloat(String(value).replace(/%/g, "").replace(/,/g, "").trim());
    return Number.isFinite(n) && n > 0 ? n : 0;
  };

  const getValue = (row: Record<string, any>, aliases: string[]) => {
    const wanted = new Set(aliases.map(normalize));
    for (const [key, value] of Object.entries(row)) {
      if (wanted.has(normalize(key))) return value;
    }
    return undefined;
  };

  // Canonical site key used to JOIN all three September sheets.
  // Prefer the numeric site ID because headers / prefixes can differ between tabs.
  const siteKey = (value: any) => {
    const text = String(value ?? "").trim();
    if (!text) return "";
    const numeric = text.match(/(?:^|\D)(\d{3,6})(?:\D|$)/)?.[1];
    return numeric || normalize(text).replace(/[^a-z0-9]/g, "");
  };

  const getInstalledCapacity = (row: Record<string, any>) => {
    // Exact aliases first.
    const exact = getValue(row, [
      "Installed Capacity", "Installed capacity", "InstalledCapacity",
      "Installed BB Capacity", "BB Installed Capacity", "Installed Battery Capacity",
      "Battery Installed Capacity", "BB Capacity", "Battery Capacity", "Capacity",
      "Capacity Ah", "Capacity AH", "AH", "Ampere Hour"
    ]);
    if (exact !== undefined && String(exact).trim() !== "") return String(exact).trim();

    // Google Sheets headers can contain hidden spaces / formatting chars.
    // Accept any header that clearly contains both Installed and Capacity.
    for (const [key, value] of Object.entries(row)) {
      const nk = normalize(key);
      if (nk.includes("installed") && nk.includes("capacity") && String(value ?? "").trim() !== "") {
        return String(value).trim();
      }
    }

    // Last-resort positional fallback for the known S2S layout:
    // A = Site ID, B = Installed Capacity, C = Date.
    const entries = Object.entries(row);
    if (entries.length >= 3) {
      const firstKey = normalize(entries[0][0]);
      const thirdKey = normalize(entries[2][0]);
      const secondValue = entries[1][1];
      if (firstKey.includes("site") && thirdKey.includes("date") && String(secondValue ?? "").trim() !== "") {
        return String(secondValue).trim();
      }
    }

    return "—";
  };

  const extractTargetSite = (row: Record<string, any>) => {
    // 1) Exact / expected destination headers first.
    const exact = getValue(row, [
      "Site ID", "SiteID", "Site Id", "Site", "Site Name", "Site Code",
      "Destination Site", "Destination Site ID", "To Site", "To Site ID",
      "Receiving Site", "Receiving Site ID", "Installed Site", "Installed Site ID",
      "BB Installed Site", "BB Installed Site ID", "Target Site", "Target Site ID",
    ]);
    if (siteKey(exact)) return exact;

    // 2) Any site-related column except donor/source/from columns.
    for (const [key, value] of Object.entries(row)) {
      const nk = normalize(key);
      if (!nk.includes("site")) continue;
      if (nk.includes("source") || nk.includes("from") || nk.includes("donor")) continue;
      if (siteKey(value)) return value;
    }

    // 3) Last-resort: a standalone site-like ID anywhere in the S2S row.
    for (const value of Object.values(row)) {
      const text = String(value ?? "").trim();
      if (/^\d{3,6}$/.test(text)) return text;
    }
    return undefined;
  };

  const monthMeta = (raw: any): { key: string; label: string; timestamp: number } | null => {
    const original = String(raw ?? "").trim();
    if (!original) return null;
    const cleaned = original
      .replace(/\s+(?:cell[_\s-]*a(?:vb)?|cell\s+availability|avb)(?:\s*%?)?.*$/i, "")
      .trim();
    const mm: Record<string, number> = {
      jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3,
      may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7,
      sep: 8, sept: 8, september: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
    };
    let m = cleaned.match(/^([A-Za-z]{3,9})\s*[-\/\s']?\s*(\d{2}|\d{4})$/i);
    if (m) {
      const mi = mm[m[1].toLowerCase()];
      const year = Number(m[2].length === 2 ? `20${m[2]}` : m[2]);
      if (mi !== undefined && year === 2026) {
        const d = new Date(year, mi, 1);
        return { key: `${year}-${String(mi + 1).padStart(2, "0")}`, label: d.toLocaleString("default", { month: "short", year: "2-digit" }), timestamp: d.getTime() };
      }
    }
    m = cleaned.match(/^(\d{1,2})[-\/\s]([A-Za-z]{3,9})[-\/\s']?(\d{2}|\d{4})$/i);
    if (m) {
      const mi = mm[m[2].toLowerCase()];
      const year = Number(m[3].length === 2 ? `20${m[3]}` : m[3]);
      if (mi !== undefined && year === 2026) {
        const d = new Date(year, mi, 1);
        return { key: `${year}-${String(mi + 1).padStart(2, "0")}`, label: d.toLocaleString("default", { month: "short", year: "2-digit" }), timestamp: d.getTime() };
      }
    }
    const parsed = new Date(cleaned);
    if (!Number.isNaN(parsed.getTime()) && parsed.getFullYear() === 2026) {
      const d = new Date(2026, parsed.getMonth(), 1);
      return { key: `2026-${String(parsed.getMonth() + 1).padStart(2, "0")}`, label: d.toLocaleString("default", { month: "short", year: "2-digit" }), timestamp: d.getTime() };
    }
    return null;
  };

  const history = useMemo(() => {
    const bySite = new Map<string, Map<string, { sum: number; count: number }>>();
    const months = new Map<string, { key: string; label: string; timestamp: number }>();
    const rows = (historyData?.rows || []) as Record<string, any>[];

    const add = (siteRaw: any, month: ReturnType<typeof monthMeta>, ca: number) => {
      const siteId = siteKey(siteRaw);
      if (!siteId || !month || !(ca > 0)) return;
      if (!bySite.has(siteId)) bySite.set(siteId, new Map());
      const sm = bySite.get(siteId)!;
      const prev = sm.get(month.key) || { sum: 0, count: 0 };
      prev.sum += ca;
      prev.count += 1;
      sm.set(month.key, prev);
      months.set(month.key, month);
    };

    for (const row of rows) {
      const siteId = getValue(row, ["Site ID", "SiteID", "Site Id", "Site", "Site Code", "Site Name"]);
      if (!siteId) continue;
      const longDate = getValue(row, ["Date", "AVB Date", "Cell AVB Date", "Report Date", "Day", "Month"]);
      const longCa = getValue(row, ["Cell Avb", "Cell AVB", "Cell AVB %", "AVB", "AVB %", "Cell Availability", "Cell Availability %"]);
      add(siteId, monthMeta(longDate), parseCa(longCa));
      for (const [key, value] of Object.entries(row)) add(siteId, monthMeta(key), parseCa(value));
    }

    const allMonths = Array.from(months.values()).sort((a, b) => a.timestamp - b.timestamp);
    const currentMonthToken = (() => {
      const d = normalizeDateLabel(lastUpdatedDate || "");
      const m = d.match(/-(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)-(\d{2})$/i);
      if (!m) return "2026-10";
      const monthMap: Record<string, string> = { jan:"01", feb:"02", mar:"03", apr:"04", may:"05", jun:"06", jul:"07", aug:"08", sep:"09", oct:"10", nov:"11", dec:"12" };
      return `20${m[2]}-${monthMap[m[1].toLowerCase()]}`;
    })();
    const preCurrentMonths = allMonths.filter((m) => m.key < currentMonthToken);
    return { bySite, preCurrentMonths };
  }, [historyData]);

  const siteLookup = useMemo(() => {
    const map = new Map<string, SiteData>();
    sites.forEach((site) => {
      const key = siteKey(site.siteName);
      if (key) map.set(key, site);
    });
    return map;
  }, [sites]);

  // Raw Sheet1 lookup is kept separately so the S2S page is a true 3-table join:
  // S2S BB installed (population) + Sheet1 (current Sep CA/site master) + Cell Avb history (baseline).
  const sheet1Lookup = useMemo(() => {
    const map = new Map<string, Record<string, any>>();
    for (const row of ((rawData?.rows || []) as Record<string, any>[])) {
      const id = getValue(row, ["Site ID", "SiteID", "Site Id", "Site", "Site Name", "Site Code"]);
      const key = siteKey(id);
      if (key && !map.has(key)) map.set(key, row);
    }
    return map;
  }, [rawData]);

  const latestFiveDateKeys = useMemo(() => {
    const monthMap: Record<string, number> = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
    const toTime = (key: string) => {
      const normalized = normalizeDailyDateKey(key);
      if (!normalized) return Number.NaN;
      const [d, m, y] = normalized.split("-");
      if (monthMap[m] === undefined) return Number.NaN;
      return new Date(2000 + Number(y), monthMap[m], Number(d)).getTime();
    };
    const cutoff = normalizeDailyDateKey(lastUpdatedDate || "");
    const cutoffTime = cutoff ? toTime(cutoff) : Number.POSITIVE_INFINITY;
    const cutoffParts = cutoff?.split("-") || [];
    const keys = new Set<string>();
    sites.forEach((site) => {
      Object.entries(site.dailyData || {}).forEach(([key, value]) => {
        const normalized = normalizeDailyDateKey(key);
        if (!normalized || !Number.isFinite(value) || Number(value) <= 0) return;
        const [, m, y] = normalized.split("-");
        if (cutoff && (m !== cutoffParts[1] || y !== cutoffParts[2])) return;
        if (toTime(normalized) > cutoffTime) return;
        keys.add(normalized);
      });
    });
    return Array.from(keys).sort((a, b) => toTime(a) - toTime(b)).slice(-5);
  }, [sites, lastUpdatedDate]);

  const rows = useMemo(() => {
    const output: S2SPerformanceRow[] = [];
    const rawRows = (s2sData?.rows || []) as Record<string, any>[];

    for (const raw of rawRows) {
      const rawSite = extractTargetSite(raw);
      const key = siteKey(rawSite);
      if (!key) continue;

      // Join S2S row with normalized Sheet1 site master.
      const site = siteLookup.get(key);
      if (!site) continue;
      const mainRow = sheet1Lookup.get(key);

      // Join the same site with Cell Avb history.
      const siteHistory = history.bySite.get(key);
      const priorMonths = history.preCurrentMonths.filter((m) => {
        const agg = siteHistory?.get(m.key);
        return !!agg?.count;
      });
      const latestMonth = priorMonths.length ? priorMonths[priorMonths.length - 1] : null;
      const latestAgg = latestMonth ? siteHistory?.get(latestMonth.key) : undefined;
      const baselineCa = latestAgg?.count ? latestAgg.sum / latestAgg.count : 0;
      const pre3 = priorMonths.slice(-3).map((m) => {
        const a = siteHistory?.get(m.key);
        return a?.count ? a.sum / a.count : 0;
      }).filter((v) => v > 0);
      const pre3Avg = pre3.length ? pre3.reduce((a, b) => a + b, 0) / pre3.length : 0;

      const sheetCurrentCa = mainRow
        ? parseCa(getValue(mainRow, ["Current Month", "Current Month CA", "Current Month AVB", "Monthly AVB", "Monthly CA", "Current CA%", "Cell AVB", "Cell Availability"]))
        : 0;
      const currentCa = sheetCurrentCa > 0 ? sheetCurrentCa : (site.monthlyAvb > 0 ? site.monthlyAvb : site.currentAvb);
      const delta = baselineCa > 0 && currentCa > 0 ? currentCa - baselineCa : 0;
      const normalizedDaily = new Map<string, number>();
      Object.entries(site.dailyData || {}).forEach(([key, value]) => {
        const normalized = normalizeDailyDateKey(key);
        if (normalized && Number.isFinite(value) && Number(value) > 0) normalizedDaily.set(normalized, Number(value));
      });
      const currentMonthSuffix = (() => {
        const d = normalizeDateLabel(lastUpdatedDate || "");
        const m = d.match(/-(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)-(\d{2})$/i);
        return m ? new RegExp(`-${m[1]}-${m[2]}$`, "i") : /-Oct-26$/i;
      })();
      const currentMonthKeys = Array.from(normalizedDaily.keys()).filter((key) => currentMonthSuffix.test(key)).sort((a, b) => {
        const da = Number(a.split("-")[0]);
        const db = Number(b.split("-")[0]);
        return da - db;
      });
      const dailyValues = currentMonthKeys.map((key) => normalizedDaily.get(key) || 0).filter((v) => v > 0);
      const outageDays = dailyValues.filter((v) => v < 98).length;
      const observedDays = dailyValues.length;
      const latest3 = dailyValues.slice(-3);
      const latest3Avg = latest3.length ? latest3.reduce((a, b) => a + b, 0) / latest3.length : 0;
      const last5Values = Object.fromEntries(latestFiveDateKeys.map((key) => [key, normalizedDaily.get(key) || 0]));

      let status: S2SPerformanceStatus = "No Material Change";
      if (currentCa >= 98 && delta >= 0.5) status = "Improved & Stable";
      else if (delta >= 0.5) status = "Improved, Still Vulnerable";
      else if (currentCa >= 98 && delta > -0.5) status = "Stable High";
      else if (delta <= -0.5 || (currentCa > 0 && currentCa < 98)) status = "Needs Attention";

      output.push({
        site,
        raw,
        capacity: getInstalledCapacity(raw),
        installDate: String(getValue(raw, ["Installation Date", "Installed Date", "Date Installed", "S2S Date", "Activity Date", "Date"]) || "—"),
        baselineLabel: latestMonth?.label || "No history",
        baselineCa,
        pre3Avg,
        currentCa,
        delta,
        outageDays,
        observedDays,
        latest3Avg,
        last5Values,
        status,
      });
    }

    return output.sort((a, b) => {
      const attentionA = a.status === "Needs Attention" ? 0 : a.status === "Improved, Still Vulnerable" ? 1 : 2;
      const attentionB = b.status === "Needs Attention" ? 0 : b.status === "Improved, Still Vulnerable" ? 1 : 2;
      if (attentionA !== attentionB) return attentionA - attentionB;
      return a.delta - b.delta;
    });
  }, [s2sData, history, siteLookup, sheet1Lookup, latestFiveDateKeys]);

  const joinDiagnostics = useMemo(() => {
    const s2sRows = ((s2sData?.rows || []) as Record<string, any>[]);
    const extracted = s2sRows.map(extractTargetSite).map(siteKey).filter(Boolean);
    const matchedSheet1 = extracted.filter((key) => siteLookup.has(key)).length;
    const matchedHistory = extracted.filter((key) => history.bySite.has(key)).length;
    return { source: s2sRows.length, extracted: extracted.length, matchedSheet1, matchedHistory };
  }, [s2sData, siteLookup, history]);

  const filterOptions = useMemo(() => ({
    subRegions: Array.from(new Set(rows.map((r) => r.site.subRegion).filter(Boolean))).sort(),
    grids: Array.from(new Set(rows.map((r) => r.site.grid).filter(Boolean))).sort(),
    owners: Array.from(new Set(rows.map((r) => r.site.clusterOwner).filter(Boolean))).sort(),
    statuses: Array.from(new Set(rows.map((r) => r.status).filter(Boolean))).sort(),
  }), [rows]);

  const filtered = useMemo(() => rows.filter((r) => {
    if (subRegion !== "__all" && r.site.subRegion !== subRegion) return false;
    if (grid !== "__all" && r.site.grid !== grid) return false;
    if (owner !== "__all" && r.site.clusterOwner !== owner) return false;
    if (statusFilter !== "__all" && r.status !== statusFilter) return false;
    if (search.trim()) {
      const q = normalize(search);
      if (![r.site.siteName, r.site.grid, r.site.clusterOwner, r.capacity].some((v) => normalize(v).includes(q))) return false;
    }
    return true;
  }), [rows, subRegion, grid, owner, statusFilter, search]);

  const stats = useMemo(() => {
    const comparable = rows.filter((r) => r.baselineCa > 0 && r.currentCa > 0);
    const improved = comparable.filter((r) => r.delta >= 0.5).length;
    const stable = rows.filter((r) => r.currentCa >= 98).length;
    const attention = rows.filter((r) => r.status === "Needs Attention").length;
    const avgGain = comparable.length ? comparable.reduce((sum, r) => sum + r.delta, 0) / comparable.length : 0;
    return { total: rows.length, comparable: comparable.length, improved, stable, attention, avgGain };
  }, [rows]);

  const exportRows = filtered.map((r) => ({
    "Site ID": r.site.siteName,
    "Sub-Region": r.site.subRegion,
    Grid: r.site.grid,
    "Cluster Owner": r.site.clusterOwner,
    "Installed Capacity": r.capacity,
    "Installation Date": r.installDate,
    "Baseline Month": r.baselineLabel,
    "Baseline CA%": r.baselineCa ? r.baselineCa.toFixed(2) : "-",
    "Pre-3M Avg CA%": r.pre3Avg ? r.pre3Avg.toFixed(2) : "-",
    "Current Month CA%": r.currentCa ? r.currentCa.toFixed(2) : "-",
    ...Object.fromEntries(latestFiveDateKeys.map((key) => [key, r.last5Values[key] > 0 ? r.last5Values[key].toFixed(2) : "-"])),
    "Improvement pp": r.baselineCa ? r.delta.toFixed(2) : "-",
    "Days CA <98": `${r.outageDays}/${r.observedDays}`,
    "Latest 3 Days Avg": r.latest3Avg ? r.latest3Avg.toFixed(2) : "-",
    Status: r.status,
  }));

  const statusClass = (status: S2SPerformanceStatus) => {
    if (status === "Improved & Stable" || status === "Stable High") return "bg-emerald-100 text-emerald-800 border-emerald-300";
    if (status === "Improved, Still Vulnerable" || status === "No Material Change") return "bg-amber-100 text-amber-800 border-amber-300";
    return "bg-red-100 text-red-800 border-red-300";
  };

  if (!s2sData) {
    return <div className="bg-white border border-slate-300 rounded-xl p-10 text-center text-slate-600">S2S BB installed sheet is not available in the September workbook.</div>;
  }

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
      <div className="rounded-2xl border border-cyan-200 bg-gradient-to-r from-cyan-50 via-white to-emerald-50 p-5">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2">
              <Battery className="w-6 h-6 text-cyan-700" />
              <h3 className="text-xl font-extrabold text-slate-900">S2S Battery Bank Performance</h3>
            </div>
            <p className="text-sm text-slate-600 mt-1">Investment effectiveness: compare current active-month CA against the latest historical CA before the active month.</p>
            <p className="text-xs text-slate-500 mt-1">Current source: active-month main AVB sheet · Baseline source: Cell Avb history · S2S population: S2S BB installed {lastUpdatedDate ? `· Updated ${lastUpdatedDate}` : ""}</p>
            <p className="text-[11px] text-cyan-800 mt-1 font-semibold">Join check: S2S rows {joinDiagnostics.source} · Site IDs detected {joinDiagnostics.extracted} · Matched Sheet1 {joinDiagnostics.matchedSheet1} · Matched History {joinDiagnostics.matchedHistory}</p>
          </div>
          <ExportButtonComponent data={exportRows} filename="s2s_bb_performance_sep26" label={`Export ${filtered.length} Sites`} format="excel" variant="primary" />
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {[
          { label: "S2S BB Sites", value: stats.total, note: "Investment population" },
          { label: "Comparable", value: stats.comparable, note: "History + current CA" },
          { label: "Improved", value: stats.improved, note: "Gain ≥ 0.50 pp" },
          { label: "CA ≥ 98%", value: stats.stable, note: "Currently stable" },
          { label: "Needs Attention", value: stats.attention, note: "Still weak / declined" },
          { label: "Average Gain", value: `${stats.avgGain >= 0 ? "+" : ""}${stats.avgGain.toFixed(2)} pp`, note: "Vs latest pre-month CA" },
        ].map((k) => (
          <div key={k.label} className="bg-white border border-slate-300 rounded-xl p-4 shadow-sm">
            <div className="text-2xl font-extrabold text-slate-900">{k.value}</div>
            <div className="text-sm font-semibold text-slate-700 mt-1">{k.label}</div>
            <div className="text-[11px] text-emerald-100/60 mt-1">{k.note}</div>
          </div>
        ))}
      </div>

      <div className="bg-white border border-slate-300 rounded-xl p-4 shadow-sm">
        <div className="flex flex-wrap gap-2 items-center">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search Site ID, Grid, CO, Installed Capacity..." className="w-full pl-9 pr-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-800 outline-none focus:border-cyan-500" />
          </div>
          <FilterSelect label="Region" options={filterOptions.subRegions} value={subRegion} onChange={setSubRegion} />
          <FilterSelect label="Grid" options={filterOptions.grids} value={grid} onChange={setGrid} />
          <FilterSelect label="CO" options={filterOptions.owners} value={owner} onChange={setOwner} />
          <FilterSelect label="Status" options={filterOptions.statuses} value={statusFilter} onChange={setStatusFilter} />
          {(search || subRegion !== "__all" || grid !== "__all" || owner !== "__all" || statusFilter !== "__all") && (
            <button onClick={() => { setSearch(""); setSubRegion("__all"); setGrid("__all"); setOwner("__all"); setStatusFilter("__all"); }} className="px-3 py-2 rounded-lg bg-slate-100 border border-slate-300 text-slate-700 text-sm hover:bg-slate-200">Clear</button>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-sm">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h4 className="font-bold text-slate-900">Site-wise S2S BB Benefit Tracking</h4>
            <p className="text-xs text-slate-500">Worst / unresolved sites shown first. Last 5 day-wise CA gives immediate visibility of backup sustainability after S2S BB installation. “Days CA &lt;98” shows current-month degradation frequency.</p>
          </div>
          <span className="text-xs font-semibold text-slate-600">Showing {filtered.length} of {rows.length}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[12px] min-w-[1500px]">
            <thead className="bg-slate-100 text-slate-700">
              <tr>
                {["Site ID", "Grid", "CO", "Installed Capacity", "Installed", "Baseline", "Baseline CA", "Pre-3M Avg", "Current Month CA", ...latestFiveDateKeys, "Gain / Loss", "Days CA <98", "Latest 3D Avg", "Assessment"].map((h) => (
                  <th key={h} className="px-3 py-3 text-left font-bold whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.site.siteName} className="border-t border-slate-200 hover:bg-slate-50">
                  <td className="px-3 py-3 font-extrabold text-cyan-800">{r.site.siteName}</td>
                  <td className="px-3 py-3 font-semibold text-slate-800">{r.site.grid || "—"}</td>
                  <td className="px-3 py-3 text-slate-700">{r.site.clusterOwner || "—"}</td>
                  <td className="px-3 py-3 font-semibold text-slate-700">{r.capacity}</td>
                  <td className="px-3 py-3 text-slate-600">{r.installDate}</td>
                  <td className="px-3 py-3 text-slate-600">{r.baselineLabel}</td>
                  <td className="px-3 py-3 font-semibold text-slate-800">{r.baselineCa > 0 ? `${r.baselineCa.toFixed(2)}%` : "—"}</td>
                  <td className="px-3 py-3 text-slate-700">{r.pre3Avg > 0 ? `${r.pre3Avg.toFixed(2)}%` : "—"}</td>
                  <td className={`px-3 py-3 font-extrabold ${r.currentCa >= 98 ? "text-emerald-700" : "text-red-700"}`}>{r.currentCa > 0 ? `${r.currentCa.toFixed(2)}%` : "—"}</td>
                  {latestFiveDateKeys.map((key) => {
                    const value = r.last5Values[key] || 0;
                    return <td key={key} className={`px-3 py-3 text-center font-bold ${value >= 98 ? "text-emerald-700" : value > 0 ? "text-red-700" : "text-slate-400"}`}>{value > 0 ? `${value.toFixed(2)}%` : "—"}</td>;
                  })}
                  <td className={`px-3 py-3 font-extrabold ${r.baselineCa <= 0 ? "text-slate-400" : r.delta >= 0.5 ? "text-emerald-700" : r.delta <= -0.5 ? "text-red-700" : "text-amber-700"}`}>{r.baselineCa > 0 ? `${r.delta >= 0 ? "+" : ""}${r.delta.toFixed(2)} pp` : "—"}</td>
                  <td className={`px-3 py-3 font-bold ${r.outageDays === 0 && r.observedDays > 0 ? "text-emerald-700" : r.outageDays > 0 ? "text-red-700" : "text-slate-500"}`}>{r.observedDays > 0 ? `${r.outageDays}/${r.observedDays}` : "—"}</td>
                  <td className={`px-3 py-3 font-semibold ${r.latest3Avg >= 98 ? "text-emerald-700" : r.latest3Avg > 0 ? "text-red-700" : "text-slate-400"}`}>{r.latest3Avg > 0 ? `${r.latest3Avg.toFixed(2)}%` : "—"}</td>
                  <td className="px-3 py-3"><span className={`inline-flex px-2.5 py-1 rounded-full border text-[11px] font-extrabold whitespace-nowrap ${statusClass(r.status)}`}>{r.status}</span></td>
                </tr>
              ))}
              {filtered.length === 0 && <tr><td colSpan={12 + latestFiveDateKeys.length} className="px-4 py-12 text-center text-slate-500">No S2S BB sites match the selected filters.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-slate-50 border border-slate-300 rounded-xl p-4 text-xs text-slate-600">
        <span className="font-bold text-slate-800">Assessment logic:</span> Improved = current monthly CA gain ≥ 0.50 percentage point versus latest available pre-month history. Stable = current CA ≥ 98%. Sites still below 98% or declining by ≥ 0.50 pp are flagged for attention. Pre-3M average is displayed to avoid judging investment only against one abnormal month.
      </div>
    </motion.div>
  );
}

// ============================================================
//  RECURRING SITES — LAST 3 MONTHS Y-26
// ============================================================

type RecurringGroup = "all" | "platinum" | "pgs" | "sb" | "dg" | "liion" | "agm";

type RecurringSiteRow = {
  site: SiteData;
  monthValues: Record<string, number>;
  recurringMonths: number;
  threeMonthAvg: number;
  regionalHit: number;
  impactShare: number;
  batteryType: string;
};

function RecurringSitesPage({
  sites,
  historyData,
}: {
  sites: SiteData[];
  historyData: SheetPayload | null;
}) {
  const [subRegion, setSubRegion] = useState("__all");
  const [group, setGroup] = useState<RecurringGroup>("all");
  const [grid, setGrid] = useState("__all");
  const [owner, setOwner] = useState("__all");
  const [battery, setBattery] = useState("__all");
  const [threshold, setThreshold] = useState(98);
  const [minimumRecurringMonths, setMinimumRecurringMonths] = useState<2 | 3>(2);
  const [search, setSearch] = useState("");

  const normalize = (v: any) =>
    String(v ?? "")
      .trim()
      .toLowerCase()
      .replace(/[’‘`]/g, "'")
      .replace(/[_\s-]+/g, " ");

  const parseCa = (value: any) => {
    if (value === null || value === undefined || value === "") return 0;
    const n = Number.parseFloat(String(value).replace(/%/g, "").replace(/,/g, "").trim());
    return Number.isFinite(n) && n > 0 ? n : 0;
  };

  const parseMonth = (raw: any): { key: string; label: string; timestamp: number } | null => {
    if (raw === null || raw === undefined) return null;
    const original = String(raw).trim();
    if (!original) return null;

    const cleaned = original
      .replace(/\s+(?:cell[_\s-]*a(?:vb)?|cell\s+availability|avb)(?:\s*%?)?.*$/i, "")
      .trim();

    const monthMap: Record<string, number> = {
      jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2,
      apr: 3, april: 3, may: 4, jun: 5, june: 5, jul: 6, july: 6,
      aug: 7, august: 7, sep: 8, sept: 8, september: 8,
      oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
    };

    let m = cleaned.match(/^(\d{1,2})[-\/\s]([A-Za-z]{3,9})[-\/\s']?(\d{2}|\d{4})$/i);
    if (m) {
      const mi = monthMap[m[2].toLowerCase()];
      const year = Number(m[3].length === 2 ? `20${m[3]}` : m[3]);
      if (mi !== undefined && year === 2026) {
        const d = new Date(2026, mi, 1);
        return { key: `${2026}-${String(mi + 1).padStart(2, "0")}`, label: d.toLocaleString("default", { month: "short", year: "2-digit" }), timestamp: d.getTime() };
      }
    }

    m = cleaned.match(/^([A-Za-z]{3,9})\s*[-\/\s']?\s*(\d{2}|\d{4})$/i);
    if (m) {
      const mi = monthMap[m[1].toLowerCase()];
      const year = Number(m[2].length === 2 ? `20${m[2]}` : m[2]);
      if (mi !== undefined && year === 2026) {
        const d = new Date(2026, mi, 1);
        return { key: `${2026}-${String(mi + 1).padStart(2, "0")}`, label: d.toLocaleString("default", { month: "short", year: "2-digit" }), timestamp: d.getTime() };
      }
    }

    const parsed = new Date(cleaned);
    if (!Number.isNaN(parsed.getTime()) && parsed.getFullYear() === 2026) {
      const mi = parsed.getMonth();
      const d = new Date(2026, mi, 1);
      return { key: `${2026}-${String(mi + 1).padStart(2, "0")}`, label: d.toLocaleString("default", { month: "short", year: "2-digit" }), timestamp: d.getTime() };
    }
    return null;
  };

  const history = useMemo(() => {
    const bySite = new Map<string, Map<string, { sum: number; count: number }>>();
    const monthMeta = new Map<string, { key: string; label: string; timestamp: number }>();
    const rows = (historyData?.rows || []) as Record<string, any>[];

    const getValue = (row: Record<string, any>, aliases: string[]) => {
      const wanted = new Set(aliases.map(normalize));
      for (const [key, value] of Object.entries(row)) {
        if (wanted.has(normalize(key))) return value;
      }
      return undefined;
    };

    const add = (siteIdRaw: any, month: ReturnType<typeof parseMonth>, ca: number) => {
      const siteId = normalize(siteIdRaw);
      if (!siteId || !month || !(ca > 0)) return;
      if (!bySite.has(siteId)) bySite.set(siteId, new Map());
      const siteMonths = bySite.get(siteId)!;
      const current = siteMonths.get(month.key) || { sum: 0, count: 0 };
      current.sum += ca;
      current.count += 1;
      siteMonths.set(month.key, current);
      monthMeta.set(month.key, month);
    };

    for (const row of rows) {
      const siteId = getValue(row, ["Site ID", "SiteID", "Site Id", "Site", "Site Code", "Site Name"]);
      if (!siteId) continue;

      // Long-format support: Site ID + Date/Month + AVB.
      const longDate = getValue(row, ["Date", "AVB Date", "Cell AVB Date", "Report Date", "Day", "Month"]);
      const longCa = getValue(row, ["Cell Avb", "Cell AVB", "Cell AVB %", "AVB", "AVB %", "Cell Availability", "Cell Availability %"]);
      add(siteId, parseMonth(longDate), parseCa(longCa));

      // Wide-format support: Jan'26 Cell_A, Feb'26 Cell_A ...
      for (const [key, value] of Object.entries(row)) {
        const month = parseMonth(key);
        if (!month) continue;
        add(siteId, month, parseCa(value));
      }
    }

    const months = Array.from(monthMeta.values()).sort((a, b) => a.timestamp - b.timestamp).slice(-3);
    const valuesBySite = new Map<string, Record<string, number>>();
    for (const [siteId, siteMonths] of bySite.entries()) {
      const vals: Record<string, number> = {};
      for (const m of months) {
        const agg = siteMonths.get(m.key);
        if (agg?.count) vals[m.key] = agg.sum / agg.count;
      }
      valuesBySite.set(siteId, vals);
    }
    return { months, valuesBySite };
  }, [historyData]);

  const analysis = useMemo(() => {
    const months = history.months;
    if (months.length < 3) return { rows: [] as RecurringSiteRow[], regionStats: {} as Record<string, any> };

    const denominators: Record<string, Record<string, number>> = {};
    const regionSums: Record<string, Record<string, number>> = {};

    for (const site of sites) {
      const region = site.subRegion || (site.grid?.toUpperCase().startsWith("C1") ? "C-1" : site.grid?.toUpperCase().startsWith("C6") ? "C-6" : "");
      if (!region) continue;
      const vals = history.valuesBySite.get(normalize(site.siteName));
      if (!vals) continue;
      denominators[region] ||= {};
      regionSums[region] ||= {};
      for (const m of months) {
        const ca = vals[m.key];
        if (ca > 0) {
          denominators[region][m.key] = (denominators[region][m.key] || 0) + 1;
          regionSums[region][m.key] = (regionSums[region][m.key] || 0) + ca;
        }
      }
    }

    const regionStats: Record<string, { avg: number; shortfall: number }> = {};
    for (const region of ["C-1", "C-6"]) {
      const avgs = months
        .map((m) => {
          const n = denominators[region]?.[m.key] || 0;
          return n ? (regionSums[region]?.[m.key] || 0) / n : 0;
        })
        .filter((v) => v > 0);
      const avg = avgs.length ? avgs.reduce((a, b) => a + b, 0) / avgs.length : 0;
      regionStats[region] = { avg, shortfall: avg > 0 ? 100 - avg : 0 };
    }

    const rows: RecurringSiteRow[] = [];
    for (const site of sites) {
      const region = site.subRegion || (site.grid?.toUpperCase().startsWith("C1") ? "C-1" : site.grid?.toUpperCase().startsWith("C6") ? "C-6" : "");
      if (!region) continue;
      const vals = history.valuesBySite.get(normalize(site.siteName));
      if (!vals) continue;
      const values = months.map((m) => vals[m.key] || 0);

      // Require complete 3-month history so rankings stay apples-to-apples.
      if (values.filter((v) => v > 0).length !== 3) continue;
      const recurringMonths = values.filter((v) => v < threshold).length;
      if (recurringMonths < minimumRecurringMonths) continue;

      const threeMonthAvg = values.reduce((a, b) => a + b, 0) / 3;
      const regionalHit = months.reduce((sum, m, idx) => {
        const n = denominators[region]?.[m.key] || 0;
        return sum + (n > 0 ? Math.max(0, 100 - values[idx]) / n : 0);
      }, 0) / 3;
      const regionalShortfall = regionStats[region]?.shortfall || 0;
      const impactShare = regionalShortfall > 0 ? (regionalHit / regionalShortfall) * 100 : 0;
      const batteryType = hasLiIon(site) ? "Li-ion" : hasAGM(site) ? "AGM" : "Other / Unknown";

      rows.push({ site, monthValues: vals, recurringMonths, threeMonthAvg, regionalHit, impactShare, batteryType });
    }

    return { rows: rows.sort((a, b) => b.regionalHit - a.regionalHit), regionStats };
  }, [sites, history, threshold, minimumRecurringMonths]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return analysis.rows.filter((r) => {
      const s = r.site;
      if (subRegion !== "__all" && s.subRegion !== subRegion) return false;
      if (grid !== "__all" && s.grid !== grid) return false;
      if (owner !== "__all" && s.clusterOwner !== owner) return false;
      if (battery !== "__all" && r.batteryType !== battery) return false;
      if (group === "platinum" && s.revenueCategory !== "Platinum +") return false;
      if (group === "pgs" && !PGS_GROUP.includes(s.revenueCategory)) return false;
      if (group === "sb" && !SB_GROUP.includes(s.revenueCategory)) return false;
      if (group === "dg" && !hasDG(s)) return false;
      if (group === "liion" && !hasLiIon(s)) return false;
      if (group === "agm" && !hasAGM(s)) return false;
      if (q && ![s.siteName, s.grid, s.subRegion, s.clusterOwner, s.msGtl, s.zongLead, s.revenueCategory].some((v) => String(v || "").toLowerCase().includes(q))) return false;
      return true;
    });
  }, [analysis.rows, subRegion, group, grid, owner, battery, search]);

  const gridOptions = useMemo(() => Array.from(new Set(analysis.rows.map((r) => r.site.grid).filter(Boolean))).sort(), [analysis.rows]);
  const ownerOptions = useMemo(() => Array.from(new Set(analysis.rows.map((r) => r.site.clusterOwner).filter(Boolean))).sort(), [analysis.rows]);

  const exportRows = useMemo(() => filtered.map((r, index) => {
    const row: Record<string, any> = {
      Rank: index + 1,
      "Site ID": r.site.siteName,
      "Sub-Region": r.site.subRegion,
      Grid: r.site.grid,
      Category: r.site.revenueCategory,
      "DG Status": hasDG(r.site) ? "DG" : "No DG",
      Battery: r.batteryType,
      "Cluster Owner": r.site.clusterOwner || "-",
      "MS GTL": r.site.msGtl || "-",
      "Zone Lead": r.site.zongLead || "-",
    };
    history.months.forEach((m) => { row[m.label] = r.monthValues[m.key]?.toFixed(2) + "%"; });
    row["Recurring Low Months"] = `${r.recurringMonths}/3`;
    row["3M Avg"] = `${r.threeMonthAvg.toFixed(2)}%`;
    row["Regional Avg Hit"] = `${r.regionalHit.toFixed(4)} pp`;
    row["Share of Regional AVB Hit"] = `${r.impactShare.toFixed(2)}%`;
    return row;
  }), [filtered, history.months]);

  if (!historyData?.rows?.length) {
    return <div className="bg-slate-800 border border-slate-700 rounded-xl p-10 text-center text-slate-400">Cell Avb history is not available in the active-month workbook.</div>;
  }

  if (history.months.length < 3) {
    return <div className="bg-slate-800 border border-slate-700 rounded-xl p-10 text-center text-slate-400">At least three Y-26 months are required in Cell Avb history to build recurring-site analysis.</div>;
  }

  const topC1 = analysis.rows.find((r) => r.site.subRegion === "C-1");
  const topC6 = analysis.rows.find((r) => r.site.subRegion === "C-6");

  return (
    <div className="max-w-[1700px] mx-auto space-y-5">
      <SectionBanner
        icon={<RefreshCw className="w-6 h-6 text-red-400" />}
        title="Recurring Culprit Sites — Last 3 Months"
        subtitle={`Y-26 history: ${history.months.map((m) => m.label).join(" · ")} · Ranked by contribution to C-1 / C-6 average AVB hit`}
        gradient="from-red-500/10 to-amber-500/10 border-red-500/20"
      />

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-slate-800 border border-slate-700 rounded-xl p-4"><p className="text-xs text-slate-500">Recurring Sites</p><p className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">{filtered.length}</p></div>
        <div className="bg-slate-800 border border-slate-700 rounded-xl p-4"><p className="text-xs text-slate-500">C-1 3M Regional AVB</p><p className="text-2xl font-bold text-cyan-300">{analysis.regionStats["C-1"]?.avg?.toFixed(2) || "0.00"}%</p><p className="text-[11px] text-slate-500">Top culprit: {topC1?.site.siteName || "—"}</p></div>
        <div className="bg-slate-800 border border-slate-700 rounded-xl p-4"><p className="text-xs text-slate-500">C-6 3M Regional AVB</p><p className="text-2xl font-bold text-cyan-300">{analysis.regionStats["C-6"]?.avg?.toFixed(2) || "0.00"}%</p><p className="text-[11px] text-slate-500">Top culprit: {topC6?.site.siteName || "—"}</p></div>
        <div className="bg-slate-800 border border-slate-700 rounded-xl p-4"><p className="text-xs text-slate-500">Recurring Rule</p><p className="text-lg font-bold text-amber-300">{minimumRecurringMonths}/3 months &lt; {threshold}%</p><p className="text-[11px] text-slate-500">Complete 3-month history required</p></div>
      </div>

      <div className="bg-slate-800/70 border border-slate-700 rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-2">
          <FilterSelect label="Sub-Region" options={["C-1", "C-6"]} value={subRegion} onChange={setSubRegion} />
          <FilterSelect label="Grid" options={gridOptions} value={grid} onChange={setGrid} />
          <FilterSelect label="Battery" options={["Li-ion", "AGM", "Other / Unknown"]} value={battery} onChange={setBattery} />
          <FilterSelect label="Cluster Owner" options={ownerOptions} value={owner} onChange={setOwner} />
          <select value={group} onChange={(e) => setGroup(e.target.value as RecurringGroup)} className="px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-slate-200 outline-none">
            <option value="all">All Site Groups</option><option value="platinum">Platinum+</option><option value="pgs">PGS</option><option value="sb">SB</option><option value="dg">DG</option><option value="liion">Li-ion BB</option><option value="agm">AGM BB</option>
          </select>
          <select value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} className="px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-slate-200 outline-none">
            <option value={98.5}>Low AVB &lt; 98.5%</option><option value={98}>Low AVB &lt; 98%</option><option value={95}>Low AVB &lt; 95%</option>
          </select>
          <select value={minimumRecurringMonths} onChange={(e) => setMinimumRecurringMonths(Number(e.target.value) as 2 | 3)} className="px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-slate-200 outline-none">
            <option value={2}>Recurring: 2+ of 3</option><option value={3}>Recurring: 3 of 3</option>
          </select>
        </div>
        <div className="flex gap-2 flex-wrap">
          <div className="relative flex-1 min-w-[260px]"><Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search site, grid, CO, GTL, category..." className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm outline-none focus:border-cyan-500" /></div>
          <button onClick={() => { setSubRegion("__all"); setGroup("all"); setGrid("__all"); setOwner("__all"); setBattery("__all"); setThreshold(98); setMinimumRecurringMonths(2); setSearch(""); }} className="px-3.5 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-sm text-slate-200">Clear Filters</button>
          <ExportButtonComponent data={exportRows} filename="september_recurring_culprit_sites_y26" label={`Export ${filtered.length} Sites`} format="excel" variant="danger" />
        </div>
      </div>

      <div className="bg-slate-800 border border-slate-700 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-700"><h3 className="text-white font-semibold">Recurring Sites Ranked by Regional AVB Hit</h3><p className="text-xs text-slate-500 mt-1">Regional Avg Hit = average of each month's (100 − Site AVB) ÷ active sites in that sub-region. Highest hit is the biggest culprit.</p></div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-900/70"><tr>
              {['#','Site ID','Region','Grid','Category','DG','Battery','Cluster Owner',...history.months.map((m) => m.label),'Low Months','3M Avg','Avg AVB Hit','Hit Share'].map((h) => <th key={h} className="px-3 py-3 text-xs text-slate-400 font-medium text-center whitespace-nowrap">{h}</th>)}
            </tr></thead>
            <tbody>
              {filtered.map((r, i) => <tr key={r.site.siteName} className="border-t border-slate-700/60 hover:bg-slate-700/20">
                <td className="px-3 py-3 text-center text-slate-500">{i + 1}</td>
                <td className="px-3 py-3 font-mono text-cyan-300 font-semibold">{r.site.siteName}</td>
                <td className="px-3 py-3 text-center text-slate-300">{r.site.subRegion}</td>
                <td className="px-3 py-3 text-center text-slate-300">{r.site.grid}</td>
                <td className="px-3 py-3"><CategoryBadge category={r.site.revenueCategory} /></td>
                <td className="px-3 py-3 text-center">{hasDG(r.site) ? <span className="text-amber-300">DG</span> : <span className="text-slate-600">—</span>}</td>
                <td className="px-3 py-3 text-center"><span className={r.batteryType === "Li-ion" ? "text-emerald-400" : r.batteryType === "AGM" ? "text-amber-300" : "text-slate-500"}>{r.batteryType}</span></td>
                <td className="px-3 py-3 text-slate-300 whitespace-nowrap">{r.site.clusterOwner || "—"}</td>
                {history.months.map((m) => { const v = r.monthValues[m.key]; return <td key={m.key} className={`px-3 py-3 text-center font-semibold ${v < threshold ? "text-red-400" : "text-emerald-400"}`}>{v.toFixed(2)}%</td>; })}
                <td className="px-3 py-3 text-center"><span className="px-2 py-1 rounded bg-red-500/10 text-red-300 font-bold">{r.recurringMonths}/3</span></td>
                <td className="px-3 py-3 text-center font-bold text-amber-300">{r.threeMonthAvg.toFixed(2)}%</td>
                <td className="px-3 py-3 text-center font-bold text-red-300">{r.regionalHit.toFixed(4)} pp</td>
                <td className="px-3 py-3 text-center font-semibold text-fuchsia-300">{r.impactShare.toFixed(2)}%</td>
              </tr>)}
              {!filtered.length && <tr><td colSpan={14} className="px-4 py-12 text-center text-slate-500">No recurring sites match the selected filters.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ============================================================
//  SITE QUERY (unchanged)
// ============================================================


function SiteQueryMasterMenu({children,onImported}:{children:React.ReactNode;onImported:()=>void}) {
 const [tab,setTab]=useState("analysis"),[unlocked,setUnlocked]=useState(false),[pin,setPin]=useState(""),[status,setStatus]=useState(""),[busy,setBusy]=useState(false);
 const [rows,setRows]=useState<Record<string,unknown>[]>([]);
 const read=async()=>{const all:Record<string,unknown>[]=[];for(let offset=0;;offset+=1000){const page=await cellAvbGet(CELL_MASTER_TABLE,"*","&order="+encodeURIComponent('"Site ID".asc')+"&limit=1000&offset="+offset);all.push(...page);if(page.length<1000)break;}setRows(all);return all;};
 const run=async(fn:()=>Promise<void>)=>{setBusy(true);setStatus("");try{await fn();}catch(e){setStatus(String(e));}finally{setBusy(false);}};
 const download=()=>run(async()=>{const data=await read();const XLSX=await import("xlsx");const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(data),"Site Master");XLSX.writeFile(wb,"C1_C6_Site_Master.xlsx");setStatus("Exported "+data.length+" sites");});
 const upload=(file:File)=>run(async()=>{const XLSX=await import("xlsx");const wb=XLSX.read(await file.arrayBuffer(),{type:"array"});const data=XLSX.utils.sheet_to_json<Record<string,unknown>>(wb.Sheets[wb.SheetNames[0]],{defval:"",raw:false}).map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k.trim(),String(v??"").trim()])));if(!data.length)throw Error("Empty file");const current=await read();const columns=Object.keys(current[0]||{});const existing=new Map(current.map(r=>[String(r["Site ID"]).trim(),r]));const seen=new Set<string>();let added=0,updated=0,cells=0;const changes:typeof data=[];for(const row of data){const id=row["Site ID"];if(!id||seen.has(id))throw Error("Missing or duplicate Site ID: "+id);seen.add(id);if(columns.some(k=>!(k in row)))throw Error("Missing master column for site "+id);const previous=existing.get(id);if(!previous){added++;changes.push(row);continue;}const diff=columns.filter(k=>String(previous[k]??"").trim()!==row[k]);if(diff.length){updated++;cells+=diff.length;changes.push(row);}}if(!changes.length){setStatus("No changes detected. "+data.length+" records unchanged.");return;}if(!window.confirm("New sites: "+added+" | Updated sites: "+updated+" | Changed cells: "+cells+" | Unchanged: "+(data.length-changes.length)+". Apply changes?"))return;const env=import.meta.env;const session=JSON.parse(sessionStorage.getItem("cell_avb_supabase_session")||"{}");if(!session.access_token)throw Error("Supabase login required");const response=await fetch(String(env.VITE_SUPABASE_URL).replace(/\/$/,"")+"/rest/v1/rpc/import_cell_avb_site_master",{method:"POST",headers:{apikey:String(env.VITE_SUPABASE_PUBLISHABLE_KEY||env.VITE_SUPABASE_ANON_KEY),Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},body:JSON.stringify({p_rows:changes})});if(!response.ok)throw Error(await response.text());const saved=await response.json();const verified=await read();const byId=new Map(verified.map(r=>[String(r["Site ID"]).trim(),r]));const failed=changes.filter(r=>columns.some(k=>String(byId.get(r["Site ID"])?.[k]??"").trim()!==r[k]));if(failed.length)throw Error("Verification failed for "+failed.length+" sites");setStatus("Verified "+saved+" sites; "+cells+" changed cells; "+added+" new sites.");onImported();});
 return <><div className="flex gap-3 mb-4">{["analysis","master"].map(t=><button key={t} onClick={()=>setTab(t)} className={"rounded-lg px-4 py-2 font-bold "+(tab===t?"bg-emerald-700 text-white":"bg-slate-100 text-slate-800")}>{t==="analysis"?"Site Analysis":"Site Master"}</button>)}</div>{tab==="analysis"?children:<section className="rounded-xl bg-white text-slate-800 p-5 space-y-4"><h2 className="text-xl font-bold">Site Master Management · C1 & C6</h2>{!unlocked?<form onSubmit={e=>{e.preventDefault();if(pin==="!@%^ifi"){setUnlocked(true);setPin("");void run(async()=>{await read();});}else{setStatus("Incorrect upload password");setPin("");}}}><input type="password" value={pin} onChange={e=>setPin(e.target.value)} placeholder="Existing upload password" className="border rounded p-2"/><button className="ml-2 bg-emerald-700 text-white rounded p-2">Unlock</button></form>:<><div className="flex flex-wrap gap-4">{["Total Sites","Operational","Non-Operational","Non DG"].map(k=><div key={k} className="border rounded p-4"><div>{k}</div><strong className="text-2xl">{k==="Total Sites"?rows.length:rows.filter(r=>r["DG Status"]===k).length}</strong></div>)}</div><div className="flex gap-3"><button disabled={busy} onClick={download} className="bg-blue-700 text-white rounded p-3">Export Master</button><label className="bg-emerald-700 text-white rounded p-3">Import Master<input type="file" accept=".xlsx,.xls,.csv" disabled={busy} className="block" onChange={e=>{const f=e.target.files?.[0];if(f)void upload(f);e.target.value="";}}/></label></div><div className="overflow-auto max-h-96"><table className="w-full text-sm"><thead><tr>{["Site ID","Sub-Region","Grid","Revenue Category","DG Status"].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={String(r["Site ID"])}>{["Site ID","Sub-Region","Grid","Revenue Category","DG Status"].map(k=><td key={k} className="p-2 border-b text-center">{String(r[k]??"")}</td>)}</tr>)}</tbody></table></div></> }<p role="status">{busy?"Working…":status}</p></section>}</>;
}

function SiteQuery({ sites, historyData = null, rawData = null }: { sites: SiteData[]; historyData?: SheetPayload | null; rawData?: SheetPayload | null }) {
  const [search, setSearch] = useState("");
  const [selectedSite, setSelectedSite] = useState<SiteData | null>(null);

  const searchResults = useMemo(() => {
    if (!search.trim()) return [];
    const q = search.toLowerCase();
    return sites
      .filter((s) =>
        s.siteName?.toLowerCase().includes(q) ||
        s.grid?.toLowerCase().includes(q) ||
        s.subRegion?.toLowerCase().includes(q) ||
        s.clusterOwner?.toLowerCase().includes(q) ||
        s.revenueCategory?.toLowerCase().includes(q)
      )
      .slice(0, 20);
  }, [search, sites]);

  const handleSelect = (site: SiteData) => {
    setSelectedSite(site);
    setSearch(site.siteName);
  };

  const clearSearch = () => {
    setSearch("");
    setSelectedSite(null);
  };

  // Live site-level rolling history: October CA, November CA and daily LS from Supabase.
  const [liveSiteDaily, setLiveSiteDaily] = useState<Array<{ report_date: string; ca_pct: number | null; ls_hours: number | null }> | null>(null);
  const [liveSiteDailyError, setLiveSiteDailyError] = useState("");
  useEffect(() => {
    if (!selectedSite?.siteName) { setLiveSiteDaily(null); setLiveSiteDailyError(""); return; }
    let cancelled = false;
    setLiveSiteDaily(null);
    setLiveSiteDailyError("");
    const load = async () => {
      try {
        const env = (import.meta as any).env || {};
        const base = String(env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
        const key = String(env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || "");
        const sessionRaw = sessionStorage.getItem("cell_avb_supabase_session");
        const session = sessionRaw ? JSON.parse(sessionRaw) : null;
        if (!base || !key || !session?.access_token) throw new Error("Supabase session required");
        const url = base + "/rest/v1/cell_avb_site_daily_rolling?select=report_date,ca_pct,ls_hours&site_id=eq." + encodeURIComponent(selectedSite.siteName) + "&order=report_date.desc&limit=30";
        const response = await fetch(url, { headers: { apikey: key, Authorization: "Bearer " + session.access_token }, cache: "no-store" });
        if (!response.ok) throw new Error("Supabase daily history HTTP " + response.status);
        const data = await response.json();
        if (!cancelled) setLiveSiteDaily(Array.isArray(data) ? data : []);
      } catch (error) { if (!cancelled) setLiveSiteDailyError(error instanceof Error ? error.message : "Unable to load live daily history"); }
    };
    void load();
    return () => { cancelled = true; };
  }, [selectedSite?.siteName]);

  // Always show 30 calendar days ending on the latest available Supabase date.
  // Null readings stay null; they are never represented as zero.
  const chartData = useMemo(() => {
    if (!selectedSite) return [];
    if (liveSiteDaily !== null && liveSiteDaily.length > 0) {
      const byDate = new Map(liveSiteDaily.map(row => [row.report_date, row]));
      const latest = liveSiteDaily[0].report_date;
      const end = new Date(latest + "T00:00:00Z");
      return Array.from({ length: 30 }, (_, i) => {
        const d = new Date(end.getTime() - (29 - i) * 86400000);
        const iso = d.toISOString().slice(0, 10);
        const row = byDate.get(iso);
        const ca = row?.ca_pct == null ? null : Number(row.ca_pct);
        const ls = row?.ls_hours == null ? null : Number(row.ls_hours);
        return { date: iso, ca: ca !== null && Number.isFinite(ca) ? ca : null, ls: ls !== null && Number.isFinite(ls) ? ls : null, target: 98 };
      });
    }
    const avb = selectedSite.dailyData || {};
    const ls = selectedSite.dailyLs || {};
    const keys = Array.from(new Set([...Object.keys(avb), ...Object.keys(ls)]));
    const toTimestamp = (key: string) => {
      const normalized = normalizeDailyDateKey(key);
      if (!normalized) return Number.NaN;
      const [day, month, year] = normalized.split("-");
      const months: Record<string, number> = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
      return Date.UTC(2000 + Number(year), months[month], Number(day));
    };
    return keys.filter(k => Number.isFinite(toTimestamp(k))).sort((x,y) => toTimestamp(x)-toTimestamp(y)).slice(-30).map(date => {
      const ca = avb[date] == null ? null : Number(avb[date]);
      const lv = ls[date] == null ? null : Number(ls[date]);
      return { date, ca: ca !== null && Number.isFinite(ca) ? ca : null, ls: lv !== null && Number.isFinite(lv) ? lv : null, target: 98 };
    });
  }, [selectedSite, liveSiteDaily]);

  const siteDailySummary = useMemo(() => {
    const caDays = chartData.filter(d => d.ca !== null);
    const lsDays = chartData.filter(d => d.ls !== null);
    const latestCA = caDays.length ? caDays[caDays.length - 1] : null;
    const latestLS = lsDays.length ? lsDays[lsDays.length - 1] : null;
    const averageCA = caDays.length ? caDays.reduce((sum, d) => sum + (d.ca ?? 0), 0) / caDays.length : null;
    const averageLS = lsDays.length ? lsDays.reduce((sum, d) => sum + (d.ls ?? 0), 0) / lsDays.length : null;
    return { averageCA, latestCA, averageLS, latestLS, below98: caDays.filter(d => (d.ca ?? 100) < 98).length, below95: caDays.filter(d => (d.ca ?? 100) < 95).length, reportingDays: caDays.length, lsDays: lsDays.length };
  }, [chartData]);

  const dailyExport = useMemo(() => chartData.map(d => ({ Date: d.date, "AVB %": d.ca === null ? "" : d.ca.toFixed(2), "Load Shedding (hrs)": d.ls === null ? "" : d.ls.toFixed(2) })), [chartData]);


  // October technology-wise Cell AVB from Supabase CA.
  // TCH = 2G, Cell_U / U Cell = 3G, Cell_EU / EU Cell / LTE = 4G.
  const technologyWiseAvb = useMemo(() => {
    if (!selectedSite) return null;

    const normalizeHeader = (value: any) =>
      String(value ?? "")
        .trim()
        .toLowerCase()
        .replace(/[’‘`]/g, "'")
        .replace(/[^a-z0-9]+/g, "");

    const parseTechValue = (value: any) => {
      if (value === null || value === undefined || value === "") return 0;

      const raw = String(value)
        .replace(/%/g, "")
        .replace(/,/g, "")
        .trim();

      const n = Number.parseFloat(raw);
      if (!Number.isFinite(n) || n <= 0) return 0;

      // Google Sheets can return percentages either as 92.68 or 0.9268.
      return n > 0 && n <= 1 ? n * 100 : n;
    };

    const normalizeSiteId = (value: any) =>
      String(value ?? "")
        .trim()
        .toLowerCase()
        .replace(/\.0+$/, "");

    const selectedId = normalizeSiteId(selectedSite.siteName);
    const rows = (rawData?.rows || []) as Record<string, any>[];

    // Find the selected site's original Sheet1 row.
    const row =
      rows.find((r) => {
        for (const [key, value] of Object.entries(r)) {
          const nk = normalizeHeader(key);

          if (
            [
              "siteid",
              "site",
              "sitecode",
              "sitename",
              "siteidname",
              "btsid",
            ].includes(nk) &&
            normalizeSiteId(value) === selectedId
          ) {
            return true;
          }
        }
        return false;
      }) ||
      rows.find((r) =>
        Object.values(r).some((value) => normalizeSiteId(value) === selectedId)
      );

    const entries = row ? Object.entries(row) : [];

    const monthTokens = [
      "oct26",
      "october26",
      "oct2026",
      "october2026",
      "2026oct",
      "2026october",
    ];

    const isOctoberHeader = (header: string) =>
      monthTokens.some((token) => header.includes(token));

    const is2GHeader = (header: string) =>
      header === "tch" ||
      header.includes("tch") ||
      header.includes("2g") ||
      header.includes("gsm");

    const is3GHeader = (header: string) =>
      (
        header.includes("cellu") ||
        header.includes("ucell") ||
        header.includes("3g") ||
        header.includes("umts") ||
        header.includes("wcdma")
      ) &&
      !header.includes("celleu") &&
      !header.includes("eucell");

    const is4GHeader = (header: string) =>
      header.includes("celleu") ||
      header.includes("eucell") ||
      header.includes("4g") ||
      header.includes("lte");

    const findValue = (
      matcher: (header: string) => boolean,
      octoberOnly: boolean
    ) => {
      for (const [key, value] of entries) {
        const nk = normalizeHeader(key);
        if (octoberOnly && !isOctoberHeader(nk)) continue;
        if (!matcher(nk)) continue;

        const parsed = parseTechValue(value);
        if (parsed > 0) return parsed;
      }
      return 0;
    };

    // 1) Prefer explicitly month-labelled October columns.
    // 2) Then use generic technology columns in October Sheet1.
    let g2 =
      findValue(is2GHeader, true) ||
      findValue(is2GHeader, false) ||
      Number(selectedSite.ca2G || 0);

    let g3 =
      findValue(is3GHeader, true) ||
      findValue(is3GHeader, false) ||
      Number(selectedSite.ca3G || 0);

    let g4 =
      findValue(is4GHeader, true) ||
      findValue(is4GHeader, false) ||
      Number(selectedSite.ca4G || 0);

    /*
     * Final fallback for Sheet1 layouts where technology headers are altered
     * by the Google Sheets parser. TCH, Cell_U and Cell_EU are expected as
     * neighbouring technology fields. Starting from the detected TCH column,
     * collect the next two valid percentage-like values (0 < value <= 100).
     */
    if (row && g2 > 0 && (g3 <= 0 || g4 <= 0)) {
      const tchIndex = entries.findIndex(([key]) =>
        is2GHeader(normalizeHeader(key))
      );

      if (tchIndex >= 0) {
        const followingValues: number[] = [];

        for (
          let i = tchIndex + 1;
          i < entries.length && i <= tchIndex + 8;
          i++
        ) {
          const [key, rawValue] = entries[i];
          const nk = normalizeHeader(key);

          // Do not use obvious metadata/date/load-shedding fields.
          if (
            nk.includes("site") ||
            nk.includes("grid") ||
            nk.includes("region") ||
            nk.includes("category") ||
            nk.includes("revenue") ||
            nk.includes("owner") ||
            nk.includes("gtl") ||
            nk.includes("cluster") ||
            nk.includes("date") ||
            nk.includes("ls") ||
            nk.includes("loadshedding")
          ) {
            continue;
          }

          const value = parseTechValue(rawValue);
          if (value > 0 && value <= 100) {
            followingValues.push(value);
          }

          if (followingValues.length >= 2) break;
        }

        if (g3 <= 0 && followingValues.length >= 1) {
          g3 = followingValues[0];
        }

        if (g4 <= 0 && followingValues.length >= 2) {
          g4 = followingValues[1];
        }
      }
    }

    const makeGap = (
      aLabel: string,
      a: number,
      bLabel: string,
      b: number
    ) => {
      if (!(a > 0) || !(b > 0)) {
        return {
          pair: `${aLabel}–${bLabel}`,
          gap: 0,
          lower: "—",
          available: false,
        };
      }

      return {
        pair: `${aLabel}–${bLabel}`,
        gap: Math.abs(a - b),
        lower: a === b ? "Equal" : a < b ? aLabel : bLabel,
        available: true,
      };
    };

    return {
      month: "Oct'26",
      g2,
      g3,
      g4,
      gaps: [
        makeGap("2G", g2, "3G", g3),
        makeGap("2G", g2, "4G", g4),
        makeGap("3G", g3, "4G", g4),
      ],
    };
  }, [selectedSite, rawData]);

  function TechnologyWiseSection({ data }: { data: NonNullable<typeof technologyWiseAvb> }) {
    const techCards = [
      { tech: "2G", source: "TCH", value: data.g2 },
      { tech: "3G", source: "Cell_U", value: data.g3 },
      { tech: "4G", source: "Cell_EU", value: data.g4 },
    ];

    return (
      <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
        <div className="flex items-start justify-between gap-3 flex-wrap mb-4">
          <div>
            <h3 className="text-white font-semibold text-sm">Technology-wise Cell AVB — {data.month}</h3>
            <p className="text-xs text-slate-500 mt-1">Source: Supabase October CA · TCH = 2G · Utran = 3G · Eutran = 4G</p>
          </div>
          <span className="text-[10px] px-2 py-1 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/20">Telco Diagnostic View</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
          {techCards.map((item) => (
            <div key={item.tech} className="bg-slate-900/55 rounded-lg p-4 border border-slate-700/60">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs text-slate-400 font-medium">{item.tech} Cell AVB</span>
                <span className="text-[10px] text-slate-500">{item.source}</span>
              </div>
              <div className={`text-2xl font-bold ${item.value > 0 ? item.value >= 95 ? "text-emerald-400" : "text-red-400" : "text-slate-600"}`}>
                {item.value > 0 ? `${item.value.toFixed(2)}%` : "—"}
              </div>
            </div>
          ))}
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-700/70">
          <table className="w-full text-sm">
            <thead className="bg-slate-900/70">
              <tr>
                <th className="text-left px-4 py-2.5 text-xs text-slate-400 font-medium">Technology Comparison</th>
                <th className="text-center px-4 py-2.5 text-xs text-slate-400 font-medium">AVB Difference</th>
                <th className="text-center px-4 py-2.5 text-xs text-slate-400 font-medium">Lower Technology</th>
              </tr>
            </thead>
            <tbody>
              {data.gaps.map((g) => (
                <tr key={g.pair} className="border-t border-slate-700/60">
                  <td className="px-4 py-3 text-slate-200 font-medium">{g.pair}</td>
                  <td className="px-4 py-3 text-center font-bold text-amber-300">{g.available ? `${g.gap.toFixed(2)} pp` : "—"}</td>
                  <td className="px-4 py-3 text-center">
                    <span className={`text-xs px-2 py-1 rounded ${g.lower === "Equal" ? "bg-emerald-500/10 text-emerald-400" : g.available ? "bg-red-500/10 text-red-300" : "text-slate-600"}`}>
                      {g.lower}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-emerald-100/60 mt-3">Difference is shown in percentage points (pp). A comparatively lower RAT can be used as a quick indicator for technology-specific investigation.</p>
      </div>
    );
  }

  // Cell Avb history (September workbook) — Year 2026 only.
  // Supports both common sheet layouts:
  // 1) Wide: one row per site with date/month columns (e.g. 1-Jan-26, Jan-26).
  // 2) Long: Site ID + Date + Cell AVB columns.
  const year26History = useMemo(() => {
    if (!selectedSite || !historyData?.rows?.length) return [] as { date: string; timestamp: number; ca: number }[];

    const normalizeKey = (v: any) => String(v ?? "").trim().toLowerCase().replace(/[_\s]+/g, " ");
    const siteId = String(selectedSite.siteName ?? "").trim().toLowerCase();

    const getValue = (row: Record<string, any>, aliases: string[]) => {
      const wanted = new Set(aliases.map(normalizeKey));
      for (const [key, value] of Object.entries(row)) {
        if (wanted.has(normalizeKey(key))) return value;
      }
      return undefined;
    };

    const parseCa = (value: any) => {
      if (value === null || value === undefined || value === "") return 0;
      const cleaned = String(value).replace(/%/g, "").replace(/,/g, "").trim();
      const n = Number.parseFloat(cleaned);
      return Number.isFinite(n) && n > 0 ? n : 0;
    };

    const parseHistoryDate = (raw: any): Date | null => {
      if (raw === null || raw === undefined) return null;
      const original = String(raw).trim();
      if (!original) return null;

      // The actual "Cell Avb history" headers are month labels such as:
      // Jan'26 Cell_A, FEB'26 Cell_A, MAR'26 Cell_A, APRIL'26 Cell_A, etc.
      // Strip the KPI suffix first, then parse the remaining month/date label.
      const text = original
        .replace(/\s+(?:cell[_\s-]*a(?:vb)?|cell\s+availability|avb)(?:\s*%?)?.*$/i, "")
        .trim();

      const monthMap: Record<string, number> = {
        jan: 0, january: 0,
        feb: 1, february: 1,
        mar: 2, march: 2,
        apr: 3, april: 3,
        may: 4,
        jun: 5, june: 5,
        jul: 6, july: 6,
        aug: 7, august: 7,
        sep: 8, sept: 8, september: 8,
        oct: 9, october: 9,
        nov: 10, november: 10,
        dec: 11, december: 11,
      };

      // Daily headers: 1-Sep-26 / 01-September-2026
      let m = text.match(/^(\d{1,2})[-\/\s]([A-Za-z]{3,9})[-\/\s']?(\d{2}|\d{4})$/i);
      if (m) {
        const month = monthMap[m[2].toLowerCase()];
        const year = Number(m[3].length === 2 ? `20${m[3]}` : m[3]);
        if (month !== undefined) return new Date(year, month, Number(m[1]));
      }

      // Monthly headers: Jan'26 / FEB'26 / APRIL'26 / Sep-26 / September 2026
      m = text.match(/^([A-Za-z]{3,9})\s*[-\/\s']?\s*(\d{2}|\d{4})$/i);
      if (m) {
        const month = monthMap[m[1].toLowerCase()];
        const year = Number(m[2].length === 2 ? `20${m[2]}` : m[2]);
        if (month !== undefined) return new Date(year, month, 1);
      }

      // ISO / browser-parseable date fallback.
      const parsed = new Date(text);
      return Number.isNaN(parsed.getTime()) ? null : parsed;
    };

    const result = new Map<number, { date: string; timestamp: number; ca: number }>();
    const rows = historyData.rows as Record<string, any>[];

    for (const row of rows) {
      const rowSite = getValue(row, ["Site ID", "SiteID", "Site Id", "Site", "Site Code", "Site Name"]);
      if (String(rowSite ?? "").trim().toLowerCase() !== siteId) continue;

      // Long-format row first.
      const dateValue = getValue(row, ["Date", "AVB Date", "Cell AVB Date", "Report Date", "Day", "Month"]);
      const caValue = getValue(row, ["Cell Avb", "Cell AVB", "Cell AVB %", "AVB", "AVB %", "Cell Availability", "Cell Availability %"]);
      const rowDate = parseHistoryDate(dateValue);
      const rowCa = parseCa(caValue);
      if (rowDate && rowDate.getFullYear() === 2026 && rowCa > 0) {
        const ts = rowDate.getTime();
        result.set(ts, { date: String(dateValue).trim(), timestamp: ts, ca: rowCa });
      }

      // Wide-format date/month columns.
      for (const [key, value] of Object.entries(row)) {
        const d = parseHistoryDate(key);
        if (!d || d.getFullYear() !== 2026) continue;
        const ca = parseCa(value);
        if (ca <= 0) continue;
        const ts = d.getTime();
        result.set(ts, { date: key.trim(), timestamp: ts, ca });
      }
    }

    return Array.from(result.values()).sort((a, b) => a.timestamp - b.timestamp);
  }, [selectedSite, historyData]);

  const historyExport = useMemo(() =>
    year26History.map((d) => ({ Date: d.date, "Cell AVB %": d.ca.toFixed(2) })),
    [year26History]
  );

  function Year26HistoryTable({ data, siteName }: { data: { date: string; timestamp: number; ca: number }[]; siteName: string }) {
    if (!data.length) {
      return (
        <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
          <h3 className="text-white font-semibold text-sm mb-2">{siteName} — Year 2026 Cell AVB History</h3>
          <div className="flex items-center justify-center h-32 text-slate-500 text-sm">
            No Year 2026 Cell AVB history available for this site
          </div>
        </div>
      );
    }

    const avg = data.reduce((sum, d) => sum + d.ca, 0) / data.length;
    const min = Math.min(...data.map(d => d.ca));
    const max = Math.max(...data.map(d => d.ca));
    const latest = data[data.length - 1];

    const monthLabel = (item: { date: string; timestamp: number }) => {
      const d = new Date(item.timestamp);
      if (Number.isNaN(d.getTime())) return item.date;
      return `${d.toLocaleString("default", { month: "short" })}-${String(d.getFullYear()).slice(-2)}`;
    };

    const tableRows = data.map((item, index) => {
      const previous = index > 0 ? data[index - 1].ca : null;
      const change = previous !== null ? item.ca - previous : null;
      return { ...item, label: monthLabel(item), change };
    });

    return (
      <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
          <div>
            <h3 className="text-white font-semibold text-sm">{siteName} — Year 2026 Cell AVB History</h3>
            <p className="text-xs text-slate-500 mt-1">Source: Active month → Cell Avb history · Table view</p>
          </div>
          {historyExport.length > 0 && (
            <ExportButton
              data={historyExport}
              filename={`site_${siteName}_2026_cell_avb_history`}
              sheetName="2026 Cell AVB History"
              label="Export 2026 History"
            />
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
          <div className="bg-slate-900/50 rounded-lg p-2.5 border border-slate-700/50">
            <p className="text-[10px] text-slate-500 uppercase tracking-wide">2026 Avg</p>
            <p className="text-sm font-bold text-cyan-300">{avg.toFixed(2)}%</p>
          </div>
          <div className="bg-slate-900/50 rounded-lg p-2.5 border border-slate-700/50">
            <p className="text-[10px] text-slate-500 uppercase tracking-wide">Minimum</p>
            <p className="text-sm font-bold text-red-400">{min.toFixed(2)}%</p>
          </div>
          <div className="bg-slate-900/50 rounded-lg p-2.5 border border-slate-700/50">
            <p className="text-[10px] text-slate-500 uppercase tracking-wide">Maximum</p>
            <p className="text-sm font-bold text-emerald-400">{max.toFixed(2)}%</p>
          </div>
          <div className="bg-slate-900/50 rounded-lg p-2.5 border border-slate-700/50">
            <p className="text-[10px] text-slate-500 uppercase tracking-wide">Latest ({monthLabel(latest)})</p>
            <p className={`text-sm font-bold ${latest.ca >= 95 ? "text-emerald-400" : "text-red-400"}`}>{latest.ca.toFixed(2)}%</p>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-700/70">
          <table className="w-full text-sm">
            <thead className="bg-slate-900/70">
              <tr>
                <th className="text-left px-4 py-2.5 text-xs text-slate-400 font-medium">Month</th>
                <th className="text-center px-4 py-2.5 text-xs text-slate-400 font-medium">Cell AVB</th>
                <th className="text-center px-4 py-2.5 text-xs text-slate-400 font-medium">Vs Previous Month</th>
              </tr>
            </thead>
            <tbody>
              {tableRows.map((row, index) => (
                <tr key={`${row.timestamp}-${index}`} className="border-t border-slate-700/60 hover:bg-slate-700/20">
                  <td className="px-4 py-3 text-slate-200 font-medium">{row.label}</td>
                  <td className="px-4 py-3 text-center">
                    <span className={`font-bold ${row.ca >= 95 ? "text-emerald-400" : "text-red-400"}`}>{row.ca.toFixed(2)}%</span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    {row.change === null ? (
                      <span className="text-slate-600">—</span>
                    ) : (
                      <span className={`font-medium ${row.change > 0 ? "text-emerald-400" : row.change < 0 ? "text-red-400" : "text-slate-400"}`}>
                        {row.change > 0 ? "+" : ""}{row.change.toFixed(2)} pp
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  function ComboChart({ data, title }: { data: any[]; title: string }) {
    if (!data || data.length === 0) {
      return (
        <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
          <h3 className="text-white font-semibold text-sm mb-2">{title}</h3>
          <div className="flex items-center justify-center h-64 text-slate-500">
            No daily data available for this site
          </div>
        </div>
      );
    }

    const validData = data.filter(d => d.ca > 0);
    const avgCA = validData.length > 0 ? validData.reduce((s, d) => s + d.ca, 0) / validData.length : 0;
    const minCA = validData.length > 0 ? Math.min(...validData.map(d => d.ca)) : 0;
    const maxCA = validData.length > 0 ? Math.max(...validData.map(d => d.ca)) : 0;
    const daysBelow95 = data.filter(d => d.ca < 95).length;

    // CA linear trend across the available daily values.
    // This adds one clear trend line over the CA bars and a simple
    // Increasing / Decreasing / Stable status in the chart header.
    const caTrendInfo = (() => {
      const points = data
        .map((d, index) => ({ index, ca: Number(d.ca) }))
        .filter((p) => Number.isFinite(p.ca) && p.ca > 0);

      if (points.length < 2) {
        return {
          direction: "Stable" as const,
          slope: 0,
          data: data.map((d) => ({ ...d, caTrend: Number(d.ca) || 0 })),
        };
      }

      const n = points.length;
      const sumX = points.reduce((s, p) => s + p.index, 0);
      const sumY = points.reduce((s, p) => s + p.ca, 0);
      const sumXY = points.reduce((s, p) => s + p.index * p.ca, 0);
      const sumXX = points.reduce((s, p) => s + p.index * p.index, 0);
      const denominator = n * sumXX - sumX * sumX;
      const slope = denominator !== 0 ? (n * sumXY - sumX * sumY) / denominator : 0;
      const intercept = (sumY - slope * sumX) / n;

      // Keep very small movement from being shown as a meaningful trend.
      const direction =
        slope > 0.03 ? "Increasing" :
        slope < -0.03 ? "Decreasing" :
        "Stable";

      return {
        direction,
        slope,
        data: data.map((d, index) => ({
          ...d,
          caTrend: Math.max(0, Math.min(100, intercept + slope * index)),
        })),
      };
    })();

    const chartDataWithTrend = caTrendInfo.data;

    const formatXAxis = (tick: string) => {
      const d = new Date(tick);
      if (isNaN(d.getTime())) return tick;
      const day = d.getDate();
      const month = d.toLocaleString('default', { month: 'short' });
      return `${day} ${month}`;
    };

    return (
      <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
          <h3 className="text-white font-semibold text-sm">{title}</h3>
          <div className="flex items-center gap-4 text-xs flex-wrap">
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-cyan-500" />
              <span className="text-slate-400">CA % (Bar)</span>
            </span>
            <span
              className={`px-2.5 py-1 rounded-full font-semibold border ${
                caTrendInfo.direction === "Increasing"
                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                  : caTrendInfo.direction === "Decreasing"
                  ? "bg-red-500/10 text-red-400 border-red-500/30"
                  : "bg-slate-700/50 text-slate-300 border-slate-600"
              }`}
            >
              CA Trend: {caTrendInfo.direction === "Increasing" ? "↗ Increasing" : caTrendInfo.direction === "Decreasing" ? "↘ Decreasing" : "→ Stable"}
            </span>
          </div>
        </div>

        <ResponsiveContainer width="100%" height={300}>
          <ComposedChart data={chartDataWithTrend} margin={{ top: 24, right: 10, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="caGreenGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#16a34a" />
                <stop offset="100%" stopColor="#86efac" />
              </linearGradient>
              <linearGradient id="caPurpleGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#7c3aed" />
                <stop offset="100%" stopColor="#d8b4fe" />
              </linearGradient>
              <linearGradient id="caRedGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#ef4444" />
                <stop offset="100%" stopColor="#fca5a5" />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
            <XAxis
              dataKey="date"
              stroke="#64748b"
              fontSize={10}
              tick={{ fill: '#64748b' }}
              tickFormatter={formatXAxis}
              interval={Math.floor(data.length / 15)}
            />
            <YAxis
              yAxisId="left"
              stroke="#06b6d4"
              fontSize={10}
              domain={[0, 100]}
              tick={{ fill: '#06b6d4' }}
              label={{ value: 'CA %', angle: -90, position: 'insideLeft', fill: '#06b6d4', fontSize: 10 }}
            />
<Tooltip
              contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #334155', borderRadius: '8px' }}
              labelStyle={{ color: '#f1f5f9' }}
              itemStyle={{ color: '#94a3b8' }}
              formatter={(value: any, name: any) => {
                const nameStr = name as string;
                if (nameStr === 'CA %') return `${(value as number).toFixed(2)}%`;
                if (nameStr === 'CA Trend') return [`${(value as number).toFixed(2)}%`, 'CA Trend'];
                return value;
              }}
              labelFormatter={(label) => {
                const d = new Date(label);
                return isNaN(d.getTime()) ? label : d.toLocaleDateString();
              }}
            />
<Bar
              yAxisId="left"
              dataKey="ca"
              name="CA %"
              fill="#06b6d4"
              radius={[4, 4, 0, 0]}
              barSize={24}
            >
              {chartDataWithTrend.map((entry, index) => (
                <Cell
                  key={`ca-cell-${index}`}
                  fill={
                    Number(entry.ca) > 99
                      ? "url(#caGreenGradient)"
                      : Number(entry.ca) > 98
                      ? "url(#caPurpleGradient)"
                      : "url(#caRedGradient)"
                  }
                />
              ))}
              {/* CA label only — outside the bar end, always exactly 2 decimals. */}
              <LabelList
                dataKey="ca"
                content={(props: any) => {
                  const { x, y, width, value } = props;
                  const caValue = Number(value);
                  if (!Number.isFinite(caValue) || caValue <= 0) return null;

                  return (
                    <text
                      x={Number(x) + Number(width) / 2}
                      y={Math.max(14, Number(y) - 8)}
                      textAnchor="middle"
                      dominantBaseline="auto"
                      fill="#0f172a"
                      fontSize={11}
                      fontWeight={800}
                    >
                      {caValue.toFixed(2)}%
                    </text>
                  );
                }}
              />
            </Bar>
            <Line
              yAxisId="left"
              type="linear"
              dataKey="caTrend"
              name="CA Trend"
              stroke="#8b5cf6"
              strokeWidth={3}
              strokeDasharray="7 5"
              dot={false}
              activeDot={false}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>

        <div className="flex items-center justify-center gap-4 mt-3 text-xs flex-wrap">
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-gradient-to-b from-green-600 to-green-300" />
            <span className="text-slate-400">CA &gt; 99%</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-gradient-to-b from-violet-600 to-violet-300" />
            <span className="text-slate-400">CA &gt; 98%</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-gradient-to-b from-red-500 to-red-300" />
            <span className="text-slate-400">CA ≤ 98%</span>
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
          <div className="bg-slate-900/50 rounded-lg p-2.5 border border-slate-700/50">
            <p className="text-[10px] text-slate-500 uppercase tracking-wide">Avg CA</p>
            <p className={`text-sm font-bold ${avgCA >= 95 ? "text-emerald-400" : "text-red-400"}`}>
              {avgCA.toFixed(2)}%
            </p>
          </div>
          <div className="bg-slate-900/50 rounded-lg p-2.5 border border-slate-700/50">
            <p className="text-[10px] text-slate-500 uppercase tracking-wide">Min CA</p>
            <p className="text-sm font-bold text-red-400">{minCA.toFixed(2)}%</p>
          </div>
          <div className="bg-slate-900/50 rounded-lg p-2.5 border border-slate-700/50">
            <p className="text-[10px] text-slate-500 uppercase tracking-wide">Max CA</p>
            <p className="text-sm font-bold text-emerald-400">{maxCA.toFixed(2)}%</p>
          </div>
          <div className="bg-slate-900/50 rounded-lg p-2.5 border border-slate-700/50">
            <p className="text-[10px] text-slate-500 uppercase tracking-wide">Days Below 95%</p>
            <p className="text-sm font-bold text-red-400">{daysBelow95}</p>
          </div>
        </div>
      </div>
    );
  }

  // Sheet1 column J: OMO ID. Match by Site ID (column A), not row position.
  const omoIdBySite = useMemo(() => {
    const normalize = (value: unknown) => String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
    const lookup = (row: Record<string, any>, aliases: string[]) => {
      const names = new Set(aliases.map(normalize));
      const pair = Object.entries(row).find(([key]) => names.has(normalize(key)));
      return pair?.[1];
    };
    const result = new Map<string, string>();
    for (const row of (rawData?.rows ?? []) as Record<string, any>[]) {
      const id = String(lookup(row, ["Site ID", "SiteID", "Site", "Site Name", "BTS ID"]) ?? "").trim().replace(/\.0+$/, "");
      const omo = String(lookup(row, ["OMO ID", "OMO_ID", "OMOID"]) ?? "").trim();
      if (id && omo) result.set(id, omo);
    }
    return result;
  }, [rawData]);

  function SiteInfoCard({ site }: { site: SiteData }) {
    const [expanded, setExpanded] = useState(false);
    const mainFields = [
      { label: "Site ID", value: site.siteName, icon: <Radio className="w-3.5 h-3.5" /> },
      { label: "Revenue Category", value: site.revenueCategory, icon: <TrendingUp className="w-3.5 h-3.5" /> },
      { label: "Group", value: PGS_GROUP.includes(site.revenueCategory) ? "PGS" : "SB" },
      { label: "Current CA", value: site.currentAvb > 0 ? `${site.currentAvb.toFixed(2)}%` : "—", icon: <Activity className="w-3.5 h-3.5" /> },
      { label: "Monthly AVB", value: site.monthlyAvb ? `${site.monthlyAvb.toFixed(2)}%` : "—" },
      { label: "Sub-Region", value: site.subRegion, icon: <MapPin className="w-3.5 h-3.5" /> },
      { label: "Grid", value: site.grid },
      { label: "Terrain", value: site.terrain, icon: <MapPin className="w-3.5 h-3.5" /> },
      { label: "Technology", value: site.technology, icon: <Network className="w-3.5 h-3.5" /> },
      { label: "Sharing Status", value: site.sharingStatus, icon: <Share2 className="w-3.5 h-3.5" /> },
      { label: "OMO ID", value: omoIdBySite.get(String(site.siteName ?? "").trim().replace(/\.0+$/, "")) || "—" },
      { label: "Indoor / Outdoor", value: site.indoorOutdoor, icon: <Building2 className="w-3.5 h-3.5" /> },
      { label: "DG Status", value: site.dgInstalled, icon: <Fuel className="w-3.5 h-3.5" /> },
      { label: "DG Rating", value: site.dgRating || "—" },
      { label: "Li-ion Installed", value: site.liIonInstalled, icon: <Battery className="w-3.5 h-3.5" /> },
      { label: "Li-ion Capacity", value: site.liIonCapacity ? `${site.liIonCapacity} Ah` : "—" },
    ];
    const expandedFields = [
      { label: "AGM/LION", value: site.agmBb || "—" },
      { label: "BB Status", value: site.bbStatus || "—" },
      { label: "Below Base", value: site.belowBase || "—" },
      { label: "HUB/Single", value: site.hubSingle || "—" },
      { label: "Dependent Sites", value: site.dependentSites || "—" },
      { label: "Cluster Owner", value: site.clusterOwner || "—", icon: <Users className="w-3.5 h-3.5" /> },
      { label: "MS GTL", value: site.msGtl || "—", icon: <Users className="w-3.5 h-3.5" /> },
      { label: "Zone Lead", value: site.zongLead || "—", icon: <Users className="w-3.5 h-3.5" /> },
      { label: "Chronic", value: site.chronic || "—" },
      { label: "DG Chronic", value: site.dgChronic || "—" },
      { label: "Li-ion Chronic", value: site.liIonChronic || "—" },
      { label: "Target", value: site.target ? `${site.target}%` : "—" },
      { label: "City", value: site.city || "—" },
      { label: "Latitude", value: site.latitude || "—" },
      { label: "Longitude", value: site.longitude || "—" },
    ];
    const isHealthy = site.currentAvb >= 95;
    return (
      <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-cyan-400" />
            <h3 className="text-white font-semibold text-sm">Site Information</h3>
            <span className={`text-[10px] px-2 py-0.5 rounded ${isHealthy ? "bg-emerald-500/20 text-emerald-400" : "bg-red-500/20 text-red-400"}`}>
              {isHealthy ? "✓ Healthy" : "⚠ Critical"}
            </span>
          </div>
          <button onClick={() => setExpanded(!expanded)} className="flex items-center gap-1 px-2 py-1 rounded text-xs bg-slate-700 hover:bg-slate-600 text-slate-300 transition-colors">
            {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            {expanded ? "Show Less" : "Show More"}
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {mainFields.map((f) => (
            <div key={f.label} className="bg-slate-900/50 rounded-lg p-2.5 border border-slate-700/50">
              <div className="flex items-center gap-1.5 text-[10px] text-slate-500 uppercase tracking-wide mb-0.5">
                {f.icon}{f.label}
              </div>
              <div className={`text-sm font-medium truncate ${
                f.label === "Current CA" && site.currentAvb > 0 
                  ? site.currentAvb >= 95 ? "text-emerald-400" : "text-red-400"
                  : "text-slate-100"
              }`}>
                {f.value || "—"}
              </div>
            </div>
          ))}
        </div>
        <AnimatePresence>
          {expanded && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="mt-4 pt-4 border-t border-slate-700"
            >
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {expandedFields.map((f) => (
                  <div key={f.label} className="bg-slate-900/50 rounded-lg p-2.5 border border-slate-700/50">
                    <div className="flex items-center gap-1.5 text-[10px] text-slate-500 uppercase tracking-wide mb-0.5">
                      {f.icon}{f.label}
                    </div>
                    <div className="text-sm text-slate-100 font-medium truncate">{f.value || "—"}</div>
                  </div>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  }

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="site-query-page max-w-[1600px] mx-auto space-y-6">
      <div className="bg-gradient-to-r from-cyan-500/10 to-blue-500/10 border border-cyan-500/20 rounded-xl p-5">
        <div className="flex items-center gap-3 mb-4">
          <Search className="w-6 h-6 text-cyan-400" />
          <div>
            <h3 className="text-white font-bold text-lg">Site Query</h3>
            <p className="text-slate-200 text-sm">
              Search for a site to view detailed information, daily AVB vs Load Shedding trend, and location
            </p>
          </div>
        </div>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setSelectedSite(null);
            }}
            placeholder="Search by Site ID, Grid, Sub-Region, Cluster Owner, or Category…"
            className="w-full pl-9 pr-10 py-3 rounded-lg bg-slate-900 border border-slate-700 focus:border-cyan-500 outline-none text-sm text-slate-100 placeholder:text-slate-600"
          />
          {search && (
            <button onClick={clearSearch} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <AnimatePresence>
          {search.trim() && !selectedSite && searchResults.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="mt-2 bg-slate-900 border border-slate-700 rounded-lg overflow-hidden max-h-72 overflow-y-auto"
            >
              {searchResults.map((site) => (
                <button
                  key={site.siteName}
                  onClick={() => handleSelect(site)}
                  className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-slate-800 border-b border-slate-700/50 text-left transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <Radio className="w-4 h-4 text-cyan-400" />
                    <div>
                      <span className="text-slate-100 font-mono text-sm">{site.siteName}</span>
                      <span className="text-slate-500 text-xs ml-2">
                        {site.revenueCategory} · {site.subRegion} · {site.grid}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span
                      className="text-xs px-2 py-0.5 rounded font-medium"
                      style={{
                        background: `${CATEGORY_COLORS[site.revenueCategory] || "#475569"}22`,
                        color: CATEGORY_COLORS[site.revenueCategory] || "#94a3b8",
                      }}
                    >
                      {site.revenueCategory}
                    </span>
                    <span className={`text-sm font-bold ${site.currentAvb >= 95 ? "text-emerald-400" : "text-red-400"}`}>
                      {site.currentAvb > 0 ? `${site.currentAvb.toFixed(1)}%` : "—"}
                    </span>
                  </div>
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {selectedSite && (
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
          <SiteInfoCard site={selectedSite} />
          <div className="rounded-2xl border border-slate-200 bg-white p-5 text-slate-800 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Site {selectedSite.siteName} · Rolling 30-Day Cell AVB & Load Shedding</h3>
                <p className="text-sm text-slate-500">{selectedSite.subRegion} · {selectedSite.grid} · {selectedSite.revenueCategory} · {selectedSite.clusterOwner || "CO not available"}</p>
              </div>
              {dailyExport.length > 0 && <ExportButton data={dailyExport} filename={`site_${selectedSite.siteName}_daily`} sheetName="Daily Data" label="Export Daily Data" />}
            </div>
            <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              {[
                { label: "30-Day Average CA", value: siteDailySummary.averageCA === null ? "N/A" : `${siteDailySummary.averageCA.toFixed(2)}%`, note: "Average of reporting days", color: "border-emerald-500" },
                { label: "Latest daily CA", value: siteDailySummary.latestCA?.ca === null || !siteDailySummary.latestCA ? "N/A" : `${siteDailySummary.latestCA.ca?.toFixed(2)}%`, note: siteDailySummary.latestCA?.date || "No reading", color: "border-sky-500" },
                { label: "Days below 98%", value: String(siteDailySummary.below98), note: `${siteDailySummary.below95} days below 95%`, color: "border-red-500" },
                { label: "Reporting days", value: String(siteDailySummary.reportingDays), note: "Actual CA readings", color: "border-emerald-500" },
                { label: "30-Day Average LS", value: siteDailySummary.averageLS === null ? "N/A" : `${siteDailySummary.averageLS.toFixed(2)} h`, note: `${siteDailySummary.lsDays} daily LS readings`, color: "border-fuchsia-500" },
                { label: "Latest Daily LS", value: siteDailySummary.latestLS?.ls === null || !siteDailySummary.latestLS ? "N/A" : `${siteDailySummary.latestLS.ls?.toFixed(2)} h`, note: siteDailySummary.latestLS?.date || "No reading", color: "border-fuchsia-500" },
              ].map(item => <div key={item.label} className={`rounded-xl border border-slate-200 border-t-4 ${item.color} bg-white p-3 shadow-sm`}>
                <p className="text-xs font-semibold text-slate-500">{item.label}</p>
                <p className="mt-3 text-2xl font-extrabold text-slate-900">{item.value}</p>
                <p className="mt-2 text-xs text-slate-500">{item.note}</p>
              </div>)}
            </div>
            {liveSiteDailyError && <p className="mb-2 text-xs text-amber-700">Live Supabase history unavailable: {liveSiteDailyError}. Showing available local data.</p>}\n            <p className="mb-3 text-xs text-slate-500">Missing LS readings are N/A, not 0 h. Green: CA (%) · Purple: Load Shedding (hours) · Dashed: 98% CA target</p>
            {chartData.length ? <div className="h-[390px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData} margin={{ top: 24, right: 18, bottom: 18, left: 0 }}>
                  <CartesianGrid stroke="#e2e8f0" strokeDasharray="4 4" />
                  <XAxis dataKey="date" tick={{ fill: "#64748b", fontSize: 10 }} minTickGap={18} />
                  <YAxis yAxisId="ca" domain={[90, 100]} tick={{ fill: "#64748b" }} tickFormatter={(v: number) => `${v}%`} />
                  <YAxis yAxisId="ls" orientation="right" domain={[0, (max: number) => Math.max(6, Math.ceil(max))]} tick={{ fill: "#64748b" }} tickFormatter={(v: number) => `${v}h`} />
                  <Tooltip contentStyle={{ background: "white", color: "#0f172a", border: "1px solid #cbd5e1" }} formatter={(v: any, name: any) => [v === null || v === undefined ? "N/A" : `${Number(v).toFixed(name === "Load Shedding" ? 2 : 2)}${name === "Load Shedding" ? " h" : "%"}`, name]} />
                  <Legend />
                  <Line yAxisId="ca" type="linear" dataKey="target" name="98% Target" stroke="#ea580c" strokeDasharray="6 4" strokeWidth={1.5} dot={false} isAnimationActive={false} />
                  <Line yAxisId="ca" type="linear" dataKey="ca" name="Cell AVB" stroke="#059669" strokeWidth={3} connectNulls={false} isAnimationActive={false} dot={{ r: 3 }} label={{ position: "top", fontSize: 9, fill: "#059669", formatter: (v: any) => v == null ? "" : `${Number(v).toFixed(1)}%` }} />
                  <Line yAxisId="ls" type="monotone" dataKey="ls" name="Load Shedding" stroke="#ad42a1" strokeWidth={3} connectNulls={false} isAnimationActive={false} dot={{ r: 3 }} label={{ position: "top", fontSize: 9, fill: "#ad42a1", formatter: (v: any) => v == null ? "" : `${Number(v).toFixed(1)}h` }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div> : <div className="p-12 text-center text-slate-500">No daily CA or LS data found for this site in the local cache. No cached records are available for this site.</div>}
          </div>
          {technologyWiseAvb && <TechnologyWiseSection data={technologyWiseAvb} />}
          {historyData && <Year26HistoryTable data={year26History} siteName={selectedSite.siteName} />}
        </motion.div>
      )}

      {!selectedSite && !search.trim() && (
        <div className="bg-slate-800 border border-slate-700 rounded-xl p-12 text-center">
          <Search className="w-12 h-12 text-slate-600 mx-auto mb-4" />
          <p className="text-slate-300 text-sm">
            Start typing a Site ID, Grid, Sub-Region, or Cluster Owner to search
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <span className="text-xs px-2 py-1 bg-slate-700 rounded text-slate-400">Site ID</span>
            <span className="text-xs px-2 py-1 bg-slate-700 rounded text-slate-400">Grid</span>
            <span className="text-xs px-2 py-1 bg-slate-700 rounded text-slate-400">Sub-Region</span>
            <span className="text-xs px-2 py-1 bg-slate-700 rounded text-slate-400">Cluster Owner</span>
            <span className="text-xs px-2 py-1 bg-slate-700 rounded text-slate-400">Category</span>
          </div>
        </div>
      )}
    </motion.div>
  );
}

// ============================================================
//  RCA SUMMARY (unchanged)
// ============================================================

interface RcaRecord {
  siteId: string;
  month: string;
  rcaCategory: string;
  issue: string;
  actionPoc: string;
  status: string;
}

function RcaSummary({ rcaData }: { rcaData: SheetPayload | null }) {
  const [filterPoc, setFilterPoc] = useState<string>("all");
  const [filterStatus, setFilterStatus] = useState<string>("all");

  const records: RcaRecord[] = useMemo(() => {
    if (!rcaData || !rcaData.rows) return [];
    return rcaData.rows.map((row: any) => ({
      siteId: row["Site ID"] || row["Site"] || "",
      month: row["Month"] || row["Current Month"] || row["Date"] || "",
      rcaCategory: row["RCA Category"] || row["Category"] || "",
      issue: row["Issue"] || row["Description"] || "",
      actionPoc: row["Action POC"] || row["POC"] || "",
      status: row["Status"] || "Open",
    }));
  }, [rcaData]);

  const filtered = useMemo(() => {
    return records.filter(r => {
      if (filterPoc !== "all" && r.actionPoc !== filterPoc) return false;
      if (filterStatus !== "all" && r.status !== filterStatus) return false;
      return true;
    });
  }, [records, filterPoc, filterStatus]);

  const pocOptions = useMemo(() => {
    const set = new Set(records.map(r => r.actionPoc).filter(Boolean));
    return Array.from(set).sort();
  }, [records]);

  const statusOptions = useMemo(() => {
    const set = new Set(records.map(r => r.status).filter(Boolean));
    return Array.from(set).sort();
  }, [records]);

  const total = records.length;
  const openCount = records.filter(r => r.status.toLowerCase() === "open").length;
  const inProgressCount = records.filter(r => r.status.toLowerCase() === "in progress").length;
  const resolvedCount = records.filter(r => r.status.toLowerCase() === "resolved" || r.status.toLowerCase() === "closed").length;

  const pocWorkload = useMemo(() => {
    const map: Record<string, number> = {};
    records.forEach(r => {
      if (r.actionPoc) map[r.actionPoc] = (map[r.actionPoc] || 0) + 1;
    });
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [records]);

  const exportData = filtered.map(r => ({
    "Site ID": r.siteId,
    "Month": r.month,
    "RCA Category": r.rcaCategory,
    "Issue": r.issue,
    "Action POC": r.actionPoc,
    "Status": r.status,
  }));

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="max-w-[1600px] mx-auto space-y-6">
      <div className="bg-slate-800 border border-slate-700 rounded-xl p-6">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white mb-1">RCA of Platinum+</h2>
            <p className="text-slate-300 text-sm">Root cause analysis and action items for Platinum+ sites</p>
            <p className="text-xs text-slate-500 mt-1">{records.length} total action items</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <ExportButtonComponent
              data={exportData}
              filename="rca_platinum_plus"
              label="Export Filtered"
              format="excel"
              variant="primary"
            />
            <ExportButtonComponent
              data={exportData}
              filename="rca_platinum_plus"
              label="CSV"
              format="csv"
              variant="secondary"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-lg bg-blue-500/20 flex items-center justify-center">
              <ListChecks className="w-5 h-5 text-blue-400" />
            </div>
            <div>
              <div className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">{total}</div>
              <div className="text-xs text-slate-400">Total Actions</div>
            </div>
          </div>
        </div>
        <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-lg bg-red-500/20 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5 text-red-400" />
            </div>
            <div>
              <div className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">{openCount}</div>
              <div className="text-xs text-slate-400">Open</div>
            </div>
          </div>
        </div>
        <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-lg bg-amber-500/20 flex items-center justify-center">
              <Clock className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <div className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">{inProgressCount}</div>
              <div className="text-xs text-slate-400">In Progress</div>
            </div>
          </div>
        </div>
        <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-lg bg-emerald-500/20 flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <div className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">{resolvedCount}</div>
              <div className="text-xs text-slate-400">Resolved</div>
            </div>
          </div>
        </div>
      </div>

      <div className="bg-slate-800 border border-slate-700 rounded-xl p-6">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400 font-medium">Filter by POC:</span>
            <select
              value={filterPoc}
              onChange={(e) => setFilterPoc(e.target.value)}
              className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-sm text-slate-200 focus:border-cyan-500 outline-none min-w-[150px]"
            >
              <option value="all">All POCs</option>
              {pocOptions.map(name => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400 font-medium">Status:</span>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-sm text-slate-200 focus:border-cyan-500 outline-none min-w-[120px]"
            >
              <option value="all">All Status</option>
              {statusOptions.map(st => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>
          </div>
          {(filterPoc !== "all" || filterStatus !== "all") && (
            <button
              onClick={() => { setFilterPoc("all"); setFilterStatus("all"); }}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 text-sm transition-colors"
            >
              <X className="w-4 h-4" /> Clear
            </button>
          )}
        </div>
        <div className="mt-3 text-xs text-slate-500">
          Showing {filtered.length} of {records.length} actions
        </div>
      </div>

      {pocWorkload.length > 0 && (
        <div className="bg-slate-800 border border-slate-700 rounded-xl p-6">
          <h4 className="text-sm font-semibold text-white mb-3">POC Workload (Open + In Progress)</h4>
          <div className="flex flex-wrap gap-3">
            {pocWorkload.map(([name, count]) => (
              <div key={name} className="bg-slate-800 border border-slate-700 rounded-lg px-4 py-2 text-sm">
                <span className="text-slate-300">{name}</span>
                <span className="ml-2 text-cyan-400 font-bold">{count}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="bg-slate-800 border border-slate-700 rounded-xl p-6">
        <h3 className="text-lg font-semibold text-white mb-4">Action Items</h3>
        {filtered.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-700">
                  <th className="text-left py-2 px-3 text-slate-400 font-medium">Site ID</th>
                  <th className="text-left py-2 px-3 text-slate-400 font-medium">Month</th>
                  <th className="text-left py-2 px-3 text-slate-400 font-medium">RCA Category</th>
                  <th className="text-left py-2 px-3 text-slate-400 font-medium">Issue</th>
                  <th className="text-left py-2 px-3 text-slate-400 font-medium">Action POC</th>
                  <th className="text-left py-2 px-3 text-slate-400 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r, i) => (
                  <tr key={i} className="border-b border-slate-700/50 hover:bg-slate-700/30 transition-colors">
                    <td className="py-2 px-3 text-cyan-300 font-mono">{r.siteId || "-"}</td>
                    <td className="py-2 px-3 text-slate-300">{r.month || "-"}</td>
                    <td className="py-2 px-3 text-slate-300">{r.rcaCategory || "-"}</td>
                    <td className="py-2 px-3 text-slate-300">{r.issue || "-"}</td>
                    <td className="py-2 px-3 text-slate-300">{r.actionPoc || "-"}</td>
                    <td className="py-2 px-3">
                      <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${
                        r.status.toLowerCase() === "open" ? "bg-red-500/20 text-red-400" :
                        r.status.toLowerCase() === "in progress" ? "bg-amber-500/20 text-amber-400" :
                        r.status.toLowerCase() === "resolved" || r.status.toLowerCase() === "closed" ? "bg-emerald-500/20 text-emerald-400" :
                        "bg-slate-500/20 text-slate-400"
                      }`}>
                        {r.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-center py-8 text-slate-500">
            <AlertCircle className="w-8 h-8 mx-auto mb-2 opacity-50" />
            <p>No RCA records found</p>
          </div>
        )}
      </div>
    </motion.div>
  );
}


// ============================================================
//  GRID PERFORMANCE SCORECARD
//  Platinum+ / PGS / SB from Sheet1 -> Group
//  DG from Sheet1 -> DG Status = Operational
//  Boundary grids C2006 and C2009 are intentionally excluded.
// ============================================================

type GridKpiKey = "platinum" | "pgs" | "sb" | "dg";

type GridKpiConfig = {
  key: GridKpiKey;
  label: string;
  group?: string;
  weightage: number;
  base: number;
  target: number;
  stretch: number;
  maxScore: number;
};

type LatestDayValue = {
  label: string;
  value: number;
};

type GridPerformanceSite = {
  siteId: string;
  grid: string;
  zoneLead: string;
  group: string;
  revenueCategory: string;
  dgStatus: string;
  currentMonth: number;
  clusterOwner: string;
  msGtl: string;
  latestDays: LatestDayValue[];
};

type GridKpiResult = {
  config: GridKpiConfig;
  average: number | null;
  score: number;
  sites: GridPerformanceSite[];
  validSiteCount: number;
  belowBaseCount: number;
  belowTargetCount: number;
  belowStretchCount: number;
};

type GridPerformanceRow = {
  grid: string;
  cmpakGtl: string;
  monthlyAverage: number | null;
  platinum: GridKpiResult;
  pgs: GridKpiResult;
  sb: GridKpiResult;
  dg: GridKpiResult;
  totalScore: number;
};

const GRID_KPI_CONFIG: GridKpiConfig[] = [
  { key: "platinum", label: "Platinum+", group: "Platinum+", weightage: 10, base: 97.75, target: 98.3, stretch: 98.7, maxScore: 12 },
  { key: "pgs", label: "PGS", group: "PGS", weightage: 10, base: 97.5, target: 98.1, stretch: 98.4, maxScore: 12 },
  { key: "sb", label: "SB", group: "SB", weightage: 5, base: 94.75, target: 95, stretch: 96.5, maxScore: 7 },
  { key: "dg", label: "DG", weightage: 10, base: 98, target: 98.5, stretch: 99.2, maxScore: 12 },
];

const EXCLUDED_GRID_PERFORMANCE = new Set(["C2006", "C2009"]);

function normalizeText(value: unknown): string {
  return String(value ?? "").trim();
}

function normalizeKey(value: unknown): string {
  return normalizeText(value).toLowerCase().replace(/\s+/g, " ");
}

// Canonical scorecard group: preserve source Group when valid, and recover
// Platinum+ from Revenue Category when the Group cell/header is missing.
function canonicalGridGroup(group: unknown, revenue: unknown): string {
  const compact = (v: unknown) => String(v ?? "").toLowerCase()
    .replace(/\u00a0/g, " ").replace(/\s+/g, "").replace(/[^a-z0-9+]/g, "");
  const g = compact(group);
  const r = compact(revenue);
  if (g === "platinum+" || g === "platinumplus" || g === "plat+") return "Platinum+";
  if (g === "pgs") return "PGS";
  if (g === "sb") return "SB";
  if (r === "platinum+" || r === "platinumplus" || r === "plat+") return "Platinum+";
  if (["platinum", "gold", "strategic"].includes(r)) return "PGS";
  if (["silver", "bronze"].includes(r)) return "SB";
  return String(group ?? "").trim();
}

function parseGridCa(value: unknown): number {
  if (value === null || value === undefined) return 0;
  const cleaned = String(value).replace(/%/g, "").replace(/,/g, "").trim();
  if (!cleaned) return 0;
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function getRawValue(row: Record<string, any>, ...possibleHeaders: string[]): any {
  for (const header of possibleHeaders) {
    if (Object.prototype.hasOwnProperty.call(row, header)) return row[header];
  }

  const normalizedHeaders = Object.keys(row).reduce<Record<string, string>>((acc, key) => {
    acc[normalizeKey(key)] = key;
    return acc;
  }, {});

  for (const header of possibleHeaders) {
    const actual = normalizedHeaders[normalizeKey(header)];
    if (actual) return row[actual];
  }
  return "";
}

function parseSheetDateHeader(header: string): Date | null {
  const clean = header.trim();
  const match = clean.match(/^(\d{1,2})[-\s](Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[-\s](\d{2}|\d{4})$/i);
  if (!match) return null;
  const months: Record<string, number> = {
    jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
    jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
  };
  const day = Number(match[1]);
  const month = months[match[2].toLowerCase()];
  let year = Number(match[3]);
  if (year < 100) year += 2000;
  const date = new Date(year, month, day);
  return Number.isNaN(date.getTime()) ? null : date;
}

function scoreGridKpi(value: number | null, config: GridKpiConfig): number {
  if (value === null || !Number.isFinite(value) || value < config.base) return 0;

  const halfWeightage = config.weightage / 2;

  if (value < config.target) {
    const progress = (value - config.base) / (config.target - config.base);
    return halfWeightage + halfWeightage * Math.max(0, Math.min(1, progress));
  }

  if (value < config.stretch) {
    const progress = (value - config.target) / (config.stretch - config.target);
    return config.weightage + 2 * Math.max(0, Math.min(1, progress));
  }

  return config.maxScore;
}

function averageCa(sites: GridPerformanceSite[]): number | null {
  const values = sites.map((site) => site.currentMonth).filter((value) => Number.isFinite(value) && value > 0);
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function GridScoreBadge({ score, max: _max }: { score: number; max: number }) {
  // Management scorecard colour bands requested for Grid Performance:
  // <= 5 = Critical, > 5 and <= 10 = Needs Attention, > 10 = Good.
  const cls =
    score <= 5
      ? "bg-red-100 text-red-700 border-red-300"
      : score <= 10
        ? "bg-amber-100 text-amber-800 border-amber-300"
        : "bg-emerald-100 text-emerald-800 border-emerald-300";

  return (
    <span className={`inline-flex min-w-[90px] items-center justify-center rounded-lg border px-3 py-2 text-[14px] leading-normal font-bold tabular-nums ${cls}`}>
      {score.toFixed(2)}
    </span>
  );
}


function GridPerformanceScorecard({
  rawData,
  lastUpdatedDate,
}: {
  rawData?: SheetPayload | null;
  lastUpdatedDate: string;
}) {
  const [selectedGrid, setSelectedGrid] = useState<GridPerformanceRow | null>(null);
  const [selectedKpi, setSelectedKpi] = useState<GridKpiKey | null>(null);
  const [expandedPlanGrid, setExpandedPlanGrid] = useState<string | null>(null);
  const [employeeLevel, setEmployeeLevel] = useState<"zoneLead" | "msGtl" | "clusterOwner">("zoneLead");
  const [selectedEmployee, setSelectedEmployee] = useState<string>("all");

  // Latest 3 ACTUAL daily CA headers from the active Google Sheet.
  // Do not select pre-created/future headers. A date is eligible only when:
  // 1) it belongs to the same month/year as Updated Date,
  // 2) it is <= Updated Date, and
  // 3) at least one row contains a real value in that column.
  // Example on 2-Sep-26: only 1-Sep-26 and 2-Sep-26 are shown.
  const latestDateHeaders = useMemo(() => {
    const monthMap: Record<string, number> = {
      Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5,
      Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11,
    };

    const toTime = (key: string): number => {
      const [dayStr, monthStr, yearStr] = key.split("-");
      const month = monthMap[monthStr];
      if (month === undefined) return Number.NaN;
      return new Date(2000 + parseInt(yearStr, 10), month, parseInt(dayStr, 10)).getTime();
    };

    const cutoffKey = normalizeDailyDateKey(lastUpdatedDate || "");
    const cutoffParts = cutoffKey?.split("-") || [];
    const cutoffMonth = cutoffParts[1] || "";
    const cutoffYear = cutoffParts[2] || "";
    const cutoffTime = cutoffKey ? toTime(cutoffKey) : Number.POSITIVE_INFINITY;

    const headers = (rawData?.headers || [])
      .map((header: string) => ({ raw: header, normalized: normalizeDailyDateKey(header) }))
      .filter((item): item is { raw: string; normalized: string } => Boolean(item.normalized))
      .filter((item) => {
        const [, monthStr, yearStr] = item.normalized.split("-");

        if (cutoffKey && (monthStr !== cutoffMonth || yearStr !== cutoffYear)) return false;
        if (toTime(item.normalized) > cutoffTime) return false;

        // Header existence alone is NOT enough. Future columns can already exist.
        // Require at least one non-empty numeric CA value in the actual rows.
        return (rawData?.rows || []).some((row: Record<string, any>) => {
          const rawValue = getRawValue(row, item.raw);
          if (rawValue === null || rawValue === undefined || String(rawValue).trim() === "") return false;
          const cleaned = String(rawValue).replace(/%/g, "").replace(/,/g, "").trim();
          const numeric = Number.parseFloat(cleaned);
          return Number.isFinite(numeric);
        });
      });

    // The source can contain two headers for one calendar date (e.g. 3-Nov
    // and 3-Nov-26). Keep one populated column per normalized date so the
    // popup, daily averages, and Excel export never repeat the same day.
    const uniqueDates = new Map<string, { raw: string; normalized: string; count: number }>();
    for (const item of headers) {
      const count = (rawData?.rows || []).reduce((n: number, row: Record<string, any>) => {
        const value = getRawValue(row, item.raw);
        return n + (value !== null && value !== undefined && String(value).trim() !== "" && Number.isFinite(Number.parseFloat(String(value).replace(/[% ,]/g, ""))) ? 1 : 0);
      }, 0);
      const previous = uniqueDates.get(item.normalized);
      if (!previous || count > previous.count || (count === previous.count && item.raw.length > previous.raw.length)) {
        uniqueDates.set(item.normalized, { ...item, count });
      }
    }
    return Array.from(uniqueDates.values())
      .sort((a, b) => toTime(a.normalized) - toTime(b.normalized))
      .slice(-3)
      .map((item) => item.raw);
  }, [rawData, lastUpdatedDate]);

  const sourceSites = useMemo<GridPerformanceSite[]>(() => {
    if (!rawData?.rows?.length) return [];

    return rawData.rows
      .map((row: Record<string, any>) => {
        const grid = normalizeText(getRawValue(row, "Grid"));
        const currentMonth = parseGridCa(getRawValue(row, "Current Month", "Current Month CA", "Monthly AVB", "Current CA%"));

        return {
          siteId: normalizeText(getRawValue(row, "Site ID", "SiteID", "Site Id")),
          grid,
          zoneLead: normalizeText(getRawValue(row, "Zone Lead", "Zong Lead", "CMPAK GTL")),
          group: canonicalGridGroup(
            getRawValue(row, "Group"),
            getRawValue(row, "Revenue Category", "Category")
          ),
          revenueCategory: normalizeText(getRawValue(row, "Revenue Category", "Category")),
          dgStatus: normalizeText(getRawValue(row, "DG Status", "DG Installed")),
          currentMonth,
          clusterOwner: normalizeText(getRawValue(row, "Cluster Owner", "CO")),
          msGtl: normalizeText(getRawValue(row, "MS GTL", "GTL")),
          latestDays: latestDateHeaders.map((header) => ({ label: header, value: parseGridCa(getRawValue(row, header)) })),
        };
      })
      .filter((site) => site.grid && !EXCLUDED_GRID_PERFORMANCE.has(site.grid.toUpperCase()));
  }, [rawData, latestDateHeaders]);

  const employeeNames = useMemo(() => {
    const names = new Set<string>();
    sourceSites.forEach((site) => {
      const value = normalizeText(site[employeeLevel]);
      if (value) names.add(value);
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [sourceSites, employeeLevel]);

  useEffect(() => {
    setSelectedEmployee("all");
    setSelectedGrid(null);
    setSelectedKpi(null);
    setExpandedPlanGrid(null);
  }, [employeeLevel]);

  const filteredSourceSites = useMemo(() => {
    if (selectedEmployee === "all") return sourceSites;
    return sourceSites.filter((site) => normalizeText(site[employeeLevel]) === selectedEmployee);
  }, [sourceSites, employeeLevel, selectedEmployee]);

  const buildKpiResult = (sites: GridPerformanceSite[], config: GridKpiConfig): GridKpiResult => {
    const selectedSites = sites.filter((site) => {
      if (site.currentMonth <= 0) return false;
      if (config.key === "dg") return normalizeKey(site.dgStatus) === "operational";
      return canonicalGridGroup(site.group, site.revenueCategory) === config.group;
    });

    const avg = averageCa(selectedSites);
    return {
      config,
      average: avg,
      score: scoreGridKpi(avg, config),
      sites: selectedSites,
      validSiteCount: selectedSites.length,
      belowBaseCount: selectedSites.filter((site) => site.currentMonth < config.base).length,
      belowTargetCount: selectedSites.filter((site) => site.currentMonth < config.target).length,
      belowStretchCount: selectedSites.filter((site) => site.currentMonth < config.stretch).length,
    };
  };

  const gridRows = useMemo<GridPerformanceRow[]>(() => {
    const gridMap = new Map<string, GridPerformanceSite[]>();

    filteredSourceSites.forEach((site) => {
      if (!gridMap.has(site.grid)) gridMap.set(site.grid, []);
      gridMap.get(site.grid)!.push(site);
    });

    return Array.from(gridMap.entries())
      .map(([grid, gridSites]) => {
        const zoneLead = gridSites.map((site) => site.zoneLead).find(Boolean) || "—";
        const results = GRID_KPI_CONFIG.reduce<Record<GridKpiKey, GridKpiResult>>((acc, config) => {
          acc[config.key] = buildKpiResult(gridSites, config);
          return acc;
        }, {} as Record<GridKpiKey, GridKpiResult>);

        return {
          grid,
          cmpakGtl: zoneLead,
          // True current-month Grid CA: average of all valid site monthly AVB values in this Grid.
          monthlyAverage: averageCa(gridSites),
          platinum: results.platinum,
          pgs: results.pgs,
          sb: results.sb,
          dg: results.dg,
          totalScore: results.platinum.score + results.pgs.score + results.sb.score + results.dg.score,
        };
      })
      .sort((a, b) => a.totalScore - b.totalScore || a.grid.localeCompare(b.grid));
  }, [filteredSourceSites]);

  // Sub-region score = arithmetic average of the individual Grid scores.
  // C-1 uses C1001..C1006; C-6 uses C6001..C6005.
  const subRegionSummaries = useMemo(() => {
    const definitions = [
      { key: "C-1" as const, grids: ["C1001","C1002","C1003","C1004","C1005","C1006"] },
      { key: "C-6" as const, grids: ["C6001","C6002","C6003","C6004","C6005"] },
    ];

    const avgScore = (rows: GridPerformanceRow[], k: GridKpiKey) =>
      rows.length ? rows.reduce((s, r) => s + r[k].score, 0) / rows.length : 0;

    const worst = (rows: GridPerformanceRow[], k: GridKpiKey) =>
      rows.length ? [...rows].sort((a,b) => a[k].score - b[k].score || a.grid.localeCompare(b.grid))[0] : null;

    return definitions.map(({ key, grids }) => {
      const rows = grids
        .map((g) => gridRows.find((r) => r.grid.toUpperCase() === g))
        .filter((r): r is GridPerformanceRow => Boolean(r));

      const platinumScore = avgScore(rows, "platinum");
      const pgsScore = avgScore(rows, "pgs");
      const sbScore = avgScore(rows, "sb");
      const dgScore = avgScore(rows, "dg");

      return {
        key,
        expectedGridCount: grids.length,
        rows,
        platinumScore,
        pgsScore,
        sbScore,
        dgScore,
        totalScore: platinumScore + pgsScore + sbScore + dgScore,
        worstPlatinum: worst(rows, "platinum"),
        worstPgs: worst(rows, "pgs"),
        worstSb: worst(rows, "sb"),
        worstDg: worst(rows, "dg"),
      };
    });
  }, [gridRows]);

  // Latest-day overall AVB averages by Grid for immediate visibility in the scorecard.
  const gridDailyAverages = useMemo(() => {
    const result = new Map<string, number[]>();
    gridRows.forEach((row) => {
      const gridSites = filteredSourceSites.filter((site) => site.grid === row.grid);
      result.set(
        row.grid,
        latestDateHeaders.map((_, idx) => {
          const valid = gridSites
            .map((site) => site.latestDays[idx]?.value || 0)
            .filter((value) => value > 0);
          return valid.length ? valid.reduce((sum, value) => sum + value, 0) / valid.length : 0;
        })
      );
    });
    return result;
  }, [gridRows, filteredSourceSites, latestDateHeaders]);

  const exportGroups = useMemo(() => {
    const makeRows = (config: GridKpiConfig, threshold: "base" | "target" | "stretch") => {
      const limit = config[threshold];
      return filteredSourceSites
        .filter((site) => {
          if (site.currentMonth <= 0) return false;
          const inCategory = config.key === "dg"
            ? normalizeKey(site.dgStatus) === "operational"
            : normalizeKey(site.group) === normalizeKey(config.group || "");
          return inCategory && site.currentMonth < limit;
        })
        .sort((a, b) => a.currentMonth - b.currentMonth)
        .map((site) => {
          const row: Record<string, any> = {
            "Site ID": site.siteId,
            Grid: site.grid,
            "CMPAK GTL": site.zoneLead || "-",
            Category: config.label,
            "Current Month": site.currentMonth.toFixed(2),
            [`${threshold[0].toUpperCase()}${threshold.slice(1)} Threshold`]: limit.toFixed(2),
            Gap: Math.max(0, limit - site.currentMonth).toFixed(2),
            Group: site.group || "-",
            "DG Status": site.dgStatus || "-",
            "Cluster Owner": site.clusterOwner || "-",
            "MS GTL": site.msGtl || "-",
          };
          site.latestDays.forEach((d) => { row[d.label] = d.value > 0 ? d.value.toFixed(2) : "-"; });
          return row;
        });
    };

    return GRID_KPI_CONFIG
      .map((config) => ({
        config,
        base: makeRows(config, "base"),
        target: makeRows(config, "target"),
        stretch: makeRows(config, "stretch"),
      }));
  }, [filteredSourceSites]);

  const selectedResult = selectedGrid && selectedKpi ? selectedGrid[selectedKpi] : null;

  const bestGrid = useMemo(() => {
    if (!gridRows.length) return null;
    return gridRows.reduce((best, row) => (row.totalScore > best.totalScore ? row : best), gridRows[0]);
  }, [gridRows]);

  const lowestGrid = gridRows.length ? gridRows[0] : null;

  const avgScore = useMemo(() => {
    if (!gridRows.length) return 0;
    return gridRows.reduce((sum, row) => sum + row.totalScore, 0) / gridRows.length;
  }, [gridRows]);

  const totalBelowStretch = useMemo(
    () => exportGroups.reduce((sum, group) => sum + group.stretch.length, 0),
    [exportGroups]
  );

  const openSites = (row: GridPerformanceRow, key: GridKpiKey) => {
    setSelectedGrid(row);
    setSelectedKpi(key);
  };

  const kpiCell = (row: GridPerformanceRow, result: GridKpiResult) => {
    const achievedStretch = result.average !== null && result.average >= result.config.stretch;
    return (
      <div className="flex items-center justify-center gap-2 whitespace-nowrap">
        <span className={`font-semibold ${result.average === null ? "text-slate-600" : achievedStretch ? "text-emerald-400" : "text-slate-900"}`}>
          {result.average === null ? "—" : result.average.toFixed(2)}
        </span>
        <button
          onClick={() => openSites(row, result.config.key)}
          disabled={result.sites.length === 0}
          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[10px] font-semibold !text-black transition-colors hover:border-cyan-500 hover:bg-cyan-50 hover:!text-black disabled:cursor-not-allowed disabled:opacity-30"
        >
          View {result.sites.length}
        </button>
      </div>
    );
  };

  const improvementItems = (row: GridPerformanceRow) =>
    ([row.platinum, row.pgs, row.sb, row.dg] as GridKpiResult[])
      .filter((result) => result.average === null || result.average < result.config.stretch)
      .map((result) => {
        const avgGap = result.average === null ? null : Math.max(0, result.config.stretch - result.average);
        const prioritySites = [...result.sites].filter((site) => site.currentMonth < result.config.stretch).sort((a, b) => a.currentMonth - b.currentMonth);
        return { result, avgGap, prioritySites };
      });

  if (!rawData?.rows?.length) {
    return (
      <div className="rounded-xl border border-slate-300 bg-white p-6">
        <h3 className="text-lg font-semibold text-slate-900">Grid Performance</h3>
        <p className="mt-2 text-lg text-slate-600">Grid Performance requires the Sheet1 raw data so Group and DG Status can be evaluated.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-300 bg-gradient-to-r from-slate-100 to-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-[14px] leading-tight font-black text-slate-900">Grid Performance</h2>
            <p className="mt-1 text-lg text-slate-600">
              September Monthly CA scorecard includes Platinum+, PGS, SB and Operational DG sites. SB carries 5 base marks + 2 stretch bonus marks. C2006 and C2009 are excluded as boundary grids.
            </p>
          </div>
          <div className="rounded-lg border border-slate-300 bg-slate-100 px-4 py-2 text-right">
            <div className="text-[10px] uppercase tracking-wide text-slate-500">Maximum Score</div>
            <div className="text-xl font-bold text-cyan-600">43.00</div>
          </div>
        </div>
      </div>

      {/* Employee filter - same pattern as Employee Performance tab */}
      <div className="rounded-xl border border-slate-300 bg-white p-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-xs font-medium text-slate-600">Employee Level:</span>
            {[
              { key: "zoneLead" as const, label: "Zone Lead" },
              { key: "msGtl" as const, label: "MS GTL" },
              { key: "clusterOwner" as const, label: "Cluster Owner" },
            ].map((level) => (
              <button
                key={level.key}
                onClick={() => setEmployeeLevel(level.key)}
                className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                  employeeLevel === level.key
                    ? "border-cyan-500/50 bg-cyan-500/15 text-cyan-400"
                    : "border-slate-300 bg-slate-100/50 text-slate-600 hover:border-slate-500 hover:text-slate-900"
                }`}
              >
                {level.label}
              </button>
            ))}
          </div>

          <div className="flex min-w-0 flex-1 items-center gap-3 lg:max-w-xl">
            <Users className="h-4 w-4 shrink-0 text-slate-500" />
            <select
              value={selectedEmployee}
              onChange={(event) => {
                setSelectedEmployee(event.target.value);
                setSelectedGrid(null);
                setSelectedKpi(null);
                setExpandedPlanGrid(null);
              }}
              className="w-full rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 text-sm text-slate-900 outline-none transition-colors focus:border-cyan-500"
            >
              <option value="all">All Employees ({employeeNames.length})</option>
              {employeeNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            {selectedEmployee !== "all" && (
              <button
                onClick={() => setSelectedEmployee("all")}
                className="shrink-0 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-400 hover:bg-red-500/20"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-300 pt-3 text-xs text-slate-600">
          <span>
            Showing <span className="font-semibold text-slate-900">{filteredSourceSites.length}</span> sites
            {selectedEmployee !== "all" && (
              <> for <span className="font-semibold text-cyan-400">{selectedEmployee}</span></>
            )}
          </span>
          <span>Grid scores, C-1/C-6 cards and View Sites all follow this filter.</span>
        </div>
      </div>

      <div className="grid-score-kpi-color-grid grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-300 bg-white p-4">
          <div className="text-[10px] uppercase text-slate-500">Worst Grid</div>
          <div className="mt-1 text-xl font-bold text-red-400">{lowestGrid?.grid || "—"}</div>
          <div className="text-xs text-slate-600">{lowestGrid ? `${lowestGrid.totalScore.toFixed(2)} / 43` : "No data"}</div>
        </div>
        <div className="rounded-xl border border-slate-300 bg-white p-4">
          <div className="text-[10px] uppercase text-slate-500">Best Grid</div>
          <div className="mt-1 text-xl font-bold text-emerald-400">{bestGrid?.grid || "—"}</div>
          <div className="text-xs text-slate-600">{bestGrid ? `${bestGrid.totalScore.toFixed(2)} / 43` : "No data"}</div>
        </div>
        <div className="rounded-xl border border-slate-300 bg-white p-4">
          <div className="text-[10px] uppercase text-slate-500">Average Grid Score</div>
          <div className="mt-1 text-xl font-bold text-cyan-400">{avgScore.toFixed(2)}</div>
          <div className="text-xs text-slate-600">Across {gridRows.length} grids</div>
        </div>
        <div className="rounded-xl border border-slate-300 bg-white p-4">
          <div className="text-[10px] uppercase text-slate-500">Sites Below Stretch</div>
          <div className="mt-1 text-xl font-bold text-amber-400">{totalBelowStretch}</div>
          <div className="text-xs text-slate-600">Plat+, PGS, SB & DG</div>
        </div>
      </div>

      {/* C-1 / C-6 management summary cards */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {subRegionSummaries.map((region) => {
          const categoryCards = [
            { label: "Platinum+", score: region.platinumScore, max: 12, worst: region.worstPlatinum, key: "platinum" as GridKpiKey },
            { label: "PGS", score: region.pgsScore, max: 12, worst: region.worstPgs, key: "pgs" as GridKpiKey },
            { label: "SB", score: region.sbScore, max: 7, worst: region.worstSb, key: "sb" as GridKpiKey },
            { label: "DG", score: region.dgScore, max: 12, worst: region.worstDg, key: "dg" as GridKpiKey },
          ];

          return (
            <div
              key={`summary-card-${region.key}`}
              className={`overflow-hidden rounded-2xl border-2 bg-white shadow-sm ${
                region.key === "C-1" ? "border-cyan-300" : "border-indigo-300"
              }`}
            >
              <div className={`flex items-center justify-between px-6 py-5 ${
                region.key === "C-1"
                  ? "bg-gradient-to-r from-cyan-50 via-sky-50 to-white"
                  : "bg-gradient-to-r from-indigo-50 via-violet-50 to-white"
              }`}>
                <div>
                  <div className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-500">Sub-Region Grid Score</div>
                  <div className="mt-1 flex items-baseline gap-3">
                    <h3 className="text-3xl font-black text-slate-900">{region.key}</h3>
                    <span className="text-sm font-semibold text-slate-500">
                      {region.rows.length}/{region.expectedGridCount} Grids
                    </span>
                  </div>
                  <div className="mt-1 text-xs font-medium text-slate-500">
                    Score = average of individual Grid scores
                  </div>
                </div>
                {/* Prominent filled Overall Score card */}
                <div
                  className={`min-w-[210px] rounded-2xl px-6 py-4 text-right shadow-lg ring-1 ring-white/50 ${
                    region.key === "C-1"
                      ? "bg-gradient-to-br from-cyan-500 via-teal-500 to-teal-700"
                      : "bg-gradient-to-br from-indigo-400 via-violet-500 to-indigo-700"
                  }`}
                >
                  <div className="text-[12px] font-extrabold uppercase tracking-[0.08em] text-white/90">
                    Overall Score
                  </div>
                  <div className="mt-1 flex items-end justify-end gap-2">
                    <span
                      className="text-5xl font-black leading-none tracking-tight drop-shadow-sm"
                      style={{ color: "#ffffff" }}
                    >
                      {region.totalScore.toFixed(2)}
                    </span>
                    <span className="pb-1 text-xl font-bold" style={{ color: "#ffffff" }}>/ 43</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 p-5 lg:grid-cols-4">
                {categoryCards.map((item) => (
                  <div key={`${region.key}-${item.key}`} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-extrabold uppercase tracking-wide text-slate-600">{item.label}</div>
                      <div className="text-[10px] font-semibold text-slate-400">/{item.max}</div>
                    </div>
                    <div className="mt-2">
                      <GridScoreBadge score={item.score} max={item.max} />
                    </div>
                    <div className="mt-3 border-t border-slate-200 pt-2">
                      {region.rows.length > 0 && region.rows.every((r) => r[item.key].score >= item.max) ? (
                        <>
                          <div className="text-[10px] font-bold uppercase tracking-wide text-emerald-600">Status</div>
                          <div className="mt-0.5 text-sm font-black text-emerald-700">All at Stretch</div>
                          <div className="text-[11px] font-semibold text-slate-500">
                            All {region.rows.length} grids achieved {item.max.toFixed(0)} / {item.max.toFixed(0)}
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="text-[10px] font-bold uppercase tracking-wide text-red-500">Worst Grid</div>
                          <div className="mt-0.5 text-sm font-black text-red-700">
                            {item.worst ? item.worst.grid : "—"}
                          </div>
                          <div className="text-[11px] font-semibold text-slate-500">
                            {item.worst ? `${item.worst[item.key].score.toFixed(2)} / ${item.max}` : "No data"}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Grid-wise operational performance table */}
      <div className="rounded-2xl border border-slate-300 bg-white p-6 shadow-sm">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h3 className="text-[14px] leading-tight font-black text-slate-900">Grid-wise Performance Detail</h3>
            <p className="mt-1 text-[15px] font-medium text-slate-600">
              Individual Grid performance only. C-1 and C-6 overall scoring is shown separately in the management cards above.
            </p>
          </div>
          <div className="rounded-lg border border-slate-300 bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-700">
            Worst-performing Grid shown first within each sub-region
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-300">
          <table className="w-full min-w-[2050px] border-collapse bg-white text-[15px]">
            <thead>
              <tr className="border-b border-slate-300 bg-slate-200 text-slate-900">
                <th className="px-4 py-4 text-left font-extrabold">Grid</th>
                <th className="px-4 py-4 text-left font-extrabold">CMPAK GTL</th>
                {latestDateHeaders.map((header) => <th key={header} className="px-4 py-4 text-center font-extrabold">{header}</th>)}
                <th className="px-4 py-4 text-center font-extrabold">Monthly Grid CA</th>
                <th className="px-4 py-4 text-center font-extrabold">Platinum+</th>
                <th className="px-4 py-4 text-center font-extrabold">Plat+ Score</th>
                <th className="px-4 py-4 text-center font-extrabold">PGS</th>
                <th className="px-4 py-4 text-center font-extrabold">PGS Score</th>
                <th className="px-4 py-4 text-center font-extrabold">SB</th>
                <th className="px-4 py-4 text-center font-extrabold">SB Score</th>
                <th className="px-4 py-4 text-center font-extrabold">DG</th>
                <th className="px-4 py-4 text-center font-extrabold">DG Score</th>
                <th className="px-4 py-4 text-center font-extrabold">Total Score</th>
              </tr>
            </thead>
            <tbody>
              {subRegionSummaries.flatMap((region) =>
                region.rows.map((row, rowIndex) => {
                  const zeroScore = [row.platinum.score, row.pgs.score, row.sb.score].some((score) => score !== null && score !== undefined && Number(score) === 0);
                  return (
                  <tr key={row.grid} className={`${zeroScore ? "bg-red-50 border-l-4 border-l-red-600 hover:bg-red-100" : rowIndex % 2 === 0 ? "bg-white hover:bg-cyan-50/60" : "bg-slate-50 hover:bg-cyan-50/60"} border-b border-slate-200`}>
                    <td className={`px-4 py-4 text-left text-[16px] font-black ${zeroScore ? "text-red-700" : "text-blue-700"}`}>{row.grid}</td>
                    <td className="px-4 py-4 text-left font-semibold text-slate-900">{row.cmpakGtl}</td>
                    {(gridDailyAverages.get(row.grid) || []).map((value, idx) => (
                      <td key={`${row.grid}-${idx}`} className={`px-4 py-4 text-center font-extrabold ${value > 0 && value < 95 ? "text-red-600" : value > 0 && value < 98 ? "text-amber-600" : value > 0 ? "text-slate-900" : "text-slate-400"}`}>
                        {value > 0 ? `${value.toFixed(2)}%` : "—"}
                      </td>
                    ))}
                    <td className={`px-4 py-4 text-center font-black ${row.monthlyAverage === null ? "text-slate-400" : row.monthlyAverage < 95 ? "text-red-600" : row.monthlyAverage < 98 ? "text-amber-600" : "text-emerald-700"}`}>
                      {row.monthlyAverage === null ? "—" : `${row.monthlyAverage.toFixed(2)}%`}
                    </td>
                    <td className="px-4 py-3 text-center">{kpiCell(row, row.platinum)}</td>
                    <td className="px-4 py-3 text-center"><span className={row.platinum.score !== null && row.platinum.score !== undefined && Number(row.platinum.score) === 0 ? "inline-flex min-w-[90px] justify-center rounded-lg bg-red-700 px-3 py-2 font-black text-white" : ""}><GridScoreBadge score={row.platinum.score} max={12} /></span></td>
                    <td className="px-4 py-3 text-center">{kpiCell(row, row.pgs)}</td>
                    <td className="px-4 py-3 text-center"><span className={row.pgs.score !== null && row.pgs.score !== undefined && Number(row.pgs.score) === 0 ? "inline-flex min-w-[90px] justify-center rounded-lg bg-red-700 px-3 py-2 font-black text-white" : ""}><GridScoreBadge score={row.pgs.score} max={12} /></span></td>
                    <td className="px-4 py-3 text-center">{kpiCell(row, row.sb)}</td>
                    <td className="px-4 py-3 text-center"><span className={row.sb.score !== null && row.sb.score !== undefined && Number(row.sb.score) === 0 ? "inline-flex min-w-[90px] justify-center rounded-lg bg-red-700 px-3 py-2 font-black text-white" : ""}><GridScoreBadge score={row.sb.score} max={7} /></span></td>
                    <td className="px-4 py-3 text-center">{kpiCell(row, row.dg)}</td>
                    <td className="px-4 py-3 text-center"><GridScoreBadge score={row.dg.score} max={12} /></td>
                    <td className="px-4 py-3 text-center"><GridScoreBadge score={row.totalScore} max={43} /></td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-5 py-3 text-[14px] font-medium text-slate-600">
          <span className="font-bold text-slate-900">Sub-region scoring:</span> shown in the separate C-1 and C-6 cards above. This table remains focused on individual Grid performance.
        </div>
      </div>

      <div className="rounded-xl border border-slate-300 bg-white p-5">
        <h3 className="text-lg font-semibold text-slate-900">Stretch Achievement Improvement Plan</h3>
        <p className="mt-1 text-xs text-slate-600">Focuses on categories where the Grid average has not yet achieved Stretch.</p>
        <div className="mt-4 space-y-3">
          {gridRows.map((row) => {
            const items = improvementItems(row);
            const open = expandedPlanGrid === row.grid;
            return (
              <div key={`plan-${row.grid}`} className="overflow-hidden rounded-lg border border-slate-300 bg-slate-50">
                <button onClick={() => setExpandedPlanGrid(open ? null : row.grid)} className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-white/60">
                  <div>
                    <span className="font-bold text-cyan-300">{row.grid}</span>
                    <span className="ml-3 text-xs text-slate-600">{items.length === 0 ? "All categories at Stretch" : `${items.length} categories require improvement`}</span>
                  </div>
                  {open ? <ChevronUp className="h-4 w-4 text-slate-600" /> : <ChevronDown className="h-4 w-4 text-slate-600" />}
                </button>
                {open && (
                  <div className="space-y-3 border-t border-slate-300 p-4">
                    {items.length === 0 ? (
                      <div className="text-sm text-emerald-400">Plat+, PGS, SB & DG have achieved Stretch.</div>
                    ) : items.map(({ result, avgGap, prioritySites }) => (
                      <div key={`${row.grid}-${result.config.key}`} className="rounded-lg border border-slate-300 bg-white/60 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <div className="font-semibold text-slate-900">{result.config.label}</div>
                            <div className="mt-1 text-xs text-slate-600">
                              Grid Avg: <span className="font-semibold text-slate-900">{result.average === null ? "No valid CA" : `${result.average.toFixed(2)}%`}</span>
                              {result.average !== null && <> · Stretch: <span className="font-semibold text-emerald-400">{result.config.stretch.toFixed(2)}%</span> · Gap: <span className="font-semibold text-red-400">{avgGap?.toFixed(2)}%</span></>}
                            </div>
                          </div>
                          <button
                            onClick={() => openSites(row, result.config.key)}
                            disabled={result.sites.length === 0}
                            className="rounded-md bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-400 hover:bg-cyan-500/25 disabled:opacity-30"
                          >
                            View {result.sites.length} Sites
                          </button>
                        </div>

                        {result.sites.length === 0 ? (
                          <p className="mt-3 text-xs text-amber-400">No valid Monthly CA records are available for this KPI.</p>
                        ) : prioritySites.length === 0 ? (
                          <p className="mt-3 text-xs text-slate-600">Individual sites are at Stretch, but verify source data if the calculated Grid average is still below target.</p>
                        ) : (
                          <div className="mt-3 text-xs text-slate-800">
                            Priority: improve the lowest CA sites first. {prioritySites.length} site{prioritySites.length > 1 ? "s are" : " is"} below Stretch.
                            <span className="ml-1 text-red-400">
                              Worst: {prioritySites.slice(0, 5).map((site) => `${site.siteId} (${site.currentMonth.toFixed(2)}%)`).join(", ")}
                            </span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <AnimatePresence>
        {selectedGrid && selectedResult && selectedKpi && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
            onClick={() => {
              setSelectedGrid(null);
              setSelectedKpi(null);
            }}
          >
            <motion.div
              initial={{ scale: 0.96, y: 15 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.96, y: 15 }}
              onClick={(event) => event.stopPropagation()}
              className="flex max-h-[88vh] w-full max-w-7xl flex-col overflow-hidden rounded-2xl border border-slate-300 bg-slate-100 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-4 border-b border-slate-300 p-5">
                <div>
                  <h3 className="text-xl font-bold text-slate-900">{selectedGrid.grid} · {selectedResult.config.label} Sites</h3>
                  <p className="mt-1 text-xs text-slate-600">
                    Grid Avg {selectedResult.average === null ? "—" : `${selectedResult.average.toFixed(2)}%`} · Stretch {selectedResult.config.stretch.toFixed(2)}% · {selectedResult.sites.length} valid sites
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <ExportButtonComponent
                    data={[...selectedResult.sites]
                      .sort((a, b) => a.currentMonth - b.currentMonth)
                      .map((site) => {
                        const gap = Math.max(0, selectedResult.config.stretch - site.currentMonth);
                        const status = site.currentMonth >= selectedResult.config.stretch
                          ? "Stretch Achieved"
                          : site.currentMonth >= selectedResult.config.target
                            ? "Target to Stretch"
                            : site.currentMonth >= selectedResult.config.base
                              ? "Base to Target"
                              : "Below Base";
                        const exportRow: Record<string, any> = {
                          "Site ID": site.siteId,
                          Grid: selectedGrid.grid,
                          "CMPAK GTL": selectedGrid.cmpakGtl,
                          Category: selectedResult.config.label,
                          "Current Month": site.currentMonth.toFixed(2),
                        };
                        site.latestDays.forEach((day) => {
                          exportRow[day.label] = day.value > 0 ? day.value.toFixed(2) : "";
                        });
                        exportRow["Gap to Stretch"] = gap.toFixed(2);
                        exportRow.Status = status;
                        exportRow.Group = site.group || "";
                        exportRow["Revenue Category"] = site.revenueCategory || "";
                        exportRow["DG Status"] = site.dgStatus || "";
                        exportRow["Cluster Owner"] = site.clusterOwner || "";
                        exportRow["MS GTL"] = site.msGtl || "";
                        return exportRow;
                      })}
                    filename={`${selectedGrid.grid}_${selectedResult.config.key}_all_sites`}
                    label={`Export All ${selectedResult.sites.length} Sites`}
                    format="excel"
                    variant="primary"
                  />
                  <button onClick={() => { setSelectedGrid(null); setSelectedKpi(null); }} className="rounded-md p-2 text-slate-600 hover:bg-white hover:text-slate-900">
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>
              <div className="overflow-auto p-5">
                <table className="grid-performance-detail-table w-full min-w-[1450px] text-sm">
                  <thead className="bg-slate-50">
                    <tr className="border-b border-slate-300 text-left">
                      <th className="px-3 py-2 text-xs text-slate-500">Site ID</th>
                      <th className="px-3 py-2 text-xs text-slate-500">CA%</th>
                      {latestDateHeaders.map((header) => <th key={header} className="px-3 py-2 text-center text-xs font-extrabold !text-black">{empFormatDailyDateHeader(empNormalizeDailyDateKey(header) || header)} AVB</th>)}
                      <th className="px-3 py-2 text-xs text-slate-500">Gap to Stretch</th>
                      <th className="px-3 py-2 text-xs text-slate-500">Status</th>
                      <th className="px-3 py-2 text-xs text-slate-500">Group</th>
                      <th className="px-3 py-2 text-xs text-slate-500">Revenue Category</th>
                      <th className="px-3 py-2 text-xs text-slate-500">DG Status</th>
                      <th className="px-3 py-2 text-xs text-slate-500">Cluster Owner</th>
                      <th className="px-3 py-2 text-xs text-slate-500">MS GTL</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...selectedResult.sites]
                      .sort((a, b) => a.currentMonth - b.currentMonth)
                      .map((site) => {
                        const gap = Math.max(0, selectedResult.config.stretch - site.currentMonth);
                        const status = site.currentMonth >= selectedResult.config.stretch ? "Stretch Achieved" : site.currentMonth >= selectedResult.config.target ? "Target to Stretch" : site.currentMonth >= selectedResult.config.base ? "Base to Target" : "Below Base";
                        return (
                          <tr key={`${selectedKpi}-${site.siteId}`} className="border-b border-slate-800 hover:bg-white/50">
                            <td className="px-3 py-2 font-mono font-bold !text-black" style={{ color: "#000000", WebkitTextFillColor: "#000000" }}>{site.siteId || "—"}</td>
                            <td className={`px-3 py-2 font-semibold ${site.currentMonth >= selectedResult.config.stretch ? "text-emerald-400" : "text-slate-900"}`}>{site.currentMonth.toFixed(2)}%</td>
                            {site.latestDays.map((day) => (
                              <td key={`${site.siteId}-${day.label}`} className={`px-3 py-2 text-center font-medium ${day.value > 0 && day.value < selectedResult.config.base ? "text-red-400" : day.value > 0 ? "text-slate-900" : "text-slate-600"}`}>
                                {day.value > 0 ? `${day.value.toFixed(2)}%` : "—"}
                              </td>
                            ))}
                            <td className={`px-3 py-2 ${gap > 0 ? "text-red-400" : "text-emerald-400"}`}>{gap.toFixed(2)}%</td>
                            <td className="px-3 py-2">
                              <span className={`rounded px-2 py-1 text-[10px] font-semibold ${status === "Stretch Achieved" ? "bg-white/10 text-emerald-400" : status === "Target to Stretch" ? "bg-cyan-500/15 text-cyan-400" : status === "Base to Target" ? "bg-amber-500/15 text-amber-400" : "bg-red-500/15 text-red-400"}`}>{status}</span>
                            </td>
                            <td className="px-3 py-2 text-slate-800">{site.group || "—"}</td>
                            <td className="px-3 py-2 text-slate-800">{site.revenueCategory || "—"}</td>
                            <td className="px-3 py-2 text-slate-800">{site.dgStatus || "—"}</td>
                            <td className="px-3 py-2 text-slate-800">{site.clusterOwner || "—"}</td>
                            <td className="px-3 py-2 text-slate-800">{site.msGtl || "—"}</td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}


// ============================================================
//  OVERALL SUMMARY — EXPANDED VIEW FIX
//  1) Expanded detail table headers are forced to black.
//  2) Latest 3 populated daily Cell AVB columns are appended.
// ============================================================

function EnhancedOverallSummary({
  sites,
  rawData,
  lastUpdatedDate,
  selectedMonth,
}: {
  sites: SiteData[];
  rawData?: SheetPayload | null;
  lastUpdatedDate?: string;
  selectedMonth: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);

  const latest3Dates = useMemo(() => {
    const available = new Set<string>();
    const cutoff = empNormalizeDailyDateKey(lastUpdatedDate || "");
    const cutoffTime = cutoff ? empDateKeyToTime(cutoff) : Number.POSITIVE_INFINITY;
    const cutoffParts = cutoff?.split("-") ?? [];

    sites.forEach((site) => {
      Object.entries(site.dailyData ?? {}).forEach(([rawKey, rawValue]) => {
        const normalized = empNormalizeDailyDateKey(rawKey);
        const value = Number(rawValue);

        if (!normalized || !Number.isFinite(value) || value <= 0) return;

        const time = empDateKeyToTime(normalized);
        if (!Number.isFinite(time) || time > cutoffTime) return;

        if (cutoff) {
          const [, month, year] = normalized.split("-");
          if (month !== cutoffParts[1] || year !== cutoffParts[2]) return;
        }

        available.add(normalized);
      });
    });

    return Array.from(available)
      .sort((a, b) => empDateKeyToTime(a) - empDateKeyToTime(b))
      .slice(-3);
  }, [sites, lastUpdatedDate]);

  const siteMap = useMemo(() => {
    const map = new Map<string, SiteData>();
    sites.forEach((site) => {
      const id = String(site.siteName ?? "").trim();
      if (id) map.set(id, site);
    });
    return map;
  }, [sites]);

  useEffect(() => {
    const root = hostRef.current;
    if (!root) return;

    const cleanInjected = (table: HTMLTableElement) => {
      table
        .querySelectorAll("[data-latest-avb-injected='1']")
        .forEach((node) => node.remove());
      table.removeAttribute("data-latest-avb-ready");
    };

    const enhance = () => {
      const tables = Array.from(root.querySelectorAll("table")) as HTMLTableElement[];

      tables.forEach((table) => {
        const bodyRows = Array.from(
          table.querySelectorAll("tbody tr")
        ) as HTMLTableRowElement[];

        if (!bodyRows.length) return;

        // Remove "Monthly CA" from Overall Summary tables (including Worst 10).
        // Current CA + latest 3 daily AVB are sufficient for this view.
        const allHeaderRows = Array.from(
          table.querySelectorAll("thead tr")
        ) as HTMLTableRowElement[];

        allHeaderRows.forEach((headerRow) => {
          const headerCells = Array.from(
            headerRow.querySelectorAll("th")
          ) as HTMLTableCellElement[];

          const monthlyCaIndex = headerCells.findIndex((th) => {
            const label = (th.textContent || "")
              .replace(/\s+/g, " ")
              .trim()
              .toLowerCase();

            return label === "monthly ca" || label === "monthly ca%";
          });

          if (monthlyCaIndex >= 0) {
            headerCells[monthlyCaIndex]?.remove();

            bodyRows.forEach((row) => {
              const cells = Array.from(row.querySelectorAll("td"));
              cells[monthlyCaIndex]?.remove();
            });
          }
        });

        // IMPORTANT:
        // Only enhance an expanded/detail site table. The main summary rows do not
        // contain a Site ID, so daily AVB columns will never be added there.
        const matchedRows = bodyRows
          .map((row) => {
            const cells = Array.from(row.querySelectorAll("td")) as HTMLTableCellElement[];
            const siteCellIndex = cells.findIndex((cell) =>
              siteMap.has(cell.textContent?.trim() || "")
            );

            if (siteCellIndex < 0) return null;

            const siteId = cells[siteCellIndex].textContent?.trim() || "";
            return { row, cells, siteCellIndex, siteId };
          })
          .filter(Boolean) as Array<{
            row: HTMLTableRowElement;
            cells: HTMLTableCellElement[];
            siteCellIndex: number;
            siteId: string;
          }>;

        if (!matchedRows.length) return;

        const headerRow = table.querySelector("thead tr") as HTMLTableRowElement | null;
        if (!headerRow) return;

        table.classList.add("overall-expanded-detail-table");

        const signature = latest3Dates.join("|");
        if (table.dataset.latestAvbReady === signature) return;

        cleanInjected(table);

        const headers = Array.from(headerRow.querySelectorAll("th")) as HTMLTableCellElement[];

        // Find CA / CA% / Current CA / Current Month column.
        let caHeaderIndex = headers.findIndex((th) => {
          const label = (th.textContent || "")
            .replace(/\s+/g, " ")
            .trim()
            .toLowerCase();

          return (
            label === "ca" ||
            label === "ca%" ||
            label === "current ca" ||
            label === "current month" ||
            label === "current month ca" ||
            label.includes("ca%")
          );
        });

        // Current OverallSummary detail layout is normally:
        // # | Site ID | CA% | Category ...
        // Keep this safe fallback ONLY for detail tables.
        if (caHeaderIndex < 0) {
          const siteHeaderIndex = headers.findIndex((th) =>
            /site\s*id/i.test((th.textContent || "").trim())
          );
          caHeaderIndex = siteHeaderIndex >= 0 ? siteHeaderIndex + 1 : 2;
        }

        const headerAnchor = headerRow.children[caHeaderIndex + 1] || null;

        latest3Dates.forEach((date) => {
          const th = document.createElement("th");
          th.dataset.latestAvbInjected = "1";
          th.className =
            "min-w-[92px] px-3 py-2 text-center text-xs font-extrabold whitespace-nowrap overall-latest-avb-header";
          th.textContent = `${empFormatDailyDateHeader(date)} AVB`;
          headerRow.insertBefore(th, headerAnchor);
        });

        matchedRows.forEach(({ row, cells, siteId }) => {
          const site = siteMap.get(siteId);

          // CA column index in body follows the same column order as the header.
          // Insert the 3 daily AVB cells immediately AFTER CA%.
          const rowAnchor = row.children[caHeaderIndex + 1] || null;

          latest3Dates.forEach((date) => {
            const td = document.createElement("td");
            td.dataset.latestAvbInjected = "1";
            td.className =
              "min-w-[92px] px-3 py-2 text-center text-xs font-extrabold whitespace-nowrap overall-latest-avb-cell";

            const value = site ? empGetDailyAvb(site, date) : 0;
            td.textContent = value > 0 ? `${value.toFixed(2)}%` : "—";

            if (value > 0 && value < 98) td.classList.add("is-critical");
            else if (value >= 99) td.classList.add("is-good");
            else if (value > 0) td.classList.add("is-warning");

            row.insertBefore(td, rowAnchor);
          });
        });

        table.dataset.latestAvbReady = signature;
      });
    };

    // IMPORTANT: Do not observe all subtree mutations while mutating table cells.
    // That creates an unbounded MutationObserver -> RAF -> DOM mutation loop,
    // freezing the browser during dashboard startup.
    const frame = window.requestAnimationFrame(enhance);
    return () => window.cancelAnimationFrame(frame);
  }, [siteMap, latest3Dates]);

  return (
    <div ref={hostRef} className="overall-summary-enhanced overall-kpi-color-scope">
      <style>{`
        /* Keep the main blue summary headers white. */
        .overall-summary-enhanced > div > table > thead th {
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }

        /* Expanded View / drill-down tables are light, so their headers must be black. */
        .overall-summary-enhanced .overall-expanded-detail-table thead,
        .overall-summary-enhanced .overall-expanded-detail-table thead tr,
        .overall-summary-enhanced .overall-expanded-detail-table thead th {
          background: #f8fafc !important;
          background-color: #f8fafc !important;
          color: #111827 !important;
          -webkit-text-fill-color: #111827 !important;
        }

        .overall-summary-enhanced .overall-expanded-detail-table thead th *,
        .overall-summary-enhanced .overall-expanded-detail-table thead th span,
        .overall-summary-enhanced .overall-expanded-detail-table thead th div,
        .overall-summary-enhanced .overall-expanded-detail-table thead th p {
          color: #111827 !important;
          -webkit-text-fill-color: #111827 !important;
        }

        .overall-summary-enhanced .overall-expanded-detail-table {
          min-width: 1450px !important;
        }

        .overall-summary-enhanced .overall-latest-avb-header {
          min-width: 92px;
          border-left: 1px solid #d7e2ed !important;
        }

        .overall-summary-enhanced .overall-latest-avb-cell {
          border-left: 1px solid #e2e8f0 !important;
          color: #0b2559 !important;
        }

        .overall-summary-enhanced .overall-latest-avb-cell.is-critical {
          color: #d90000 !important;
        }

        .overall-summary-enhanced .overall-latest-avb-cell.is-warning {
          color: #92400e !important;
        }

        .overall-summary-enhanced .overall-latest-avb-cell.is-good {
          color: #00875a !important;
        }
      `}</style>

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {(() => { const valid=sites.map(s=>Number(s.currentAvb)).filter(v=>Number.isFinite(v)&&v>0);
          const ca=valid.length?valid.reduce((a,b)=>a+b,0)/valid.length:0;
          return <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-cyan-50 p-5 shadow-sm">
            <div className="text-xs font-black uppercase tracking-wide text-emerald-800">Overall CA · All Categories</div>
            <div className="mt-2 text-3xl font-black text-emerald-900">{ca.toFixed(2)}%</div>
            <div className="mt-1 text-xs font-semibold text-slate-600">{valid.length} valid sites · C-1 & C-6</div>
          </div>;
        })()}
      </div>
      <DailyRegionalCaLsChart rawData={rawData} sites={sites} selectedMonth={selectedMonth} />
      <OverallSummaryComponent sites={sites} />
    </div>
  );
}

// ============================================================
//  OVERALL SUMMARY WITH EXPORT (unchanged)
// ============================================================


// LS values are not inferred from CA and are never hardcoded as current data.
// A secure LS aggregate API can be connected independently when available.
// Daily C-1 / C-6 availability and load-shedding comparison, using actual workbook values.
// Cell AVB-only prefetch cache. No Central BB Analytics views are modified.
type CellAvbTrendPayload = {
  caRows: Array<Record<string, unknown>>;
  lsRows: Array<Record<string, unknown>>;
};
const cellAvbTrendPromises = new Map<string, Promise<CellAvbTrendPayload>>();
const cellAvbTrendFetchedAt = new Map<string, number>();
const cellAvbSummaryPromises = new Map<string, Promise<unknown>>();
async function cellAvbGet(table: string, select: string, extra = ""): Promise<Array<Record<string, unknown>>> {
  const env = import.meta.env;
  const base = String(env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
  const key = String(env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || "");
  const saved = sessionStorage.getItem("cell_avb_supabase_session");
  const session = saved ? JSON.parse(saved) : null;
  if (!base || !key || !session?.access_token) throw new Error("Supabase login required");
  const response = await fetch(`${base}/rest/v1/${table}?select=${select}${extra}`, {
    headers: { apikey: key, Authorization: `Bearer ${session.access_token}` }
  });
  if (!response.ok) throw new Error(`${table}: HTTP ${response.status}: ${(await response.text()).slice(0, 180)}`);
  return response.json() as Promise<Array<Record<string, unknown>>>;
}
function prefetchCellAvbTrends(month: string): Promise<CellAvbTrendPayload> {
  let pending = cellAvbTrendPromises.get(month);
  if (!pending || Date.now() - (cellAvbTrendFetchedAt.get(month) || 0) >= 60000) {
    cellAvbTrendFetchedAt.set(month, Date.now());
    pending = Promise.all([
      cellAvbGet("cell_avb_ca_rolling_daily_fast", "report_date,sub_region,ca_pct", "&order=report_date.desc&limit=100"),
      cellAvbGet("cell_avb_ls_rolling_daily_fast", "report_date,sub_region,avg_ls_hours", "&order=report_date.desc&limit=100")
    ]).then(([caRows, lsRows]) => ({caRows, lsRows}));
    cellAvbTrendPromises.set(month, pending);
    void pending.catch(() => cellAvbTrendPromises.delete(month));
  }
  return pending;
}
function prefetchCellAvbOverall(month: string): void {
  if (cellAvbSummaryPromises.has(month)) return;
  const start = month === "december" ? "2026-12-01" : month === "november" ? "2026-11-01" : "2026-10-01";
  const pending = cellAvbGet("cell_avb_overall_summary_fast",
    "month_start,site_count,valid_sites,overall_ca_pct,below_95,ca_95_98,ca_98_plus,latest_date",
    `&month_start=eq.${start}&limit=1`);
  cellAvbSummaryPromises.set(month, pending);
  void pending.catch(() => cellAvbSummaryPromises.delete(month));
}

// Session-scoped browser memory; refreshed from the authenticated API.
const gridDailyMemory = new Map<string, { rows: Record<string, unknown>[]; at: number }>();
function GridDailyPerformance({sites}: {sites: SiteData[]}) {
 const [region,setRegion]=useState("All"),[grid,setGrid]=useState("C6004"),[categories,setCategories]=useState<string[]>(["Platinum +","Platinum","Gold","Strategic"]),[from,setFrom]=useState("2026-12-01"),[to,setTo]=useState("");
 const [draft,setDraft]=useState({region:"All",grid:"C6004",categories:["Platinum +","Platinum","Gold","Strategic"],from:"2026-12-01",to:""});
 const [rows,setRows]=useState<Record<string,unknown>[]>([]),[error,setError]=useState(""),[loading,setLoading]=useState(true),[synced,setSynced]=useState(0);
 const options=Array.from(new Set(sites.map(s=>s.revenueCategory).filter(Boolean))).sort();
 const grids=Array.from(new Set(sites.filter(s=>draft.region==="All"||s.subRegion===draft.region).map(s=>s.grid).filter(Boolean))).sort();
 const filtered=sites.filter(s=>(region==="All"||s.subRegion===region)&&(grid==="All"||s.grid===grid)&&(!categories.length||categories.includes(s.revenueCategory)));
 const siteKey=JSON.stringify(filtered.map(s=>s.siteName).sort());
 useEffect(()=>{
   let active=true,busy=false;
   const ids: string[]=JSON.parse(siteKey);
   const session=sessionStorage.getItem("cell_avb_supabase_session")||"";
   const key="dec-ca-v2|"+session+"|"+siteKey;
   const cached=gridDailyMemory.get(key);
   setRows(cached?.rows||[]);setSynced(cached?.at||0);setLoading(!cached);setError("");
   const load=async()=>{
     if(busy||!active)return;busy=true;
     try {
       const data: Record<string,unknown>[]=[];
       for(let i=0;i<ids.length;i+=20){
         const batch=ids.slice(i,i+20);
         const filter="&site_id=in."+encodeURIComponent("("+batch.map(id=>'"'+id.replace(/"/g,'')+'"').join(",")+")")+"&report_date=gte.2026-12-01&report_date=lt.2027-01-01&order=site_id.asc,report_date.asc";
         for(let offset=0;;offset+=1000){
           const page=await cellAvbGet("ca_daily_nov_history","site_id,report_date,ca_pct",filter+"&limit=1000&offset="+offset);
           data.push(...page);if(page.length<1000)break;
         }
         if(!active)return;
       }
       if(active){const at=Date.now();if(gridDailyMemory.size>=12)gridDailyMemory.clear();gridDailyMemory.set(key,{rows:data,at});setRows(data);setSynced(at);setError("");}
     }catch(e){if(active)setError("CA sync failed: "+(e instanceof Error?e.message:"Network error")+(cached?" · Cached data available":""));console.error(e);}
     finally{busy=false;if(active)setLoading(false);}
   };
   void load();const refresh=()=>{if(document.visibilityState==="visible")void load()};
   const timer=window.setInterval(refresh,60000);window.addEventListener("focus",refresh);
   return()=>{active=false;window.clearInterval(timer);window.removeEventListener("focus",refresh)};
 },[siteKey]);
 const dates=Array.from(new Set(rows.map(r=>String(r.report_date)))).filter(d=>d>="2026-12-01"&&d<"2027-01-01"&&d>=from&&(!to||d<=to)).sort().reverse();
 const lookup=new Map(rows.map(r=>[String(r.site_id)+"|"+String(r.report_date),r.ca_pct]));
 const value=(id:string,d:string):number|null=>{const v=lookup.get(id+"|"+d);return v==null||v===""||!Number.isFinite(Number(v))?null:Number(v)};
 const mean=(values:(number|null)[])=>{const a=values.filter((v):v is number=>v!==null);return a.length?a.reduce((x,y)=>x+y,0)/a.length:null};
 const rankedSites=[...filtered].sort((a,b)=>(mean(dates.map(d=>value(a.siteName,d)))??Infinity)-(mean(dates.map(d=>value(b.siteName,d)))??Infinity)||a.siteName.localeCompare(b.siteName));
 const selected=Array.from(new Set(filtered.map(s=>s.grid))).sort();
 const groups=new Map(selected.map(g=>[g,filtered.filter(s=>s.grid===g)]));
 const gridValue=(g:string,d:string)=>mean((groups.get(g)||[]).map(s=>value(s.siteName,d)));
 const fmt=(v:number|null)=>v===null?"—":v.toFixed(2);
 const cell=(v:number|null)=>"p-2 whitespace-nowrap "+(v===null?"bg-slate-100":v>=98?"bg-emerald-100 text-emerald-900":v>=95?"bg-amber-100 text-amber-900":"bg-red-100 text-red-900");
 const colors=["#2563eb","#059669","#dc2626","#9333ea","#d97706","#0891b2"];
 const exportCsv=()=>{const lines=[["Site ID","Grid","Revenue Category","Average CA",...dates],...rankedSites.map(s=>[s.siteName,s.grid,s.revenueCategory,fmt(mean(dates.map(d=>value(s.siteName,d)))),...dates.map(d=>fmt(value(s.siteName,d)))])];const url=URL.createObjectURL(new Blob([lines.map(x=>x.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(",")).join("\n")],{type:"text/csv"}));const a=document.createElement("a");a.href=url;a.download="site-daily-ca.csv";a.click();URL.revokeObjectURL(url)};
 const [revenueOpen,setRevenueOpen]=useState(false);
 const applyFilters=()=>{setRegion(draft.region);setGrid(draft.grid);setCategories(draft.categories);setFrom(draft.from);setTo(draft.to)};
 return <section className="space-y-5"><div className="rounded-xl bg-white p-5 border border-slate-200 shadow-sm"><h3 className="text-xl font-black">Grid Trend</h3><p className="text-xs text-slate-600">{loading?"Loading site records…":error||("Last sync: "+(synced?new Date(synced).toLocaleString():"—"))}</p><div className="grid grid-cols-2 lg:grid-cols-7 gap-3 mt-4 items-end [&_label]:text-xs [&_label]:font-bold [&_select]:block [&_select]:w-full [&_select]:border [&_select]:rounded-lg [&_select]:h-10 [&_select]:p-2 [&_select]:mt-1 [&_input]:border [&_input]:rounded">
 <label>Region<select value={draft.region} onChange={e=>setDraft(old=>({...old,region:e.target.value,grid:"All"}))}>{["All","C-1","C-6"].map(v=><option key={v}>{v}</option>)}</select></label>
 <label>Grid<select value={draft.grid} onChange={e=>setDraft(old=>({...old,grid:e.target.value}))}>{Array.from(new Set(["All",draft.grid,...grids])).map(v=><option key={v}>{v}</option>)}</select></label>
 <div className="relative"><div className="text-xs font-bold mb-1">Revenue category</div><button type="button" aria-expanded={revenueOpen} onClick={()=>setRevenueOpen(v=>!v)} className="w-full h-10 flex items-center justify-between border border-slate-300 rounded-lg px-3 text-sm font-semibold bg-white"><span>{draft.categories.length===4&&["Platinum +","Platinum","Gold","Strategic"].every(c=>draft.categories.includes(c))?"Plat+ / PGS":draft.categories.length?draft.categories.length+" selected":"All categories"}</span><span>⌄</span></button>{revenueOpen&&<div className="absolute top-full mt-2 left-0 z-50 bg-white border border-slate-200 shadow-xl rounded-xl p-3 min-w-[240px]"><button onClick={()=>setDraft(old=>({...old,categories:options}))} className="text-blue-700 text-xs mr-3">Select all</button><button onClick={()=>setDraft(old=>({...old,categories:[]}))} className="text-blue-700 text-xs">Clear</button>{options.map(c=><label key={c} className="flex items-center gap-3 px-2 py-2 rounded hover:bg-slate-50"><input type="checkbox" checked={draft.categories.includes(c)} onChange={e=>setDraft(old=>({...old,categories:e.target.checked?[...old.categories,c]:old.categories.filter(x=>x!==c)}))}/>{c}</label>)}<div className="border-t mt-2 pt-3"><button type="button" disabled={!draft.from||(!!draft.to&&draft.to<draft.from)} onClick={()=>{applyFilters();setRevenueOpen(false)}} className="w-full rounded-lg bg-blue-700 text-white font-semibold py-2 disabled:opacity-50">Apply</button></div></div>}</div>
 <label>From<input type="date" className="block w-full h-10 mt-1 p-2" min="2026-12-01" max="2026-12-31" value={draft.from} onChange={e=>setDraft(old=>({...old,from:e.target.value}))}/></label><label>To<input type="date" className="block w-full p-2" min="2026-12-01" max="2026-12-31" value={draft.to} onChange={e=>setDraft(old=>({...old,to:e.target.value}))}/></label><button disabled={!draft.from||(!!draft.to&&draft.to<draft.from)} className="rounded-lg bg-blue-700 text-white h-10 px-3 font-semibold disabled:opacity-50" onClick={()=>{applyFilters();setRevenueOpen(false)}}>Apply Filters</button><button className="rounded-lg bg-emerald-700 text-white h-10 px-3 font-semibold" onClick={exportCsv}>Export CSV</button></div></div>
 <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{[["Reporting grids",String(selected.filter(g=>dates.some(d=>gridValue(g,d)!==null)).length)],["Latest reporting date",dates[0]||"—"],["Selected sites",String(filtered.length)],["Average CA",fmt(mean(selected.flatMap(g=>dates.map(d=>gridValue(g,d)))))+"%"]].map(([label,val])=><div key={label} className="rounded-xl bg-slate-800 text-white p-4"><div className="text-xs uppercase">{label}</div><div className="text-2xl font-black">{val}</div></div>)}</div>
 <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><h3 className="font-black text-lg">Daily Cell AVB (%)</h3><p className="text-xs text-slate-500">Arithmetic mean of reporting sites</p><div className="h-[260px] mb-3"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={[...dates].reverse().map(d=>({date:d,...Object.fromEntries(selected.map(g=>[g,gridValue(g,d)]))}))}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="date" tickFormatter={d=>String(d).slice(5)}/><YAxis domain={["auto",100]}/><Tooltip/><Legend/>{selected.map((g,i)=><Line key={g} dataKey={g} stroke={colors[i%colors.length]} strokeWidth={2} connectNulls={false}/>)}</ComposedChart></ResponsiveContainer></div>
 <div className="overflow-x-auto"><table className="w-full text-sm text-center"><thead className="bg-slate-800 text-white"><tr><th className="sticky left-0 bg-slate-800 p-2">Grid</th><th>Avg CA</th>{dates.map(d=><th key={d} className="p-2 whitespace-nowrap">{d.slice(5)}</th>)}</tr></thead><tbody>{selected.map(g=><tr key={g}><th className="sticky left-0 bg-white p-2">{g}</th><td>{fmt(mean(dates.map(d=>gridValue(g,d))))}</td>{dates.map(d=><td key={d} className={cell(gridValue(g,d))}>{fmt(gridValue(g,d))}</td>)}</tr>)}</tbody></table></div></div>
 <div className="rounded-xl border bg-white p-5"><h3 className="font-black text-lg mb-1">Site-wise Daily Cell Availability</h3><p className="text-xs text-slate-500 mb-3">Worst average CA first · Latest date first</p><div className="overflow-auto max-h-[650px]"><table className="text-sm text-center border-separate border-spacing-0 w-full"><thead className="sticky top-0 z-10 bg-slate-800 text-white"><tr><th className="sticky left-0 bg-slate-800 p-2">Site ID</th><th className="p-2">Grid</th><th className="p-2">Revenue</th><th className="p-2">Avg CA</th>{dates.map(d=><th key={d} className="p-2 whitespace-nowrap">{d.slice(5)}</th>)}</tr></thead><tbody>{rankedSites.map(s=><tr key={s.siteName}><th className="sticky left-0 bg-white p-2 border-b">{s.siteName}</th><td className="p-2">{s.grid}</td><td className="p-2 whitespace-nowrap">{s.revenueCategory}</td><td className="font-bold">{fmt(mean(dates.map(d=>value(s.siteName,d))))}</td>{dates.map(d=><td key={d} className={cell(value(s.siteName,d))}>{fmt(value(s.siteName,d))}</td>)}</tr>)}</tbody></table></div></div></section>;
}

function DailyRegionalCaLsChart({ rawData, sites, selectedMonth }: { rawData?: SheetPayload | null; sites: SiteData[]; selectedMonth: string }) {
  const [region, setRegion] = useState<"all" | "C-1" | "C-6">("all");
  const [showLs, setShowLs] = useState(true);
  const [chartData, setChartData] = useState<Array<{date: string; c1: number | null; c6: number | null; ls1: number | null; ls6: number | null}>>([]);
  const [chartError, setChartError] = useState("");
  const [chartLoading, setChartLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setChartLoading(true);
      setChartError("");
      try {
        // Uses preloaded Cell AVB-only trend data when Grid Performance was opened first.
        const {caRows, lsRows} = await prefetchCellAvbTrends(selectedMonth);
        if (!caRows.length) throw new Error("No daily CA history available");
        const newest = String(caRows[0].report_date);
        const end = new Date(`${newest}T00:00:00Z`);
        const start = new Date(end);
        start.setUTCDate(start.getUTCDate() - 29);
        const map = new Map<string, {c1: number | null; c6: number | null; ls1: number | null; ls6: number | null}>();
        const bucketFor = (date: string) => {
          if (!map.has(date)) map.set(date, {c1: null, c6: null, ls1: null, ls6: null});
          return map.get(date)!;
        };
        for (const row of caRows) {
          const v = row.ca_pct == null ? null : Number(row.ca_pct);
          if (v !== null && Number.isFinite(v)) {
            const bucket = bucketFor(String(row.report_date));
            if (row.sub_region === "C-1") bucket.c1 = v;
            if (row.sub_region === "C-6") bucket.c6 = v;
          }
        }
        for (const row of lsRows) {
          const v = row.avg_ls_hours == null ? null : Number(row.avg_ls_hours);
          if (v !== null && Number.isFinite(v)) {
            const bucket = bucketFor(String(row.report_date));
            if (row.sub_region === "C-1") bucket.ls1 = v;
            if (row.sub_region === "C-6") bucket.ls6 = v;
          }
        }
        const points = Array.from({length: 30}, (_, i) => {
          const d = new Date(start);
          d.setUTCDate(start.getUTCDate() + i);
          const iso = d.toISOString().slice(0, 10);
          const v = map.get(iso);
          return {date: `${d.getUTCDate()} ${d.toLocaleString("en-US", {month:"short", timeZone:"UTC"})}`, c1: v?.c1 ?? null, c6: v?.c6 ?? null, ls1: v?.ls1 ?? null, ls6: v?.ls6 ?? null};
        });
        if (!cancelled) setChartData(points);
      } catch (error) {
        if (!cancelled) { setChartData([]); setChartError(error instanceof Error ? error.message : String(error)); }
      } finally { if (!cancelled) setChartLoading(false); }
    };
    void load();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, 60000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [selectedMonth]);
  const hasCa = chartData.some(d => d.c1 !== null || d.c6 !== null);
  const hasLs = chartData.some(d => d.ls1 !== null || d.ls6 !== null);
  return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div><h3 className="text-xl font-bold text-slate-900">Daily Cell AVB vs Load Shedding — C-1 &amp; C-6</h3>
        <p className="text-xs text-slate-500">Rolling 30 calendar days · Live Supabase CA & LS · 98% target · Missing LS shown as N/A</p></div>
      <div className="flex gap-2">{(["all", "C-1", "C-6"] as const).map(v => <button key={v} type="button" onClick={() => setRegion(v)} className={`rounded-lg px-3 py-2 text-sm font-semibold ${region === v ? "bg-emerald-700 text-white" : "bg-slate-100 text-slate-700"}`}>{v === "all" ? "Both" : v}</button>)}</div>
    </div>
    {chartLoading ? <p className="py-12 text-center text-sm text-slate-600">Loading rolling 30-day CA history…</p> : hasCa ? <>
      <div className="h-[460px] w-full"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={chartData} margin={{ top: 24, right: 25, bottom: 8, left: 0 }}>
        <CartesianGrid strokeDasharray="3 5" stroke="#e2e8f0" /><XAxis dataKey="date" tick={{ fontSize: 11 }} interval={2} />
        <YAxis yAxisId="ca" domain={[93, 100]} tickFormatter={v => `${v}%`} tick={{ fontSize: 11 }} />
        <YAxis yAxisId="ls" orientation="right" domain={[0, "auto"]} tickFormatter={v => `${v}h`} tick={{ fontSize: 11 }} />
        <Tooltip formatter={(v: any, name: any) => [v == null ? "—" : `${v}${String(name).includes("LS") ? "h" : "%"}`, name]} />
        <Legend />
        <Line yAxisId="ca" dataKey={() => 98} name="98% Target" stroke="#ea580c" strokeDasharray="6 4" dot={false} strokeWidth={1.5} legendType="none" />
        {(region === "all" || region === "C-1") && <Line yAxisId="ca" type="monotone" dataKey="c1" name="C-1 CA" stroke="#059669" strokeWidth={3} connectNulls dot={{ r: 2 }} label={{ position: "top", fontSize: 9, formatter: (v: unknown) => v == null || !Number.isFinite(Number(v)) ? "" : `${Number(v).toFixed(2)}%` }} />}
        {(region === "all" || region === "C-6") && <Line yAxisId="ca" type="monotone" dataKey="c6" name="C-6 CA" stroke="#2563eb" strokeWidth={3} connectNulls dot={{ r: 2 }} label={{ position: "top", fontSize: 9, formatter: (v: unknown) => v == null || !Number.isFinite(Number(v)) ? "" : `${Number(v).toFixed(2)}%` }} />}
        {showLs && (region === "all" || region === "C-1") && <Line yAxisId="ls" type="monotone" dataKey="ls1" name="C-1 LS" stroke="#a21caf" strokeWidth={2.5} connectNulls dot={{ r: 2 }} label={{ position: "top", fontSize: 9, formatter: (v: unknown) => v == null || !Number.isFinite(Number(v)) ? "" : `${Number(v).toFixed(1)}h` }} />}
        {showLs && (region === "all" || region === "C-6") && <Line yAxisId="ls" type="monotone" dataKey="ls6" name="C-6 LS" stroke="#f59e0b" strokeWidth={2.5} connectNulls dot={{ r: 2 }} label={{ position: "bottom", fontSize: 9, formatter: (v: unknown) => v == null || !Number.isFinite(Number(v)) ? "" : `${Number(v).toFixed(1)}h` }} />}
      </ComposedChart></ResponsiveContainer></div>
      <label className="mt-2 flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={showLs} onChange={e => setShowLs(e.target.checked)} /> Show LS lines</label>
      {!hasLs && <p className="mt-2 text-sm text-amber-700">No C-1/C-6 LS readings are available for this 30-day window in the Cell AVB LS summary.</p>}
    </> : <p className="py-12 text-center text-sm text-slate-600">{chartError || "No daily CA history is available."}</p>}
  </section>;
}

function formatCellAvbBannerDate(value?: string | null): string {
  if (!value) return "Awaiting update";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value.replace("T", " ").replace(/\\.\\d+Z?$/, "").slice(0, 16);
  return d.toLocaleString("en-GB", { timeZone: "Asia/Karachi", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true });
}

function CellAvbBanner({ lastUpdatedDate, dataDate }: { lastUpdatedDate?: string | null; dataDate?: string | null }) {
  return (
      <section className="relative isolate min-h-[205px] overflow-hidden rounded-2xl border border-cyan-400/40 bg-gradient-to-r from-[#052d40] via-[#075b70] to-[#1688a2] p-6 shadow-lg sm:p-8" aria-label="Network Cell Availability banner">
        <div className="pointer-events-none absolute inset-0" style={{background:"radial-gradient(ellipse at 83% 15%,rgba(185,241,255,.36),transparent 44%),linear-gradient(145deg,transparent 55%,rgba(0,18,44,.35))"}}/>
        <div className="pointer-events-none absolute bottom-0 right-0 h-full w-[44%] opacity-70" aria-hidden="true">
          <svg viewBox="0 0 500 240" preserveAspectRatio="xMidYMax meet" className="h-full w-full">
            <defs><linearGradient id="cellAvbTower" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#d5f5ff"/><stop offset="1" stopColor="#477e96"/></linearGradient></defs>
            <path d="M0 240L85 194L155 214L250 172L340 215L500 160V240Z" fill="#02364d" opacity=".55"/>
            <g stroke="url(#cellAvbTower)" strokeWidth="6" fill="none" strokeLinejoin="round"><path d="M275 235L324 20L374 235M294 154H355M306 103H344M317 53H331M289 184L355 103M361 184L306 103M301 140L342 53M348 140L317 53"/><path d="M324 20V0M313 7H335"/></g>
            <g fill="#d8f7ff"><rect x="296" y="3" width="10" height="48" rx="3"/><rect x="343" y="3" width="10" height="48" rx="3"/><rect x="319" y="-2" width="10" height="42" rx="3"/></g>
            <g stroke="#a7f3d0" strokeWidth="3" fill="none" opacity=".8"><path d="M275 42Q235 72 275 102M257 22Q200 72 257 122M375 42Q415 72 375 102M393 22Q450 72 393 122"/></g>
            <g fill="#052d40"><rect x="92" y="175" width="100" height="65" rx="5"/><rect x="115" y="189" width="18" height="24" fill="#55d6ef"/><rect x="147" y="189" width="18" height="24" fill="#55d6ef"/></g>
          </svg>
        </div>
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-5">
          <div className="max-w-[74%]">
            <div className="flex items-center gap-3">
              <div className="rounded-xl border border-cyan-200/60 bg-cyan-400/15 p-3 text-cyan-100"><Radio className="h-7 w-7"/></div>
              <div><h2 className="text-2xl font-black uppercase leading-tight tracking-tight text-white sm:text-4xl">NETWORK <span className="text-[#faff00]">CELL AVB</span></h2><div className="mt-1 inline-block rounded-md bg-emerald-700/90 px-3 py-1 text-sm font-extrabold tracking-wide text-white sm:text-base">CENTRAL C-1 &amp; C-6</div></div>
            </div>
            <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-xs font-semibold text-cyan-50 sm:text-sm">
              <span className="flex items-center gap-2"><Activity className="h-4 w-4"/> Cell Availability</span>
              <span className="flex items-center gap-2"><Zap className="h-4 w-4"/> Network Continuity</span>
              <span className="flex items-center gap-2"><Battery className="h-4 w-4"/> Power Resilience</span>
              <span className="flex items-center gap-2"><TrendingUp className="h-4 w-4"/> Performance Analytics</span>
            </div>
          </div>
          <div className="rounded-xl border border-cyan-200/40 bg-[#04354b]/90 px-4 py-3 text-right shadow-lg">
            <div className="flex items-center justify-end gap-2 text-[10px] font-extrabold uppercase tracking-wide text-cyan-100"><CalendarDays className="h-4 w-4"/> Latest Cell AVB Data</div>
            <div className="mt-1 text-lg font-black text-[#fff200]">{dataDate ? formatCellAvbBannerDate(dataDate + "T12:00:00+05:00").split(",")[0] : "Awaiting data"}</div>
            <div className="mt-2 text-[10px] font-semibold uppercase text-cyan-100">Report refreshed</div>
            <div className="mt-1 text-xs font-bold text-white sm:text-sm">{formatCellAvbBannerDate(lastUpdatedDate)}</div>
          </div>
        </div>
      </section>
  );
}

function OverallSummaryWithExport({ sites, rawData, lastUpdatedDate, selectedMonth }: { sites: SiteData[]; rawData?: SheetPayload | null; lastUpdatedDate?: string; selectedMonth: string }) {
  const [expandedOmo, setExpandedOmo] = useState<string | null>(null);
  const TARGET_CA = 99;

  const fullExportData = useMemo(() => {
    if (rawData && rawData.rows && rawData.rows.length > 0) {
      return rawData.rows.map((row: any) => {
        const exportRow: Record<string, any> = {};
        rawData.headers.forEach((header: string) => {
          exportRow[header] = row[header] ?? "";
        });
        return exportRow;
      });
    }
    return sites.map((site) => ({
      "Site ID": site.siteName,
      "Revenue Category": site.revenueCategory,
      "Sub-Region": site.subRegion,
      "Current CA%": site.currentAvb?.toFixed(2) || "-",
      "Monthly AVB": site.monthlyAvb?.toFixed(2) || "-",
      Grid: site.grid || "-",
      Terrain: site.terrain || "-",
      Technology: site.technology || "-",
      "Sharing Status": site.sharingStatus || "-",
      "Indoor/Outdoor": site.indoorOutdoor || "-",
      "DG Status": site.dgInstalled || "-",
      "DG Rating": site.dgRating || "-",
      "Li-ion Installed": site.liIonInstalled || "-",
      "Li-ion Capacity": site.liIonCapacity || "-",
      "AGM/LION": site.agmBb || "-",
      "BB Status": site.bbStatus || "-",
      "Below Base": site.belowBase || "-",
      "HUB/Single": site.hubSingle || "-",
      "Dependent Sites": site.dependentSites || "-",
      "Cluster Owner": site.clusterOwner || "-",
      "MS GTL": site.msGtl || "-",
      "Zone Lead": site.zongLead || "-",
      Chronic: site.chronic || "-",
      "DG Chronic": site.dgChronic || "-",
      "Li-ion Chronic": site.liIonChronic || "-",
      Target: site.target ? `${site.target}%` : "-",
      City: site.city || "-",
      "2G CA": site.ca2G?.toFixed(2) || "-",
      "3G CA": site.ca3G?.toFixed(2) || "-",
      "4G CA": site.ca4G?.toFixed(2) || "-",
    }));
  }, [sites, rawData]);

  const [expandedOverallGrid, setExpandedOverallGrid] = useState<string | null>(null);
  const overallGridRows = useMemo(() => {
    const groups = new Map<string, SiteData[]>();
    sites.forEach(site => {
      const grid = String(site.grid || "Unassigned").trim();
      if (!groups.has(grid)) groups.set(grid, []);
      groups.get(grid)!.push(site);
    });
    return [...groups.entries()].map(([grid, members]) => {
      const valid = members.map(s => Number(s.currentAvb)).filter(v => Number.isFinite(v) && v > 0);
      return {grid, members, ca: valid.length ? valid.reduce((a,b)=>a+b,0)/valid.length : 0,
        critical: valid.filter(v=>v<98).length};
    }).sort((a,b)=>a.ca-b.ca);
  }, [sites]);
  const overallGridExport = (members: SiteData[]) => members.map(site => {
    const row: Record<string, string | number> = {
      "Site ID": site.siteName, "Grid": site.grid || "-", "Sub-Region": site.subRegion || "-",
      "Revenue Category": site.revenueCategory || "-", "Current Month CA": Number(site.currentAvb)>0 ? `${Number(site.currentAvb).toFixed(2)}%` : "-",
      "DG Status": site.dgStatus || site.dgInstalled || "-", "Li-ion": site.liIonInstalled || "-",
      "BB Status": site.bbStatus || "-", "CMPAK GTL": site.zongLead || "-",
      "MPL GTL": site.msGtl || "-", "Cluster Owner": site.clusterOwner || "-"
    };
    const dates = [...new Set(members.flatMap(s => Object.keys(s.dailyData || {}).map(d => empNormalizeDailyDateKey(d)).filter((d): d is string => !!d)))].sort((a,b)=>empDateKeyToTime(a)-empDateKeyToTime(b)).slice(-3);
    dates.forEach(d => { const v = empGetDailyAvb(site,d); row[`${empFormatDailyDateHeader(d)} AVB`] = v>0 ? `${v.toFixed(2)}%` : "-"; });
    return row;
  });

  // ============================================================
  //  SHARING AS GUEST — OMO-WISE SUMMARY
  //  Source: active month's Sheet1 raw columns "Sharing Status" + "OMO Name".
  // ============================================================
  const guestOmoData = useMemo(() => {
    if (!rawData?.rows?.length) {
      return {
        rows: [] as Array<{ omo: string; sites: SiteData[]; avgCa: number; critical: number }>,
        latest3Dates: [] as string[],
        omoIdBySite: new Map<string, string>(),
      };
    }

    const normalizeHeader = (value: unknown) =>
      String(value ?? "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");

    const findValue = (row: Record<string, any>, aliases: string[]) => {
      const aliasSet = new Set(aliases.map(normalizeHeader));
      for (const [key, value] of Object.entries(row ?? {})) {
        if (aliasSet.has(normalizeHeader(key))) return value;
      }
      return "";
    };

    const siteById = new Map<string, SiteData>();
    sites.forEach((site) => {
      const id = String(site.siteName ?? "").trim();
      if (id) siteById.set(id, site);
    });

    const omoMap = new Map<string, SiteData[]>();
    const omoIdBySite = new Map<string, string>();

    rawData.rows.forEach((row: Record<string, any>) => {
      const sharing = String(
        findValue(row, ["Sharing Status", "Sharing", "SharingStatus"])
      ).trim();

      // Guest-only population. Supports values such as:
      // "Sharing as Guest", "Shared as Guest", "Guest", "CMPAK as Guest".
      const sharingKey = sharing.toLowerCase().replace(/[^a-z]/g, "");
      const isGuest =
        sharingKey.includes("guest") &&
        !sharingKey.includes("host");

      if (!isGuest) return;

      const omo = String(
        findValue(row, ["OMO Name", "OMO", "OMOName", "TowerCo", "Tower Co"])
      ).trim();

      if (!omo || /^self\s*site$/i.test(omo)) return;

      const siteId = String(
        findValue(row, ["Site ID", "SiteID", "Site Id", "Site", "SITE_ID"])
      ).trim();

      const site = siteById.get(siteId);
      if (!site) return;

      const omoId = String(
        findValue(row, [
          "OMO ID",
          "OMOID",
          "OMO Id",
          "OMO Site ID",
          "OMO SiteID",
          "TowerCo Site ID",
          "Tower Co Site ID",
        ])
      ).trim();
      if (omoId) omoIdBySite.set(siteId, omoId);

      if (!omoMap.has(omo)) omoMap.set(omo, []);
      omoMap.get(omo)!.push(site);
    });

    // Latest 3 actual populated dates from the active month.
    const availableDates = new Set<string>();
    const cutoff = empNormalizeDailyDateKey(lastUpdatedDate || "");
    const cutoffTime = cutoff ? empDateKeyToTime(cutoff) : Number.POSITIVE_INFINITY;
    const cutoffParts = cutoff?.split("-") ?? [];

    Array.from(omoMap.values()).flat().forEach((site) => {
      Object.entries(site.dailyData ?? {}).forEach(([rawKey, rawValue]) => {
        const date = empNormalizeDailyDateKey(rawKey);
        const value = Number(rawValue);
        if (!date || !Number.isFinite(value) || value <= 0) return;

        const time = empDateKeyToTime(date);
        if (!Number.isFinite(time) || time > cutoffTime) return;

        if (cutoff) {
          const [, month, year] = date.split("-");
          if (month !== cutoffParts[1] || year !== cutoffParts[2]) return;
        }
        availableDates.add(date);
      });
    });

    const latest3Dates = Array.from(availableDates)
      .sort((a, b) => empDateKeyToTime(a) - empDateKeyToTime(b))
      .slice(-3);

    const rows = Array.from(omoMap.entries())
      .map(([omo, omoSites]) => {
        const uniqueSites = Array.from(
          new Map(omoSites.map((site) => [site.siteName, site])).values()
        );

        const validCa = uniqueSites
          .map((site) => Number(site.currentAvb || 0))
          .filter((value) => Number.isFinite(value) && value > 0);

        const avgCa = validCa.length
          ? validCa.reduce((sum, value) => sum + value, 0) / validCa.length
          : 0;

        return {
          omo,
          sites: [...uniqueSites].sort(
            (a, b) => Number(a.currentAvb || 0) - Number(b.currentAvb || 0)
          ),
          avgCa,
          critical: validCa.filter((value) => value < 98).length,
        };
      })
      .sort((a, b) => a.avgCa - b.avgCa || b.critical - a.critical);

    return { rows, latest3Dates, omoIdBySite };
  }, [rawData, sites, lastUpdatedDate]);

  const guestOmoExport = (omoRow: (typeof guestOmoData.rows)[number]) =>
    omoRow.sites.map((site, index) => {
      const out: Record<string, any> = {
        Rank: index + 1,
        "OMO Name": omoRow.omo,
        "Site ID": site.siteName,
        "OMO ID": guestOmoData.omoIdBySite.get(String(site.siteName ?? "").trim()) || "-",
        "Current CA": Number(site.currentAvb || 0) > 0
          ? `${Number(site.currentAvb).toFixed(2)}%`
          : "-",
      };

      guestOmoData.latest3Dates.forEach((date) => {
        const value = empGetDailyAvb(site, date);
        out[`${empFormatDailyDateHeader(date)} AVB`] =
          value > 0 ? `${value.toFixed(2)}%` : "-";
      });

      out["Category"] = site.revenueCategory || "-";
      out["Sub-Region"] = site.subRegion || "-";
      out["Grid"] = site.grid || "-";
      out["DG"] = site.dgStatus || site.dgInstalled || "-";
      out["Li-ion"] = site.liIonInstalled || "-";
      out["BB Status"] = site.bbStatus || "-";
      out["Cluster Owner"] = site.clusterOwner || "-";
      out["MS GTL"] = site.msGtl || "-";
      out["Zone Lead"] = site.zongLead || "-";
      return out;
    });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-3">
          <FileSpreadsheet className="w-5 h-5 text-cyan-400" />
          <div>
            <h3 className="text-white font-semibold">Export All Google Sheet Data</h3>
            <p className="text-xs text-slate-400">{fullExportData.length} rows · All columns</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <ExportButtonComponent data={fullExportData} filename="all_sites_full_data" label="Export Excel" format="excel" variant="primary" />
          <ExportButtonComponent data={fullExportData} filename="all_sites_full_data" label="CSV" format="csv" variant="secondary" />
        </div>
      </div>

      <div className="overall-summary-light">
        <EnhancedOverallSummary sites={sites} rawData={rawData} lastUpdatedDate={lastUpdatedDate} selectedMonth={selectedMonth} />

      </div>

      {/* Grid-wise drilldown within Overall Summary */}
      <section className="rounded-2xl border border-sky-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div><h3 className="text-lg font-black text-slate-900">Grid Performance — Overall Summary</h3>
            <p className="text-xs text-slate-500">Current month CA · lowest performing grids first · View site details</p></div>
          <ExportButtonComponent data={overallGridExport(sites)} filename="Overall_Grid_All_Sites" label="Export All Grids" format="excel" variant="success" />
        </div>
        <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-sm">
          <thead className="bg-sky-900 text-white"><tr>{["Grid","Sites","Current CA","Below 98%","Actions"].map(h=><th key={h} className="px-4 py-3 text-left text-white">{h}</th>)}</tr></thead>
          <tbody>{overallGridRows.map(g=><React.Fragment key={g.grid}>
            <tr className="border-b border-slate-100 even:bg-sky-50/50">
              <td className="px-4 py-3 font-bold text-slate-900">{g.grid}</td><td className="px-4 py-3">{g.members.length}</td>
              <td className="px-4 py-3"><AvailabilityBadge value={g.ca}/></td><td className="px-4 py-3 font-bold text-rose-600">{g.critical}</td>
              <td className="px-4 py-3"><div className="flex gap-2"><button type="button" onClick={()=>setExpandedOverallGrid(expandedOverallGrid===g.grid?null:g.grid)} className="rounded-lg bg-sky-100 px-3 py-2 font-bold text-sky-800">{expandedOverallGrid===g.grid?"Hide":"View"}</button>
              <ExportButtonComponent data={overallGridExport(g.members)} filename={`Overall_Grid_${g.grid}`} label="Export" format="excel" variant="success" /></div></td>
            </tr>
            {expandedOverallGrid===g.grid && <tr><td colSpan={5} className="bg-slate-50 p-3"><div className="max-h-[520px] overflow-auto"><table className="min-w-[1350px] w-full text-xs">
              <thead className="bg-emerald-900 text-white"><tr>{Object.keys(overallGridExport(g.members)[0] || {}).map(h=><th key={h} className="whitespace-nowrap px-3 py-2 text-left text-white">{h}</th>)}</tr></thead>
              <tbody>{overallGridExport(g.members).sort((a,b)=>parseFloat(String(a["Current Month CA"]))-parseFloat(String(b["Current Month CA"]))).map((r,i)=><tr key={i} className="border-b border-slate-200 even:bg-white">{Object.values(r).map((v,j)=><td key={j} className="whitespace-nowrap px-3 py-2 text-slate-800">{v}</td>)}</tr>)}</tbody>
              </table></div></td></tr>}
          </React.Fragment>)}</tbody>
        </table></div>
      </section>

      {/* Sharing as Guest — OMO-wise summary */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="text-lg font-black text-slate-950">
              Sharing as Guest · OMO-wise Summary
            </h3>
            <p className="mt-1 text-xs font-semibold text-slate-500">
              Guest sites only · OMO-wise performance · Open View to see worst CA sites first with latest 3 days AVB.
            </p>
          </div>
          <div className="rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-extrabold text-blue-700">
            {guestOmoData.rows.reduce((sum, row) => sum + row.sites.length, 0)} Guest Sites
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="bg-[#075b94]">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-black text-white">OMO Name</th>
                <th className="px-4 py-3 text-center text-xs font-black text-white">Guest Sites</th>
                <th className="px-4 py-3 text-center text-xs font-black text-white">Avg CA</th>
                <th className="px-4 py-3 text-center text-xs font-black text-white">CA &lt;98%</th>
                <th className="px-4 py-3 text-center text-xs font-black text-white">Actions</th>
              </tr>
            </thead>

            <tbody>
              {guestOmoData.rows.map((omoRow) => {
                const isOpen = expandedOmo === omoRow.omo;

                return (
                  <Fragment key={omoRow.omo}>
                    <tr className="border-b border-slate-200 even:bg-slate-50/80 hover:bg-blue-50/50">
                      <td className="px-4 py-3 font-extrabold text-slate-950">{omoRow.omo}</td>
                      <td className="px-4 py-3 text-center font-black text-slate-900">{omoRow.sites.length}</td>
                      <td className={`px-4 py-3 text-center font-black ${empCaTextClass(omoRow.avgCa)}`}>
                        {omoRow.avgCa > 0 ? `${omoRow.avgCa.toFixed(2)}%` : "-"}
                      </td>
                      <td className="px-4 py-3 text-center font-black text-red-600">{omoRow.critical}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => setExpandedOmo(isOpen ? null : omoRow.omo)}
                            className="inline-flex items-center gap-1 rounded-md bg-sky-100 px-3 py-1.5 text-xs font-extrabold text-sky-800 hover:bg-sky-200"
                          >
                            {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                            {isOpen ? "Hide" : "View"}
                          </button>

                          <ExportButtonComponent
                            data={guestOmoExport(omoRow)}
                            filename={`Guest_OMO_${omoRow.omo.replace(/[^a-z0-9]+/gi, "_")}`}
                            label="Export"
                            format="excel"
                            variant="success"
                          />
                        </div>
                      </td>
                    </tr>

                    {isOpen && (
                      <tr>
                        <td colSpan={5} className="bg-slate-50 p-4">
                          <div className="overflow-hidden rounded-xl border border-slate-300 bg-white">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
                              <div>
                                <h4 className="font-black text-slate-950">
                                  {omoRow.omo} · Guest Sites ({omoRow.sites.length})
                                </h4>
                                <p className="mt-1 text-xs font-semibold text-slate-500">
                                  Sorted by CA% · Lowest to Highest
                                </p>
                              </div>
                              <div className="text-xs font-bold text-slate-500">
                                Latest AVB:{" "}
                                <span className="text-slate-900">
                                  {guestOmoData.latest3Dates.length
                                    ? guestOmoData.latest3Dates.map(empFormatDailyDateHeader).join(" | ")
                                    : "No populated dates"}
                                </span>
                              </div>
                            </div>

                            <div className="overflow-x-auto">
                              {/* Keep STYLE outside TABLE: <style> directly inside <table> is invalid HTML
                                  and browsers may discard/move it, which caused the white header text. */}
                              <style>{`
                                table.guest-omo-site-table > thead.guest-omo-site-header,
                                table.guest-omo-site-table > thead.guest-omo-site-header > tr,
                                table.guest-omo-site-table > thead.guest-omo-site-header > tr > th {
                                  color: #000000 !important;
                                  opacity: 1 !important;
                                  -webkit-text-fill-color: #000000 !important;
                                }
                              `}</style>
                              <table className="guest-omo-site-table w-full min-w-[1580px] text-sm">
                              <thead className="guest-omo-site-header bg-slate-100 !text-black">
                                  <tr>
                                    <th className="px-3 py-3 text-center text-xs font-black !text-black [color:#000!important] [-webkit-text-fill-color:#000!important]" style={{ color: "#000000" }}>#</th>
                                    <th className="px-3 py-3 text-left text-xs font-black !text-black [color:#000!important] [-webkit-text-fill-color:#000!important]" style={{ color: "#000000" }}>Site ID</th>
                                    <th className="px-3 py-3 text-left text-xs font-black !text-black [color:#000!important] [-webkit-text-fill-color:#000!important]" style={{ color: "#000000" }}>OMO ID</th>
                                    <th className="px-3 py-3 text-center text-xs font-black !text-black [color:#000!important] [-webkit-text-fill-color:#000!important]" style={{ color: "#000000" }}>CA%</th>

                                    {guestOmoData.latest3Dates.map((date) => (
                                      <th
                                        key={date}
                                        className="min-w-[95px] px-3 py-3 text-center text-xs font-black !text-black whitespace-nowrap" style={{ color: "#000000" }}
                                      >
                                        {empFormatDailyDateHeader(date)} AVB
                                      </th>
                                    ))}

                                    <th className="px-3 py-3 text-left text-xs font-black !text-black [color:#000!important] [-webkit-text-fill-color:#000!important]" style={{ color: "#000000" }}>Category</th>
                                    <th className="px-3 py-3 text-center text-xs font-black !text-black [color:#000!important] [-webkit-text-fill-color:#000!important]" style={{ color: "#000000" }}>Sub-Region</th>
                                    <th className="px-3 py-3 text-center text-xs font-black !text-black [color:#000!important] [-webkit-text-fill-color:#000!important]" style={{ color: "#000000" }}>Grid</th>
                                    <th className="px-3 py-3 text-center text-xs font-black !text-black [color:#000!important] [-webkit-text-fill-color:#000!important]" style={{ color: "#000000" }}>DG</th>
                                    <th className="px-3 py-3 text-center text-xs font-black !text-black [color:#000!important] [-webkit-text-fill-color:#000!important]" style={{ color: "#000000" }}>Li-ion</th>
                                    <th className="px-3 py-3 text-center text-xs font-black !text-black [color:#000!important] [-webkit-text-fill-color:#000!important]" style={{ color: "#000000" }}>BB Status</th>
                                    <th className="px-3 py-3 text-left text-xs font-black !text-black [color:#000!important] [-webkit-text-fill-color:#000!important]" style={{ color: "#000000" }}>Cluster Owner</th>
                                    <th className="px-3 py-3 text-left text-xs font-black !text-black [color:#000!important] [-webkit-text-fill-color:#000!important]" style={{ color: "#000000" }}>MS GTL</th>
                                    <th className="px-3 py-3 text-left text-xs font-black !text-black [color:#000!important] [-webkit-text-fill-color:#000!important]" style={{ color: "#000000" }}>Zone Lead</th>
                                  </tr>
                                </thead>

                                <tbody>
                                  {omoRow.sites.map((site, index) => (
                                    <tr
                                      key={`${omoRow.omo}-${site.siteName}`}
                                      className="border-t border-slate-200 even:bg-slate-50/80 hover:bg-blue-50/60"
                                    >
                                      <td className="px-3 py-3 text-center font-bold text-slate-500">{index + 1}</td>
                                      <td className="px-3 py-3 font-black text-blue-700">{site.siteName}</td>
                                      <td className="px-3 py-3 font-bold text-slate-900 whitespace-nowrap">
                                        {guestOmoData.omoIdBySite.get(String(site.siteName ?? "").trim()) || "-"}
                                      </td>
                                      <td className={`px-3 py-3 text-center font-black ${empCaTextClass(Number(site.currentAvb || 0))}`}>
                                        {Number(site.currentAvb || 0) > 0 ? `${Number(site.currentAvb).toFixed(2)}%` : "-"}
                                      </td>

                                      {guestOmoData.latest3Dates.map((date) => {
                                        const value = empGetDailyAvb(site, date);
                                        return (
                                          <td
                                            key={`${site.siteName}-${date}`}
                                            className={`px-3 py-3 text-center font-black whitespace-nowrap ${empCaTextClass(value)}`}
                                          >
                                            {value > 0 ? `${value.toFixed(2)}%` : "-"}
                                          </td>
                                        );
                                      })}

                                      <td className="px-3 py-3 font-bold text-slate-900">{site.revenueCategory || "-"}</td>
                                      <td className="px-3 py-3 text-center font-semibold text-slate-900">{site.subRegion || "-"}</td>
                                      <td className="px-3 py-3 text-center font-semibold text-slate-900">{site.grid || "-"}</td>
                                      <td className="px-3 py-3 text-center font-semibold text-slate-900">{site.dgStatus || site.dgInstalled || "-"}</td>
                                      <td className="px-3 py-3 text-center font-semibold text-slate-900">{site.liIonInstalled || "-"}</td>
                                      <td className="px-3 py-3 text-center font-semibold text-slate-900">{site.bbStatus || "-"}</td>
                                      <td className="px-3 py-3 font-semibold text-slate-900">{site.clusterOwner || "-"}</td>
                                      <td className="px-3 py-3 font-semibold text-slate-900">{site.msGtl || "-"}</td>
                                      <td className="px-3 py-3 font-semibold text-slate-900">{site.zongLead || "-"}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}

              {guestOmoData.rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center font-semibold text-slate-500">
                    No "Sharing as Guest" sites found. Please confirm Sheet1 contains the columns "Sharing Status" and "OMO Name".
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>


    </div>
  );
}

// ============================================================
//  LOADING / ERROR / BANNER
// ============================================================

function LoadingScreen({ onHome }: { onHome: () => void }) {
  return (
    <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center gap-6">
      <motion.div
        animate={{ rotate: 360 }}
        transition={{ duration: 1.5, repeat: Infinity, ease: "linear" }}
        className="w-16 h-16 rounded-full border-4 border-slate-700 border-t-cyan-400"
      />
      <div className="text-center">
        <h2 className="text-xl font-semibold text-white">Loading Dashboard</h2>
        <p className="text-slate-300 text-sm mt-1">Fetching live AVB data from Supabase and preparing dashboard…</p>
        <button onClick={onHome} className="mt-5 rounded-lg bg-cyan-500 px-5 py-2 font-semibold text-slate-950">Return Home</button>
      </div>
    </div>
  );
}

function ErrorScreen({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center gap-6 px-6">
      <div className="w-16 h-16 rounded-full bg-red-500/10 flex items-center justify-center">
        <AlertCircle className="w-8 h-8 text-red-400" />
      </div>
      <div className="text-center max-w-md">
        <h2 className="text-xl font-semibold text-white">Couldn't load the sheet</h2>
        <p className="text-slate-300 text-sm mt-2 break-words">{message}</p>
      </div>
      <button
        onClick={onRetry}
        className="flex items-center gap-2 px-5 py-2.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold rounded-lg transition-colors"
      >
        <RefreshCw className="w-4 h-4" /> Try again
      </button>
    </div>
  );
}

function SectionBanner({ icon, title, subtitle, gradient, className = "" }: { icon: React.ReactNode; title: string; subtitle: string; gradient: string; className?: string }) {
  return (
    <div className={`category-page-banner rounded-2xl bg-gradient-to-r ${gradient} border border-slate-200 p-5 shadow-sm ${className}`}>
      <div className="flex items-center gap-3">
        {icon}
        <div>
          <h3 className="text-slate-900 font-extrabold text-lg" style={{ color: "#102a43" }}>{title}</h3>
          <p className="text-slate-600 text-sm" style={{ color: "#475569" }}>{subtitle}</p>
        </div>
      </div>
    </div>
  );
}

// ============================================================
//  Pre‑Vs‑Post Analysis Component (receives parsed sites)
// ============================================================

function PreVsPostAnalysis({
  sites,
  lastUpdatedDate,
}: {
  sites: SiteData[];
  lastUpdatedDate: string;
}) {
  const [selectedEmployee, setSelectedEmployee] = useState<string>("all");
  const [selectedLevel, setSelectedLevel] = useState<"zongLead" | "msGtl" | "clusterOwner">("zongLead");
  const [expandedStillGrids, setExpandedStillGrids] = useState<Set<string>>(new Set());
  const [expandedNewGrids, setExpandedNewGrids] = useState<Set<string>>(new Set());

  const employeeNames = useMemo(() => {
    const names = new Set<string>();
    sites.forEach((site) => {
      const name = (site[selectedLevel] || "Unassigned").trim();
      if (name !== "Unassigned") {
        names.add(name);
      }
    });
    return Array.from(names).sort();
  }, [sites, selectedLevel]);

  const employeeFilteredSites = useMemo(() => {
    if (selectedEmployee === "all") {
      return sites;
    }
    return sites.filter((site) => {
      const name = (site[selectedLevel] || "Unassigned").trim();
      return name === selectedEmployee;
    });
  }, [sites, selectedEmployee, selectedLevel]);

  const formatDateKey = (date: Date): string => {
    const day = String(date.getDate());
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const month = monthNames[date.getMonth()];
    const year = String(date.getFullYear()).slice(-2);
    return `${day}-${month}-${year}`;
  };

  const getDaySuffix = (day: number): string => {
    if (day > 3 && day < 21) return "th";
    const r = day % 10;
    if (r === 1) return "st";
    if (r === 2) return "nd";
    if (r === 3) return "rd";
    return "th";
  };

  const lastThreeDays = useMemo(() => {
    if (!lastUpdatedDate) return [];
    const parts = lastUpdatedDate.split("-");
    if (parts.length !== 3) return [];
    const day = parseInt(parts[0], 10);
    const monthStr = parts[1];
    const year = parseInt(parts[2], 10) + 2000;
    const monthMap: Record<string, number> = {
      Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5,
      Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11,
    };
    const month = monthMap[monthStr];
    if (month === undefined) return [];
    const baseDate = new Date(year, month, day);
    if (isNaN(baseDate.getTime())) return [];

    const dates: Date[] = [];
    for (let i = 2; i >= 0; i--) {
      const d = new Date(baseDate);
      d.setDate(d.getDate() - i);
      dates.push(d);
    }

    return dates.map((d) => {
      const dateKey = formatDateKey(d);
      const label = `${d.getDate()}${getDaySuffix(d.getDate())} ${d.toLocaleString("default", { month: "long" })}`;
      return { dateKey, label };
    });
  }, [lastUpdatedDate]);

  const worstSites = useMemo(() => {
    const sorted = [...employeeFilteredSites].sort((a, b) => a.currentAvb - b.currentAvb);
    const top10 = sorted.slice(0, 10);
    return top10.map((site) => {
      const data = site.dailyData || {};
      const values = lastThreeDays.map(({ dateKey }) => data[dateKey] || 0);
      const sum = values.reduce((a, b) => a + b, 0);
      const count = values.filter((v) => v > 0).length;
      const avg = count > 0 ? sum / count : 0;
      return { site, values, avg };
    });
  }, [employeeFilteredSites, lastThreeDays]);

  const kpis = useMemo(() => {
    const total = employeeFilteredSites.length;
    const categoryCounts: Record<string, number> = {};
    employeeFilteredSites.forEach((s) => {
      const cat = s.category || "Unknown";
      categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
    });
    const sitesWithPrev = employeeFilteredSites.filter(s => s.previousMonth !== undefined && s.previousMonth > 0);
    const avgPrevMonth = sitesWithPrev.length > 0
      ? sitesWithPrev.reduce((sum, s) => sum + (s.previousMonth || 0), 0) / sitesWithPrev.length
      : 0;
    const avgCurrent = employeeFilteredSites.length > 0
      ? employeeFilteredSites.reduce((sum, s) => sum + s.currentAvb, 0) / employeeFilteredSites.length
      : 0;
    const unstablePrev = employeeFilteredSites.filter((s) => s.oldCase === "Unstable").length;
    const fixedNow = employeeFilteredSites.filter((s) => s.now === "Stable").length;
    const stillUnstable = employeeFilteredSites.filter((s) => s.now === "Still Unstable").length;
    const newUnstable = employeeFilteredSites.filter((s) => s.newCase === "New case").length;
    return { total, categoryCounts, avgPrevMonth, avgCurrent, unstablePrev, fixedNow, stillUnstable, newUnstable };
  }, [employeeFilteredSites]);

  const stillUnstableSites = useMemo(() => employeeFilteredSites.filter((s) => s.now === "Still Unstable"), [employeeFilteredSites]);
  const stillUnstableGridBreakdown = useMemo(() => {
    const map = new Map<string, SiteData[]>();
    stillUnstableSites.forEach((site) => {
      const grid = site.grid || "Unknown";
      if (!map.has(grid)) map.set(grid, []);
      map.get(grid)!.push(site);
    });
    return Array.from(map.entries()).map(([grid, sites]) => ({ grid, count: sites.length, sites })).sort((a, b) => b.count - a.count);
  }, [stillUnstableSites]);

  const newCaseSites = useMemo(() => employeeFilteredSites.filter((s) => s.newCase === "New case"), [employeeFilteredSites]);
  const newCaseGridBreakdown = useMemo(() => {
    const map = new Map<string, SiteData[]>();
    newCaseSites.forEach((site) => {
      const grid = site.grid || "Unknown";
      if (!map.has(grid)) map.set(grid, []);
      map.get(grid)!.push(site);
    });
    return Array.from(map.entries()).map(([grid, sites]) => ({ grid, count: sites.length, sites })).sort((a, b) => b.count - a.count);
  }, [newCaseSites]);

  const toggleStillGrid = (grid: string) => {
    setExpandedStillGrids((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(grid)) newSet.delete(grid);
      else newSet.add(grid);
      return newSet;
    });
  };

  const toggleNewGrid = (grid: string) => {
    setExpandedNewGrids((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(grid)) newSet.delete(grid);
      else newSet.add(grid);
      return newSet;
    });
  };

  const nowBadge = (value: string | undefined) => {
    const v = value || "";
    if (v === "Stable") return <span className="bg-emerald-500/20 text-emerald-400 px-2 py-0.5 rounded text-xs">Stable</span>;
    if (v === "Still Unstable") return <span className="bg-red-500/20 text-red-400 px-2 py-0.5 rounded text-xs">Still Unstable</span>;
    return <span className="bg-slate-500/20 text-slate-400 px-2 py-0.5 rounded text-xs">{v || "-"}</span>;
  };

  const newCaseBadge = (value: string | undefined) => {
    const v = value || "";
    if (v === "New case") return <span className="bg-red-500/20 text-red-400 px-2 py-0.5 rounded text-xs">New case</span>;
    return <span className="bg-slate-500/20 text-slate-400 px-2 py-0.5 rounded text-xs">{v || "-"}</span>;
  };

  const worstExportData = useMemo(() => {
    return worstSites.map(({ site, values, avg }, i) => ({
      Rank: i + 1,
      "Site ID": site.siteName,
      Category: site.category || "Unknown",
      "Sub-Region": site.subRegion,
      Grid: site.grid,
      "Cluster Owner": site.clusterOwner || "-",
      "MS GTL": site.msGtl || "-",
      "Zone Lead": site.zongLead || "-",
      "Prev Month CA": site.previousMonth?.toFixed(2) || "-",
      "Old Case": site.oldCase || "-",
      Now: site.now || "-",
      "New Case": site.newCase || "-",
      ...Object.fromEntries(lastThreeDays.map(({ label }, idx) => [label, values[idx]?.toFixed(2) || "-"])),
      "Last 3 Days Avg": avg.toFixed(2) + "%",
      "Current CA%": site.currentAvb?.toFixed(2) || "-",
    }));
  }, [worstSites, lastThreeDays]);

  const allExportData = useMemo(() => {
    return employeeFilteredSites.map((site) => ({
      "Site ID": site.siteName,
      Category: site.category || "Unknown",
      "Sub-Region": site.subRegion,
      Grid: site.grid,
      "Cluster Owner": site.clusterOwner || "-",
      "MS GTL": site.msGtl || "-",
      "Zone Lead": site.zongLead || "-",
      "Prev Month CA": site.previousMonth?.toFixed(2) || "-",
      "Old Case": site.oldCase || "-",
      Now: site.now || "-",
      "New Case": site.newCase || "-",
      "Current CA%": site.currentAvb?.toFixed(2) || "-",
    }));
  }, [employeeFilteredSites]);

  const stillUnstableExport = useMemo(() => {
    return stillUnstableSites
      .slice()
      .sort((a, b) => a.currentAvb - b.currentAvb)
      .map((site) => {
        const row: Record<string, any> = {
          "Site ID": site.siteName,
          Grid: site.grid || "Unknown",
          "Sub-Region": site.subRegion,
          "Cluster Owner": site.clusterOwner || "-",
          "MS GTL": site.msGtl || "-",
          "Zone Lead": site.zongLead || "-",
          "Current CA%": site.currentAvb?.toFixed(2) || "-",
        };

        lastThreeDays.forEach(({ label, dateKey }) => {
          const value = site.dailyData?.[dateKey] || 0;
          row[label] = value > 0 ? value.toFixed(2) : "-";
        });

        row["Prev Month"] = site.previousMonth?.toFixed(2) || "-";
        row["Old Case"] = site.oldCase || "-";
        row["Now"] = site.now || "-";
        return row;
      });
  }, [stillUnstableSites, lastThreeDays]);

  const newCaseExport = useMemo(() => {
    return newCaseSites.map((site) => ({
      "Site ID": site.siteName,
      Grid: site.grid || "Unknown",
      "Sub-Region": site.subRegion,
      "Cluster Owner": site.clusterOwner || "-",
      "MS GTL": site.msGtl || "-",
      "Zone Lead": site.zongLead || "-",
      "Current CA%": site.currentAvb?.toFixed(2) || "-",
      "Prev Month": site.previousMonth?.toFixed(2) || "-",
      "Old Case": site.oldCase || "-",
    }));
  }, [newCaseSites]);

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="max-w-[1600px] mx-auto space-y-6">
      {/* Header */}
      <div className="bg-gradient-to-r from-purple-500/10 to-pink-500/10 border border-purple-500/20 rounded-xl p-6">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">Plat+ and DG Sites Pre Vs Post Analysis</h2>
            <p className="text-slate-300 text-sm">{employeeFilteredSites.length} sites in total</p>
            <p className="text-xs text-slate-500 mt-1">Comparing July (Pre) vs August (Post) performance</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <ExportButtonComponent data={allExportData} filename="pre_vs_post_all_sites" label="Export All" format="excel" variant="primary" />
            <ExportButtonComponent data={worstExportData} filename="pre_vs_post_worst_10" label="Export Worst 10" format="excel" variant="danger" />
            <ExportButtonComponent data={stillUnstableExport} filename="pre_vs_post_still_unstable" label="Export Still Unstable" format="excel" variant="secondary" />
            <ExportButtonComponent data={newCaseExport} filename="pre_vs_post_new_case" label="Export New Case" format="excel" variant="secondary" />
          </div>
        </div>
      </div>

      {/* Employee Filter */}
      <div className="bg-slate-800 border border-slate-700 rounded-xl p-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-slate-400" />
              <span className="text-xs text-slate-400 font-medium">Filter by Employee:</span>
            </div>
            <div className="flex gap-1 bg-slate-900 rounded-lg p-1 border border-slate-700">
              {[
                { id: "zongLead" as const, label: "Zone Lead" },
                { id: "msGtl" as const, label: "MS GTL" },
                { id: "clusterOwner" as const, label: "Cluster Owner" },
              ].map((lvl) => (
                <button
                  key={lvl.id}
                  onClick={() => setSelectedLevel(lvl.id)}
                  className={`px-2 py-1 rounded-md text-[10px] font-medium transition-colors ${selectedLevel === lvl.id ? "bg-purple-500/20 text-purple-400" : "text-slate-400 hover:text-slate-200"}`}
                >
                  {lvl.label}
                </button>
              ))}
            </div>
            <select
              value={selectedEmployee}
              onChange={(e) => setSelectedEmployee(e.target.value)}
              className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-sm text-slate-200 focus:border-purple-500 outline-none min-w-[180px]"
            >
              <option value="all">All Employees ({employeeNames.length})</option>
              {employeeNames.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
            {selectedEmployee !== "all" && (
              <button onClick={() => setSelectedEmployee("all")} className="flex items-center gap-1 px-2 py-1 rounded text-xs bg-red-500/10 hover:bg-red-500/20 text-red-400 transition-colors">
                <X className="w-3 h-3" /> Clear
              </button>
            )}
          </div>
          <div className="text-xs text-slate-500">
            Showing {employeeFilteredSites.length} sites
            {selectedEmployee !== "all" && <span className="text-purple-400 ml-1">· Filtered: {selectedEmployee}</span>}
          </div>
        </div>
      </div>

      {/* Category Breakdown */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {Object.entries(kpis.categoryCounts).map(([cat, count]) => (
          <div key={cat} className="bg-slate-800 border border-slate-700 rounded-xl p-4">
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-400">{cat}</span>
              <span className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">{count}</span>
            </div>
          </div>
        ))}
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-7 gap-4">
        <KpiCard label="Total Sites" value={kpis.total} icon={<MapPin className="w-5 h-5 text-blue-400" />} color="blue" />
        <KpiCard label="Avg Pre Month CA" value={kpis.avgPrevMonth > 0 ? `${kpis.avgPrevMonth.toFixed(2)}%` : "—"} icon={<TrendingDown className="w-5 h-5 text-amber-400" />} color="amber" />
        <KpiCard label="Avg Current CA" value={kpis.avgCurrent > 0 ? `${kpis.avgCurrent.toFixed(2)}%` : "—"} icon={<TrendingUp className="w-5 h-5 text-emerald-400" />} color="emerald" />
        <KpiCard label="Unstable Pre Month" value={kpis.unstablePrev} icon={<AlertTriangle className="w-5 h-5 text-red-400" />} color="red" />
        <KpiCard label="Fixed (Now Stable)" value={kpis.fixedNow} icon={<CheckCircle2 className="w-5 h-5 text-green-400" />} color="green" />
        <KpiCard label="Still Unstable" value={kpis.stillUnstable} icon={<AlertCircle className="w-5 h-5 text-orange-400" />} color="orange" />
        <KpiCard label="New Unstable" value={kpis.newUnstable} icon={<AlertCircle className="w-5 h-5 text-red-400" />} color="red" />
      </div>

      {/* Worst 10 */}
      <div className="bg-slate-800 border border-slate-700 rounded-xl p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-red-400" />
            <h4 className="text-lg font-semibold text-white">Worst 10 Sites by Current CA%</h4>
            <span className="text-xs text-slate-500">({selectedEmployee === "all" ? "All Employees" : selectedEmployee})</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-500">Sorted by CA% (Lowest to Highest)</span>
            {worstSites.length > 0 && <ExportButtonComponent data={worstExportData} filename="pre_vs_post_worst_10" label="Export" format="excel" variant="danger" />}
          </div>
        </div>
        {worstSites.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-red-500/30">
                  <th className="text-center py-2 px-2 text-slate-400 font-medium">#</th>
                  <th className="text-left py-2 px-3 text-slate-400 font-medium">Site ID</th>
                  <th className="text-left py-2 px-3 text-slate-400 font-medium">Category</th>
                  <th className="text-left py-2 px-3 text-slate-400 font-medium">Sub-Region</th>
                  <th className="text-left py-2 px-3 text-slate-400 font-medium">Grid</th>
                  <th className="text-left py-2 px-3 text-slate-400 font-medium">Cluster Owner</th>
                  <th className="text-left py-2 px-3 text-slate-400 font-medium">MS GTL</th>
                  <th className="text-left py-2 px-3 text-slate-400 font-medium">Zone Lead</th>
                  <th className="text-center py-2 px-3 text-slate-400 font-medium">Prev Month</th>
                  <th className="text-center py-2 px-3 text-slate-400 font-medium">Old Case</th>
                  <th className="text-center py-2 px-3 text-slate-400 font-medium">Now</th>
                  <th className="text-center py-2 px-3 text-slate-400 font-medium">New Case</th>
                  {lastThreeDays.map(({ label }, idx) => <th key={idx} className="text-center py-2 px-3 text-slate-400 font-medium">{label}</th>)}
                  <th className="text-center py-2 px-3 text-slate-400 font-medium">Last 3 Days Avg</th>
                  <th className="text-center py-2 px-3 text-slate-400 font-medium">Current CA%</th>
                </tr>
              </thead>
              <tbody>
                {worstSites.map(({ site, values, avg }, i) => (
                  <tr key={site.siteName} className="border-b border-slate-700/50 hover:bg-slate-800/50 transition-colors">
                    <td className="py-2 px-2 text-center text-slate-500">{i + 1}</td>
                    <td className="py-2 px-3 text-cyan-300 font-mono">{site.siteName}</td>
                    <td className="py-2 px-3"><CategoryBadge category={site.category || "Unknown"} /></td>
                    <td className="py-2 px-3 text-slate-400">{site.subRegion}</td>
                    <td className="py-2 px-3 text-slate-300">{site.grid}</td>
                    <td className="py-2 px-3 text-slate-300">{site.clusterOwner || "-"}</td>
                    <td className="py-2 px-3 text-slate-300">{site.msGtl || "-"}</td>
                    <td className="py-2 px-3 text-slate-300">{site.zongLead || "-"}</td>
                    <td className="py-2 px-3 text-center text-slate-300">{site.previousMonth?.toFixed(2) || "-"}</td>
                    <td className="py-2 px-3 text-center"><span className={`text-xs px-2 py-0.5 rounded ${site.oldCase === "Stable" ? "bg-emerald-500/20 text-emerald-400" : "bg-red-500/20 text-red-400"}`}>{site.oldCase || "-"}</span></td>
                    <td className="py-2 px-3 text-center">{nowBadge(site.now)}</td>
                    <td className="py-2 px-3 text-center">{newCaseBadge(site.newCase)}</td>
                    {values.map((val, idx) => <td key={idx} className="py-2 px-3 text-center text-slate-300">{val?.toFixed(2) || "-"}</td>)}
                    <td className={`py-2 px-3 text-center font-bold ${avg < 98 ? "text-red-400" : "text-amber-400"}`}>{avg.toFixed(2)}%</td>
                    <td className="py-2 px-3 text-center text-slate-300">{site.currentAvb.toFixed(2)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-center py-8 text-slate-500">No sites available for the selected filter.</div>
        )}
      </div>

      {/* Still Unstable by Grid */}
      <div className="bg-amber-500/5 border border-amber-500/30 rounded-xl p-4">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-5 h-5 text-amber-400" />
            <h4 className="text-lg font-semibold text-white">Still Unstable Sites by Grid</h4>
            <span className="text-xs text-slate-500">({stillUnstableSites.length} sites · {stillUnstableGridBreakdown.length} grids · Worst CA shown first)</span>
          </div>
          {stillUnstableSites.length > 0 && <ExportButtonComponent data={stillUnstableExport} filename="pre_vs_post_still_unstable" label="Export All" format="excel" variant="secondary" />}
        </div>
        {stillUnstableSites.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-amber-500/30"><th className="text-left py-2 px-3 text-slate-400 font-medium">Grid</th><th className="text-center py-2 px-3 text-slate-400 font-medium">Count</th><th className="text-center py-2 px-3 text-slate-400 font-medium">Actions</th></tr></thead>
              <tbody>
                {stillUnstableGridBreakdown.map(({ grid, count, sites: gridSites }) => {
                  const isExpanded = expandedStillGrids.has(grid);
                  return (
                    <Fragment key={grid}>
                      <tr className="border-b border-slate-700/50 hover:bg-slate-800/30 transition-colors">
                        <td className="py-2 px-3 text-slate-200 font-medium">{grid}</td>
                        <td className="py-2 px-3 text-center text-slate-300">{count}</td>
                        <td className="py-2 px-3 text-center">
                          <button onClick={() => toggleStillGrid(grid)} className="inline-flex items-center gap-1 px-3 py-1 rounded bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 text-xs transition-colors">
                            {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                            {isExpanded ? "Hide" : "View"}
                          </button>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr><td colSpan={3} className="px-3 py-2 bg-slate-900/40">
                          <div className="overflow-x-auto">
                            <table className="w-full text-xs">
                              <thead>
                                <tr className="border-b border-slate-700">
                                  <th className="text-left py-1 px-2 text-slate-500">Site ID</th>
                                  <th className="text-left py-1 px-2 text-slate-500">Sub-Region</th>
                                  <th className="text-left py-1 px-2 text-slate-500">Cluster Owner</th>
                                  <th className="text-left py-1 px-2 text-slate-500">MS GTL</th>
                                  <th className="text-left py-1 px-2 text-slate-500">Zone Lead</th>
                                  <th className="text-center py-1 px-2 text-slate-500">Current CA%</th>
                                  {lastThreeDays.map(({ label }) => (
                                    <th key={label} className="text-center py-1 px-2 text-slate-500 whitespace-nowrap">
                                      {label}
                                    </th>
                                  ))}
                                  <th className="text-center py-1 px-2 text-slate-500">Prev Month</th>
                                  <th className="text-center py-1 px-2 text-slate-500">Old Case</th>
                                  <th className="text-center py-1 px-2 text-slate-500">Now</th>
                                </tr>
                              </thead>
                              <tbody>
                                {gridSites
                                  .slice()
                                  .sort((a, b) => a.currentAvb - b.currentAvb)
                                  .map((site) => (
                                    <tr key={site.siteName} className="border-b border-slate-800">
                                      <td className="py-1 px-2 text-cyan-300 font-mono">{site.siteName}</td>
                                      <td className="py-1 px-2 text-slate-300">{site.subRegion}</td>
                                      <td className="py-1 px-2 text-slate-300">{site.clusterOwner || "-"}</td>
                                      <td className="py-1 px-2 text-slate-300">{site.msGtl || "-"}</td>
                                      <td className="py-1 px-2 text-slate-300">{site.zongLead || "-"}</td>
                                      <td className="py-1 px-2 text-center text-red-400 font-bold">
                                        {site.currentAvb.toFixed(2)}%
                                      </td>
                                      {lastThreeDays.map(({ dateKey }) => {
                                        const value = site.dailyData?.[dateKey] || 0;
                                        return (
                                          <td
                                            key={dateKey}
                                            className={`py-1 px-2 text-center font-medium ${
                                              value > 0 && value < 98
                                                ? "text-red-400"
                                                : value >= 98
                                                  ? "text-emerald-400"
                                                  : "text-slate-600"
                                            }`}
                                          >
                                            {value > 0 ? `${value.toFixed(2)}%` : "-"}
                                          </td>
                                        );
                                      })}
                                      <td className="py-1 px-2 text-center text-slate-300">
                                        {site.previousMonth?.toFixed(2) || "-"}
                                      </td>
                                      <td className="py-1 px-2 text-center">
                                        <span className="text-xs px-2 py-0.5 rounded bg-red-500/20 text-red-400">
                                          Unstable
                                        </span>
                                      </td>
                                      <td className="py-1 px-2 text-center">{nowBadge(site.now)}</td>
                                    </tr>
                                  ))}
                              </tbody>
                            </table>
                          </div>
                        </td></tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-center py-8 text-slate-500"><CheckCircle2 className="w-8 h-8 mx-auto mb-2 opacity-50 text-emerald-400" /><p>No still unstable sites! 🎉</p></div>
        )}
      </div>

      {/* New Case by Grid */}
      <div className="bg-red-500/5 border border-red-500/30 rounded-xl p-4">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-5 h-5 text-red-400" />
            <h4 className="text-lg font-semibold text-white">New Case Sites by Grid</h4>
            <span className="text-xs text-slate-500">({newCaseSites.length} sites · {newCaseGridBreakdown.length} grids)</span>
          </div>
          {newCaseSites.length > 0 && <ExportButtonComponent data={newCaseExport} filename="pre_vs_post_new_case" label="Export All" format="excel" variant="secondary" />}
        </div>
        {newCaseSites.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-red-500/30"><th className="text-left py-2 px-3 text-slate-400 font-medium">Grid</th><th className="text-center py-2 px-3 text-slate-400 font-medium">Count</th><th className="text-center py-2 px-3 text-slate-400 font-medium">Actions</th></tr></thead>
              <tbody>
                {newCaseGridBreakdown.map(({ grid, count, sites: gridSites }) => {
                  const isExpanded = expandedNewGrids.has(grid);
                  return (
                    <Fragment key={grid}>
                      <tr className="border-b border-slate-700/50 hover:bg-slate-800/30 transition-colors">
                        <td className="py-2 px-3 text-slate-200 font-medium">{grid}</td>
                        <td className="py-2 px-3 text-center text-slate-300">{count}</td>
                        <td className="py-2 px-3 text-center">
                          <button onClick={() => toggleNewGrid(grid)} className="inline-flex items-center gap-1 px-3 py-1 rounded bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs transition-colors">
                            {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                            {isExpanded ? "Hide" : "View"}
                          </button>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr><td colSpan={3} className="px-3 py-2 bg-slate-900/40">
                          <div className="overflow-x-auto">
                            <table className="w-full text-xs">
                              <thead><tr className="border-b border-slate-700"><th className="text-left py-1 px-2 text-slate-500">Site ID</th><th className="text-left py-1 px-2 text-slate-500">Sub-Region</th><th className="text-left py-1 px-2 text-slate-500">Cluster Owner</th><th className="text-left py-1 px-2 text-slate-500">MS GTL</th><th className="text-left py-1 px-2 text-slate-500">Zone Lead</th><th className="text-center py-1 px-2 text-slate-500">Current CA%</th><th className="text-center py-1 px-2 text-slate-500">Prev Month</th><th className="text-center py-1 px-2 text-slate-500">Old Case</th><th className="text-center py-1 px-2 text-slate-500">New Case</th></tr></thead>
                              <tbody>
                                {gridSites.map((site) => (
                                  <tr key={site.siteName} className="border-b border-slate-800">
                                    <td className="py-1 px-2 text-cyan-300 font-mono">{site.siteName}</td>
                                    <td className="py-1 px-2 text-slate-300">{site.subRegion}</td>
                                    <td className="py-1 px-2 text-slate-300">{site.clusterOwner || "-"}</td>
                                    <td className="py-1 px-2 text-slate-300">{site.msGtl || "-"}</td>
                                    <td className="py-1 px-2 text-slate-300">{site.zongLead || "-"}</td>
                                    <td className="py-1 px-2 text-center text-red-400 font-medium">{site.currentAvb.toFixed(2)}%</td>
                                    <td className="py-1 px-2 text-center text-slate-300">{site.previousMonth?.toFixed(2) || "-"}</td>
                                    <td className="py-1 px-2 text-center"><span className="text-xs px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400">{site.oldCase || "Stable"}</span></td>
                                    <td className="py-1 px-2 text-center">{newCaseBadge(site.newCase)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </td></tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-center py-8 text-slate-500"><CheckCircle2 className="w-8 h-8 mx-auto mb-2 opacity-50 text-emerald-400" /><p>No new cases found! 🎉</p></div>
        )}
      </div>
    </motion.div>
  );
}


// ============================================================
//  5G SITES PAGE
//  Uses the same full analysis as Platinum+ / PGS
// ============================================================

function FiveGPage({
  data,
  lastUpdatedDate,
  lastColumnIndex = 0,
}: {
  data: SheetPayload | null;
  lastUpdatedDate: string;
  lastColumnIndex?: number;
}) {
  const fiveGSites = useMemo<SiteData[]>(() => {
    if (!data || !data.rows) return [];
    return data.rows.map(normalizeRow);
  }, [data]);

  if (!data) {
    return (
      <div className="bg-slate-800 border border-slate-700 rounded-xl p-10 text-center">
        <Radio className="w-10 h-10 text-slate-500 mx-auto mb-3" />
        <h3 className="text-lg font-semibold text-white">5G Data Not Available</h3>
        <p className="text-sm text-slate-400 mt-1">
          The 5G worksheet could not be loaded from the active-month workbook.
        </p>
      </div>
    );
  }

  return (
    <CategoryPage
      sites={fiveGSites}
      title="5G Sites"
      description={`${fiveGSites.length} sites available in the 5G worksheet`}
      threshold={98}
      color="#06b6d4"
      filterFn={() => true}
      lastUpdatedDate={lastUpdatedDate}
      lastColumnIndex={lastColumnIndex}
    />
  );
}

// ============================================================
//  KPI CARD HELPER
// ============================================================

function KpiCard({ label, value, icon, color }: { label: string; value: string | number; icon: React.ReactNode; color: string }) {
  const colorMap: Record<string, string> = {
    blue: "bg-blue-500/20 text-blue-400",
    amber: "bg-amber-500/20 text-amber-400",
    emerald: "bg-emerald-500/20 text-emerald-400",
    red: "bg-red-500/20 text-red-400",
    green: "bg-green-500/20 text-green-400",
    orange: "bg-orange-500/20 text-orange-400",
  };
  return (
    <div className="bg-slate-800 border border-slate-700 rounded-xl p-4">
      <div className="flex items-center gap-3">
        <div className={`w-10 h-10 rounded-lg ${colorMap[color]} flex items-center justify-center`}>{icon}</div>
        <div>
          <div className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">{value}</div>
          <div className="text-xs text-slate-400">{label}</div>
        </div>
      </div>
    </div>
  );
}

function parseFloatSafe(v: string | undefined): number {
  if (!v) return 0;
  const cleaned = v.toString().replace(/[^0-9.]/g, "");
  const n = parseFloat(cleaned);
  return isNaN(n) ? 0 : n;
}

// Parse daily CA / load-shedding columns directly from the active month's raw row.
// This keeps Site Query independent from any month-specific date logic inside normalizeRow.
function normalizeDailyDateKey(rawHeader: string): string | null {
  const header = rawHeader.trim();
  const monthMap: Record<string, string> = {
    jan: "Jan", feb: "Feb", mar: "Mar", apr: "Apr", may: "May", jun: "Jun",
    jul: "Jul", aug: "Aug", sep: "Sep", oct: "Oct", nov: "Nov", dec: "Dec",
  };

  // 1-Sep-26 / 01-Sep-2026 (also accepts spaces or slashes around month text)
  const named = header.match(/^(\d{1,2})[-\s\/]+([A-Za-z]{3,9})[-\s\/]+(\d{2}|\d{4})$/);
  if (named) {
    const day = parseInt(named[1], 10);
    const month = monthMap[named[2].slice(0, 3).toLowerCase()];
    if (!month || day < 1 || day > 31) return null;
    const year = named[3].length === 4 ? named[3].slice(-2) : named[3];
    return `${day}-${month}-${year}`;
  }

  return null;
}

function extractDailySeries(row: Record<string, any>): {
  dailyData: Record<string, number>;
  dailyLs: Record<string, number>;
} {
  const dailyData: Record<string, number> = {};
  const dailyLs: Record<string, number> = {};

  for (const [rawKey, rawValue] of Object.entries(row || {})) {
    const key = rawKey.trim();

    // Main AVB sheet daily columns: 1-Sep-26, 2-Sep-26, etc.
    const directDate = normalizeDailyDateKey(key);
    if (directDate) {
      const value = parseFloatSafe(rawValue == null ? "" : String(rawValue));
      // Keep 0 as a valid daily value too; the chart can still render when LS exists.
      if (rawValue !== "" && rawValue != null) dailyData[directDate] = value;
      continue;
    }

    // Also support LS headers if/when they are present in the workbook, e.g.
    // "LS 1-Sep-26", "Load Shedding 1-Sep-26", "1-Sep-26 LS".
    const lsMatch = key.match(/^(?:LS|Load\s*Shedding(?:\s*\(hrs?\))?)\s*[-:_]?\s*(.+)$/i)
      || key.match(/^(.+?)\s*[-:_]?\s*(?:LS|Load\s*Shedding(?:\s*\(hrs?\))?)$/i);

    if (lsMatch) {
      const dateKey = normalizeDailyDateKey(lsMatch[1]);
      if (dateKey) {
        const value = parseFloatSafe(rawValue == null ? "" : String(rawValue));
        if (rawValue !== "" && rawValue != null) dailyLs[dateKey] = value;
      }
    }
  }

  return { dailyData, dailyLs };
}

// ============================================================
//  LOGIN SCREEN
// ============================================================

function LoginScreen({ onLogin }: { onLogin: (success: boolean) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const env = (import.meta as any).env || {};
    const base = String(env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
    const key = String(env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || "");
    if (!base || !key) { setError("Missing Supabase environment configuration (URL / publishable key)."); return; }
    if (!username.trim() || !password) { setError("Enter your username or email and password."); return; }
    setLoading(true);
    try {
      const res = await fetch(`${base}/auth/v1/token?grant_type=password`, {
        method: "POST", headers: { apikey: key, "Content-Type": "application/json" },
        body: JSON.stringify({ email: username.trim().toLowerCase() === "c1nar" ? "irfanlink4u@gmail.com" : username.trim(), password })
      });
      const data = await res.json();
      if (!res.ok || !data.access_token) throw new Error(res.status === 400 ? "Supabase password is incorrect for this account. Use the password set in Supabase Authentication, or reset it." : (data.msg || data.error_description || data.message || `Login failed (HTTP ${res.status})`));
      data.expires_at = Math.floor(Date.now() / 1000) + Number(data.expires_in || 3600);
      sessionStorage.setItem("cell_avb_supabase_session", JSON.stringify(data));
      onLogin(true);
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to sign in to Supabase"); }
    finally { setLoading(false); }
  };

  return (
    <div className="min-h-screen relative flex items-center justify-center overflow-hidden">
      <div className="absolute inset-0 z-0" style={{ backgroundImage: `url('/zong 5G.png')`, backgroundSize: 'cover', backgroundPosition: 'center' }} />
      <div className="absolute inset-0 z-1 bg-black/70" />
      <motion.div initial={{ opacity: 0, y: -30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: "easeOut" }} className="relative z-10 w-full max-w-md px-6">
        <div className="bg-slate-800/90 backdrop-blur-xl border border-slate-700/60 rounded-2xl p-8 shadow-2xl">
          <div className="text-center mb-8">
            <h2 className="text-3xl font-bold text-white">Welcome Back</h2>
            <p className="text-slate-300 text-sm mt-2">Sign in to access the C1 & C6 Dashboard</p>
          </div>
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1.5">Username</label>
              <input type="text" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="c1nar or Supabase email" className="w-full px-4 py-3 rounded-lg bg-slate-900/60 border border-slate-700 focus:border-cyan-500 outline-none text-white placeholder:text-slate-500 transition-colors" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1.5">Password</label>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter your password" className="w-full px-4 py-3 rounded-lg bg-slate-900/60 border border-slate-700 focus:border-cyan-500 outline-none text-white placeholder:text-slate-500 transition-colors" />
            </div>
            {error && <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} className="bg-red-500/10 border border-red-500/30 text-red-400 text-sm px-4 py-2.5 rounded-lg">{error}</motion.div>}
            <button type="submit" disabled={loading} className="w-full py-3.5 rounded-lg bg-gradient-to-r from-cyan-500 to-blue-500 hover:opacity-90 text-white font-bold text-lg transition-all shadow-lg shadow-cyan-500/20 disabled:opacity-50 flex items-center justify-center">
              {loading ? <RefreshCw className="w-5 h-5 animate-spin" /> : "Sign In"}
            </button>
          </form>
        </div>
      </motion.div>
    </div>
  );
}

// ============================================================
//  MAIN APP
// ============================================================

const normalizeDateLabel = (value: string): string => {
  if (!value) return "";
  const raw = String(value).trim();
  const dmy = raw.match(/^(\d{1,2})[-\/\s](Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[-\/\s](\d{2,4})$/i);
  if (dmy) {
    const day = dmy[1].padStart(2, "0");
    const month = dmy[2].charAt(0).toUpperCase() + dmy[2].slice(1, 3).toLowerCase();
    let year = dmy[3];
    if (year.length === 4) year = year.slice(-2);
    return `${day}-${month}-${year}`;
  }
  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return `${String(parsed.getDate()).padStart(2, "0")}-${months[parsed.getMonth()]}-${String(parsed.getFullYear()).slice(-2)}`;
  }
  return raw;
};

// Local-first, user-scoped IndexedDB. Supabase is contacted only by explicit Sync Data.
const AVB_DB_NAME = "cell-avb-offline-v1";
const AVB_STORE = "snapshots";
type AvbSnapshot = { key: string; payload: SheetPayload; syncedAt: string };
const avbUserScope = (): string => {
  try { const s = JSON.parse(sessionStorage.getItem("cell_avb_supabase_session") || "null"); return String(s?.user?.id || "unknown"); }
  catch { return "unknown"; }
};
const avbCacheKey = (name: string): string => `${avbUserScope()}:${name}`;
function openAvbDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(AVB_DB_NAME, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(AVB_STORE)) req.result.createObjectStore(AVB_STORE, { keyPath: "key" }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB unavailable"));
  });
}
async function readAvbCache(name: string): Promise<AvbSnapshot | null> {
  const db = await openAvbDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(AVB_STORE, "readonly");
    const req = tx.objectStore(AVB_STORE).get(avbCacheKey(name));
    req.onsuccess = () => resolve((req.result as AvbSnapshot | undefined) || null);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}
async function saveAvbCaches(entries: Array<{ name: string; payload: SheetPayload }>): Promise<void> {
  const db = await openAvbDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(AVB_STORE, "readwrite");
    const syncedAt = new Date().toISOString();
    for (const entry of entries) tx.objectStore(AVB_STORE).put({ key: avbCacheKey(entry.name), payload: entry.payload, syncedAt } as AvbSnapshot);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error); };
  });
}


// Shared presentation-only heatmap for rendered KPI tiles and numeric summary columns.
function usePortalHeatmap(){
 useEffect(()=>{
  const palette={good:["#dcfce7","#166534"],warn:["#fef3c7","#92400e"],bad:["#fee2e2","#991b1b"],missing:["#f1f5f9","#64748b"],info:["#dbeafe","#1e40af"]};
  const parse=(s:string)=>{const t=s.trim().replace(/,/g,"");return /^[-+]?\d+(\.\d+)?\s*%?$/.test(t)?Number(t.replace("%","")):null;};
  const tone=(label:string,n:number|null):keyof typeof palette=>{
   if(n===null)return "missing";
   if(/healthy|recovered|resolved|backup ok|saving/i.test(label))return "good";
   if(/\b(?:ca|cell avb|cell availability)\b/i.test(label)&&!/count|sites|days|below|change|delta|improv|loss|drop/i.test(label))return n>=98?"good":n>=95?"warn":"bad";
   if(/backup.*(?:min|minutes)|(?:min|minutes).*backup/i.test(label)&&!/sites|count/i.test(label))return n>=120?"good":"bad";
   if(/\b(?:nok|faulty|critical|below base|unresolved|missing phase|smr shortage|eass not reporting)\b/i.test(label)&&!/total sites|revenue/i.test(label))return n===0?"good":"bad";
   return "info";
  };
  const paint=(el:HTMLElement,label:string,n:number|null,max?:number)=>{
   const t=tone(label,n);const [bg,fg]=palette[t];
   el.style.setProperty("--portal-heat-bg",t==="info"&&max&&n!==null&&n>=0?`hsl(205 78% ${96-23*Math.min(1,n/max)}%)`:bg);
   el.style.setProperty("--portal-heat-fg",fg);el.dataset.portalHeat="1";
  };
  const run=()=>{
   document.querySelectorAll<HTMLTableElement>("table").forEach(table=>{
    const head=table.tHead;if(!head||head.rows.length!==1)return;
    const headers=Array.from(head.rows[0].cells);if(headers.some(h=>h.colSpan!==1))return;
    const rows=Array.from(table.tBodies).flatMap(b=>Array.from(b.rows)).filter(r=>r.cells.length===headers.length&&Array.from(r.cells).every(c=>c.colSpan===1));
    headers.forEach((h,i)=>{const label=h.textContent||"";if(!/\b(ca|avb|availability|backup|uplift|dispersion|balance|fuel|sites|count|nok|alarms|variance|score|saving|units|phase|shortage|pending|resolved|recovered|total|share)\b/i.test(label)||/site id|site name|date|time|ticket|grid|rank|serial|remarks/i.test(label))return;
     const vals=rows.map(r=>parse(r.cells[i].textContent||""));const max=vals.reduce<number>((m,v)=>Math.max(m,v??0),1);
     rows.forEach((r,j)=>{const c=r.cells[i],v=vals[j];if(c.style.backgroundColor||c.querySelector("button,input,select,a")||/bg-(red|green|emerald|amber|orange|rose|yellow)-/.test(c.className))return;if(v!==null||/^(—|–|N\/A)$/i.test((c.textContent||"").trim()))paint(c,label,v,max);});
    });
   });
   document.querySelectorAll<HTMLElement>('[class*="rounded"]').forEach(card=>{
    if(card.tagName!=="DIV"&&card.tagName!=="BUTTON")return;
    if(card.querySelector("table,input,select,canvas")||card.style.backgroundColor)return;
    const values=Array.from(card.querySelectorAll<HTMLElement>('[class*="text-2xl"],[class*="text-3xl"],[class*="text-4xl"]')).filter(v=>!v.querySelector('[class*="text-2xl"],[class*="text-3xl"],[class*="text-4xl"]'));
    if(values.length!==1)return;const value=values[0];const label=(card.textContent||"").replace(value.textContent||"","").trim();if(!label||label.length>90||! /ca\b|avb|availability|backup|fuel|uplift|dispersion|balance|sites|alarms|nok|variance|score|saving|units|phase|shortage|pending|resolved|recovered|total/i.test(label))return;
    if(card.parentElement?.closest('[data-portal-heat="1"]'))return;
    const n=parse(value.textContent||"");if(n===null&&!/^(—|–|N\/A)$/i.test((value.textContent||"").trim()))return;
    paint(card,label,n);
    card.dataset.portalKpi="1";
    card.style.setProperty("--portal-heat-fg","#ffffff");
    value.style.setProperty("color","#ffffff","important");
    value.style.setProperty("-webkit-text-fill-color","#ffffff","important");
    value.dataset.portalKpiValue="1";
    const t=tone(label,n);const colors={good:["#047857","#065f46"],warn:["#b45309","#92400e"],bad:["#dc2626","#991b1b"],missing:["#475569","#334155"],info:["#2563eb","#1e40af"]};const [start,end]=colors[t];card.style.setProperty("--kpi-gradient",`linear-gradient(125deg,${start},${end})`);
   });
  };
  let frame=0;const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(run);};
  const style=document.createElement("style");style.textContent='[data-portal-heat="1"]{background:var(--portal-heat-bg)!important;color:var(--portal-heat-fg)!important;border-color:#cbd5e1!important} td[data-portal-heat="1"]{font-weight:600} [data-portal-heat="1"] :is([class*="text-2xl"],[class*="text-3xl"],[class*="text-4xl"]){color:var(--portal-heat-fg)!important;-webkit-text-fill-color:var(--portal-heat-fg)!important} [data-portal-kpi="1"]{background:var(--kpi-gradient)!important;color:#fff!important;border:1px solid #ffffff26!important;border-radius:14px!important;box-shadow:0 5px 14px #0f172a26!important;padding:16px!important;min-height:100px;transition:box-shadow .15s} [data-portal-kpi="1"] :is(p,span,div,svg){color:#fff!important;-webkit-text-fill-color:#fff!important} [data-portal-heat="1"][data-portal-kpi="1"] [data-portal-kpi-value="1"]{font-size:clamp(26px,2.2vw,36px)!important;font-weight:900!important;line-height:1.15!important;color:#fff!important;-webkit-text-fill-color:#fff!important} [data-portal-kpi="1"] :is([class*="text-xs"],[class*="text-sm"]){font-size:13px!important;font-weight:650!important;opacity:1!important} [data-portal-kpi="1"]:hover{box-shadow:0 8px 20px #0f172a38!important} table :is(th,td){font-size:16px!important;line-height:1.45!important} table tr > :is(th,td):first-child:not([colspan]){font-size:19px!important;font-weight:800!important} table tr > :is(th,td):first-child:not([colspan]) :is(span,a,button,div){font-size:inherit!important;font-weight:inherit!important} table :is(th,td):not(:first-child) :is(span,a,button){font-size:16px!important}';document.head.appendChild(style);
  const observer=new MutationObserver(schedule);observer.observe(document.body,{childList:true,subtree:true,characterData:true});schedule();return()=>{observer.disconnect();cancelAnimationFrame(frame);style.remove();};
 },[]);
}
export default function App() {
  usePortalHeatmap();
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState("");
  const [lastSync, setLastSync] = useState("");
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  useEffect(() => {
    const auth = sessionStorage.getItem("cell_avb_supabase_session");
    if (auth) { try { if (JSON.parse(auth)?.access_token) setIsAuthenticated(true); } catch { sessionStorage.removeItem("cell_avb_supabase_session"); } }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    void readAvbCache("october-ca").then(snapshot => { if (snapshot) setLastSync(snapshot.syncedAt); }).catch(() => {});
  }, [isAuthenticated]);

  const handleLogin = (success: boolean) => {
    if (success) {
      setIsAuthenticated(true);
    }
  };

  const [viewMode, setViewMode] = useState<ViewMode>("home");
  const [selectedMonth, setSelectedMonth] = useState<Month | null>(null);
  const [appState, setAppState] = useState<AppState>("dashboard");
  const [errorMsg, setErrorMsg] = useState("");





  const [monthData, setMonthData] = useState<SheetPayload | null>(null);

  const [monthRca, setMonthRca] = useState<SheetPayload | null>(null);
  const [month5G, setMonth5G] = useState<SheetPayload | null>(null);
  const [monthCellAvbHistory, setMonthCellAvbHistory] = useState<SheetPayload | null>(null);
  const [monthS2SBB, setMonthS2SBB] = useState<SheetPayload | null>(null);
  const [monthRevenueLost, setMonthRevenueLost] = useState<SheetPayload | null>(null);
  const [month3Basics, setMonth3Basics] = useState<SheetPayload | null>(null);
  const [fuelHistory, setFuelHistory] = useState<SheetPayload | null>(null);
  const [monthlyFuelData, setMonthlyFuelData] = useState<SheetPayload | null>(null);
  const [fuelDeviation, setFuelDeviation] = useState<SheetPayload | null>(null);
  const [fuelTPrime, setFuelTPrime] = useState<SheetPayload | null>(null);
  const [fuelOwnership, setFuelOwnership] = useState<SheetPayload | null>(null);
  const [preVsPostData, setPreVsPostData] = useState<SheetPayload | null>(null);
  const [prePostSites, setPrePostSites] = useState<SiteData[]>([]);
  const [prePostLastUpdated, setPrePostLastUpdated] = useState("");
  const [monthLastUpdated, setMonthLastUpdated] = useState("");
  const [cellAvbLatestDataDate, setCellAvbLatestDataDate] = useState<string | null>(null);
  const [monthLastColumnIndex, setMonthLastColumnIndex] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const monthStart = selectedMonth === "december" ? "2026-12-01" : selectedMonth === "november" ? "2026-11-01" : selectedMonth === "october" ? "2026-10-01" : null;
    setCellAvbLatestDataDate(null);
    if (!monthStart) return;
    cellAvbGet("cell_avb_overall_summary_fast", "latest_date", `&month_start=eq.${monthStart}&limit=1`)
      .then(rows => { if (!cancelled) setCellAvbLatestDataDate(rows[0]?.latest_date ? String(rows[0].latest_date) : null); })
      .catch(() => { if (!cancelled) setCellAvbLatestDataDate(null); });
    return () => { cancelled = true; };
  }, [selectedMonth]);

  const [useMock, setUseMock] = useState(false);

  const [activeTab, setActiveTab] = useState<string>("grid-performance");
  const [selectedRow, setSelectedRow] = useState<SiteData | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [prePostSidebarOpen, setPrePostSidebarOpen] = useState(false);
  const [prePostSubView, setPrePostSubView] = useState<PrePostSubView>("analysis");
  const [overallReady, setOverallReady] = useState(true);
  const monthLoadSeq = useRef(0);
  const overallFrame = useRef<number | null>(null);
  const overallPaintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (overallFrame.current !== null) cancelAnimationFrame(overallFrame.current);
    if (overallPaintTimer.current !== null) clearTimeout(overallPaintTimer.current);
  }, []);
  // The shell is painted before the heavy Overall Summary is mounted.
  // Schedule this after data is ready; no IndexedDB or network dependency.
  const showOverallAfterPaint = () => {
    if (overallFrame.current !== null) cancelAnimationFrame(overallFrame.current);
    if (overallPaintTimer.current !== null) clearTimeout(overallPaintTimer.current);
    overallFrame.current = requestAnimationFrame(() => {
      overallFrame.current = requestAnimationFrame(() => {
        overallPaintTimer.current = setTimeout(() => {
          console.info("[Cell AVB] Mounting Overall Summary", Math.round(performance.now()), "ms");
          setOverallReady(true);
        }, 0);
      });
    });
  };

  const parsePrePostRows = (rows: Record<string, string>[]): SiteData[] => {
    return rows.map((row) => {
      const dailyData: Record<string, number> = {};
      const dateRegex = /^\d{1,2}-[A-Z][a-z]{2}-\d{2,4}$/;
      for (const [key, value] of Object.entries(row)) {
        if (dateRegex.test(key)) {
          const num = parseFloatSafe(value);
          if (num > 0) dailyData[key] = num;
        }
      }
      return {
        siteName: row["Site ID"] || "",
        subRegion: row["Sub-Region"] || "",
        revenueCategory: row["Category"] || "",
        grid: row["Grid"] || "",
        currentAvb: parseFloatSafe(row["Current Month"]),
        monthlyAvb: parseFloatSafe(row["Current Month"]),
        dgStatus: "",
        dgInstalled: "",
        liIonInstalled: "",
        agmBb: "",
        belowBase: "",
        msGtl: row["MS GTL"] || "",
        zongLead: row["Zone Lead"] || "",
        clusterOwner: row["Cluster Owner"] || "",
        npsSiteDomain: "",
        technology: "",
        terrain: "",
        sharingStatus: "",
        indoorOutdoor: "",
        hubSingle: "",
        dependentSites: 0,
        chronic: "",
        dgChronic: "",
        liIonChronic: "",
        target: 0,
        city: "",
        ca2G: 0,
        ca3G: 0,
        ca4G: 0,
        dailyData,
        dailyLs: {},
        previousMonth: parseFloatSafe(row["Previous Month"]),
        oldCase: row["Old Case"]?.toString().trim() || "",
        now: row["Now"]?.toString().trim() || "",
        newCase: row["New case"]?.toString().trim() || "",
        category: row["Category"]?.toString().trim() || "",
      } as SiteData;
    });
  };

  // Prevent stalled Google Sheets requests from trapping the entire app on the loading screen.
  const withSheetTimeout = <T,>(promise: Promise<T>, label: string, timeoutMs: number): Promise<T> => {
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<T>((_, reject) => {
      timeoutHandle = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs / 1000}s`)), timeoutMs);
    });
    return Promise.race([promise, timeout]).finally(() => {
      if (timeoutHandle !== undefined) clearTimeout(timeoutHandle);
    });
  };

  // Supabase archive retains the original worksheet header order, including
  // duplicate headings (e.g. Fuel History has two columns named "Month").
  // Map rows by position exactly as the original Google Sheet parser does.
  const fetchArchivedSheet = async (sheetName: string): Promise<SheetPayload> => {
    const env = (import.meta as any).env || {};
    const base = String(env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
    const key = String(env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || "");
    if (!base || !key) throw new Error("Supabase configuration missing");
    const saved = sessionStorage.getItem("cell_avb_supabase_session");
    const session = saved ? JSON.parse(saved) : null;
    if (!session?.access_token) throw new Error("Please sign in to load Supabase archive data");
    const headers = { apikey: key, Authorization: `Bearer ${session.access_token}`, Accept: "application/json" };
    const pageSize = 1000;
    const all: Array<{ headers: string[]; row_values: unknown[]; source_row: number }> = [];
    const loadPage = async (offset: number) => {
      const params = new URLSearchParams({ select: "headers,row_values,source_row", sheet_name: `eq.${sheetName}`, order: "source_row.asc", limit: String(pageSize), offset: String(offset) });
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      try {
        const response = await fetch(`${base}/rest/v1/cell_avb_sheet_archive?${params}`, { headers, signal: controller.signal });
        if (!response.ok) throw new Error(`Supabase ${sheetName}: HTTP ${response.status} ${(await response.text()).slice(0, 160)}`);
        return await response.json() as typeof all;
      } finally { clearTimeout(timer); }
    };
    // Read every page, including rows added after the original archive import.
    // Batches are concurrent, but stop only after a short page is encountered.
    let offset = 0;
    while (true) {
      const offsets = Array.from({ length: 6 }, (_, i) => offset + i * pageSize);
      const pages = await Promise.all(offsets.map(loadPage));
      for (const page of pages) all.push(...page);
      if (pages.some(page => page.length < pageSize)) break;
      offset += offsets.length * pageSize;
    }
    all.sort((a, b) => a.source_row - b.source_row);

    if (!all.length) throw new Error(`No archived records for ${sheetName}`);
    const columnNames = all[0].headers.map(String);
    return {
      headers: columnNames,
      rows: all.map(item => {
        const result: Record<string, any> = {};
        columnNames.forEach((name, i) => { result[name] = item.row_values?.[i] ?? ""; });
        return result;
      }),
    } as SheetPayload;
  };

  const loadMonthData = async (month: Month, initialTab = "grid-performance") => {
    // October-only mode: prevent requests to archived monthly workbooks.
    if (month !== "october" && month !== "november" && month !== "december") return loadMonthData("november");
    // Every month must load strictly from its own workbook.
    // The sequence guard prevents an older request (for example August)
    // from finishing later and overwriting a newer September selection.
    const requestId = ++monthLoadSeq.current;


    setViewMode("month"); // Enter November/October immediately, before network or cache work.
    setAppState("loading"); // Show loading only while the primary month data is fetched.
    const loadStartedAt = performance.now();
    console.info(`[Cell AVB] ${month} load started`);
    setErrorMsg("");
    setSelectedMonth(month);
    setUseMock(false);
    setActiveTab(initialTab);
    setOverallReady(false);

    // IMPORTANT: clear all previous workbook state before starting the new fetch.
    // This prevents stale August data from remaining visible while September loads
    // or when one of the optional September tabs is unavailable.
    setMonthData(null);
    setMonthRca(null);
    setMonth5G(null);
    setMonthCellAvbHistory(null);
    setMonthS2SBB(null);
    setMonthRevenueLost(null);
    setMonth3Basics(null);
    setMonthLastUpdated("");
    setMonthLastColumnIndex(0);

    try {
      const cacheName = `${month}-ca`;
      // Online-first: November must not require a pre-existing browser snapshot.
      // If the live request fails, retain offline operation when a valid cache exists.
      let payload: SheetPayload | null = null;
      let updatedAt = "";
      let liveError: unknown = null;
      try {
        try {
          payload = await fetchFastMonthCellAvb(month);
        } catch (fastError) {
          console.warn("[Cell AVB] Optimized view unavailable; using original source", fastError);
          if (month === "december") throw fastError;
          payload = month === "november"
            ? await fetchNovemberCellAvb()
            : await fetchCellAvbFromSupabase();
        }
        if (!payload?.rows?.length) throw new Error("The live CA source returned no sites.");
        updatedAt = new Date().toISOString();
        // Cache is best-effort: unavailable IndexedDB must never block live CA.
        // Cache asynchronously: IndexedDB must not hold up navigation.
        void saveAvbCaches([{ name: cacheName, payload }]).catch(err =>
          console.warn("[Cell AVB] Could not save CA offline cache:", err)
        );
      } catch (err) {
        liveError = err;
        console.warn("[Cell AVB] Live CA unavailable; checking offline snapshot:", err);
        const cached = await readAvbCache(cacheName).catch(() => null);
        if (cached?.payload?.rows?.length) {
          payload = cached.payload;
          updatedAt = cached.syncedAt;
        }
      }
      if (requestId !== monthLoadSeq.current) return;
      if (!payload?.rows?.length) {
        throw new Error(
          `No ${month === "december" ? "December" : month === "november" ? "November" : "October"} CA data available from Supabase or offline cache. ${liveError instanceof Error ? liveError.message : String(liveError || "")}`
        );
      }
      console.info(`[Cell AVB] ${month}: ${payload.rows.length} sites ready in ${Math.round(performance.now() - loadStartedAt)}ms`);
      setMonthData(payload);
      setMonthLastUpdated(updatedAt);
      setLastSync(updatedAt);
      // 3 Basics is supplementary; don't block opening the month dashboard.
      setViewMode("month");
      setAppState("dashboard");
      // Warm Overall Summary's SQL KPIs and CA/LS series while Grid Performance is visible.
      // Neither request blocks the grid page or the user.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (requestId !== monthLoadSeq.current) return;
        void prefetchCellAvbTrends(month).catch(err => console.warn("[Cell AVB] Trend warm-up:", err));
        prefetchCellAvbOverall(month);
      }));
      console.info(`[Cell AVB] ${month}: dashboard state committed at ${Math.round(performance.now() - loadStartedAt)}ms`);
      void readAvbCache("3 Basics KPIs")
        .then(basics => {
          if (requestId === monthLoadSeq.current) setMonth3Basics(basics?.payload || null);
        })
        .catch(err => console.warn("[Cell AVB] 3 Basics cache unavailable:", err));
      return;
    } catch (error) {
      if (requestId !== monthLoadSeq.current) return;

      console.error(`[Cell AVB] Error loading ${month} from Supabase:`, error);

      // Never leave the previous month's data on screen after a failed month switch.
      setMonthData(null);
        setMonthRca(null);
      setMonth5G(null);
      setMonthCellAvbHistory(null);
      setMonthS2SBB(null);
      setMonthRevenueLost(null);
    setMonth3Basics(null);
      setMonthLastUpdated("");
      setMonthLastColumnIndex(0);
      setUseMock(false);
      setViewMode("month");
      setErrorMsg(
        `Failed to load ${month.charAt(0).toUpperCase() + month.slice(1)} AVB data from Supabase. ` +
        `Previous month data has been cleared to avoid showing stale values. ${error instanceof Error ? error.message : String(error)}`
      );
      setAppState("error");
    }
  };


  const loadFuelDashboard = async () => {
    setErrorMsg("");
    setViewMode("fuel");
    setAppState("dashboard");

    // Browser-independent: always attempt Supabase first. An existing IndexedDB
    // snapshot is used only if the corresponding live request fails.
    const liveOrCached = async (sheetName: string): Promise<SheetPayload | null> => {
      try {
        const payload = await fetchArchivedSheet(sheetName);
        await saveAvbCaches([{ name: sheetName, payload }]).catch(err =>
          console.warn(`[Fuel] Cache save failed for ${sheetName}`, err)
        );
        return payload;
      } catch (err) {
        console.warn(`[Fuel] Live archive unavailable for ${sheetName}; trying cache`, err);
        const cached = await readAvbCache(sheetName).catch(() => null);
        return cached?.payload || null;
      }
    };

    // Load independently so an unavailable optional sheet never hides the rest.
    const [history, deviation, monthly, ownership] = await Promise.all([
      liveOrCached("Fuel History"),
      liveOrCached("Deviation Fuel"),
      liveOrCached("Monthly Fuel History"),
      readAvbCache("october-ca").catch(() => null),
    ]);
    setFuelHistory(history);
    setFuelDeviation(deviation);
    setMonthlyFuelData(monthly);
    setFuelTPrime(null);
    setFuelOwnership(ownership?.payload ? {
      ...ownership.payload,
      rows: ownership.payload.rows.map(raw => {
        const site = normalizeRow(raw);
        return { "Site ID": String(site.siteName ?? "").trim(), "Cluster Owner": String(site.clusterOwner ?? "").trim(), "MS GTL": String(site.msGtl ?? "").trim(), "Zone Lead": String(site.zongLead ?? "").trim() };
      })
    } : null);
    if (!history) console.warn("[Fuel] Fuel History unavailable from both Supabase and local cache.");
  };

  const syncAllData = async () => {
    if (syncing) return;
    setSyncing(true);
    setSyncNotice("Syncing October and November CA from Supabase…");
    try {
      // Download everything before replacing any snapshot; failed sync retains previous cache.
      // Refresh Supabase auth before the archive requests, if needed.
      const [ca, november] = await Promise.all([fetchCellAvbFromSupabase(), fetchNovemberCellAvb()]);
      setSyncNotice("October and November CA downloaded. Syncing fuel and 3 Basics…");
      const [basics, fuel, monthly, deviation] = await Promise.all([
        fetchArchivedSheet("3 Basics KPIs"),
        fetchArchivedSheet("Fuel History"),
        fetchArchivedSheet("Monthly Fuel History"),
        fetchArchivedSheet("Deviation Fuel"),
      ]);
      await saveAvbCaches([
        { name: "october-ca", payload: ca },
        { name: "november-ca", payload: november },
        { name: "3 Basics KPIs", payload: basics },
        { name: "Fuel History", payload: fuel },
        { name: "Monthly Fuel History", payload: monthly },
        { name: "Deviation Fuel", payload: deviation },
      ]);
      const now = new Date().toISOString();
      setLastSync(now);
      setSyncNotice(`Sync successful: October ${ca.rows.length} sites, November ${november.rows.length} sites, ${basics.rows.length} 3 Basics, ${fuel.rows.length} fuel entries, ${monthly.rows.length} monthly fuel, ${deviation.rows.length} deviations. Open a dashboard tab to view refreshed data.`);
    } catch (error) {
      setSyncNotice(`Sync failed; previous offline data preserved. ${error instanceof Error ? error.message : String(error)}`);
    } finally { setSyncing(false); }
  };

  const loadPreVsPost = async () => {
    // This source tab was excluded from the agreed Supabase migration.
    setPrePostSites([]);
    setPreVsPostData(null);
    setPrePostLastUpdated("Not migrated");
    setErrorMsg("Pre vs Post data has not been migrated to Supabase. Google Sheets is fully disconnected. Import this dataset into Supabase to enable the page.");
    setViewMode("prepost");
    setAppState("error");
  };

  const goHome = () => {
    if (overallFrame.current !== null) cancelAnimationFrame(overallFrame.current);
    if (overallPaintTimer.current !== null) clearTimeout(overallPaintTimer.current);
    setOverallReady(true);
    setViewMode("home");
    setSelectedMonth(null);
    setActiveTab("overall");
    setMonthData(null);
    setMonthRca(null);
    setMonth5G(null);
    setMonthCellAvbHistory(null);
    setMonthS2SBB(null);
    setMonthRevenueLost(null);
    setMonth3Basics(null);
    setPreVsPostData(null);
    setPrePostSites([]);
    setAppState("dashboard");
  };

  const sites: SiteData[] = useMemo(() => {
    if (useMock) return MOCK_SITES;
    if (!monthData?.rows?.length) return [];

    return monthData.rows.map((rawRow: Record<string, any>) => {
      const normalized = normalizeRow(rawRow);
      const extracted = extractDailySeries(rawRow);

      // Prefer the raw active-workbook daily columns. Fall back to normalizeRow only
      // if no dynamic daily columns were found in the current row.
      return {
        ...normalized,
        dailyData:
          Object.keys(extracted.dailyData).length > 0
            ? extracted.dailyData
            : (normalized.dailyData || {}),
        dailyLs:
          Object.keys(extracted.dailyLs).length > 0
            ? extracted.dailyLs
            : (normalized.dailyLs || {}),
      } as SiteData;
    });
  }, [monthData, useMock]);

  const rcaData = monthRca;

  const platinumPlusRows = useMemo(() => sites.filter((s) => s.revenueCategory === "Platinum +"), [sites]);
  const pgsRows = useMemo(() => sites.filter((s) => PGS_GROUP.includes(s.revenueCategory)), [sites]);
  const sbRows = useMemo(() => sites.filter((s) => SB_GROUP.includes(s.revenueCategory)), [sites]);
  const npsRows = useMemo(() => sites.filter((s) => isNPSSite(s)), [sites]);
  const dgRows = useMemo(() => sites.filter((s) => hasDG(s)), [sites]);
  const liIonRows = useMemo(() => sites.filter((s) => hasLiIon(s)), [sites]);
  const belowBaseRows = useMemo(() => sites.filter((s) => isBelowBase(s)), [sites]);
  const agmRows = useMemo(() => sites.filter((s) => hasAGM(s)), [sites]);

  const activeLabel = NAV_ITEMS.find((item) => item.id === activeTab)?.label ?? "";

  if (!isAuthenticated) return <LoginScreen onLogin={handleLogin} />;
  if (appState === "loading") return <LoadingScreen onHome={goHome} />;
  if (appState === "error") return <div className="min-h-screen bg-slate-900"><div className="absolute left-5 top-5 z-50"><button onClick={goHome} className="rounded-lg bg-cyan-500 px-5 py-2 font-semibold text-slate-950">← Home</button></div><ErrorScreen message={errorMsg} onRetry={viewMode === "prepost" ? loadPreVsPost : viewMode === "fuel" ? loadFuelDashboard : () => loadMonthData(selectedMonth || "november")} /></div>;

  // ----- HOME SCREEN (four buttons) -----
  if (viewMode === "home") {
    return (
      <div className="min-h-screen relative flex items-center justify-center overflow-hidden">
        <div className="absolute inset-0 z-0" style={{ backgroundImage: `url('/zong 5G.png')`, backgroundSize: 'cover', backgroundPosition: 'center' }} />
        <div className="absolute inset-0 z-1 bg-gradient-to-b from-slate-950/80 via-slate-950/65 to-emerald-950/80" />
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: "easeOut" }} className="relative z-10 max-w-6xl w-full px-5 sm:px-8 py-12 text-center">
          <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.2, duration: 0.5 }} className="inline-block mb-8 px-8 py-3 rounded-full bg-cyan-500/10 border border-cyan-400/30 backdrop-blur-sm">
            <span className="text-cyan-300 font-bold tracking-widest text-sm">📶 ZONG 5G</span>
          </motion.div>
          <h1 className="text-5xl md:text-7xl font-extrabold text-white leading-tight mb-6 drop-shadow-lg">C1 & C6 <br /><span className="bg-gradient-to-r from-cyan-400 to-blue-500 bg-clip-text text-transparent">Cell Avb Analysis</span></h1>
          <motion.div variants={{ hidden: { opacity: 0 }, show: { opacity: 1, transition: { staggerChildren: 0.15 } } }} initial="hidden" animate="show" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5 mt-9">

            <motion.button variants={{ hidden: { opacity: 0, y: 30 }, show: { opacity: 1, y: 0 } }} whileHover={{ scale: 1.03, boxShadow: "0 0 40px rgba(34, 211, 238, 0.35)" }} whileTap={{ scale: 0.98 }} onClick={() => loadMonthData("december")} className="group relative w-full min-h-[142px] px-6 py-7 rounded-2xl bg-gradient-to-br from-emerald-500/25 to-cyan-500/20 border border-emerald-400/50 hover:border-emerald-300 transition-all duration-300 shadow-xl overflow-hidden">
              <div className="relative text-center"><span className="block text-xl sm:text-2xl font-extrabold tracking-tight text-white">December 2026</span><span className="text-emerald-200 text-sm">ACTIVE · Daily CA</span></div>
            </motion.button>
            <motion.button variants={{ hidden: { opacity: 0, y: 30 }, show: { opacity: 1, y: 0 } }} whileHover={{ scale: 1.03, boxShadow: "0 0 40px rgba(34, 211, 238, 0.35)" }} whileTap={{ scale: 0.98 }} onClick={() => loadMonthData("november")} className="group relative w-full min-h-[142px] px-6 py-7 rounded-2xl bg-gradient-to-br from-emerald-500/25 to-cyan-500/20 border border-emerald-400/50 hover:border-emerald-300 transition-all duration-300 shadow-xl overflow-hidden">
              <div className="relative text-center"><span className="block text-xl sm:text-2xl font-extrabold tracking-tight text-white">November 2026</span><span className="text-emerald-200 text-sm">CLOSED · Daily CA</span></div>
            </motion.button>
            
            <motion.button variants={{ hidden: { opacity: 0, y: 30 }, show: { opacity: 1, y: 0 } }} whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.98 }} onClick={() => loadMonthData("december", "platinum-plus")} className="group relative w-full min-h-[142px] px-6 py-7 rounded-2xl bg-gradient-to-br from-violet-600/30 to-indigo-700/20 border border-violet-400/60 hover:border-violet-300 shadow-xl transition-all">
              <div className="relative text-center"><Crown className="mx-auto mb-2 h-7 w-7 text-violet-300" /><span className="block text-xl sm:text-2xl font-extrabold text-white">Platinum+</span><span className="text-violet-100 text-sm">December 2026 · C-1 & C-6</span></div>
            </motion.button>
            <motion.button whileHover={{ scale: 1.03 }} onClick={() => setViewMode("crucial")} className="group relative w-full min-h-[142px] px-6 py-7 rounded-2xl bg-gradient-to-br from-red-600/30 to-rose-700/20 border border-red-400/60 shadow-xl"><AlertTriangle className="mx-auto mb-2 h-7 w-7 text-red-300"/><span className="block text-xl font-extrabold text-white">Crucial Below Base</span><span className="text-red-100 text-sm">7 consecutive days · C1 & C6</span></motion.button>
            <motion.button variants={{ hidden: { opacity: 0, y: 30 }, show: { opacity: 1, y: 0 } }} whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.98 }} onClick={() => setViewMode("battery")} className="group relative w-full min-h-[142px] px-6 py-7 rounded-2xl bg-gradient-to-br from-amber-600/30 to-yellow-700/20 border border-amber-400/60 hover:border-amber-300 shadow-xl transition-all">
              <div className="relative text-center"><Battery className="mx-auto mb-2 h-7 w-7 text-amber-300" /><span className="block text-xl sm:text-2xl font-extrabold text-white">Battery Backup</span><span className="text-amber-100 text-sm">C-1 & C-6 · EASS / WSD / WOSD</span></div>
            </motion.button>
            <motion.button variants={{ hidden: { opacity: 0, y: 30 }, show: { opacity: 1, y: 0 } }} whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.98 }} onClick={() => setViewMode("rms")} className="group relative w-full min-h-[142px] px-6 py-7 rounded-2xl bg-gradient-to-br from-indigo-600/30 to-blue-700/20 border border-indigo-400/60 hover:border-indigo-300 shadow-xl transition-all">
              <div className="relative text-center"><Cpu className="mx-auto mb-2 h-7 w-7 text-indigo-300" /><span className="block text-xl sm:text-2xl font-extrabold text-white">RMS Analysis</span><span className="text-indigo-100 text-sm">C-1 & C-6 · Power Health</span></div>
            </motion.button>
            <motion.button variants={{ hidden: { opacity: 0, y: 30 }, show: { opacity: 1, y: 0 } }} whileHover={{ scale: 1.03, boxShadow: "0 0 40px rgba(34, 197, 94, 0.35)" }} whileTap={{ scale: 0.98 }} onClick={loadFuelDashboard} className="group relative w-full min-h-[142px] px-6 py-7 rounded-2xl bg-gradient-to-br from-green-500/25 to-emerald-700/25 border border-green-400/40 hover:border-green-300 transition-all duration-300 shadow-xl hover:shadow-green-500/40 backdrop-blur-sm overflow-hidden">
              <span className="absolute inset-0 bg-gradient-to-r from-green-400/20 to-emerald-400/20 opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
              <div className="relative text-center"><Fuel className="mx-auto mb-2 h-7 w-7 text-green-300"/><span className="block text-xl sm:text-2xl font-extrabold tracking-tight text-white">Fuel</span><span className="text-slate-200 text-sm">2025 vs 2026 · Saving & Control</span></div>
            </motion.button>





          </motion.div>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }} className="mt-12 text-slate-300 text-sm flex items-center justify-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>Data powered by Supabase</span>
          </motion.div>
        </motion.div>
      </div>
    );
  }

  // Standalone Power Resilience modules: outside the monthly Cell AVB navigation.
  if (viewMode === "crucial") return <React.Suspense fallback={<p>Loading Crucial Below Base…</p>}><CrucialBelowBase onBack={() => setViewMode("home")} /></React.Suspense>;
  if (viewMode === "battery" || viewMode === "rms" || viewMode === "wsd-recent") {
    return <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4 shadow-sm">
        <div><h1 className="text-xl font-extrabold text-slate-900">{viewMode === "battery" ? "Battery Backup · EASS / WSD / WOSD" : viewMode === "wsd-recent" ? "Last 5 Days · WSD Degradation" : "RMS Analysis · Power Health"}</h1><p className="text-sm text-slate-500">Central-1 & Central-6 only · Shared Supabase backend</p></div>
        <button onClick={goHome} className="rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-700">← Home</button>
      </header>
      <main className="mx-auto max-w-[1800px] p-4 sm:p-6"><React.Suspense fallback={<p className="p-6 text-slate-700">Loading Power Analysis…</p>}><CellAvbPowerModules mode={viewMode === "battery" ? "battery" : viewMode === "wsd-recent" ? "wsd-recent" : "rms"} /></React.Suspense></main>
    </div>;
  }

  // ----- ELECTRICITY UNIT CONSUMPTION (ABS MONTH REFERENCE) -----
  if (viewMode === "electricity") {
    return <div className="electricity-polished min-h-screen bg-slate-50 p-8"><button className="rounded-lg bg-slate-900 px-5 py-3 text-white" onClick={goHome}>Back to dashboard</button><div className="mx-auto mt-16 max-w-2xl rounded-xl bg-white p-8 text-center shadow"><h2 className="text-2xl font-bold text-slate-900">Electricity data not migrated</h2><p className="mt-4 text-slate-600">ABS Electricity was excluded from the selected Supabase datasets. This page will be available once its data is imported into Supabase. No Google Sheets connection is used.</p></div></div>;
  }

  // ----- FUEL MANAGEMENT FULL PAGE WITH NESTED MONITORING TABS -----
  if (viewMode === "fuel") {
    return <React.Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-700 font-semibold">Loading Fuel Management module…</div>}><FuelDashboard
      data={fuelHistory}
      deviationData={fuelDeviation}
      tPrimeData={fuelTPrime}
      sheet1Data={fuelOwnership}
      monthlyFuelData={monthlyFuelData}
      onBack={goHome}
    /></React.Suspense>;
  }

  // ----- PRE‑VS‑POST FULL PAGE WITH SIDEBAR -----
 if (viewMode === "prepost") {
  const prePostNav = [
    { id: "analysis", label: "Plat+ & DG Pre Vs Post", icon: GitCompare },
    { id: "query", label: "Site Query", icon: Search },
  ] as const;

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex">

      {/* Sidebar */}
      <aside className={`fixed lg:sticky top-0 z-40 h-screen w-64 bg-slate-950 border-r border-slate-800 flex flex-col transition-transform duration-300 ${prePostSidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}>
        <div className="p-5 border-b border-slate-300">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-purple-500 to-pink-600 flex items-center justify-center shadow-lg shadow-purple-500/20">
              <GitCompare className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-white leading-tight">Plat+ and DG sites Pre vs Post</h1>
              <p className="text-[10px] text-slate-500">October 2026</p>
            </div>
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {prePostNav.map((item) => {
            const Icon = item.icon;
            const isActive = prePostSubView === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setPrePostSubView(item.id as PrePostSubView);
                  setPrePostSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-left whitespace-normal ${
                  isActive ? "bg-purple-500/15 text-purple-400 border border-purple-500/30" : "text-slate-400 hover:bg-slate-800 hover:text-slate-200 border border-transparent"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="min-w-0 flex-1 !text-left whitespace-normal break-words" style={{textAlign:"left",margin:0,padding:0}}>{item.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="p-3 border-t border-slate-300">
          <button onClick={goHome} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-medium transition-colors w-full">
            <span className="text-slate-400">←</span> Back to Home
          </button>
        </div>
      </aside>

      {/* Backdrop overlay */}
      {prePostSidebarOpen && (
        <div className="fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={() => setPrePostSidebarOpen(false)} />
      )}

      {/* Main content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 bg-[#f3f4f6]/95 backdrop-blur-xl border-b border-slate-300">
          <div className="px-4 sm:px-6 py-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <button onClick={() => setPrePostSidebarOpen(true)} className="lg:hidden text-slate-400 hover:text-white">
                <Menu className="w-5 h-5" />
              </button>
              <h2 className="text-lg font-bold text-white">
                {prePostSubView === "analysis" ? "Plat+ and DG Sites Pre Vs Post Analysis" : "Site Query"}
              </h2>
            </div>
            <div className="text-xs text-slate-500">Data updated: {prePostLastUpdated || "23-Aug-26"}</div>
          </div>
        </header>
        <main className="flex-1 p-4 sm:p-6">
          {prePostSubView === "analysis" ? (
            <PreVsPostAnalysis sites={prePostSites} lastUpdatedDate={prePostLastUpdated} />
          ) : (
            <SiteQuery sites={prePostSites} />
          )}
        </main>
      </div>
    </div>
  );
}

  // ----- MONTH DASHBOARD (with sidebar) -----
  const monthLabel =
    selectedMonth === "july"
        ? "July 2026"
        : selectedMonth === "august"
          ? "August 2026"
          : selectedMonth === "september"
            ? "September 2026"
            : selectedMonth === "december" ? "December 2026" : selectedMonth === "november" ? "November 2026" : "October 2026";
  const isLive = selectedMonth === "december";

  return (
    <div className="light-app min-h-screen bg-[#eef0f3] text-slate-900 flex">
      
      <div className="fixed bottom-4 right-4 z-50 rounded-lg bg-slate-900 px-3 py-2 text-xs text-white shadow-lg" title="Last time this month’s data was loaded; live Supabase is attempted first, with saved data used if live loading fails.">{monthLastUpdated ? `Data loaded · ${new Date(monthLastUpdated).toLocaleString()}` : "Data status unavailable"} · <button onClick={goHome} className="font-bold text-cyan-300">Home</button></div>
      <aside className={`fixed lg:sticky top-0 z-40 h-screen w-64 bg-[#e5e7eb] border-r border-slate-300 flex flex-col transition-transform ${sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}>
        <div className="p-5 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center shadow-lg shadow-cyan-500/20">
              <Radio className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-white leading-tight">C1 &amp; C6 Cell Avb Analysis</h1>
              <p className="text-[10px] text-slate-500">{useMock ? "📊 Demo Mode" : "Supabase · Offline Cache"}</p>
            </div>
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {NAV_ITEMS.filter((item) => {
            if (item.id === "3-basics-kpis") return selectedMonth === "october";
            return true;
          }).map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button key={item.id} onClick={() => {
                if (item.id === "overall") setOverallReady(true);
                setActiveTab(item.id);
                setSidebarOpen(false);
              }} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${isActive ? "bg-cyan-500/15 text-cyan-400 border border-cyan-500/30" : "text-slate-400 hover:bg-slate-800 hover:text-slate-200 border border-transparent"}`}>
                <Icon className="w-4 h-4 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </nav>
        <div className="p-3 border-t border-slate-800">
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-900 text-xs text-slate-500">
            <div className="flex items-center gap-2"><Database className="w-3.5 h-3.5" />{sites.length} sites</div>
            {useMock && <span className="text-amber-400 text-[10px] bg-amber-500/10 px-2 py-0.5 rounded">Demo</span>}
          </div>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-xl border-b border-slate-300">
          <div className="px-4 sm:px-6 py-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button onClick={() => setSidebarOpen(true)} className="lg:hidden text-slate-400 hover:text-white"><Menu className="w-5 h-5" /></button>
              <div className="min-w-0">
                <h2 className={`${activeTab === "grid-performance" ? "grid-performance-light-title" : "text-xl"} font-extrabold text-slate-900 truncate`}>
                  {activeLabel} — {monthLabel}
                  {isLive && <span className="ml-3 align-middle text-sm text-emerald-700 bg-emerald-100 px-3 py-1 rounded-lg">LIVE</span>}
                </h2>
                <p className="text-[11px] text-emerald-100/60 truncate flex items-center gap-2 flex-wrap">
                  {monthLastUpdated && <span className="text-cyan-400 font-medium">Report Updated: {monthLastUpdated}</span>}
                  {!monthLastUpdated && useMock && <span className="text-cyan-400 font-medium">Report Updated: {selectedMonth === "july" ? "31-Jul-26" : selectedMonth === "august" ? "31-Aug-26" : selectedMonth === "september" ? "30-Sep-26" : "1-Oct-26"}</span>}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={goHome} className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-medium transition-colors shrink-0"><span className="text-slate-400">←</span> Switch Month</button>

            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 space-y-6">
          <CellAvbBanner lastUpdatedDate={monthLastUpdated} dataDate={cellAvbLatestDataDate} />
          <ErrorBoundary key={activeTab + selectedMonth}>
            <div key={activeTab + selectedMonth} className="space-y-6">
                {activeTab === "ssl-upgrade" && <React.Suspense fallback={<div className="p-5">Loading SSL Upgrade monitoring…</div>}><SSLUpgradeMonitor /></React.Suspense>}
                {activeTab === "overall" && (overallReady
                  ? <div className="overall-vibrant"><OverallSummaryWithExport sites={sites} rawData={monthData} lastUpdatedDate={monthLastUpdated} selectedMonth={selectedMonth ?? "october"} /></div>
                  : <div className="rounded-xl bg-white p-6 text-slate-700 min-h-[240px]" role="status">
                      <div className="text-lg font-semibold">November / October AVB data loaded</div>
                      <p className="mt-2">Preparing Overall Summary charts…</p>
                      <p className="mt-2 text-sm text-slate-500">{monthData?.rows?.length ?? 0} site records received from Supabase</p>
                    </div>)}
                {activeTab === "ca-below-95" && <CategoryPage sites={sites} title="CA Below 95%" description="C-1 & C-6 sites with valid monthly Cell Availability below 95%" threshold={95} filterFn={(site) => Number(site.currentAvb) > 0 && Number(site.currentAvb) < 95} lastUpdatedDate={monthLastUpdated} lastColumnIndex={monthLastColumnIndex} />}
                {activeTab === "ca-95-to-98" && <CategoryPage sites={sites} title="CA 95% to Below 98%" description="C-1 & C-6 sites with valid monthly Cell Availability from 95% to below 98%" threshold={98} filterFn={(site) => Number(site.currentAvb) >= 95 && Number(site.currentAvb) < 98} lastUpdatedDate={monthLastUpdated} lastColumnIndex={monthLastColumnIndex} />}
                {activeTab === "ca-98-plus" && <CategoryPage sites={sites} title="CA 98% and Above" description="C-1 & C-6 sites with valid monthly Cell Availability of at least 98%" threshold={98} filterFn={(site) => Number(site.currentAvb) >= 98 && Number.isFinite(Number(site.currentAvb))} lastUpdatedDate={monthLastUpdated} lastColumnIndex={monthLastColumnIndex} />}
                {activeTab === "grid-daily" && <GridDailyPerformance sites={sites} />}
                {activeTab === "grid-performance" && <div className="grid-vibrant"><GridPerformanceScorecard rawData={monthData} lastUpdatedDate={monthLastUpdated} /></div>}
                {activeTab === "3-basics-kpis" && <div className="basics-vibrant"><ThreeBasicsKpiPage kpiData={month3Basics} sites={sites} lastUpdatedDate={monthLastUpdated} /></div>}
                {activeTab === "employees" && <><SectionBanner icon={<Users className="w-6 h-6 text-indigo-400" />} title="Employee Performance Analysis" subtitle={`${sites.filter((s) => s.currentAvb > 0).length} active sites`} gradient="from-indigo-500/10 to-purple-500/10 border-indigo-500/20" /><div className="employee-performance-light"><style>{`
  .employee-performance-light .employee-all-sites-header,
  .employee-performance-light .employee-all-sites-header tr,
  .employee-performance-light .employee-all-sites-header th {
    background: #006B3C !important;
    background-color: #006B3C !important;
  }
  .employee-performance-light .employee-all-sites-header th,
  .employee-performance-light .employee-all-sites-header th *,
  .employee-performance-light .employee-all-sites-header th span,
  .employee-performance-light .employee-all-sites-header th div,
  .employee-performance-light .employee-all-sites-header th p {
    color: #ffffff !important;
    -webkit-text-fill-color: #ffffff !important;
    opacity: 1 !important;
    font-weight: 900 !important;
  }
  .employee-performance-light h1,
  .employee-performance-light h2,
  .employee-performance-light h3,
  .employee-performance-light h4,
  .employee-performance-light h5,
  .employee-performance-light h6 {
    color: #0f172a !important;
    -webkit-text-fill-color: #0f172a !important;
  }
`}</style><EmployeePerformance sites={sites} lastUpdatedDate={monthLastUpdated} /></div></>}
                {activeTab === "platinum-plus" && <CategoryPage sites={sites} title="Platinum+ Sites" description={`${platinumPlusRows.length} sites in the Platinum+ category`} threshold={98.5} filterFn={(s) => s.revenueCategory === "Platinum +"} lastUpdatedDate={monthLastUpdated} lastColumnIndex={monthLastColumnIndex} />}
                {activeTab === "platinum-plus" && <PlatOutageIntelligence sites={sites} />}
                {activeTab === "pgs" && <CategoryPage sites={sites} title="PGS Sites" description={`${pgsRows.length} high-priority revenue sites`} threshold={98.1} filterFn={(s) => PGS_GROUP.includes(s.revenueCategory)} lastUpdatedDate={monthLastUpdated} lastColumnIndex={monthLastColumnIndex} />}
                {activeTab === "sb" && <CategoryPage sites={sites} title="SB Sites" description={`${sbRows.length} standard-tier revenue sites`} threshold={95} filterFn={(s) => SB_GROUP.includes(s.revenueCategory)} lastUpdatedDate={monthLastUpdated} lastColumnIndex={monthLastColumnIndex} />}
                {activeTab === "nps" && <CategoryPage sites={sites} title="NPS Sites (New Physical Sites)" description={`${npsRows.length} NPS Y26 sites`} threshold={95} filterFn={(s) => isNPSSite(s)} lastUpdatedDate={monthLastUpdated} lastColumnIndex={monthLastColumnIndex} />}
                {activeTab === "dg" && <CategoryPage sites={sites} title="DG Sites (Diesel Generator Backup)" description={`${dgRows.length} sites with diesel generators`} threshold={98.5} filterFn={(s) => hasDG(s)} lastUpdatedDate={monthLastUpdated} lastColumnIndex={monthLastColumnIndex} />}
                {activeTab === "li-ion" && <CategoryPage sites={sites} title="Li-ion Battery Backup Sites" description={`${liIonRows.length} sites with Li-ion batteries installed`} threshold={98} filterFn={(s) => hasLiIon(s)} lastUpdatedDate={monthLastUpdated} lastColumnIndex={monthLastColumnIndex} />}
                {activeTab === "agm" && <CategoryPage sites={sites} title="AGM Battery Backup Sites" description={`${agmRows.length} sites with AGM battery banks`} threshold={95} filterFn={(s) => hasAGM(s)} lastUpdatedDate={monthLastUpdated} lastColumnIndex={monthLastColumnIndex} />}
                {activeTab === "query" && <SiteQueryMasterMenu onImported={()=>{cellAvbSummaryPromises.clear();cellAvbTrendPromises.clear();if(selectedMonth!==null) void loadMonthData(selectedMonth,"query");}}><SiteQuery sites={sites} rawData={monthData} historyData={(selectedMonth === "september" || selectedMonth === "october" || selectedMonth === "november") ? monthCellAvbHistory : null} /></SiteQueryMasterMenu>}
            </div>
          </ErrorBoundary>
          <footer className="text-center text-xs text-slate-600 py-4">
            {useMock ? "📊 Demo Mode - Using sample data" : `Supabase AVB data (${monthLabel})`} · {sites.length} sites · C1 & C6 Cell Avb Analysis
          </footer>
        </main>
      </div>
      <AnimatePresence>
        {selectedRow && <DetailModal row={selectedRow} onClose={() => setSelectedRow(null)} />}
      </AnimatePresence>
    </div>
  );
}
function PlatOutageIntelligence({sites}:{sites:SiteData[]}) {
 type Event={start:string;clear:string|null;title:string;cp:boolean};
 type Row={site_id:string;sub_region:string;sharing_status:string;host_name?:string;dg_operational:string|null;outages:number;outage_days:number;cp_matches:number;outage_minutes:number|null;ca_pct:number|null;evidence:Event[]};
 const [data,setData]=useState<Row[]>([]),[region,setRegion]=useState('All'),[busy,setBusy]=useState(true),[error,setError]=useState(''),[open,setOpen]=useState('');
 useEffect(()=>{let alive=true;const load=async()=>{try{const env=(import.meta as any).env||{};const base=String(env.VITE_SUPABASE_URL||'').replace(/\/$/,'');const key=String(env.VITE_SUPABASE_PUBLISHABLE_KEY||env.VITE_SUPABASE_ANON_KEY||'');const session=JSON.parse(sessionStorage.getItem('cell_avb_supabase_session')||'{}');if(!base||!key||!session.access_token)throw Error('Supabase login required');const all:Row[]=[];for(let offset=0;;offset+=100){const res=await fetch(base+'/rest/v1/plat_outage_intelligence?select=*&sub_region=in.(Central-1,Central-6,C1,C6,C-1,C-6)&site_id=not.in.(42419,7597)&order=site_id&limit=100&offset='+offset,{headers:{apikey:key,Authorization:'Bearer '+session.access_token}});if(!res.ok)throw Error('Outage intelligence HTTP '+res.status+': '+await res.text());const page=await res.json() as Row[];all.push(...page);if(page.length<100)break;}const guests=all.filter(r=>r.sharing_status!=='Self Sites');for(let j=0;j<guests.length;j+=50){const batch=guests.slice(j,j+50);const ids=batch.map(r=>r.site_id).filter(id=>/^\d+$/.test(id));if(!ids.length)continue;try{const hostRes=await fetch(base+'/rest/v1/ca_tracker_oct2026?select=SITE_ID,Operator&SITE_ID=in.('+ids.join(',')+')',{headers:{apikey:key,Authorization:'Bearer '+session.access_token}});if(hostRes.ok){const hosts=await hostRes.json() as {SITE_ID:string;Operator:string}[];const lookup=new Map(hosts.map(h=>[String(h.SITE_ID),h.Operator]));batch.forEach(r=>{r.host_name=lookup.get(String(r.site_id))});}}catch{/* retain explicit unknown host fallback */}}if(alive)setData(all);}catch(e){if(alive)setError(String(e));}finally{if(alive)setBusy(false);}};void load();return()=>{alive=false}},[]);
 const regions=Array.from(new Set(data.map(r=>r.sub_region))).sort();
 const [employee,setEmployee]=useState<Record<string,string>>({});
 const master=new Map(sites.map(s=>[String(s.siteName).trim(),s]));
 const fields=[{key:'grid',label:'Grid'},{key:'clusterOwner',label:'Cluster Owner'},{key:'msGtl',label:'MS GTL'},{key:'zongLead',label:'Zone Lead'}] as const;
 const scoped=data.filter(r=>region==='All'||r.sub_region===region);
 const rows=scoped.filter(r=>fields.every(f=>!employee[f.key]||employee[f.key]==='All'||String(master.get(String(r.site_id))?.[f.key]??'')===employee[f.key])).sort((a,b)=>b.outage_days-a.outage_days||b.outages-a.outages);
 const pattern=(r:Row)=>{const bins=Array.from({length:24},()=>new Set<string>());const days=Array.from({length:7},()=>new Set<string>());for(const e of r.evidence){const d=e.start.slice(0,10),h=Number(e.start.slice(11,13));if(h>=0&&h<24)bins[h].add(d);days[new Date(d+'T12:00:00Z').getUTCDay()].add(d)}let best=0,score=0;for(let h=0;h<24;h++){const n=new Set([...bins[h],...bins[(h+1)%24],...bins[(h+2)%24]]).size;if(n>score){score=n;best=h}}const pct=Math.round(100*score/Math.max(1,r.outage_days));const weekday=days.map((d,i)=>({n:d.size,i})).sort((a,b)=>b.n-a.n)[0];return {window:String(best).padStart(2,'0')+':00–'+String((best+3)%24).padStart(2,'0')+':00',pct,score,day:['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][weekday.i],stable:score>=3&&pct>=80}};

 const decision=(r:Row)=>{const p=pattern(r);const inWindow=(e:Event)=>{const h=Number(e.start.slice(11,13)),start=Number(p.window.slice(0,2));return (h-start+24)%24<3};const ev=r.evidence.filter(inWindow);const cp=ev.filter(e=>e.cp);const cpDays=new Set(cp.filter(e=>e.clear && (Date.parse(e.clear.replace(' ','T')+'Z')-Date.parse(e.start.replace(' ','T')+'Z'))>=3600000).map(e=>e.start.slice(0,10))).size;const ratio=ev.length?cp.length/ev.length:0;const qualified=p.stable&&cpDays>=3&&ratio>=0.8;if(r.sharing_status!=='Self Sites')return {kind:'host',label:'B2S Power issue — investigate',detail:'Coordinate with '+(r.host_name?.trim()||'host (name unavailable)')+'; verify power evidence',cpDays,ratio};if(r.dg_operational==='Yes')return {kind:'verify',label:'DG issue needs to check',detail:'Verify DG start, runtime and power continuity',cpDays,ratio};if(qualified){if(/not operational|^no$/i.test(r.dg_operational??''))return {kind:'deploy',label:'YES — Restore / deploy DG',detail:'Arrange standby 30 min before '+p.window,cpDays,ratio};if(!r.dg_operational?.trim())return {kind:'deploy',label:'YES — Deploy mobile DG',detail:'Non-DG site; arrange standby 30 min before '+p.window,cpDays,ratio};return {kind:'verify',label:'Conditional — Verify DG',detail:'Verify unexpected DG status',cpDays,ratio}}return {kind:'no',label:'NO — Not justified yet',detail:'Requires ≥3 distinct CP-related outage dates of ≥60 min within risk window',cpDays,ratio}};
 const [action,setAction]=useState('All');
 const [heatMode,setHeatMode]=useState<'weekly'|'hourly'>('weekly');
 const affectedWeekdays=(r:Row)=>new Set(r.evidence.map(e=>new Date(e.start.slice(0,10)+'T12:00:00Z').getUTCDay())).size;
 const shown=rows.filter(r=>action==='All'||decision(r).kind===action).sort((a,b)=>Number(b.outage_minutes??0)-Number(a.outage_minutes??0)||b.outage_days-a.outage_days||b.outages-a.outages||affectedWeekdays(b)-affectedWeekdays(a)||Number(a.ca_pct??Infinity)-Number(b.ca_pct??Infinity));
 const colors:Record<string,string>={deploy:'#b91c1c',verify:'#b45309',host:'#2563eb',no:'#15803d'};
 const week=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
 const heatLabels=heatMode==='weekly'?week:Array.from({length:24},(_,i)=>String(i).padStart(2,'0')+':00');
 const cards=[{k:'Plat+ outage sites',v:rows.length,c:'#087b60',f:'All'},{k:'Repeated outage sites',v:rows.filter(r=>r.outage_days>=3).length,c:'#7c3aed',f:'All'},{k:'DG Needs to Deploy',v:rows.filter(r=>decision(r).kind==='deploy').length,c:'#b91c1c',f:'deploy'},{k:'DG Issue',v:rows.filter(r=>decision(r).kind==='verify').length,c:'#b45309',f:'verify'},{k:'B2S Power Issue',v:rows.filter(r=>decision(r).kind==='host').length,c:'#2563eb',f:'host'},{k:'DG not justified yet',v:rows.filter(r=>decision(r).kind==='no').length,c:'#475569',f:'no'}];
 return <section className="panel" style={{padding:20,background:"white",color:"#183343",borderRadius:12,marginTop:20}}><p>Rolling available FM history · PKT · evidence-based predictive advisory</p><div style={{display:'flex',gap:16,flexWrap:'wrap',margin:'12px 0'}}><label>Sub-Region <select value={region} onChange={e=>{setRegion(e.target.value);setEmployee({});setOpen('')}}><option value="All">All permitted sub-regions</option>{regions.map(x=><option key={x}>{x}</option>)}</select></label>{fields.map(f=><label key={f.key}>{f.label} <select value={employee[f.key]||"All"} onChange={e=>{setEmployee(prev=>({...prev,[f.key]:e.target.value}));setOpen("")}}><option>All</option>{Array.from(new Set(scoped.map(r=>String(master.get(String(r.site_id))?.[f.key]??"")).filter(Boolean))).sort().map(v=><option key={v}>{v}</option>)}</select></label>)}<label>DG decision <select value={action} onChange={e=>setAction(e.target.value)}><option value="All">All actions</option><option value="deploy">DG Needs to Deploy</option><option value="verify">DG Issue</option><option value="host">B2S Power Issue</option><option value="no">DG not justified yet</option></select></label></div>{busy?<p>Loading outage intelligence…</p>:error?<p className="error">{error}</p>:<><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(155px,1fr))',gap:12,margin:'16px 0'}}>{cards.map(k=><button key={k.k} onClick={()=>setAction(k.f)} style={{textAlign:'left',padding:16,background:k.c,color:'white',border:0,borderRadius:12,cursor:'pointer',boxShadow:'0 3px 9px #0002'}}><div>{k.k}</div><div style={{fontSize:30,fontWeight:800}}>{k.v}</div></button>)}</div><h3>Site-wise outage pattern heatmap</h3><div style={{display:'flex',gap:8,margin:'12px 0'}}>{(['weekly','hourly'] as const).map(mode=><button key={mode} onClick={()=>setHeatMode(mode)} aria-pressed={heatMode===mode} style={{padding:'9px 16px',borderRadius:8,border:'1px solid #9ac9b6',background:heatMode===mode?'#087b60':'white',color:heatMode===mode?'white':'#145844',fontWeight:700}}>{mode==='weekly'?'Weekly outage pattern':'Hourly outage pattern (PKT)'}</button>)}</div><p>Site-down alarms lasting at least 10 minutes, regardless of CP status. Each cell counts individual outage incidents starting in that weekday or hour. Green = zero incidents; yellow = one; orange = two; red = three or more. CP correlation is used separately for DG advisory.</p><div className="plat-outage-table" style={{overflowX:'auto'}}><style>{`.plat-outage-table table {width:100%;border-collapse:collapse;font-size:13px!important;color:#183343;} .plat-outage-table table th,.plat-outage-table table td {font-size:13px!important;text-align:center!important;vertical-align:middle!important;border:1px solid #dce5e9!important;padding:8px 7px;line-height:1.35;} .plat-outage-table table th {background:#e5f2ed!important;color:#16483e!important;font-weight:700;white-space:nowrap;} .plat-outage-table table tbody tr:nth-child(even){background:#f5f8fa;} .plat-outage-table table td:first-child,.plat-outage-table table td:first-child strong {font-size:15px!important;font-weight:800;} .plat-outage-table table td strong {font-size:13px;} .plat-outage-table table td button {font-size:13px;color:#087b60;font-weight:700;cursor:pointer;} .plat-outage-table table td div {line-height:1.4;} .plat-outage-table table td:nth-child(2){white-space:nowrap;}`}</style><table><thead><tr>{['Site','Sub-region','Sharing status','Monthly CA %',...heatLabels,'Days','Risk window (PKT)','CP match','DG status','Action','Evidence'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{shown.map(r=>{const p=pattern(r),d=decision(r),ca=master.get(String(r.site_id))?.monthlyAvb;return <Fragment key={r.site_id}><tr key={r.site_id}><td><strong>{r.site_id}</strong></td><td>{r.sub_region}</td><td style={{whiteSpace:'nowrap',fontWeight:600}}>{r.sharing_status?.trim()||'—'}</td><td style={{whiteSpace:'nowrap',fontWeight:700,background:ca==null||!Number.isFinite(ca)||ca<=0?'#f1f5f9':ca<95?'#fee2e2':ca<98?'#fef3c7':'#dcfce7',color:ca==null||!Number.isFinite(ca)||ca<=0?'#64748b':ca<95?'#991b1b':ca<98?'#92400e':'#166534'}}>{ca!=null&&Number.isFinite(ca)&&ca>0?ca.toFixed(2)+'%':'—'}</td>{heatLabels.map((day,i)=>{const ev=r.evidence.filter(e=>heatMode==='weekly'?(new Date(e.start.slice(0,10)+'T12:00:00Z').getUTCDay()+6)%7===i:Number(e.start.slice(11,13))===i);const n=ev.length;return <td key={day} style={{padding:3,textAlign:'center',minWidth:heatMode==='hourly'?42:48}}><div title={day+': '+n+' outage incidents'} style={{background:n>=3?'#b91c1c':n===2?'#fb923c':n===1?'#fde68a':'#dcfce7',color:n>=3?'white':'#17352b',padding:'9px 5px',borderRadius:5,fontWeight:700}}>{n||'–'}</div></td>})}<td>{new Set(r.evidence.map(e=>new Date(e.start.slice(0,10)+'T12:00:00Z').getUTCDay())).size}</td><td>{p.score?p.window:'No evidence'}<div style={{fontSize:11}}>{p.pct}% · {p.stable?'High':p.score>=2&&p.pct>=50?'Med':'Low'}</div></td><td title="CP-related outage dates lasting at least 60 minutes">{Math.round(d.ratio*100)}%<div style={{fontSize:11}}>{d.cpDays} CP days</div></td><td>{r.dg_operational==='Yes'?'DG OK':r.dg_operational==='Not Operational'?'DG NOK':!r.dg_operational?.trim()?'Non-DG':r.dg_operational}</td><td title={d.detail}><strong style={{color:colors[d.kind]}}>{d.kind==='host'?(r.host_name?.trim()||'Host unknown')+' – Power Issue':r.dg_operational==='Yes'?'Check DG':d.kind==='deploy'?'Deploy / Restore DG':d.kind==='verify'?'Verify DG':'Monitor'}</strong></td><td><button onClick={()=>setOpen(open===r.site_id?'':r.site_id)}>{open===r.site_id?'Hide':'View'}</button></td></tr>{open===r.site_id&&<tr key={r.site_id+'-evidence'}><td colSpan={heatLabels.length+10}><table><thead><tr><th>Site down (PKT)</th><th>Clear (PKT)</th><th>Alarm</th><th>CP overlap</th></tr></thead><tbody>{r.evidence.map((e,i)=><tr key={i}><td>{e.start.replace('T',' ').slice(0,16)}</td><td>{e.clear?.replace('T',' ').slice(0,16)??'Open / unknown'}</td><td>{e.title}</td><td>{e.cp?'Yes':'Not confirmed'}</td></tr>)}</tbody></table></td></tr>}</Fragment>})}</tbody></table></div></>}</section>
}
