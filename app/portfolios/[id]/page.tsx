"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { formatSignedPercent } from "@/lib/executive/progress-insight";
import { addISOWeeks, isoWeekEndExclusive, toISOWeekCalendar } from "@/lib/portfolio/iso-week";
import {
  computePortfolioDashboardMetrics,
  linkedProjectsForPortfolio,
  portfolioProjectDisplayProgress,
  portfolioProjectHistoryDelta,
  portfolioProjectWeeklyDelta,
  type PortfolioSignal,
  type PortfolioTrend,
  type ProgressPairsMap,
} from "@/lib/portfolios/dashboard-metrics";
import { fetchPortfolioById } from "@/lib/portfolios/db";
import { portfolioRecordStatusBadgeClass } from "@/lib/portfolios/display";
import { enrichPortfolioRow, formatPortfolioOwnerLabel } from "@/lib/portfolios/rollups";
import { fetchOkrPickerList, fetchOkrProjectLinkPairs, type OkrProjectLinkPair } from "@/lib/okrs/db";
import {
  fetchPortfolioProgressAsOf,
  fetchPortfolioProgressPairs,
  fetchProjects,
} from "@/lib/projects/db";
import { formatEntityLabel, formatLastActivity, formatStatusLabel, projectStatusBadgeClass } from "@/lib/projects/display";
import { safeTrim } from "@/lib/projects/string-safe";
import type { PortfolioRecord } from "@/lib/portfolios/types";
import type { Project } from "@/lib/projects/types";

function portfolioHeaderShell(status: string): { card: string; wash: string } {
  const s = safeTrim(status).toLowerCase();
  if (s === "active") {
    return {
      card: "border-emerald-200/60 bg-gradient-to-br from-emerald-50/80 via-white to-white",
      wash: "from-emerald-500/14 via-emerald-400/6 to-transparent",
    };
  }
  if (s === "on hold") {
    return {
      card: "border-amber-200/70 bg-gradient-to-br from-amber-50/80 via-white to-white",
      wash: "from-amber-400/16 via-amber-300/6 to-transparent",
    };
  }
  return {
    card: "border-slate-200/80 bg-gradient-to-br from-slate-50 via-white to-white",
    wash: "from-slate-400/12 via-slate-300/5 to-transparent",
  };
}

function progressFillClass(percent: number) {
  const p = Math.min(100, Math.max(0, percent));
  if (p < 30) return "bg-red-500";
  if (p < 70) return "bg-orange-500";
  return "bg-emerald-500";
}

function trendBadgeClass(t: PortfolioTrend): string {
  switch (t) {
    case "Improving":
      return "bg-emerald-50 text-emerald-900 ring-emerald-200/80";
    case "Declining":
      return "bg-red-50 text-red-900 ring-red-200/80";
    default:
      return "bg-slate-50 text-slate-700 ring-slate-200/80";
  }
}

function signalBadgeClass(s: PortfolioSignal): string {
  switch (s) {
    case "green":
      return "bg-emerald-100 text-emerald-900 ring-emerald-300/80";
    case "red":
      return "bg-red-100 text-red-900 ring-red-300/80";
    default:
      return "bg-amber-100 text-amber-950 ring-amber-200/80";
  }
}

function SectionCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm md:p-8">
      <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
      {description ? <p className="mt-1 text-sm text-slate-600">{description}</p> : null}
      <div className="mt-6">{children}</div>
    </section>
  );
}

function KpiTile({
  label,
  value,
  hint,
  accent,
}: {
  label: string;
  value: string;
  hint: string;
  accent: string;
}) {
  return (
    <div
      className={`rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm ${accent} border-l-[3px]`}
    >
      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">{value}</p>
      <p className="mt-1 text-xs text-slate-500">{hint}</p>
    </div>
  );
}

