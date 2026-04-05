"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { CioObjectivePickerRow } from "@/lib/cio-objectives/db";
import type { PortfolioRecord } from "@/lib/portfolios/types";
import {
  fetchOkrById,
  insertOkr,
  suggestOkrOwnerFromProjects,
  updateOkr,
  type OkrLinkInput,
} from "@/lib/okrs/db";
import { OKR_RECORD_STATUS_OPTIONS, type OkrRecord } from "@/lib/okrs/types";
import { formatEntityLabel } from "@/lib/projects/display";
import { safeTrim } from "@/lib/projects/string-safe";
import type { Project } from "@/lib/projects/types";

const inputClass =
  "mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-slate-300";

type LinkRow = { projectId: string; weight: string };

export type OkrFormModalProps = {
  onClose: () => void;
  editingId: string | null;
  onSaved: () => void;
  projects: Project[];
  portfolios: PortfolioRecord[];
  objectives: CioObjectivePickerRow[];
};

function emptyLink(): LinkRow {
  return { projectId: "", weight: "" };
}

export function OkrFormModal({
  onClose,
  editingId,
  onSaved,
  projects,
  portfolios,
  objectives,
}: OkrFormModalProps) {
  const [name, setName] = useState("");
  const [objectiveId, setObjectiveId] = useState("");
  const [period, setPeriod] = useState("");
  const [manualOwner, setManualOwner] = useState("");
  const [status, setStatus] = useState<OkrRecord["status"]>("Active");
  const [linkRows, setLinkRows] = useState<LinkRow[]>(() => [emptyLink()]);
  const [ownerFromPortfolios, setOwnerFromPortfolios] = useState(true);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loadingEdit, setLoadingEdit] = useState(() => Boolean(editingId));

  const projectById = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects],
  );
  const portfolioById = useMemo(
    () => new Map(portfolios.map((p) => [p.id, p])),
    [portfolios],
  );

  const linkedProjectIds = useMemo(
    () => linkRows.map((r) => safeTrim(r.projectId)).filter(Boolean),
    [linkRows],
  );

  const derivedOwner = useMemo(
    () => suggestOkrOwnerFromProjects(linkedProjectIds, projectById, portfolioById),
    [linkedProjectIds, projectById, portfolioById],
  );

  const displayOwner = ownerFromPortfolios ? derivedOwner : manualOwner;

  const closeModal = useCallback(() => {
    onClose();
    setSubmitError(null);
  }, [onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeModal();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeModal]);

  useEffect(() => {
    if (editingId) return;
    if (objectives.length === 0) {
      setObjectiveId("");
      return;
    }
    setObjectiveId((prev) => {
      if (objectives.length === 0) return "";
      const firstId = objectives[0]?.id ?? "";
      return prev && objectives.some((o) => o.id === prev) ? prev : firstId;
    });
  }, [editingId, objectives]);

  useEffect(() => {
    if (!editingId) return;
    let cancelled = false;
    void (async () => {
      const { data, error } = await fetchOkrById(editingId);
      if (cancelled) return;
      setLoadingEdit(false);
      if (error || !data) {
        setSubmitError(error?.message ?? "Could not load OKR.");
        return;
      }
      setName(data.okr.name);
      setObjectiveId(data.okr.objectiveId);
      setPeriod(data.okr.period);
      setManualOwner(data.okr.owner);
      setStatus(data.okr.status);
      setOwnerFromPortfolios(false);
      setLinkRows(
        data.links.length > 0
          ? data.links.map((l) => ({ projectId: l.projectId, weight: String(l.weight) }))
          : [emptyLink()],
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [editingId]);

  const usedProjectIds = useMemo(
    () => new Set(linkRows.map((r) => safeTrim(r.projectId)).filter(Boolean)),
    [linkRows],
  );

  function addLinkRow() {
    setLinkRows((rows) => [...rows, emptyLink()]);
  }

  function removeLinkRow(index: number) {
    setLinkRows((rows) => rows.filter((_, i) => i !== index));
  }

  function distributeWeightsEvenly() {
    const withIndices = linkRows
      .map((r, i) => ({ i, id: safeTrim(r.projectId) }))
      .filter((x) => x.id);
    const n = withIndices.length;
    if (n === 0) return;
    const each = Math.round((100 / n) * 10) / 10;
    setLinkRows((rows) => {
      const next = [...rows];
      let sum = 0;
      withIndices.forEach((x, idx) => {
        const isLast = idx === n - 1;
        const w = isLast ? Math.round((100 - sum) * 10) / 10 : each;
        if (!isLast) sum += w;
        next[x.i] = { ...next[x.i], weight: String(w) };
      });
      return next;
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting || loadingEdit) return;
    setSubmitError(null);
    const n = safeTrim(name);
    if (!n) {
      setSubmitError("OKR name is required.");
      return;
    }
    const oid = safeTrim(objectiveId);
    if (!oid) {
      setSubmitError("CIO Objective is required.");
      return;
    }
    const linksParsed: OkrLinkInput[] = linkRows
      .map((r) => ({
        projectId: safeTrim(r.projectId),
        weight: Number(r.weight),
      }))
      .filter((r) => r.projectId && Number.isFinite(r.weight));
    if (linksParsed.some((r) => r.weight < 0 || r.weight > 100)) {
      setSubmitError("Each weight must be between 0 and 100.");
      return;
    }
    if (linksParsed.length > 0) {
      const total = linksParsed.reduce((s, r) => s + r.weight, 0);
      if (Math.abs(total - 100) > 0.02) {
        setSubmitError(
          `Weights must total 100% (currently ${Math.round(total * 10) / 10}%). Use “Distribute evenly” or adjust manually.`,
        );
        return;
      }
    }

    const ownerValue = ownerFromPortfolios ? safeTrim(derivedOwner) : safeTrim(manualOwner);

    const fields = {
      objectiveId: oid,
      name: n,
      period: safeTrim(period),
      owner: ownerValue,
      status,
    };

    setSubmitting(true);
    const result = editingId
      ? await updateOkr(editingId, fields, linksParsed)
      : await insertOkr(fields, linksParsed);
    setSubmitting(false);
    if (result.error) {
      setSubmitError(result.error.message);
      return;
    }
    onSaved();
    closeModal();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-4 backdrop-blur-[2px] sm:items-center"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeModal();
      }}
    >
      <div
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="okr-modal-title"
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id="okr-modal-title" className="text-lg font-semibold text-slate-900">
            {editingId ? "Edit OKR" : "Add OKR"}
          </h2>
          <button
            type="button"
            onClick={closeModal}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close"
          >
            <span aria-hidden>×</span>
          </button>
        </div>

        {loadingEdit ? (
          <p className="mt-6 text-sm text-slate-500">Loading…</p>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-5">
            {submitError ? (
              <div
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
                role="alert"
              >
                {submitError}
              </div>
            ) : null}

            <div>
              <label htmlFor="okr-name" className="block text-xs font-medium text-slate-600">
                OKR name <span className="text-red-600">*</span>
              </label>
              <input
                id="okr-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={inputClass}
                placeholder="Objective statement"
              />
            </div>

            <div>
              <label htmlFor="okr-objective" className="block text-xs font-medium text-slate-600">
                CIO Objective <span className="text-red-600">*</span>
              </label>
              <select
                id="okr-objective"
                value={objectiveId}
                onChange={(e) => setObjectiveId(e.target.value)}
                className={inputClass}
                disabled={objectives.length === 0}
                required
              >
                {objectives.length === 0 ? (
                  <option value="">No objectives — add one in Supabase or run migrations</option>
                ) : (
                  objectives.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.sequence}. {o.title}
                      {o.year ? ` (${o.year})` : ""}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="okr-period" className="block text-xs font-medium text-slate-600">
                  Period
                </label>
                <input
                  id="okr-period"
                  value={period}
                  onChange={(e) => setPeriod(e.target.value)}
                  className={inputClass}
                  placeholder="e.g. Q1 2026"
                />
              </div>
              <div>
                <label htmlFor="okr-status" className="block text-xs font-medium text-slate-600">
                  Status
                </label>
                <select
                  id="okr-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as OkrRecord["status"])}
                  className={inputClass}
                >
                  {OKR_RECORD_STATUS_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="okr-owner" className="block text-xs font-medium text-slate-600">
                  Owner
                </label>
                <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600">
                  <input
                    type="checkbox"
                    checked={ownerFromPortfolios}
                    onChange={(e) => {
                      const on = e.target.checked;
                      if (!on) setManualOwner(displayOwner);
                      setOwnerFromPortfolios(on);
                    }}
                    className="rounded border-slate-300"
                  />
                  Auto from linked portfolio owners
                </label>
              </div>
              <input
                id="okr-owner"
                value={displayOwner}
                onChange={(e) => {
                  setOwnerFromPortfolios(false);
                  setManualOwner(e.target.value);
                }}
                className={inputClass}
                placeholder="Executive owner"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                When auto is on, the most common portfolio owner among linked projects is suggested;
                you can override anytime.
              </p>
            </div>

            <div className="rounded-xl border border-slate-100 bg-slate-50/40 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Linked projects & weights
                </h3>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={distributeWeightsEvenly}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
                  >
                    Distribute 100% evenly
                  </button>
                  <button
                    type="button"
                    onClick={addLinkRow}
                    className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                  >
                    Add project
                  </button>
                </div>
              </div>
              <p className="mb-3 text-[11px] text-slate-500">
                If you link projects, weights must sum to exactly 100% for roll-up progress.
              </p>
              <div className="space-y-3">
                {linkRows.length === 0 ? (
                  <p className="text-xs text-slate-500">No links yet — add a project or save without links.</p>
                ) : null}
                {linkRows.map((row, index) => (
                  <div
                    key={`${index}-${row.projectId}`}
                    className="flex flex-wrap items-end gap-2 rounded-lg border border-slate-200 bg-white p-3"
                  >
                    <div className="min-w-[180px] flex-1">
                      <label className="mb-1 block text-[10px] font-medium uppercase text-slate-500">
                        Project
                      </label>
                      <select
                        value={row.projectId}
                        onChange={(e) => {
                          const v = e.target.value;
                          setLinkRows((rows) =>
                            rows.map((r, i) => (i === index ? { ...r, projectId: v } : r)),
                          );
                        }}
                        className={inputClass}
                      >
                        <option value="">Select…</option>
                        {projects.map((p) => {
                          const id = p.id;
                          const taken = usedProjectIds.has(id) && row.projectId !== id;
                          if (taken) return null;
                          return (
                            <option key={id} value={id}>
                              {formatEntityLabel(p.name) || p.name}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                    <div className="w-24">
                      <label className="mb-1 block text-[10px] font-medium uppercase text-slate-500">
                        Weight %
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.1}
                        value={row.weight}
                        onChange={(e) =>
                          setLinkRows((rows) =>
                            rows.map((r, i) => (i === index ? { ...r, weight: e.target.value } : r)),
                          )
                        }
                        className={inputClass}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => removeLinkRow(index)}
                      className="mb-0.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold text-red-700 ring-1 ring-red-200 hover:bg-red-50"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={closeModal}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-800 shadow-sm hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-md hover:bg-slate-800 disabled:opacity-50"
              >
                {submitting ? "Saving…" : editingId ? "Save changes" : "Add OKR"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
