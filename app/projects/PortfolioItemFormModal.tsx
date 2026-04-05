"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { fetchActiveOkrsForProjectForm } from "@/lib/okrs/db";
import { fetchPortfolios } from "@/lib/portfolios/db";
import type { PortfolioRecord } from "@/lib/portfolios/types";
import {
  insertProject,
  normalizeLinkedOkrIdsForDb,
  projectToInsert,
  updateProject,
} from "@/lib/projects/db";
import { formatEntityLabel, formatStatusLabel } from "@/lib/projects/display";
import {
  emptyPortfolioItemForm,
  orderedDeliveryStatusSelectOptions,
  PORTFOLIO_ITEM_FORM_PRIORITY_OPTIONS,
  projectToPortfolioItemForm,
  validatePortfolioItemForm,
  type PortfolioItemForm,
} from "@/lib/projects/portfolio-item-form";
import { safeTrim } from "@/lib/projects/string-safe";
import type { PortfolioItemType, Project, ProjectStage } from "@/lib/projects/types";
import { BAU_STAGE_OPTIONS, PORTFOLIO_ITEM_TYPES, PROJECT_STAGES } from "@/lib/projects/types";

function FormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-100 bg-slate-50/40 p-4">
      <h3 className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
        {title}
      </h3>
      <div className="space-y-4">{children}</div>
    </div>
  );
}

export type PortfolioItemFormModalProps = {
  open: boolean;
  onClose: () => void;
  /** Increment whenever the modal opens so the form re-seeds from `initialProject`. */
  resetKey: number;
  /** `null` when adding a new item. */
  editingProjectId: string | null;
  /** Row used to prefill when editing; ignored when adding. */
  initialProject: Project | null;
  onSaved: (saved: Project) => void;
};

