import type { CioObjectiveRecord } from "@/lib/cio-objectives/types";
import type { OkrListRow } from "@/lib/okrs/types";
import { formatStatusLabel } from "@/lib/projects/display";
import type { Project, ProjectUpdate } from "@/lib/projects/types";
import { safeTrim } from "@/lib/projects/string-safe";

export type PresProjectBlock = {
  projectId: string;
  projectName: string;
  portfolioLabel: string;
  keyUpdate: string | null;
  lookAhead: string | null;
  risksDisplay: string | null;
};

export type PresOkrBlock = {
  okrId: string;
  okrName: string;
  okrOwner: string;
  targetLabel: string;
  progressPercent: number | null;
  weeklyDeltaPercent: number | null;
  projects: PresProjectBlock[];
};

export type PresObjectiveSlide = {
  objectiveId: string;
  title: string;
  owner: string;
  status: string;
  progressPercent: number | null;
  okrs: PresOkrBlock[];
};

export type PresExecutiveSummary = {
  overallProgressPercent: number | null;
  weeklyAvgDeltaPercent: number | null;
  atRiskOkrs: number;
  improvedOkrs: number;
  comparedOkrsCount: number;
};

export type WeeklyPresentationModel = {
  weekLabel: string;
  rangeHuman: string;
  portfolioLabel: string | null;
  /** False when `portfolio_progress_as_of` (or compare snapshot) is unavailable — hide week-over-week metrics. */
  comparisonAvailable: boolean;
  executive: PresExecutiveSummary;
  objectiveSlides: PresObjectiveSlide[];
};

function deliveryAtRisk(project: Project): boolean {
  return safeTrim(project.status).toLowerCase() === "at risk";
}

function buildRisksLine(project: Project, update: ProjectUpdate | undefined): string | null {
  const fromUpdate = update?.risks ? safeTrim(update.risks) : "";
  const atRisk = deliveryAtRisk(project);
  const statusLine = atRisk
    ? `Project delivery: ${formatStatusLabel(project.status)} (${safeTrim(project.name) || "Project"})`
    : "";
  if (fromUpdate && statusLine) return `${fromUpdate}\n${statusLine}`;
  if (fromUpdate) return fromUpdate;
  if (statusLine) return statusLine;
  return null;
}

/** Roll-up using renormalized weights (subset may be portfolio-filtered). */
export function filterRollupWeights(
  weights: { projectId: string; weight: number }[],
  portfolioId: string | null,
  projectById: Map<string, Project>,
): { projectId: string; weight: number }[] {
  const pidFilter = portfolioId ? safeTrim(portfolioId) : "";
  const out = weights
    .map((w) => ({ projectId: safeTrim(w.projectId), weight: Number(w.weight) }))
    .filter((w) => w.projectId && Number.isFinite(w.weight))
    .filter((w) => {
      if (!pidFilter) return true;
      const p = projectById.get(w.projectId);
      return Boolean(p && safeTrim(p.portfolioId) === pidFilter);
    });
  const sum = out.reduce((s, x) => s + x.weight, 0);
  if (out.length === 0) return [];
  if (sum <= 0) {
    const n = out.length;
    return out.map((x) => ({ ...x, weight: Math.round((100 / n) * 10) / 10 }));
  }
  return out.map((x) => ({ ...x, weight: (x.weight / sum) * 100 }));
}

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

function okrLiveProgress(
  weights: { projectId: string; weight: number }[],
  projectById: Map<string, Project>,
): number | null {
  if (weights.length === 0) return null;
  let s = 0;
  for (const w of weights) {
    const p = projectById.get(w.projectId);
    if (!p) return null;
    const pct = Math.min(100, Math.max(0, p.progressPercent));
    s += (pct * w.weight) / 100;
  }
  return Math.min(100, Math.round(s * 10) / 10);
}

function isOkrAtRisk(status: string): boolean {
  return safeTrim(status).toLowerCase() === "at risk";
}

export function collectFilteredProjectIds(
  okrRows: OkrListRow[],
  portfolioId: string | null,
  projectById: Map<string, Project>,
): string[] {
  const s = new Set<string>();
  for (const okr of okrRows) {
    const fw = filterRollupWeights(okr.rollupWeights, portfolioId, projectById);
    for (const w of fw) s.add(w.projectId);
  }
  return [...s];
}

