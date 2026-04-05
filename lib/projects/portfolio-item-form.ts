import { safeTrim } from "@/lib/projects/string-safe";
import type { Project } from "@/lib/projects/types";
import { PORTFOLIO_ITEM_TYPES, PROJECT_STATUS_OPTIONS } from "@/lib/projects/types";

export const PORTFOLIO_ITEM_FORM_STATUS_OPTIONS = PROJECT_STATUS_OPTIONS;

/** Select options: canonical list, plus current value when it is legacy (e.g. Completed). */
export function orderedDeliveryStatusSelectOptions(
  currentStored: string | undefined | null,
): string[] {
  const cur = safeTrim(currentStored ?? "");
  if (!cur) return [...PROJECT_STATUS_OPTIONS];
  const inList = PROJECT_STATUS_OPTIONS.some((o) => o.toLowerCase() === cur.toLowerCase());
  if (inList) return [...PROJECT_STATUS_OPTIONS];
  return [cur, ...PROJECT_STATUS_OPTIONS];
}

export const PORTFOLIO_ITEM_FORM_PRIORITY_OPTIONS = ["Low", "Medium", "High", "Critical"] as const;

export type PortfolioItemForm = Omit<Project, "id"> & { okrLinkChoice: "yes" | "no" };

export function emptyPortfolioItemForm(): PortfolioItemForm {
  return {
    name: "",
    itemType: "Project",
    okrLinked: false,
    linkedOkrIds: [],
    northStarAlignment: "",
    businessUnit: "",
    portfolioId: "",
    deliveryPortfolio: "",
    owner: "",
    stage: "Idea",
    budget: 0,
    startDate: "",
    targetEndDate: "",
    status: "Not started",
    priority: "Medium",
    progressPercent: 0,
    createdAt: "",
    lastUpdate: "",
    lastUpdateAt: "",
    lastUpdatedAt: "",
    okrLinkChoice: "no",
  };
}

export function projectToPortfolioItemForm(p: Project): PortfolioItemForm {
  return {
    name: p.name,
    itemType: p.itemType,
    okrLinked: p.okrLinked,
    linkedOkrIds: [...p.linkedOkrIds],
    northStarAlignment: p.northStarAlignment,
    businessUnit: p.businessUnit,
    portfolioId: p.portfolioId,
    deliveryPortfolio: p.deliveryPortfolio,
    owner: p.owner,
    stage: p.stage,
    budget: p.budget,
    startDate: p.startDate,
    targetEndDate: p.targetEndDate,
    status: p.status,
    priority: p.priority,
    progressPercent: p.progressPercent,
    createdAt: p.createdAt,
    lastUpdate: p.lastUpdate,
    lastUpdateAt: p.lastUpdateAt,
    lastUpdatedAt: p.lastUpdatedAt,
    okrLinkChoice: p.okrLinked || p.linkedOkrIds.length > 0 ? "yes" : "no",
  };
}

export function validatePortfolioItemForm(form: PortfolioItemForm): string | null {
  const missing: string[] = [];
  if (!safeTrim(form.name)) missing.push("Item name");
  if (!PORTFOLIO_ITEM_TYPES.includes(form.itemType)) missing.push("Item type");
  if (!safeTrim(form.businessUnit)) missing.push("Business unit");
  if (!safeTrim(form.portfolioId)) missing.push("Portfolio");
  if (missing.length === 0) return null;
  return `Please complete the required fields: ${missing.join(", ")}.`;
}
