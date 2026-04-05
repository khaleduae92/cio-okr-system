import { clampDisplayPercent, stagnationFromDelta } from "@/lib/executive/progress-insight";
import type { OkrProjectLinkPair } from "@/lib/okrs/db";
import { safeTrim } from "@/lib/projects/string-safe";
import type { Project } from "@/lib/projects/types";
import type { PortfolioRecord } from "@/lib/portfolios/types";

/** Latest + previous snapshot from `project_progress_history` (via RPC). */
export type ProgressPairsMap = Record<string, { latest: number; previous: number | null }>;

export function linkedProjectsForPortfolio(portfolio: PortfolioRecord, projects: Project[]): Project[] {
  const nameKey = safeTrim(portfolio.name).toLowerCase();
  return projects.filter((p) => safeTrim(p.deliveryPortfolio).toLowerCase() === nameKey);
}

export function portfolioRelevantProjectIds(
  portfolios: PortfolioRecord[],
  projects: Project[],
): string[] {
  const keys = new Set(portfolios.map((p) => safeTrim(p.name).toLowerCase()));
  return projects
    .filter((p) => keys.has(safeTrim(p.deliveryPortfolio).toLowerCase()))
    .map((p) => p.id);
}

function projectDisplayProgress(p: Project, pairs: ProgressPairsMap): number {
  const pair = pairs[p.id];
  if (pair && Number.isFinite(pair.latest)) return clampDisplayPercent(pair.latest);
  return clampDisplayPercent(p.progressPercent);
}

function projectHistoryDelta(p: Project, pairs: ProgressPairsMap): number | null {
  const pair = pairs[p.id];
  if (!pair || pair.previous === null) return null;
  const d = pair.latest - pair.previous;
  if (!Number.isFinite(d)) return null;
  return Math.round(d * 10) / 10;
}

/** History-based display % for a project row (for detail tables). */
export function portfolioProjectDisplayProgress(p: Project, pairs: ProgressPairsMap): number {
  return projectDisplayProgress(p, pairs);
}

/** Latest − previous from `project_progress_history` when both exist. */
export function portfolioProjectHistoryDelta(p: Project, pairs: ProgressPairsMap): number | null {
  return projectHistoryDelta(p, pairs);
}

