"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  assignPortfolioId,
  barLayoutInYear,
  barTone,
  barToneClasses,
  computeFocusKpis,
  isBehindSchedule,
  MONTH_LABELS_SHORT,
  parseLocalDate,
  periodWindow,
  projectActiveForExecutive,
  projectOverlapsWindow,
  todayPercentInYear,
  type BarTone,
  type TimelinePeriod,
} from "@/lib/cio-focus/timeline";
import { fetchPortfolios } from "@/lib/portfolios/db";
import {
  formatLastActivity,
  formatPersonLabel,
  formatStatusLabel,
} from "@/lib/projects/display";
import { fetchProjectUpdates, fetchProjects } from "@/lib/projects/db";
import { safeTrim } from "@/lib/projects/string-safe";
import type { Project } from "@/lib/projects/types";
import type { PortfolioRecord } from "@/lib/portfolios/types";

const UNASSIGNED_ID = "__unassigned__";

type DetailState = {
  project: Project;
  behind: boolean;
  tone: BarTone;
  riskSummary: string | null;
  riskLoading: boolean;
};

function filterProjectsForView(
  projects: Project[],
  portfolioSelection: string[],
  year: number,
  period: TimelinePeriod,
  portfolios: PortfolioRecord[],
): Project[] {
  const { start, end } = periodWindow(year, period);
  const fallbackStart = new Date(year, 0, 1);
  return projects.filter((p) => {
    if (!projectOverlapsWindow(p, start, end, fallbackStart)) return false;
    const { portfolioId, synthetic } = assignPortfolioId(p, portfolios);
    if (portfolioSelection.length === 0) return true;
    if (portfolioSelection.includes(portfolioId)) return true;
    if (synthetic && portfolioSelection.includes(UNASSIGNED_ID)) return true;
    return false;
  });
}

function buildGroups(
  filtered: Project[],
  portfolios: PortfolioRecord[],
  portfolioSelection: string[],
): {
  key: string;
  name: string;
  owner: string;
  projectCount: number;
  avgProgress: number | null;
  projects: Project[];
}[] {
  const activeOnly = filtered.filter(projectActiveForExecutive);
  const byPid = new Map<string, Project[]>();
  for (const p of activeOnly) {
    const { portfolioId } = assignPortfolioId(p, portfolios);
    if (!byPid.has(portfolioId)) byPid.set(portfolioId, []);
    byPid.get(portfolioId)!.push(p);
  }

  const registryRows = [...portfolios]
    .filter((pf) => portfolioSelection.length === 0 || portfolioSelection.includes(pf.id))
    .sort((a, b) =>
      safeTrim(a.name).localeCompare(safeTrim(b.name), undefined, { sensitivity: "base" }),
    )
    .map((pf) => {
      const list = byPid.get(pf.id) ?? [];
      const avg =
        list.length === 0
          ? null
          : Math.round((list.reduce((s, x) => s + x.progressPercent, 0) / list.length) * 10) / 10;
      return {
        key: pf.id,
        name: pf.name,
        owner: pf.owner,
        projectCount: list.length,
        avgProgress: avg,
        projects: list.sort((a, b) =>
          safeTrim(a.name).localeCompare(safeTrim(b.name), undefined, { sensitivity: "base" }),
        ),
      };
    });

  const syntheticEntries = [...byPid.entries()].filter(([k]) => k.startsWith("__other_"));
  const showUnassigned =
    portfolioSelection.length === 0 || portfolioSelection.includes(UNASSIGNED_ID);
  const otherRows =
    showUnassigned && syntheticEntries.length > 0
      ? syntheticEntries.map(([key, list]) => {
          const label =
            list[0] && safeTrim(list[0].deliveryPortfolio)
              ? safeTrim(list[0].deliveryPortfolio)
              : "Unassigned";
          const avg =
            list.length === 0
              ? null
              : Math.round((list.reduce((s, x) => s + x.progressPercent, 0) / list.length) * 10) / 10;
          return {
            key,
            name: label,
            owner: "—",
            projectCount: list.length,
            avgProgress: avg,
            projects: list.sort((a, b) =>
              safeTrim(a.name).localeCompare(safeTrim(b.name), undefined, { sensitivity: "base" }),
            ),
          };
        })
      : [];

  return [...registryRows, ...otherRows].filter((g) => g.projectCount > 0);
}

