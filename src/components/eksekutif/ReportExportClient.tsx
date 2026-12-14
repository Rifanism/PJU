"use client";

import { useState } from "react";
import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { FileSpreadsheet, FileText } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/primitives";
import type { KecamatanDisparityRow } from "@/server/queries/spatial";

export interface PerformanceReportSummary {
  totalTickets: number;
  resolvedCount: number;
  slaCompliantCount: number;
  slaCompliancePercent: number;
  avgMttrHours: number;
  disparityRows: KecamatanDisparityRow[];
}

export function ReportExportClient({
  summary,
}: {
  summary: PerformanceReportSummary;
}) {
  const [exporting, setExporting] = useState(false);

  async function exportExcel() {
    setExporting(true);
    try {
      const wb = new ExcelJS.Workbook();
      const wsSummary = wb.addWorksheet("Ringkasan Kinerja");
      wsSummary.addRow(["Laporan Kinerja Pemeliharaan PJU Bandar Lampung"]);
      wsSummary.addRow(["Tanggal Cetak", new Date().toLocaleDateString("id-ID")]);
      wsSummary.addRow([]);
      wsSummary.addRow(["Indikator", "Nilai"]);
      wsSummary.addRow(["Total Tiket Tercatat", summary.totalTickets]);
      wsSummary.addRow(["Tiket Selesai (RESOLVED)", summary.resolvedCount]);
      wsSummary.addRow([
        "Kepatuhan SLA <= 48 Jam (%)",
        `${summary.slaCompliancePercent}%`,
      ]);
      wsSummary.addRow(["Rata-rata MTTR (Jam)", summary.avgMttrHours]);

      const wsKec = wb.addWorksheet("Disparitas 20 Kecamatan");
      wsKec.addRow([
        "Kode",
        "Kecamatan",
        "Total Tiang",
        "Normal",
        "Dilaporkan",
        "Perbaikan",
        "Eskalasi PLN",
        "Rasio Menyala (%)",
      ]);
      for (const r of summary.disparityRows) {
        wsKec.addRow([
          r.shortCode,
          r.name,
          r.totalPoles,
          r.normalPoles,
          r.brokenPoles,
          r.inProgressPoles,
          r.escalatedPlnPoles,
          r.litPercentage,
        ]);
      }

      const buf = await wb.xlsx.writeBuffer();
      const blob = new Blob([buf], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `laporan-pju-bdl-${new Date().toISOString().slice(0, 10)}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Laporan Excel diunduh");
    } catch {
      toast.error("Gagal mengekspor laporan Excel");
    } finally {
      setExporting(false);
    }
  }

  function exportPdf() {
    setExporting(true);
    try {
      const doc = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4",
      });
      doc.setFontSize(14);
      doc.text("Laporan Kinerja Pemeliharaan PJU Bandar Lampung", 14, 16);
      doc.setFontSize(9);
      doc.text(
        `Dinas Perhubungan Kota Bandar Lampung · Dicetak: ${new Date().toLocaleDateString("id-ID")}`,
        14,
        22
      );

      autoTable(doc, {
        startY: 28,
        head: [["Metrik Kinerja", "Capaian"]],
        body: [
          ["Total Tiket Tercatat", String(summary.totalTickets)],
          ["Tiket Selesai (RESOLVED)", String(summary.resolvedCount)],
          ["Kepatuhan SLA ≤ 48 Jam", `${summary.slaCompliancePercent}%`],
          ["Rata-rata MTTR", `${summary.avgMttrHours} Jam`],
        ],
      });

      autoTable(doc, {
        head: [
          ["Kode", "Kecamatan", "Total", "Normal", "Bermasalah", "% Menyala"],
        ],
        body: summary.disparityRows.map((r) => [
          r.shortCode,
          r.name,
          r.totalPoles,
          r.normalPoles,
          r.totalPoles - r.normalPoles,
          `${r.litPercentage}%`,
        ]),
      });

      doc.save(
        `laporan-pju-bdl-${new Date().toISOString().slice(0, 10)}.pdf`
      );
      toast.success("Laporan PDF diunduh");
    } catch {
      toast.error("Gagal mengekspor PDF");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      <Button
        size="sm"
        variant="outline"
        onClick={exportExcel}
        disabled={exporting}
      >
        <FileSpreadsheet className="h-4 w-4" strokeWidth={1.5} />
        Unduh Excel
      </Button>
      <Button
        size="sm"
        variant="primary"
        onClick={exportPdf}
        disabled={exporting}
      >
        <FileText className="h-4 w-4" strokeWidth={1.5} />
        Unduh PDF
      </Button>
    </div>
  );
}
