import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";
import type { GapItem } from "@/types/gap";
import { KPI_STATUS_LABEL, KPI_STATUS_STYLE, type KpiStatus } from "@/utils/kpiScore";
import { csvCell } from "@/utils/csvSafe";

function formatGap(gap: number | null) {
  if (gap === null) return "-";
  return gap > 0 ? `+${gap}` : String(gap);
}

// Baris data dummy diberi tanda di laporan supaya tidak tertukar dengan karyawan asli.
function employeeLabel(item: GapItem) {
  return item.is_dummy ? `${item.employee_name} [DUMMY]` : item.employee_name;
}

function countStatus(data: GapItem[], status: KpiStatus) {
  return data.filter((i) => i.status === status).length;
}

function getFormattedDate() {
  const now = new Date();
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "full",
    timeStyle: "short",
  }).format(now);
}

function getShortDate() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * 1. Export Gap Analysis as CSV (RFC-4180 with UTF-8 BOM)
 */
export function exportGapToCSV(data: GapItem[], filenamePrefix = "Laporan_Gap_KPI_Andima") {
  const headers = [
    "No",
    "ID Karyawan",
    "Nama Karyawan",
    "Status Karyawan",
    "Posisi",
    "Departemen",
    "Target KPI Posisi",
    "Skor KPI",
    "Gap",
    "Status",
  ];

  // Aman dari formula injection (lihat utils/csvSafe.ts).
  const escapeCSV = csvCell;

  const rows = data.map((item, idx) => [
    idx + 1,
    escapeCSV(item.employee_id),
    escapeCSV(employeeLabel(item)),
    escapeCSV(item.employment_status),
    escapeCSV(item.position_name),
    escapeCSV(item.department),
    item.kpi_target,
    item.kpi_score ?? "-",
    formatGap(item.gap),
    escapeCSV(item.status),
  ]);

  const csvContent = "\uFEFF" + [
    headers.join(","),
    ...rows.map((r) => r.join(",")),
  ].join("\r\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute("download", `${filenamePrefix}_${getShortDate()}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * 2. Export Gap Analysis as Microsoft Excel (.xlsx)
 */
export function exportGapToExcel(data: GapItem[], filenamePrefix = "Laporan_Gap_KPI_Andima") {

  const worksheetData: (string | number)[][] = [
    ["PT ANDIMA TRANSPORTINDO"],
    ["LAPORAN MATRIKS ANALISIS KESENJANGAN KINERJA KPI (GAP ANALYSIS)"],
    [`Dicetak pada: ${getFormattedDate()} | Dokumen Internal Manajemen`],
    [],
    ["Ringkasan Eksekutif:"],
    [
      "Total Karyawan Trainee",
      data.length,
      KPI_STATUS_LABEL.High,
      countStatus(data, "High"),
      KPI_STATUS_LABEL.Average,
      countStatus(data, "Average"),
      KPI_STATUS_LABEL.Under,
      countStatus(data, "Under"),
      KPI_STATUS_LABEL["Belum Dinilai"],
      countStatus(data, "Belum Dinilai"),
    ],
    [],
    [
      "No",
      "ID Karyawan",
      "Nama Karyawan",
      "Status Karyawan",
      "Posisi",
      "Departemen",
      "Target KPI Posisi",
      "Skor KPI",
      "Gap",
      "Status",
    ],
  ];

  data.forEach((item, idx) => {
    worksheetData.push([
      idx + 1,
      item.employee_id,
      employeeLabel(item),
      item.employment_status,
      item.position_name,
      item.department,
      item.kpi_target,
      item.kpi_score ?? "-",
      formatGap(item.gap),
      item.status,
    ]);
  });

  const worksheet = XLSX.utils.aoa_to_sheet(worksheetData);

  worksheet["!cols"] = [
    { wch: 6 },   // No
    { wch: 14 },  // ID Karyawan
    { wch: 24 },  // Nama Karyawan
    { wch: 16 },  // Status Karyawan
    { wch: 32 },  // Posisi
    { wch: 28 },  // Departemen
    { wch: 18 },  // Target KPI Posisi
    { wch: 12 },  // Skor KPI
    { wch: 10 },  // Gap
    { wch: 16 },  // Status
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Gap KPI");

  XLSX.writeFile(workbook, `${filenamePrefix}_${getShortDate()}.xlsx`);
}

/**
 * 3. Export Gap Analysis as PDF (.pdf) directly
 */
export function exportGapToPDF(data: GapItem[], filenamePrefix = "Laporan_Gap_KPI_Andima") {

  const doc = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();

  // Header Left Bar Accent
  doc.setFillColor(30, 55, 101);
  doc.rect(14, 12, 3.5, 18, "F");

  // Company Name
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(30, 55, 101);
  doc.text("PT ANDIMA TRANSPORTINDO", 21, 17);

  // Subtitle
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text("Human Resource & Capital Management System", 21, 22.5);
  doc.text("Laporan Analisis Kesenjangan KPI (Gap Analysis) • Executive Report", 21, 27);

  // Header Right
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(30, 55, 101);
  doc.text("EXECUTIVE REPORT", pageWidth - 14, 17, { align: "right" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Dicetak: ${getFormattedDate()}`, pageWidth - 14, 23, { align: "right" });

  // Divider
  doc.setDrawColor(217, 226, 252);
  doc.setLineWidth(0.4);
  doc.line(14, 33, pageWidth - 14, 33);

  // Title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(18, 27, 46);
  doc.text("Gap KPI Karyawan Trainee terhadap Target KPI Posisi (Under < 80, Average 80-85, High > 85)", 14, 40);

  // Summary Cards
  const cardY = 44;
  const cardWidth = (pageWidth - 28 - 12) / 5;
  const cardHeight = 13;

  const metrics = [
    { label: "KARYAWAN TRAINEE", value: String(data.length), color: [18, 27, 46] },
    ...(["High", "Average", "Under", "Belum Dinilai"] as const).map((status) => ({
      label: KPI_STATUS_LABEL[status].toUpperCase(),
      value: String(countStatus(data, status)),
      color: KPI_STATUS_STYLE[status].rgb,
    })),
  ];

  metrics.forEach((m, idx) => {
    const x = 14 + idx * (cardWidth + 3);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, cardY, cardWidth, cardHeight, 1.5, 1.5, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(6);
    doc.setTextColor(100, 116, 139);
    doc.text(m.label, x + 3, cardY + 4);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(m.color[0], m.color[1], m.color[2]);
    doc.text(m.value, x + 3, cardY + 10.5);
  });

  const tableRows = data.map((item, idx) => [
    idx + 1,
    employeeLabel(item),
    item.position_name,
    item.department,
    item.kpi_target,
    item.kpi_score ?? "-",
    formatGap(item.gap),
    item.status,
  ]);

  autoTable(doc, {
    startY: 61,
    head: [
      [
        "No",
        "Nama Karyawan",
        "Posisi",
        "Departemen",
        "Target KPI Posisi",
        "Skor KPI",
        "Gap (Δ)",
        "Status",
      ],
    ],
    body: tableRows,
    theme: "grid",
    headStyles: {
      fillColor: [30, 55, 101],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 8,
      halign: "left",
    },
    bodyStyles: {
      fontSize: 7.5,
      textColor: [18, 27, 46],
      cellPadding: 2.5,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 9, halign: "center" },
      1: { cellWidth: 40, fontStyle: "bold" },
      2: { cellWidth: 50 },
      3: { cellWidth: 45 },
      4: { cellWidth: 30, halign: "center", fontStyle: "bold" },
      5: { cellWidth: 30, halign: "center", fontStyle: "bold" },
      6: { cellWidth: 20, halign: "center", fontStyle: "bold" },
      7: { cellWidth: 35, halign: "center" },
    },
    didParseCell: (dataCell) => {
      if (dataCell.section === "body" && dataCell.column.index === 6) {
        // Warna gap mengikuti Status di kolom sebelahnya (sama seperti di layar).
        const rowStatus = String((dataCell.row.raw as unknown[])[7]) as KpiStatus;
        const rawVal = Number(dataCell.cell.raw);
        if (!Number.isFinite(rawVal) || !KPI_STATUS_STYLE[rowStatus]) {
          dataCell.cell.styles.textColor = [77, 95, 129];
        } else {
          dataCell.cell.styles.textColor = KPI_STATUS_STYLE[rowStatus].rgb;
        }
      }
      if (dataCell.section === "body" && dataCell.column.index === 7) {
        const status = String(dataCell.cell.raw) as KpiStatus;
        if (KPI_STATUS_STYLE[status]) dataCell.cell.styles.textColor = KPI_STATUS_STYLE[status].rgb;
      }
    },
    margin: { left: 14, right: 14, bottom: 20 },
  });

  // @ts-expect-error autoTable adds lastAutoTable to doc
  const finalY = doc.lastAutoTable ? doc.lastAutoTable.finalY : 180;
  const pageHeight = doc.internal.pageSize.getHeight();

  let sigY = finalY + 12;
  if (sigY + 30 > pageHeight - 15) {
    doc.addPage();
    sigY = 20;
  }

  const sigBoxWidth = 60;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(77, 95, 129);
  doc.text("Disiapkan Oleh,", 20, sigY);
  doc.setDrawColor(180, 190, 205);
  doc.line(20, sigY + 16, 20 + sigBoxWidth, sigY + 16);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(18, 27, 46);
  doc.text("HC / Performance Assessor", 20, sigY + 20);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(77, 95, 129);
  doc.text("Mengetahui & Menyetujui,", pageWidth - 20 - sigBoxWidth, sigY);
  doc.setDrawColor(180, 190, 205);
  doc.line(pageWidth - 20 - sigBoxWidth, sigY + 16, pageWidth - 20, sigY + 16);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(18, 27, 46);
  doc.text("Direksi / Executive Owner", pageWidth - 20 - sigBoxWidth, sigY + 20);

  const totalPages = doc.internal.pages.length - 1;
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `PT Andima Transportindo • Halaman ${i} dari ${totalPages}`,
      14,
      pageHeight - 8
    );
    doc.text("Dokumen Resmi", pageWidth - 14, pageHeight - 8, { align: "right" });
  }

  doc.save(`${filenamePrefix}_${getShortDate()}.pdf`);
}

