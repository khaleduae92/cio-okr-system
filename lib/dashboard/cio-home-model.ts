import { enrichCioObjectiveRows } from "@/lib/cio-objectives/rollups";
import type { CioObjectiveRecord } from "@/lib/cio-objectives/types";
import { stagnationFromDelta } from "@/lib/executive/progress-insight";
import type { OkrListRow } from "@/lib/okrs/types";
import { filterRollupWeights } from "@/lib/reports/weekly-presentation-model";
import { safeTrim } from "@/lib/projects/string-safe";
import type { Project } from "@/lib/projects/types";
import type { PortfolioRecord } from "@/lib/portfolios/types";

export type ProgressPairsMap = Record<string, { latest: number; previous: number | null }>;

const WEEKLY_EPS = 0.05;

function rollupAsOf(
  weights: { projectId: string; weight: number }[],
  asOf: Record<string, number>,
): number | null {
  if (weights.length === 0) return null;
  let s = 0;
  for (const w of weights) {
    const v = asOf[w.projectId];
    if (v === undefined || !Number.isFinite(v)) return null;
    s += (Math.min(100, Math.max(0, v)) * w.weight) / 100;
  }
  return Math.min(100, Math.round(s * 10) / 10);
}

function roundAvg(nums: number[]): number | null {
  if (nums.length === 0) return null;
  return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10;
}

export type CioHomeAlertSeverity = "critical" | "warning";

export type CioHomeAlert = {
  id: string;
  severity: CioHomeAlertSeverity;
  label: string;
  detail: string;
  href: string;
};

export type CioHomeObjectiveRow = {
  id: string;
  title: string;
  progressPercent: number | null;
  weeklyDeltaPercent: number | null;
  status: string;
};

export type CioHomePortfolioRow = {
  id: string;
  name: string;
  progressPercent: number | null;
  signal: "green" | "yellow" | "red";
};

export type CioHomeProjectMini = {
  id: string;
  name: string;
  progress: number;
  portfolioLabel: string;
};

export type CioHomeModel = {
  comparisonAvailable: boolean;
  kpis: {
    overallProgressPercent: number | null;
    weeklyDeltaPercent: number | null;
    atRiskObjectives: number;
    stagnantOkrs: number;
    improvedThisWeek: number;
    noMovementOkrs: number;
  };
  weeklyMovement: { improved: number; declined: number; noChange: number };
  alerts: CioHomeAlert[];
  objectives: CioHomeObjectiveRow[];
  portfolios: CioHomePortfolioRow[];
  topProjects: CioHomeProjectMini[];
  bottomProjects: CioHomeProjectMini[];
};

function portfolioNameKey(name: string): string {
  return safeTrim(name).toLowerCase();
}

function linkedProjectsForPortfolio(portfolio: PortfolioRecord, projects: Project[]): Project[] {
  const key = portfolioNameKey(portfolio.name);
  return projects.filter((p) => portfolioNameKey(p.deliveryPortfolio) === key);
}

/** RAG from delivery health + average progress (no history RPC required). */
function portfolioSignal(linked: Project[]): "green" | "yellow" | "red" {
  const atRisk = linked.some((p) => safeTrim(p.status).toLowerCase() === "at risk");
  if (linked.length === 0) return "yellow";
  const avg = linked.reduce((s, p) => s + p.progressPercent, 0) / linked.length;
  if (atRisk || avg < 38) return "red";
  if (!atRisk && avg >= 55) return "green";
  return "yellow";
}

function effectiveOkrWeeklyDelta(
  okr: OkrListRow,
  projectById: Map<string, Project>,
  asOfSelected: Record<string, number>,
  asOfCompare: Record<string, number>,
  comparisonAvailable: boolean,
): number | null {
  const fw = filterRollupWeights(okr.rollupWeights, null, projectById);
  if (fw.length === 0) return null;
  if (comparisonAvailable) {
    const sel = rollupAsOf(fw, asOfSelected);
    const cmp = rollupAsOf(fw, asOfCompare);
    if (sel !== null && cmp !== null && Number.isFinite(sel - cmp)) {
      return Math.round((sel - cmp) * 10) / 10;
    }
  }
  if (okr.hasProgressCompare && okr.progressDelta !== null && Number.isFinite(okr.progressDelta)) {
    return okr.progressDelta;
  }
  return null;
}

