import * as XLSX from "xlsx";
import { safeTrim } from "@/lib/projects/string-safe";
import type { PortfolioItemType, Project, ProjectStage } from "@/lib/projects/types";
import {
  BAU_STAGE_OPTIONS,
  PROJECT_STATUS_OPTIONS,
  PROJECT_STAGES,
} from "@/lib/projects/types";

/** Column labels in the downloadable template (row 1). */
export const IMPORT_TEMPLATE_HEADERS = [
  "Item Name",
  "Type",
  "Business Unit",
  "Portfolio",
  "PM Name",
  "Stage",
  "Status",
  "Progress",
  "Budget",
  "Start Date",
  "Target End Date",
  "OKR Link",
  "North Star Alignment",
] as const;

export type ImportField =
  | "name"
  | "itemType"
  | "businessUnit"
  | "deliveryPortfolio"
  | "owner"
  | "stage"
  | "status"
  | "progressPercent"
  | "budget"
  | "startDate"
  | "targetEndDate"
  | "okrLinked"
  | "northStarAlignment";

const HEADER_TO_FIELD: { field: ImportField; patterns: string[] }[] = [
  { field: "name", patterns: ["item name", "itemname", "name"] },
  { field: "itemType", patterns: ["type", "item type"] },
  { field: "businessUnit", patterns: ["business unit", "businessunit", "bu"] },
  { field: "deliveryPortfolio", patterns: ["portfolio", "delivery portfolio"] },
  { field: "owner", patterns: ["pm name", "pm", "owner", "project manager"] },
  { field: "stage", patterns: ["stage"] },
  { field: "status", patterns: ["status"] },
  { field: "progressPercent", patterns: ["progress", "%", "progress %"] },
  { field: "budget", patterns: ["budget"] },
  { field: "startDate", patterns: ["start date", "start"] },
  { field: "targetEndDate", patterns: ["target end date", "target end", "end date"] },
  { field: "okrLinked", patterns: ["okr link", "okr linked"] },
  { field: "northStarAlignment", patterns: ["north star alignment", "north star", "northstar"] },
];

function normalizeHeaderLabel(raw: string): string {
  return safeTrim(raw)
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[%]/g, "")
    .trim();
}

function headerCellToField(header: string): ImportField | null {
  const n = normalizeHeaderLabel(header);
  if (!n) return null;
  for (const { field, patterns } of HEADER_TO_FIELD) {
    if (patterns.some((p) => n === p || n.startsWith(p + " ") || n.endsWith(" " + p))) {
      return field;
    }
  }
  for (const { field, patterns } of HEADER_TO_FIELD) {
    if (patterns.some((p) => n.includes(p))) return field;
  }
  return null;
}

