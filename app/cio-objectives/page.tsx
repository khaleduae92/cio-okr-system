"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { cioObjectiveStatusBadgeClass } from "@/lib/cio-objectives/display";
import { fetchCioObjectives } from "@/lib/cio-objectives/db";
import { computeCioObjectivesPageKpis } from "@/lib/cio-objectives/kpis";
import { enrichCioObjectiveRows, type CioObjectiveListRow } from "@/lib/cio-objectives/rollups";
import type { CioObjectiveRecord } from "@/lib/cio-objectives/types";
import { clampDisplayPercent } from "@/lib/executive/progress-insight";
import { fetchOkrListRows } from "@/lib/okrs/db";
import type { OkrListRow } from "@/lib/okrs/types";
import { fetchPortfolios } from "@/lib/portfolios/db";
import { formatEntityLabel, formatPersonLabel } from "@/lib/projects/display";
import { safeTrim } from "@/lib/projects/string-safe";
import { CioObjectiveFormModal } from "./CioObjectiveFormModal";

function progressFillClass(percent: number) {
  const p = clampDisplayPercent(percent);
  if (p < 30) return "bg-red-500";
  if (p < 70) return "bg-orange-500";
  return "bg-emerald-500";
}

export default function CioObjectivesPage() {
  const [rows, setRows] = useState<CioObjectiveListRow[]>([]);
  const [okrRows, setOkrRows] = useState<OkrListRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalResetKey, setModalResetKey] = useState(0);
  const [editingObjective, setEditingObjective] = useState<CioObjectiveRecord | null>(null);
  const [portfolioNameById, setPortfolioNameById] = useState<Map<string, string>>(
    () => new Map(),
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const [objRes, okrRes, pfRes] = await Promise.all([
      fetchCioObjectives(),
      fetchOkrListRows(),
      fetchPortfolios(),
    ]);
    if (objRes.error) {
      setLoadError(objRes.error.message);
      setRows([]);
      setOkrRows([]);
      setLoading(false);
      return;
    }
    if (okrRes.error) {
      setLoadError(okrRes.error.message);
      setRows([]);
      setOkrRows([]);
      setLoading(false);
      return;
    }
    setOkrRows(okrRes.data);
    setRows(enrichCioObjectiveRows(objRes.data, okrRes.data));
    setPortfolioNameById(
      new Map((pfRes.error ? [] : pfRes.data).map((p) => [p.id, p.name])),
    );
    setLoading(false);
  }, []);

  useEffect(() => {
    queueMicrotask(() => void loadAll());
  }, [loadAll]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(t);
  }, [notice]);

  const kpis = useMemo(() => computeCioObjectivesPageKpis(rows, okrRows), [rows, okrRows]);

  const okrPickerRows = useMemo(
    () =>
      okrRows.map((r) => ({
        id: r.id,
        name: r.name,
        period: r.period,
        objectiveId: r.objectiveId,
      })),
    [okrRows],
  );

  const objectiveTitleById = useMemo(() => new Map(rows.map((r) => [r.id, r.title])), [rows]);

  function openAdd() {
    setEditingObjective(null);
    setModalResetKey((k) => k + 1);
    setModalOpen(true);
  }

  function openEdit(row: CioObjectiveListRow) {
    setEditingObjective(row);
    setModalResetKey((k) => k + 1);
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    setEditingObjective(null);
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
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 md:text-4xl">
              CIO Objectives
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600 md:text-base">
              Strategic layer above OKRs: progress rolls up automatically from linked OKR delivery
              roll-ups.
            </p>
          </div>
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex shrink-0 items-center justify-center rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-slate-900/10 transition hover:bg-slate-800 disabled:opacity-50"
            disabled={loading && !loadError}
          >
            Add Objective
          </button>
        </div>

        {loadError ? (
          <div
            className="mb-6 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            role="alert"
          >
            {loadError}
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

        {!loadError && !loading ? (
          <section className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6 sm:gap-4">
            <KpiCard label="Total objectives" value={String(kpis.totalObjectives)} accent="border-l-slate-500" />
            <KpiCard label="Active" value={String(kpis.activeObjectives)} accent="border-l-emerald-600" />
            <KpiCard
              label="Linked OKRs"
              value={String(kpis.totalLinkedOkrs)}
              accent="border-l-indigo-500"
            />
            <KpiCard
              label="Linked projects"
              value={String(kpis.totalLinkedProjects)}
              accent="border-l-sky-500"
            />
            <KpiCard
              label="Avg progress"
              value={kpis.averageProgress === null ? "—" : `${kpis.averageProgress}%`}
              accent="border-l-violet-500"
            />
            <KpiCard
              label="Objectives at risk"
              value={String(kpis.objectivesAtRisk)}
              accent="border-l-amber-500"
            />
          </section>
        ) : null}

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
            <p className="text-sm font-medium text-slate-500">Loading objectives…</p>
          </div>
        ) : loadError ? null : rows.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
            <p className="text-sm font-medium text-slate-700">No CIO objectives yet</p>
            <p className="mt-2 text-sm text-slate-500">
              Add an objective or run the migration that seeds <code className="rounded bg-slate-100 px-1">cio_objectives</code>.
            </p>
            <button
              type="button"
              onClick={openAdd}
              className="mt-6 inline-flex items-center justify-center rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-md transition hover:bg-slate-800"
            >
              Add Objective
            </button>
          </div>
        ) : (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="min-w-[1120px] w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-3 py-3 sm:px-4">Objective</th>
                    <th className="min-w-[8rem] px-3 py-3 sm:px-4">Portfolio</th>
                    <th className="whitespace-nowrap px-3 py-3 sm:px-4">Owner</th>
                    <th className="min-w-[180px] px-3 py-3 sm:px-4">Progress</th>
                    <th className="whitespace-nowrap px-3 py-3 text-center tabular-nums sm:px-4">OKRs</th>
                    <th className="whitespace-nowrap px-3 py-3 text-center tabular-nums sm:px-4">
                      Projects
                    </th>
                    <th className="whitespace-nowrap px-3 py-3 sm:px-4">Status</th>
                    <th className="whitespace-nowrap px-3 py-3 sm:px-4">Last update</th>
                    <th className="whitespace-nowrap px-3 py-3 sm:px-4">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((row) => (
                    <tr key={row.id} className="bg-white transition hover:bg-slate-50/80">
                      <td className="max-w-[320px] px-3 py-3 align-top sm:px-4">
                        <Link
                          href={`/cio-objectives/${row.id}`}
                          className="font-semibold text-slate-900 underline-offset-2 hover:text-slate-700 hover:underline"
                        >
                          {safeTrim(row.title) || "—"}
                        </Link>
                      </td>
                      <td className="max-w-[10rem] px-3 py-3 align-top sm:px-4">
                        {safeTrim(row.portfolioId) ? (
                          <Link
                            href={`/portfolios/${row.portfolioId}`}
                            className="text-sm font-medium text-[#9a7b4c] underline-offset-2 hover:underline"
                          >
                            {formatEntityLabel(portfolioNameById.get(row.portfolioId) ?? "") ||
                              "Portfolio"}
                          </Link>
                        ) : (
                          <span className="text-xs font-medium text-amber-800">Not set</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 align-top text-slate-700 sm:px-4">
                        {formatPersonLabel(row.owner) || "—"}
                      </td>
                      <td className="px-3 py-3 align-top sm:px-4">
                        {row.calculatedProgress === null ? (
                          <span className="text-xs text-slate-400">—</span>
                        ) : (
                          <div className="flex min-w-0 max-w-[14rem] flex-col gap-1">
                            <div className="h-2 min-w-[64px] overflow-hidden rounded-full bg-slate-100">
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
                      <td className="whitespace-nowrap px-3 py-3 text-center tabular-nums text-slate-800 sm:px-4">
                        {row.okrsCount}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-center tabular-nums text-slate-800 sm:px-4">
                        {row.projectsCount}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 align-top sm:px-4">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${cioObjectiveStatusBadgeClass(row.status)}`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 align-top text-slate-600 sm:px-4">
                        {row.lastUpdateDisplay}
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
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <p className="mt-8 text-center text-xs text-slate-500">
          OKRs and weights live in{" "}
          <Link href="/okrs" className="font-semibold text-slate-700 underline-offset-2 hover:underline">
            OKRs
          </Link>
          ; delivery in{" "}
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
        <CioObjectiveFormModal
          key={`${modalResetKey}-${editingObjective?.id ?? "new"}`}
          onClose={closeModal}
          editing={editingObjective}
          okrOptions={okrPickerRows}
          objectiveTitleById={objectiveTitleById}
          onSaved={() => {
            void loadAll();
            setNotice(editingObjective ? "Objective updated." : "Objective added.");
          }}
        />
      ) : null}
    </main>
  );
}

function KpiCard({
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
      className={`flex min-h-[5rem] flex-col justify-between rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:min-h-[5.5rem] sm:p-4 ${accent} border-l-[3px]`}
    >
      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
      <p className="my-1 text-xl font-bold tabular-nums tracking-tight text-slate-900 sm:text-2xl">
        {value}
      </p>
    </div>
  );
}
