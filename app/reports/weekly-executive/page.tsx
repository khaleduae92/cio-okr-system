"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { cioObjectiveStatusBadgeClass } from "@/lib/cio-objectives/display";
import { fetchCioObjectives } from "@/lib/cio-objectives/db";
import { fetchPortfolios } from "@/lib/portfolios/db";
import type { PortfolioRecord } from "@/lib/portfolios/types";
import { clampDisplayPercent } from "@/lib/executive/progress-insight";
import { fetchOkrListRows } from "@/lib/okrs/db";
import {
  fetchLatestProjectUpdatesInWeekRange,
  fetchPortfolioProgressAsOf,
  fetchProjects,
} from "@/lib/projects/db";
import type { Project } from "@/lib/projects/types";
import { exportWeeklyPresentationToPptx } from "@/lib/reports/export-weekly-pptx";
import {
  buildWeeklyPresentationModel,
  collectFilteredProjectIds,
  type PresObjectiveSlide,
  type WeeklyPresentationModel,
} from "@/lib/reports/weekly-presentation-model";
import {
  addISOWeeks,
  isoWeekEndExclusive,
  isoWeekMonday,
  isoWeeksInYear,
  toISOWeekCalendar,
  type ISOWeek,
} from "@/lib/portfolio/iso-week";
import { formatEntityLabel, formatPersonLabel } from "@/lib/projects/display";

function resolveSelectedISOWeek(year: number, weekToken: string): ISOWeek {
  if (weekToken === "current") return toISOWeekCalendar(new Date());
  const maxW = isoWeeksInYear(year);
  const w = Math.min(maxW, Math.max(1, parseInt(weekToken, 10) || 1));
  return { weekYear: year, week: w };
}

function formatWeekRangeLabel(wy: number, w: number): string {
  const start = isoWeekMonday(wy, w);
  const end = new Date(isoWeekEndExclusive(wy, w));
  end.setDate(end.getDate() - 1);
  const fmt = (d: Date) =>
    d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  return `${fmt(start)} – ${fmt(end)}`;
}

function progressFillClass(percent: number) {
  const p = clampDisplayPercent(percent);
  if (p < 30) return "bg-red-500";
  if (p < 70) return "bg-orange-500";
  return "bg-emerald-500";
}

const filterControlClass =
  "h-8 rounded-lg border border-white/20 bg-white/10 px-2 text-xs text-white outline-none focus:ring-2 focus:ring-[#c6a56c]/50";

