import { adminEn } from "./admin";
import { commonEn } from "./common";
import { gapEn } from "./gap";
import { kpiEn } from "./kpi";
import { posisiEn } from "./posisi";

// Gabungan semua kamus EN modul D1. Satu file per area supaya bisa diisi terpisah tanpa bentrok.
// commonEn disebar paling akhir: untuk kunci yang sama, terjemahan bersama (common) yang dipakai.
export const EN_DICTIONARY: Record<string, string> = {
  ...adminEn,
  ...gapEn,
  ...kpiEn,
  ...posisiEn,
  ...commonEn,
};