export function computeCioHomeModel(
  objectives: CioObjectiveRecord[],
  okrRows: OkrListRow[],
  projects: Project[],
  portfolios: PortfolioRecord[],
  asOfSelected: Record<string, number>,
  asOfCompare: Record<string, number>,
  comparisonAvailable: boolean,
  progressPairs: ProgressPairsMap,
): CioHomeModel {
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const objectiveRows = enrichCioObjectiveRows(objectives, okrRows);

  const okrDeltaList: { okr: OkrListRow; delta: number | null }[] = okrRows.map((okr) => ({
    okr,
    delta: effectiveOkrWeeklyDelta(okr, projectById, asOfSelected, asOfCompare, comparisonAvailable),
  }));

  const comparedDeltas = okrDeltaList.map((x) => x.delta).filter((d): d is number => d !== null);
  const weeklyAvgDelta = roundAvg(comparedDeltas);

  let improved = 0;
  let declined = 0;
  let noChange = 0;
  for (const { delta } of okrDeltaList) {
    if (delta === null) continue;
    if (delta > WEEKLY_EPS) improved += 1;
    else if (delta < -WEEKLY_EPS) declined += 1;
    else noChange += 1;
  }

  const stagnantOkrs = okrRows.filter((r) => r.stagnating).length;
  const atRiskObjectives = objectiveRows.filter((o) => o.status === "At Risk").length;

  const objProgresses = objectiveRows
    .map((r) => r.calculatedProgress)
    .filter((p): p is number => p !== null);
  const overallProgress = roundAvg(objProgresses);

  const okrDeltaById = new Map(okrDeltaList.map((x) => [x.okr.id, x.delta]));

  const objectivesOut: CioHomeObjectiveRow[] = objectiveRows.map((obj) => {
    const kids = okrRows.filter((r) => safeTrim(r.objectiveId) === obj.id);
    const deltas = kids
      .map((k) => okrDeltaById.get(k.id))
      .filter((d): d is number => d !== null);
    return {
      id: obj.id,
      title: safeTrim(obj.title) || "Objective",
      progressPercent: obj.calculatedProgress,
      weeklyDeltaPercent: roundAvg(deltas),
      status: obj.status,
    };
  });

  const portfoliosOut: CioHomePortfolioRow[] = [...portfolios]
    .sort((a, b) =>
      safeTrim(a.name).localeCompare(safeTrim(b.name), undefined, { sensitivity: "base" }),
    )
    .map((pf) => {
      const linked = linkedProjectsForPortfolio(pf, projects);
      const progressPercent =
        linked.length === 0
          ? null
          : Math.round((linked.reduce((s, p) => s + p.progressPercent, 0) / linked.length) * 10) / 10;
      return {
        id: pf.id,
        name: pf.name,
        progressPercent,
        signal: portfolioSignal(linked),
      };
    });

  const deliveryProjects = projects.filter(
    (p) => p.okrLinked && p.stage !== "Cancelled" && p.stage !== "Completed",
  );
  const byProgress = [...deliveryProjects].sort((a, b) => b.progressPercent - a.progressPercent);
  const topProjects: CioHomeProjectMini[] = byProgress.slice(0, 5).map((p) => ({
    id: p.id,
    name: safeTrim(p.name) || "Project",
    progress: p.progressPercent,
    portfolioLabel: safeTrim(p.deliveryPortfolio) || "—",
  }));
  const bottomProjects: CioHomeProjectMini[] = byProgress
    .slice(-5)
    .reverse()
    .map((p) => ({
      id: p.id,
      name: safeTrim(p.name) || "Project",
      progress: p.progressPercent,
      portfolioLabel: safeTrim(p.deliveryPortfolio) || "—",
    }));

  const alerts: CioHomeAlert[] = [];

  for (const o of objectiveRows) {
    if (o.status === "At Risk") {
      alerts.push({
        id: `obj-risk-${o.id}`,
        severity: "critical",
        label: "Objective at risk",
        detail: safeTrim(o.title) || "CIO objective",
        href: `/cio-objectives/${o.id}`,
      });
    }
  }

  for (const p of deliveryProjects) {
    if (safeTrim(p.status).toLowerCase() === "at risk") {
      alerts.push({
        id: `proj-risk-${p.id}`,
        severity: "critical",
        label: "Project delivery at risk",
        detail: `${safeTrim(p.name) || "Project"} · ${safeTrim(p.deliveryPortfolio) || "Portfolio"}`,
        href: `/projects/${p.id}`,
      });
    }
    const pair = progressPairs[p.id];
    if (pair && pair.previous !== null && Number.isFinite(pair.latest) && Number.isFinite(pair.previous)) {
      const d = Math.round((pair.latest - pair.previous) * 10) / 10;
      if (d < -WEEKLY_EPS) {
        alerts.push({
          id: `proj-down-${p.id}`,
          severity: "warning",
          label: "Declining progress",
          detail: `${safeTrim(p.name) || "Project"} (${d}% vs prior snapshot)`,
          href: `/projects/${p.id}`,
        });
      } else if (
        stagnationFromDelta(true, d) &&
        safeTrim(p.status).toLowerCase() !== "at risk" &&
        p.progressPercent < 55
      ) {
        alerts.push({
          id: `proj-flat-${p.id}`,
          severity: "warning",
          label: "Limited movement",
          detail: `${safeTrim(p.name) || "Project"} — flat vs prior snapshot while delivery still needs lift`,
          href: `/projects/${p.id}`,
        });
      }
    }
  }

  for (const { okr, delta } of okrDeltaList) {
    if (delta !== null && delta < -WEEKLY_EPS) {
      const obj = objectiveRows.find((x) => x.id === safeTrim(okr.objectiveId));
      alerts.push({
        id: `okr-down-${okr.id}`,
        severity: "warning",
        label: "OKR losing ground",
        detail: `${safeTrim(okr.name) || "OKR"}${obj ? ` · ${safeTrim(obj.title)}` : ""}`,
        href: "/okrs",
      });
    }
    if (okr.stagnating) {
      alerts.push({
        id: `okr-stag-${okr.id}`,
        severity: "warning",
        label: "OKR with no meaningful movement",
        detail: `${safeTrim(okr.name) || "OKR"} — roll-up flat vs prior progress snapshot`,
        href: "/okrs",
      });
    }
  }

  const seen = new Set<string>();
  const deduped = alerts.filter((a) => {
    if (seen.has(a.id)) return false;
    seen.add(a.id);
    return true;
  });
  deduped.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === "critical" ? -1 : 1;
    return a.detail.localeCompare(b.detail, undefined, { sensitivity: "base" });
  });

  return {
    comparisonAvailable,
    kpis: {
      overallProgressPercent: overallProgress,
      weeklyDeltaPercent: weeklyAvgDelta,
      atRiskObjectives,
      stagnantOkrs,
      improvedThisWeek: improved,
      noMovementOkrs: noChange,
    },
    weeklyMovement: { improved, declined, noChange },
    alerts: deduped.slice(0, 14),
    objectives: objectivesOut,
    portfolios: portfoliosOut,
    topProjects,
    bottomProjects,
  };
}