export default function WeeklyExecutiveReportPage() {
  const [objectives, setObjectives] = useState<Awaited<ReturnType<typeof fetchCioObjectives>>["data"]>(
    [],
  );
  const [okrRows, setOkrRows] = useState<Awaited<ReturnType<typeof fetchOkrListRows>>["data"]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [portfolios, setPortfolios] = useState<PortfolioRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [weeklyLoading, setWeeklyLoading] = useState(false);

  const [filterYear, setFilterYear] = useState(() => toISOWeekCalendar(new Date()).weekYear);
  const [filterWeek, setFilterWeek] = useState<string>("current");
  const [portfolioId, setPortfolioId] = useState<string>("");

  const [model, setModel] = useState<WeeklyPresentationModel | null>(null);

  const [activeIndex, setActiveIndex] = useState(0);
  const [exporting, setExporting] = useState(false);

  const weekContext = useMemo(() => {
    const selected = resolveSelectedISOWeek(filterYear, filterWeek);
    const compare = addISOWeeks(selected.weekYear, selected.week, -1);
    return {
      selected,
      compare,
      selectedEnd: isoWeekEndExclusive(selected.weekYear, selected.week),
      compareEnd: isoWeekEndExclusive(compare.weekYear, compare.week),
      label: `Week ${selected.week}, ${selected.weekYear}`,
      rangeHuman: formatWeekRangeLabel(selected.weekYear, selected.week),
      compareNote: "vs prior week",
    };
  }, [filterYear, filterWeek]);

  const projectById = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);

  const portfolioNameById = useMemo(
    () => new Map(portfolios.map((p) => [p.id, p.name])),
    [portfolios],
  );

  const portfolioLabel = portfolioId ? portfolioNameById.get(portfolioId) ?? null : null;
  const pidFilter = portfolioId ? portfolioId : null;

  const loadRegistry = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const [objRes, okrRes, projRes, pfRes] = await Promise.all([
      fetchCioObjectives(),
      fetchOkrListRows(),
      fetchProjects(),
      fetchPortfolios(),
    ]);
    if (objRes.error) {
      setLoadError(objRes.error.message);
      setObjectives([]);
      setOkrRows([]);
      setProjects([]);
      setPortfolios([]);
      setLoading(false);
      return;
    }
    if (okrRes.error) {
      setLoadError(okrRes.error.message);
      setObjectives([]);
      setOkrRows([]);
      setProjects([]);
      setPortfolios([]);
      setLoading(false);
      return;
    }
    if (projRes.error) {
      setLoadError(projRes.error.message);
      setObjectives([]);
      setOkrRows([]);
      setProjects([]);
      setPortfolios([]);
      setLoading(false);
      return;
    }
    setObjectives(objRes.data);
    setOkrRows(okrRes.data);
    setProjects(projRes.data);
    setPortfolios(pfRes.error ? [] : pfRes.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    queueMicrotask(() => void loadRegistry());
  }, [loadRegistry]);

  useEffect(() => {
    if (loading || loadError) {
      setModel(null);
      setWeeklyLoading(false);
      return;
    }

    const linkedIds = collectFilteredProjectIds(okrRows, pidFilter, projectById);
    let cancelled = false;
    setWeeklyLoading(true);

    void (async () => {
      const [sel, cmp] = await Promise.all([
        linkedIds.length === 0
          ? Promise.resolve({ data: {} as Record<string, number>, error: null as Error | null })
          : fetchPortfolioProgressAsOf(linkedIds, weekContext.selectedEnd),
        linkedIds.length === 0
          ? Promise.resolve({ data: {} as Record<string, number>, error: null as Error | null })
          : fetchPortfolioProgressAsOf(linkedIds, weekContext.compareEnd),
      ]);

      if (cancelled) return;

      const comparisonAvailable = linkedIds.length > 0 && !sel.error && !cmp.error;
      const selData = sel.error ? {} : (sel.data ?? {});
      const cmpData = cmp.error ? {} : (cmp.data ?? {});

      const { data: updatesMap, error: uErr } = await fetchLatestProjectUpdatesInWeekRange(
        linkedIds,
        isoWeekMonday(weekContext.selected.weekYear, weekContext.selected.week),
        weekContext.selectedEnd,
      );

      if (cancelled) return;

      const updatesSafe = uErr ? {} : (updatesMap ?? {});

      if (cancelled) return;

      const built = buildWeeklyPresentationModel(
        objectives,
        okrRows,
        projectById,
        updatesSafe,
        pidFilter,
        selData,
        cmpData,
        comparisonAvailable,
        {
          weekLabel: weekContext.label,
          rangeHuman: weekContext.rangeHuman,
          portfolioLabel,
        },
      );
      if (cancelled) return;

      setModel(built);
      setActiveIndex(0);
      setWeeklyLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [
    loading,
    loadError,
    objectives,
    okrRows,
    projectById,
    pidFilter,
    portfolioLabel,
    weekContext.selected,
    weekContext.selectedEnd,
    weekContext.compareEnd,
    weekContext.label,
    weekContext.rangeHuman,
  ]);

  const totalSlides = model ? 1 + model.objectiveSlides.length : 0;

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        setActiveIndex((i) => Math.min(totalSlides - 1, i + 1));
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setActiveIndex((i) => Math.max(0, i - 1));
      }
    }
    if (totalSlides <= 0) return;
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [totalSlides]);

  async function handleExportPptx() {
    if (!model) return;
    setExporting(true);
    try {
      const base = `CIO_Huddle_${weekContext.label.replace(/\s+/g, "_")}`;
      await exportWeeklyPresentationToPptx(model, base);
    } finally {
      setExporting(false);
    }
  }

  const execYearOptions = useMemo(() => {
    const y = new Date().getFullYear();
    return [y - 1, y, y + 1];
  }, []);

  const objectiveSlide: PresObjectiveSlide | null =
    model && activeIndex > 0 ? model.objectiveSlides[activeIndex - 1] ?? null : null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#050b14] text-slate-100">
      <header className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#0a1628]/95 px-4 py-3 backdrop-blur-sm">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-[#c6a56c]">
            CIO Huddle Report
          </span>
          <select
            value={filterYear}
            onChange={(e) => {
              const y = Number(e.target.value);
              setFilterYear(y);
              if (filterWeek !== "current") {
                const w = parseInt(filterWeek, 10);
                const maxW = isoWeeksInYear(y);
                if (!Number.isNaN(w) && w > maxW) setFilterWeek(String(maxW));
              }
            }}
            className={filterControlClass}
            aria-label="Year"
          >
            {execYearOptions.map((y) => (
              <option key={y} value={y} className="bg-slate-900 text-white">
                {y}
              </option>
            ))}
          </select>
          <select
            value={filterWeek}
            onChange={(e) => {
              const v = e.target.value;
              setFilterWeek(v);
              if (v === "current") setFilterYear(toISOWeekCalendar(new Date()).weekYear);
            }}
            className={filterControlClass}
            aria-label="Week"
          >
            <option value="current" className="bg-slate-900 text-white">
              Current week
            </option>
            {Array.from({ length: isoWeeksInYear(filterYear) }, (_, i) => i + 1).map((w) => (
              <option key={w} value={String(w)} className="bg-slate-900 text-white">
                Week {w}
              </option>
            ))}
          </select>
          <select
            value={portfolioId}
            onChange={(e) => setPortfolioId(e.target.value)}
            className={`${filterControlClass} min-w-[10rem]`}
            aria-label="Portfolio"
          >
            <option value="" className="bg-slate-900 text-white">
              All portfolios
            </option>
            {portfolios.map((p) => (
              <option key={p.id} value={p.id} className="bg-slate-900 text-white">
                {formatEntityLabel(p.name) || p.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!model || exporting}
            onClick={() => void handleExportPptx()}
            className="rounded-lg bg-[#c6a56c] px-3 py-1.5 text-xs font-bold text-[#0a1628] shadow-sm hover:bg-[#d4b87d] disabled:opacity-40"
          >
            {exporting ? "Exporting…" : "Export PowerPoint"}
          </button>
          <Link
            href="/"
            className="rounded-lg border border-white/20 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10"
          >
            Exit
          </Link>
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        {loadError ? (
          <div className="flex flex-1 items-center justify-center p-8 text-center text-red-300">
            {loadError}
          </div>
        ) : loading || (weeklyLoading && !model) ? (
          <div className="flex flex-1 items-center justify-center text-slate-400">Loading…</div>
        ) : model && totalSlides > 0 ? (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="flex min-h-0 flex-1 items-stretch justify-center overflow-y-auto overflow-x-hidden p-4 md:p-8">
              <div className="flex w-full max-w-5xl flex-col">
                {activeIndex === 0 ? (
                  <ExecutiveSummaryView model={model} compareNote={weekContext.compareNote} />
                ) : objectiveSlide ? (
                  <ObjectiveSlideView slide={objectiveSlide} comparisonAvailable={model.comparisonAvailable} />
                ) : null}
              </div>
            </div>

            <footer className="no-print flex shrink-0 flex-col gap-3 border-t border-white/10 bg-[#0a1628]/90 px-4 py-4 backdrop-blur-sm">
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                  disabled={activeIndex <= 0}
                  className="rounded-xl border border-white/20 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10 disabled:opacity-30"
                >
                  Previous
                </button>
                <button
                  type="button"
                  onClick={() => setActiveIndex((i) => Math.min(totalSlides - 1, i + 1))}
                  disabled={activeIndex >= totalSlides - 1}
                  className="rounded-xl border border-white/20 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10 disabled:opacity-30"
                >
                  Next
                </button>
              </div>
              <div className="flex flex-wrap justify-center gap-1.5">
                {Array.from({ length: totalSlides }, (_, i) => (
                  <button
                    key={i}
                    type="button"
                    aria-label={`Slide ${i + 1}`}
                    aria-current={i === activeIndex ? "step" : undefined}
                    onClick={() => setActiveIndex(i)}
                    className={`h-2 rounded-full transition-all ${
                      i === activeIndex ? "w-8 bg-[#c6a56c]" : "w-2 bg-white/25 hover:bg-white/40"
                    }`}
                  />
                ))}
              </div>
              <p className="text-center text-[11px] text-slate-500">
                {weekContext.label} · {weekContext.rangeHuman}
                {portfolioLabel ? ` · ${portfolioLabel}` : ""} · Use arrow keys or space to advance
              </p>
            </footer>
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-center text-slate-500">No data.</div>
        )}
      </div>
    </div>
  );
}

function ExecutiveSummaryView({
  model,
  compareNote,
}: {
  model: WeeklyPresentationModel;
  compareNote: string;
}) {
  const ex = model.executive;
  const cmp = model.comparisonAvailable;
  return (
    <div
      className="flex min-h-[min(100%,36rem)] flex-col justify-center rounded-2xl border-l-[6px] p-8 md:p-12"
      style={{
        borderLeftColor: "#c6a56c",
        background: "linear-gradient(160deg, #0c1e35 0%, #0a1628 55%, #081222 100%)",
      }}
    >
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#c6a56c]">
        ENEC · CIO Office
      </p>
      <h1 className="mt-3 text-3xl font-bold tracking-tight text-white md:text-4xl">
        Executive summary
      </h1>
      <p className="mt-2 text-sm text-slate-400">
        {model.weekLabel} · {model.rangeHuman}
        {model.portfolioLabel ? ` · ${model.portfolioLabel}` : ""}
      </p>
      {cmp ? <p className="mt-1 text-xs text-slate-500">{compareNote}</p> : null}

      <div
        className={`mt-10 grid gap-4 ${cmp ? "grid-cols-2 lg:grid-cols-4" : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-2"}`}
      >
        <SummaryTile
          label="Overall progress"
          value={ex.overallProgressPercent === null ? "—" : `${ex.overallProgressPercent}%`}
        />
        {cmp ? (
          <>
            <SummaryTile
              label="Weekly delta (avg)"
              value={
                ex.weeklyAvgDeltaPercent === null
                  ? "—"
                  : `${ex.weeklyAvgDeltaPercent > 0 ? "+" : ""}${ex.weeklyAvgDeltaPercent}%`
              }
            />
            <SummaryTile label="OKRs at risk" value={String(ex.atRiskOkrs)} />
            <SummaryTile label="OKRs improved" value={String(ex.improvedOkrs)} />
          </>
        ) : (
          <SummaryTile label="OKRs at risk" value={String(ex.atRiskOkrs)} />
        )}
      </div>
      {!cmp ? (
        <p className="mt-6 text-xs text-slate-500">
          Week-over-week comparison isn&apos;t available in this workspace. Slides show current progress and this
          week&apos;s updates only.
        </p>
      ) : ex.comparedOkrsCount === 0 ? (
        <p className="mt-6 text-xs text-slate-500">
          No week-over-week change could be calculated for OKRs in scope this week (missing snapshot data for
          some linked projects).
        </p>
      ) : null}
    </div>
  );
}

function SummaryTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.06] p-4">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-bold tabular-nums text-white md:text-3xl">{value}</p>
    </div>
  );
}