export function CioFocusView() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [portfolios, setPortfolios] = useState<PortfolioRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [year, setYear] = useState(() => new Date().getFullYear());
  const [period, setPeriod] = useState<TimelinePeriod>("all");
  const [portfolioSelection, setPortfolioSelection] = useState<string[]>([]);

  const [detail, setDetail] = useState<DetailState | null>(null);
  const riskCache = useRef<Map<string, string | null>>(new Map());

  const yearOptions = useMemo(() => {
    const y = new Date().getFullYear();
    return [y - 1, y, y + 1];
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [pr, pfr] = await Promise.all([fetchProjects(), fetchPortfolios()]);
    if (pr.error) {
      setError(pr.error.message);
      setProjects([]);
      setPortfolios([]);
      setLoading(false);
      return;
    }
    setProjects(pr.data);
    setPortfolios(pfr.error ? [] : pfr.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!detail) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDetail(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [detail]);

  const filtered = useMemo(
    () => filterProjectsForView(projects, portfolioSelection, year, period, portfolios),
    [projects, portfolioSelection, year, period, portfolios],
  );

  const kpis = useMemo(() => computeFocusKpis(filtered), [filtered]);

  const groups = useMemo(
    () => buildGroups(filtered, portfolios, portfolioSelection),
    [filtered, portfolios, portfolioSelection],
  );

  const today = new Date();
  const todayPct = todayPercentInYear(today, year);
  const fallbackStart = useMemo(() => new Date(year, 0, 1), [year]);

  const togglePortfolio = (id: string) => {
    setPortfolioSelection((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const selectAllPortfolios = () => setPortfolioSelection([]);

  const loadRiskFor = useCallback(async (projectId: string) => {
    const c = riskCache.current;
    if (c.has(projectId)) return c.get(projectId) ?? null;
    const { data, error: err } = await fetchProjectUpdates(projectId);
    if (err || !data.length) {
      c.set(projectId, null);
      return null;
    }
    const withRisks = data.find((u) => safeTrim(u.risks));
    const text = withRisks ? safeTrim(withRisks.risks) : null;
    c.set(projectId, text);
    return text;
  }, []);

  const openDetail = useCallback(
    async (p: Project, behind: boolean, tone: BarTone) => {
      setDetail({
        project: p,
        behind,
        tone,
        riskSummary: riskCache.current.has(p.id) ? riskCache.current.get(p.id) ?? null : null,
        riskLoading: !riskCache.current.has(p.id),
      });
      if (!riskCache.current.has(p.id)) {
        const r = await loadRiskFor(p.id);
        setDetail((cur) =>
          cur && cur.project.id === p.id
            ? { ...cur, riskSummary: r, riskLoading: false }
            : cur,
        );
      }
    },
    [loadRiskFor],
  );

  if (loading && projects.length === 0) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-sm text-slate-500">
        Loading CIO Focus Time line…
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-8">
        <p className="text-sm text-red-600">{error}</p>
      </div>
    );
  }

  return (
    <div className="min-h-full bg-slate-50 pb-16">
      <div className="border-b border-slate-200 bg-white px-6 py-6 md:px-10">
        <div className="mx-auto w-full max-w-[1920px]">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#8b7355]">
            CIO Office
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">
            CIO Focus Time line
          </h1>
          <p className="mt-2 max-w-3xl text-sm text-slate-600">
            Timeline of delivery across portfolios. Bars show planned window (start → target end). Schedule
            variance highlights work tracking behind a linear expectation.
          </p>

          <div className="mt-6 flex flex-wrap items-end gap-4 border-t border-slate-100 pt-6">
            <div className="min-w-[12rem] flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Portfolios
              </p>
              <p className="mt-1 text-xs text-slate-500">Multi-select · empty = all</p>
              <div className="mt-2 flex max-h-32 flex-wrap gap-2 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/80 p-2">
                <button
                  type="button"
                  onClick={selectAllPortfolios}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                    portfolioSelection.length === 0
                      ? "bg-slate-900 text-white"
                      : "bg-white text-slate-700 ring-1 ring-slate-200"
                  }`}
                >
                  All
                </button>
                {portfolios.map((pf) => (
                  <button
                    key={pf.id}
                    type="button"
                    onClick={() => togglePortfolio(pf.id)}
                    className={`max-w-[11rem] truncate rounded-lg px-2.5 py-1 text-xs font-semibold ${
                      portfolioSelection.includes(pf.id)
                        ? "bg-slate-900 text-white"
                        : "bg-white text-slate-700 ring-1 ring-slate-200"
                    }`}
                  >
                    {pf.name}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => togglePortfolio(UNASSIGNED_ID)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                    portfolioSelection.includes(UNASSIGNED_ID)
                      ? "bg-slate-900 text-white"
                      : "bg-white text-slate-700 ring-1 ring-slate-200"
                  }`}
                >
                  Unassigned
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="focus-year" className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Year
              </label>
              <select
                id="focus-year"
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className="mt-2 block h-10 w-32 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 shadow-sm"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="focus-period"
                className="text-[11px] font-semibold uppercase tracking-wide text-slate-500"
              >
                Month / quarter
              </label>
              <select
                id="focus-period"
                value={period}
                onChange={(e) => setPeriod(e.target.value as TimelinePeriod)}
                className="mt-2 block h-10 min-w-[10rem] rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 shadow-sm"
              >
                <option value="all">Full year</option>
                <option value="Q1">Q1</option>
                <option value="Q2">Q2</option>
                <option value="Q3">Q3</option>
                <option value="Q4">Q4</option>
                <option value="1">January</option>
                <option value="2">February</option>
                <option value="3">March</option>
                <option value="4">April</option>
                <option value="5">May</option>
                <option value="6">June</option>
                <option value="7">July</option>
                <option value="8">August</option>
                <option value="9">September</option>
                <option value="10">October</option>
                <option value="11">November</option>
                <option value="12">December</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[1920px] px-6 py-8 md:px-10">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Kpi title="Total active projects" value={String(kpis.totalActive)} />
          <Kpi
            title="% on track"
            value={kpis.pctOnTrack === null ? "—" : `${kpis.pctOnTrack}%`}
          />
          <Kpi title="At risk" value={String(kpis.atRisk)} />
          <Kpi
            title="Avg progress"
            value={kpis.avgProgress === null ? "—" : `${kpis.avgProgress}%`}
          />
        </div>

        <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-4 rounded bg-emerald-500" /> On track
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-4 rounded bg-amber-400" /> At risk
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-4 rounded bg-rose-500" /> Delayed / blocked
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-4 rounded bg-slate-400" /> Not started
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-4 rounded bg-emerald-500 ring-2 ring-rose-600 ring-offset-1" />
            Behind schedule (ring)
          </span>
        </div>

        <div className="mt-8 overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="min-w-[920px] p-4 md:p-6">
            <div className="grid grid-cols-[minmax(200px,240px)_1fr] gap-4">
              <div />
              <div className="relative grid grid-cols-12 gap-0 border-b border-slate-100 pb-2">
                {MONTH_LABELS_SHORT.map((m) => (
                  <div
                    key={m}
                    className="border-l border-slate-100 pl-1 text-center text-[10px] font-bold uppercase tracking-wide text-slate-500 first:border-l-0"
                  >
                    {m}
                  </div>
                ))}
                {todayPct !== null ? (
                  <div
                    className="pointer-events-none absolute bottom-0 top-0 z-20 w-px bg-rose-600 shadow-[2px_0_0_rgba(244,63,94,0.35)]"
                    style={{ left: `${todayPct}%` }}
                    title="Today"
                  >
                    <span className="absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-rose-600 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
                      Today
                    </span>
                  </div>
                ) : null}
              </div>
            </div>

            {groups.length === 0 ? (
              <p className="py-12 text-center text-sm text-slate-500">
                No projects overlap the selected year and period with current filters.
              </p>
            ) : (
              groups.map((g) => (
                <section key={g.key} className="mt-6 border-t border-slate-100 pt-6 first:mt-2 first:border-t-0 first:pt-0">
                  <div className="mb-3">
                    <h2 className="text-sm font-bold text-slate-900">{g.name}</h2>
                    <p className="mt-1 text-xs text-slate-600">
                      <span className="font-medium text-slate-800">Director:</span>{" "}
                      {g.owner === "—" ? "—" : formatPersonLabel(g.owner) || g.owner}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {g.projectCount} project{g.projectCount === 1 ? "" : "s"}
                      {g.avgProgress !== null ? ` · ${g.avgProgress}% avg` : ""}
                    </p>
                  </div>

                  <div className="space-y-1">
                    {g.projects.map((p) => {
                      const behind = isBehindSchedule(p, today);
                      const tone = barTone(p);
                      const layout = barLayoutInYear(p, year, fallbackStart);
                      if (!layout) return null;
                      const barClass = barToneClasses(tone, behind);
                      const title = `${p.name} · ${p.progressPercent}% · ${formatStatusLabel(p.status)}${behind ? " · Behind schedule" : ""}`;

                      return (
                        <div
                          key={p.id}
                          className="grid grid-cols-[minmax(200px,240px)_1fr] items-center gap-4 py-1"
                        >
                          <div className="min-w-0">
                            <Link
                              href={`/projects/${p.id}`}
                              className="truncate text-sm font-medium text-slate-900 hover:text-[#7d6644] hover:underline"
                            >
                              {p.name}
                            </Link>
                          </div>
                          <div className="relative h-9">
                            <div className="absolute inset-0 grid grid-cols-12">
                              {MONTH_LABELS_SHORT.map((m) => (
                                <div key={m} className="border-l border-slate-100/90 first:border-l-0" />
                              ))}
                            </div>
                            {todayPct !== null ? (
                              <div
                                className="pointer-events-none absolute bottom-0 top-0 z-20 w-0.5 bg-rose-600"
                                style={{ left: `${todayPct}%` }}
                              />
                            ) : null}
                            <button
                              type="button"
                              title={title}
                              onClick={() => void openDetail(p, behind, tone)}
                              className="absolute top-1/2 z-[5] h-6 -translate-y-1/2 rounded-md text-left shadow-sm transition hover:brightness-95 focus:outline-none focus:ring-2 focus:ring-slate-400"
                              style={{
                                left: `${layout.leftPct}%`,
                                width: `${layout.widthPct}%`,
                                minWidth: "4px",
                              }}
                            >
                              <span className={`block h-full w-full rounded-md ${barClass}`} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))
            )}
          </div>
        </div>
      </div>

      {detail ? (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/20 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Project detail"
          onClick={() => setDetail(null)}
        >
          <div
            className="flex h-full max-h-[90vh] w-full max-w-md flex-col rounded-2xl border border-slate-200 bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="border-b border-slate-100 px-5 py-4">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Project</p>
              <h3 className="mt-1 text-lg font-bold text-slate-900">{detail.project.name}</h3>
              <Link
                href={`/projects/${detail.project.id}`}
                className="mt-2 inline-block text-xs font-semibold text-[#9a7b4c] hover:underline"
              >
                Open project →
              </Link>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-sm">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Progress
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
                  {detail.project.progressPercent}%
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Owner
                </p>
                <p className="mt-1 text-slate-800">
                  {detail.project.owner
                    ? formatPersonLabel(detail.project.owner) || detail.project.owner
                    : "—"}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Last update
                </p>
                <p className="mt-1 text-slate-800">
                  {detail.project.lastUpdateAt
                    ? formatLastActivity(detail.project.lastUpdateAt)
                    : "—"}
                </p>
                {safeTrim(detail.project.lastUpdate) ? (
                  <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-slate-600">
                    {safeTrim(detail.project.lastUpdate)}
                  </p>
                ) : null}
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Risk summary
                </p>
                {detail.riskLoading ? (
                  <p className="mt-1 text-xs text-slate-500">Loading…</p>
                ) : safeTrim(detail.riskSummary ?? "") ? (
                  <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">
                    {safeTrim(detail.riskSummary ?? "")}
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-slate-500">
                    No risk text in recent updates. Delivery status:{" "}
                    <span className="font-medium text-slate-700">
                      {formatStatusLabel(detail.project.status)}
                    </span>
                    {detail.behind ? (
                      <span className="mt-2 block font-medium text-rose-700">
                        Behind schedule vs linear plan.
                      </span>
                    ) : null}
                  </p>
                )}
              </div>
              {detail.behind ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                  <span className="font-semibold">Schedule signal:</span> progress is trailing a straight-line
                  expectation to the target end date (8% tolerance).
                </div>
              ) : null}
            </div>
            <div className="border-t border-slate-100 px-5 py-3">
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Kpi({ title, value }: { title: string; value: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{title}</p>
      <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">{value}</p>
    </div>
  );
}
