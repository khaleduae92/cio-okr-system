import { safeTrim } from "@/lib/projects/string-safe";
import type { CioObjectiveStatus } from "@/lib/cio-objectives/types";

export function cioObjectiveStatusBadgeClass(status: unknown): string {
  const s = safeTrim(status).toLowerCase();
  if (s === "active") return "bg-emerald-50 text-emerald-900 ring-emerald-200/80";
  if (s === "on track") return "bg-sky-50 text-sky-900 ring-sky-200/80";
  if (s === "at risk") return "bg-amber-50 text-amber-950 ring-amber-200/80";
  if (s === "completed") return "bg-slate-100 text-slate-700 ring-slate-200/80";
  return "bg-violet-50 text-violet-800 ring-violet-200/80";
}

export function formatCioObjectiveStatusLabel(value: unknown): string {
  const t = safeTrim(value);
  if (!t) return "—";
  const k = t.toLowerCase();
  if (k === "on track") return "On Track";
  if (k === "at risk") return "At Risk";
  return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
}

export function normalizeCioObjectiveStatus(value: unknown): CioObjectiveStatus {
  const s = safeTrim(value);
  const hit = (
    ["Active", "On Track", "At Risk", "Completed"] as CioObjectiveStatus[]
  ).find((o) => o.toLowerCase() === s.toLowerCase());
  return hit ?? "Active";
}
