// Aturan skor KPI final dari Mas Bram (sesi D4 14 Okt, koreksi setelah membuka dokumentasi):
// - Skala skor 1–100, target standar semua KPI = 85.
// - Under   : skor < 80   (kuning)
// - Average : 80 – 85
// - High    : skor > 85
// - Skor terbobot = bobot × skor.

export const KPI_DEFAULT_TARGET = 85;
export const KPI_SCORE_MIN = 1;
export const KPI_SCORE_MAX = 100;
export const KPI_UNDER_BELOW = 80;
export const KPI_HIGH_ABOVE = 85;

export type KpiCategory = "Under" | "Average" | "High";
export type KpiStatus = KpiCategory | "Belum Dinilai";

export const KPI_STATUS_ORDER: KpiStatus[] = ["High", "Average", "Under", "Belum Dinilai"];

export function getKpiCategory(score: number | null | undefined): KpiStatus {
  if (score === null || score === undefined || !Number.isFinite(score)) return "Belum Dinilai";
  if (score < KPI_UNDER_BELOW) return "Under";
  if (score > KPI_HIGH_ABOVE) return "High";
  return "Average";
}

export function weightedScore(score: number, weightPercent: number) {
  return Math.round(score * (weightPercent / 100) * 10) / 10;
}

export const KPI_STATUS_LABEL: Record<KpiStatus, string> = {
  High: "High (> 85)",
  Average: "Average (80–85)",
  Under: "Under (< 80)",
  "Belum Dinilai": "Belum Dinilai",
};

export const KPI_STATUS_DESCRIPTION: Record<KpiStatus, string> = {
  High: "Skor KPI di atas 85",
  Average: "Skor KPI 80 sampai 85",
  Under: "Skor KPI di bawah 80, perlu perhatian HR",
  "Belum Dinilai": "Belum ada skor KPI dari penilaian (D4)",
};

// Warna badge (Tailwind) dan RGB untuk PDF. Under = kuning sesuai arahan.
export const KPI_STATUS_STYLE: Record<KpiStatus, { badge: string; dot: string; text: string; rgb: [number, number, number] }> = {
  High: {
    badge: "border-[#bbf0d2] bg-[#eaf7f0] text-[#16834b]",
    dot: "bg-[#16834b]",
    text: "text-[#16834b]",
    rgb: [22, 131, 75],
  },
  // Warna mengikuti tiket Gap Analysis: High = hijau, Average = kuning, Under = merah.
  Average: {
    badge: "border-[#fde68a] bg-[#fffbeb] text-[#a16207]",
    dot: "bg-[#eab308]",
    text: "text-[#a16207]",
    rgb: [202, 138, 4],
  },
  Under: {
    badge: "border-[#fecaca] bg-[#fff1f2] text-[#d64545]",
    dot: "bg-[#d64545]",
    text: "text-[#d64545]",
    rgb: [214, 69, 69],
  },
  "Belum Dinilai": {
    badge: "border-[#d9e2fc] bg-[#f1f3ff] text-[#4d5f81]",
    dot: "bg-[#94a3b8]",
    text: "text-[#4d5f81]",
    rgb: [77, 95, 129],
  },
};

// Target KPI wajib angka bulat pada skala skor 1–100 (target standar 85).
export function isValidKpiTarget(value: string | number | null | undefined) {
  const text = String(value ?? "").trim();
  if (!/^\d+$/.test(text)) return false;
  const target = Number(text);
  return target >= KPI_SCORE_MIN && target <= KPI_SCORE_MAX;
}

import { NON_KPI_LEVELS } from "@/utils/positionLevel";

// Arahan Mas Bram (D4 14 Okt): KPI hanya sampai level direktur.
// VP, Presiden Direktur, dan Komisaris tidak punya KPI.
const NON_KPI_POSITION_PATTERN =
  /\b(vice\s*president|vp|wakil\s*presiden|presiden\s*direktur|president\s*director|presdir|komisaris|commissioner|ceo)\b/i;

export function isNonKpiPosition(positionName: string | null | undefined, level?: string | null) {
  if (level && (NON_KPI_LEVELS as string[]).includes(level)) return true;
  return NON_KPI_POSITION_PATTERN.test(positionName || "");
}

export const NON_KPI_POSITION_MESSAGE =
  "Posisi VP, Presiden Direktur, dan Komisaris tidak memiliki KPI (KPI hanya sampai level direktur).";
