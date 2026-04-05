"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExecutiveProgressInline } from "@/lib/executive/ExecutiveProgressInline";
import {
  fetchPortfolioProgressAsOf,
  fetchPortfolioProgressPairs,
  fetchProjects,
} from "@/lib/projects/db";
import { PORTFOLIO_ITEM_FORM_STATUS_OPTIONS } from "@/lib/projects/portfolio-item-form";
import {
  addISOWeeks,
  isoWeekEndExclusive,
  isoWeeksInYear,
  isoWeekMonday,
  subtractOneCalendarMonth,
  toISOWeekCalendar,
  type ISOWeek,
} from "@/lib/portfolio/iso-week";
import {
  formatEntityLabel,
  formatLastActivity,
  formatPersonLabel,
  formatStatusLabel,
  okrLinkBadgeClass,
  portfolioItemTypeBadgeClass,
  projectStatusBadgeClass,
} from "@/lib/projects/display";
import type { PortfolioItemType, Project } from "@/lib/projects/types";
import { downloadProjectsImportTemplate } from "@/lib/projects/excel-import";
import { safeTrim } from "@/lib/projects/string-safe";
import { PORTFOLIO_ITEM_TYPES, PROJECT_STAGES } from "@/lib/projects/types";
import { ExcelImportModal } from "./ExcelImportModal";
import { PortfolioItemFormModal } from "./PortfolioItemFormModal";

const FILTER_ALL = "all";
const FILTER_OKR_LINKED = "linked";
const FILTER_OKR_NOT = "not_linked";

type PortfolioCompareMode = "prev_week" | "prev_2_weeks" | "same_week_prev_month";

const COMPARE_OPTIONS: { value: PortfolioCompareMode; label: string }[] = [
  { value: "prev_week", label: "Previous Week" },
  { value: "prev_2_weeks", label: "Previous 2 Weeks" },
  { value: "same_week_prev_month", label: "Same Week Previous Month" },
];

function compareDeltaLabel(mode: PortfolioCompareMode): string {
  switch (mode) {
    case "prev_week":
      return "last week";
    case "prev_2_weeks":
      return "2 wks ago";
    default:
      return "prior month";
  }
}

function resolveSelectedISOWeek(year: number, weekToken: string): ISOWeek {
  if (weekToken === "current") return toISOWeekCalendar(new Date());
  const maxW = isoWeeksInYear(year);
  const w = Math.min(maxW, Math.max(1, parseInt(weekToken, 10) || 1));
  return { weekYear: year, week: w };
}

function resolveCompareISOWeek(selected: ISOWeek, mode: PortfolioCompareMode): ISOWeek {
  if (mode === "prev_week") return addISOWeeks(selected.weekYear, selected.week, -1);
  if (mode === "prev_2_weeks") return addISOWeeks(selected.weekYear, selected.week, -2);
  const mon = isoWeekMonday(selected.weekYear, selected.week);
  return toISOWeekCalendar(subtractOneCalendarMonth(mon));
}

const filterControlClass =
  "h-10 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 shadow-sm outline-none transition focus:border-slate-300 focus:ring-2 focus:ring-slate-200";

const filterMultiTriggerClass = `${filterControlClass} flex cursor-pointer items-center justify-between gap-2 text-left`;

