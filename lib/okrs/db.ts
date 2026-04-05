import type { PortfolioRecord } from "@/lib/portfolios/types";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { fetchPortfolioProgressPairs, fetchProjects } from "@/lib/projects/db";
import { stagnationFromDelta } from "@/lib/executive/progress-insight";
import { safeTrim } from "@/lib/projects/string-safe";
import type { Project } from "@/lib/projects/types";
import {
  OKR_RECORD_STATUS_OPTIONS,
  type OkrListRow,
  type OkrProjectLink,
  type OkrRecord,
  type OkrRecordStatus,
  type ProjectOkrLinkSummary,
} from "@/lib/okrs/types";

type OkrRow = {
  id: string;
  objective_id: string | null;
  name: string;
  period: string | null;
  owner: string | null;
  status: string | null;
  created_at: string;
  updated_at: string;
};

type LinkRow = {
  okr_id: string;
  project_id: string;
  weight: number | string;
};

function normalizeOkrStatus(value: unknown): OkrRecordStatus {
  const s = safeTrim(value);
  const hit = OKR_RECORD_STATUS_OPTIONS.find((o) => o.toLowerCase() === s.toLowerCase());
  return hit ?? "Active";
}

function okrFromRow(row: OkrRow): OkrRecord {
  return {
    id: safeTrim(row.id) || String(row.id),
    objectiveId: safeTrim(row.objective_id ?? "") || String(row.objective_id ?? ""),
    name: safeTrim(row.name),
    period: safeTrim(row.period ?? ""),
    owner: safeTrim(row.owner ?? ""),
    status: normalizeOkrStatus(row.status),
    createdAt: safeTrim(row.created_at) || String(row.created_at ?? ""),
    updatedAt: safeTrim(row.updated_at) || String(row.updated_at ?? ""),
  };
}

const okrSelectColumns = "id,objective_id,name,period,owner,status,created_at,updated_at";

function linkFromRow(row: LinkRow): OkrProjectLink {
  const w = Number(row.weight);
  return {
    okrId: safeTrim(row.okr_id) || String(row.okr_id),
    projectId: safeTrim(row.project_id) || String(row.project_id),
    weight: Number.isFinite(w) ? Math.min(100, Math.max(0, w)) : 0,
  };
}

function safeFinitePercent(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, n));
}

function buildProjectMap(projects: Project[]): Map<string, Project> {
  return new Map(projects.map((p) => [p.id, p]));
}

type ProgressPairMap = Record<string, { latest: number; previous: number | null }>;

function linksDetailForOkr(
  okrId: string,
  allLinks: OkrProjectLink[],
  projectById: Map<string, Project>,
  pairs: ProgressPairMap,
): OkrListRow["linksDetail"] {
  const out: OkrListRow["linksDetail"] = [];
  for (const l of allLinks) {
    if (l.okrId !== okrId) continue;
    const p = projectById.get(l.projectId);
    if (!p) continue;
    const currPct = safeFinitePercent(p.progressPercent);
    const pairEntry = pairs[p.id];
    const prevPct =
      pairEntry?.previous != null ? safeFinitePercent(pairEntry.previous) : null;
    const progressNoComparisonHint: "first_calculation" | "no_comparison_yet" =
      pairEntry === undefined ? "first_calculation" : "no_comparison_yet";
    const progressDelta =
      prevPct !== null ? Math.round((currPct - prevPct) * 10) / 10 : null;
    const contribution = (currPct * l.weight) / 100;
    const contributionPrevious = prevPct !== null ? (prevPct * l.weight) / 100 : null;
    const contributionDelta =
      contributionPrevious !== null
        ? Math.round((contribution - contributionPrevious) * 10) / 10
        : null;
    const weakContributor = l.weight >= 20 && currPct < 42;
    out.push({
      projectId: p.id,
      projectName: p.name,
      portfolio: p.deliveryPortfolio || "—",
      owner: p.owner || "—",
      progressPercent: currPct,
      progressPreviousPercent: prevPct,
      progressDelta,
      weight: l.weight,
      contribution: Math.round(contribution * 10) / 10,
      contributionPrevious:
        contributionPrevious !== null ? Math.round(contributionPrevious * 10) / 10 : null,
      contributionDelta,
      weakContributor,
      progressNoComparisonHint,
    });
  }
  return out;
}

