"use client";

import {
  formatPercentValue,
  formatSignedPercent,
  trendArrowChar,
  trendArrowClass,
  trendFromDelta,
} from "@/lib/executive/progress-insight";

export type ProgressNoComparisonHint =
  | "first_update"
  | "no_comparison_yet"
  | "first_calculation";

function noCompareHint(
  whenNoComparison: ProgressNoComparisonHint,
  layout: "inline" | "stacked",
): string {
  if (layout === "stacked") {
    return "Baseline set — no comparison yet";
  }
  if (whenNoComparison === "first_update") {
    return "Baseline set — no comparison yet";
  }
  if (whenNoComparison === "first_calculation") {
    return "First calculation — no comparison yet";
  }
  return "No comparison yet";
}

/**
 * Executive progress: inline (OKR table) or stacked (project list / header) with optional delta.
 */
export function ExecutiveProgressInline({
  current,
  delta,
  hasPriorForDelta,
  whenNoComparison,
  percentDecimals = 0,
  layout = "inline",
  className = "",
}: {
  current: number;
  /** Meaningful when `hasPriorForDelta` (includes 0 for “no change”). */
  delta: number | null;
  /** A prior snapshot exists so `delta` is defined. */
  hasPriorForDelta: boolean;
  /** When `!hasPriorForDelta`: history / snapshot state for messaging (inline layout only refines copy). */
  whenNoComparison: ProgressNoComparisonHint;
  /** OKR views often use 1 decimal; portfolio list defaults to 0. */
  percentDecimals?: 0 | 1;
  /** `stacked`: main % on first line, comparison or baseline on the second (projects). */
  layout?: "inline" | "stacked";
  className?: string;
}) {
  const pctLabel = `${formatPercentValue(current, percentDecimals)}%`;

  const canCompare =
    hasPriorForDelta && delta !== null && Number.isFinite(delta);

  const wrapClass =
    layout === "stacked"
      ? `flex flex-col gap-0.5 ${className}`
      : `flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 ${className}`;

  if (canCompare) {
    const trend = trendFromDelta(delta);
    if (trend === "flat") {
      return (
        <div className={wrapClass}>
          <span className="text-sm font-bold tabular-nums text-slate-900">{pctLabel}</span>
          <span className="text-xs font-medium text-slate-500">No change</span>
        </div>
      );
    }
    const arrow = trendArrowChar(trend);
    const ac = trendArrowClass(trend);
    if (layout === "stacked") {
      return (
        <div className={wrapClass}>
          <span className="text-sm font-bold tabular-nums text-slate-900">{pctLabel}</span>
          <div className="flex flex-wrap items-baseline gap-x-1">
            <span className={`text-xs font-semibold tabular-nums ${ac}`} aria-hidden>
              {arrow}
            </span>
            <span className={`text-xs font-semibold tabular-nums ${ac}`}>
              {formatSignedPercent(delta, percentDecimals)}
            </span>
            <span className="text-xs font-medium text-slate-500">vs last update</span>
          </div>
        </div>
      );
    }
    return (
      <div className={wrapClass}>
        <span className="text-sm font-bold tabular-nums text-slate-900">{pctLabel}</span>
        <span className={`text-sm font-semibold tabular-nums ${ac}`} aria-hidden>
          {arrow}
        </span>
        <span className={`text-xs font-semibold tabular-nums ${ac}`}>
          {formatSignedPercent(delta, percentDecimals)}
        </span>
      </div>
    );
  }

  const hint = noCompareHint(whenNoComparison, layout);
  if (layout === "stacked") {
    return (
      <div className={wrapClass}>
        <span className="text-sm font-bold tabular-nums text-slate-900">{pctLabel}</span>
        <span className="text-xs font-medium leading-snug text-slate-500">{hint}</span>
      </div>
    );
  }
  return (
    <div className={wrapClass}>
      <span className="text-sm font-bold tabular-nums text-slate-900">{pctLabel}</span>
      <span className="text-xs font-medium text-slate-500">{hint}</span>
    </div>
  );
}
