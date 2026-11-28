// Level jabatan PT Andima Transportindo, urut dari bawah ke atas.
// Arahan Mas Bram: hierarki admin/officer -> manager -> director; KPI hanya sampai level direktur.

export const POSITION_LEVELS = [
  "Staff",
  "Officer",
  "Supervisor",
  "Manager",
  "Director",
  "Vice President",
  "President Director",
  "Commissioner",
] as const;

export type PositionLevel = (typeof POSITION_LEVELS)[number];

/** Level di atas direktur: tidak memiliki KPI. */
export const NON_KPI_LEVELS: PositionLevel[] = ["Vice President", "President Director", "Commissioner"];

export function isPositionLevel(value: unknown): value is PositionLevel {
  return typeof value === "string" && (POSITION_LEVELS as readonly string[]).includes(value);
}

export function levelRank(level: string | null | undefined) {
  return isPositionLevel(level) ? POSITION_LEVELS.indexOf(level) : -1;
}

/** Atasan harus berlevel lebih tinggi; mencegah hierarki melingkar. */
export function canReportTo(ownLevel: string | null | undefined, managerLevel: string | null | undefined) {
  const own = levelRank(ownLevel);
  const manager = levelRank(managerLevel);
  if (own < 0 || manager < 0) return true;
  return manager > own;
}