function calculatedProgressForLinks(
  okrId: string,
  allLinks: OkrProjectLink[],
  projectById: Map<string, Project>,
): number {
  let sum = 0;
  for (const l of allLinks) {
    if (l.okrId !== okrId) continue;
    const p = projectById.get(l.projectId);
    if (!p) continue;
    sum += (safeFinitePercent(p.progressPercent) * l.weight) / 100;
  }
  const out = Math.min(100, Math.round(sum * 10) / 10);
  return Number.isFinite(out) ? out : 0;
}

/** Baseline roll-up: uses history snapshot per project when present, else live % for that project. */
function calculatedPreviousRollup(
  okrId: string,
  allLinks: OkrProjectLink[],
  projectById: Map<string, Project>,
  pairs: ProgressPairMap,
): { value: number; hasCompare: boolean } {
  let hasCompare = false;
  let sum = 0;
  for (const l of allLinks) {
    if (l.okrId !== okrId) continue;
    const p = projectById.get(l.projectId);
    if (!p) continue;
    const prev = pairs[p.id]?.previous;
    if (prev !== null && prev !== undefined) hasCompare = true;
    const baseline =
      prev != null ? safeFinitePercent(prev) : safeFinitePercent(p.progressPercent);
    sum += (baseline * l.weight) / 100;
  }
  const value = Math.min(100, Math.round(sum * 10) / 10);
  return {
    value: Number.isFinite(value) ? value : 0,
    hasCompare,
  };
}

function okrRollupNoCompareKind(
  okrId: string,
  allLinks: OkrProjectLink[],
  projectById: Map<string, Project>,
  pairs: ProgressPairMap,
): "first_calculation" | "no_comparison_yet" {
  for (const l of allLinks) {
    if (l.okrId !== okrId) continue;
    const p = projectById.get(l.projectId);
    if (!p) continue;
    if (pairs[p.id] !== undefined) return "no_comparison_yet";
  }
  return "first_calculation";
}

function enrichOkrs(
  okrs: OkrRecord[],
  links: OkrProjectLink[],
  projects: Project[],
  pairs: ProgressPairMap,
): OkrListRow[] {
  const projectById = buildProjectMap(projects);
  return okrs.map((o) => {
    const okrLinks = links.filter((l) => l.okrId === o.id);
    const calculatedProgress = calculatedProgressForLinks(o.id, links, projectById);
    const { value: previousCalculatedProgress, hasCompare } = calculatedPreviousRollup(
      o.id,
      links,
      projectById,
      pairs,
    );
    const rawDelta = calculatedProgress - previousCalculatedProgress;
    const progressDelta =
      hasCompare && okrLinks.length > 0 && Number.isFinite(rawDelta)
        ? Math.round(rawDelta * 10) / 10
        : null;
    const hasRollupCompare = hasCompare && okrLinks.length > 0;
    return {
      ...o,
      calculatedProgress,
      previousCalculatedProgress: hasRollupCompare ? previousCalculatedProgress : null,
      progressDelta,
      hasProgressCompare: hasRollupCompare,
      progressNoCompareKind:
        okrLinks.length > 0 && !hasRollupCompare
          ? okrRollupNoCompareKind(o.id, links, projectById, pairs)
          : null,
      stagnating: stagnationFromDelta(hasRollupCompare, progressDelta),
      linkedProjectsCount: okrLinks.length,
      rollupWeights: okrLinks.map((l) => ({ projectId: l.projectId, weight: l.weight })),
      linksDetail: linksDetailForOkr(o.id, links, projectById, pairs),
    };
  });
}

/** One row from `okr_project_links` for portfolio rollups (weight omitted). */
export type OkrProjectLinkPair = {
  okrId: string;
  projectId: string;
};

