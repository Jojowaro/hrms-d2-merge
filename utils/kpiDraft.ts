"use client";

// Draft Multi-Step Form KPI di localStorage (kartu Planka "Multi-Step Form & Manajemen KPI Per Peran"):
//  - disimpan otomatis < 500ms setelah perubahan (debounce 300ms di form)
//  - key: d1:kpi-draft:v1:<position_id>
//  - hanya nama, target, dan bobot KPI (tanpa data sensitif: tanpa email, token, atau data karyawan)
//  - draft yang lebih tua dari 7 hari dihapus oleh pembersih (purgeExpiredKpiDrafts)

export const KPI_DRAFT_PREFIX = "d1:kpi-draft:v1:";
export const KPI_DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const KPI_DRAFT_DEBOUNCE_MS = 300;

export type KpiDraftRow = { kpi_name: string; kpi_target: string; kpi_weight: number };
export type KpiDraft = { positionId: string; savedAt: number; kpis: KpiDraftRow[] };

const keyFor = (positionId: string) => `${KPI_DRAFT_PREFIX}${positionId}`;

export function toDraftRows(kpis: { kpi_name?: string; nama_kpi?: string; kpi_target?: string; target_kpi?: string; kpi_weight?: number; bobot_kpi?: number }[]): KpiDraftRow[] {
  return kpis.map((kpi) => ({
    kpi_name: String(kpi.kpi_name ?? kpi.nama_kpi ?? ""),
    kpi_target: String(kpi.kpi_target ?? kpi.target_kpi ?? ""),
    kpi_weight: Number(kpi.kpi_weight ?? kpi.bobot_kpi ?? 0),
  }));
}

export function saveKpiDraft(positionId: string, kpis: KpiDraftRow[]) {
  if (!positionId) return false;
  try {
    const draft: KpiDraft = { positionId, savedAt: Date.now(), kpis };
    window.localStorage.setItem(keyFor(positionId), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function loadKpiDraft(positionId: string): KpiDraft | null {
  if (!positionId) return null;
  try {
    const raw = window.localStorage.getItem(keyFor(positionId));
    if (!raw) return null;
    const draft = JSON.parse(raw) as KpiDraft;
    if (!draft || !Array.isArray(draft.kpis) || Date.now() - Number(draft.savedAt) > KPI_DRAFT_MAX_AGE_MS) {
      window.localStorage.removeItem(keyFor(positionId));
      return null;
    }
    return draft;
  } catch {
    return null;
  }
}

export function clearKpiDraft(positionId: string) {
  try {
    window.localStorage.removeItem(keyFor(positionId));
  } catch {
    // abaikan
  }
}

/** Pembersih: hapus draft > 7 hari, draft rusak, dan key lama "kpi_draft". Mengembalikan jumlah yang dihapus. */
export function purgeExpiredKpiDrafts(now = Date.now()) {
  let removed = 0;
  try {
    const storage = window.localStorage;
    if (storage.getItem("kpi_draft") !== null) {
      storage.removeItem("kpi_draft");
      removed++;
    }
    for (let i = storage.length - 1; i >= 0; i--) {
      const key = storage.key(i);
      if (!key || !key.startsWith(KPI_DRAFT_PREFIX)) continue;
      try {
        const draft = JSON.parse(storage.getItem(key) || "null") as KpiDraft | null;
        if (!draft || now - Number(draft.savedAt) > KPI_DRAFT_MAX_AGE_MS) {
          storage.removeItem(key);
          removed++;
        }
      } catch {
        storage.removeItem(key);
        removed++;
      }
    }
  } catch {
    // localStorage tidak tersedia
  }
  return removed;
}