export function buildWeeklyPresentationModel(
  objectives: CioObjectiveRecord[],
  okrRows: OkrListRow[],
  projectById: Map<string, Project>,
  latestUpdateByProjectId: Record<string, ProjectUpdate>,
  portfolioId: string | null,
  asOfSelected: Record<string, number>,
  asOfCompare: Record<string, number>,
  comparisonAvailable: boolean,
  meta: { weekLabel: string; rangeHuman: string; portfolioLabel: string | null },
): WeeklyPresentationModel {
  const sortedObjectives = [...objectives].sort((a, b) => a.sequence - b.sequence);
  const objectiveSlides: PresObjectiveSlide[] = [];
  const allScopedOkrs: {
    okr: OkrListRow;
    delta: number | null;
  }[] = [];

  for (const obj of sortedObjectives) {
    const okrsForObj = okrRows.filter((r) => safeTrim(r.objectiveId) === obj.id);
    const presOkrs: PresOkrBlock[] = [];
    const progressSamples: number[] = [];

    for (const okr of okrsForObj) {
      const fw = filterRollupWeights(okr.rollupWeights, portfolioId, projectById);
      if (fw.length === 0) continue;

      const live = okrLiveProgress(fw, projectById);
      const sel = comparisonAvailable ? rollupAsOf(fw, asOfSelected) : null;
      const cmp = comparisonAvailable ? rollupAsOf(fw, asOfCompare) : null;
      const delta =
        comparisonAvailable && sel !== null && cmp !== null && Number.isFinite(sel - cmp)
          ? Math.round((sel - cmp) * 10) / 10
          : null;

      if (live !== null) progressSamples.push(live);

      const projectBlocks: PresProjectBlock[] = [];
      for (const w of fw) {
        const project = projectById.get(w.projectId);
        if (!project) continue;
        const update = latestUpdateByProjectId[w.projectId];
        projectBlocks.push({
          projectId: w.projectId,
          projectName: safeTrim(project.name) || "Project",
          portfolioLabel: safeTrim(project.deliveryPortfolio) || "—",
          keyUpdate: update?.message ? safeTrim(update.message) : null,
          lookAhead: update?.nextSteps ? safeTrim(update.nextSteps) : null,
          risksDisplay: buildRisksLine(project, update),
        });
      }

      presOkrs.push({
        okrId: okr.id,
        okrName: safeTrim(okr.name) || "OKR",
        okrOwner: safeTrim(okr.owner),
        targetLabel: safeTrim(okr.period) || "—",
        progressPercent: live,
        weeklyDeltaPercent: delta,
        projects: projectBlocks,
      });

      allScopedOkrs.push({ okr, delta });
    }

    const objProgress =
      progressSamples.length === 0
        ? null
        : Math.round((progressSamples.reduce((a, b) => a + b, 0) / progressSamples.length) * 10) / 10;

    objectiveSlides.push({
      objectiveId: obj.id,
      title: safeTrim(obj.title) || "Objective",
      owner: safeTrim(obj.owner),
      status: obj.status,
      progressPercent: objProgress,
      okrs: presOkrs,
    });
  }

  const objProgresses = objectiveSlides
    .map((s) => s.progressPercent)
    .filter((p): p is number => p !== null);
  const overallProgressPercent =
    objProgresses.length === 0
      ? null
      : Math.round((objProgresses.reduce((a, b) => a + b, 0) / objProgresses.length) * 10) / 10;

  const deltas = allScopedOkrs.map((x) => x.delta).filter((d): d is number => d !== null);
  const weeklyAvgDeltaPercent =
    deltas.length === 0
      ? null
      : Math.round((deltas.reduce((a, b) => a + b, 0) / deltas.length) * 10) / 10;

  let atRiskOkrs = 0;
  let improvedOkrs = 0;
  for (const { okr, delta } of allScopedOkrs) {
    if (isOkrAtRisk(okr.status)) atRiskOkrs++;
    if (delta !== null && delta > 0) improvedOkrs++;
  }

  return {
    weekLabel: meta.weekLabel,
    rangeHuman: meta.rangeHuman,
    portfolioLabel: meta.portfolioLabel,
    comparisonAvailable,
    executive: {
      overallProgressPercent,
      weeklyAvgDeltaPercent: comparisonAvailable ? weeklyAvgDeltaPercent : null,
      atRiskOkrs,
      improvedOkrs: comparisonAvailable ? improvedOkrs : 0,
      comparedOkrsCount: comparisonAvailable ? deltas.length : 0,
    },
    objectiveSlides,
  };
}