/** Current vs prior ISO week snapshot delta for one project. */
export function portfolioProjectWeeklyDelta(
  p: Project,
  asOfSelected: Record<string, number>,
  asOfCompare: Record<string, number>,
): number | null {
  const a = asOfSelected[p.id];
  const b = asOfCompare[p.id];
  if (a === undefined || b === undefined || !Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((a - b) * 10) / 10;
}

export type PortfolioTrend = "Improving" | "Declining" | "Stagnant";
export type PortfolioSignal = "green" | "yellow" | "red";

export type PortfolioOkrBreakdown = {
  okrId: string;
  okrName: string;
  linkedProjectCount: number;
  avgLinkedProgress: number | null;
};

export type PortfolioExpansionDetail = {
  topProject: { id: string; name: string; progress: number } | null;
  worstProject: { id: string; name: string; progress: number } | null;
  stagnantProjects: { id: string; name: string; progressDelta: number }[];
  okrBreakdown: PortfolioOkrBreakdown[];
};

export type PortfolioDashboardMetrics = {
  overallProgressPercent: number | null;
  deltaVsPriorSnapshot: number | null;
  comparedSnapshotsCount: number;
  atRiskProjectsCount: number;
  stagnantProjectsCount: number;
  noMovementProjectsCount: number;
  trend: PortfolioTrend;
  signal: PortfolioSignal;
  weeklyAvgDelta: number | null;
  weeklyImproved: number;
  weeklyDeclined: number;
  weeklyFlat: number;
  expansion: PortfolioExpansionDetail;
};

function trendFromMeanDelta(mean: number | null): PortfolioTrend {
  if (mean === null || !Number.isFinite(mean)) return "Stagnant";
  if (mean > 0.5) return "Improving";
  if (mean < -0.5) return "Declining";
  return "Stagnant";
}

function signalFromInputs(input: {
  atRisk: number;
  trend: PortfolioTrend;
  overall: number | null;
}): PortfolioSignal {
  if (input.atRisk > 0 || input.trend === "Declining") return "red";
  const o = input.overall;
  if (o !== null && o < 38) return "red";
  if (input.trend === "Improving" && input.atRisk === 0 && o !== null && o >= 52) return "green";
  if (o !== null && o < 55) return "yellow";
  return "yellow";
}

export function computePortfolioDashboardMetrics(
  portfolio: PortfolioRecord,
  projects: Project[],
  pairs: ProgressPairsMap,
  asOfSelected: Record<string, number>,
  asOfCompare: Record<string, number>,
  okrProjectLinks: OkrProjectLinkPair[],
  okrNameById: Map<string, string>,
): PortfolioDashboardMetrics {
  const linked = linkedProjectsForPortfolio(portfolio, projects);
  if (linked.length === 0) {
    return {
      overallProgressPercent: null,
      deltaVsPriorSnapshot: null,
      comparedSnapshotsCount: 0,
      atRiskProjectsCount: 0,
      stagnantProjectsCount: 0,
      noMovementProjectsCount: 0,
      trend: "Stagnant",
      signal: "yellow",
      weeklyAvgDelta: null,
      weeklyImproved: 0,
      weeklyDeclined: 0,
      weeklyFlat: 0,
      expansion: {
        topProject: null,
        worstProject: null,
        stagnantProjects: [],
        okrBreakdown: [],
      },
    };
  }

  const displayVals: { p: Project; v: number }[] = [];
  let sumDisplay = 0;
  for (const p of linked) {
    const v = projectDisplayProgress(p, pairs);
    sumDisplay += v;
    displayVals.push({ p, v });
  }
  const overallProgressPercent = Math.round((sumDisplay / linked.length) * 10) / 10;

  const historyDeltas: number[] = [];
  for (const p of linked) {
    const d = projectHistoryDelta(p, pairs);
    if (d !== null) historyDeltas.push(d);
  }
  const comparedSnapshotsCount = historyDeltas.length;
  const deltaVsPriorSnapshot =
    historyDeltas.length > 0
      ? Math.round((historyDeltas.reduce((a, b) => a + b, 0) / historyDeltas.length) * 10) / 10
      : null;

  const atRiskProjectsCount = linked.filter(
    (p) => safeTrim(p.status).toLowerCase() === "at risk",
  ).length;

  let stagnantProjectsCount = 0;
  const stagnantProjects: { id: string; name: string; progressDelta: number }[] = [];
  for (const p of linked) {
    const d = projectHistoryDelta(p, pairs);
    const hasPrev = d !== null;
    if (stagnationFromDelta(hasPrev, d)) {
      stagnantProjectsCount += 1;
      if (d !== null) {
        stagnantProjects.push({ id: p.id, name: p.name, progressDelta: d });
      }
    }
  }

  const weekDeltas: number[] = [];
  let weeklyImproved = 0;
  let weeklyDeclined = 0;
  let weeklyFlat = 0;
  for (const p of linked) {
    const a = asOfSelected[p.id];
    const b = asOfCompare[p.id];
    if (a === undefined || b === undefined || !Number.isFinite(a) || !Number.isFinite(b)) continue;
    const w = Math.round((a - b) * 10) / 10;
    weekDeltas.push(w);
    if (w > 0.05) weeklyImproved += 1;
    else if (w < -0.05) weeklyDeclined += 1;
    else weeklyFlat += 1;
  }
  const weeklyAvgDelta =
    weekDeltas.length > 0
      ? Math.round((weekDeltas.reduce((x, y) => x + y, 0) / weekDeltas.length) * 10) / 10
      : null;

  let noMovementProjectsCount = 0;
  for (const p of linked) {
    const a = asOfSelected[p.id];
    const b = asOfCompare[p.id];
    if (a === undefined || b === undefined || !Number.isFinite(a) || !Number.isFinite(b)) continue;
    const w = Math.round((a - b) * 10) / 10;
    if (Math.abs(w) < 0.5) noMovementProjectsCount += 1;
  }

  const trend = trendFromMeanDelta(deltaVsPriorSnapshot);
  const signal = signalFromInputs({
    atRisk: atRiskProjectsCount,
    trend,
    overall: overallProgressPercent,
  });

  let topProject: { id: string; name: string; progress: number } | null = null;
  let worstProject: { id: string; name: string; progress: number } | null = null;
  for (const { p, v } of displayVals) {
    if (!topProject || v > topProject.progress) {
      topProject = { id: p.id, name: p.name, progress: v };
    }
    if (!worstProject || v < worstProject.progress) {
      worstProject = { id: p.id, name: p.name, progress: v };
    }
  }

  const linkedIds = new Set(linked.map((p) => p.id));
  const okrToProjects = new Map<string, Set<string>>();
  for (const row of okrProjectLinks) {
    if (!linkedIds.has(row.projectId)) continue;
    if (!okrToProjects.has(row.okrId)) okrToProjects.set(row.okrId, new Set());
    okrToProjects.get(row.okrId)!.add(row.projectId);
  }
  const okrBreakdown: PortfolioOkrBreakdown[] = [];
  for (const [okrId, pids] of okrToProjects) {
    const okrName = okrNameById.get(okrId) || "Registry OKR";
    let sumP = 0;
    let n = 0;
    for (const pid of pids) {
      const proj = linked.find((x) => x.id === pid);
      if (!proj) continue;
      sumP += projectDisplayProgress(proj, pairs);
      n += 1;
    }
    okrBreakdown.push({
      okrId,
      okrName,
      linkedProjectCount: pids.size,
      avgLinkedProgress: n > 0 ? Math.round((sumP / n) * 10) / 10 : null,
    });
  }
  okrBreakdown.sort((a, b) => b.linkedProjectCount - a.linkedProjectCount);

  stagnantProjects.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));

  return {
    overallProgressPercent,
    deltaVsPriorSnapshot,
    comparedSnapshotsCount,
    atRiskProjectsCount,
    stagnantProjectsCount,
    noMovementProjectsCount,
    trend,
    signal,
    weeklyAvgDelta,
    weeklyImproved,
    weeklyDeclined,
    weeklyFlat,
    expansion: {
      topProject,
      worstProject,
      stagnantProjects,
      okrBreakdown,
    },
  };
}

export function globalWeeklyProjectMovement(
  projectIds: string[],
  asOfSelected: Record<string, number>,
  asOfCompare: Record<string, number>,
): { improved: number; declined: number; flat: number; avgDelta: number | null } {
  const deltas: number[] = [];
  let improved = 0;
  let declined = 0;
  let flat = 0;
  for (const pid of projectIds) {
    const a = asOfSelected[pid];
    const b = asOfCompare[pid];
    if (a === undefined || b === undefined || !Number.isFinite(a) || !Number.isFinite(b)) continue;
    const w = Math.round((a - b) * 10) / 10;
    deltas.push(w);
    if (w > 0.05) improved += 1;
    else if (w < -0.05) declined += 1;
    else flat += 1;
  }
  const avgDelta =
    deltas.length > 0
      ? Math.round((deltas.reduce((x, y) => x + y, 0) / deltas.length) * 10) / 10
      : null;
  return { improved, declined, flat, avgDelta };
}

export function distinctOkrCountForProjects(
  projectIds: Set<string>,
  okrProjectLinks: OkrProjectLinkPair[],
): number {
  const s = new Set<string>();
  for (const l of okrProjectLinks) {
    if (projectIds.has(l.projectId)) s.add(l.okrId);
  }
  return s.size;
}
