export const PORTFOLIO_RECORD_STATUS_OPTIONS = ["Active", "On Hold", "Closed"] as const;

export type PortfolioRecordStatus = (typeof PORTFOLIO_RECORD_STATUS_OPTIONS)[number];

export type PortfolioRecord = {
  id: string;
  name: string;
  owner: string;
  status: PortfolioRecordStatus;
  description: string;
  createdAt: string;
  updatedAt: string;
};