/** All OKR↔project links — used to count distinct OKRs per portfolio via linked projects. */
export async function fetchOkrProjectLinkPairs(): Promise<{
  data: OkrProjectLinkPair[];
  error: Error | null;
}> {
  try {
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.from("okr_project_links").select("okr_id,project_id");
    if (error) return { data: [], error: new Error(error.message) };
    const rows = (data ?? []) as { okr_id: string; project_id: string }[];
    const out: OkrProjectLinkPair[] = [];
    for (const r of rows) {
      const okrId = safeTrim(r.okr_id) || String(r.okr_id ?? "");
      const projectId = safeTrim(r.project_id) || String(r.project_id ?? "");
      if (!okrId || !projectId) continue;
      out.push({ okrId, projectId });
    }
    return { data: out, error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to load OKR project links";
    return { data: [], error: new Error(message) };
  }
}

export async function fetchOkrListRows(): Promise<{ data: OkrListRow[]; error: Error | null }> {
  try {
    const supabase = getSupabaseBrowserClient();
    const [okrsRes, linksRes, projectsRes] = await Promise.all([
      supabase.from("okrs").select(okrSelectColumns).order("created_at", { ascending: false }),
      supabase.from("okr_project_links").select("okr_id,project_id,weight"),
      fetchProjects(),
    ]);

    if (okrsRes.error) return { data: [], error: new Error(okrsRes.error.message) };
    if (linksRes.error) return { data: [], error: new Error(linksRes.error.message) };
    if (projectsRes.error) return { data: [], error: new Error(projectsRes.error.message) };

    const okrs = ((okrsRes.data ?? []) as OkrRow[]).map(okrFromRow);
    const links = ((linksRes.data ?? []) as LinkRow[]).map(linkFromRow);
    const linkedProjectIds = [...new Set(links.map((l) => l.projectId))];
    const pairRes = await fetchPortfolioProgressPairs(linkedProjectIds);
    const pairs: ProgressPairMap = pairRes.error ? {} : pairRes.data;
    const data = enrichOkrs(okrs, links, projectsRes.data, pairs);
    return { data, error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to load OKRs";
    return { data: [], error: new Error(message) };
  }
}

export type OkrLinkInput = { projectId: string; weight: number };

export type OkrWriteFields = {
  objectiveId: string;
  name: string;
  period: string;
  owner: string;
  status: OkrRecordStatus;
};

function validateWeights(links: OkrLinkInput[]): string | null {
  if (links.length === 0) return null;
  const total = links.reduce((s, l) => s + Number(l.weight), 0);
  if (Math.abs(total - 100) > 0.02) {
    return `Contribution weights must total 100% (currently ${Math.round(total * 10) / 10}%).`;
  }
  return null;
}

/** Equal split across `n` slots, last row absorbs rounding so the sum is 100. */
function equalWeightsForCount(n: number): number[] {
  if (n <= 0) return [];
  const each = Math.round((100 / n) * 10) / 10;
  const out: number[] = [];
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const isLast = i === n - 1;
    const w = isLast ? Math.round((100 - sum) * 10) / 10 : each;
    if (!isLast) sum += w;
    out.push(w);
  }
  return out;
}

function withEqualWeights(links: OkrLinkInput[]): OkrLinkInput[] {
  const weights = equalWeightsForCount(links.length);
  return links.map((l, i) => ({ projectId: l.projectId, weight: weights[i] ?? 0 }));
}

/** After removing a link, scale remaining weights to total 100% (equal split if all were zero). */
function rebalanceLinksProportionally(links: OkrLinkInput[]): OkrLinkInput[] {
  if (links.length === 0) return [];
  const sum = links.reduce((s, l) => s + Number(l.weight), 0);
  if (sum <= 0) return withEqualWeights(links);
  const n = links.length;
  let acc = 0;
  return links.map((l, i) => {
    const isLast = i === n - 1;
    const raw = (Number(l.weight) / sum) * 100;
    const w = isLast ? Math.round((100 - acc) * 10) / 10 : Math.round(raw * 10) / 10;
    if (!isLast) acc += w;
    return { projectId: l.projectId, weight: w };
  });
}

function okrToInsertRow(fields: OkrWriteFields) {
  return {
    objective_id: safeTrim(fields.objectiveId),
    name: safeTrim(fields.name),
    period: safeTrim(fields.period),
    owner: safeTrim(fields.owner),
    status: normalizeOkrStatus(fields.status),
  };
}

async function replaceOkrProjectLinks(okrId: string, links: OkrLinkInput[]): Promise<Error | null> {
  const supabase = getSupabaseBrowserClient();
  const id = safeTrim(okrId);
  const { data: previous, error: readErr } = await supabase
    .from("okr_project_links")
    .select("okr_id,project_id,weight")
    .eq("okr_id", id);
  if (readErr) return new Error(readErr.message);

  const { error: delErr } = await supabase.from("okr_project_links").delete().eq("okr_id", id);
  if (delErr) return new Error(delErr.message);
  if (links.length === 0) return null;
  const rows = links.map((l) => ({
    okr_id: id,
    project_id: safeTrim(l.projectId),
    weight: Math.min(100, Math.max(0, Number(l.weight) || 0)),
  }));
  const { error: insErr } = await supabase.from("okr_project_links").insert(rows);
  if (insErr) {
    const snap = (previous ?? []) as { okr_id: string; project_id: string; weight: number }[];
    if (snap.length > 0) {
      await supabase.from("okr_project_links").insert(snap);
    }
    return new Error(insErr.message);
  }
  return null;
}

export async function insertOkr(
  fields: OkrWriteFields,
  links: OkrLinkInput[],
): Promise<{ data: OkrRecord | null; error: Error | null }> {
  const name = safeTrim(fields.name);
  if (!name) return { data: null, error: new Error("OKR name is required.") };
  const objId = safeTrim(fields.objectiveId);
  if (!objId) return { data: null, error: new Error("CIO Objective is required.") };
  const wErr = validateWeights(links);
  if (wErr) return { data: null, error: new Error(wErr) };
  try {
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase
      .from("okrs")
      .insert(okrToInsertRow(fields))
      .select(okrSelectColumns)
      .single();
    if (error) return { data: null, error: new Error(error.message) };
    if (!data) return { data: null, error: new Error("No row returned") };
    const record = okrFromRow(data as OkrRow);
    const linkErr = await replaceOkrProjectLinks(record.id, links);
    if (linkErr) {
      await supabase.from("okrs").delete().eq("id", record.id);
      return { data: null, error: linkErr };
    }
    return { data: record, error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to save OKR";
    return { data: null, error: new Error(message) };
  }
}

export async function updateOkr(
  id: string,
  fields: OkrWriteFields,
  links: OkrLinkInput[],
): Promise<{ data: OkrRecord | null; error: Error | null }> {
  const recordId = safeTrim(id);
  if (!recordId) return { data: null, error: new Error("Missing OKR id") };
  const name = safeTrim(fields.name);
  if (!name) return { data: null, error: new Error("OKR name is required.") };
  const objId = safeTrim(fields.objectiveId);
  if (!objId) return { data: null, error: new Error("CIO Objective is required.") };
  const wErr = validateWeights(links);
  if (wErr) return { data: null, error: new Error(wErr) };
  try {
    const supabase = getSupabaseBrowserClient();
    const row = {
      ...okrToInsertRow(fields),
      updated_at: new Date().toISOString(),
    };
    const { data, error } = await supabase
      .from("okrs")
      .update(row)
      .eq("id", recordId)
      .select(okrSelectColumns)
      .single();
    if (error) return { data: null, error: new Error(error.message) };
    if (!data) return { data: null, error: new Error("No row returned") };
    const linkErr = await replaceOkrProjectLinks(recordId, links);
    if (linkErr) return { data: null, error: linkErr };
    return { data: okrFromRow(data as OkrRow), error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to update OKR";
    return { data: null, error: new Error(message) };
  }
}

export type OkrPickerRow = Pick<OkrRecord, "id" | "name" | "period" | "objectiveId">;

export async function fetchOkrPickerList(): Promise<{
  data: OkrPickerRow[];
  error: Error | null;
}> {
  try {
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase
      .from("okrs")
      .select(okrSelectColumns)
      .order("created_at", { ascending: false });
    if (error) return { data: [], error: new Error(error.message) };
    const rows = ((data ?? []) as OkrRow[]).map(okrFromRow);
    return {
      data: rows.map((o) => ({
        id: o.id,
        name: o.name,
        period: o.period,
        objectiveId: o.objectiveId,
      })),
      error: null,
    };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to load OKRs";
    return { data: [], error: new Error(message) };
  }
}

/**
 * Sets `objective_id` to `objectiveId` for every selected OKR (stealing from other objectives).
 * OKRs previously on this objective but not in `selectedOkrIds` are moved to another objective
 * (lowest sequence other than this one), or returns an error if this is the only objective.
 */
export async function applyOkrObjectiveAssignment(
  objectiveId: string,
  selectedOkrIds: string[],
): Promise<{ error: Error | null }> {
  const oid = safeTrim(objectiveId);
  if (!oid) return { error: new Error("Missing objective id") };
  const selected = [...new Set(selectedOkrIds.map((x) => safeTrim(x)).filter(Boolean))];
  try {
    const supabase = getSupabaseBrowserClient();
    const { data: prevRows, error: prevErr } = await supabase
      .from("okrs")
      .select("id")
      .eq("objective_id", oid);
    if (prevErr) return { error: new Error(prevErr.message) };
    const previousSet = new Set(
      (prevRows ?? []).map((r) => safeTrim((r as { id: string }).id)).filter(Boolean),
    );
    const selectedSet = new Set(selected);
    const toRelease = [...previousSet].filter((id) => !selectedSet.has(id));

    if (toRelease.length > 0) {
      const { data: alt, error: altErr } = await supabase
        .from("cio_objectives")
        .select("id")
        .neq("id", oid)
        .order("sequence", { ascending: true })
        .limit(1);
      if (altErr) return { error: new Error(altErr.message) };
      const fallback = safeTrim((alt?.[0] as { id: string } | undefined)?.id ?? "");
      if (!fallback) {
        return {
          error: new Error(
            "Cannot remove OKRs from this objective while it is the only CIO objective. Add another objective first, or keep at least one OKR linked.",
          ),
        };
      }
      const now = new Date().toISOString();
      const { error: relErr } = await supabase
        .from("okrs")
        .update({ objective_id: fallback, updated_at: now })
        .in("id", toRelease);
      if (relErr) return { error: new Error(relErr.message) };
    }

    if (selected.length > 0) {
      const now = new Date().toISOString();
      const { error: selErr } = await supabase
        .from("okrs")
        .update({ objective_id: oid, updated_at: now })
        .in("id", selected);
      if (selErr) return { error: new Error(selErr.message) };
    }

    return { error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to update OKR assignment";
    return { error: new Error(message) };
  }
}

export type ActiveOkrOption = { id: string; name: string };

/** Active OKRs only (`status` case-insensitive `active`) for project portfolio form checkboxes. */
export async function fetchActiveOkrsForProjectForm(): Promise<{
  data: ActiveOkrOption[];
  error: Error | null;
}> {
  try {
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase
      .from("okrs")
      .select("id,name,status")
      .order("name", { ascending: true });
    if (error) return { data: [], error: new Error(error.message) };
    const rows = (data ?? []) as { id: string; name: string | null; status: string | null }[];
    const out: ActiveOkrOption[] = [];
    for (const r of rows) {
      if (safeTrim(r.status ?? "").toLowerCase() !== "active") continue;
      const id = safeTrim(r.id) || String(r.id ?? "");
      const name = safeTrim(r.name ?? "");
      if (!id) continue;
      out.push({ id, name: name || "Untitled OKR" });
    }
    return { data: out, error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to load OKRs";
    return { data: [], error: new Error(message) };
  }
}

export async function fetchProjectOkrLinkSummaries(
  projectId: string,
): Promise<{ data: ProjectOkrLinkSummary[]; error: Error | null }> {
  const pid = safeTrim(projectId);
  if (!pid) return { data: [], error: new Error("Missing project id") };
  try {
    const supabase = getSupabaseBrowserClient();
    const { data: linkRows, error: le } = await supabase
      .from("okr_project_links")
      .select("okr_id,weight")
      .eq("project_id", pid);
    if (le) return { data: [], error: new Error(le.message) };
    const links = (linkRows ?? []) as { okr_id: string; weight: number | string }[];
    if (links.length === 0) return { data: [], error: null };
    const okrIds = [...new Set(links.map((r) => safeTrim(r.okr_id)).filter(Boolean))];
    const { data: okrRows, error: oe } = await supabase
      .from("okrs")
      .select(okrSelectColumns)
      .in("id", okrIds);
    if (oe) return { data: [], error: new Error(oe.message) };
    const okrById = new Map(
      ((okrRows ?? []) as OkrRow[]).map((row) => {
        const o = okrFromRow(row);
        return [o.id, o] as const;
      }),
    );
    const out: ProjectOkrLinkSummary[] = [];
    for (const row of links) {
      const oid = safeTrim(row.okr_id);
      const o = okrById.get(oid);
      if (!o) continue;
      const w = Number(row.weight);
      out.push({
        okrId: o.id,
        okrName: o.name,
        okrPeriod: o.period,
        okrOwner: o.owner,
        okrStatus: o.status,
        weightInOkr: Number.isFinite(w) ? Math.round(w * 10) / 10 : 0,
      });
    }
    out.sort((a, b) => a.okrName.localeCompare(b.okrName, undefined, { sensitivity: "base" }));
    return { data: out, error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to load OKR links";
    return { data: [], error: new Error(message) };
  }
}

/**
 * Attach a project to an OKR via `okr_project_links`. Rebalances weights on that OKR
 * to 100% (equal split) so the project screen never requires manual weights.
 */
export async function linkProjectToOkr(
  projectId: string,
  okrId: string,
): Promise<{ error: Error | null }> {
  const pid = safeTrim(projectId);
  const oid = safeTrim(okrId);
  if (!pid || !oid) return { error: new Error("Project and OKR are required.") };
  try {
    const supabase = getSupabaseBrowserClient();
    const { data: ls, error: le } = await supabase
      .from("okr_project_links")
      .select("project_id,weight")
      .eq("okr_id", oid);
    if (le) return { error: new Error(le.message) };
    const current: OkrLinkInput[] = (ls ?? []).map((r: { project_id: string; weight: number }) => ({
      projectId: safeTrim(r.project_id),
      weight: Number(r.weight) || 0,
    }));
    if (current.some((l) => l.projectId === pid)) {
      return { error: new Error("This project is already linked to that OKR.") };
    }
    const next = withEqualWeights([...current, { projectId: pid, weight: 0 }]);
    const err = await replaceOkrProjectLinks(oid, next);
    return { error: err };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to link project";
    return { error: new Error(message) };
  }
}

/** Remove a project from an OKR; remaining links are rebalanced to 100%. */
export async function unlinkProjectFromOkr(
  projectId: string,
  okrId: string,
): Promise<{ error: Error | null }> {
  const pid = safeTrim(projectId);
  const oid = safeTrim(okrId);
  if (!pid || !oid) return { error: new Error("Project and OKR are required.") };
  try {
    const supabase = getSupabaseBrowserClient();
    const { data: ls, error: le } = await supabase
      .from("okr_project_links")
      .select("project_id,weight")
      .eq("okr_id", oid);
    if (le) return { error: new Error(le.message) };
    const current: OkrLinkInput[] = (ls ?? []).map((r: { project_id: string; weight: number }) => ({
      projectId: safeTrim(r.project_id),
      weight: Number(r.weight) || 0,
    }));
    const next = current.filter((l) => l.projectId !== pid);
    const balanced = next.length === 0 ? [] : rebalanceLinksProportionally(next);
    const err = await replaceOkrProjectLinks(oid, balanced);
    return { error: err };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to unlink project";
    return { error: new Error(message) };
  }
}

export async function fetchOkrById(id: string): Promise<{
  data: { okr: OkrRecord; links: OkrLinkInput[] } | null;
  error: Error | null;
}> {
  const recordId = safeTrim(id);
  if (!recordId) return { data: null, error: new Error("Missing id") };
  try {
    const supabase = getSupabaseBrowserClient();
    const [{ data: o, error: oe }, { data: ls, error: le }] = await Promise.all([
      supabase.from("okrs").select(okrSelectColumns).eq("id", recordId).maybeSingle(),
      supabase.from("okr_project_links").select("project_id,weight").eq("okr_id", recordId),
    ]);
    if (oe) return { data: null, error: new Error(oe.message) };
    if (le) return { data: null, error: new Error(le.message) };
    if (!o) return { data: null, error: null };
    const links: OkrLinkInput[] = (ls ?? []).map((r: { project_id: string; weight: number }) => ({
      projectId: safeTrim(r.project_id),
      weight: Number(r.weight) || 0,
    }));
    return { data: { okr: okrFromRow(o as OkrRow), links }, error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to load OKR";
    return { data: null, error: new Error(message) };
  }
}

/** Suggest OKR owner from portfolio owners of linked projects (mode of non-empty owners). */
export function suggestOkrOwnerFromProjects(
  projectIds: string[],
  projectById: Map<string, Project>,
  portfolioById: Map<string, PortfolioRecord>,
): string {
  const owners: string[] = [];
  for (const pid of projectIds) {
    const p = projectById.get(pid);
    if (!p?.portfolioId) continue;
    const pf = portfolioById.get(p.portfolioId);
    const o = safeTrim(pf?.owner ?? "");
    if (o) owners.push(o);
  }
  if (owners.length === 0) return "";
  const counts = new Map<string, number>();
  for (const o of owners) counts.set(o, (counts.get(o) ?? 0) + 1);
  let best = "";
  let bestN = 0;
  for (const [o, n] of counts) {
    if (n > bestN) {
      best = o;
      bestN = n;
    }
  }
  return best;
}