function excelSerialToISODate(serial: number): string | null {
  if (!Number.isFinite(serial) || serial < 1) return null;
  const utcMs = (serial - 25569) * 86400000;
  const d = new Date(utcMs);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseDateCell(value: unknown): { iso: string; error?: string } {
  if (value == null || value === "") return { iso: "" };
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, "0");
    const d = String(value.getDate()).padStart(2, "0");
    return { iso: `${y}-${m}-${d}` };
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    const fromSerial = excelSerialToISODate(value);
    if (fromSerial) return { iso: fromSerial };
  }
  const s = safeTrim(String(value));
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return { iso: s };
  const slash = s.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})$/);
  if (slash) {
    const a = parseInt(slash[1], 10);
    const b = parseInt(slash[2], 10);
    let y = parseInt(slash[3], 10);
    if (y < 100) y += 2000;
    let day = b;
    let month = a;
    if (a > 12) {
      day = a;
      month = b;
    }
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const iso = `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const check = new Date(iso + "T12:00:00");
      if (!Number.isNaN(check.getTime())) return { iso };
    }
  }
  return { iso: "", error: `Unrecognized date: "${s}"` };
}

function parseYesNoOkr(value: unknown): boolean | null {
  const s = safeTrim(String(value ?? "")).toLowerCase();
  if (!s) return false;
  if (["yes", "y", "true", "1", "linked"].includes(s)) return true;
  if (["no", "n", "false", "0"].includes(s)) return false;
  return null;
}

function parseNorthStar(value: unknown): "" | "yes" | "no" | null {
  const s = safeTrim(String(value ?? "")).toLowerCase();
  if (!s) return "";
  if (["yes", "y", "true", "1"].includes(s)) return "yes";
  if (["no", "n", "false", "0"].includes(s)) return "no";
  return null;
}

function parseItemType(value: unknown): PortfolioItemType | null {
  const s = safeTrim(String(value ?? "")).toLowerCase();
  if (s === "project") return "Project";
  if (s === "bau") return "BAU";
  return null;
}

function parseStatus(value: unknown): string | null {
  const s = safeTrim(String(value ?? ""));
  if (!s) return null;
  const hit = PROJECT_STATUS_OPTIONS.find((o) => o.toLowerCase() === s.toLowerCase());
  return hit ?? null;
}

function allowedStagesForType(t: PortfolioItemType): readonly ProjectStage[] {
  return t === "BAU" ? BAU_STAGE_OPTIONS : PROJECT_STAGES;
}

function parseStage(value: unknown, itemType: PortfolioItemType): ProjectStage | null {
  const s = safeTrim(String(value ?? ""));
  if (!s) return null;
  const allowed = allowedStagesForType(itemType);
  const hit = allowed.find((st) => st.toLowerCase() === s.toLowerCase());
  return hit ?? null;
}

export type ImportPreviewRow = {
  /** 1-based sheet row number (Excel-style, includes header row). */
  sheetRow: number;
  itemNamePreview: string;
  errors: string[];
  warnings: string[];
  payload: Omit<Project, "id"> | null;
};

type RowCells = Partial<Record<ImportField, unknown>>;

function rowIsEmpty(cells: RowCells): boolean {
  return Object.values(cells).every((v) => {
    if (v == null) return true;
    if (typeof v === "string" && !safeTrim(v)) return true;
    return false;
  });
}

function buildPayloadFromCells(cells: RowCells): ImportPreviewRow {
  const warnings: string[] = [];
  const errors: string[] = [];
  const name = safeTrim(String(cells.name ?? ""));
  const itemType = parseItemType(cells.itemType);
  const businessUnit = safeTrim(String(cells.businessUnit ?? ""));
  const portfolioRaw = safeTrim(String(cells.deliveryPortfolio ?? ""));
  const owner = safeTrim(String(cells.owner ?? ""));
  const statusRaw = cells.status;
  const progressRaw = cells.progressPercent;
  const budgetRaw = cells.budget;
  const startParsed = parseDateCell(cells.startDate);
  const endParsed = parseDateCell(cells.targetEndDate);

  if (startParsed.error) errors.push(startParsed.error);
  if (endParsed.error) errors.push(endParsed.error);

  if (!name) errors.push("Item Name is required.");
  if (!itemType) errors.push('Type must be "Project" or "BAU".');
  if (!businessUnit) errors.push("Business Unit is required.");

  let deliveryPortfolio = "";
  if (!portfolioRaw) {
    errors.push("Portfolio is required.");
  } else {
    deliveryPortfolio = portfolioRaw;
  }

  const status = parseStatus(statusRaw);
  if (!status) {
    const s = safeTrim(String(statusRaw ?? ""));
    if (!s) errors.push("Status is required.");
    else
      errors.push(
        `Status "${s}" is not valid. Use: ${PROJECT_STATUS_OPTIONS.join(", ")}.`,
      );
  }

  let progressPercent = 0;
  if (progressRaw != null && safeTrim(String(progressRaw)) !== "") {
    const n = Number(progressRaw);
    if (!Number.isFinite(n) || n < 0 || n > 100) {
      errors.push("Progress must be a number from 0 to 100.");
    } else progressPercent = Math.round(n);
  }

  let budget = 0;
  if (budgetRaw != null && safeTrim(String(budgetRaw)) !== "") {
    const n = Number(budgetRaw);
    if (!Number.isFinite(n) || n < 0) errors.push("Budget must be a non-negative number.");
    else budget = n;
  }

  const okrParse = parseYesNoOkr(cells.okrLinked);
  if (okrParse === null) errors.push('OKR Link must be Yes/No (or blank for No).');
  const okrLinked = okrParse === true;

  const ns = parseNorthStar(cells.northStarAlignment);
  if (ns === null) errors.push('North Star Alignment must be Yes, No, or blank.');
  const northStarAlignment = ns === null ? "" : ns;

  let stage: ProjectStage = "Idea";
  if (itemType) {
    const st = parseStage(cells.stage, itemType);
    const stageStr = safeTrim(String(cells.stage ?? ""));
    if (!stageStr) {
      errors.push("Stage is required.");
    } else if (!st) {
      errors.push(
        `Stage "${stageStr}" is not valid for ${itemType}.`,
      );
    } else {
      stage = st;
    }
  }

  let targetEndDate = endParsed.iso;
  if (itemType === "Project") {
    if (!targetEndDate) errors.push("Target End Date is required for Project items.");
  } else if (itemType === "BAU") {
    targetEndDate = "";
  }

  const payload: Omit<Project, "id"> | null =
    errors.length === 0 && itemType && status
      ? {
          name,
          itemType,
          okrLinked,
          linkedOkrIds: [],
          northStarAlignment,
          businessUnit,
          portfolioId: "",
          deliveryPortfolio,
          owner,
          stage,
          budget,
          startDate: startParsed.iso,
          targetEndDate,
          status,
          priority: "Medium",
          progressPercent,
          createdAt: "",
          lastUpdate: "",
          lastUpdateAt: "",
          lastUpdatedAt: "",
        }
      : null;

  return {
    sheetRow: 0,
    itemNamePreview: name || "(unnamed row)",
    errors,
    warnings,
    payload,
  };
}

function matrixFromSheet(ws: XLSX.WorkSheet): unknown[][] {
  const range = ws["!ref"] ? XLSX.utils.decode_range(ws["!ref"]) : { s: { r: 0, c: 0 }, e: { r: 0, c: 0 } };
  const rows: unknown[][] = [];
  for (let R = range.s.r; R <= range.e.r; R++) {
    const row: unknown[] = [];
    for (let C = range.s.c; C <= range.e.c; C++) {
      const addr = XLSX.utils.encode_cell({ r: R, c: C });
      const cell = ws[addr];
      if (!cell) {
        row.push("");
        continue;
      }
      if (cell.t === "d" && cell.v instanceof Date) {
        row.push(cell.v);
      } else if (cell.t === "n" && typeof cell.v === "number") {
        const fmt = safeTrim(String(cell.z ?? ""));
        if (/y|m|d|h|s/i.test(fmt)) {
          const iso = excelSerialToISODate(cell.v);
          row.push(iso ?? cell.v);
        } else row.push(cell.v);
      } else {
        row.push(cell.v ?? cell.w ?? "");
      }
    }
    rows.push(row);
  }
  return rows;
}

function findHeaderRow(matrix: unknown[][]): { rowIndex: number; colMap: Map<number, ImportField> } | null {
  let best: { rowIndex: number; colMap: Map<number, ImportField>; score: number } | null = null;
  for (let r = 0; r < Math.min(15, matrix.length); r++) {
    const row = matrix[r] ?? [];
    const colMap = new Map<number, ImportField>();
    for (let c = 0; c < row.length; c++) {
      const f = headerCellToField(String(row[c] ?? ""));
      if (f) colMap.set(c, f);
    }
    const required = ["name", "itemType", "businessUnit", "deliveryPortfolio"] as ImportField[];
    const score = required.filter((req) => [...colMap.values()].includes(req)).length;
    if (score === 4 && (!best || colMap.size >= best.colMap.size)) {
      best = { rowIndex: r, colMap, score };
    } else if (score > (best?.score ?? -1)) {
      best = { rowIndex: r, colMap, score };
    }
  }
  if (!best || best.score < 3) return null;
  return { rowIndex: best.rowIndex, colMap: best.colMap };
}

export function parseProjectsImportWorkbook(buf: ArrayBuffer): {
  rows: ImportPreviewRow[];
  fatalError: string | null;
} {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buf, { type: "array", cellDates: true });
  } catch {
    return { rows: [], fatalError: "Could not read the Excel file. Use a valid .xlsx file." };
  }
  const name = wb.SheetNames[0];
  if (!name) return { rows: [], fatalError: "The workbook has no sheets." };
  const ws = wb.Sheets[name];
  if (!ws) return { rows: [], fatalError: "The first sheet is missing." };

  const matrix = matrixFromSheet(ws);
  const header = findHeaderRow(matrix);
  if (!header) {
    return {
      rows: [],
      fatalError:
        "Could not find a header row with Item Name, Type, Business Unit, and Portfolio columns.",
    };
  }

  const { rowIndex, colMap } = header;
  const out: ImportPreviewRow[] = [];

  for (let r = rowIndex + 1; r < matrix.length; r++) {
    const line = matrix[r] ?? [];
    const cells: RowCells = {};
    for (const [c, field] of colMap) {
      cells[field] = line[c];
    }
    if (rowIsEmpty(cells)) continue;
    const preview = buildPayloadFromCells(cells);
    preview.sheetRow = r + 1;
    out.push(preview);
  }

  if (out.length === 0) {
    return { rows: [], fatalError: "No data rows found below the header." };
  }

  return { rows: out, fatalError: null };
}

export function buildImportTemplateArrayBuffer(): ArrayBuffer {
  const headers = [...IMPORT_TEMPLATE_HEADERS];
  const example = [
    "Example project",
    "Project",
    "Finance",
    "Data & Analytics",
    "Jane Doe",
    "Planning",
    "Not started",
    0,
    100000,
    "2025-01-15",
    "2025-12-31",
    "No",
    "No",
  ];
  const ws = XLSX.utils.aoa_to_sheet([headers, example]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Import");
  const instructions = [
    ["Column", "Guidance"],
    ["Item Name", "Required"],
    ["Type", "Project or BAU (exact)"],
    ["Business Unit", "Required"],
    [
      "Portfolio",
      "Name as in the Portfolios registry (links on import use text only; pick a portfolio in the app to set the formal link).",
    ],
    ["PM Name", "Optional"],
    ["Stage", "Must match stages for the type (Project: full list; BAU: Planning, In Progress, etc.)"],
    ["Status", "Not started, On track, At risk, Blocked, Cancelled"],
    ["Progress", "0–100, optional (defaults to 0)"],
    ["Budget", "Optional number"],
    ["Start Date", "ISO YYYY-MM-DD or Excel date"],
    ["Target End Date", "Required for Project; omit for BAU"],
    ["OKR Link", "Yes / No"],
    ["North Star Alignment", "Yes / No / blank"],
  ];
  const ws2 = XLSX.utils.aoa_to_sheet(instructions);
  XLSX.utils.book_append_sheet(wb, ws2, "Instructions");
  return XLSX.write(wb, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
}

export function importTemplateFilename(): string {
  return "projects-import-template.xlsx";
}

/** Client-only: triggers a download of the import template workbook. */
export function downloadProjectsImportTemplate(): void {
  const buf = buildImportTemplateArrayBuffer();
  const blob = new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = importTemplateFilename();
  a.click();
  URL.revokeObjectURL(url);
}
