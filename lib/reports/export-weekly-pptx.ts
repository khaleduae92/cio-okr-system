import type { WeeklyPresentationModel } from "@/lib/reports/weekly-presentation-model";

function clip(s: string, max: number): string {
  const t = s.replace(/\s+/g, " ").trim();
  if (!t) return "—";
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1)}…`;
}

function fmtPct(n: number | null, suffix = "%"): string {
  if (n === null || !Number.isFinite(n)) return "—";
  return `${n}${suffix}`;
}

function fmtDelta(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return "—";
  const sign = n > 0 ? "+" : "";
  return `${sign}${n}%`;
}

export async function exportWeeklyPresentationToPptx(
  model: WeeklyPresentationModel,
  fileName: string,
): Promise<void> {
  const PptxGenJS = (await import("pptxgenjs")).default;
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.author = "CIO Office";
  pptx.title = "CIO Huddle Report";
  pptx.subject = `${model.weekLabel} · ${model.rangeHuman}`;

  const navy = "0A1628";
  const gold = "C6A56C";
  const muted = "94A3B8";
  const white = "F8FAFC";

  const ex = model.executive;
  const sum = pptx.addSlide();
  sum.background = { color: navy };
  sum.addText("Executive summary", {
    x: 0.45,
    y: 0.35,
    w: 12.4,
    h: 0.65,
    fontSize: 32,
    bold: true,
    color: gold,
    fontFace: "Arial",
  });
  sum.addText(`ENEC · CIO Office`, {
    x: 0.45,
    y: 0.95,
    w: 12,
    h: 0.35,
    fontSize: 12,
    color: muted,
    fontFace: "Arial",
  });
  sum.addText(`${model.weekLabel} · ${model.rangeHuman}`, {
    x: 0.45,
    y: 1.25,
    w: 12,
    h: 0.35,
    fontSize: 14,
    color: white,
    fontFace: "Arial",
  });
  if (model.portfolioLabel) {
    sum.addText(`Portfolio: ${clip(model.portfolioLabel, 80)}`, {
      x: 0.45,
      y: 1.55,
      w: 12,
      h: 0.3,
      fontSize: 12,
      color: muted,
      fontFace: "Arial",
    });
  }

  const boxY = 2.15;
  const boxW = 2.85;
  const boxH = 1.35;
  const gap = 0.35;
  const metrics: { label: string; value: string }[] = [
    { label: "Overall progress", value: fmtPct(ex.overallProgressPercent) },
    ...(model.comparisonAvailable
      ? [
          { label: "Weekly delta (avg)", value: fmtDelta(ex.weeklyAvgDeltaPercent) },
          { label: "OKRs at risk", value: String(ex.atRiskOkrs) },
          { label: "OKRs improved", value: String(ex.improvedOkrs) },
        ]
      : [{ label: "OKRs at risk", value: String(ex.atRiskOkrs) }]),
  ];
  metrics.forEach((m, i) => {
    const x = 0.45 + i * (boxW + gap);
    sum.addShape(pptx.ShapeType.rect, {
      x,
      y: boxY,
      w: boxW,
      h: boxH,
      fill: { color: "0F2847" },
      line: { color: gold, width: 0.5 },
    });
    sum.addText(m.label, {
      x: x + 0.15,
      y: boxY + 0.15,
      w: boxW - 0.3,
      h: 0.35,
      fontSize: 11,
      color: muted,
      fontFace: "Arial",
    });
    sum.addText(m.value, {
      x: x + 0.15,
      y: boxY + 0.5,
      w: boxW - 0.3,
      h: 0.7,
      fontSize: 28,
      bold: true,
      color: white,
      fontFace: "Arial",
    });
  });

  if (!model.comparisonAvailable) {
    sum.addText(
      "Week-over-week comparison is not available in this workspace. Current progress and weekly updates are shown.",
      {
        x: 0.45,
        y: boxY + boxH + 0.35,
        w: 12,
        h: 0.5,
        fontSize: 11,
        color: muted,
        fontFace: "Arial",
      },
    );
  } else if (ex.comparedOkrsCount === 0) {
    sum.addText(
      "No week-over-week change could be calculated for OKRs in scope (missing snapshot data for some linked projects).",
      {
        x: 0.45,
        y: boxY + boxH + 0.35,
        w: 12,
        h: 0.5,
        fontSize: 11,
        color: muted,
        fontFace: "Arial",
      },
    );
  }

  for (const obj of model.objectiveSlides) {
    const sl = pptx.addSlide();
    sl.background = { color: navy };
    sl.addText(clip(obj.title, 120), {
      x: 0.45,
      y: 0.35,
      w: 12.4,
      h: 1.1,
      fontSize: 22,
      bold: true,
      color: white,
      fontFace: "Arial",
      valign: "top",
    });
    sl.addText(
      `Owner: ${clip(obj.owner || "—", 60)}  ·  Progress: ${fmtPct(obj.progressPercent)}  ·  Status: ${obj.status}`,
      {
        x: 0.45,
        y: 1.45,
        w: 12.4,
        h: 0.45,
        fontSize: 12,
        color: muted,
        fontFace: "Arial",
      },
    );

    let y = 2.05;
    const yMax = 6.85;
    if (obj.okrs.length === 0) {
      sl.addText("No OKRs in scope for the selected portfolio.", {
        x: 0.45,
        y,
        w: 12,
        h: 0.4,
        fontSize: 12,
        color: muted,
        fontFace: "Arial",
      });
      continue;
    }

    for (const okr of obj.okrs) {
      if (y > yMax) {
        sl.addText("(Additional OKRs truncated for slide — see system for full detail.)", {
          x: 0.45,
          y: yMax,
          w: 12,
          h: 0.35,
          fontSize: 10,
          color: muted,
          italic: true,
          fontFace: "Arial",
        });
        break;
      }
      sl.addShape(pptx.ShapeType.rect, {
        x: 0.4,
        y: y - 0.05,
        w: 12.5,
        h: 0.02,
        fill: { color: gold },
        line: { type: "none" },
      });
      sl.addText(clip(okr.okrName, 100), {
        x: 0.45,
        y: y + 0.08,
        w: 9,
        h: 0.4,
        fontSize: 14,
        bold: true,
        color: gold,
        fontFace: "Arial",
      });
      sl.addText(
        model.comparisonAvailable
          ? `Owner: ${clip(okr.okrOwner, 40)}  ·  Progress: ${fmtPct(okr.progressPercent)}  ·  Weekly Δ: ${fmtDelta(okr.weeklyDeltaPercent)}  ·  Target: ${clip(okr.targetLabel, 40)}`
          : `Owner: ${clip(okr.okrOwner, 40)}  ·  Progress: ${fmtPct(okr.progressPercent)}  ·  Target: ${clip(okr.targetLabel, 40)}`,
        {
          x: 0.45,
          y: y + 0.45,
          w: 12.4,
          h: 0.35,
          fontSize: 10,
          color: muted,
          fontFace: "Arial",
        },
      );
      y += 0.95;

      for (const p of okr.projects) {
        if (y > yMax) break;
        const block = [
          `▸ ${clip(p.projectName, 50)} (${clip(p.portfolioLabel, 30)})`,
          `   Key updates: ${clip(p.keyUpdate ?? "No update this week.", 220)}`,
          `   Look ahead: ${clip(p.lookAhead ?? "—", 180)}`,
          `   Risks: ${clip(p.risksDisplay ?? "—", 220)}`,
        ].join("\n");
        sl.addText(block, {
          x: 0.55,
          y,
          w: 12.2,
          h: 1.15,
          fontSize: 9,
          color: white,
          fontFace: "Arial",
          valign: "top",
        });
        y += 1.2;
      }
      y += 0.15;
    }
  }

  const safeName = fileName.replace(/[^\w\-]+/g, "_").slice(0, 80);
  await pptx.writeFile({ fileName: `${safeName || "CIO_Huddle_Report"}.pptx` });
}
