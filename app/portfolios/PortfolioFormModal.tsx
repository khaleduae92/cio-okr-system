"use client";

import { useCallback, useEffect, useState } from "react";
import { insertPortfolio, updatePortfolio } from "@/lib/portfolios/db";
import { safeTrim } from "@/lib/projects/string-safe";
import {
  PORTFOLIO_RECORD_STATUS_OPTIONS,
  type PortfolioRecord,
} from "@/lib/portfolios/types";

const inputClass =
  "mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-slate-300";

export type PortfolioFormModalProps = {
  open: boolean;
  onClose: () => void;
  resetKey: number;
  editingId: string | null;
  initial: PortfolioRecord | null;
  onSaved: (saved: PortfolioRecord) => void;
};

function emptyForm(): Omit<PortfolioRecord, "id" | "createdAt" | "updatedAt"> {
  return {
    name: "",
    owner: "",
    status: "Active",
    description: "",
  };
}

export function PortfolioFormModal({
  open,
  onClose,
  resetKey,
  editingId,
  initial,
  onSaved,
}: PortfolioFormModalProps) {
  const [form, setForm] = useState<Omit<PortfolioRecord, "id" | "createdAt" | "updatedAt">>(
    emptyForm(),
  );
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingId && initial && initial.id === editingId) {
      setForm({
        name: initial.name,
        owner: initial.owner,
        status: initial.status,
        description: initial.description,
      });
    } else if (!editingId) {
      setForm(emptyForm());
    }
    setSubmitError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-seed on open / resetKey only
  }, [open, resetKey]);

  const closeModal = useCallback(() => {
    onClose();
    setSubmitError(null);
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeModal();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, closeModal]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitError(null);
    const name = safeTrim(form.name);
    if (!name) {
      setSubmitError("Please enter a portfolio name — this field is required.");
      return;
    }
    const owner = safeTrim(form.owner);
    if (!owner) {
      setSubmitError("Please enter an owner — this field is required.");
      return;
    }
    const payload: Omit<PortfolioRecord, "id" | "createdAt" | "updatedAt"> = {
      name,
      owner,
      status: form.status,
      description: safeTrim(form.description),
    };

    setSubmitting(true);
    const isEdit = editingId != null;
    const result = isEdit
      ? await updatePortfolio(editingId, payload)
      : await insertPortfolio(payload);
    setSubmitting(false);

    if (result.error) {
      setSubmitError(result.error.message);
      return;
    }
    if (result.data) onSaved(result.data);
    closeModal();
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-4 backdrop-blur-[2px] sm:items-center"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeModal();
      }}
    >
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="portfolio-modal-title"
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id="portfolio-modal-title" className="text-lg font-semibold text-slate-900">
            {editingId ? "Edit portfolio" : "Add portfolio"}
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
            <label htmlFor="pf-name" className="block text-xs font-medium text-slate-600">
              Portfolio name <span className="text-red-600">*</span>
            </label>
            <input
              id="pf-name"
              type="text"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              className={inputClass}
              placeholder="e.g. Data & Analytics"
              autoComplete="off"
            />
          </div>

          <div>
            <label htmlFor="pf-owner" className="block text-xs font-medium text-slate-600">
              Owner <span className="text-red-600">*</span>
            </label>
            <input
              id="pf-owner"
              type="text"
              value={form.owner}
              onChange={(e) => setForm((f) => ({ ...f, owner: e.target.value }))}
              className={inputClass}
              placeholder="Executive or lead name"
              autoComplete="name"
            />
          </div>

          <div>
            <label htmlFor="pf-status" className="block text-xs font-medium text-slate-600">
              Status
            </label>
            <select
              id="pf-status"
              value={form.status}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  status: e.target.value as PortfolioRecord["status"],
                }))
              }
              className={inputClass}
            >
              {PORTFOLIO_RECORD_STATUS_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="pf-desc" className="block text-xs font-medium text-slate-600">
              Description
            </label>
            <textarea
              id="pf-desc"
              rows={4}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              className={`${inputClass} resize-y`}
              placeholder="Scope, outcomes, or governance notes (optional)."
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={closeModal}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-md transition hover:bg-slate-800 disabled:opacity-50"
            >
              {submitting ? "Saving…" : editingId ? "Save changes" : "Add portfolio"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
