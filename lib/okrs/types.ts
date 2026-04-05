export const OKR_RECORD_STATUS_OPTIONS = [
  "Draft",
  "Active",
  "On track",
  "At risk",
  "Completed",
] as const;

export type OkrRecordStatus = (typeof OKR_RECORD_STATUS_OPTIONS)[number];

export type OkrRecord = {
  id: string;
  /** FK → cio_objectives.id */
  objectiveId: string;
  name: string;
  period: string;
  owner: string;
  status: OkrRecordStatus;
  createdAt: string;
  updatedAt: string;
};

export type OkrProjectLink = {
  okrId: string;
  projectId: string;
  weight: number;
};

/** One row in the OKR list with roll-ups and child link details for expansion. */
export type OkrListRow = OkrRecord & {
  calculatedProgress: number;
  /** Roll-up using each linked project’s previous history snapshot where present; else live %. */
  previousCalculatedProgress: number | null;
  /** Live roll-up minus previous roll-up; null if no linked project has a prior snapshot. */
  progressDelta: number | null;
  /** At least one linked project has a prior progress snapshot in history. */
  hasProgressCompare: boolean;
  /** When linked and `!hasProgressCompare`: why roll-up cannot show a delta. */
  progressNoCompareKind: "first_calculation" | "no_comparison_yet" | null;
  /** Linked OKR with real compare data and essentially no net movement. */
  stagnating: boolean;
  linkedProjectsCount: number;
  /** For weekly as-of roll-ups (same weights as links). */
  rollupWeights: { projectId: string; weight: number }[];
  linksDetail: OkrLinkedProjectDetail[];
};

export type OkrLinkedProjectDetail = {
  projectId: string;
  projectName: string;
  portfolio: string;
  owner: string;
  progressPercent: number;
  /** Prior % from `project_progress_history` when available. */
  progressPreviousPercent: number | null;
  /** Current progress minus previous when previous exists. */
  progressDelta: number | null;
  weight: number;
  /** project.progress * weight / 100 */
  contribution: number;
  contributionPrevious: number | null;
  contributionDelta: number | null;
  /** High portfolio share but delivery lagging (executive risk signal). */
  weakContributor: boolean;
  /** When `progressPreviousPercent` is null: no history vs single snapshot (for messaging). */
  progressNoComparisonHint: "first_calculation" | "no_comparison_yet";
};

/** Registry OKRs linked to a project (from `okr_project_links` only). */
export type ProjectOkrLinkSummary = {
  okrId: string;
  okrName: string;
  okrPeriod: string;
  okrOwner: string;
  okrStatus: OkrRecordStatus;
  /** This project's weight within that OKR (0–100); refine on the OKRs screen. */
  weightInOkr: number;
};