export function PortfolioItemFormModal({
  open,
  onClose,
  resetKey,
  editingProjectId,
  initialProject,
  onSaved,
}: PortfolioItemFormModalProps) {
  const [form, setForm] = useState<PortfolioItemForm>(emptyPortfolioItemForm);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [registryPortfolios, setRegistryPortfolios] = useState<PortfolioRecord[]>([]);
  const [portfoliosLoadError, setPortfoliosLoadError] = useState<string | null>(null);
  const [activeOkrs, setActiveOkrs] = useState<{ id: string; name: string }[]>([]);
  const [activeOkrsLoading, setActiveOkrsLoading] = useState(false);
  const [activeOkrsError, setActiveOkrsError] = useState<string | null>(null);
  const legacyPortfolioLinkedRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    if (editingProjectId && initialProject && initialProject.id === editingProjectId) {
      setForm(projectToPortfolioItemForm(initialProject));
    } else if (!editingProjectId) {
      setForm(emptyPortfolioItemForm());
    }
    setSubmitError(null);
    // Re-seed only when the dialog opens or `resetKey` bumps; avoid resetting while typing when the parent re-renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: read latest `initialProject` / `editingProjectId` on open
  }, [open, resetKey]);

  useEffect(() => {
    legacyPortfolioLinkedRef.current = false;
  }, [resetKey]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      setPortfoliosLoadError(null);
      const { data, error } = await fetchPortfolios();
      if (cancelled) return;
      if (error) setPortfoliosLoadError(error.message);
      else setRegistryPortfolios(data);
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      setActiveOkrsLoading(true);
      setActiveOkrsError(null);
      const { data, error } = await fetchActiveOkrsForProjectForm();
      if (cancelled) return;
      setActiveOkrsLoading(false);
      if (error) {
        setActiveOkrsError(error.message);
        setActiveOkrs([]);
      } else {
        setActiveOkrs(data);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, resetKey]);

  useEffect(() => {
    if (!open || !editingProjectId || !initialProject || legacyPortfolioLinkedRef.current) return;
    if (safeTrim(initialProject.portfolioId)) {
      legacyPortfolioLinkedRef.current = true;
      return;
    }
    const legacy = safeTrim(initialProject.deliveryPortfolio);
    if (!legacy || registryPortfolios.length === 0) return;
    const hit = registryPortfolios.find(
      (p) => safeTrim(p.name).toLowerCase() === legacy.toLowerCase(),
    );
    if (hit) {
      setForm((f) => ({
        ...f,
        portfolioId: hit.id,
        deliveryPortfolio: hit.name,
      }));
    }
    legacyPortfolioLinkedRef.current = true;
  }, [open, editingProjectId, initialProject, registryPortfolios]);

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

  const stageSelectOptions = useMemo((): ProjectStage[] => {
    if (form.itemType === "BAU") {
      const set = new Set<string>([...BAU_STAGE_OPTIONS]);
      if (form.stage) set.add(form.stage);
      return [...set] as ProjectStage[];
    }
    return [...PROJECT_STAGES];
  }, [form.itemType, form.stage]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitError(null);
    const validationError = validatePortfolioItemForm(form);
    if (validationError) {
      setSubmitError(validationError);
      return;
    }
    const { okrLinkChoice, ...base } = form;

    const okrLinked = okrLinkChoice === "yes";
    const linkedOkrIds = okrLinked ? normalizeLinkedOkrIdsForDb(base.linkedOkrIds) : [];

    const ns = safeTrim(base.northStarAlignment).toLowerCase();
    const northStarAlignment: Project["northStarAlignment"] =
      ns === "yes" || ns === "no" ? ns : "";

    const payload: Omit<Project, "id"> = {
      ...base,
      name: safeTrim(base.name),
      businessUnit: safeTrim(base.businessUnit),
      portfolioId: safeTrim(base.portfolioId),
      deliveryPortfolio: safeTrim(base.deliveryPortfolio),
      owner: safeTrim(base.owner),
      startDate: safeTrim(base.startDate),
      targetEndDate: base.itemType === "BAU" ? "" : safeTrim(base.targetEndDate),
      status: safeTrim(base.status),
      priority: safeTrim(base.priority),
      linkedOkrIds,
      okrLinked,
      northStarAlignment,
      progressPercent: Math.min(100, Math.max(0, Math.round(Number(base.progressPercent) || 0))),
      budget: Number.isFinite(Number(base.budget)) ? Math.max(0, Number(base.budget)) : 0,
    };

    const isEditMode = editingProjectId != null;
    const updateId = safeTrim(editingProjectId ?? "");
    if (isEditMode && !updateId) {
      setSubmitError("Unable to update item: missing record id");
      return;
    }

    const dbRowPreview = projectToInsert(payload);
    console.log("[portfolio] form submit — domain payload", payload);
    console.log("[portfolio] exact Supabase payload (before insert/update)", JSON.stringify(dbRowPreview, null, 2));

    setSubmitting(true);
    const result = isEditMode ? await updateProject(updateId, payload) : await insertProject(payload);
    setSubmitting(false);
    if (result.error) {
      const msg =
        result.error.message ||
        "Something went wrong while saving. Check the browser console for details.";
      setSubmitError(msg);
      console.error("[portfolio] save failed (UI)", result.error);
      return;
    }
    const saved = result.data;
    if (saved) onSaved(saved);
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
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="project-modal-title"
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id="project-modal-title" className="text-lg font-semibold text-slate-900">
            {editingProjectId ? "Edit item" : "Add portfolio item"}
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
          {submitError && (
            <div
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
              role="alert"
            >
              {submitError}
            </div>
          )}

          <FormSection title="Basics">
            <div>
              <label htmlFor="p-item-type" className="block text-xs font-medium text-slate-600">
                Type <span className="text-red-600">*</span>
              </label>
              <select
                id="p-item-type"
                required
                value={form.itemType}
                onChange={(e) => {
                  const t = e.target.value as PortfolioItemType;
                  setForm((f) => {
                    let next: PortfolioItemForm = { ...f, itemType: t };
                    if (t === "BAU") {
                      next = { ...next, targetEndDate: "" };
                      if (!(BAU_STAGE_OPTIONS as readonly string[]).includes(f.stage)) {
                        next = { ...next, stage: "Planning" };
                      }
                    }
                    return next;
                  });
                }}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-slate-300"
              >
                {PORTFOLIO_ITEM_TYPES.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="p-name" className="block text-xs font-medium text-slate-600">
                Item name <span className="text-red-600">*</span>
              </label>
              <input
                id="p-name"
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-slate-300"
              />
            </div>
          </FormSection>

          <FormSection title="Structure">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="p-bu" className="block text-xs font-medium text-slate-600">
                  Business unit <span className="text-red-600">*</span>
                </label>
                <input
                  id="p-bu"
                  name="businessUnit"
                  required
                  autoComplete="off"
                  value={form.businessUnit}
                  onChange={(e) => setForm((f) => ({ ...f, businessUnit: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-slate-300"
                />
              </div>
              <div>
                <label htmlFor="p-portfolio" className="block text-xs font-medium text-slate-600">
                  Portfolio <span className="text-red-600">*</span>
                </label>
                <select
                  id="p-portfolio"
                  name="portfolioId"
                  value={form.portfolioId}
                  onChange={(e) => {
                    const id = e.target.value;
                    const rec = registryPortfolios.find((p) => p.id === id);
                    setForm((f) => ({
                      ...f,
                      portfolioId: id,
                      deliveryPortfolio: rec ? rec.name : "",
                    }));
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-slate-300"
                >
                  <option value="">Select portfolio…</option>
                  {[...registryPortfolios]
                    .sort((a, b) =>
                      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
                    )
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {formatEntityLabel(p.name)}
                      </option>
                    ))}
                </select>
                {portfoliosLoadError ? (
                  <p className="mt-1 text-[11px] text-red-600">
                    Could not load portfolios ({portfoliosLoadError}).
                  </p>
                ) : registryPortfolios.length === 0 ? (
                  <p className="mt-1 text-[11px] text-slate-500">
                    No portfolios in the registry yet.{" "}
                    <Link href="/portfolios" className="font-semibold text-slate-700 underline-offset-2 hover:underline">
                      Add a portfolio
                    </Link>{" "}
                    first.
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] text-slate-500">
                    Linked to the Portfolios module; delivery portfolio text is filled automatically for
                    reporting compatibility.
                  </p>
                )}
              </div>
            </div>
            <div>
              <label htmlFor="p-owner" className="block text-xs font-medium text-slate-600">
                PM name
              </label>
              <input
                id="p-owner"
                value={form.owner}
                onChange={(e) => setForm((f) => ({ ...f, owner: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-slate-300"
              />
            </div>
          </FormSection>

          <FormSection title="Execution">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="p-stage" className="block text-xs font-medium text-slate-600">
                  Stage
                </label>
                <select
                  id="p-stage"
                  value={form.stage}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, stage: e.target.value as ProjectStage }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-slate-300"
                >
                  {stageSelectOptions.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                {form.itemType === "BAU" ? (
                  <p className="mt-1 text-[11px] text-slate-500">Shortlist for BAU work.</p>
                ) : null}
              </div>
              <div>
                <label htmlFor="p-progress" className="block text-xs font-medium text-slate-600">
                  Progress %
                </label>
                <input
                  id="p-progress"
                  type="number"
                  min={0}
                  max={100}
                  value={form.progressPercent}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, progressPercent: Number(e.target.value) || 0 }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-slate-300"
                />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="p-status" className="block text-xs font-medium text-slate-600">
                  Status
                </label>
                <select
                  id="p-status"
                  value={form.status}
                  onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-slate-300"
                >
                  {orderedDeliveryStatusSelectOptions(form.status).map((s) => (
                    <option key={s} value={s}>
                      {formatStatusLabel(s)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="p-priority" className="block text-xs font-medium text-slate-600">
                  Priority
                </label>
                <select
                  id="p-priority"
                  value={form.priority}
                  onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-slate-300"
                >
                  {PORTFOLIO_ITEM_FORM_PRIORITY_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </FormSection>

          <FormSection title="Timeline">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="p-start" className="block text-xs font-medium text-slate-600">
                  Start date
                </label>
                <input
                  id="p-start"
                  type="date"
                  value={form.startDate}
                  onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-slate-300"
                />
              </div>
              {form.itemType === "Project" ? (
                <div>
                  <label htmlFor="p-end" className="block text-xs font-medium text-slate-600">
                    Target end date <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="p-end"
                    type="date"
                    required
                    value={form.targetEndDate}
                    onChange={(e) => setForm((f) => ({ ...f, targetEndDate: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-slate-300"
                  />
                </div>
              ) : (
                <div className="flex items-end pb-2">
                  <p className="text-xs text-slate-500">
                    Target end date is optional for BAU and hidden here.
                  </p>
                </div>
              )}
            </div>
          </FormSection>

          <FormSection title="Strategy">
            <fieldset className="space-y-2">
              <legend className="text-xs font-medium text-slate-600">Link to OKR?</legend>
              <div className="flex flex-wrap gap-4 pt-1">
                <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-800">
                  <input
                    type="radio"
                    name="okr-link"
                    checked={form.okrLinkChoice === "no"}
                    onChange={() =>
                      setForm((f) => ({
                        ...f,
                        okrLinkChoice: "no",
                        linkedOkrIds: [],
                      }))
                    }
                    className="h-4 w-4 border-slate-300 text-slate-900 focus:ring-slate-300"
                  />
                  No
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-800">
                  <input
                    type="radio"
                    name="okr-link"
                    checked={form.okrLinkChoice === "yes"}
                    onChange={() => setForm((f) => ({ ...f, okrLinkChoice: "yes" }))}
                    className="h-4 w-4 border-slate-300 text-slate-900 focus:ring-slate-300"
                  />
                  Yes
                </label>
              </div>
            </fieldset>
            {form.okrLinkChoice === "yes" ? (
              <div>
                <p className="mb-2 text-xs font-medium text-slate-600">Select OKRs (Active only)</p>
                <div className="max-h-40 space-y-2 overflow-y-auto rounded-lg border border-slate-200 bg-white p-3">
                  {activeOkrsLoading ? (
                    <p className="text-xs text-slate-500">Loading OKRs from registry…</p>
                  ) : activeOkrsError ? (
                    <p className="text-xs text-red-700" role="alert">
                      {activeOkrsError}
                    </p>
                  ) : activeOkrs.length === 0 ? (
                    <p className="text-xs leading-relaxed text-slate-500">
                      No active OKRs yet. Create one on the{" "}
                      <Link href="/okrs" className="font-semibold text-slate-700 underline-offset-2 hover:underline">
                        OKRs
                      </Link>{" "}
                      page and set status to Active.
                    </p>
                  ) : (
                    activeOkrs.map((okr) => {
                      const checked = form.linkedOkrIds.includes(okr.id);
                      const label = formatEntityLabel(okr.name) || okr.name;
                      return (
                        <label
                          key={okr.id}
                          className="flex cursor-pointer items-start gap-2 text-sm text-slate-800"
                        >
                          <input
                            type="checkbox"
                            value={okr.id}
                            checked={checked}
                            onChange={() =>
                              setForm((f) => ({
                                ...f,
                                linkedOkrIds: checked
                                  ? f.linkedOkrIds.filter((x) => x !== okr.id)
                                  : [...f.linkedOkrIds, okr.id],
                              }))
                            }
                            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-300"
                          />
                          <span>{label}</span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            ) : null}
            <div>
              <label htmlFor="p-north-star" className="block text-xs font-medium text-slate-600">
                North Star alignment <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <select
                id="p-north-star"
                value={form.northStarAlignment}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    northStarAlignment: e.target.value as Project["northStarAlignment"],
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-slate-300"
              >
                <option value="">Not specified</option>
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
            </div>
          </FormSection>

          <FormSection title="Finance">
            <div>
              <label htmlFor="p-budget" className="block text-xs font-medium text-slate-600">
                Budget (AED)
              </label>
              <input
                id="p-budget"
                type="number"
                min={0}
                step={1000}
                value={form.budget || ""}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    budget: e.target.value === "" ? 0 : Number(e.target.value),
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-slate-300"
              />
            </div>
          </FormSection>

          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={closeModal}
              disabled={submitting}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? "Saving…" : editingProjectId ? "Save changes" : "Save item"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
