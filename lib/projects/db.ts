import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type {
  NorthStarAlignment,
  PortfolioItemType,
  Project,
  ProjectStage,
  ProjectUpdate,
  ProjectUpdateSource,
  ProjectUpdateType,
  UpdateAuthorRole,
} from "@/lib/projects/types";
import {
  OKR_CATALOG,
  PORTFOLIO_ITEM_TYPES,
  PROJECT_STAGES,
  PROJECT_STATUS_OPTIONS,
  PROJECT_UPDATE_TYPES,
} from "@/lib/projects/types";
import { fetchPortfolios } from "@/lib/portfolios/db";
import { safeTrim } from "@/lib/projects/string-safe";
import { formatStatusLabel } from "@/lib/projects/display";

/** Temporary fixed author until auth is wired. */
export const PROJECT_UPDATE_AUTHOR_NAME = "Khaled";

const SYSTEM_LOG_AUTHOR_NAME = "System";

function normalizeProjectUpdateSource(value: unknown): ProjectUpdateSource {
  return safeTrim(value).toLowerCase() === "system" ? "system" : "user";
}

function normalizeUpdateAuthorRole(value: unknown): UpdateAuthorRole {
  const s = safeTrim(value).toLowerCase();
  if (s === "pm") return "PM";
  if (s === "lead") return "Lead";
  return "Manager";
}

export type ProjectRow = {
  id: string;
  name: string;
  item_type: string | null;
  okr_linked: boolean | null;
  linked_okr_ids?: unknown;
  north_star_alignment?: string | null;
  business_unit: string | null;
  delivery_portfolio: string | null;
  portfolio_id?: string | null;
  owner: string | null;
  stage: string;
  budget: number | string | null;
  start_date: string | null;
  target_end_date: string | null;
  status: string | null;
  priority: string | null;
  progress: number | null;
  created_at?: string;
  last_update?: string | null;
  last_update_at?: string | null;
  last_updated_at?: string | null;
};

export type ProjectProgressHistoryRow = {
  id: string;
  project_id: string;
  progress: number;
  recorded_at: string;
  note?: string | null;
};

export type PortfolioProgressPairRow = {
  project_id: string;
  latest_progress: number | null;
  prev_progress: number | null;
};

export type ProjectUpdateRow = {
  id: string;
  project_id: string;
  type: string | null;
  message: string | null;
  next_steps?: string | null;
  risks?: string | null;
  author_name: string | null;
  author_role: string | null;
  created_at: string;
  source?: string | null;
};

function canonicalDeliveryStatus(raw: string): string | null {
  const t = safeTrim(raw).toLowerCase();
  for (const opt of PROJECT_STATUS_OPTIONS) {
    if (opt.toLowerCase() === t) return opt;
  }
  return null;
}

function normalizeProjectUpdateType(value: unknown): ProjectUpdateType {
  const raw = safeTrim(value).toLowerCase();
  const v = raw.replace(/\s+/g, "_").replace(/-/g, "_");
  if (v === "risk_blocker") return "risk_blocker";
  if (v === "next_ahead" || v === "look_ahead" || v === "lookahead") return "next_ahead";
  if (v === "general") return "general";
  if (["risk", "issue", "blocker"].includes(v)) return "risk_blocker";
  if (["achievement", "progress", "decision"].includes(v)) return "general";
  if (PROJECT_UPDATE_TYPES.includes(v as ProjectUpdateType)) return v as ProjectUpdateType;
  return "general";
}

function normalizeStage(value: unknown): ProjectStage {
  const s = safeTrim(value);
  return PROJECT_STAGES.includes(s as ProjectStage) ? (s as ProjectStage) : "Idea";
}

function normalizeItemType(value: unknown): PortfolioItemType {
  const v = safeTrim(value);
  if (!v) return "Project";
  if (v.toUpperCase() === "BAU") return "BAU";
  return PORTFOLIO_ITEM_TYPES.includes(v as PortfolioItemType) ? (v as PortfolioItemType) : "Project";
}