function ObjectiveSlideView({
  slide,
  comparisonAvailable,
}: {
  slide: PresObjectiveSlide;
  comparisonAvailable: boolean;
}) {
  return (
    <div
      className="flex min-h-[min(100%,36rem)] flex-col rounded-2xl border-l-[6px]"
      style={{
        borderLeftColor: "#c6a56c",
        background: "linear-gradient(160deg, #0c1e35 0%, #0a1628 55%, #081222 100%)",
      }}
    >
      <div className="shrink-0 border-b border-white/10 p-6 md:p-8">
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#c6a56c]">
          CIO Objective
        </p>
        <h2 className="mt-2 text-2xl font-bold leading-snug text-white md:text-3xl">{slide.title}</h2>
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-slate-300">
          <span>
            <span className="text-slate-500">Owner </span>
            {formatPersonLabel(slide.owner) || "—"}
          </span>
          <span className="text-slate-600">·</span>
          <span>
            <span className="text-slate-500">Progress </span>
            {slide.progressPercent === null ? "—" : `${slide.progressPercent}%`}
          </span>
          <span className="text-slate-600">·</span>
          <span
            className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${cioObjectiveStatusBadgeClass(slide.status)}`}
          >
            {slide.status}
          </span>
        </div>
        {slide.progressPercent !== null ? (
          <div className="mt-4 h-2 max-w-md overflow-hidden rounded-full bg-white/10">
            <div
              className={`h-full rounded-full ${progressFillClass(slide.progressPercent)}`}
              style={{ width: `${clampDisplayPercent(slide.progressPercent)}%` }}
            />
          </div>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-6 md:px-8 md:py-8">
        {slide.okrs.length === 0 ? (
          <p className="text-sm text-slate-500">No OKRs in scope for the selected portfolio.</p>
        ) : (
          <div className="space-y-10">
            {slide.okrs.map((okr) => (
              <section key={okr.okrId} className="border-b border-white/5 pb-10 last:border-0 last:pb-0">
                <h3 className="text-lg font-semibold text-white">{okr.okrName}</h3>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                  <span>
                    Owner {formatPersonLabel(okr.okrOwner) || "—"}
                  </span>
                  <span>
                    Target <span className="text-[#c6a56c]">{okr.targetLabel}</span>
                  </span>
                  {comparisonAvailable ? (
                    <span>
                      Weekly Δ{" "}
                      {okr.weeklyDeltaPercent === null
                        ? "—"
                        : `${okr.weeklyDeltaPercent > 0 ? "+" : ""}${okr.weeklyDeltaPercent}%`}
                    </span>
                  ) : null}
                </div>
                {okr.progressPercent !== null ? (
                  <div className="mt-3 h-1.5 max-w-md overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full rounded-full ${progressFillClass(okr.progressPercent)}`}
                      style={{ width: `${clampDisplayPercent(okr.progressPercent)}%` }}
                    />
                  </div>
                ) : null}
                <p className="mt-1 text-[11px] tabular-nums text-slate-500">
                  {okr.progressPercent === null ? "" : `${okr.progressPercent}% complete`}
                </p>

                <ul className="mt-6 space-y-5">
                  {okr.projects.map((p) => (
                    <li
                      key={p.projectId}
                      className="rounded-xl border border-white/10 bg-white/[0.04] p-4 md:p-5"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="font-semibold text-white">{p.projectName}</span>
                        <span className="text-[11px] text-slate-500">{p.portfolioLabel}</span>
                      </div>
                      <dl className="mt-3 space-y-2 text-sm">
                        <div>
                          <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                            Key updates
                          </dt>
                          <dd className="mt-0.5 text-slate-300">
                            {p.keyUpdate ?? (
                              <span className="italic text-slate-500">No update this week.</span>
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                            Look ahead
                          </dt>
                          <dd className="mt-0.5 text-slate-300">
                            {p.lookAhead ?? <span className="italic text-slate-500">—</span>}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                            Risks
                          </dt>
                          <dd className="mt-0.5 whitespace-pre-line text-slate-300">
                            {p.risksDisplay ?? <span className="italic text-slate-500">—</span>}
                          </dd>
                        </div>
                      </dl>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
