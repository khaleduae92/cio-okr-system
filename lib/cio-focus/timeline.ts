import { safeTrim } from "@/lib/projects/string-safe";
import type { Project } from "@/lib/projects/types";
import type { PortfolioRecord } from "@/lib/portfolios/types";

export type TimelinePeriod =
  | "all"
  | "Q1"
  | "Q2"
  | "Q3"
  | "Q4"
  | "1"
  | "2"
  | "3"
  | "4"
  | "5"
  | "6"
  | "7"
  | "8"
  | "9"
  | "10"
  | "11"
  | "12";

export type BarTone = "on_track" | "at_risk" | "delayed" | "not_started";

export function parseLocalDate(iso: string): Date | null {
  const t = safeTrim(iso);
  if (!t) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]) - 1;
    const d = Number(m[3]);
    const dt = new Date(y, mo, d);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  const dt = new Date(t);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function yearBounds(year: number): { start: Date; end: Date } {
  return {
    start: new Date(year, 0, 1, 0, 0, 0, 0),
    end: new Date(year, 11, 31, 23, 59, 59, 999),
  };
}

/** Inclusive window inside `year` for month (1–12) or quarter. */
export function periodWindow(year: number, period: TimelinePeriod): { start: Date; end: Date } {
  const { start: y0, end: y1 } = yearBounds(year);
  if (period === "all") return { start: y0, end: y1 };
  if (period === "Q1") return { start: new Date(year, 0, 1), end: new Date(year, 2, 31, 23, 59, 59, 999) };
  if (period === "Q2") return { start: new Date(year, 3, 1), end: new Date(year, 5, 30, 23, 59, 59, 999) };
  if (period === "Q3") return { start: new Date(year, 6, 1), end: new Date(year, 8, 30, 23, 59, 59, 999) };
  if (period === "Q4") return { start: new Date(year, 9, 1), end: new Date(year, 11, 31, 23, 59, 59, 999) };
  const monthIndex = Math.min(11, Math.max(0, Number(period) - 1));
  const start = new Date(year, monthIndex, 1);
  const end = new Date(year, monthIndex + 1, 0, 23, 59, 59, 999);
  return { start, end };
}

function rangesOverlap(a0: number, a1: number, b0: number, b1: number): boolean {
  return a1 >= b0 && a0 <= b1;
}

export function projectActiveForExecutive(p: Project): boolean {
  const st = safeTrim(p.stage).toLowerCase();
  const status = safeTrim(p.status).toLowerCase();
  if (st === "cancelled" || status === "cancelled") return false;
  if (st === "completed") return false;
  return true;
}

export function assignPortfolioId(
  p: Project,
  portfolios: PortfolioRecord[],
): { portfolioId: string; synthetic: boolean } {
  if (p.portfolioId) {
    const byId = portfolios.find((x) => x.id === p.portfolioId);
    if (byId) return { portfolioId: byId.id, synthetic: false };
  }
  const nameKey = safeTrim(p.deliveryPortfolio).toLowerCase();
  if (nameKey) {
    const byName = portfolios.find((x) => safeTrim(x.name).toLowerCase() === nameKey);
    if (byName) return { portfolioId: byName.id, synthetic: false };
  }
  return { portfolioId: `__other_${nameKey || "none"}`, synthetic: true };
}

export function projectOverlapsWindow(
  p: Project,
  windowStart: Date,
  windowEnd: Date,
  fallbackStart: Date,
): boolean {
  const s = parseLocalDate(p.startDate);
  const e = parseLocalDate(p.targetEndDate);
  const p0 = (s ?? fallbackStart).getTime();
  const p1 = (e ?? s ?? fallbackStart).getTime();
  const w0 = windowStart.getTime();
  const w1 = windowEnd.getTime();
  return rangesOverlap(p0, p1, w0, w1);
}

/** Linear expectation: behind if actual progress trails expected by more than `slack` points. */
export function isBehindSchedule(p: Project, today: Date, slack = 8): boolean {
  const start = parseLocalDate(p.startDate);
  const end = parseLocalDate(p.targetEndDate);
  if (!start || !end) return false;
  const t = today.getTime();
  if (t < start.getTime()) return false;
  if (t > end.getTime()) return p.progressPercent < 99;
  const duration = end.getTime() - start.getTime();
  if (duration <= 0) return false;
  const elapsed = t - start.getTime();
  const expected = (elapsed / duration) * 100;
  return p.progressPercent + slack < expected;
}

export function barTone(p: Project): BarTone {
  const s = safeTrim(p.status).toLowerCase();
  if (s === "cancelled") return "not_started";
  if (s === "blocked") return "delayed";
  if (s === "at risk") return "at_risk";
  if (s === "not started") return "not_started";
  if (s === "on track") return "on_track";
  return "on_track";
}

export function barLayoutInYear(
  p: Project,
  year: number,
  fallbackStart: Date,
): { leftPct: number; widthPct: number } | null {
  const { start: y0, end: y1 } = yearBounds(year);
  const y0t = y0.getTime();
  const y1t = y1.getTime();
  const span = y1t - y0t;
  if (span <= 0) return null;

  const ps = parseLocalDate(p.startDate);
  const pe = parseLocalDate(p.targetEndDate);
  const start = ps ?? fallbackStart;
  const end = pe ?? ps ?? fallbackStart;
  const p0 = start.getTime();
  const p1 = Math.max(end.getTime(), p0 + 24 * 60 * 60 * 1000);

  const vis0 = Math.max(p0, y0t);
  const vis1 = Math.min(p1, y1t);
  if (vis1 < y0t || vis0 > y1t) return null;

  const leftPct = ((vis0 - y0t) / span) * 100;
  const widthPct = Math.max(0.6, ((vis1 - vis0) / span) * 100);
  return { leftPct, widthPct };
}

export function todayPercentInYear(today: Date, year: number): number | null {
  const { start: y0, end: y1 } = yearBounds(year);
  const t = today.getTime();
  if (t < y0.getTime() || t > y1.getTime()) return null;
  return ((t - y0.getTime()) / (y1.getTime() - y0.getTime())) * 100;
}

export type FocusKpis = {
  totalActive: number;
  pctOnTrack: number | null;
  atRisk: number;
  avgProgress: number | null;
};

export function computeFocusKpis(projects: Project[]): FocusKpis {
  const active = projects.filter(projectActiveForExecutive);
  const n = active.length;
  if (n === 0) {
    return { totalActive: 0, pctOnTrack: null, atRisk: 0, avgProgress: null };
  }
  const onTrack = active.filter((p) => safeTrim(p.status).toLowerCase() === "on track").length;
  const atRisk = active.filter((p) => safeTrim(p.status).toLowerCase() === "at risk").length;
  const avgProgress =
    Math.round((active.reduce((s, p) => s + p.progressPercent, 0) / n) * 10) / 10;
  return {
    totalActive: n,
    pctOnTrack: Math.round((onTrack / n) * 1000) / 10,
    atRisk,
    avgProgress,
  };
}

const TONE_CLASS: Record<BarTone, string> = {
  on_track: "bg-emerald-500",
  at_risk: "bg-amber-400",
  delayed: "bg-rose-500",
  not_started: "bg-slate-400",
};

export function barToneClasses(tone: BarTone, behind: boolean): string {
  const base = TONE_CLASS[tone];
  if (behind) {
    return `${base} ring-2 ring-rose-600 ring-offset-1`;
  }
  return base;
}

export const MONTH_LABELS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
