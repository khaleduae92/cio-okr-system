"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { fetchPortfolios } from "@/lib/portfolios/db";
import type { PortfolioRecord } from "@/lib/portfolios/types";
import { ExecutiveProgressInline } from "@/lib/executive/ExecutiveProgressInline";
import {
  clampDisplayPercent,
  formatPercentValue,
  formatSignedPercent,
  stagnationFromDelta,
  trendArrowClass,
  trendFromDelta,
} from "@/lib/executive/progress-insight";
import {
  addISOWeeks,
  isoWeekEndExclusive,
  isoWeekMonday,
  isoWeeksInYear,
  subtractOneCalendarMonth,
  toISOWeekCalendar,
  type ISOWeek,
} from "@/lib/portfolio/iso-week";
import { fetchCioObjectivePickerList, type CioObjectivePickerRow } from "@/lib/cio-objectives/db";
import { fetchOkrListRows } from "@/lib/okrs/db";
import { okrStatusBadgeClass } from "@/lib/okrs/display";
import type { OkrListRow } from "@/lib/okrs/types";
import { fetchPortfolioProgressAsOf, fetchProjects } from "@/lib/projects/db";
import { formatEntityLabel, formatPersonLabel } from "@/lib/projects/display";
import { safeTrim } from "@/lib/projects/string-safe";
import type { Project } from "@/lib/projects/types";
import { OkrFormModal } from "./OkrFormModal";

type PortfolioCompareMode = "prev_week" | "prev_2_weeks" | "same_week_prev_month";

