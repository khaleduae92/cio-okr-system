"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { cioObjectiveStatusBadgeClass } from "@/lib/cio-objectives/display";
import { fetchCioObjectiveById } from "@/lib/cio-objectives/db";
import { enrichCioObjectiveRows } from "@/lib/cio-objectives/rollups";
import type { CioObjectiveRecord } from "@/lib/cio-objectives/types";
import { clampDisplayPercent } from "@/lib/executive/progress-insight";
import { fetchOkrListRows } from "@/lib/okrs/db";
import { okrStatusBadgeClass } from "@/lib/okrs/display";
import type { OkrListRow } from "@/lib/okrs/types";
import { formatEntityLabel, formatPersonLabel } from "@/lib/projects/display";
import { safeTrim } from "@/lib/projects/string-safe";

function progressFillClass(percent: number) {
  const p = clampDisplayPercent(percent);
  if (p < 30) return "bg-red-500";
  if (p < 70) return "bg-orange-500";
  return "bg-emerald-500";
}

function isAtRiskOkr(status: string): boolean {
  return safeTrim(status).toLowerCase() === "at risk";
}

export default function CioObjectiveDetailPage() {
  const params = useParams();
  const id = typeof params.id === "string" ? params.id : "";

  const [objective, setObjective] = useState<CioObjectiveRecord | null>(null);
  const [okrRows, setOkrRows] = useState<OkrListRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!safeTrim(id)) {
      setLoadError("Missing objective id.");
      setObjective(null);
      setOkrRows([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    const [objRes, okrRes] = await Promise.all([
      fetchCioObjectiveById(id),
      fetchOkrListRows(),
    ]);
    if (objRes.error) {
      setLoadError(objRes.error.message);
      setObjective(null);
      setOkrRows([]);
      setLoading(false);
      return;
    }
    if (!objRes.data) {
      setLoadError("Objective not found.");
      setObjective(null);
      setOkrRows([]);
      setLoading(false);
      return;
    }
    if (okrRes.error) {
      setLoadError(okrRes.error.message);
      setObjective(objRes.data);
      setOkrRows([]);
      setLoading(false);
      return;
    }
    setObjective(objRes.data);
    setOkrRows(okrRes.data);
    setLoading(false);
  }, [id]);

  useEffect(() => {
    queueMicrotask(() => void loadAll());
  }, [loadAll]);

  const linkedOkrs = useMemo(
    () => okrRows.filter((r) => safeTrim(r.objectiveId) === safeTrim(id)),
    [okrRows, id],
  );

  const listRow = useMemo(() => {
    if (!objective) return null;
    const enriched = enrichCioObjectiveRows([objective], okrRows);
    return enriched[0] ?? null;
  }, [objective, okrRows]);

  const summary = useMemo(() => {
    const n = linkedOkrs.length;
    if (n === 0) {
      return {
        totalOkrs: 0,
        totalProjects: 0,
        avgProgress: null as number | null,
        atRisk: 0,
      };
    }
    const projectIds = new Set<string>();
    for (const k of linkedOkrs) {
      for (const w of k.rollupWeights) projectIds.add(w.projectId);
    }
    const sumP = linkedOkrs.reduce((s, k) => s + k.calculatedProgress, 0);
    const avgProgress = Math.round((sumP / n) * 10) / 10;
    const atRisk = linkedOkrs.filter((k) => isAtRiskOkr(k.status)).length;
    return {
      totalOkrs: n,
      totalProjects: projectIds.size,
      avgProgress,
      atRisk,
    };
  }, [linkedOkrs]);

  return (
    <main className="min-h-full bg-gradient-to-b from-slate-100 via-slate-50 to-white pb-12 pt-6 md:pb-16 md:pt-8">
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <Link
          href="/cio-objectives"
          className="text-sm font-medium text-slate-500 transition hover:text-slate-800"
        >
          ← CIO Objectives
        </Link>

        {loadError ? (
          <div
            className="mt-6 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            role="alert"
          >
            {loadError}
          </div>
        ) : null}

        {loading ? (
          <p className="mt-8 text-sm text-slate-500">Loading…</p>
        ) : !objective || !listRow ? null : (
          <>
            <header className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">
                {safeTrim(objective.title) || "—"}
              </h1>
              <p className="mt-2 text-sm text-slate-600">
                Year {objective.year}
                {safeTrim(objective.period) ? ` · ${safeTrim(objective.period)}` : ""}
              </p>
              {safeTrim(objective.portfolioId) ? (
                <p className="mt-2 text-sm text-slate-600">
                  <span className="font-medium text-slate-800">Portfolio: </span>
                  <Link
                    href={`/portfolios/${objective.portfolioId}`}
                    className="font-semibold text-[#9a7b4c] underline-offset-2 hover:underline"
                  >
                    View in registry
                  </Link>
                </p>
              ) : null}
              {safeTrim(objective.description) ? (
                <p className="mt-4 max-w-3xl text-sm leading-relaxed text-slate-600">
                  {safeTrim(objective.description)}
                </p>
              ) : null}
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <span
                  className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${cioObjectiveStatusBadgeClass(objective.status)}`}
                >
                  {objective.status}
                </span>
                <span className="text-sm text-slate-500">
                  Last update: {listRow.lastUpdateDisplay}
                </span>
              </div>
              <div className="mt-6 max-w-md">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Roll-up progress
                </p>
                {listRow.calculatedProgress === null ? (
                  <p className="mt-2 text-sm text-slate-500">No linked OKRs yet.</p>
                ) : (
                  <>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${progressFillClass(listRow.calculatedProgress)}`}
                        style={{ width: `${clampDisplayPercent(listRow.calculatedProgress)}%` }}
                      />
                    </div>
                    <p className="mt-2 text-lg font-bold tabular-nums text-slate-900">
                      {listRow.calculatedProgress}%
                    </p>
                    <p className="mt-1 text-xs text-slate-500">Average of linked OKR roll-ups.</p>
                  </>
                )}
              </div>
            </header>

            <section className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-100 px-4 py-3 sm:px-5">
                <h2 className="text-sm font-semibold text-slate-900">Linked OKRs</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Progress and status from the OKR registry; project counts from weighted links.
                </p>
              </div>
              <div className="overflow-x-auto">
                {linkedOkrs.length === 0 ? (
                  <p className="px-4 py-8 text-center text-sm text-slate-500 sm:px-5">
                    No OKRs assigned to this objective yet. Link OKRs from{" "}
                    <Link
                      href="/cio-objectives"
                      className="font-semibold text-slate-700 underline-offset-2 hover:underline"
                    >
                      CIO Objectives
                    </Link>{" "}
                    (Edit) or the{" "}
                    <Link href="/okrs" className="font-semibold text-slate-700 underline-offset-2 hover:underline">
                      OKRs
                    </Link>{" "}
                    screen.
                  </p>
                ) : (
                  <table className="min-w-[720px] w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        <th className="px-3 py-3 sm:px-4">OKR</th>
                        <th className="min-w-[140px] px-3 py-3 sm:px-4">Progress</th>
                        <th className="whitespace-nowrap px-3 py-3 sm:px-4">Status</th>
                        <th className="whitespace-nowrap px-3 py-3 text-center tabular-nums sm:px-4">
                          Projects
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {linkedOkrs.map((row) => (
                        <tr key={row.id} className="bg-white">
                          <td className="max-w-[280px] px-3 py-3 align-top sm:px-4">
                            <span className="font-semibold text-slate-900">
                              {formatEntityLabel(row.name) || row.name}
                            </span>
                          </td>
                          <td className="px-3 py-3 align-top sm:px-4">
                            {row.linkedProjectsCount === 0 ? (
                              <span className="text-xs text-slate-400">—</span>
                            ) : (
                              <div className="flex max-w-[12rem] flex-col gap-1">
                                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                                  <div
                                    className={`h-full rounded-full ${progressFillClass(row.calculatedProgress)}`}
                                    style={{
                                      width: `${clampDisplayPercent(row.calculatedProgress)}%`,
                                    }}
                                  />
                                </div>
                                <span className="text-xs font-semibold tabular-nums text-slate-800">
                                  {row.calculatedProgress}%
                                </span>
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
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </section>

            <section className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
              <SummaryCard label="Total OKRs" value={String(summary.totalOkrs)} accent="border-l-slate-500" />
              <SummaryCard
                label="Total projects"
                value={String(summary.totalProjects)}
                accent="border-l-indigo-500"
              />
              <SummaryCard
                label="Avg progress"
                value={summary.avgProgress === null ? "—" : `${summary.avgProgress}%`}
                accent="border-l-emerald-600"
              />
              <SummaryCard
                label="At risk OKRs"
                value={String(summary.atRisk)}
                accent="border-l-amber-500"
              />
            </section>

            <p className="mt-8 text-xs text-slate-500">
              Owner on file: {formatPersonLabel(objective.owner) || "—"} · Year {objective.year}
              {safeTrim(objective.period) ? ` · ${safeTrim(objective.period)}` : ""}
            </p>
          </>
        )}
      </div>
    </main>
  );
}

function SummaryCard({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent: string;
}) {
  return (
    <div
      className={`rounded-xl border border-slate-200 bg-white p-4 shadow-sm ${accent} border-l-[3px]`}
    >
      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
      <p className="mt-2 text-xl font-bold tabular-nums text-slate-900">{value}</p>
    </div>
  );
}