export default function PortfolioDetailPage() {
  const params = useParams();
  const rawId = params?.id;
  const id = typeof rawId === "string" ? rawId : Array.isArray(rawId) ? rawId[0] : "";

  const [portfolio, setPortfolio] = useState<PortfolioRecord | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [okrLinks, setOkrLinks] = useState<OkrProjectLinkPair[]>([]);
  const [okrPicker, setOkrPicker] = useState<{ id: string; name: string }[]>([]);
  const [pairs, setPairs] = useState<ProgressPairsMap>({});
  const [asOfSelected, setAsOfSelected] = useState<Record<string, number>>({});
  const [asOfCompare, setAsOfCompare] = useState<Record<string, number>>({});

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [metricsError, setMetricsError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) {
      setLoading(false);
      setPortfolio(null);
      setError(null);
      return;
    }
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      setMetricsError(null);
      const [pf, pj, okrL, pick] = await Promise.all([
        fetchPortfolioById(id),
        fetchProjects(),
        fetchOkrProjectLinkPairs(),
        fetchOkrPickerList(),
      ]);
      if (cancelled) return;
      if (pf.error) {
        setError(pf.error.message);
        setPortfolio(null);
        setLoading(false);
        return;
      }
      if (!pf.data) {
        setPortfolio(null);
        setError(null);
        setLoading(false);
        return;
      }
      setPortfolio(pf.data);
      if (pj.error) setProjects([]);
      else setProjects(pj.data);
      if (okrL.error) setOkrLinks([]);
      else setOkrLinks(okrL.data);
      if (pick.error) setOkrPicker([]);
      else setOkrPicker(pick.data);

      const linked = linkedProjectsForPortfolio(pf.data, pj.error ? [] : pj.data);
      const linkedIds = linked.map((p) => p.id);
      if (linkedIds.length === 0) {
        setPairs({});
        setAsOfSelected({});
        setAsOfCompare({});
        setLoading(false);
        return;
      }
      const selected = toISOWeekCalendar(new Date());
      const compare = addISOWeeks(selected.weekYear, selected.week, -1);
      const selectedEnd = isoWeekEndExclusive(selected.weekYear, selected.week);
      const compareEnd = isoWeekEndExclusive(compare.weekYear, compare.week);
      const [pr, sel, cmp] = await Promise.all([
        fetchPortfolioProgressPairs(linkedIds),
        fetchPortfolioProgressAsOf(linkedIds, selectedEnd),
        fetchPortfolioProgressAsOf(linkedIds, compareEnd),
      ]);
      if (cancelled) return;
      const errMsg = pr.error?.message ?? sel.error?.message ?? cmp.error?.message ?? null;
      if (errMsg) setMetricsError(errMsg);
      setPairs(pr.error ? {} : pr.data);
      setAsOfSelected(sel.error ? {} : sel.data);
      setAsOfCompare(cmp.error ? {} : cmp.data);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const okrNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const o of okrPicker) {
      m.set(o.id, safeTrim(o.name) || "OKR");
    }
    return m;
  }, [okrPicker]);

  const baseRollup = useMemo(() => {
    if (!portfolio) return null;
    return enrichPortfolioRow(portfolio, projects, okrLinks);
  }, [portfolio, projects, okrLinks]);

  const metrics = useMemo(() => {
    if (!portfolio) return null;
    return computePortfolioDashboardMetrics(
      portfolio,
      projects,
      pairs,
      asOfSelected,
      asOfCompare,
      okrLinks,
      okrNameById,
    );
  }, [portfolio, projects, pairs, asOfSelected, asOfCompare, okrLinks, okrNameById]);

  const linked = useMemo(() => {
    if (!portfolio) return [];
    return linkedProjectsForPortfolio(portfolio, projects);
  }, [portfolio, projects]);

  const shell = portfolio ? portfolioHeaderShell(portfolio.status) : null;
  const pct = metrics?.overallProgressPercent ?? baseRollup?.overallProgressPercent ?? null;

  const lastActivityLine = useMemo(() => {
    if (linked.length === 0) return "—";
    const timestamps = linked
      .map((p) => safeTrim(p.lastUpdatedAt || p.lastUpdateAt || p.createdAt))
      .filter(Boolean)
      .sort((a, b) => new Date(b).getTime() - new Date(a).getTime());
    return timestamps.length > 0 ? formatLastActivity(timestamps[0]) : "—";
  }, [linked]);

  const weekPhrase = "Current ISO week vs prior week (history before each week end)";

  if (!id) {
    return (
      <main className="min-h-full bg-gradient-to-b from-slate-100 via-slate-50 to-white pb-16 pt-6 md:pt-8">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <p className="text-sm text-slate-600">Missing portfolio id.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-full bg-gradient-to-b from-slate-100 via-slate-50 to-white pb-16 pt-6 md:pt-8">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <Link
          href="/portfolios"
          className="text-sm font-medium text-slate-500 transition hover:text-slate-800"
        >
          ← Portfolios
        </Link>

        {loading && (
          <div className="mt-10 rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
            <p className="text-sm text-slate-500">Loading portfolio…</p>
          </div>
        )}

        {!loading && error && (
          <div className="mt-6 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        )}

        {!loading && !error && !portfolio && (
          <div className="mt-10 rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
            <p className="text-sm font-medium text-slate-700">Portfolio not found.</p>
            <Link
              href="/portfolios"
              className="mt-4 inline-block text-sm font-semibold text-slate-600 underline-offset-2 hover:underline"
            >
              Back to portfolios
            </Link>
          </div>
        )}

        {!loading && !error && portfolio && shell && metrics && baseRollup ? (
          <>
            {metricsError ? (
              <div
                className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
                role="status"
              >
                Progress history / weekly snapshots partially unavailable ({metricsError}). Some deltas
                may show “—”.
              </div>
            ) : null}

            <header
              className={`relative mt-8 rounded-3xl border shadow-md shadow-slate-900/5 ${shell.card}`}
            >
              <div
                className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl"
                aria-hidden
              >
                <div
                  className={`absolute inset-x-0 top-0 h-36 bg-gradient-to-b ${shell.wash}`}
                />
              </div>
              <div className="relative px-6 pb-8 pt-6 md:px-10 md:pb-10 md:pt-8">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${portfolioRecordStatusBadgeClass(portfolio.status)}`}
                  >
                    {portfolio.status}
                  </span>
                  <span
                    className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ${signalBadgeClass(metrics.signal)}`}
                  >
                    Signal: {metrics.signal}
                  </span>
                  <span
                    className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${trendBadgeClass(metrics.trend)}`}
                  >
                    {metrics.trend}
                  </span>
                </div>

                <div className="mt-6 min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Portfolio
                  </p>
                  <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900 md:text-4xl">
                    {formatEntityLabel(portfolio.name) || portfolio.name}
                  </h1>
                  <p className="mt-2 text-sm text-slate-600">
                    <span className="font-medium text-slate-800">Owner</span>
                    {": "}
                    {formatPortfolioOwnerLabel(portfolio.owner)}
                  </p>
                  {portfolio.description ? (
                    <p className="mt-2 max-w-3xl text-sm text-slate-600">{portfolio.description}</p>
                  ) : null}
                </div>

                <div className="mt-8 flex flex-wrap items-end justify-between gap-6">
                  <div>
                    <p className="text-xs font-medium text-slate-500">Overall progress</p>
                    <p className="mt-1 text-3xl font-bold tabular-nums text-slate-900 md:text-4xl">
                      {pct == null ? "—" : `${pct}`}
                      {pct != null ? (
                        <span className="text-xl font-semibold text-slate-500 md:text-2xl">%</span>
                      ) : null}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      From <span className="font-medium text-slate-700">project_progress_history</span>{" "}
                      (latest per project), else live %
                    </p>
                  </div>
                  <div className="text-left sm:text-right">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Last update
                    </p>
                    <p className="mt-0.5 text-sm font-medium tabular-nums text-slate-800">
                      {lastActivityLine}
                    </p>
                  </div>
                </div>

                {pct != null ? (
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
                ) : null}

                <div className="mt-4 rounded-xl border border-white/50 bg-white/50 px-3 py-2 backdrop-blur-sm md:px-4">
                  <p className="text-xs text-slate-600">
                    <span className="font-semibold text-slate-800">Δ vs prior snapshot</span>
                    {metrics.deltaVsPriorSnapshot == null ? (
                      <span className="text-slate-400"> — </span>
                    ) : (
                      <span
                        className={`ml-1 font-bold tabular-nums ${
                          metrics.deltaVsPriorSnapshot > 0
                            ? "text-emerald-600"
                            : metrics.deltaVsPriorSnapshot < 0
                              ? "text-red-600"
                              : "text-slate-600"
                        }`}
                      >
                        {formatSignedPercent(metrics.deltaVsPriorSnapshot)}
                      </span>
                    )}
                    <span className="text-slate-400">
                      {" "}
                      (mean across projects with two history points, n={metrics.comparedSnapshotsCount})
                    </span>
                  </p>
                </div>
              </div>
            </header>

            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <KpiTile
                label="Total projects"
                value={String(baseRollup.projectsCount)}
                hint="Delivery portfolio name match"
                accent="border-l-indigo-500"
              />
              <KpiTile
                label="Linked OKRs"
                value={String(baseRollup.okrsCount)}
                hint="Distinct via okr_project_links"
                accent="border-l-violet-500"
              />
              <KpiTile
                label="At-risk projects"
                value={String(metrics.atRiskProjectsCount)}
                hint="Delivery status"
                accent="border-l-amber-500"
              />
              <KpiTile
                label="Avg weekly Δ"
                value={
                  metrics.weeklyAvgDelta == null
                    ? "—"
                    : `${metrics.weeklyAvgDelta > 0 ? "+" : ""}${metrics.weeklyAvgDelta}%`
                }
                hint={weekPhrase}
                accent="border-l-cyan-600"
              />
            </div>

            <div className="mt-10 space-y-10">
              <SectionCard
                title="Projects in this portfolio"
                description="Progress uses the latest saved point in project_progress_history when present."
              >
                {linked.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    No projects list this portfolio as their delivery portfolio. Update projects in{" "}
                    <Link href="/projects" className="font-semibold text-slate-700 underline-offset-2 hover:underline">
                      Projects
                    </Link>
                    .
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="min-w-[720px] w-full text-left text-sm">
                      <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-3 py-2.5">Project</th>
                          <th className="px-3 py-2.5">Status</th>
                          <th className="px-3 py-2.5 text-right tabular-nums">Progress</th>
                          <th className="px-3 py-2.5 text-right tabular-nums">Δ history</th>
                          <th className="px-3 py-2.5 text-right tabular-nums">Δ week</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {linked.map((p) => {
                          const disp = portfolioProjectDisplayProgress(p, pairs);
                          const hDelta = portfolioProjectHistoryDelta(p, pairs);
                          const wDelta = portfolioProjectWeeklyDelta(p, asOfSelected, asOfCompare);
                          return (
                            <tr key={p.id} className="bg-white">
                              <td className="px-3 py-2.5 font-medium">
                                <Link
                                  href={`/projects/${p.id}`}
                                  className="text-slate-900 underline-offset-2 hover:underline"
                                >
                                  {formatEntityLabel(p.name) || p.name}
                                </Link>
                              </td>
                              <td className="px-3 py-2.5">
                                <span
                                  className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${projectStatusBadgeClass(p.status)}`}
                                >
                                  {formatStatusLabel(p.status)}
                                </span>
                              </td>
                              <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-slate-900">
                                {disp}%
                              </td>
                              <td className="px-3 py-2.5 text-right text-xs tabular-nums">
                                {hDelta == null ? (
                                  <span className="text-slate-400">—</span>
                                ) : (
                                  <span
                                    className={
                                      hDelta > 0
                                        ? "font-semibold text-emerald-600"
                                        : hDelta < 0
                                          ? "font-semibold text-red-600"
                                          : "text-slate-600"
                                    }
                                  >
                                    {formatSignedPercent(hDelta)}
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2.5 text-right text-xs tabular-nums">
                                {wDelta == null ? (
                                  <span className="text-slate-400">—</span>
                                ) : (
                                  <span
                                    className={
                                      wDelta > 0
                                        ? "font-semibold text-emerald-600"
                                        : wDelta < 0
                                          ? "font-semibold text-red-600"
                                          : "text-slate-600"
                                    }
                                  >
                                    {formatSignedPercent(wDelta)}
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </SectionCard>

              <SectionCard
                title="OKRs linked through these projects"
                description="Registry OKRs tied via okr_project_links; contribution is coverage and average delivery %."
              >
                {metrics.expansion.okrBreakdown.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    No OKR links yet. Link projects from project detail or the{" "}
                    <Link href="/okrs" className="font-semibold text-slate-700 underline-offset-2 hover:underline">
                      OKRs
                    </Link>{" "}
                    screen.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {metrics.expansion.okrBreakdown.map((o) => (
                      <li
                        key={o.okrId}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/80 px-4 py-3"
                      >
                        <div>
                          <p className="font-semibold text-slate-900">
                            {formatEntityLabel(o.okrName) || o.okrName}
                          </p>
                          <p className="text-xs text-slate-500">
                            {o.linkedProjectCount} project{o.linkedProjectCount === 1 ? "" : "s"} in
                            this portfolio
                          </p>
                        </div>
                        <p className="text-sm font-semibold tabular-nums text-slate-700">
                          Avg delivery{" "}
                          {o.avgLinkedProgress == null ? "—" : `${o.avgLinkedProgress}%`}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </SectionCard>

              <SectionCard title="Weekly movement" description={weekPhrase}>
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="rounded-2xl border border-slate-100 bg-emerald-50/60 px-4 py-4">
                    <p className="text-[11px] font-semibold uppercase text-emerald-800">Improved</p>
                    <p className="mt-2 text-3xl font-bold tabular-nums text-emerald-700">
                      {metrics.weeklyImproved}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-100 bg-red-50/60 px-4 py-4">
                    <p className="text-[11px] font-semibold uppercase text-red-800">Declined</p>
                    <p className="mt-2 text-3xl font-bold tabular-nums text-red-700">
                      {metrics.weeklyDeclined}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-100 bg-slate-50 px-4 py-4">
                    <p className="text-[11px] font-semibold uppercase text-slate-600">No movement</p>
                    <p className="mt-2 text-3xl font-bold tabular-nums text-slate-700">
                      {metrics.weeklyFlat}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">|Δ| ≤ 0.05pp week-over-week</p>
                  </div>
                </div>
                <p className="mt-4 text-xs text-slate-500">
                  No-movement projects (weekly, |Δ| &lt; 0.5pp):{" "}
                  <span className="font-semibold text-slate-700">{metrics.noMovementProjectsCount}</span>
                  {" · "}
                  Stagnant on history (|Δ| &lt; 0.5pp with prior snapshot):{" "}
                  <span className="font-semibold text-slate-700">{metrics.stagnantProjectsCount}</span>
                </p>
              </SectionCard>

              <SectionCard
                title="Performance lens"
                description="Based on history-based progress % within this portfolio."
              >
                <div className="grid gap-4 md:grid-cols-3">
                  <div className="rounded-2xl border border-slate-200 bg-white p-4">
                    <p className="text-[11px] font-semibold uppercase text-slate-500">Top project</p>
                    {metrics.expansion.topProject ? (
                      <>
                        <Link
                          href={`/projects/${metrics.expansion.topProject.id}`}
                          className="mt-2 block font-semibold text-slate-900 underline-offset-2 hover:underline"
                        >
                          {formatEntityLabel(metrics.expansion.topProject.name) ||
                            metrics.expansion.topProject.name}
                        </Link>
                        <p className="mt-1 text-sm tabular-nums text-slate-600">
                          {metrics.expansion.topProject.progress}%
                        </p>
                      </>
                    ) : (
                      <p className="mt-2 text-sm text-slate-500">—</p>
                    )}
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-4">
                    <p className="text-[11px] font-semibold uppercase text-slate-500">Lowest project</p>
                    {metrics.expansion.worstProject ? (
                      <>
                        <Link
                          href={`/projects/${metrics.expansion.worstProject.id}`}
                          className="mt-2 block font-semibold text-slate-900 underline-offset-2 hover:underline"
                        >
                          {formatEntityLabel(metrics.expansion.worstProject.name) ||
                            metrics.expansion.worstProject.name}
                        </Link>
                        <p className="mt-1 text-sm tabular-nums text-slate-600">
                          {metrics.expansion.worstProject.progress}%
                        </p>
                      </>
                    ) : (
                      <p className="mt-2 text-sm text-slate-500">—</p>
                    )}
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 md:col-span-1">
                    <p className="text-[11px] font-semibold uppercase text-slate-500">
                      Stagnant projects
                    </p>
                    {metrics.expansion.stagnantProjects.length === 0 ? (
                      <p className="mt-2 text-sm text-slate-500">None flagged.</p>
                    ) : (
                      <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-sm">
                        {metrics.expansion.stagnantProjects.map((s) => (
                          <li key={s.id}>
                            <Link
                              href={`/projects/${s.id}`}
                              className="font-medium text-slate-800 underline-offset-2 hover:underline"
                            >
                              {formatEntityLabel(s.name) || s.name}
                            </Link>
                            <span className="ml-1 text-xs tabular-nums text-slate-400">
                              {formatSignedPercent(s.progressDelta)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </SectionCard>
            </div>
          </>
        ) : null}
      </div>
    </main>
  );
}
