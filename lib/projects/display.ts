import type { PortfolioItemType } from "@/lib/projects/types";
import { safeTrim } from "@/lib/projects/string-safe";

/** Client-side display normalization only — does not change Supabase values. */

const STATUS_LABELS: Record<string, string> = {
  "on track": "On Track",
  "at risk": "At Risk",
  blocked: "Blocked",
  cancelled: "Cancelled",
  done: "Completed",
  completed: "Completed",
  "not started": "Not Started",
  "in trouble": "In Trouble",
};

const SMALL_CAPS: Record<string, string> = {
  hr: "HR",
  uat: "UAT",
  okrs: "OKRs",
  it: "IT",
  pm: "PM",
  pmo: "PMO",
};

/** Title-style labels for business unit, portfolio, and similar fields. */
export function formatEntityLabel(value: unknown): string {
  const head = safeTrim(value);
  if (!head) return "";
  let s = head.replace(/\s+/g, " ");
  s = s.replace(/\bcorparte\b/gi, "Corporate").replace(/\bcorparate\b/gi, "Corporate");
  return s.split(/\s+/).map((word) => {
    if (word === "&") return "&";
    const lw = word.toLowerCase();
    if (SMALL_CAPS[lw]) return SMALL_CAPS[lw];
    if (word.includes("-")) {
      return word
        .split("-")
        .map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase())
        .join("-");
    }
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  }).join(" ");
}

export function formatStatusLabel(value: unknown): string {
  const t = safeTrim(value);
  if (!t) return "—";
  const k = t.toLowerCase();
  return STATUS_LABELS[k] ?? formatEntityLabel(value);
}

/** Table / inline pills for `projects.status` (legacy values still styled). */
export function projectStatusBadgeClass(status: unknown): string {
  const s = safeTrim(status).toLowerCase();
  if (s === "on track")
    return "bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-600/20";
  if (s === "at risk")
    return "bg-amber-50 text-amber-900 ring-1 ring-inset ring-amber-500/30";
  if (s === "blocked" || s === "in trouble")
    return "bg-red-50 text-red-800 ring-1 ring-inset ring-red-600/25";
  if (s === "not started")
    return "bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-400/25";
  if (s === "cancelled")
    return "bg-zinc-200/90 text-zinc-800 ring-1 ring-inset ring-zinc-500/30";
  if (s === "done" || s === "completed")
    return "bg-teal-50 text-teal-800 ring-1 ring-inset ring-teal-600/20";
  return "bg-violet-50 text-violet-800 ring-1 ring-inset ring-violet-500/20";
}

/** Executive detail header card tint from delivery status. */
export function executiveHeaderShellClass(status: unknown): { card: string; wash: string } {
  const s = safeTrim(status).toLowerCase();
  if (s === "on track") {
    return {
      card: "border-emerald-200/50 bg-gradient-to-br from-emerald-50/80 via-white to-white",
      wash: "from-emerald-500/14 via-emerald-400/6 to-transparent",
    };
  }
  if (s === "at risk") {
    return {
      card: "border-amber-200/55 bg-gradient-to-br from-amber-50/75 via-white to-white",
      wash: "from-amber-500/14 via-amber-400/6 to-transparent",
    };
  }
  if (s === "blocked" || s === "in trouble") {
    return {
      card: "border-red-200/50 bg-gradient-to-br from-red-50/65 via-white to-white",
      wash: "from-red-500/12 via-red-400/5 to-transparent",
    };
  }
  if (s === "not started") {
    return {
      card: "border-slate-200/80 bg-gradient-to-br from-slate-100/70 via-white to-white",
      wash: "from-slate-500/10 via-slate-400/5 to-transparent",
    };
  }
  if (s === "cancelled") {
    return {
      card: "border-zinc-300/80 bg-gradient-to-br from-zinc-200/55 via-white to-white",
      wash: "from-zinc-600/12 via-zinc-500/6 to-transparent",
    };
  }
  if (s === "done" || s === "completed") {
    return {
      card: "border-teal-200/45 bg-gradient-to-br from-teal-50/55 via-white to-white",
      wash: "from-teal-500/10 via-teal-400/5 to-transparent",
    };
  }
  return {
    card: "border-slate-200/80 bg-gradient-to-br from-slate-50/90 via-white to-white",
    wash: "from-slate-400/10 via-slate-300/5 to-transparent",
  };
}

/** Left accent for status menu rows (matches pill semantics). */
export function projectStatusMenuAccentClass(status: unknown): string {
  const s = safeTrim(status).toLowerCase();
  if (s === "on track") return "border-l-emerald-500";
  if (s === "at risk") return "border-l-amber-500";
  if (s === "blocked" || s === "in trouble") return "border-l-red-500";
  if (s === "not started") return "border-l-slate-400";
  if (s === "cancelled") return "border-l-zinc-600";
  if (s === "done" || s === "completed") return "border-l-teal-500";
  return "border-l-violet-400";
}

/** PM / owner: capitalize if all-lowercase; otherwise leave as stored. */
export function formatPersonLabel(value: unknown): string {
  const s = safeTrim(value);
  if (!s) return "";
  if (s !== s.toLowerCase()) return s;
  return s.replace(/\b[\w'-]+\b/g, (word) => {
    const lw = word.toLowerCase();
    if (SMALL_CAPS[lw]) return SMALL_CAPS[lw];
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  });
}

/** Shared sizing so Project / BAU pills align in tables and headers. */
const portfolioItemTypePillBase =
  "inline-flex min-w-[4.75rem] shrink-0 items-center justify-center rounded-full px-2.5 py-1 text-xs font-semibold tracking-wide tabular-nums";

/** Pill styles for portfolio item type (table + detail). */
export function portfolioItemTypeBadgeClass(t: PortfolioItemType): string {
  if (t === "BAU") {
    return `${portfolioItemTypePillBase} bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-300/60`;
  }
  return `${portfolioItemTypePillBase} bg-indigo-600 text-white shadow-sm ring-1 ring-inset ring-indigo-700/30`;
}

/** OKR link column / detail status. */
export function okrLinkBadgeClass(linked: boolean): string {
  if (linked) {
    return "bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-600/25";
  }
  return "bg-orange-50/90 text-orange-900 ring-1 ring-inset ring-orange-300/50";
}

/** Executive “last activity” line: relative when recent, otherwise medium date + short time. */
export function formatLastActivity(iso: unknown): string {
  const s = safeTrim(iso);
  if (!s) return "—";
  const d = new Date(s);
  if (isNaN(d.getTime())) return "—";
  const diffMs = Date.now() - d.getTime();
  if (diffMs < 0) {
    return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  }
  const diffM = Math.floor(diffMs / 60_000);
  if (diffM < 1) return "Just now";
  if (diffM < 60) return `${diffM} minute${diffM === 1 ? "" : "s"} ago`;
  const diffH = Math.floor(diffM / 60);
  if (diffH < 24) return `${diffH} hour${diffH === 1 ? "" : "s"} ago`;
  const diffD = Math.floor(diffH / 24);
  if (diffD < 7) return `${diffD} day${diffD === 1 ? "" : "s"} ago`;
  return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
