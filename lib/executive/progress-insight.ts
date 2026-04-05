/** Shared CIO-style progress / delta semantics (no React). */

export type ProgressTrend = "up" | "down" | "flat";

export function trendFromDelta(delta: number, epsilon = 0.05): ProgressTrend {
  if (!Number.isFinite(delta)) return "flat";
  if (delta > epsilon) return "up";
  if (delta < -epsilon) return "down";
  return "flat";
}

export function trendArrowChar(trend: ProgressTrend): string {
  switch (trend) {
    case "up":
      return "↑";
    case "down":
      return "↓";
    default:
      return "=";
  }
}

export function trendArrowClass(trend: ProgressTrend): string {
  switch (trend) {
    case "up":
      return "text-emerald-600";
    case "down":
      return "text-red-600";
    default:
      return "text-slate-400";
  }
}

/** Clamp for progress bars / widths — never NaN. */
export function clampDisplayPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

/** Display current % with 0 or 1 decimal (never NaN). */
export function formatPercentValue(value: number, decimals: 0 | 1): string {
  const x = clampDisplayPercent(value);
  return decimals === 0 ? String(Math.round(x)) : x.toFixed(1);
}

/** Signed delta for inline display, e.g. +5.2% or -3.0% */
export function formatSignedPercent(delta: number, decimals: 0 | 1 = 0): string {
  if (!Number.isFinite(delta)) return decimals === 0 ? "0%" : "0.0%";
  const r = decimals === 0 ? Math.round(delta) : Math.round(delta * 10) / 10;
  if (r === 0) return decimals === 0 ? "0%" : "0.0%";
  const absStr = decimals === 0 ? String(Math.abs(r)) : Math.abs(r).toFixed(1);
  return `${r > 0 ? "+" : "-"}${absStr}%`;
}

export function stagnationFromDelta(
  hasComparableHistory: boolean,
  delta: number | null,
  epsilon = 0.5,
): boolean {
  if (!hasComparableHistory || delta === null || !Number.isFinite(delta)) return false;
  return Math.abs(delta) < epsilon;
}