const COMPARE_OPTIONS: { value: PortfolioCompareMode; label: string }[] = [
  { value: "prev_week", label: "Previous Week" },
  { value: "prev_2_weeks", label: "Previous 2 Weeks" },
  { value: "same_week_prev_month", label: "Same Week Prior Month" },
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

function progressFillClass(percent: number) {
  const p = clampDisplayPercent(percent);
  if (p < 30) return "bg-red-500";
  if (p < 70) return "bg-orange-500";
  return "bg-emerald-500";
}

function okrRollupAsOf(row: OkrListRow, asOf: Record<string, number>): number | null {
  if (row.rollupWeights.length === 0) return null;
  let s = 0;
  for (const { projectId, weight } of row.rollupWeights) {
    const v = asOf[projectId];
    if (v === undefined || !Number.isFinite(v)) return null;
    s += (v * weight) / 100;
  }
  const out = Math.min(100, Math.round(s * 10) / 10);
  return Number.isFinite(out) ? out : null;
}

const filterControlClass =
  "h-9 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 shadow-sm outline-none focus:border-slate-300 focus:ring-2 focus:ring-slate-200";

export default function OkrsPage() {
  const [rows, setRows] = useState<OkrListRow[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [portfolios, setPortfolios] = useState<PortfolioRecord[]>([]);
  const [cioObjectives, setCioObjectives] = useState<CioObjectivePickerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

  const [filterExecYear, setFilterExecYear] = useState(() => toISOWeekCalendar(new Date()).weekYear);
  const [filterExecWeek, setFilterExecWeek] = useState<string>("current");
  const [filterCompare, setFilterCompare] = useState<PortfolioCompareMode>("prev_week");
  const [asOfSelected, setAsOfSelected] = useState<Record<string, number>>({});
  const [asOfCompare, setAsOfCompare] = useState<Record<string, number>>({});
  const [asOfError, setAsOfError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalResetKey, setModalResetKey] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const [okrRes, pj, pf, objRes] = await Promise.all([
      fetchOkrListRows(),
      fetchProjects(),
      fetchPortfolios(),
      fetchCioObjectivePickerList(),
    ]);
    if (okrRes.error) {
      setLoadError(okrRes.error.message);
      setRows([]);
    } else {
      setRows(okrRes.data);
    }
    if (pj.error) setProjects([]);
    else setProjects(pj.data);
    if (pf.error) setPortfolios([]);
    else setPortfolios(pf.data);
    if (objRes.error) setCioObjectives([]);
    else setCioObjectives(objRes.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void loadAll();
    });
  }, [loadAll]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(t);
  }, [notice]);

  const weekContext = useMemo(() => {
    const selected = resolveSelectedISOWeek(filterExecYear, filterExecWeek);
    const compare = resolveCompareISOWeek(selected, filterCompare);
    return {
      selected,
      compare,
      selectedEnd: isoWeekEndExclusive(selected.weekYear, selected.week),
      compareEnd: isoWeekEndExclusive(compare.weekYear, compare.week),
      comparePhrase: compareDeltaLabel(filterCompare),
    };
  }, [filterExecYear, filterExecWeek, filterCompare]);

  const linkedProjectIds = useMemo(() => {
    const s = new Set<string>();
    for (const r of rows) {
      for (const w of r.rollupWeights) s.add(w.projectId);
    }
    return [...s];
  }, [rows]);

  useEffect(() => {
    if (linkedProjectIds.length === 0) {
      setAsOfSelected({});
      setAsOfCompare({});
      setAsOfError(null);
      return;
    }
    let cancelled = false;
    const selEnd = weekContext.selectedEnd;
    const cmpEnd = weekContext.compareEnd;
    void (async () => {
      const [sel, cmp] = await Promise.all([
        fetchPortfolioProgressAsOf(linkedProjectIds, selEnd),
        fetchPortfolioProgressAsOf(linkedProjectIds, cmpEnd),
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
  }, [linkedProjectIds, weekContext.selectedEnd, weekContext.compareEnd]);

  const okrWeeklyMovement = useMemo(() => {
    const deltas: number[] = [];
    let improved = 0;
    let declined = 0;
    let flat = 0;
    for (const row of rows) {
      if (row.rollupWeights.length === 0) continue;
      const a = okrRollupAsOf(row, asOfSelected);
      const b = okrRollupAsOf(row, asOfCompare);
      if (a === null || b === null) continue;
      const d = a - b;
      if (!Number.isFinite(d)) continue;
      deltas.push(d);
      if (d > 0) improved++;
      else if (d < 0) declined++;
      else flat++;
    }
    const avgDelta =
      deltas.length === 0 ? 0 : Math.round((deltas.reduce((s, x) => s + x, 0) / deltas.length) * 10) / 10;
    return { improved, declined, flat, avgDelta, comparedCount: deltas.length };
  }, [rows, asOfSelected, asOfCompare]);

  const execYearOptions = useMemo(() => {
    const y = new Date().getFullYear();
    return [y - 1, y, y + 1];
  }, []);

  function toggleExpand(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function openAdd() {
    setEditingId(null);
    setModalResetKey((k) => k + 1);
    setModalOpen(true);
  }

  function openEdit(row: OkrListRow) {
    setEditingId(row.id);
    setModalResetKey((k) => k + 1);
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    setEditingId(null);
  }

  return (
    <main className="min-h-full bg-gradient-to-b from-slate-100 via-slate-50 to-white pb-12 pt-6 md:pb-16 md:pt-8">
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <div className="mb-10 flex flex-col gap-5 border-b border-slate-200/80 pb-10 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <Link
              href="/"
              className="text-sm font-medium text-slate-500 transition hover:text-slate-800"
            >
              ← Home
            </Link>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 md:text-4xl">OKRs</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600 md:text-base">
              CIO view: roll-up progress, movement vs history, weekly OKR trends from linked delivery, and
              contributor risk signals.
            </p>
          </div>
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex shrink-0 items-center justify-center rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-slate-900/10 transition hover:bg-slate-800 disabled:opacity-50"
            disabled={(loading && !loadError) || cioObjectives.length === 0}
            title={
              cioObjectives.length === 0
                ? "Create CIO Objectives (database migration) before adding OKRs."
                : undefined
            }
          >
            Add OKR
          </button>
        </div>

        {loadError ? (
          <div
            className="mb-6 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            role="alert"
          >
            {loadError}
            <p className="mt-2 text-xs text-red-700/90">
              Run the Supabase migration that creates <code className="rounded bg-red-100 px-1">okrs</code>{" "}
              and <code className="rounded bg-red-100 px-1">okr_project_links</code>.
            </p>
          </div>
        ) : null}

        {!loadError && !loading && cioObjectives.length === 0 ? (
          <div
            className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
            role="status"
          >
            No CIO Objectives found. Apply the migration that seeds{" "}
            <code className="rounded bg-amber-100 px-1">cio_objectives</code> before creating OKRs.
          </div>
        ) : null}

        {notice ? (
          <div
            className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
            role="status"
          >
            {notice}
          </div>
        ) : null}

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
            <p className="text-sm font-medium text-slate-500">Loading OKRs…</p>
          </div>
        ) : loadError ? null : rows.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
            <p className="text-sm font-medium text-slate-700">No OKRs yet</p>
            <p className="mt-2 text-sm text-slate-500">
              Create an OKR, link projects, and set weights to 100% for a live roll-up.
            </p>
            <button
              type="button"
              onClick={openAdd}
              className="mt-6 inline-flex items-center justify-center rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-md transition hover:bg-slate-800"
            >
              Add OKR
            </button>
          </div>
        ) : (
          <>
            <section className="mb-6 overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Weekly OKR movement (weighted roll-up)
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Uses the same snapshot timing as Projects — latest history point before each week ends.
                Current weights apply to both weeks.
              </p>
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="okr-exec-year" className="mb-1 block text-[11px] font-medium text-slate-600">
                    Year
                  </label>
                  <select
                    id="okr-exec-year"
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
                <div>
                  <label htmlFor="okr-exec-week" className="mb-1 block text-[11px] font-medium text-slate-600">
                    Week
                  </label>
                  <select
                    id="okr-exec-week"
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
                    <option value="current">Current week</option>
                    {Array.from({ length: isoWeeksInYear(filterExecYear) }, (_, i) => i + 1).map((w) => (
                      <option key={w} value={String(w)}>
                        Week {w}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="okr-exec-compare" className="mb-1 block text-[11px] font-medium text-slate-600">
                    Compare to
                  </label>
                  <select
                    id="okr-exec-compare"
                    value={filterCompare}
                    onChange={(e) => setFilterCompare(e.target.value as PortfolioCompareMode)}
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
              {asOfError ? (
                <p className="mt-3 text-xs text-amber-800" role="status">
                  Weekly compare unavailable ({asOfError}). KPIs may be incomplete.
                </p>
              ) : null}
              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
                <KpiCard
                  label="Improved this week"
                  value={String(okrWeeklyMovement.improved)}
                  accent="border-l-emerald-600"
                  sub={`vs ${weekContext.comparePhrase} · ${okrWeeklyMovement.comparedCount} OKRs`}
                />
                <KpiCard
                  label="No movement"
                  value={String(okrWeeklyMovement.flat)}
                  accent="border-l-slate-400"
                  sub={`vs ${weekContext.comparePhrase}`}
                />
                <KpiCard
                  label="Declined"
                  value={String(okrWeeklyMovement.declined)}
                  accent="border-l-red-500"
                  sub={`vs ${weekContext.comparePhrase}`}
                />
                <KpiCard
                  label="Avg delta %"
                  value={
                    okrWeeklyMovement.comparedCount === 0
                      ? "—"
                      : `${okrWeeklyMovement.avgDelta > 0 ? "+" : ""}${okrWeeklyMovement.avgDelta}%`
                  }
                  accent="border-l-indigo-500"
                  sub="Mean change across OKRs with links"
                />
              </div>
            </section>

            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="overflow-x-auto">
                <table className="min-w-[1020px] w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <th className="w-10 px-2 py-3" aria-label="Expand" />
                      <th className="px-3 py-3 sm:px-4">OKR name</th>
                      <th className="whitespace-nowrap px-3 py-3 sm:px-4">Period</th>
                      <th className="whitespace-nowrap px-3 py-3 sm:px-4">Owner</th>
                      <th className="min-w-[200px] px-3 py-3 sm:px-4">Progress</th>
                      <th className="whitespace-nowrap px-3 py-3 sm:px-4">Status</th>
                      <th className="whitespace-nowrap px-3 py-3 text-center tabular-nums sm:px-4">
                        Linked
                      </th>
                      <th className="whitespace-nowrap px-3 py-3 sm:px-4">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((row) => {
                      const isOpen = expanded.has(row.id);
                      return (
                        <Fragment key={row.id}>
                          <tr
                            className={`bg-white transition hover:bg-slate-50/80 ${
                              row.stagnating ? "bg-amber-50/50" : ""
                            }`}
                          >
                            <td className="px-2 py-3 align-middle">
                              <button
                                type="button"
                                onClick={() => toggleExpand(row.id)}
                                aria-expanded={isOpen}
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                                title={isOpen ? "Collapse" : "Expand linked projects"}
                              >
                                <span className="text-lg leading-none" aria-hidden>
                                  {isOpen ? "▾" : "▸"}
                                </span>
                              </button>
                            </td>
                            <td className="max-w-[260px] px-3 py-3 align-top sm:px-4">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-slate-900">
                                  {formatEntityLabel(row.name) || row.name}
                                </span>
                                {row.stagnating ? (
                                  <span
                                    className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900 ring-1 ring-amber-200/80"
                                    title="Roll-up unchanged vs prior snapshots on linked projects"
                                  >
                                    Steady
                                  </span>
                                ) : null}
                              </div>
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 align-top text-slate-600 sm:px-4">
                              {safeTrim(row.period) || "—"}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 align-top text-slate-700 sm:px-4">
                              {formatPersonLabel(row.owner) || "—"}
                            </td>
                            <td className="px-3 py-3 align-top sm:px-4">
                              {row.linkedProjectsCount === 0 ? (
                                <span className="text-xs text-slate-400">—</span>
                              ) : (
                                <div className="flex min-w-0 max-w-[17rem] flex-col gap-1.5">
                                  <div className="flex items-center gap-2">
                                    <div className="h-2 min-w-[64px] flex-1 overflow-hidden rounded-full bg-slate-100">
                                      <div
                                        className={`h-full rounded-full ${progressFillClass(row.calculatedProgress)}`}
                                        style={{
                                          width: `${clampDisplayPercent(row.calculatedProgress)}%`,
                                        }}
                                      />
                                    </div>
                                  </div>
                                  <ExecutiveProgressInline
                                    current={row.calculatedProgress}
                                    delta={row.progressDelta}
                                    hasPriorForDelta={
                                      row.hasProgressCompare && row.linkedProjectsCount > 0
                                    }
                                    whenNoComparison={
                                      row.progressNoCompareKind ?? "first_calculation"
                                    }
                                    percentDecimals={1}
                                  />
                                </div>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 align-top sm:px-4">
                              <span
                                className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${okrStatusBadgeClass(row.status)}`}
                              >
                                {row.status}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 text-center tabular-nums text-slate-800 sm:px-4">
                              {row.linkedProjectsCount}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 align-top sm:px-4">
                              <button
                                type="button"
                                onClick={() => openEdit(row)}
                                className="rounded-md px-2 py-1 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200 transition hover:bg-slate-100"
                              >
                                Edit
                              </button>
                            </td>
                          </tr>
                          {isOpen ? (
                            <tr className="bg-slate-50/90">
                              <td colSpan={8} className="px-3 py-0 sm:px-4">
                                <div className="border-l-2 border-slate-300 py-4 pl-4 pr-2">
                                  {row.linksDetail.length === 0 ? (
                                    <p className="text-xs text-slate-500">
                                      No linked projects — edit this OKR to add weighted project links.
                                    </p>
                                  ) : (
                                    <div className="space-y-2">
                                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                                        Linked projects — weight vs OKR contribution
                                      </p>
                                      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                                        <table className="min-w-[920px] w-full text-left text-xs">
                                          <thead>
                                            <tr className="border-b border-slate-100 bg-slate-50/80 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                                              <th className="px-3 py-2">Project</th>
                                              <th className="px-3 py-2">Portfolio</th>
                                              <th className="px-3 py-2">Owner</th>
                                              <th className="px-3 py-2">Delivery</th>
                                              <th className="px-3 py-2 text-right">Weight → OKR</th>
                                              <th className="px-3 py-2 text-right tabular-nums">Prev share</th>
                                              <th className="px-3 py-2 text-right tabular-nums">Δ share</th>
                                              <th className="px-3 py-2">Signal</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y divide-slate-100">
                                            {row.linksDetail.map((d) => {
                                              const shareStagnant = stagnationFromDelta(
                                                d.progressPreviousPercent !== null,
                                                d.progressDelta,
                                              );
                                              return (
                                                <tr
                                                  key={d.projectId}
                                                  className={`text-slate-800 ${d.weakContributor ? "bg-red-50/40" : shareStagnant ? "bg-slate-50/80" : ""}`}
                                                >
                                                  <td className="px-3 py-2.5 font-medium">
                                                    <Link
                                                      href={`/projects/${d.projectId}`}
                                                      className="text-slate-900 underline-offset-2 hover:underline"
                                                    >
                                                      {formatEntityLabel(d.projectName) || d.projectName}
                                                    </Link>
                                                  </td>
                                                  <td className="px-3 py-2.5 text-slate-600">
                                                    {formatEntityLabel(d.portfolio) || d.portfolio}
                                                  </td>
                                                  <td className="px-3 py-2.5 text-slate-600">
                                                    {formatPersonLabel(d.owner) || "—"}
                                                  </td>
                                                  <td className="px-3 py-2.5">
                                                    <ExecutiveProgressInline
                                                      current={d.progressPercent}
                                                      delta={d.progressDelta}
                                                      hasPriorForDelta={d.progressPreviousPercent !== null}
                                                      whenNoComparison={d.progressNoComparisonHint}
                                                      percentDecimals={1}
                                                      className="max-w-[11rem]"
                                                    />
                                                  </td>
                                                  <td className="px-3 py-2.5 text-right align-top">
                                                    <p className="font-semibold tabular-nums text-slate-800">
                                                      {d.weight}%
                                                      <span className="font-normal text-slate-400"> → </span>
                                                      <span className="text-slate-900">{d.contribution}%</span>
                                                    </p>
                                                    <p className="mt-0.5 text-[10px] text-slate-500">
                                                      of OKR roll-up
                                                    </p>
                                                  </td>
                                                  <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">
                                                    {d.contributionPrevious !== null
                                                      ? `${d.contributionPrevious}%`
                                                      : "—"}
                                                  </td>
                                                  <td className="px-3 py-2.5 text-right tabular-nums">
                                                    {d.contributionDelta !== null ? (
                                                      <span
                                                        className={`font-semibold ${trendArrowClass(trendFromDelta(d.contributionDelta))}`}
                                                      >
                                                        {formatSignedPercent(d.contributionDelta, 1)}
                                                      </span>
                                                    ) : (
                                                      "—"
                                                    )}
                                                  </td>
                                                  <td className="px-3 py-2.5">
                                                    {d.weakContributor ? (
                                                      <span className="inline-flex rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-900 ring-1 ring-red-200/80">
                                                        High weight · low delivery
                                                      </span>
                                                    ) : shareStagnant && d.progressPreviousPercent !== null ? (
                                                      <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200/80">
                                                        No delivery change
                                                      </span>
                                                    ) : (
                                                      <span className="text-slate-300">—</span>
                                                    )}
                                                  </td>
                                                </tr>
                                              );
                                            })}
                                          </tbody>
                                        </table>
                                      </div>
                                      <p className="text-[10px] text-slate-400">
                                        Roll-up: Σ (project progress × weight ÷ 100) ={" "}
                                        <span className="font-semibold text-slate-600">
                                          {row.linkedProjectsCount > 0
                                          ? `${formatPercentValue(row.calculatedProgress, 1)}%`
                                          : "—"}
                                        </span>
                                        . Weak contributor = ≥20% weight and &lt;42% project progress.
                                      </p>
                                    </div>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ) : null}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}

        <p className="mt-8 text-center text-xs text-slate-500">
          Delivery detail lives in{" "}
          <Link
            href="/projects"
            className="font-semibold text-slate-700 underline-offset-2 hover:underline"
          >
            Projects
          </Link>
          .
        </p>
      </div>

      {modalOpen ? (
        <OkrFormModal
          key={`${modalResetKey}-${editingId ?? "new"}`}
          onClose={closeModal}
          editingId={editingId}
          projects={projects}
          portfolios={portfolios}
          objectives={cioObjectives}
          onSaved={() => {
            void loadAll();
            setNotice(editingId ? "OKR updated." : "OKR added.");
          }}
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
      className={`flex min-h-[5.5rem] flex-col justify-between rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:min-h-[6rem] sm:p-4 ${accent} border-l-[3px]`}
    >
      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
      <p className="my-1 text-xl font-bold tabular-nums tracking-tight text-slate-900 sm:text-2xl">
        {value}
      </p>
      <p className="text-[10px] leading-snug text-slate-400">{sub}</p>
    </div>
  );
}
