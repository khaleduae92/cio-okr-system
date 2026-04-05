import type { CioObjectiveListRow } from "@/lib/cio-objectives/rollups";
import type { OkrListRow } from "@/lib/okrs/types";

export type CioObjectivesPageKpis = {
  totalObjectives: number;
  activeObjectives: number;
  totalLinkedOkrs: number;
  totalLinkedProjects: number;
  averageProgress: number | null;
  objectivesAtRisk: number;
};

export function computeCioObjectivesPageKpis(
  rows: CioObjectiveListRow[],
  okrRows: OkrListRow[],
): CioObjectivesPageKpis {
  const totalObjectives = rows.length;
  const activeObjectives = rows.filter((r) => r.status === "Active").length;
  const totalLinkedOkrs = rows.reduce((s, r) => s + r.okrsCount, 0);
  const projectIds = new Set<string>();
  for (const o of okrRows) {
    for (const w of o.rollupWeights) projectIds.add(w.projectId);
  }
  const progresses = rows.map((r) => r.calculatedProgress).filter((p): p is number => p !== null);
  const averageProgress =
    progresses.length === 0
      ? null
      : Math.round((progresses.reduce((a, b) => a + b, 0) / progresses.length) * 10) / 10;
  const objectivesAtRisk = rows.filter((r) => r.status === "At Risk").length;
  return {
    totalObjectives,
    activeObjectives,
    totalLinkedOkrs,
    totalLinkedProjects: projectIds.size,
    averageProgress,
    objectivesAtRisk,
  };
}
