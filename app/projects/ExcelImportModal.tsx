"use client";

import { useRef, useState } from "react";
import { insertProject } from "@/lib/projects/db";
import { parseProjectsImportWorkbook, type ImportPreviewRow } from "@/lib/projects/excel-import";
import type { Project } from "@/lib/projects/types";

type Props = {
  onClose: () => void;
  onImported: (added: Project[], summary: string) => void;
  /** When list is empty, still allow opening import (optional messaging). */
  listEmpty?: boolean;
};

export function ExcelImportModal({ onClose, onImported, listEmpty }: Props) {
  const [step, setStep] = useState<"upload" | "preview">("upload");
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<ImportPreviewRow[]>([]);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleClose = () => {
    if (importing) return;
    onClose();
  };

  async function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    setFatalError(null);
    setImportError(null);
    if (!f) return;
    setFileName(f.name);
    const buf = await f.arrayBuffer();
    const { rows: parsed, fatalError: fe } = parseProjectsImportWorkbook(buf);
    if (fe) {
      setRows([]);
      setFatalError(fe);
      setStep("upload");
      return;
    }
    setRows(parsed);
    setStep("preview");
  }

  const validRows = rows.filter((r) => r.errors.length === 0 && r.payload);
  const invalidRows = rows.filter((r) => r.errors.length > 0);
  const allValid = invalidRows.length === 0 && rows.length > 0;

  async function runImport() {
    if (validRows.length === 0) {
      setImportError("No valid rows to import.");
      return;
    }
    setImporting(true);
    setImportError(null);
    const added: Project[] = [];
    const failures: string[] = [];
    for (const r of validRows) {
      if (!r.payload) continue;
      const { data, error } = await insertProject(r.payload);
      if (error || !data) {
        failures.push(`Row ${r.sheetRow} (${r.itemNamePreview}): ${error?.message ?? "Save failed"}`);
      } else {
        added.push(data);
      }
    }
    setImporting(false);
    if (added.length > 0) {
      const summary =
        failures.length === 0
          ? `Imported ${added.length} item${added.length === 1 ? "" : "s"}.`
          : `Imported ${added.length} item${added.length === 1 ? "" : "s"}; ${failures.length} row${failures.length === 1 ? "" : "s"} failed to save.`;
      onImported(added, summary);
    }
    if (failures.length > 0) {
      setImportError(
        failures.slice(0, 6).join(" ") + (failures.length > 6 ? ` (+${failures.length - 6} more)` : ""),
      );
    }
    if (failures.length === 0 && added.length > 0) {
      onClose();
    }
  }

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px]"
        aria-label="Close import dialog"
        onClick={handleClose}
        disabled={importing}
      />
      <div
        className="relative max-h-[min(90vh,880px)] w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="excel-import-title"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div>
            <h2 id="excel-import-title" className="text-lg font-semibold text-slate-900">
              Import from Excel
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Upload a filled template, review the preview, then confirm. Nothing is saved until you
              import.
            </p>
            {listEmpty ? (
              <p className="mt-2 text-xs text-slate-500">
                Your portfolio is empty — imported rows will appear after a successful import.
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={importing}
            className="shrink-0 rounded-lg px-2 py-1 text-sm font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50"
          >
            Close
          </button>
        </div>

        <div className="max-h-[calc(min(90vh,880px)-140px)] overflow-y-auto px-6 py-5">
          {step === "upload" ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/80 px-5 py-8 text-center">
                <label className="inline-flex cursor-pointer flex-col items-center gap-2">
                  <span className="text-sm font-semibold text-slate-800">Choose .xlsx file</span>
                  <span className="text-xs text-slate-500">Use the import template for correct columns</span>
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    className="sr-only"
                    onChange={(e) => void onFileChange(e)}
                    disabled={importing}
                  />
                  <span className="mt-2 inline-flex rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white">
                    Browse…
                  </span>
                </label>
                {fileName ? (
                  <p className="mt-3 text-xs text-slate-600">
                    Selected: <span className="font-medium">{fileName}</span>
                  </p>
                ) : null}
              </div>
              {fatalError ? (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
                  {fatalError}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <span className="rounded-full bg-emerald-50 px-3 py-1 font-medium text-emerald-900 ring-1 ring-emerald-200/80">
                  {validRows.length} valid
                </span>
                {invalidRows.length > 0 ? (
                  <span className="rounded-full bg-amber-50 px-3 py-1 font-medium text-amber-900 ring-1 ring-amber-200/80">
                    {invalidRows.length} need fixes
                  </span>
                ) : null}
                <button
                  type="button"
                  className="ml-auto text-xs font-semibold text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline"
                  onClick={() => {
                    setStep("upload");
                    setRows([]);
                    setFatalError(null);
                    setImportError(null);
                    setFileName(null);
                    if (fileRef.current) fileRef.current.value = "";
                  }}
                  disabled={importing}
                >
                  Upload a different file
                </button>
              </div>

              {importError ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
                  {importError}
                </div>
              ) : null}

              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-3 py-2.5">Row</th>
                      <th className="px-3 py-2.5">Item</th>
                      <th className="px-3 py-2.5">Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {rows.map((r) => (
                      <tr key={r.sheetRow} className="align-top">
                        <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-slate-600">
                          {r.sheetRow}
                        </td>
                        <td className="max-w-[200px] px-3 py-2.5 font-medium text-slate-900">
                          {r.itemNamePreview}
                        </td>
                        <td className="px-3 py-2.5 text-slate-700">
                          {r.errors.length === 0 ? (
                            <span className="text-emerald-700">Ready to import</span>
                          ) : (
                            <ul className="list-inside list-disc text-sm text-red-800">
                              {r.errors.map((err) => (
                                <li key={err}>{err}</li>
                              ))}
                            </ul>
                          )}
                          {r.warnings.length > 0 ? (
                            <ul className="mt-1 list-inside list-disc text-xs text-amber-800">
                              {r.warnings.map((w) => (
                                <li key={w}>{w}</li>
                              ))}
                            </ul>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => void runImport()}
                  disabled={importing || validRows.length === 0}
                  className="inline-flex min-h-10 items-center justify-center rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-slate-900/10 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {importing
                    ? "Importing…"
                    : allValid
                      ? `Import ${validRows.length} row${validRows.length === 1 ? "" : "s"}`
                      : `Import ${validRows.length} valid row${validRows.length === 1 ? "" : "s"} only`}
                </button>
              </div>
              {!allValid && invalidRows.length > 0 ? (
                <p className="text-xs text-slate-500">
                  Fix invalid rows in Excel and re-upload, or import only the rows marked ready.
                </p>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
