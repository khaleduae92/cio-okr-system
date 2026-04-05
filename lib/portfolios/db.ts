import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { safeTrim } from "@/lib/projects/string-safe";
import {
  PORTFOLIO_RECORD_STATUS_OPTIONS,
  type PortfolioRecord,
  type PortfolioRecordStatus,
} from "@/lib/portfolios/types";

export type PortfolioRow = {
  id: string;
  name: string;
  owner: string | null;
  status: string | null;
  description: string | null;
  created_at: string;
  updated_at: string;
};

function normalizePortfolioStatus(value: unknown): PortfolioRecordStatus {
  const s = safeTrim(value);
  const hit = PORTFOLIO_RECORD_STATUS_OPTIONS.find((o) => o.toLowerCase() === s.toLowerCase());
  return hit ?? "Active";
}

function portfolioFromRow(row: PortfolioRow): PortfolioRecord {
  return {
    id: safeTrim(row.id) || String(row.id),
    name: safeTrim(row.name),
    owner: safeTrim(row.owner ?? ""),
    status: normalizePortfolioStatus(row.status),
    description: safeTrim(row.description ?? ""),
    createdAt: safeTrim(row.created_at) || String(row.created_at ?? ""),
    updatedAt: safeTrim(row.updated_at) || String(row.updated_at ?? ""),
  };
}

const portfolioSelectColumns = "id,name,owner,status,description,created_at,updated_at";

/** Insert/update payload: no `business_unit` — DB default or existing row value applies. */
export function portfolioToInsert(fields: Omit<PortfolioRecord, "id" | "createdAt" | "updatedAt">) {
  return {
    name: safeTrim(fields.name),
    owner: safeTrim(fields.owner) || null,
    status: normalizePortfolioStatus(fields.status),
    description: safeTrim(fields.description) || null,
  };
}

export function portfolioToUpdatePatch(
  fields: Omit<PortfolioRecord, "id" | "createdAt" | "updatedAt">,
) {
  return {
    ...portfolioToInsert(fields),
    updated_at: new Date().toISOString(),
  };
}

export async function fetchPortfolioById(id: string): Promise<{
  data: PortfolioRecord | null;
  error: Error | null;
}> {
  const pid = safeTrim(id);
  if (!pid) return { data: null, error: new Error("Missing portfolio id") };
  try {
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase
      .from("portfolios")
      .select(portfolioSelectColumns)
      .eq("id", pid)
      .maybeSingle();
    if (error) return { data: null, error: new Error(error.message) };
    if (!data) return { data: null, error: null };
    return { data: portfolioFromRow(data as PortfolioRow), error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to load portfolio";
    return { data: null, error: new Error(message) };
  }
}

export async function fetchPortfolios(): Promise<{ data: PortfolioRecord[]; error: Error | null }> {
  try {
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase
      .from("portfolios")
      .select(portfolioSelectColumns)
      .order("created_at", { ascending: false });

    if (error) return { data: [], error: new Error(error.message) };
    const rows = (data ?? []) as PortfolioRow[];
    return { data: rows.map(portfolioFromRow), error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to load portfolios";
    return { data: [], error: new Error(message) };
  }
}

export async function insertPortfolio(
  fields: Omit<PortfolioRecord, "id" | "createdAt" | "updatedAt">,
): Promise<{ data: PortfolioRecord | null; error: Error | null }> {
  try {
    const supabase = getSupabaseBrowserClient();
    const row = portfolioToInsert(fields);
    const { data, error } = await supabase
      .from("portfolios")
      .insert(row)
      .select(portfolioSelectColumns)
      .single();

    if (error) return { data: null, error: new Error(error.message) };
    if (!data) return { data: null, error: new Error("No row returned") };
    return { data: portfolioFromRow(data as PortfolioRow), error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to save portfolio";
    return { data: null, error: new Error(message) };
  }
}

export async function updatePortfolio(
  id: string,
  fields: Omit<PortfolioRecord, "id" | "createdAt" | "updatedAt">,
): Promise<{ data: PortfolioRecord | null; error: Error | null }> {
  try {
    const supabase = getSupabaseBrowserClient();
    const patch = portfolioToUpdatePatch(fields);
    const { data, error } = await supabase
      .from("portfolios")
      .update(patch)
      .eq("id", id)
      .select(portfolioSelectColumns)
      .single();

    if (error) return { data: null, error: new Error(error.message) };
    if (!data) return { data: null, error: new Error("No row returned") };
    return { data: portfolioFromRow(data as PortfolioRow), error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to update portfolio";
    return { data: null, error: new Error(message) };
  }
}

export async function deletePortfolio(portfolioId: string): Promise<{ error: Error | null }> {
  const id = safeTrim(portfolioId);
  if (!id) {
    return { error: new Error("Missing portfolio id") };
  }
  try {
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase
      .from("portfolios")
      .delete()
      .eq("id", id)
      .select("id")
      .maybeSingle();

    console.log("[portfolios] Supabase delete raw response", JSON.stringify({ data, error }, null, 2));

    if (error) {
      console.error("[portfolios] Supabase delete error object", error);
      return {
        error: new Error(
          [error.message, error.details, error.hint].filter(Boolean).join(" — ") || "Delete failed",
        ),
      };
    }

    if (data == null) {
      console.warn(
        "[portfolios] Delete returned no row (0 affected). Often RLS, wrong id, or row already removed.",
        { id },
      );
      return {
        error: new Error(
          "Could not delete this portfolio. No row was removed — check Supabase RLS delete policy for your role, or refresh and try again.",
        ),
      };
    }

    console.log("[portfolios] Delete confirmed for id", data);
    return { error: null };
  } catch (e) {
    console.error("[portfolios] deletePortfolio exception", e);
    const message = e instanceof Error ? e.message : "Failed to delete portfolio";
    return { error: new Error(message) };
  }
}
