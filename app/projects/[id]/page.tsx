"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ExecutiveProgressInline } from "@/lib/executive/ExecutiveProgressInline";
import {
  deleteProjectUpdate,
  fetchPortfolioProgressPairs,
  fetchProjectById,
  fetchProjectProgressHistory,
  fetchProjectUpdates,
  insertProjectUpdate,
  patchProjectProgress,
  patchProjectStatus,
  updateProjectUpdate,
  type ProgressHistoryEntry,
} from "@/lib/projects/db";
import {
  executiveHeaderShellClass,
  formatEntityLabel,
  formatLastActivity,
  formatPersonLabel,
  formatStatusLabel,
  okrLinkBadgeClass,
  portfolioItemTypeBadgeClass,
  projectStatusMenuAccentClass,
} from "@/lib/projects/display";
import type {
  Project,
  ProjectExecutiveStatus,
  ProjectUpdate,
  ProjectUpdateType,
} from "@/lib/projects/types";
import { safeTrim } from "@/lib/projects/string-safe";
import {
  PROJECT_EXECUTIVE_STATUS_OPTIONS,
  PROJECT_UPDATE_TYPE_LABELS,
  PROJECT_UPDATE_WORKFLOW_TABS,
} from "@/lib/projects/types";
import {
  fetchOkrPickerList,
  fetchProjectOkrLinkSummaries,
  linkProjectToOkr,
  unlinkProjectFromOkr,
} from "@/lib/okrs/db";
import { okrStatusBadgeClass } from "@/lib/okrs/display";
import type { ProjectOkrLinkSummary } from "@/lib/okrs/types";
import { PortfolioItemFormModal } from "../PortfolioItemFormModal";

const currencyAed = new Intl.NumberFormat(undefined, {
  style: "currency",
  currency: "AED",
  maximumFractionDigits: 0,
});

function formatDate(iso: unknown) {
  const s = safeTrim(iso);
  if (!s) return "—";
  const d = new Date(s + "T12:00:00");
  return isNaN(d.getTime()) ? s : d.toLocaleDateString(undefined, { dateStyle: "long" });
}