function FilterMultiDropdown({
  id,
  label,
  emptySummary,
  options,
  selected,
  onChange,
}: {
  id: string;
  label: string;
  emptySummary: string;
  options: { value: string; label: string }[];
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  function toggle(value: string) {
    if (selected.includes(value)) onChange(selected.filter((x) => x !== value));
    else onChange([...selected, value]);
  }

  const selectedLabels = selected
    .map((v) => options.find((o) => o.value === v)?.label ?? v)
    .filter(Boolean);
  const summary =
    selected.length === 0
      ? emptySummary
      : selected.length <= 2
        ? selectedLabels.join(", ")
        : `${selected.length} selected`;
  const fullSummaryTitle = selected.length > 2 ? selectedLabels.join(", ") : undefined;

  return (
    <div className="relative min-w-0" ref={wrapRef}>
      <label htmlFor={`${id}-trigger`} className="mb-1.5 block text-xs font-medium text-slate-600">
        {label}
      </label>
      <button
        id={`${id}-trigger`}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="listbox"
        title={fullSummaryTitle}
        className={filterMultiTriggerClass}
      >
        <span className="min-w-0 flex-1 truncate text-left">{summary}</span>
        <span className="shrink-0 text-slate-400" aria-hidden>
          ▾
        </span>
      </button>
      {open ? (
        <div
          className="absolute left-0 right-0 z-50 mt-1 max-h-56 overflow-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg shadow-slate-900/10"
          role="listbox"
          aria-multiselectable
        >
          {options.length === 0 ? (
            <p className="px-3 py-2 text-xs text-slate-500">No values in portfolio</p>
          ) : (
            options.map((opt) => {
              const checked = selected.includes(opt.value);
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={checked}
                  onClick={() => toggle(opt.value)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-800 hover:bg-slate-50"
                >
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] font-bold ${
                      checked
                        ? "border-indigo-600 bg-indigo-600 text-white"
                        : "border-slate-300 bg-white text-transparent"
                    }`}
                    aria-hidden
                  >
                    ✓
                  </span>
                  <span className="min-w-0 flex-1 truncate">{opt.label}</span>
                </button>
              );
            })
          )}
          {selected.length > 0 ? (
            <div className="border-t border-slate-100 px-2 py-1.5">
              <button
                type="button"
                onClick={() => onChange([])}
                className="w-full rounded-md px-2 py-1.5 text-left text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              >
                Clear {label.toLowerCase()}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Table progress: 0–30% red, 30–70% orange, 70–100% green. */
function portfolioProgressFillClass(percent: number) {
  const p = Math.min(100, Math.max(0, percent));
  if (p < 30) return "bg-red-500";
  if (p < 70) return "bg-orange-500";
  return "bg-emerald-500";
}

function uniqueSorted(values: unknown[]) {
  return [...new Set(values.map((v) => safeTrim(v)).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: "base" }),
  );
}

export default function ProjectsPage() {
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<{ kind: "success"; message: string } | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalResetKey, setModalResetKey] = useState(0);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [modalEditSource, setModalEditSource] = useState<Project | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);

  const [filterItemType, setFilterItemType] = useState(FILTER_ALL);
  const [filterOkr, setFilterOkr] = useState<string[]>([]);
  const [filterPortfolio, setFilterPortfolio] = useState<string[]>([]);
  const [filterBU, setFilterBU] = useState<string[]>([]);
  const [filterPM, setFilterPM] = useState<string[]>([]);
  const [filterStage, setFilterStage] = useState<string[]>([]);
  const [filterStatus, setFilterStatus] = useState<string[]>([]);
  const [filtersExpanded, setFiltersExpanded] = useState(true);

  const [filterExecYear, setFilterExecYear] = useState(() => toISOWeekCalendar(new Date()).weekYear);
  const [filterExecWeek, setFilterExecWeek] = useState<string>("current");
  const [filterCompare, setFilterCompare] = useState<PortfolioCompareMode>("prev_week");

  const [asOfSelected, setAsOfSelected] = useState<Record<string, number>>({});
  const [asOfCompare, setAsOfCompare] = useState<Record<string, number>>({});
  const [asOfError, setAsOfError] = useState<string | null>(null);
  const [progressPairs, setProgressPairs] = useState<
    Record<string, { latest: number; previous: number | null }>
  >({});

  const closeModal = useCallback(() => {
    setModalOpen(false);
    setEditingProjectId(null);
    setModalEditSource(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setLoadError(null);
      const { data, error } = await fetchProjects();
      if (cancelled) return;
      if (error) setLoadError(error.message);
      else setProjects(data);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!projects.length) {
      setProgressPairs({});
      return;
    }
    let cancelled = false;
    const ids = projects.map((p) => p.id);
    void (async () => {
      const { data, error } = await fetchPortfolioProgressPairs(ids);
      if (cancelled) return;
      if (error) setProgressPairs({});
      else setProgressPairs(data);
    })();
    return () => {
      cancelled = true;
    };
  }, [projects]);

  const weekContext = useMemo(() => {
    const selected = resolveSelectedISOWeek(filterExecYear, filterExecWeek);
    const compare = resolveCompareISOWeek(selected, filterCompare);
    const selectedEnd = isoWeekEndExclusive(selected.weekYear, selected.week);
    const compareEnd = isoWeekEndExclusive(compare.weekYear, compare.week);
    return {
      selected,
      compare,
      selectedEnd,
      compareEnd,
      comparePhrase: compareDeltaLabel(filterCompare),
    };
  }, [filterExecYear, filterExecWeek, filterCompare]);

  useEffect(() => {
    if (!projects.length) {
      setAsOfSelected({});
      setAsOfCompare({});
      setAsOfError(null);
      return;
    }
    let cancelled = false;
    const ids = projects.map((p) => p.id);
    const selEnd = weekContext.selectedEnd;
    const cmpEnd = weekContext.compareEnd;
    void (async () => {
      const [sel, cmp] = await Promise.all([
        fetchPortfolioProgressAsOf(ids, selEnd),
        fetchPortfolioProgressAsOf(ids, cmpEnd),
      ]);
      if (cancelled) return;
      if (sel.error || cmp.error) {
        setAsOfError(sel.error?.message ?? cmp.error?.message ?? null);
        setAsOfSelected(sel.error ? {} : sel.data);
        setAsOfCompare(cmp.error ? {} : cmp.data);
        return;
      }
      setAsOfError(null);
      setAsOfSelected(sel.data);
      setAsOfCompare(cmp.data);
    })();
    return () => {
      cancelled = true;
    };
  }, [projects, weekContext.selectedEnd, weekContext.compareEnd]);

  useEffect(() => {
    if (!saveNotice) return;
    const t = window.setTimeout(() => setSaveNotice(null), 6000);
    return () => window.clearTimeout(t);
  }, [saveNotice]);

  const filterOptions = useMemo(() => {
    return {
      portfolios: uniqueSorted(projects.map((p) => p.deliveryPortfolio)),
      businessUnits: uniqueSorted(projects.map((p) => p.businessUnit)),
      pmNames: uniqueSorted(projects.map((p) => p.owner)),
    };
  }, [projects]);

  const filteredProjects = useMemo(() => {
    return projects.filter((p) => {
      if (filterItemType !== FILTER_ALL && p.itemType !== filterItemType) return false;

      if (filterOkr.length === 1) {
        if (filterOkr[0] === FILTER_OKR_LINKED && !p.okrLinked) return false;
        if (filterOkr[0] === FILTER_OKR_NOT && p.okrLinked) return false;
      }

      if (filterPortfolio.length > 0 && !filterPortfolio.includes(p.deliveryPortfolio)) return false;
      if (filterBU.length > 0 && !filterBU.includes(p.businessUnit)) return false;
      if (filterPM.length > 0 && !filterPM.includes(p.owner)) return false;
      if (filterStage.length > 0 && !filterStage.includes(p.stage)) return false;
      if (filterStatus.length > 0) {
        const pl = safeTrim(p.status).toLowerCase();
        const hit = filterStatus.some((s) => safeTrim(s).toLowerCase() === pl);
        if (!hit) return false;
      }
      return true;
    });
  }, [
    projects,
    filterItemType,
    filterOkr,
    filterPortfolio,
    filterBU,
    filterPM,
    filterStage,
    filterStatus,
  ]);

  const kpis = useMemo(() => {
    const list = filteredProjects;
    const n = list.length;
    const projectCount = list.filter((p) => p.itemType === "Project").length;
    const bauCount = list.filter((p) => p.itemType === "BAU").length;
    const okrLinkedCount = list.filter((p) => p.okrLinked).length;
    const atRisk = list.filter((p) => safeTrim(p.status).toLowerCase() === "at risk").length;
    const avgProgress =
      n === 0 ? 0 : Math.round(list.reduce((s, p) => s + p.progressPercent, 0) / n);
    return { n, projectCount, bauCount, okrLinkedCount, atRisk, avgProgress };
  }, [filteredProjects]);

  const weeklyMovement = useMemo(() => {
    const deltas: number[] = [];
    let improved = 0;
    let declined = 0;
    let flat = 0;
    for (const p of filteredProjects) {
      const a = asOfSelected[p.id];
      const b = asOfCompare[p.id];
      if (a === undefined || b === undefined) continue;
      const d = a - b;
      deltas.push(d);
      if (d > 0) improved++;
      else if (d < 0) declined++;
      else flat++;
    }
    const avgDelta =
      deltas.length === 0 ? 0 : Math.round((deltas.reduce((s, x) => s + x, 0) / deltas.length) * 10) / 10;
    return { improved, declined, flat, avgDelta, comparedCount: deltas.length };
  }, [filteredProjects, asOfSelected, asOfCompare]);

  const execYearOptions = useMemo(() => {
    const y = new Date().getFullYear();
    return [y - 1, y, y + 1];
  }, []);

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (filterItemType !== FILTER_ALL) n++;
    if (filterOkr.length === 1) n++;
    if (filterPortfolio.length > 0) n++;
    if (filterBU.length > 0) n++;
    if (filterPM.length > 0) n++;
    if (filterStage.length > 0) n++;
    if (filterStatus.length > 0) n++;
    return n;
  }, [
    filterItemType,
    filterOkr,
    filterPortfolio,
    filterBU,
    filterPM,
    filterStage,
    filterStatus,
  ]);

  const hasActiveFilters = activeFilterCount > 0;

  function clearFilters() {
    setFilterItemType(FILTER_ALL);
    setFilterOkr([]);
    setFilterPortfolio([]);
    setFilterBU([]);
    setFilterPM([]);
    setFilterStage([]);
    setFilterStatus([]);
  }

  const okrFilterOptions = useMemo(
    () => [
      { value: FILTER_OKR_LINKED, label: "Linked" },
      { value: FILTER_OKR_NOT, label: "Not linked" },
    ],
    [],
  );

  const portfolioFilterOptions = useMemo(
    () =>
      filterOptions.portfolios.map((v) => ({
        value: v,
        label: formatEntityLabel(v) || v,
      })),
    [filterOptions.portfolios],
  );

  const buFilterOptions = useMemo(
    () =>
      filterOptions.businessUnits.map((v) => ({
        value: v,
        label: formatEntityLabel(v) || v,
      })),
    [filterOptions.businessUnits],
  );

  const pmFilterOptions = useMemo(
    () =>
      filterOptions.pmNames.map((v) => ({
        value: v,
        label: formatPersonLabel(v) || v,
      })),
    [filterOptions.pmNames],
  );

  const stageFilterOptions = useMemo(
    () => PROJECT_STAGES.map((s) => ({ value: s, label: s })),
    [],
  );

  const statusFilterOptions = useMemo(
    () =>
      PORTFOLIO_ITEM_FORM_STATUS_OPTIONS.map((s) => ({
        value: s,
        label: formatStatusLabel(s),
      })),
    [],
  );

  function openAddModal() {
    setEditingProjectId(null);
    setModalEditSource(null);
    setModalResetKey((k) => k + 1);
    setModalOpen(true);
  }

  function openEditModal(p: Project) {
    setEditingProjectId(p.id);
    setModalEditSource(p);
    setModalResetKey((k) => k + 1);
    setModalOpen(true);
  }

  function handleModalSaved(saved: Project) {
    const isEdit = editingProjectId != null;
    const updateId = safeTrim(editingProjectId ?? "");
    if (isEdit && updateId) {
      setProjects((prev) => prev.map((x) => (x.id === updateId ? saved : x)));
    } else {
      setProjects((prev) => [saved, ...prev]);
    }
    setSaveNotice({
      kind: "success",
      message: isEdit ? "Changes saved successfully." : "New portfolio item was added.",
    });
  }

  function handleExcelImported(added: Project[], summary: string) {
    if (added.length === 0) return;
    setProjects((prev) => [...added, ...prev]);
    setSaveNotice({ kind: "success", message: summary });
  }

  return (
    <main className="min-h-full bg-gradient-to-b from-slate-100 via-slate-50 to-white pb-12 pt-6 md:pb-16 md:pt-8">
      <div className="mx-auto max-w-[1520px] px-4 sm:px-6 lg:px-8">
        <div className="mb-10 flex flex-col gap-5 border-b border-slate-200/80 pb-10 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <Link
              href="/"
              className="text-sm font-medium text-slate-500 transition hover:text-slate-800"
            >
              ← Home
            </Link>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 md:text-4xl">
              Projects
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600 md:text-base">
              Executive inventory of projects and BAU items — health, progress, portfolio linkage, and
              OKR linkage in one place.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => downloadProjectsImportTemplate()}
              className="inline-flex shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-sm transition hover:border-slate-300 hover:bg-slate-50"
            >
              Download import template
            </button>
            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              className="inline-flex shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              disabled={loading && !loadError}
            >
              Import from Excel
            </button>
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex shrink-0 items-center justify-center rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-slate-900/10 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              disabled={loading && !loadError}
            >
              Add item
            </button>
          </div>
        </div>

        {loadError && (
          <div
            className="mb-6 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            role="alert"
          >
            {loadError}
          </div>
        )}

        {saveNotice && (
          <div
            className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
            role="status"
          >
            {saveNotice.message}
          </div>
        )}

        {asOfError && !loading && !loadError && projects.length > 0 && (
          <div
            className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
            role="status"
          >
            Week-over-week KPI data could not be loaded ({asOfError}). Row progress still shows live %
            and movement vs the prior snapshot.
          </div>
        )}

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
            <p className="text-sm font-medium text-slate-500">Loading portfolio…</p>
          </div>
        ) : loadError ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
            <p className="text-sm text-slate-500">
              Portfolio could not be loaded. Check Supabase configuration and refresh.
            </p>
          </div>
        ) : projects.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
            <p className="text-sm text-slate-500">
              No portfolio items yet. Add a project or BAU item to get started.
            </p>
          </div>
        ) : (
          <>
            {/* Filters — collapsible */}
            <section className="mb-8 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5 sm:py-3.5">
                <button
                  type="button"
                  onClick={() => setFiltersExpanded((v) => !v)}
                  aria-expanded={filtersExpanded}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/80 px-3.5 py-2 text-left text-sm font-semibold text-slate-800 shadow-sm transition hover:border-slate-300 hover:bg-white"
                >
                  <span className="tabular-nums">
                    Filters ({activeFilterCount})
                  </span>
                  <span className="text-base leading-none text-slate-500" aria-hidden>
                    {filtersExpanded ? "▴" : "▾"}
                  </span>
                </button>
                {hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="text-xs font-semibold text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline"
                  >
                    Clear all
                  </button>
                ) : null}
              </div>
              {filtersExpanded ? (
                <div className="border-t border-slate-100">
                  <p className="px-4 pb-0 pt-3 text-xs text-slate-500 sm:px-5 sm:pt-3.5">
                    Refine the view — use multi-select filters (portfolio, unit, PM, stage, status, OKR
                    link). KPIs below use week-over-week movement from progress history; the table shows
                    current % and change vs the prior snapshot.
                  </p>
                  <div className="space-y-6 px-4 py-5 sm:px-5 sm:py-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-7">
                  <div className="min-w-0">
                    <label className="mb-1.5 block text-xs font-medium text-slate-600">Type</label>
                    <select
                      value={filterItemType}
                      onChange={(e) => setFilterItemType(e.target.value)}
                      className={filterControlClass}
                    >
                      <option value={FILTER_ALL}>All types</option>
                      {PORTFOLIO_ITEM_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <FilterMultiDropdown
                    id="filter-okr"
                    label="OKR link"
                    emptySummary="All (linked & not linked)"
                    options={okrFilterOptions}
                    selected={filterOkr}
                    onChange={setFilterOkr}
                  />
                  <FilterMultiDropdown
                    id="filter-portfolio"
                    label="Portfolio"
                    emptySummary="All portfolios"
                    options={portfolioFilterOptions}
                    selected={filterPortfolio}
                    onChange={setFilterPortfolio}
                  />
                  <FilterMultiDropdown
                    id="filter-bu"
                    label="Business unit"
                    emptySummary="All units"
                    options={buFilterOptions}
                    selected={filterBU}
                    onChange={setFilterBU}
                  />
                  <FilterMultiDropdown
                    id="filter-pm"
                    label="PM name"
                    emptySummary="All PMs"
                    options={pmFilterOptions}
                    selected={filterPM}
                    onChange={setFilterPM}
                  />
                  <FilterMultiDropdown
                    id="filter-stage"
                    label="Stage"
                    emptySummary="All stages"
                    options={stageFilterOptions}
                    selected={filterStage}
                    onChange={setFilterStage}
                  />
                  <FilterMultiDropdown
                    id="filter-status"
                    label="Status"
                    emptySummary="All statuses"
                    options={statusFilterOptions}
                    selected={filterStatus}
                    onChange={setFilterStatus}
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-3">
                  <div className="min-w-0">
                    <label htmlFor="filter-exec-year" className="mb-1.5 block text-xs font-medium text-slate-600">
                      Year
                    </label>
                    <select
                      id="filter-exec-year"
                      value={filterExecYear}
                      onChange={(e) => {
                        const y = Number(e.target.value);
                        setFilterExecYear(y);
                        if (filterExecWeek !== "current") {
                          const w = parseInt(filterExecWeek, 10);
                          const maxW = isoWeeksInYear(y);
                          if (!Number.isNaN(w) && w > maxW) setFilterExecWeek(String(maxW));
                        }
                      }}
                      className={filterControlClass}
                    >
                      {execYearOptions.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="min-w-0">
                    <label htmlFor="filter-exec-week" className="mb-1.5 block text-xs font-medium text-slate-600">
                      Week
                    </label>
                    <select
                      id="filter-exec-week"
                      value={filterExecWeek}
                      onChange={(e) => {
                        const v = e.target.value;
                        setFilterExecWeek(v);
                        if (v === "current") {
                          setFilterExecYear(toISOWeekCalendar(new Date()).weekYear);
                        }
                      }}
                      className={filterControlClass}
                    >
                      <option value="current">Current Week</option>
                      {Array.from({ length: isoWeeksInYear(filterExecYear) }, (_, i) => i + 1).map(
                        (w) => (
                          <option key={w} value={String(w)}>
                            Week {w}
                          </option>
                        ),
                      )}
                    </select>
                  </div>
                  <div className="min-w-0">
                    <label
                      htmlFor="filter-compare"
                      className="mb-1.5 block text-xs font-medium text-slate-600"
                    >
                      Compare To
                    </label>
                    <select
                      id="filter-compare"
                      value={filterCompare}
                      onChange={(e) =>
                        setFilterCompare(e.target.value as PortfolioCompareMode)
                      }
                      className={filterControlClass}
                    >
                      {COMPARE_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                  </div>
                </div>
              ) : null}
            </section>

            {/* KPIs */}
            <section className="mb-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-6">
              <KpiCard
                label="Total Items"
                value={String(kpis.n)}
                accent="border-l-slate-700"
                sub="In filtered view"
              />
              <KpiCard
                label="Projects"
                value={String(kpis.projectCount)}
                accent="border-l-indigo-500"
                sub="Type = Project"
              />
              <KpiCard
                label="BAU"
                value={String(kpis.bauCount)}
                accent="border-l-slate-400"
                sub="Type = BAU"
              />
              <KpiCard
                label="Linked to OKR"
                value={String(kpis.okrLinkedCount)}
                accent="border-l-emerald-500"
                sub="Flag set on item"
              />
              <KpiCard
                label="At Risk"
                value={String(kpis.atRisk)}
                accent="border-l-amber-500"
                sub="Status = At Risk"
              />
              <KpiCard
                label="Avg Progress"
                value={`${kpis.avgProgress}%`}
                accent="border-l-violet-500"
                sub="Mean % in view"
              />
            </section>

            <section className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
              <KpiCard
                label="Improved This Week"
                value={String(weeklyMovement.improved)}
                accent="border-l-emerald-600"
                sub={`vs ${weekContext.comparePhrase} · ${weeklyMovement.comparedCount} with data`}
              />
              <KpiCard
                label="No Movement"
                value={String(weeklyMovement.flat)}
                accent="border-l-slate-400"
                sub={`vs ${weekContext.comparePhrase}`}
              />
              <KpiCard
                label="Declined This Week"
                value={String(weeklyMovement.declined)}
                accent="border-l-red-500"
                sub={`vs ${weekContext.comparePhrase}`}
              />
              <KpiCard
                label="Avg Weekly Delta"
                value={
                  weeklyMovement.comparedCount === 0
                    ? "—"
                    : `${weeklyMovement.avgDelta > 0 ? "+" : ""}${weeklyMovement.avgDelta}%`
                }
                accent="border-l-indigo-500"
                sub={`Mean change · ${weekContext.comparePhrase}`}
              />
            </section>

            {/* Table */}
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              {filteredProjects.length === 0 ? (
                <div className="p-12 text-center">
                  <p className="text-sm font-medium text-slate-700">No items match these filters.</p>
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="mt-3 text-sm font-semibold text-slate-600 underline-offset-2 hover:underline"
                  >
                    Clear filters
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto overflow-y-visible">
                  <table className="w-full min-w-[1000px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        <th className="px-3 py-3 text-left">Item name</th>
                        <th className="px-3 py-3 text-left">Business unit</th>
                        <th className="px-3 py-3 text-left">Portfolio</th>
                        <th className="px-3 py-3 text-left">PM name</th>
                        <th className="px-3 py-3 text-left">Stage</th>
                        <th className="px-3 py-3 text-left">Status</th>
                        <th className="px-3 py-3 text-left">OKR link</th>
                        <th className="min-w-[14rem] px-3 py-3 text-left">Progress</th>
                        <th className="px-3 py-3 text-left">Last update</th>
                        <th className="px-3 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredProjects.map((p) => {
                        const pct = Math.min(100, Math.max(0, p.progressPercent));
                        const pair = progressPairs[p.id];
                        const prevSnap = pair?.previous ?? null;
                        const deltaHist =
                          prevSnap !== null ? Math.round((pct - prevSnap) * 10) / 10 : null;
                        const whenNoComparison =
                          pair === undefined ? "first_update" : "no_comparison_yet";
                        return (
                          <tr
                            key={p.id}
                            tabIndex={0}
                            onClick={() => router.push(`/projects/${p.id}`)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                router.push(`/projects/${p.id}`);
                              }
                            }}
                            className="align-middle cursor-pointer transition-colors hover:bg-slate-50/90"
                          >
                            <td className="px-3 py-3 align-top">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="line-clamp-2 min-w-0 flex-1 font-semibold leading-snug text-slate-900">
                                  {p.name}
                                </span>
                                <span
                                  className={portfolioItemTypeBadgeClass(p.itemType)}
                                >
                                  {p.itemType}
                                </span>
                              </div>
                            </td>
                            <td className="px-3 py-3 align-top text-slate-700">
                              <span className="line-clamp-2 leading-snug">
                                {p.businessUnit ? formatEntityLabel(p.businessUnit) : "—"}
                              </span>
                            </td>
                            <td className="px-3 py-3 align-top text-slate-700">
                              <span className="line-clamp-2 leading-snug">
                                {p.deliveryPortfolio ? formatEntityLabel(p.deliveryPortfolio) : "—"}
                              </span>
                            </td>
                            <td className="px-3 py-3 align-top text-slate-700">
                              {p.owner ? formatPersonLabel(p.owner) : "—"}
                            </td>
                            <td className="px-3 py-3 align-top">
                              <span className="inline-flex rounded-full bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200/80">
                                {p.stage}
                              </span>
                            </td>
                            <td className="px-3 py-3 align-top">
                              <span
                                className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${projectStatusBadgeClass(p.status)}`}
                              >
                                {p.status ? formatStatusLabel(p.status) : "—"}
                              </span>
                            </td>
                            <td className="px-3 py-3 align-top">
                              <span
                                className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${okrLinkBadgeClass(p.okrLinked)}`}
                              >
                                {p.okrLinked ? "Linked" : "Not linked"}
                              </span>
                            </td>
                            <td className="min-w-[14rem] px-3 py-3.5 align-middle">
                              <div className="flex min-w-0 max-w-[14rem] flex-col gap-1.5 sm:max-w-[16rem]">
                                <div
                                  className="flex min-w-0 items-center gap-3"
                                  title={`${pct}% complete`}
                                >
                                  <div
                                    className="h-3.5 min-w-[7rem] flex-1 overflow-hidden rounded-full bg-slate-200/90 ring-1 ring-slate-200/70"
                                    role="progressbar"
                                    aria-valuenow={pct}
                                    aria-valuemin={0}
                                    aria-valuemax={100}
                                    aria-label={`${pct}% complete`}
                                  >
                                    <div
                                      className={`h-full rounded-full shadow-sm transition-[width] duration-500 ease-out ${portfolioProgressFillClass(pct)}`}
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                </div>
                                <ExecutiveProgressInline
                                  current={pct}
                                  delta={deltaHist}
                                  hasPriorForDelta={prevSnap !== null}
                                  whenNoComparison={whenNoComparison}
                                  layout="stacked"
                                />
                              </div>
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 align-top text-[11px] tabular-nums text-slate-500">
                              {formatLastActivity(p.lastUpdatedAt || p.createdAt)}
                            </td>
                            <td
                              className="whitespace-nowrap px-3 py-3 text-right align-top"
                              onClick={(e) => e.stopPropagation()}
                              onKeyDown={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openEditModal(p);
                                }}
                                className="rounded-md px-2 py-1 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200 transition hover:bg-slate-100"
                              >
                                Edit
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      <PortfolioItemFormModal
        open={modalOpen}
        onClose={closeModal}
        resetKey={modalResetKey}
        editingProjectId={editingProjectId}
        initialProject={modalEditSource}
        onSaved={(saved) => {
          handleModalSaved(saved);
        }}
      />

      {importModalOpen ? (
        <ExcelImportModal
          onClose={() => setImportModalOpen(false)}
          onImported={handleExcelImported}
          listEmpty={!loading && !loadError && projects.length === 0}
        />
      ) : null}
    </main>
  );
}

function KpiCard({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string;
  sub: string;
  accent: string;
}) {
  return (
    <div
      className={`flex min-h-[6.5rem] flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm ${accent} border-l-[3px]`}
    >
      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
      <p className="my-1 text-2xl font-bold tabular-nums tracking-tight text-slate-900 xl:text-[1.65rem]">
        {value}
      </p>
      <p className="text-[10px] leading-snug text-slate-400">{sub}</p>
    </div>
  );
}
