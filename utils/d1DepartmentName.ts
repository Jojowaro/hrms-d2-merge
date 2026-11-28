// Aturan nama departemen dipakai bersama oleh POST dan PUT supaya tidak ada nama kembar.

export const DEPARTMENT_NAME_MIN = 3;
export const DEPARTMENT_NAME_MAX = 40;

// Karakter yang boleh dipakai: huruf A–Z/a–z, angka 0–9, spasi, koma (,) dan tanda &.
const DISALLOWED_CHARS = /[^A-Za-z0-9 ,&]/g;
export const DEPARTMENT_NAME_CHARS_MESSAGE = "Nama departemen hanya boleh berisi huruf, angka, spasi, koma (,) dan tanda &.";

/** Buang karakter yang tidak diizinkan (dipakai form saat mengetik/menempel). */
export function stripDisallowedDepartmentChars(value: string) {
  return value.replace(DISALLOWED_CHARS, "");
}

/** true bila nama hanya berisi karakter yang diizinkan. */
export function hasOnlyAllowedDepartmentChars(value: string) {
  return value.replace(DISALLOWED_CHARS, "") === value;
}

/** Panjang nama (setelah dirapikan) harus 3–40 karakter. */
export function isValidDepartmentNameLength(value: string) {
  const length = cleanDepartmentName(value).length;
  return length >= DEPARTMENT_NAME_MIN && length <= DEPARTMENT_NAME_MAX;
}

/** Rapikan nama: buang spasi di awal/akhir dan gabungkan spasi ganda. */
export function cleanDepartmentName(value: string) {
  return value.trim().replace(/\s+/g, ' ');
}

/**
 * Pola ILIKE untuk mencari nama yang persis sama (tidak peka huruf besar/kecil).
 * Karakter %, _ dan \ di-escape supaya tidak dianggap wildcard.
 */
export function exactIlikePattern(value: string) {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}
