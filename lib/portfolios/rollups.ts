import type { OkrProjectLinkPair } from "@/lib/okrs/db";
import { formatLastActivity, formatPersonLabel } from "@/lib/projects/display";
import { safeTrim } from "@/lib/projects/string-safe";
import type { Project } from "@/lib/projects/types";
import type { PortfolioRecord } from "@/lib/portfolios/types";

export type EnrichedPortfolioRow = PortfolioRecord & {
  okrsCount: number;
  projectsCount: number;
  /** Average progress of projects whose `delivery_portfolio` matches this portfolio name, or null if none. */
  overallProgressPercent: number | null;
  lastUpdateDisplay: string;
  hasAtRiskProject: boolean;
};

export function enrichPortfolioRow(
  portfolio: PortfolioRecord,
  projects: Project[],
  okrProjectLinks: OkrProjectLinkPair[],
): EnrichedPortfolioRow {
  const nameKey = safeTrim(portfolio.name).toLowerCase();
  const linked = projects.filter(
    (p) => safeTrim(p.deliveryPortfolio).toLowerCase() === nameKey,
  );
  const projectsCount = linked.length;
  const hasAtRiskProject = linked.some(
    (p) => safeTrim(p.status).toLowerCase() === "at risk",
  );

  let okrsCount = 0;
  if (linked.length > 0) {
    const linkedProjectIds = new Set(linked.map((p) => p.id));
    const distinctOkrIds = new Set<string>();
    for (const row of okrProjectLinks) {
      if (linkedProjectIds.has(row.projectId)) {
        distinctOkrIds.add(row.okrId);
      }
    }
    okrsCount = distinctOkrIds.size;
  }

  let overallProgressPercent: number | null = null;
  if (linked.length > 0) {
    overallProgressPercent = Math.round(
      linked.reduce((s, p) => s + p.progressPercent, 0) / linked.length,
    );
  }

  const timestamps = linked
    .map((p) => safeTrim(p.lastUpdatedAt || p.lastUpdateAt || p.createdAt))
    .filter(Boolean)
    .sort((a, b) => new Date(b).getTime() - new Date(a).getTime());
  const lastUpdateDisplay =
    timestamps.length > 0 ? formatLastActivity(timestamps[0]) : "—";

  return {
    ...portfolio,
    okrsCount,
    projectsCount,
    overallProgressPercent,
    lastUpdateDisplay,
    hasAtRiskProject,
  };
}

export function formatPortfolioOwnerLabel(owner: string): string {
  return formatPersonLabel(owner) || "—";
}
