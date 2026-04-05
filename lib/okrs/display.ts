import { safeTrim } from "@/lib/projects/string-safe";

export function okrStatusBadgeClass(status: string): string {
  const s = safeTrim(status).toLowerCase();
  if (s === "draft") return "bg-slate-100 text-slate-700 ring-slate-200/80";
  if (s === "active" || s === "on track") return "bg-emerald-50 text-emerald-900 ring-emerald-200/80";
  if (s === "at risk") return "bg-amber-50 text-amber-900 ring-amber-200/80";
  if (s === "completed") return "bg-indigo-50 text-indigo-900 ring-indigo-200/80";
  return "bg-slate-50 text-slate-700 ring-slate-200/80";
}
