// Aturan akses per role untuk web gabungan (dipakai sidebar, proxy/middleware, dan API Neon).
//
//   D1 Manajemen Posisi & Kompetensi  -> hanya HR
//   D2 Recruitment Pipeline           -> hanya HR (portal lowongan /jobs tetap publik)
//   D3 Manajemen Karyawan             -> semua karyawan, KECUALI Presensi & Produktivitas (hanya HR)
//
// Role diambil dari b2_register.app_role. Selain "HR" (EMPLOYEE, MANAGER, STAFF, MANAGEMENT) dianggap non-HR.

export type AppRole = "EMPLOYEE" | "HR" | "MANAGER" | "STAFF" | "MANAGEMENT";

export const HR_ROLE: AppRole = "HR";

export function isHr(role: string | null | undefined) {
  return role === HR_ROLE;
}

function matchesPrefix(pathname: string, prefixes: readonly string[]) {
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/** Halaman yang hanya boleh dibuka HR. */
export const HR_ONLY_PAGE_PREFIXES = [
  // D1
  "/manajemen-posisi-dan-kompetensi",
  // D2 (URL pendek lewat rewrite + URL asli)
  "/kanban",
  "/fit-proper",
  "/squad-d2/src/app/kanban",
  "/squad-d2/src/app/fit-proper",
  // D3
  "/attendance-productivity",
] as const;

/** API yang hanya boleh dipanggil HR. */
const HR_ONLY_API_PREFIXES = ["/api/d1", "/api/squad-d2"] as const;

/** Pengecualian: API publik portal lowongan D2 (dipakai pelamar tanpa login). */
const PUBLIC_API_PREFIXES = ["/api/squad-d2/jobs", "/api/squad-d2/register"] as const;

export function isHrOnlyPage(pathname: string) {
  return matchesPrefix(pathname, HR_ONLY_PAGE_PREFIXES);
}

export function isHrOnlyApi(pathname: string) {
  return matchesPrefix(pathname, HR_ONLY_API_PREFIXES) && !matchesPrefix(pathname, PUBLIC_API_PREFIXES);
}

/** Tabel database milik D1/D2: lewat API Neon hanya boleh diakses HR (atau kode server dengan kunci server). */
export function isHrOnlyTable(table: string) {
  return /^(d1|d2)_/.test(table);
}