function formatDateTime(iso: unknown) {
  const s = safeTrim(iso);
  if (!s) return "—";
  const d = new Date(s);
  return isNaN(d.getTime())
    ? "—"
    : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

const headerActionButtonClass =
  "inline-flex min-h-[2.75rem] w-full items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";

function progressFillClass(percent: number) {
  const p = Math.min(100, Math.max(0, percent));
  if (p < 35) return "bg-orange-500";
  if (p < 65) return "bg-amber-400";
  if (p < 85) return "bg-lime-500";
  return "bg-emerald-600";
}

function updateTypeStyles(t: ProjectUpdateType) {
  switch (t) {
    case "risk_blocker":
      return {
        badge: "bg-red-50 text-red-900 ring-red-600/25",
        stripe: "border-l-red-500",
        dot: "bg-red-500",
      };
    case "next_ahead":
      return {
        badge: "bg-violet-50 text-violet-900 ring-violet-500/30",
        stripe: "border-l-violet-500",
        dot: "bg-violet-500",
      };
    default:
      return {
        badge: "bg-blue-50 text-blue-900 ring-blue-500/25",
        stripe: "border-l-blue-500",
        dot: "bg-blue-500",
      };
  }
}

function updateEntryStyles(u: ProjectUpdate) {
  if (u.source === "system") {
    return {
      badge: "bg-slate-100 text-slate-700 ring-slate-300/50",
      stripe: "border-l-slate-400",
      dot: "bg-slate-400",
    };
  }
  return updateTypeStyles(u.type);
}

/** Uses the two newest rows in `project_progress_history` (delta = latest − previous). */
function ProgressMovementPanel({
  history,
  historyNote,
  fallbackCurrentPct,
}: {
  history: ProgressHistoryEntry[];
  historyNote: string | null;
  fallbackCurrentPct: number;
}) {
  const sorted = useMemo(
    () =>
      [...history].sort(
        (a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime(),
      ),
    [history],
  );

  const latestHist = sorted[0] ?? null;
  const previousHist = sorted[1] ?? null;
  const currentProgress = latestHist?.progress ?? fallbackCurrentPct;
  const previousProgress = previousHist?.progress ?? null;
  const delta =
    latestHist && previousHist ? latestHist.progress - previousHist.progress : null;

  const trendSummary = useMemo(() => {
    if (historyNote) return "";
    if (sorted.length === 0 || !previousHist) {
      return "Baseline set — no comparison yet.";
    }
    if (delta === null) return "";
    if (delta > 0) return `↑ +${delta}% vs last update`;
    if (delta < 0) return `↓ -${Math.abs(delta)}% vs last update`;
    return "No change";
  }, [historyNote, sorted.length, previousHist, delta]);

  const arrow =
    delta === null ? null : delta > 0 ? "↑" : delta < 0 ? "↓" : "→";
  const arrowColor =
    delta === null
      ? "text-slate-400"
      : delta > 0
        ? "text-emerald-600"
        : delta < 0
          ? "text-red-600"
          : "text-slate-500";

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-100 bg-slate-50/90 px-4 py-3">
        {historyNote ? (
          <p className="text-sm text-amber-800">{historyNote}</p>
        ) : (
          <p className="text-sm font-medium leading-snug text-slate-800">{trendSummary}</p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-100 bg-slate-50/80 px-4 py-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Current progress
          </p>
          <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900">{currentProgress}%</p>
          {latestHist ? (
            <p className="mt-1 text-xs text-slate-500">{formatDateTime(latestHist.recordedAt)}</p>
          ) : null}
        </div>
        <div className="rounded-2xl border border-slate-100 bg-slate-50/80 px-4 py-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Previous progress
          </p>
          <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900">
            {previousProgress !== null ? `${previousProgress}%` : "—"}
          </p>
          {previousHist ? (
            <p className="mt-1 text-xs text-slate-500">{formatDateTime(previousHist.recordedAt)}</p>
          ) : (
            <p className="mt-2 text-xs text-slate-500">No comparison yet</p>
          )}
        </div>
        <div className="rounded-2xl border border-slate-100 bg-slate-50/80 px-4 py-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Change since last update
          </p>
          {historyNote ? (
            <p className="mt-2 text-sm text-slate-500">—</p>
          ) : delta === null ? (
            <p className="mt-2 text-sm text-slate-500">No comparison yet</p>
          ) : delta === 0 ? (
            <p className="mt-2 text-2xl font-bold tabular-nums text-slate-500">No change</p>
          ) : (
            <div
              className={`mt-2 flex items-center gap-2 text-3xl font-bold tabular-nums ${arrowColor}`}
            >
              <span className="text-4xl leading-none" aria-hidden>
                {arrow}
              </span>
              <span>
                {delta > 0 ? "+" : ""}
                {delta}%
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function OverviewCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm">
      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{title}</h3>
      <div className="mt-2 text-sm text-slate-900">{children}</div>
    </div>
  );
}

const emptyUpdateForm = (): { message: string; nextSteps: string; risks: string } => ({
  message: "",
  nextSteps: "",
  risks: "",
});

export default function ProjectDetailPage() {
  const params = useParams();
  const id = typeof params.id === "string" ? params.id : "";

  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [progressHistory, setProgressHistory] = useState<ProgressHistoryEntry[]>([]);
  const [progressHistoryNote, setProgressHistoryNote] = useState<string | null>(null);

  const [updates, setUpdates] = useState<ProjectUpdate[]>([]);
  const [updatesLoading, setUpdatesLoading] = useState(true);
  const [updatesError, setUpdatesError] = useState<string | null>(null);
  const [updateTab, setUpdateTab] = useState<ProjectUpdateType>("general");
  const [updateForm, setUpdateForm] = useState(emptyUpdateForm);
  const [updateSubmitting, setUpdateSubmitting] = useState(false);
  const [updateFormError, setUpdateFormError] = useState<string | null>(null);
  const [editingUpdate, setEditingUpdate] = useState<{
    id: string;
    message: string;
    nextSteps: string;
    risks: string;
  } | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [deleteBusyId, setDeleteBusyId] = useState<string | null>(null);
  const [updateActionError, setUpdateActionError] = useState<string | null>(null);

  const [progressModalOpen, setProgressModalOpen] = useState(false);
  const [progressModalValue, setProgressModalValue] = useState(0);
  const [progressModalComment, setProgressModalComment] = useState("");
  const [progressModalError, setProgressModalError] = useState<string | null>(null);
  const [progressModalSaving, setProgressModalSaving] = useState(false);

  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [statusSaving, setStatusSaving] = useState(false);
  const [headerInlineError, setHeaderInlineError] = useState<string | null>(null);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editModalResetKey, setEditModalResetKey] = useState(0);
  const [riskPromptOpen, setRiskPromptOpen] = useState(false);
  const [riskPromptNote, setRiskPromptNote] = useState("");
  const [riskPromptSaving, setRiskPromptSaving] = useState(false);

  const [registryOkrLinks, setRegistryOkrLinks] = useState<ProjectOkrLinkSummary[]>([]);
  const [okrPickerOptions, setOkrPickerOptions] = useState<{ id: string; name: string; period: string }[]>(
    [],
  );
  const [okrRegistryLoading, setOkrRegistryLoading] = useState(false);
  const [okrRegistryError, setOkrRegistryError] = useState<string | null>(null);
  const [okrLinkActionError, setOkrLinkActionError] = useState<string | null>(null);
  const [okrLinkBusy, setOkrLinkBusy] = useState(false);
  const [okrUnlinkBusyId, setOkrUnlinkBusyId] = useState<string | null>(null);
  const [selectedOkrToLink, setSelectedOkrToLink] = useState("");
  const [progressCompare, setProgressCompare] = useState<{
    previous: number | null;
    hasPrior: boolean;
    whenNoComparison: "first_update" | "no_comparison_yet";
  }>({ previous: null, hasPrior: false, whenNoComparison: "first_update" });

  const [statusMenuGeom, setStatusMenuGeom] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);

  const updateComposerRef = useRef<HTMLDivElement>(null);
  const updateTextareaRef = useRef<HTMLTextAreaElement>(null);
  const statusMenuRef = useRef<HTMLDivElement>(null);
  const statusTriggerRef = useRef<HTMLButtonElement>(null);
  const statusDropdownRef = useRef<HTMLUListElement>(null);

  const focusUpdateComposer = useCallback(() => {
    updateComposerRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    window.setTimeout(() => {
      const el = updateTextareaRef.current;
      el?.focus({ preventScroll: true });
      el?.setSelectionRange(el.value.length, el.value.length);
    }, 200);
  }, []);

  useEffect(() => {
    if (!progressModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setProgressModalOpen(false);
        setProgressModalError(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [progressModalOpen]);

  useEffect(() => {
    if (!riskPromptOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !riskPromptSaving) {
        setRiskPromptOpen(false);
        setRiskPromptNote("");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [riskPromptOpen, riskPromptSaving]);

  const updateStatusMenuGeometry = useCallback(() => {
    const btn = statusTriggerRef.current;
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const rowApprox = 44;
    const listPad = 8;
    const estimatedH = PROJECT_EXECUTIVE_STATUS_OPTIONS.length * rowApprox + listPad;
    const gap = 6;
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const spaceBelow = vh - r.bottom - gap;
    const spaceAbove = r.top - gap;
    const openUp = estimatedH > spaceBelow && spaceAbove > spaceBelow;
    let top: number;
    if (openUp) {
      top = r.top - estimatedH - gap;
      if (top < 8) top = 8;
    } else {
      top = r.bottom + gap;
      if (top + estimatedH > vh - 8) top = Math.max(8, vh - 8 - estimatedH);
    }
    const width = Math.max(r.width, 200);
    let left = r.left;
    if (left + width > vw - 8) left = Math.max(8, vw - 8 - width);
    if (left < 8) left = 8;
    const maxHeight = Math.min(320, Math.max(120, vh - top - 8));
    setStatusMenuGeom({ top, left, width, maxHeight });
  }, []);

  useLayoutEffect(() => {
    if (!statusMenuOpen) {
      setStatusMenuGeom(null);
      return;
    }
    updateStatusMenuGeometry();
    window.addEventListener("scroll", updateStatusMenuGeometry, true);
    window.addEventListener("resize", updateStatusMenuGeometry);
    return () => {
      window.removeEventListener("scroll", updateStatusMenuGeometry, true);
      window.removeEventListener("resize", updateStatusMenuGeometry);
    };
  }, [statusMenuOpen, updateStatusMenuGeometry]);

  useEffect(() => {
    if (!statusMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (statusMenuRef.current?.contains(t)) return;
      if (statusDropdownRef.current?.contains(t)) return;
      setStatusMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [statusMenuOpen]);

  useEffect(() => {
    if (!statusMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setStatusMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [statusMenuOpen]);

  useEffect(() => {
    if (!id) {
      queueMicrotask(() => {
        setLoading(false);
        setUpdatesLoading(false);
        setRegistryOkrLinks([]);
        setOkrPickerOptions([]);
        setOkrRegistryLoading(false);
        setOkrRegistryError(null);
      });
      return;
    }
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      const pr = await fetchProjectById(id);
      if (cancelled) return;
      if (pr.error) setError(pr.error.message);
      else setProject(pr.data);
      setLoading(false);

      setUpdatesLoading(true);
      setUpdatesError(null);
      const ur = await fetchProjectUpdates(id);
      if (cancelled) return;
      if (ur.error) setUpdatesError(ur.error.message);
      else setUpdates(ur.data);
      setUpdatesLoading(false);

      const hr = await fetchProjectProgressHistory(id);
      if (cancelled) return;
      if (hr.error) {
        setProgressHistory([]);
        setProgressHistoryNote(hr.error.message);
      } else {
        setProgressHistory(hr.data);
        setProgressHistoryNote(null);
      }

      setOkrRegistryLoading(true);
      setOkrRegistryError(null);
      const [lr, pick] = await Promise.all([
        fetchProjectOkrLinkSummaries(id),
        fetchOkrPickerList(),
      ]);
      if (cancelled) return;
      setOkrRegistryLoading(false);
      if (lr.error) {
        setRegistryOkrLinks([]);
        setOkrRegistryError(lr.error.message);
      } else {
        setRegistryOkrLinks(lr.data);
        setOkrRegistryError(null);
      }
      if (pick.error) setOkrPickerOptions([]);
      else setOkrPickerOptions(pick.data);
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    if (!id) {
      setProgressCompare({
        previous: null,
        hasPrior: false,
        whenNoComparison: "first_update",
      });
      return;
    }
    let cancelled = false;
    void (async () => {
      const { data, error } = await fetchPortfolioProgressPairs([id]);
      if (cancelled) return;
      if (error) {
        setProgressCompare({
          previous: null,
          hasPrior: false,
          whenNoComparison: "first_update",
        });
        return;
      }
      const row = data[id];
      if (!row) {
        setProgressCompare({
          previous: null,
          hasPrior: false,
          whenNoComparison: "first_update",
        });
      } else if (row.previous === null) {
        setProgressCompare({
          previous: null,
          hasPrior: false,
          whenNoComparison: "no_comparison_yet",
        });
      } else {
        setProgressCompare({
          previous: row.previous,
          hasPrior: true,
          whenNoComparison: "first_update",
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, project?.progressPercent]);

  async function handleAddUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!id || !safeTrim(updateForm.message) || updateSubmitting) return;
    setUpdateFormError(null);
    setUpdateSubmitting(true);
    const extras =
      updateTab === "next_ahead"
        ? { nextSteps: "", risks: updateForm.risks }
        : { nextSteps: "", risks: "" };

    const { data, error: saveErr } = await insertProjectUpdate(
      id,
      updateForm.message,
      updateTab,
      "Manager",
      extras,
    );
    setUpdateSubmitting(false);
    if (saveErr) {
      setUpdateFormError(saveErr.message);
      return;
    }
    if (data) {
      setUpdates((prev) => [data, ...prev]);
      const pr = await fetchProjectById(id);
      if (pr.data) setProject(pr.data);
      const hr = await fetchProjectProgressHistory(id);
      if (!hr.error) setProgressHistory(hr.data);
      setUpdateForm(emptyUpdateForm());
    }
  }

  async function handleSaveEdit() {
    if (!id || !editingUpdate || editSaving) return;
    setEditError(null);
    setUpdateActionError(null);
    setEditSaving(true);
    const editedType = updates.find((u) => u.id === editingUpdate.id)?.type ?? "general";
    const extras =
      editedType === "next_ahead"
        ? { nextSteps: "", risks: editingUpdate.risks }
        : { nextSteps: editingUpdate.nextSteps, risks: editingUpdate.risks };

    const { data, error: saveErr } = await updateProjectUpdate(
      editingUpdate.id,
      id,
      editingUpdate.message,
      extras,
    );
    setEditSaving(false);
    if (saveErr) {
      setEditError(saveErr.message);
      return;
    }
    if (data) {
      setUpdates((prev) => prev.map((u) => (u.id === data.id ? data : u)));
      setEditingUpdate(null);
      const pr = await fetchProjectById(id);
      if (pr.data) setProject(pr.data);
    }
  }

  function openProgressModal() {
    if (!project) return;
    const p = Math.min(100, Math.max(0, project.progressPercent));
    setProgressModalValue(p);
    setProgressModalComment("");
    setProgressModalError(null);
    setProgressModalOpen(true);
  }

  function openEditProjectModal() {
    if (!project) return;
    setEditModalResetKey((k) => k + 1);
    setEditModalOpen(true);
  }

  async function handleSaveProgress(e: React.FormEvent) {
    e.preventDefault();
    if (!id || progressModalSaving) return;
    setProgressModalError(null);
    const next = Math.min(100, Math.max(0, Math.round(Number(progressModalValue) || 0)));
    setProgressModalSaving(true);
    const { data, error: patchErr } = await patchProjectProgress(id, next, progressModalComment);
    setProgressModalSaving(false);
    if (patchErr) {
      setProgressModalError(patchErr.message);
      return;
    }
    if (data) setProject(data);
    const ur = await fetchProjectUpdates(id);
    if (!ur.error) setUpdates(ur.data);
    const hr = await fetchProjectProgressHistory(id);
    if (!hr.error) {
      setProgressHistory(hr.data);
      setProgressHistoryNote(null);
    }
    setProgressModalOpen(false);
    setProgressModalComment("");
  }

  async function applyExecutiveStatus(next: ProjectExecutiveStatus) {
    if (!id || statusSaving) return;
    setStatusMenuOpen(false);
    setHeaderInlineError(null);
    setStatusSaving(true);
    const { data, error } = await patchProjectStatus(id, next);
    setStatusSaving(false);
    if (error) {
      setHeaderInlineError(error.message);
      return;
    }
    if (data) setProject(data);
    const ur = await fetchProjectUpdates(id);
    if (!ur.error) setUpdates(ur.data);
    const s = safeTrim(next).toLowerCase();
    if (s === "at risk" || s === "blocked") {
      setRiskPromptNote("");
      setRiskPromptOpen(true);
    }
  }

  function dismissRiskPrompt() {
    if (riskPromptSaving) return;
    setRiskPromptOpen(false);
    setRiskPromptNote("");
  }

  async function submitRiskContext(e: React.FormEvent) {
    e.preventDefault();
    if (!id || riskPromptSaving) return;
    const text = safeTrim(riskPromptNote);
    if (!text) {
      dismissRiskPrompt();
      return;
    }
    setRiskPromptSaving(true);
    setUpdateActionError(null);
    const { data, error } = await insertProjectUpdate(id, text, "risk_blocker");
    setRiskPromptSaving(false);
    if (error) {
      setUpdateActionError(error.message);
      return;
    }
    if (data) setUpdates((prev) => [data, ...prev]);
    dismissRiskPrompt();
    const pr = await fetchProjectById(id);
    if (pr.data) setProject(pr.data);
  }

  async function handleDeleteUpdate(updateId: string) {
    if (!id || deleteBusyId) return;
    if (!window.confirm("Delete this update? This cannot be undone.")) return;
    setUpdateActionError(null);
    setDeleteBusyId(updateId);
    const { error: delErr } = await deleteProjectUpdate(updateId, id);
    setDeleteBusyId(null);
    if (delErr) {
      setUpdateActionError(delErr.message);
      return;
    }
    setUpdates((prev) => prev.filter((u) => u.id !== updateId));
    setEditingUpdate((e) => (e?.id === updateId ? null : e));
    const pr = await fetchProjectById(id);
    if (pr.data) setProject(pr.data);
  }

  const pct = project ? Math.min(100, Math.max(0, project.progressPercent)) : 0;

  const sortedUpdates = useMemo(
    () =>
      [...updates].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      ),
    [updates],
  );

  async function refreshRegistryOkrs() {
    if (!id) return;
    const lr = await fetchProjectOkrLinkSummaries(id);
    if (lr.error) {
      setOkrRegistryError(lr.error.message);
      setRegistryOkrLinks([]);
      return;
    }
    setOkrRegistryError(null);
    setRegistryOkrLinks(lr.data);
  }

  async function handleLinkProjectToOkr() {
    if (!id || !selectedOkrToLink || okrLinkBusy) return;
    setOkrLinkActionError(null);
    setOkrLinkBusy(true);
    const { error } = await linkProjectToOkr(id, selectedOkrToLink);
    setOkrLinkBusy(false);
    if (error) {
      setOkrLinkActionError(error.message);
      return;
    }
    setSelectedOkrToLink("");
    await refreshRegistryOkrs();
  }

  async function handleUnlinkOkr(okrId: string) {
    if (!id || okrUnlinkBusyId) return;
    if (!window.confirm("Remove this project from that OKR? Weights on the OKR will rebalance.")) {
      return;
    }
    setOkrLinkActionError(null);
    setOkrUnlinkBusyId(okrId);
    const { error } = await unlinkProjectFromOkr(id, okrId);
    setOkrUnlinkBusyId(null);
    if (error) {
      setOkrLinkActionError(error.message);
      return;
    }
    await refreshRegistryOkrs();
  }

  const linkableOkrOptions = useMemo(() => {
    const linked = new Set(registryOkrLinks.map((r) => r.okrId));
    return okrPickerOptions.filter((o) => !linked.has(o.id));
  }, [okrPickerOptions, registryOkrLinks]);

  const registryOkrLinked = registryOkrLinks.length > 0;

  const lastActivityLine = project
    ? formatLastActivity(project.lastUpdatedAt || project.createdAt)
    : "—";

  const execShell = project ? executiveHeaderShellClass(project.status) : null;

  return (
    <main className="min-h-full bg-gradient-to-b from-slate-100 via-slate-50 to-white pb-16 pt-6 md:pt-8">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <Link
          href="/projects"
          className="text-sm font-medium text-slate-500 transition hover:text-slate-800"
        >
          ← Projects
        </Link>

        {loading && (
          <div className="mt-10 rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
            <p className="text-sm text-slate-500">Loading…</p>
          </div>
        )}

        {!loading && error && (
          <div className="mt-6 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        )}

        {!loading && !error && !project && id && (
          <div className="mt-10 rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
            <p className="text-sm font-medium text-slate-700">Item not found.</p>
            <Link
              href="/projects"
              className="mt-4 inline-block text-sm font-semibold text-slate-600 underline-offset-2 hover:underline"
            >
              Back to portfolio
            </Link>
          </div>
        )}

        {!loading && !error && project && execShell ? (
          <>
            <PortfolioItemFormModal
              open={editModalOpen}
              onClose={() => setEditModalOpen(false)}
              resetKey={editModalResetKey}
              editingProjectId={project.id}
              initialProject={project}
              onSaved={(saved) => setProject(saved)}
            />
            <header
              className={`relative mt-8 rounded-3xl border shadow-md shadow-slate-900/5 ${execShell.card}`}
            >
              <div
                className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl"
                aria-hidden
              >
                <div
                  className={`absolute inset-x-0 top-0 h-36 bg-gradient-to-b ${execShell.wash}`}
                />
              </div>
              <div className="relative px-6 pb-8 pt-6 md:px-10 md:pb-10 md:pt-8">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-white/80 px-2.5 py-1 text-xs font-medium text-slate-700 ring-1 ring-slate-200/90 backdrop-blur-sm">
                    {project.stage}
                  </span>
                  <span className={portfolioItemTypeBadgeClass(project.itemType)}>{project.itemType}</span>
                </div>
                {headerInlineError ? (
                  <p className="mt-2 text-xs text-red-600" role="alert">
                    {headerInlineError}
                  </p>
                ) : null}

                <div className="mt-6">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Executive view
                    </p>
                    <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900 md:text-4xl">
                      {project.name}
                    </h1>
                    <p className="mt-2 text-sm text-slate-600">
                      {project.deliveryPortfolio ? (
                        <>
                          <span className="font-medium text-slate-700">Portfolio</span>
                          {": "}
                          {formatEntityLabel(project.deliveryPortfolio)}
                        </>
                      ) : (
                        <span className="text-slate-500">Portfolio not linked</span>
                      )}
                      {project.businessUnit
                        ? ` · ${formatEntityLabel(project.businessUnit)}`
                        : ""}
                    </p>
                  </div>
                </div>

                <div className="mt-8">
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <p className="text-xs font-medium text-slate-500">Progress</p>
                      <p className="mt-1 text-3xl font-bold tabular-nums text-slate-900 md:text-4xl">
                        {pct}
                        <span className="text-xl font-semibold text-slate-500 md:text-2xl">%</span>
                      </p>
                    </div>
                    <div className="flex w-full min-w-0 flex-col gap-3 sm:w-auto sm:max-w-5xl sm:items-end">
                      <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-2">
                        <button
                          type="button"
                          onClick={openEditProjectModal}
                          className={headerActionButtonClass}
                        >
                          Edit Project
                        </button>
                        <div className="relative z-10 min-w-0" ref={statusMenuRef}>
                          <button
                            ref={statusTriggerRef}
                            type="button"
                            disabled={statusSaving}
                            onClick={() => {
                              setHeaderInlineError(null);
                              setStatusMenuOpen((o) => !o);
                            }}
                            className={headerActionButtonClass}
                            aria-expanded={statusMenuOpen}
                            aria-haspopup="listbox"
                            aria-controls="project-status-menu"
                            aria-label="Change delivery status"
                          >
                            <span className="flex w-full min-w-0 items-center justify-between gap-3 text-left">
                              <span className="shrink-0 text-slate-700">Change status</span>
                              <span className="flex min-w-0 items-center gap-2">
                                <span className="truncate text-slate-900">
                                  {project.status
                                    ? formatStatusLabel(project.status)
                                    : "Choose…"}
                                </span>
                                <span className="shrink-0 text-slate-400" aria-hidden>
                                  ▾
                                </span>
                              </span>
                            </span>
                          </button>
                        </div>
                        <button type="button" onClick={openProgressModal} className={headerActionButtonClass}>
                          Update Progress
                        </button>
                      </div>
                      {statusMenuOpen && statusMenuGeom && typeof document !== "undefined"
                        ? createPortal(
                            <ul
                              ref={statusDropdownRef}
                              id="project-status-menu"
                              role="listbox"
                              className="fixed z-[200] overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl shadow-slate-900/15"
                              style={{
                                top: statusMenuGeom.top,
                                left: statusMenuGeom.left,
                                width: statusMenuGeom.width,
                                maxHeight: statusMenuGeom.maxHeight,
                              }}
                            >
                              {PROJECT_EXECUTIVE_STATUS_OPTIONS.map((opt) => (
                                <li key={opt} role="none">
                                  <button
                                    type="button"
                                    role="option"
                                    className={`w-full border-l-[3px] py-2.5 pl-3 pr-3 text-left text-sm font-medium text-slate-800 hover:bg-slate-50 ${projectStatusMenuAccentClass(opt)}`}
                                    onClick={() => void applyExecutiveStatus(opt)}
                                  >
                                    {formatStatusLabel(opt)}
                                  </button>
                                </li>
                              ))}
                            </ul>,
                            document.body,
                          )
                        : null}
                      <div className="text-left sm:text-right">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          Last update
                        </p>
                        <p className="mt-0.5 text-sm font-medium tabular-nums text-slate-800">
                          {lastActivityLine}
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="mt-4 h-4 w-full overflow-hidden rounded-full bg-slate-100/90 md:h-5">
                    <div
                      className={`h-full rounded-full transition-all ${progressFillClass(pct)}`}
                      style={{ width: `${pct}%` }}
                      role="progressbar"
                      aria-valuenow={pct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    />
                  </div>
                  <div className="mt-3 rounded-xl border border-white/40 bg-white/50 px-3 py-2 backdrop-blur-sm md:px-4">
                    <ExecutiveProgressInline
                      current={pct}
                      delta={
                        progressCompare.hasPrior && progressCompare.previous !== null
                          ? Math.round((pct - progressCompare.previous) * 10) / 10
                          : null
                      }
                      hasPriorForDelta={progressCompare.hasPrior}
                      whenNoComparison={progressCompare.whenNoComparison}
                      layout="stacked"
                    />
                  </div>
                </div>
              </div>
            </header>

            <div className="mt-10 grid gap-8 lg:grid-cols-3">
              <div className="space-y-8 lg:col-span-2">
                <section className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm md:p-8">
                  <h2 className="text-lg font-semibold text-slate-900">Progress movement</h2>
                  <p className="mt-1 text-sm text-slate-600">
                    Compares your last two saved progress values. Use{" "}
                    <span className="font-medium text-slate-800">Update Progress</span> whenever the
                    % changes (or to record a checkpoint).
                  </p>
                  <div className="mt-6">
                    <ProgressMovementPanel
                      history={progressHistory}
                      historyNote={progressHistoryNote}
                      fallbackCurrentPct={pct}
                    />
                  </div>
                </section>

                <section
                  ref={updateComposerRef}
                  className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 md:px-6">
                    <div>
                      <h2 className="text-lg font-semibold text-slate-900">Updates</h2>
                      <p className="text-xs text-slate-500">
                        One timeline — pick a tab so each entry stays focused and easy to scan.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={focusUpdateComposer}
                      className="shrink-0 text-xs font-semibold text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline"
                    >
                      Add entry
                    </button>
                  </div>

                  <div
                    className="border-b border-slate-200 bg-slate-50/60 px-3 pt-3 md:px-5"
                    role="tablist"
                    aria-label="Update category"
                  >
                    <div className="flex flex-wrap gap-1.5 pb-0">
                      {PROJECT_UPDATE_WORKFLOW_TABS.map((tab) => {
                        const active = updateTab === tab.type;
                        return (
                          <button
                            key={tab.type}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => {
                              setUpdateTab(tab.type);
                              setUpdateFormError(null);
                              setUpdateForm((f) => ({
                                message: f.message,
                                nextSteps: "",
                                risks: tab.type === "next_ahead" ? f.risks : "",
                              }));
                            }}
                            className={`rounded-t-xl px-3 py-2.5 text-left text-sm font-semibold transition md:px-4 ${
                              active
                                ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200 ring-b-0"
                                : "text-slate-600 hover:bg-white/60 hover:text-slate-900"
                            }`}
                          >
                            {tab.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="border-b border-slate-100 bg-white px-5 py-5 md:px-6">
                    {PROJECT_UPDATE_WORKFLOW_TABS.filter((t) => t.type === updateTab).map((tab) => (
                      <p key={tab.type} className="mb-4 text-xs leading-relaxed text-slate-600">
                        {tab.description}
                      </p>
                    ))}
                    <form onSubmit={handleAddUpdate} className="flex flex-col gap-4">
                      {updateFormError && (
                        <div
                          className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
                          role="alert"
                        >
                          {updateFormError}
                        </div>
                      )}
                      <div>
                        {updateTab === "next_ahead" ? (
                          <label
                            htmlFor="upd-message-active"
                            className="mb-1.5 block text-[11px] font-medium text-slate-600"
                          >
                            Look ahead
                          </label>
                        ) : updateTab === "risk_blocker" ? (
                          <label
                            htmlFor="upd-message-active"
                            className="mb-1.5 block text-[11px] font-medium text-slate-600"
                          >
                            Risk, blocker, or mitigation
                          </label>
                        ) : (
                          <label htmlFor="upd-message-active" className="sr-only">
                            Update for {PROJECT_UPDATE_TYPE_LABELS[updateTab]}
                          </label>
                        )}
                        <textarea
                          ref={updateTextareaRef}
                          id="upd-message-active"
                          rows={updateTab === "next_ahead" ? 5 : 4}
                          required
                          value={updateForm.message}
                          onChange={(e) =>
                            setUpdateForm((f) => ({ ...f, message: e.target.value }))
                          }
                          placeholder={
                            updateTab === "risk_blocker"
                              ? "Describe the risk, dependency, blocker, or what you’re doing about it…"
                              : updateTab === "next_ahead"
                                ? "Upcoming focus, next steps, decisions, and key dates…"
                                : "Status, milestones, and general notes…"
                          }
                          className="min-h-[7.5rem] w-full resize-y rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm leading-relaxed text-slate-900 shadow-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-300"
                        />
                      </div>
                      {updateTab === "next_ahead" ? (
                        <div>
                          <label
                            htmlFor="upd-risks"
                            className="mb-1.5 block text-[11px] font-medium text-slate-600"
                          >
                            Risks <span className="font-normal text-slate-400">(optional)</span>
                          </label>
                          <textarea
                            id="upd-risks"
                            rows={2}
                            value={updateForm.risks}
                            onChange={(e) =>
                              setUpdateForm((f) => ({ ...f, risks: e.target.value }))
                            }
                            placeholder="Only if something could affect the plan above…"
                            className="w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-300"
                          />
                        </div>
                      ) : null}
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={updateSubmitting}
                          className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-50"
                        >
                          {updateSubmitting ? "Posting…" : "Post update"}
                        </button>
                      </div>
                    </form>
                  </div>

                  {updatesError && (
                    <div className="mx-5 mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 md:mx-6">
                      {updatesError}
                    </div>
                  )}

                  <div className="px-5 py-6 md:px-6">
                    {updateActionError && (
                      <div
                        className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
                        role="alert"
                      >
                        {updateActionError}
                      </div>
                    )}
                    <p className="mb-4 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Timeline
                    </p>
                    {updatesLoading ? (
                      <p className="text-sm text-slate-500">Loading updates…</p>
                    ) : sortedUpdates.length === 0 ? (
                      <p className="text-sm text-slate-500">No updates yet. Add the first entry above.</p>
                    ) : (
                      <div className="relative">
                        <div
                          className="absolute bottom-6 left-[11px] top-3 w-px bg-slate-200"
                          aria-hidden
                        />
                        <ul className="relative space-y-0">
                          {sortedUpdates.map((u) => {
                            const st = updateEntryStyles(u);
                            const isSystem = u.source === "system";
                            return (
                              <li key={u.id} className="relative pb-10 pl-8 last:pb-0">
                                <span
                                  className={`absolute left-0 top-3 h-3 w-3 rounded-full border-2 border-white shadow-sm ${st.dot}`}
                                  aria-hidden
                                />
                                <article
                                  className={`rounded-xl border border-slate-100 bg-white p-4 shadow-sm ${st.stripe} border-l-4 ${isSystem ? "bg-slate-50/40" : ""}`}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span
                                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${st.badge}`}
                                      >
                                        {isSystem ? "Activity" : PROJECT_UPDATE_TYPE_LABELS[u.type]}
                                      </span>
                                      {isSystem ? (
                                        <span className="inline-flex rounded-full bg-slate-200/70 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-600">
                                          System
                                        </span>
                                      ) : null}
                                    </div>
                                    <time
                                      className="text-xs font-medium tabular-nums text-slate-500"
                                      dateTime={u.createdAt}
                                    >
                                      {formatDateTime(u.createdAt)}
                                    </time>
                                  </div>
                                  {editingUpdate?.id === u.id ? (
                                    <div className="mt-3 space-y-3">
                                      {editError && (
                                        <p className="text-xs text-red-600" role="alert">
                                          {editError}
                                        </p>
                                      )}
                                      {u.type === "next_ahead" ? (
                                        <label className="block text-[11px] font-medium text-slate-600">
                                          Look ahead
                                          <textarea
                                            value={editingUpdate.message}
                                            onChange={(e) =>
                                              setEditingUpdate((cur) =>
                                                cur ? { ...cur, message: e.target.value } : cur,
                                              )
                                            }
                                            rows={5}
                                            className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-slate-300"
                                            aria-label="Edit look ahead"
                                          />
                                        </label>
                                      ) : u.type === "risk_blocker" ? (
                                        <label className="block text-[11px] font-medium text-slate-600">
                                          Risk, blocker, or mitigation
                                          <textarea
                                            value={editingUpdate.message}
                                            onChange={(e) =>
                                              setEditingUpdate((cur) =>
                                                cur ? { ...cur, message: e.target.value } : cur,
                                              )
                                            }
                                            rows={4}
                                            className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-slate-300"
                                            aria-label="Edit risk or blocker"
                                          />
                                        </label>
                                      ) : (
                                        <textarea
                                          value={editingUpdate.message}
                                          onChange={(e) =>
                                            setEditingUpdate((cur) =>
                                              cur ? { ...cur, message: e.target.value } : cur,
                                            )
                                          }
                                          rows={4}
                                          className="w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-slate-300"
                                          aria-label="Edit update"
                                        />
                                      )}
                                      {u.type === "next_ahead" ? (
                                        <label className="block text-[11px] font-medium text-slate-600">
                                          Risks{" "}
                                          <span className="font-normal text-slate-400">(optional)</span>
                                          <textarea
                                            value={editingUpdate.risks}
                                            onChange={(e) =>
                                              setEditingUpdate((cur) =>
                                                cur ? { ...cur, risks: e.target.value } : cur,
                                              )
                                            }
                                            rows={2}
                                            placeholder="Only if something could affect the plan…"
                                            className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-slate-300"
                                            aria-label="Edit risks"
                                          />
                                        </label>
                                      ) : null}
                                      <div className="flex flex-wrap justify-end gap-2">
                                        <button
                                          type="button"
                                          disabled={editSaving}
                                          onClick={() => {
                                            setEditingUpdate(null);
                                            setEditError(null);
                                          }}
                                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                                        >
                                          Cancel
                                        </button>
                                        <button
                                          type="button"
                                          disabled={editSaving || !safeTrim(editingUpdate.message)}
                                          onClick={() => void handleSaveEdit()}
                                          className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                                        >
                                          {editSaving ? "Saving…" : "Save"}
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <>
                                      <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                                        {u.message || "—"}
                                      </p>
                                      {safeTrim(u.nextSteps) ? (
                                        <p className="mt-2 whitespace-pre-wrap border-l-2 border-slate-200 pl-3 text-sm leading-relaxed text-slate-600">
                                          {safeTrim(u.nextSteps)}
                                        </p>
                                      ) : null}
                                      {safeTrim(u.risks) ? (
                                        <p className="mt-2 text-sm leading-relaxed text-slate-700">
                                          <span className="font-medium text-slate-900">Risks — </span>
                                          <span className="whitespace-pre-wrap">{safeTrim(u.risks)}</span>
                                        </p>
                                      ) : null}
                                      <p className="mt-3 text-xs text-slate-600">
                                        {isSystem ? (
                                          <span className="font-medium text-slate-600">
                                            Automated log
                                          </span>
                                        ) : (
                                          <>
                                            <span className="font-semibold text-slate-900">
                                              {u.authorName
                                                ? formatPersonLabel(u.authorName)
                                                : "—"}
                                            </span>
                                            <span className="text-slate-400"> · </span>
                                            <span>{u.authorRole}</span>
                                          </>
                                        )}
                                      </p>
                                      {!isSystem ? (
                                        <div className="mt-3 flex gap-4 text-xs font-semibold">
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setUpdateActionError(null);
                                              setEditError(null);
                                              setUpdateTab(u.type);
                                              const mergedMessage =
                                                u.type === "next_ahead" && safeTrim(u.nextSteps)
                                                  ? [safeTrim(u.message), safeTrim(u.nextSteps)]
                                                      .filter(Boolean)
                                                      .join("\n\n")
                                                  : u.message;
                                              setEditingUpdate({
                                                id: u.id,
                                                message: mergedMessage,
                                                nextSteps:
                                                  u.type === "next_ahead" ? "" : u.nextSteps,
                                                risks: u.risks,
                                              });
                                            }}
                                            className="text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline"
                                          >
                                            Edit
                                          </button>
                                          <button
                                            type="button"
                                            disabled={deleteBusyId !== null}
                                            onClick={() => void handleDeleteUpdate(u.id)}
                                            className="text-red-600 hover:text-red-800 disabled:opacity-40"
                                          >
                                            {deleteBusyId === u.id ? "Deleting…" : "Delete"}
                                          </button>
                                        </div>
                                      ) : null}
                                    </>
                                  )}
                                </article>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}
                  </div>
                </section>
              </div>

              <aside className="space-y-6">
                <div>
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Delivery overview
                  </h2>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
                    <OverviewCard title="Ownership">
                      <p className="font-medium text-slate-900">
                        {project.owner ? formatPersonLabel(project.owner) : "—"}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">PM / accountable lead</p>
                    </OverviewCard>
                    <OverviewCard title="Timeline">
                      <p>
                        <span className="text-slate-500">Start:</span>{" "}
                        {formatDate(project.startDate)}
                      </p>
                      <p className="mt-1">
                        <span className="text-slate-500">Target:</span>{" "}
                        {formatDate(project.targetEndDate)}
                      </p>
                    </OverviewCard>
                    <OverviewCard title="Investment">
                      <p className="text-lg font-semibold tabular-nums">
                        {currencyAed.format(project.budget)}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Priority:{" "}
                        {project.priority ? formatEntityLabel(project.priority) : "—"}
                      </p>
                    </OverviewCard>
                    <OverviewCard title="North Star">
                      <p>
                        {project.northStarAlignment === "yes"
                          ? "Aligned"
                          : project.northStarAlignment === "no"
                            ? "Not aligned"
                            : "Not specified"}
                      </p>
                    </OverviewCard>
                  </div>
                </div>

                <section className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-sm md:p-6">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-semibold text-slate-900">OKR alignment</h2>
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${okrLinkBadgeClass(registryOkrLinked)}`}
                    >
                      {registryOkrLinked ? "Linked" : "Not linked"}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Registry OKRs tied to this project via <span className="font-mono text-[10px]">okr_project_links</span>.
                    Weights are per OKR; adjust them on the OKRs page.
                  </p>
                  {okrRegistryError ? (
                    <p className="mt-3 text-xs text-amber-800" role="alert">
                      {okrRegistryError}
                    </p>
                  ) : null}
                  {okrLinkActionError ? (
                    <p className="mt-2 text-xs text-red-700" role="alert">
                      {okrLinkActionError}
                    </p>
                  ) : null}
                  {okrRegistryLoading ? (
                    <p className="mt-4 text-sm text-slate-500">Loading OKR links…</p>
                  ) : !registryOkrLinked ? (
                    <p className="mt-4 text-sm text-slate-500">
                      No registry OKRs yet. Link this project to one or more OKRs below — weights rebalance
                      automatically; refine on the OKRs screen.
                    </p>
                  ) : (
                    <ul className="mt-4 space-y-3">
                      {registryOkrLinks.map((okr) => (
                        <li
                          key={okr.okrId}
                          className="rounded-2xl border border-slate-100 bg-slate-50/80 px-4 py-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <Link
                                href="/okrs"
                                className="text-sm font-semibold text-slate-900 underline-offset-2 hover:underline"
                              >
                                {formatEntityLabel(okr.okrName) || okr.okrName}
                              </Link>
                              <p className="mt-0.5 text-xs text-slate-500">
                                {safeTrim(okr.okrPeriod) || "—"} · Owner{" "}
                                {formatPersonLabel(okr.okrOwner) || "—"}
                              </p>
                              <p className="mt-2 text-xs text-slate-600">
                                <span className="font-semibold text-slate-700">Weight in this OKR:</span>{" "}
                                {okr.weightInOkr}%
                                <span className="text-slate-400"> · </span>
                                <span className="text-slate-500">Edit weights under OKRs → Edit.</span>
                              </p>
                            </div>
                            <div className="flex shrink-0 flex-col items-end gap-2">
                              <span
                                className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${okrStatusBadgeClass(okr.okrStatus)}`}
                              >
                                {okr.okrStatus}
                              </span>
                              <button
                                type="button"
                                disabled={okrUnlinkBusyId !== null}
                                onClick={() => void handleUnlinkOkr(okr.okrId)}
                                className="rounded-lg px-2 py-1 text-[11px] font-semibold text-red-700 ring-1 ring-red-200 transition hover:bg-red-50 disabled:opacity-50"
                              >
                                {okrUnlinkBusyId === okr.okrId ? "Removing…" : "Remove link"}
                              </button>
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-end">
                    <div className="min-w-0 flex-1">
                      <label htmlFor="link-okr-select" className="text-[11px] font-semibold text-slate-600">
                        Link to OKR
                      </label>
                      <select
                        id="link-okr-select"
                        value={selectedOkrToLink}
                        onChange={(e) => {
                          setOkrLinkActionError(null);
                          setSelectedOkrToLink(e.target.value);
                        }}
                        disabled={okrLinkBusy || linkableOkrOptions.length === 0}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-slate-300 disabled:opacity-50"
                      >
                        <option value="">
                          {linkableOkrOptions.length === 0
                            ? "All OKRs already linked (or none exist)"
                            : "Choose an OKR…"}
                        </option>
                        {linkableOkrOptions.map((o) => (
                          <option key={o.id} value={o.id}>
                            {(formatEntityLabel(o.name) || o.name) +
                              (safeTrim(o.period) ? ` · ${o.period}` : "")}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      disabled={okrLinkBusy || !selectedOkrToLink}
                      onClick={() => void handleLinkProjectToOkr()}
                      className="inline-flex shrink-0 items-center justify-center rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-50"
                    >
                      {okrLinkBusy ? "Linking…" : "Add link"}
                    </button>
                  </div>
                </section>
              </aside>
            </div>

            {progressModalOpen && (
              <div
                className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-4 sm:items-center"
                role="presentation"
                onClick={() => {
                  if (!progressModalSaving) {
                    setProgressModalOpen(false);
                    setProgressModalError(null);
                  }
                }}
              >
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="progress-modal-title"
                  className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
                  onClick={(e) => e.stopPropagation()}
                >
                  <h2
                    id="progress-modal-title"
                    className="text-lg font-semibold text-slate-900"
                  >
                    Update progress
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    Updates project %, records history, and logs an automated activity entry. Your
                    comment is appended to that log when provided.
                  </p>
                  <form onSubmit={handleSaveProgress} className="mt-5 space-y-4">
                    {progressModalError && (
                      <div
                        className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
                        role="alert"
                      >
                        {progressModalError}
                      </div>
                    )}
                    <div>
                      <label
                        htmlFor="progress-modal-pct"
                        className="text-xs font-semibold text-slate-700"
                      >
                        New progress %
                      </label>
                      <input
                        id="progress-modal-pct"
                        type="number"
                        min={0}
                        max={100}
                        step={1}
                        required
                        value={progressModalValue}
                        onChange={(e) => setProgressModalValue(Number(e.target.value))}
                        className="mt-1.5 w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold tabular-nums text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-slate-300"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="progress-modal-note"
                        className="text-xs font-semibold text-slate-700"
                      >
                        Comment / note
                      </label>
                      <textarea
                        id="progress-modal-note"
                        rows={3}
                        value={progressModalComment}
                        onChange={(e) => setProgressModalComment(e.target.value)}
                        placeholder="Optional — appended to the automated activity log"
                        className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-300"
                      />
                    </div>
                    <div className="flex flex-wrap justify-end gap-2 pt-1">
                      <button
                        type="button"
                        disabled={progressModalSaving}
                        onClick={() => {
                          setProgressModalOpen(false);
                          setProgressModalError(null);
                        }}
                        className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={progressModalSaving}
                        className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-slate-800 disabled:opacity-50"
                      >
                        {progressModalSaving ? "Saving…" : "Save"}
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {riskPromptOpen && (
              <div
                className="fixed inset-0 z-[55] flex items-end justify-center bg-slate-900/40 p-4 sm:items-center"
                role="presentation"
                onClick={() => {
                  if (!riskPromptSaving) dismissRiskPrompt();
                }}
              >
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="risk-prompt-title"
                  className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
                  onClick={(e) => e.stopPropagation()}
                >
                  <h2 id="risk-prompt-title" className="text-lg font-semibold text-slate-900">
                    Add risk context?
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    Status is now elevated. Optionally add detail — it posts as a manual{" "}
                    <span className="font-medium text-slate-800">Risks &amp; Blockers</span> entry.
                  </p>
                  <form onSubmit={submitRiskContext} className="mt-4 space-y-4">
                    <textarea
                      rows={4}
                      value={riskPromptNote}
                      onChange={(e) => setRiskPromptNote(e.target.value)}
                      placeholder="What should leadership know? (optional)"
                      className="w-full resize-y rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-300"
                    />
                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        disabled={riskPromptSaving}
                        onClick={() => dismissRiskPrompt()}
                        className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        Skip
                      </button>
                      <button
                        type="submit"
                        disabled={riskPromptSaving}
                        className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-slate-800 disabled:opacity-50"
                      >
                        {riskPromptSaving ? "Posting…" : "Post note"}
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}
          </>
        ) : null}
      </div>
    </main>
  );
}