const okrCatalogMaps = (() => {
  const ids = new Set<string>();
  const labelToId = new Map<string, string>();
  for (const { id, label } of OKR_CATALOG) {
    ids.add(id);
    labelToId.set(label.trim().toLowerCase(), id);
  }
  return { ids, labelToId };
})();

/** Best-effort string id from one stored JSONB element (never returns objects). */
function extractLinkedOkrStringFromEntry(x: unknown): string {
  if (x == null) return "";
  if (typeof x === "string" || typeof x === "number" || typeof x === "boolean") {
    return String(x).trim();
  }
  if (typeof x === "object" && !Array.isArray(x)) {
    const o = x as Record<string, unknown>;
    const v = o.value ?? o.id ?? o.okrId ?? o.okr_id;
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
      return String(v).trim();
    }
    if (typeof o.label === "string") {
      return okrCatalogMaps.labelToId.get(o.label.trim().toLowerCase()) ?? "";
    }
  }
  return "";
}

function parseLinkedOkrIds(raw: unknown): string[] {
  if (raw == null) return [];
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const x of raw) {
    let canonical = resolveOkrCatalogIdForWrite(x);
    if (!canonical) {
      const extracted = extractLinkedOkrStringFromEntry(x);
      if (!extracted) continue;
      canonical = resolveOkrCatalogIdForWrite(extracted) ?? extracted;
    }
    if (!canonical || seen.has(canonical)) continue;
    seen.add(canonical);
    out.push(canonical);
  }
  return out;
}

/**
 * Resolve one UI/storage entry to a catalog id for writes.
 * Supports plain ids, catalog labels (case-insensitive), and { value|id|okrId, label } objects.
 */
function resolveOkrCatalogIdForWrite(raw: unknown): string | null {
  const { ids, labelToId } = okrCatalogMaps;
  if (raw == null) return null;

  if (typeof raw === "object" && !Array.isArray(raw)) {
    const o = raw as Record<string, unknown>;
    const pri = o.value ?? o.id ?? o.okrId ?? o.okr_id;
    if (pri != null && typeof pri !== "object") {
      const nested = resolveOkrCatalogIdForWrite(pri);
      if (nested) return nested;
    }
    if (typeof o.label === "string") {
      return labelToId.get(o.label.trim().toLowerCase()) ?? null;
    }
    return null;
  }

  const s = safeTrim(raw);
  if (!s) return null;
  if (ids.has(s)) return s;
  for (const id of ids) {
    if (id.toLowerCase() === s.toLowerCase()) return id;
  }
  return labelToId.get(s.toLowerCase()) ?? null;
}

const OKR_SLUG_RE = /^okr-[a-z0-9-]+$/i;
const OKR_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function passthroughLinkedOkrId(raw: unknown): string | null {
  if (raw == null || typeof raw === "object") return null;
  const s = String(raw).trim();
  if (OKR_UUID_RE.test(s)) return s;
  if (OKR_SLUG_RE.test(s)) return s.toLowerCase();
  return null;
}

function normalizeNorthStar(value: unknown): NorthStarAlignment {
  const v = safeTrim(value).toLowerCase();
  if (v === "yes") return "yes";
  if (v === "no") return "no";
  return "";
}

/**
 * JSONB write path: `[]` or string ids — Supabase `okrs.id` (UUID), legacy `okr-*` slugs, or catalog ids.
 */
