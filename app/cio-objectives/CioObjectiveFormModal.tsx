"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { saveCioObjectiveWithOkrLinks } from "@/lib/cio-objectives/db";
import {
  CIO_OBJECTIVE_STATUS_OPTIONS,
  type CioObjectiveFormFields,
  type CioObjectiveRecord,
  type CioObjectiveStatus,
} from "@/lib/cio-objectives/types";
import type { OkrPickerRow } from "@/lib/okrs/db";
import { fetchPortfolios } from "@/lib/portfolios/db";
import type { PortfolioRecord } from "@/lib/portfolios/types";
import { formatEntityLabel, formatPersonLabel } from "@/lib/projects/display";
import { safeTrim } from "@/lib/projects/string-safe";

const inputClass =
  "mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-slate-300";

const readOnlyBoxClass =
  "mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800";

export type CioObjectiveFormModalProps = {
  onClose: () => void;
  editing: CioObjectiveRecord | null;
  onSaved: () => void;
  okrOptions: OkrPickerRow[];
  objectiveTitleById: Map<string, string>;
};

function defaultFormYear() {
  return new Date().getFullYear();
}

export function CioObjectiveFormModal({
  onClose,
  editing,
  onSaved,
  okrOptions,
  objectiveTitleById,
}: CioObjectiveFormModalProps) {
  const [title, setTitle] = useState(() => editing?.title ?? "");
  const [portfolioId, setPortfolioId] = useState(() => editing?.portfolioId ?? "");
  const [status, setStatus] = useState<CioObjectiveStatus>(() => editing?.status ?? "Active");
  const [year, setYear] = useState(() => editing?.year ?? defaultFormYear());
  const [period, setPeriod] = useState(() => editing?.period ?? "");
  const [description, setDescription] = useState(() => editing?.description ?? "");
  const [selectedOkrIds, setSelectedOkrIds] = useState<Set<string>>(() => {
    if (!editing) return new Set();
    return new Set(
      okrOptions.filter((o) => safeTrim(o.objectiveId) === editing.id).map((o) => o.id),
    );
  });
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [portfolios, setPortfolios] = useState<PortfolioRecord[]>([]);
  const [portfoliosLoading, setPortfoliosLoading] = useState(true);
  const [portfoliosError, setPortfoliosError] = useState<string | null>(null);

  const isEdit = Boolean(editing);

  useEffect(() => {
    let cancelled = false;
    setPortfoliosLoading(true);
    setPortfoliosError(null);
    void (async () => {
      const res = await fetchPortfolios();
      if (cancelled) return;
      setPortfoliosLoading(false);
      if (res.error) {
        setPortfoliosError(res.error.message);
        setPortfolios([]);
        return;
      }
      setPortfolios(res.data);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const sortedPortfolios = useMemo(() => {
    return [...portfolios].sort((a, b) =>
      safeTrim(a.name).localeCompare(safeTrim(b.name), undefined, { sensitivity: "base" }),
    );
  }, [portfolios]);

  const selectedPortfolio = useMemo(
    () => sortedPortfolios.find((p) => p.id === portfolioId),
    [sortedPortfolios, portfolioId],
  );

  const derivedOwner = safeTrim(selectedPortfolio?.owner ?? "");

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

  const sortedOkrs = useMemo(() => {
    return [...okrOptions].sort((a, b) =>
      (a.name || "").localeCompare(b.name || "", undefined, { sensitivity: "base" }),
    );
  }, [okrOptions]);

  function toggleOkr(id: string) {
    setSelectedOkrIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitError(null);
    const t = safeTrim(title);
    if (!t) {
      setSubmitError("Objective title is required.");
      return;
    }
    const y = Number(year);
    if (!Number.isFinite(y)) {
      setSubmitError("Year must be a valid number.");
      return;
    }
    const pid = safeTrim(portfolioId);
    if (!pid) {
      setSubmitError("Portfolio is required.");
      return;
    }

    const fields: CioObjectiveFormFields = {
      title: t,
      portfolioId: pid,
      owner: derivedOwner,
      status,
      year: Math.round(y),
      period: safeTrim(period),
      description: safeTrim(description),
    };

    const selected = [...selectedOkrIds];

    setSubmitting(true);
    const result = editing
      ? await saveCioObjectiveWithOkrLinks(
          { kind: "edit", id: editing.id, sequence: editing.sequence },
          fields,
          selected,
        )
      : await saveCioObjectiveWithOkrLinks({ kind: "create" }, fields, selected);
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
        aria-labelledby="cio-obj-modal-title"
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id="cio-obj-modal-title" className="text-lg font-semibold text-slate-900">
            {isEdit ? "Edit CIO Objective" : "Add CIO Objective"}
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
            <label htmlFor="cio-obj-title" className="block text-xs font-medium text-slate-600">
              Objective title <span className="text-red-600">*</span>
            </label>
            <input
              id="cio-obj-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={inputClass}
              placeholder="Strategic outcome"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="cio-obj-portfolio" className="block text-xs font-medium text-slate-600">
                Portfolio <span className="text-red-600">*</span>
              </label>
              {portfoliosError ? (
                <p className="mt-1 text-xs text-red-600" role="alert">
                  {portfoliosError}
                </p>
              ) : null}
              <select
                id="cio-obj-portfolio"
                required
                value={portfolioId}
                onChange={(e) => setPortfolioId(e.target.value)}
                disabled={portfoliosLoading || sortedPortfolios.length === 0}
                className={inputClass}
              >
                <option value="">
                  {portfoliosLoading ? "Loading portfolios…" : "Select portfolio"}
                </option>
                {sortedPortfolios.map((p) => (
                  <option key={p.id} value={p.id}>
                    {formatEntityLabel(p.name) || p.name}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[10px] text-slate-500">
                Objective owner matches the portfolio director (registry).
              </p>
            </div>
            <div>
              <span className="block text-xs font-medium text-slate-600">Owner (director)</span>
              <div
                id="cio-obj-owner-readonly"
                className={readOnlyBoxClass}
                aria-live="polite"
              >
                {portfolioId
                  ? formatPersonLabel(derivedOwner) || derivedOwner || "—"
                  : "Select a portfolio"}
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="cio-obj-status" className="block text-xs font-medium text-slate-600">
              Status
            </label>
            <select
              id="cio-obj-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as CioObjectiveStatus)}
              className={inputClass}
            >
              {CIO_OBJECTIVE_STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="cio-obj-year" className="block text-xs font-medium text-slate-600">
                Year
              </label>
              <input
                id="cio-obj-year"
                type="number"
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="cio-obj-period" className="block text-xs font-medium text-slate-600">
                Period <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <input
                id="cio-obj-period"
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
                className={inputClass}
                placeholder="e.g. FY26, H1"
              />
            </div>
          </div>

          <div>
            <label htmlFor="cio-obj-desc" className="block text-xs font-medium text-slate-600">
              Description <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <textarea
              id="cio-obj-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              className={`${inputClass} resize-y`}
              placeholder="Context for leadership…"
            />
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50/40 p-4">
            <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Linked OKRs
            </h3>
            <p className="mt-1 text-[11px] text-slate-500">
              Each OKR belongs to one objective. Selecting an OKR here moves it from its current
              objective when you save.
            </p>
            <div className="mt-3 max-h-52 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2">
              {sortedOkrs.length === 0 ? (
                <p className="px-2 py-3 text-xs text-slate-500">No OKRs in the registry yet.</p>
              ) : (
                sortedOkrs.map((o) => {
                  const otherTitle = objectiveTitleById.get(safeTrim(o.objectiveId)) || "—";
                  const onThis = editing && safeTrim(o.objectiveId) === editing.id;
                  return (
                    <label
                      key={o.id}
                      className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5 rounded border-slate-300"
                        checked={selectedOkrIds.has(o.id)}
                        onChange={() => toggleOkr(o.id)}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-slate-900">
                          {formatEntityLabel(o.name) || o.name || "Untitled"}
                        </span>
                        <span className="mt-0.5 block text-[10px] text-slate-500">
                          {onThis ? "Currently on this objective" : `Now: ${otherTitle}`}
                          {safeTrim(o.period) ? ` · ${o.period}` : ""}
                        </span>
                      </span>
                    </label>
                  );
                })
              )}
            </div>
          </div>

          <p className="text-[11px] text-slate-500">
            Progress is always calculated from linked OKR roll-ups — it is not edited here.
          </p>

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
              disabled={
                submitting ||
                portfoliosLoading ||
                Boolean(portfoliosError) ||
                sortedPortfolios.length === 0
              }
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-md hover:bg-slate-800 disabled:opacity-50"
            >
              {submitting ? "Saving…" : isEdit ? "Save changes" : "Add objective"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
