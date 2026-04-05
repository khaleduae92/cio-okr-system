import { safeTrim } from "@/lib/projects/string-safe";

export function portfolioRecordStatusBadgeClass(status: string): string {
  const s = safeTrim(status).toLowerCase();
  if (s === "active") return "bg-emerald-50 text-emerald-800 ring-emerald-200/80";
  if (s === "on hold") return "bg-amber-50 text-amber-900 ring-amber-200/80";
  if (s === "closed") return "bg-slate-100 text-slate-700 ring-slate-200/80";
  return "bg-slate-50 text-slate-700 ring-slate-200/80";
}