export function normalizeLinkedOkrIdsForDb(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const x of ids) {
    let id = resolveOkrCatalogIdForWrite(x);
    if (!id && typeof x === "object" && x && !Array.isArray(x)) {
      const o = x as Record<string, unknown>;
      const pri = o.value ?? o.id ?? o.okrId ?? o.okr_id;
      id = passthroughLinkedOkrId(pri);
    }
    if (!id) id = passthroughLinkedOkrId(x);
    if (id && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

function formatSupabaseProjectError(prefix: string, err: { message: string; details?: string; hint?: string; code?: string }) {
  console.error("Supabase error:", err);
  console.error(`[portfolio] ${prefix}`, {
    message: err.message,
    details: err.details,
    hint: err.hint,
    code: err.code,
    raw: err,
  });
  const parts = [err.message];
  if (err.details) parts.push(`Details: ${err.details}`);
  if (err.hint) parts.push(`Hint: ${err.hint}`);
  if (err.code) parts.push(`Code: ${err.code}`);
  return parts.join(" — ");
}

async function portfolioIdToNameMap(): Promise<Map<string, string>> {
  try {
    const { data, error } = await fetchPortfolios();
    if (error) return new Map();
    return new Map((data ?? []).map((p) => [p.id, p.name]));
  } catch {
    return new Map();
  }
}

export function projectFromRow(
  row: ProjectRow,
  portfolioNameById?: ReadonlyMap<string, string>,
): Project {
  const portfolioId = safeTrim(row.portfolio_id ?? "");
  let fromRegistry = "";
  if (portfolioId && portfolioNameById?.has(portfolioId)) {
    fromRegistry = safeTrim(portfolioNameById.get(portfolioId) ?? "");
  }
  const legacyDelivery = safeTrim(row.delivery_portfolio);
  return {
    id: safeTrim(row.id) || String(row.id ?? ""),
    name: safeTrim(row.name),
    itemType: normalizeItemType(row.item_type),
    okrLinked: Boolean(row.okr_linked),
    linkedOkrIds: parseLinkedOkrIds(row.linked_okr_ids),
    northStarAlignment: normalizeNorthStar(row.north_star_alignment),
    businessUnit: safeTrim(row.business_unit),
    portfolioId,
    deliveryPortfolio: fromRegistry || legacyDelivery,
    owner: safeTrim(row.owner),
    stage: normalizeStage(row.stage),
    budget: Number(row.budget ?? 0),
    startDate: safeTrim(row.start_date),
    targetEndDate: safeTrim(row.target_end_date),
    status: safeTrim(row.status),
    priority: safeTrim(row.priority),
    progressPercent: Math.min(100, Math.max(0, Number(row.progress ?? 0))),
    createdAt: safeTrim(row.created_at),
    lastUpdate: safeTrim(row.last_update),
    lastUpdateAt: safeTrim(row.last_update_at),
    lastUpdatedAt: safeTrim(row.last_updated_at),
  };
}

function projectUpdateFromRow(row: ProjectUpdateRow): ProjectUpdate {
  return {
    id: safeTrim(row.id) || String(row.id ?? ""),
    projectId: safeTrim(row.project_id) || String(row.project_id ?? ""),
    type: normalizeProjectUpdateType(row.type),
    message: safeTrim(row.message),
    nextSteps: safeTrim(row.next_steps ?? ""),
    risks: safeTrim(row.risks ?? ""),
    authorName: safeTrim(row.author_name),
    authorRole: normalizeUpdateAuthorRole(row.author_role),
    createdAt: safeTrim(row.created_at) || String(row.created_at ?? ""),
    source: normalizeProjectUpdateSource(row.source),
  };
}

/**
 * Maps domain `Project` fields (camelCase) to Supabase `projects` columns (snake_case).
 * Text columns that are NOT NULL in the DB must use "" instead of null when empty.
 */
export function projectToInsert(fields: Omit<Project, "id">) {
  const progress = Math.min(100, Math.max(0, Math.round(Number(fields.progressPercent) || 0)));
  const budget = Number.isFinite(Number(fields.budget)) ? Math.max(0, Number(fields.budget)) : 0;
  const okrLinked = Boolean(fields.okrLinked);
  const linked: string[] = okrLinked ? normalizeLinkedOkrIdsForDb(fields.linkedOkrIds) : [];
  const portfolioId = safeTrim(fields.portfolioId);
  return {
    name: safeTrim(fields.name),
    item_type: normalizeItemType(fields.itemType),
    okr_linked: okrLinked,
    linked_okr_ids: linked,
    north_star_alignment:
      fields.northStarAlignment === "yes" || fields.northStarAlignment === "no"
        ? fields.northStarAlignment
        : null,
    business_unit: safeTrim(fields.businessUnit) || "",
    portfolio_id: portfolioId || null,
    delivery_portfolio: safeTrim(fields.deliveryPortfolio) || "",
    owner: safeTrim(fields.owner) || null,
    stage: normalizeStage(fields.stage),
    budget,
    start_date: safeTrim(fields.startDate) || null,
    target_end_date: safeTrim(fields.targetEndDate) || null,
    status: safeTrim(fields.status) || null,
    priority: safeTrim(fields.priority) || null,
    progress,
  };
}

const projectSelectColumns =
  "id,name,item_type,okr_linked,linked_okr_ids,north_star_alignment,business_unit,delivery_portfolio,portfolio_id,owner,stage,budget,start_date,target_end_date,status,priority,progress,created_at,last_update,last_update_at,last_updated_at";

export async function fetchProjects(): Promise<{ data: Project[]; error: Error | null }> {
  try {
    const supabase = getSupabaseBrowserClient();
    const [res, nameMap] = await Promise.all([
      supabase.from("projects").select(projectSelectColumns).order("created_at", { ascending: false }),
      portfolioIdToNameMap(),
    ]);
    const { data, error } = res;
    if (error) return { data: [], error: new Error(error.message) };
    const rows = (data ?? []) as ProjectRow[];
    return { data: rows.map((r) => projectFromRow(r, nameMap)), error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to load projects";
    return { data: [], error: new Error(message) };
  }
}

export async function insertProject(
  fields: Omit<Project, "id">,
): Promise<{ data: Project | null; error: Error | null }> {
  try {
    const supabase = getSupabaseBrowserClient();
    const row = projectToInsert(fields);
    console.log("[portfolio] insert payload (domain)", fields);
    console.log("[portfolio] exact Supabase payload (insert)", JSON.stringify(row, null, 2));

    const { data, error } = await supabase
      .from("projects")
      .insert(row)
      .select(projectSelectColumns)
      .single();

    if (error) {
      return {
        data: null,
        error: new Error(formatSupabaseProjectError("Supabase insert error", error)),
      };
    }
    if (!data) {
      console.error("[portfolio] insert: no row returned");
      return { data: null, error: new Error("No row returned") };
    }
    console.log("[portfolio] insert response", data);
    const nameMap = await portfolioIdToNameMap();
    return { data: projectFromRow(data as ProjectRow, nameMap), error: null };
  } catch (e) {
    console.error("[portfolio] insert exception", e);
    const message = e instanceof Error ? e.message : "Failed to save project";
    return { data: null, error: new Error(message) };
  }
}

export async function fetchProjectById(
  id: string,
): Promise<{ data: Project | null; error: Error | null }> {
  try {
    const supabase = getSupabaseBrowserClient();
    const [res, nameMap] = await Promise.all([
      supabase.from("projects").select(projectSelectColumns).eq("id", id).maybeSingle(),
      portfolioIdToNameMap(),
    ]);
    const { data, error } = res;
    if (error) return { data: null, error: new Error(error.message) };
    if (!data) return { data: null, error: null };
    return { data: projectFromRow(data as ProjectRow, nameMap), error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to load project";
    return { data: null, error: new Error(message) };
  }
}

export async function updateProject(
  id: string,
  fields: Omit<Project, "id">,
): Promise<{ data: Project | null; error: Error | null }> {
  try {
    const recordId = safeTrim(id);
    if (!recordId) {
      return {
        data: null,
        error: new Error("Unable to update item: missing record id"),
      };
    }

    const supabase = getSupabaseBrowserClient();
    const { data: priorRow, error: priorErr } = await supabase
      .from("projects")
      .select("progress")
      .eq("id", recordId)
      .maybeSingle();
    if (priorErr) {
      return { data: null, error: new Error(priorErr.message) };
    }
    const priorProgress = Math.min(
      100,
      Math.max(0, Math.round(Number((priorRow as { progress?: number } | null)?.progress) || 0)),
    );

    const row = projectToInsert(fields);
    console.log("[portfolio] update by id (pk)", recordId);
    console.log("[portfolio] update payload (domain)", fields);
    console.log("Update payload:", row);
    console.log("[portfolio] exact Supabase payload (update)", JSON.stringify(row, null, 2));

    const { data, error } = await supabase
      .from("projects")
      .update(row)
      .eq("id", recordId)
      .select(projectSelectColumns);

    if (error) {
      console.error("Supabase update error raw:", error);
      console.error("Supabase update error fields:", {
        message: error?.message,
        details: error?.details,
        hint: error?.hint,
        code: error?.code,
      });
      return {
        data: null,
        error: new Error(formatSupabaseProjectError("Supabase update error", error)),
      };
    }

    const rows = Array.isArray(data) ? data : data != null ? [data] : [];
    if (rows.length === 0) {
      const msg =
        "No row was updated. The item may have been removed, the id may not match your database, or you may not have permission to update this record.";
      console.error("[portfolio] update: 0 rows returned for id", recordId);
      return { data: null, error: new Error(msg) };
    }

    const nameMap = await portfolioIdToNameMap();
    const updated = projectFromRow(rows[0] as ProjectRow, nameMap);
    console.log("[portfolio] update response rows:", rows.length, updated);

    const newProgress = Math.min(100, Math.max(0, Math.round(Number(row.progress) || 0)));
    if (newProgress !== priorProgress) {
      const { error: histErr } = await supabase.from("project_progress_history").insert({
        project_id: recordId,
        progress: newProgress,
        note: null,
      });
      if (histErr) {
        return {
          data: null,
          error: new Error(
            formatSupabaseProjectError("Could not record progress history", histErr),
          ),
        };
      }
    }

    return { data: updated, error: null };
  } catch (e) {
    console.error("[portfolio] update exception", e);
    const message = e instanceof Error ? e.message : "Failed to update project";
    return { data: null, error: new Error(message) };
  }
}

async function insertSystemActivityUpdate(
  projectId: string,
  message: string,
  updateType: ProjectUpdateType = "general",
): Promise<{ error: Error | null }> {
  const text = safeTrim(message);
  if (!text) return { error: null };
  try {
    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase.from("project_updates").insert({
      project_id: projectId,
      type: normalizeProjectUpdateType(updateType),
      message: text,
      author_name: SYSTEM_LOG_AUTHOR_NAME,
      author_role: "Manager",
      source: "system",
    });
    if (error) return { error: new Error(error.message) };
    return { error: null };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Failed to log activity";
    return { error: new Error(msg) };
  }
}

/**
 * Sets `projects.progress`, appends `project_progress_history`, and logs a system `project_updates` row.
 */
export async function patchProjectProgress(
  projectId: string,
  progressPercent: number,
  note?: string | null,
): Promise<{ data: Project | null; error: Error | null }> {
  const recordId = safeTrim(projectId);
  if (!recordId) {
    return { data: null, error: new Error("Missing project id") };
  }
  const p = Math.min(100, Math.max(0, Math.round(Number(progressPercent) || 0)));
  const noteText = safeTrim(note ?? "");
  try {
    const supabase = getSupabaseBrowserClient();

    const { data: priorRow, error: priorErr } = await supabase
      .from("projects")
      .select("progress")
      .eq("id", recordId)
      .maybeSingle();
    if (priorErr) {
      return { data: null, error: new Error(priorErr.message) };
    }
    const prevP = Math.min(
      100,
      Math.max(0, Math.round(Number((priorRow as { progress?: number } | null)?.progress) || 0)),
    );

    const { data, error } = await supabase
      .from("projects")
      .update({ progress: p })
      .eq("id", recordId)
      .select(projectSelectColumns);

    if (error) {
      return {
        data: null,
        error: new Error(formatSupabaseProjectError("Supabase progress update error", error)),
      };
    }
    const rows = Array.isArray(data) ? data : data != null ? [data] : [];
    if (rows.length === 0) {
      return {
        data: null,
        error: new Error(
          "No row was updated. Check permissions or that the project still exists.",
        ),
      };
    }

    const nameMap = await portfolioIdToNameMap();

    const { error: histErr } = await supabase.from("project_progress_history").insert({
      project_id: recordId,
      progress: p,
      note: noteText || null,
    });
    if (histErr) {
      return {
        data: null,
        error: new Error(
          formatSupabaseProjectError("Progress saved but history row failed", histErr),
        ),
      };
    }

    const delta = p - prevP;
    const signed = delta > 0 ? `+${delta}%` : `${delta}%`;
    let logMsg = `Progress changed from ${prevP}% to ${p}% (${signed})`;
    if (noteText) logMsg += `\n\n${noteText}`;

    const { error: logErr } = await insertSystemActivityUpdate(recordId, logMsg, "general");
    if (logErr) {
      return {
        data: projectFromRow(rows[0] as ProjectRow, nameMap),
        error: new Error(`Progress saved but activity log failed: ${logErr.message}`),
      };
    }

    return { data: projectFromRow(rows[0] as ProjectRow, nameMap), error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to update progress";
    return { data: null, error: new Error(message) };
  }
}

/** Updates `projects.status` and appends a system activity row. */
export async function patchProjectStatus(
  projectId: string,
  newStatus: string,
): Promise<{ data: Project | null; error: Error | null }> {
  const recordId = safeTrim(projectId);
  const nextRaw = safeTrim(newStatus);
  if (!recordId) {
    return { data: null, error: new Error("Missing project id") };
  }
  if (!nextRaw) {
    return { data: null, error: new Error("Status is required") };
  }
  const next = canonicalDeliveryStatus(nextRaw);
  if (!next) {
    return {
      data: null,
      error: new Error(
        `Invalid status "${nextRaw}". Allowed: ${PROJECT_STATUS_OPTIONS.join(", ")}`,
      ),
    };
  }
  try {
    const supabase = getSupabaseBrowserClient();
    const nameMap = await portfolioIdToNameMap();
    const { data: priorRow, error: priorErr } = await supabase
      .from("projects")
      .select("status")
      .eq("id", recordId)
      .maybeSingle();
    if (priorErr) {
      return { data: null, error: new Error(priorErr.message) };
    }
    const oldRaw = safeTrim((priorRow as { status?: string | null } | null)?.status);

    if (oldRaw.toLowerCase() === next.toLowerCase()) {
      const { data: full, error: fullErr } = await supabase
        .from("projects")
        .select(projectSelectColumns)
        .eq("id", recordId)
        .maybeSingle();
      if (fullErr) return { data: null, error: new Error(fullErr.message) };
      if (!full) return { data: null, error: new Error("Project not found") };
      return { data: projectFromRow(full as ProjectRow, nameMap), error: null };
    }

    const { data, error } = await supabase
      .from("projects")
      .update({ status: next })
      .eq("id", recordId)
      .select(projectSelectColumns)
      .maybeSingle();

    if (error) {
      return {
        data: null,
        error: new Error(formatSupabaseProjectError("Supabase status update error", error)),
      };
    }
    if (!data) {
      return {
        data: null,
        error: new Error("No row was updated. Check permissions or that the project exists."),
      };
    }

    const fromLabel = oldRaw ? formatStatusLabel(oldRaw) : "—";
    const toLabel = formatStatusLabel(next);
    const logMsg = `Status changed from ${fromLabel} to ${toLabel}`;
    const { error: logErr } = await insertSystemActivityUpdate(recordId, logMsg, "general");
    if (logErr) {
      return {
        data: projectFromRow(data as ProjectRow, nameMap),
        error: new Error(`Status saved but activity log failed: ${logErr.message}`),
      };
    }

    return { data: projectFromRow(data as ProjectRow, nameMap), error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to update status";
    return { data: null, error: new Error(message) };
  }
}

export type ProgressHistoryEntry = {
  id: string;
  projectId: string;
  progress: number;
  recordedAt: string;
  note: string;
};

function progressHistoryFromRow(row: ProjectProgressHistoryRow): ProgressHistoryEntry {
  return {
    id: safeTrim(row.id) || String(row.id ?? ""),
    projectId: safeTrim(row.project_id) || String(row.project_id ?? ""),
    progress: Math.min(100, Math.max(0, Number(row.progress) || 0)),
    recordedAt: safeTrim(row.recorded_at) || String(row.recorded_at ?? ""),
    note: safeTrim(row.note),
  };
}

export async function fetchProjectProgressHistory(
  projectId: string,
): Promise<{ data: ProgressHistoryEntry[]; error: Error | null }> {
  try {
    const pid = safeTrim(projectId);
    if (!pid) return { data: [], error: null };
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase
      .from("project_progress_history")
      .select("id,project_id,progress,recorded_at,note")
      .eq("project_id", pid)
      .order("recorded_at", { ascending: false });

    if (error) return { data: [], error: new Error(error.message) };
    const rows = (data ?? []) as ProjectProgressHistoryRow[];
    return { data: rows.map(progressHistoryFromRow), error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to load progress history";
    return { data: [], error: new Error(message) };
  }
}

/** Latest and previous progress % from `project_progress_history` (for portfolio row hints). */
export async function fetchPortfolioProgressPairs(projectIds: string[]): Promise<{
  data: Record<string, { latest: number; previous: number | null }>;
  error: Error | null;
}> {
  const ids = [...new Set(projectIds.map((x) => safeTrim(x)).filter(Boolean))];
  if (ids.length === 0) return { data: {}, error: null };
  try {
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.rpc("portfolio_progress_latest_pair", {
      p_ids: ids,
    });
    if (error) return { data: {}, error: new Error(error.message) };
    const out: Record<string, { latest: number; previous: number | null }> = {};
    for (const raw of data ?? []) {
      const r = raw as PortfolioProgressPairRow;
      const pid = safeTrim(r.project_id);
      if (!pid) continue;
      const latest =
        r.latest_progress != null
          ? Math.min(100, Math.max(0, Math.round(Number(r.latest_progress))))
          : null;
      const previous =
        r.prev_progress != null
          ? Math.min(100, Math.max(0, Math.round(Number(r.prev_progress))))
          : null;
      if (latest !== null) out[pid] = { latest, previous };
    }
    return { data: out, error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to load progress deltas";
    return { data: {}, error: new Error(message) };
  }
}

/** Latest known progress per project strictly before `instant` (from `project_progress_history`). */
export async function fetchPortfolioProgressAsOf(
  projectIds: string[],
  instant: Date,
): Promise<{ data: Record<string, number>; error: Error | null }> {
  const ids = [...new Set(projectIds.map((x) => safeTrim(x)).filter(Boolean))];
  if (ids.length === 0) return { data: {}, error: null };
  try {
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.rpc("portfolio_progress_as_of", {
      p_ids: ids,
      p_instant: instant.toISOString(),
    });
    if (error) return { data: {}, error: new Error(error.message) };
    const out: Record<string, number> = {};
    for (const raw of data ?? []) {
      const r = raw as { project_id: string; progress: number };
      const pid = safeTrim(r.project_id);
      if (!pid) continue;
      out[pid] = Math.min(100, Math.max(0, Math.round(Number(r.progress) || 0)));
    }
    return { data: out, error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to load progress as-of";
    return { data: {}, error: new Error(message) };
  }
}

export async function fetchProjectUpdates(
  projectId: string,
): Promise<{ data: ProjectUpdate[]; error: Error | null }> {
  try {
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase
      .from("project_updates")
      .select(projectUpdateSelectColumns)
      .eq("project_id", projectId)
      .order("created_at", { ascending: false });

    if (error) return { data: [], error: new Error(error.message) };
    const rows = (data ?? []) as ProjectUpdateRow[];
    return { data: rows.map(projectUpdateFromRow), error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to load updates";
    return { data: [], error: new Error(message) };
  }
}

const PROJECT_UPDATE_IN_CHUNK = 120;

/** Latest update per project whose `created_at` falls in `[rangeStart, rangeEndExclusive)`. */
export async function fetchLatestProjectUpdatesInWeekRange(
  projectIds: string[],
  rangeStart: Date,
  rangeEndExclusive: Date,
): Promise<{ data: Record<string, ProjectUpdate>; error: Error | null }> {
  const ids = [...new Set(projectIds.map((x) => safeTrim(x)).filter(Boolean))];
  if (ids.length === 0) return { data: {}, error: null };
  const startIso = rangeStart.toISOString();
  const endIso = rangeEndExclusive.toISOString();
  try {
    const supabase = getSupabaseBrowserClient();
    const rows: ProjectUpdateRow[] = [];
    for (let i = 0; i < ids.length; i += PROJECT_UPDATE_IN_CHUNK) {
      const chunk = ids.slice(i, i + PROJECT_UPDATE_IN_CHUNK);
      const { data, error } = await supabase
        .from("project_updates")
        .select(projectUpdateSelectColumns)
        .in("project_id", chunk)
        .gte("created_at", startIso)
        .lt("created_at", endIso)
        .order("created_at", { ascending: false });
      if (error) return { data: {}, error: new Error(error.message) };
      rows.push(...((data ?? []) as ProjectUpdateRow[]));
    }
    const latestByProject = new Map<string, ProjectUpdate>();
    for (const row of rows) {
      const u = projectUpdateFromRow(row);
      const pid = u.projectId;
      if (!latestByProject.has(pid)) latestByProject.set(pid, u);
    }
    return { data: Object.fromEntries(latestByProject), error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to load weekly updates";
    return { data: {}, error: new Error(message) };
  }
}

const projectUpdateSelectColumns =
  "id,project_id,type,message,next_steps,risks,author_name,author_role,created_at,source";

export async function updateProjectUpdate(
  updateId: string,
  projectId: string,
  message: string,
  options?: { nextSteps?: string; risks?: string },
): Promise<{ data: ProjectUpdate | null; error: Error | null }> {
  const text = safeTrim(message);
  if (!text) {
    return { data: null, error: new Error("Message is required") };
  }
  const patch: { message: string; next_steps?: string | null; risks?: string | null } = {
    message: text,
  };
  if (options !== undefined) {
    patch.next_steps = safeTrim(options.nextSteps ?? "") || null;
    patch.risks = safeTrim(options.risks ?? "") || null;
  }
  try {
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.from("project_updates").update(patch)
      .eq("id", updateId)
      .eq("project_id", projectId)
      .select(projectUpdateSelectColumns)
      .maybeSingle();

    if (error) return { data: null, error: new Error(error.message) };
    if (!data) return { data: null, error: new Error("Update not found") };
    return { data: projectUpdateFromRow(data as ProjectUpdateRow), error: null };
  } catch (e) {
    const err = e instanceof Error ? e.message : "Failed to save update";
    return { data: null, error: new Error(err) };
  }
}

export async function deleteProjectUpdate(
  updateId: string,
  projectId: string,
): Promise<{ error: Error | null }> {
  try {
    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase
      .from("project_updates")
      .delete()
      .eq("id", updateId)
      .eq("project_id", projectId);

    if (error) return { error: new Error(error.message) };
    return { error: null };
  } catch (e) {
    const err = e instanceof Error ? e.message : "Failed to delete update";
    return { error: new Error(err) };
  }
}

export async function insertProjectUpdate(
  projectId: string,
  message: string,
  updateType: ProjectUpdateType = "general",
  authorRole: UpdateAuthorRole = "Manager",
  options?: { nextSteps?: string; risks?: string },
): Promise<{ data: ProjectUpdate | null; error: Error | null }> {
  const text = safeTrim(message);
  if (!text) {
    return { data: null, error: new Error("Message is required") };
  }
  const type = normalizeProjectUpdateType(updateType);
  const role = normalizeUpdateAuthorRole(authorRole);
  const nextSteps = safeTrim(options?.nextSteps ?? "");
  const risks = safeTrim(options?.risks ?? "");
  try {
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase
      .from("project_updates")
      .insert({
        project_id: projectId,
        type,
        message: text,
        next_steps: nextSteps || null,
        risks: risks || null,
        author_name: PROJECT_UPDATE_AUTHOR_NAME,
        author_role: role,
        source: "user",
      })
      .select(projectUpdateSelectColumns)
      .single();

    if (error) return { data: null, error: new Error(error.message) };
    if (!data) return { data: null, error: new Error("No row returned") };
    return { data: projectUpdateFromRow(data as ProjectUpdateRow), error: null };
  } catch (e) {
    const err = e instanceof Error ? e.message : "Failed to save update";
    return { data: null, error: new Error(err) };
  }
}
