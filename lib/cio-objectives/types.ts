export const CIO_OBJECTIVE_STATUS_OPTIONS = [
  "Active",
  "On Track",
  "At Risk",
  "Completed",
] as const;

export type CioObjectiveStatus = (typeof CIO_OBJECTIVE_STATUS_OPTIONS)[number];

export type CioObjectiveRecord = {
  id: string;
  sequence: number;
  title: string;
  /** FK → portfolios.id; owner is kept in sync with portfolio.owner. */
  portfolioId: string;
  owner: string;
  status: CioObjectiveStatus;
  year: number;
  /** Optional planning label (e.g. FY26, H1). */
  period: string;
  description: string;
  createdAt: string;
  updatedAt: string;
};

/** Fields edited in the CIO Objective form (progress is never stored). */
export type CioObjectiveFormFields = {
  title: string;
  /** Required when saving — drives owner (portfolio director). */
  portfolioId: string;
  /** Denormalized from selected portfolio.owner for storage. */
  owner: string;
  status: CioObjectiveStatus;
  year: number;
  period: string;
  description: string;
};
