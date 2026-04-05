export const PROJECT_STAGES = [
  "Idea",
  "Planning",
  "In Progress",
  "UAT",
  "Completed",
  "On Hold",
  "Cancelled",
] as const;

export type ProjectStage = (typeof PROJECT_STAGES)[number];

/** Stored in `projects.item_type`. */
export const PORTFOLIO_ITEM_TYPES = ["Project", "BAU"] as const;

export type PortfolioItemType = (typeof PORTFOLIO_ITEM_TYPES)[number];

/** Simplified stage options shown when item type is BAU (subset of full stages). */
export const BAU_STAGE_OPTIONS = [
  "Planning",
  "In Progress",
  "On Hold",
  "Completed",
  "Cancelled",
] as const satisfies readonly ProjectStage[];

/** Legacy static list (Excel import hints, filters on older data); UI uses the Portfolios registry. */
export const DELIVERY_PORTFOLIO_OPTIONS = [
  "Employee Experience",
  "Quality & Release",
  "Corporate Automation",
  "Data & Analytics",
  "Infrastructure & Platforms",
  "Cybersecurity",
] as const;

/** Static OKR picks for multi-select until objectives are wired. */
export const OKR_CATALOG: { id: string; label: string }[] = [
  { id: "okr-delivery", label: "Improve corporate application delivery" },
  { id: "okr-automation", label: "Increase automation across corporate services" },
  { id: "okr-employee-exp", label: "Enhance employee digital experience" },
  { id: "okr-risk", label: "Strengthen technology risk posture" },
];

/** Executive-facing contribution line per linked OKR (until live OKR data exists). */
export const OKR_CONTRIBUTION: Record<string, string> = {
  "okr-delivery": "Directly supports delivery velocity, quality gates, and release predictability.",
  "okr-automation": "Advances automation coverage and reduces manual effort in corporate processes.",
  "okr-employee-exp": "Improves digital touchpoints and service experience for employees.",
  "okr-risk": "Contributes to risk reduction, controls, and resilience outcomes.",
};

export type NorthStarAlignment = "" | "yes" | "no";

/** Stored in `project_updates.type` — fixed workflow values only. */
export const PROJECT_UPDATE_TYPES = ["general", "risk_blocker", "next_ahead"] as const;

export type ProjectUpdateType = (typeof PROJECT_UPDATE_TYPES)[number];

/** Detail page tabs (label + storage type). */
export const PROJECT_UPDATE_WORKFLOW_TABS: {
  type: ProjectUpdateType;
  label: string;
  description: string;
}[] = [
  {
    type: "general",
    label: "General Update",
    description: "Status, milestones, and general delivery notes.",
  },
  {
    type: "risk_blocker",
    label: "Risks & Blockers",
    description: "Risks, blockers, dependencies, and mitigation.",
  },
  {
    type: "next_ahead",
    label: "Look Ahead",
    description: "Upcoming focus, next steps, decisions, and key dates.",
  },
];

export const PROJECT_UPDATE_TYPE_LABELS: Record<ProjectUpdateType, string> = {
  general: "General Update",
  risk_blocker: "Risks & Blockers",
  next_ahead: "Look Ahead",
};

/** Stored in `project_updates.author_role`. */
export const UPDATE_AUTHOR_ROLES = ["Manager", "PM", "Lead"] as const;

export type UpdateAuthorRole = (typeof UPDATE_AUTHOR_ROLES)[number];

export type Project = {
  id: string;
  name: string;
  itemType: PortfolioItemType;
  okrLinked: boolean;
  /** OKR registry ids (UUID) or legacy catalog slugs stored in `linked_okr_ids`. */
  linkedOkrIds: string[];
  northStarAlignment: NorthStarAlignment;
  businessUnit: string;
  /** FK to `portfolios.id`; empty when unset (e.g. legacy imports). */
  portfolioId: string;
  /** Display name: resolved from linked portfolio when `portfolioId` is set, else legacy `delivery_portfolio` text. */
  deliveryPortfolio: string;
  owner: string;
  stage: ProjectStage;
  budget: number;
  startDate: string;
  targetEndDate: string;
  status: string;
  priority: string;
  progressPercent: number;
  /** ISO timestamp from `created_at` (Supabase) */
  createdAt: string;
  /** Latest update message preview (denormalized from `last_update`) */
  lastUpdate: string;
  /** When the latest project update was logged (`last_update_at`) */
  lastUpdateAt: string;
  /** Last meaningful activity: status, progress, or any project update (`last_updated_at`) */
  lastUpdatedAt: string;
};

export type ProjectUpdateSource = "user" | "system";

export type ProjectUpdate = {
  id: string;
  projectId: string;
  type: ProjectUpdateType;
  message: string;
  /** Look ahead / next focus (optional). */
  nextSteps: string;
  /** Risk callouts for this update (optional). */
  risks: string;
  authorName: string;
  authorRole: UpdateAuthorRole;
  createdAt: string;
  source: ProjectUpdateSource;
};

/**
 * Canonical delivery health values in `projects.status` (portfolio filters, detail header, forms).
 * Display labels use `formatStatusLabel` in `display.ts`.
 */
export const PROJECT_STATUS_OPTIONS = [
  "Not started",
  "On track",
  "At risk",
  "Blocked",
  "Cancelled",
] as const;

export type ProjectDeliveryStatus = (typeof PROJECT_STATUS_OPTIONS)[number];

/** Alias for detail header / executive wording */
export const PROJECT_EXECUTIVE_STATUS_OPTIONS = PROJECT_STATUS_OPTIONS;

export type ProjectExecutiveStatus = ProjectDeliveryStatus;
