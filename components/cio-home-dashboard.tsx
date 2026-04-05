"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { cioObjectiveStatusBadgeClass } from "@/lib/cio-objectives/display";
import { fetchCioObjectives } from "@/lib/cio-objectives/db";
import { computeCioHomeModel, type CioHomeModel } from "@/lib/dashboard/cio-home-model";
import {
  clampDisplayPercent,
  formatSignedPercent,
} from "@/lib/executive/progress-insight";
import { fetchOkrListRows } from "@/lib/okrs/db";
import { addISOWeeks, isoWeekEndExclusive, toISOWeekCalendar } from "@/lib/portfolio/iso-week";
import {
  fetchPortfolioProgressAsOf,
  fetchPortfolioProgressPairs,
  fetchProjects,
} from "@/lib/projects/db";
import { fetchPortfolios } from "@/lib/portfolios/db";
import { collectFilteredProjectIds } from "@/lib/reports/weekly-presentation-model";

function KpiCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">{label}</p>
      <p className="mt-3 text-2xl font-bold tabular-nums tracking-tight text-slate-900">{value}</p>
      {hint ? <p className="mt-2 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}

function MovementBar({
  label,
  count,
  accent,
}: {
  label: string;
  count: number;
  accent: "emerald" | "rose" | "slate";
}) {
  const accentClass =
    accent === "emerald"
      ? "bg-emerald-500/90"
      : accent === "rose"
        ? "bg-rose-500/90"
        : "bg-slate-400/80";
  return (
    <div className="flex flex-1 flex-col rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
      <p className="text-xs font-medium text-slate-600">{label}</p>
      <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900">{count}</p>
      <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full rounded-full ${accentClass}`} style={{ width: "100%" }} />
      </div>
    </div>
  );
}

function SignalDot({ signal }: { signal: "green" | "yellow" | "red" }) {
  const cls =
    signal === "green"
      ? "bg-emerald-500"
      : signal === "red"
        ? "bg-rose-500"
        : "bg-amber-400";
  return <span className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${cls}`} title={signal} />;
}

export function CioHomeDashboard() {
  const [model, setModel] = useState<CioHomeModel | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const weekCtx = useMemo(() => {
    const selected = toISOWeekCalendar(new Date());
    const compare = addISOWeeks(selected.weekYear, selected.week, -1);
    return {
      selectedEnd: isoWeekEndExclusive(selected.weekYear, selected.week),
      compareEnd: isoWeekEndExclusive(compare.weekYear, compare.week),
    };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [objRes, okrRes, projRes, pfRes] = await Promise.all([
      fetchCioObjectives(),
      fetchOkrListRows(),
      fetchProjects(),
      fetchPortfolios(),
    ]);

    if (objRes.error) {
      setError(objRes.error.message);
      setModel(null);
      setLoading(false);
      return;
    }
    if (okrRes.error) {
      setError(okrRes.error.message);
      setModel(null);
      setLoading(false);
      return;
    }
    if (projRes.error) {
      setError(projRes.error.message);
      setModel(null);
      setLoading(false);
      return;
    }

    const projects = projRes.data;
    const okrRows = okrRes.data;
    const portfolios = pfRes.error ? [] : pfRes.data;
    const projectById = new Map(projects.map((p) => [p.id, p]));
    const linkedIds = collectFilteredProjectIds(okrRows, null, projectById);

    const [pairRes, selRes, cmpRes] = await Promise.all([
      linkedIds.length === 0
        ? Promise.resolve({ data: {} as Record<string, { latest: number; previous: number | null }>, error: null })
        : fetchPortfolioProgressPairs(linkedIds),
      linkedIds.length === 0
        ? Promise.resolve({ data: {}, error: null as Error | null })
        : fetchPortfolioProgressAsOf(linkedIds, weekCtx.selectedEnd),
      linkedIds.length === 0
        ? Promise.resolve({ data: {}, error: null as Error | null })
        : fetchPortfolioProgressAsOf(linkedIds, weekCtx.compareEnd),
    ]);

    const comparisonAvailable = linkedIds.length > 0 && !selRes.error && !cmpRes.error;
    const selData = selRes.error ? {} : (selRes.data ?? {});
    const cmpData = cmpRes.error ? {} : (cmpRes.data ?? {});
    const pairs = pairRes.error ? {} : (pairRes.data ?? {});

    const built = computeCioHomeModel(
      objRes.data,
      okrRows,
      projects,
      portfolios,
      selData,
      cmpData,
      comparisonAvailable,
      pairs,
    );
    setModel(built);
    setLoading(false);
  }, [weekCtx.selectedEnd, weekCtx.compareEnd]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !model) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-sm text-slate-500">
        Loading executive view…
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

  if (!model) return null;

  const { kpis, weeklyMovement, comparisonAvailable } = model;
  const deltaStr =
    kpis.weeklyDeltaPercent === null
      ? "—"
      : formatSignedPercent(kpis.weeklyDeltaPercent, 1);
  const overallStr = kpis.overallProgressPercent === null ? "—" : `${kpis.overallProgressPercent}%`;

  return (
    <div className="min-h-full bg-gradient-to-b from-slate-100/80 to-slate-50 pb-12 pt-8">
      <div className="mx-auto max-w-7xl px-6 md:px-8">
        <header className="border-b border-slate-200/80 pb-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#8b7355]">
                CIO Office
              </p>
              <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 md:text-4xl">
                Executive dashboard
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
                Decision-focused view: momentum, risk, and delivery concentration. Data blends live roll-ups with
                weekly and snapshot deltas when history is available.
              </p>
            </div>
            <Link
              href="/reports/weekly-executive"
              className="shrink-0 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
            >
              Open CIO Huddle deck →
            </Link>
          </div>
        </header>

        <section className="mt-10">
          <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Executive KPIs</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <KpiCard label="Overall progress" value={overallStr} />
            <KpiCard
              label="Weekly delta (avg)"
              value={deltaStr}
              hint={comparisonAvailable ? "ISO week vs prior week" : "From latest progress snapshots"}
            />
            <KpiCard label="At-risk objectives" value={String(kpis.atRiskObjectives)} />
            <KpiCard
              label="Stagnant OKRs"
              value={String(kpis.stagnantOkrs)}
              hint="Flat vs prior snapshot"
            />
            <KpiCard label="Improved this week" value={String(kpis.improvedThisWeek)} />
            <KpiCard label="No movement" value={String(kpis.noMovementOkrs)} hint="Within ±0.05% band" />
          </div>
        </section>

        <section className="mt-12">
          <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Weekly movement</h2>
          <p className="mt-1 text-sm text-slate-600">OKR roll-ups with a comparable week or snapshot delta</p>
          <div className="mt-4 flex flex-col gap-4 md:flex-row">
            <MovementBar label="Improved" count={weeklyMovement.improved} accent="emerald" />
            <MovementBar label="Declined" count={weeklyMovement.declined} accent="rose" />
            <MovementBar label="No change" count={weeklyMovement.noChange} accent="slate" />
          </div>
        </section>

        <section className="mt-12">
          <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Critical alerts</h2>
          <div className="mt-4 rounded-2xl border border-slate-200/90 bg-white shadow-sm">
            {model.alerts.length === 0 ? (
              <p className="p-6 text-sm text-slate-500">No critical items surfaced with current thresholds.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {model.alerts.map((a) => (
                  <li key={a.id}>
                    <Link
                      href={a.href}
                      className="flex flex-col gap-1 px-5 py-4 transition hover:bg-slate-50/80 md:flex-row md:items-center md:justify-between"
                    >
                      <div className="flex items-start gap-3">
                        <span
                          className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
                            a.severity === "critical" ? "bg-rose-500" : "bg-amber-500"
                          }`}
                        />
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{a.label}</p>
                          <p className="mt-0.5 text-sm font-medium text-slate-900">{a.detail}</p>
                        </div>
                      </div>
                      <span className="text-xs font-semibold text-[#9a7b4c] md:shrink-0">View →</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <div className="mt-12 grid gap-10 lg:grid-cols-2">
          <section>
            <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
              Objectives overview
            </h2>
            <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-3">Objective</th>
                    <th className="px-4 py-3 text-right">Progress</th>
                    <th className="px-4 py-3 text-right">Weekly Δ</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {model.objectives.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/50">
                      <td className="max-w-[200px] px-4 py-3">
                        <Link
                          href={`/cio-objectives/${row.id}`}
                          className="font-medium text-slate-900 hover:text-[#7d6644]"
                        >
                          {row.title}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-800">
                        {row.progressPercent === null ? "—" : `${row.progressPercent}%`}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {row.weeklyDeltaPercent === null ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <span
                            className={
                              row.weeklyDeltaPercent > 0.05
                                ? "font-semibold text-emerald-700"
                                : row.weeklyDeltaPercent < -0.05
                                  ? "font-semibold text-rose-700"
                                  : "text-slate-600"
                            }
                          >
                            {formatSignedPercent(row.weeklyDeltaPercent, 1)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${cioObjectiveStatusBadgeClass(row.status)}`}
                        >
                          {row.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
              Portfolio summary
            </h2>
            <div className="mt-4 space-y-3">
              {model.portfolios.length === 0 ? (
                <p className="text-sm text-slate-500">No portfolios in registry.</p>
              ) : (
                model.portfolios.map((p) => (
                  <Link
                    key={p.id}
                    href={`/portfolios/${p.id}`}
                    className="flex items-center justify-between rounded-2xl border border-slate-200/90 bg-white px-5 py-4 shadow-sm transition hover:border-slate-300 hover:bg-slate-50/50"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <SignalDot signal={p.signal} />
                      <span className="truncate font-medium text-slate-900">{p.name}</span>
                    </div>
                    <span className="shrink-0 tabular-nums text-sm font-semibold text-slate-800">
                      {p.progressPercent === null ? "—" : `${p.progressPercent}%`}
                    </span>
                  </Link>
                ))
              )}
            </div>
          </section>
        </div>

        <section className="mt-12">
          <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
            Top & bottom projects
          </h2>
          <p className="mt-1 text-sm text-slate-600">Active OKR-linked work (excludes completed / cancelled)</p>
          <div className="mt-4 grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Highest progress</p>
              <ul className="mt-4 space-y-3">
                {model.topProjects.length === 0 ? (
                  <li className="text-sm text-slate-500">No qualifying projects.</li>
                ) : (
                  model.topProjects.map((p) => (
                    <li key={p.id}>
                      <Link
                        href={`/projects/${p.id}`}
                        className="flex items-center justify-between gap-3 rounded-xl border border-transparent px-2 py-2 hover:border-slate-100 hover:bg-slate-50/80"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-900">{p.name}</p>
                          <p className="text-xs text-slate-500">{p.portfolioLabel}</p>
                        </div>
                        <span className="shrink-0 text-sm font-bold tabular-nums text-emerald-800">
                          {clampDisplayPercent(p.progress)}%
                        </span>
                      </Link>
                    </li>
                  ))
                )}
              </ul>
            </div>
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-rose-800">Lowest progress</p>
              <ul className="mt-4 space-y-3">
                {model.bottomProjects.length === 0 ? (
                  <li className="text-sm text-slate-500">No qualifying projects.</li>
                ) : (
                  model.bottomProjects.map((p) => (
                    <li key={p.id}>
                      <Link
                        href={`/projects/${p.id}`}
                        className="flex items-center justify-between gap-3 rounded-xl border border-transparent px-2 py-2 hover:border-slate-100 hover:bg-slate-50/80"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-900">{p.name}</p>
                          <p className="text-xs text-slate-500">{p.portfolioLabel}</p>
                        </div>
                        <span className="shrink-0 text-sm font-bold tabular-nums text-rose-800">
                          {clampDisplayPercent(p.progress)}%
                        </span>
                      </Link>
                    </li>
                  ))
                )}
              </ul>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
