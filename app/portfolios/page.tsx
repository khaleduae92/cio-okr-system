"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { deletePortfolio, fetchPortfolios } from "@/lib/portfolios/db";
import { portfolioRecordStatusBadgeClass } from "@/lib/portfolios/display";
import { distinctOkrCountForProjects, portfolioRelevantProjectIds } from "@/lib/portfolios/dashboard-metrics";
import {
  enrichPortfolioRow,
  formatPortfolioOwnerLabel,
  type EnrichedPortfolioRow,
} from "@/lib/portfolios/rollups";
import { fetchOkrProjectLinkPairs, type OkrProjectLinkPair } from "@/lib/okrs/db";
import { fetchProjects } from "@/lib/projects/db";
import { formatEntityLabel } from "@/lib/projects/display";
import { safeTrim } from "@/lib/projects/string-safe";
import type { PortfolioRecord } from "@/lib/portfolios/types";
import type { Project } from "@/lib/projects/types";
import { PortfolioFormModal } from "./PortfolioFormModal";

function portfolioProgressFillClass(percent: number) {
  const p = Math.min(100, Math.max(0, percent));
  if (p < 30) return "bg-red-500";
  if (p < 70) return "bg-orange-500";
  return "bg-emerald-500";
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

export default function PortfoliosPage() {
  const [portfolios, setPortfolios] = useState<PortfolioRecord[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [okrProjectLinks, setOkrProjectLinks] = useState<OkrProjectLinkPair[]>([]);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [projectsLoadError, setProjectsLoadError] = useState<string | null>(null);
  const [okrLinksLoadError, setOkrLinksLoadError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalResetKey, setModalResetKey] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [modalInitial, setModalInitial] = useState<PortfolioRecord | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setLoadError(null);
      setProjectsLoadError(null);
      setOkrLinksLoadError(null);
      const [pf, pj, okrL] = await Promise.all([
        fetchPortfolios(),
        fetchProjects(),
        fetchOkrProjectLinkPairs(),
      ]);
      if (cancelled) return;
      if (pf.error) {
        setLoadError(pf.error.message);
        setPortfolios([]);
      } else {
        setPortfolios(pf.data);
      }
      if (pj.error) {
        setProjects([]);
        setProjectsLoadError(pj.error.message);
      } else {
        setProjects(pj.data);
      }
      if (okrL.error) {
        setOkrProjectLinks([]);
        setOkrLinksLoadError(okrL.error.message);
      } else {
        setOkrProjectLinks(okrL.data);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    if (!actionError) return;
    const t = window.setTimeout(() => setActionError(null), 8000);
    return () => window.clearTimeout(t);
  }, [actionError]);

  const enriched = useMemo((): EnrichedPortfolioRow[] => {
    return portfolios.map((p) => enrichPortfolioRow(p, projects, okrProjectLinks));
  }, [portfolios, projects, okrProjectLinks]);

  const relevantIds = useMemo(
    () => portfolioRelevantProjectIds(portfolios, projects),
    [portfolios, projects],
  );

  const kpis = useMemo(() => {
    const total = enriched.length;
    const active = enriched.filter((r) => safeTrim(r.status).toLowerCase() === "active").length;
    const totalProjects = enriched.reduce((s, r) => s + r.projectsCount, 0);
    const totalOkrs = distinctOkrCountForProjects(new Set(relevantIds), okrProjectLinks);
    const atRiskPortfolios = enriched.filter((r) => r.hasAtRiskProject).length;
    const progresses = enriched
      .map((r) => r.overallProgressPercent)
      .filter((x): x is number => x != null && Number.isFinite(x));
    const avgProgress =
      progresses.length > 0
        ? Math.round((progresses.reduce((a, b) => a + b, 0) / progresses.length) * 10) / 10
        : null;
    return { total, active, totalProjects, totalOkrs, atRiskPortfolios, avgProgress };
  }, [enriched, relevantIds, okrProjectLinks]);

  function openAddModal() {
    setEditingId(null);
    setModalInitial(null);
    setModalResetKey((k) => k + 1);
    setModalOpen(true);
  }

  function openEditModal(row: PortfolioRecord) {
    setEditingId(row.id);
    setModalInitial(row);
    setModalResetKey((k) => k + 1);
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    setEditingId(null);
    setModalInitial(null);
  }

  function handleSaved(saved: PortfolioRecord) {
    const isEdit = editingId != null;
    if (isEdit && editingId) {
      setPortfolios((prev) => prev.map((x) => (x.id === editingId ? saved : x)));
      setNotice("Portfolio updated.");
    } else {
      setPortfolios((prev) => [saved, ...prev]);
      setNotice("Portfolio added.");
    }
  }

  async function handleDelete(row: PortfolioRecord) {
    const ok = window.confirm(
      `Delete portfolio “${row.name}”? Projects in the inventory are not removed; they keep their delivery portfolio label.`,
    );
    if (!ok) return;
    setActionError(null);
    const { error } = await deletePortfolio(row.id);
    if (error) {
      setActionError(error.message);
      return;
    }
    const refreshed = await fetchPortfolios();
    if (refreshed.error) {
      setActionError(
        `Portfolio was deleted, but the list could not be refreshed: ${refreshed.error.message}`,
      );
      setPortfolios((prev) => prev.filter((p) => p.id !== row.id));
      return;
    }
    setPortfolios(refreshed.data);
    setNotice("Portfolio removed.");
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
              Portfolios
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600 md:text-base">
              Executive overview of registry portfolios. Open a row for delivery analytics, history
              movement, and OKR coverage. Projects match when their delivery portfolio name equals a
              portfolio here.
            </p>
          </div>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex shrink-0 items-center justify-center rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-slate-900/10 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            disabled={loading && !loadError}
          >
            Add portfolio
          </button>
        </div>

        {loadError ? (
          <div
            className="mb-6 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            role="alert"
          >
            {loadError}
            <p className="mt-2 text-xs text-red-700/90">
              If the database is not migrated yet, run the Supabase migration that creates the{" "}
              <code className="rounded bg-red-100 px-1">portfolios</code> table.
            </p>
          </div>
        ) : null}

        {actionError && !loadError ? (
          <div
            className="mb-6 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            role="alert"
          >
            {actionError}
          </div>
        ) : null}

        {projectsLoadError && !loadError ? (
          <div
            className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
            role="status"
          >
            Project rollups could not be loaded ({projectsLoadError}). Counts and progress may be
            incomplete.
          </div>
        ) : null}

        {okrLinksLoadError && !loadError ? (
          <div
            className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
            role="status"
          >
            OKR link data could not be loaded ({okrLinksLoadError}). OKR counts may show 0.
          </div>
        ) : null}

        {notice && !loadError ? (
          <div
            className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
            role="status"
          >
            {notice}
          </div>
        ) : null}

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
            <p className="text-sm font-medium text-slate-500">Loading portfolios…</p>
          </div>
        ) : loadError ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
            <p className="text-sm text-slate-500">Portfolios could not be loaded.</p>
          </div>
        ) : portfolios.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
            <p className="text-sm font-medium text-slate-700">No portfolios yet</p>
            <p className="mt-2 text-sm text-slate-500">
              Add a portfolio, then align project delivery portfolio names. See{" "}
              <Link href="/projects" className="font-semibold text-slate-800 underline-offset-2 hover:underline">
                Projects
              </Link>
              .
            </p>
            <button
              type="button"
              onClick={openAddModal}
              className="mt-6 inline-flex items-center justify-center rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-md transition hover:bg-slate-800"
            >
              Add portfolio
            </button>
          </div>
        ) : (
          <>
            <section className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-6">
              <KpiCard
                label="Total portfolios"
                value={String(kpis.total)}
                accent="border-l-slate-700"
                sub="In registry"
              />
              <KpiCard
                label="Active"
                value={String(kpis.active)}
                accent="border-l-emerald-500"
                sub="Status = Active"
              />
              <KpiCard
                label="Total projects"
                value={String(kpis.totalProjects)}
                accent="border-l-indigo-500"
                sub="Matched by name"
              />
              <KpiCard
                label="Total OKRs"
                value={String(kpis.totalOkrs)}
                accent="border-l-violet-500"
                sub="Via okr_project_links"
              />
              <KpiCard
                label="At-risk portfolios"
                value={String(kpis.atRiskPortfolios)}
                accent="border-l-amber-500"
                sub="≥1 at-risk project"
              />
              <KpiCard
                label="Avg progress"
                value={kpis.avgProgress == null ? "—" : `${kpis.avgProgress}%`}
                accent="border-l-teal-500"
                sub="Mean across portfolios"
              />
            </section>

            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-100 px-4 py-3 sm:px-5">
                <h2 className="text-sm font-semibold text-slate-900">All portfolios</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Select a portfolio name or <span className="font-medium">View</span> for full CIO
                  analytics.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-[860px] w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <th className="whitespace-nowrap px-3 py-3 sm:px-4">Portfolio</th>
                      <th className="whitespace-nowrap px-3 py-3 sm:px-4">Owner</th>
                      <th className="whitespace-nowrap px-3 py-3 sm:px-4">Status</th>
                      <th className="whitespace-nowrap px-3 py-3 text-center tabular-nums sm:px-4">
                        Projects
                      </th>
                      <th className="whitespace-nowrap px-3 py-3 text-center tabular-nums sm:px-4">
                        OKRs
                      </th>
                      <th className="min-w-[140px] whitespace-nowrap px-3 py-3 sm:px-4">
                        Overall progress
                      </th>
                      <th className="whitespace-nowrap px-3 py-3 sm:px-4">Last update</th>
                      <th className="whitespace-nowrap px-3 py-3 sm:px-4">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {enriched.map((row) => {
                      const pct = row.overallProgressPercent;
                      return (
                        <tr key={row.id} className="bg-white transition hover:bg-slate-50/80">
                          <td className="max-w-[240px] px-3 py-3 align-top sm:px-4">
                            <Link
                              href={`/portfolios/${row.id}`}
                              className="font-semibold text-slate-900 underline-offset-2 hover:underline"
                            >
                              {formatEntityLabel(row.name) || row.name}
                            </Link>
                            {row.description ? (
                              <p className="mt-1 line-clamp-2 text-xs text-slate-500">
                                {row.description}
                              </p>
                            ) : null}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 align-top text-slate-700 sm:px-4">
                            {formatPortfolioOwnerLabel(row.owner)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 align-top sm:px-4">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${portfolioRecordStatusBadgeClass(row.status)}`}
                            >
                              {row.status}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-center tabular-nums text-slate-800 sm:px-4">
                            {row.projectsCount}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-center tabular-nums text-slate-700 sm:px-4">
                            {row.okrsCount}
                          </td>
                          <td className="px-3 py-3 align-top sm:px-4">
                            {pct == null ? (
                              <span className="text-slate-400">—</span>
                            ) : (
                              <div className="flex min-w-[7rem] items-center gap-2">
                                <div className="h-2 min-w-[56px] flex-1 overflow-hidden rounded-full bg-slate-100">
                                  <div
                                    className={`h-full rounded-full shadow-sm ${portfolioProgressFillClass(pct)}`}
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                                <span className="w-10 shrink-0 text-right text-xs font-bold tabular-nums text-slate-800">
                                  {pct}%
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 align-top text-xs text-slate-600 sm:px-4">
                            {row.lastUpdateDisplay}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 align-top sm:px-4">
                            <div className="flex flex-wrap gap-1.5">
                              <Link
                                href={`/portfolios/${row.id}`}
                                className="rounded-md px-2 py-1 text-[11px] font-semibold text-slate-800 ring-1 ring-slate-200 transition hover:bg-slate-100"
                              >
                                View
                              </Link>
                              <button
                                type="button"
                                onClick={() => openEditModal(row)}
                                className="rounded-md px-2 py-1 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200 transition hover:bg-slate-100"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDelete(row)}
                                className="rounded-md px-2 py-1 text-[11px] font-semibold text-red-700 ring-1 ring-red-200/80 transition hover:bg-red-50"
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            <p className="mt-6 text-center text-xs text-slate-500">
              Delivery detail:{" "}
              <Link
                href="/projects"
                className="font-semibold text-slate-700 underline-offset-2 hover:underline"
              >
                Projects
              </Link>
              {" · "}
              <Link href="/okrs" className="font-semibold text-slate-700 underline-offset-2 hover:underline">
                OKRs
              </Link>
              .
            </p>
          </>
        )}
      </div>

      <PortfolioFormModal
        open={modalOpen}
        onClose={closeModal}
        resetKey={modalResetKey}
        editingId={editingId}
        initial={modalInitial}
        onSaved={handleSaved}
      />
    </main>
  );
}
