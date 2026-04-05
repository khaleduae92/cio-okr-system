import { applyOkrObjectiveAssignment } from "@/lib/okrs/db";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { normalizeCioObjectiveStatus } from "@/lib/cio-objectives/display";
import type { CioObjectiveFormFields, CioObjectiveRecord } from "@/lib/cio-objectives/types";
import { safeTrim } from "@/lib/projects/string-safe";

type ObjectiveRow = {
  id: string;
  sequence: number | string;
  title: string;
  owner: string | null;
  portfolio_id: string | null;
  status: string | null;
  year: number | string | null;
  period: string | null;
  description: string | null;
  created_at: string;
  updated_at: string;
};

const objectiveSelectColumns =
  "id,sequence,title,owner,portfolio_id,status,year,period,description,created_at,updated_at";

function objectiveFromRow(row: ObjectiveRow): CioObjectiveRecord {
  const seq = Number(row.sequence);
  const yr = Number(row.year);
  return {
    id: safeTrim(row.id) || String(row.id),
    sequence: Number.isFinite(seq) ? seq : 0,
    title: safeTrim(row.title),
    portfolioId: safeTrim(row.portfolio_id ?? ""),
    owner: safeTrim(row.owner ?? ""),
    status: normalizeCioObjectiveStatus(row.status),
    year: Number.isFinite(yr) ? Math.round(yr) : new Date().getFullYear(),
    period: safeTrim(row.period ?? ""),
    description: safeTrim(row.description ?? ""),
    createdAt: safeTrim(row.created_at) || String(row.created_at ?? ""),
    updatedAt: safeTrim(row.updated_at) || String(row.updated_at ?? ""),
  };
}

export type CioObjectivePickerRow = Pick<CioObjectiveRecord, "id" | "title" | "sequence" | "year">;

export async function fetchCioObjectives(): Promise<{
  data: CioObjectiveRecord[];
  error: Error | null;
}> {
  try {
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase
      .from("cio_objectives")
      .select(objectiveSelectColumns)
      .order("sequence", { ascending: true });
    if (error) return { data: [], error: new Error(error.message) };
    const rows = (data ?? []) as ObjectiveRow[];
    return { data: rows.map(objectiveFromRow), error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to load CIO objectives";
    return { data: [], error: new Error(message) };
  }
}

export async function fetchCioObjectiveById(id: string): Promise<{
  data: CioObjectiveRecord | null;
  error: Error | null;
}> {
  const oid = safeTrim(id);
  if (!oid) return { data: null, error: new Error("Missing objective id") };
  try {
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase
      .from("cio_objectives")
      .select(objectiveSelectColumns)
      .eq("id", oid)
      .maybeSingle();
    if (error) return { data: null, error: new Error(error.message) };
    if (!data) return { data: null, error: null };
    return { data: objectiveFromRow(data as ObjectiveRow), error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to load objective";
    return { data: null, error: new Error(message) };
  }
}

export async function fetchCioObjectivePickerList(): Promise<{
  data: CioObjectivePickerRow[];
  error: Error | null;
}> {
  const res = await fetchCioObjectives();
  if (res.error) return { data: [], error: res.error };
  return {
    data: res.data.map((o) => ({
      id: o.id,
      title: o.title,
      sequence: o.sequence,
      year: o.year,
    })),
    error: null,
  };
}

function objectiveToInsertRow(fields: CioObjectiveFormFields & { sequence: number }) {
  const period = safeTrim(fields.period);
  const description = safeTrim(fields.description);
  const portfolioId = safeTrim(fields.portfolioId);
  return {
    title: safeTrim(fields.title),
    portfolio_id: portfolioId || null,
    owner: safeTrim(fields.owner) || null,
    status: normalizeCioObjectiveStatus(fields.status),
    year: Number.isFinite(fields.year) ? Math.round(fields.year) : new Date().getFullYear(),
    sequence: Number.isFinite(fields.sequence) ? fields.sequence : 0,
    period: period || null,
    description: description || null,
  };
}

function objectiveToUpdateRow(fields: CioObjectiveFormFields & { sequence: number }) {
  return {
    ...objectiveToInsertRow(fields),
    updated_at: new Date().toISOString(),
  };
}

export async function insertCioObjective(
  fields: CioObjectiveFormFields,
): Promise<{ data: CioObjectiveRecord | null; error: Error | null }> {
  const title = safeTrim(fields.title);
  if (!title) return { data: null, error: new Error("Title is required.") };
  if (!safeTrim(fields.portfolioId)) {
    return { data: null, error: new Error("Portfolio is required.") };
  }
  try {
    const supabase = getSupabaseBrowserClient();
    const { data: seqRow, error: seqErr } = await supabase
      .from("cio_objectives")
      .select("sequence")
      .order("sequence", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (seqErr) return { data: null, error: new Error(seqErr.message) };
    const maxSeq = Number(seqRow?.sequence);
    const nextSeq = Number.isFinite(maxSeq) ? Math.round(maxSeq) + 1 : 0;

    const { data, error } = await supabase
      .from("cio_objectives")
      .insert(objectiveToInsertRow({ ...fields, sequence: nextSeq }))
      .select(objectiveSelectColumns)
      .single();
    if (error) return { data: null, error: new Error(error.message) };
    if (!data) return { data: null, error: new Error("No row returned") };
    return { data: objectiveFromRow(data as ObjectiveRow), error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to save objective";
    return { data: null, error: new Error(message) };
  }
}

export async function updateCioObjective(
  id: string,
  fields: CioObjectiveFormFields,
  sequence: number,
): Promise<{ data: CioObjectiveRecord | null; error: Error | null }> {
  const oid = safeTrim(id);
  if (!oid) return { data: null, error: new Error("Missing objective id") };
  const title = safeTrim(fields.title);
  if (!title) return { data: null, error: new Error("Title is required.") };
  if (!safeTrim(fields.portfolioId)) {
    return { data: null, error: new Error("Portfolio is required.") };
  }
  const seq = Number.isFinite(sequence) ? Math.round(sequence) : 0;
  try {
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase
      .from("cio_objectives")
      .update(objectiveToUpdateRow({ ...fields, sequence: seq }))
      .eq("id", oid)
      .select(objectiveSelectColumns)
      .single();
    if (error) return { data: null, error: new Error(error.message) };
    if (!data) return { data: null, error: new Error("No row returned") };
    return { data: objectiveFromRow(data as ObjectiveRow), error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to update objective";
    return { data: null, error: new Error(message) };
  }
}

export async function saveCioObjectiveWithOkrLinks(
  mode: { kind: "create" } | { kind: "edit"; id: string; sequence: number },
  fields: CioObjectiveFormFields,
  selectedOkrIds: string[],
): Promise<{ data: CioObjectiveRecord | null; error: Error | null }> {
  if (mode.kind === "create") {
    const ins = await insertCioObjective(fields);
    if (ins.error || !ins.data) return ins;
    const link = await applyOkrObjectiveAssignment(ins.data.id, selectedOkrIds);
    if (link.error) {
      const supabase = getSupabaseBrowserClient();
      await supabase.from("cio_objectives").delete().eq("id", ins.data.id);
      return { data: null, error: link.error };
    }
    return ins;
  }

  const upd = await updateCioObjective(mode.id, fields, mode.sequence);
  if (upd.error || !upd.data) return upd;
  const link = await applyOkrObjectiveAssignment(mode.id, selectedOkrIds);
  if (link.error) return { data: null, error: link.error };
  return upd;
}
