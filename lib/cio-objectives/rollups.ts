import { formatLastActivity } from "@/lib/projects/display";
import { safeTrim } from "@/lib/projects/string-safe";
import type { OkrListRow } from "@/lib/okrs/types";
import type { CioObjectiveRecord } from "@/lib/cio-objectives/types";

export type CioObjectiveListRow = CioObjectiveRecord & {
  /** Average of linked OKRs’ calculated roll-up progress. */
  calculatedProgress: number | null;
  okrsCount: number;
  projectsCount: number;
  lastUpdateDisplay: string;
};

export function enrichCioObjectiveRows(
  objectives: CioObjectiveRecord[],
  okrRows: OkrListRow[],
): CioObjectiveListRow[] {
  const byObjective = new Map<string, OkrListRow[]>();
  for (const r of okrRows) {
    const oid = safeTrim(r.objectiveId);
    if (!oid) continue;
    if (!byObjective.has(oid)) byObjective.set(oid, []);
    byObjective.get(oid)!.push(r);
  }

  return objectives.map((o) => {
    const kids = byObjective.get(o.id) ?? [];
    let calculatedProgress: number | null = null;
    if (kids.length > 0) {
      const sum = kids.reduce((s, k) => s + k.calculatedProgress, 0);
      calculatedProgress = Math.round((sum / kids.length) * 10) / 10;
    }
    const projectIds = new Set<string>();
    for (const k of kids) {
      for (const w of k.rollupWeights) {
        projectIds.add(w.projectId);
      }
    }
    const timestamps = [o.updatedAt, ...kids.map((k) => k.updatedAt)].filter(Boolean);
    timestamps.sort((a, b) => new Date(b).getTime() - new Date(a).getTime());
    const lastUpdateDisplay =
      timestamps.length > 0 ? formatLastActivity(timestamps[0]) : "—";

    return {
      ...o,
      calculatedProgress,
      okrsCount: kids.length,
      projectsCount: projectIds.size,
      lastUpdateDisplay,
    };
  });
}
