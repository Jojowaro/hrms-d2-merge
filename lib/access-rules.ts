// Aturan akses per role untuk web gabungan (dipakai sidebar, proxy/middleware, dan API Neon).
//
//   D1 Manajemen Posisi & Kompetensi  -> HR + Manager (hak di dalam: Manager ubah+hapus, HR ubah; lihat utils/d1AccessRules.ts)
//   D2 Recruitment Pipeline           -> HR + Manager; HR Manager (jabatan HR Manager) memutuskan Fit & Proper,
//                                        staf HR lain = HR Recruiter (lib/d2-roles.ts); portal /jobs publik
//   D3 Manajemen Karyawan             -> semua karyawan, KECUALI Presensi & Produktivitas (HR + Manager);
//                                        isi dibatasi aturan baris D3: HR semua, Manager diri + bawahan, Employee diri sendiri
//   D4 Performance & Training         -> semua karyawan; isi & hak tulis mengikuti aturan D4 sendiri
//                                        (role D4 dari jabatan: DIR-* Management, *-MGR Manager, staf HR, sisanya Employee; lihat lib/neon/d4-rules.ts)
//
// Role D1–D3 diambil dari b2_register.app_role (HR, MANAGER, EMPLOYEE).

export type AppRole = "EMPLOYEE" | "HR" | "MANAGER" | "STAFF" | "MANAGEMENT";

/** Role yang boleh membuka fitur "staf HR" (D1, D2, Presensi & Produktivitas). */
export const STAFF_ROLES: AppRole[] = ["HR", "MANAGER"];

export function isHrOrManager(role: string | null | undefined) {
  return role === "HR" || role === "MANAGER";
}

function matchesPrefix(pathname: string, prefixes: readonly string[]) {
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/** Halaman yang hanya boleh dibuka HR atau Manager. */
export const STAFF_ONLY_PAGE_PREFIXES = [
  // D1
  "/manajemen-posisi-dan-kompetensi",
  // D2 (URL pendek lewat rewrite + URL asli)
  "/kanban",
  "/fit-proper",
  "/job-openings",
  "/recruitment/job-openings",
  "/squad-d2/src/app/kanban",
  "/squad-d2/src/app/fit-proper",
  "/squad-d2/src/app/job-openings",
  // D3
  "/attendance-productivity",
] as const;

/** API yang hanya boleh dipanggil HR atau Manager. */
const STAFF_ONLY_API_PREFIXES = ["/api/d1", "/api/squad-d2"] as const;

/** Pengecualian: API publik portal lowongan D2 (dipakai pelamar tanpa login). */
const PUBLIC_API_PREFIXES = ["/api/squad-d2/jobs", "/api/squad-d2/register"] as const;

export function isStaffOnlyPage(pathname: string) {
  return matchesPrefix(pathname, STAFF_ONLY_PAGE_PREFIXES);
}

export function isStaffOnlyApi(pathname: string) {
  return matchesPrefix(pathname, STAFF_ONLY_API_PREFIXES) && !matchesPrefix(pathname, PUBLIC_API_PREFIXES);
}

export function isD1Table(table: string) {
  return table.startsWith("d1_");
}

/** Tabel database milik D1/D2: lewat API Neon hanya boleh diakses HR/Manager (atau kode server dengan kunci server). */
export function isStaffOnlyTable(table: string) {
  return isD1Table(table) || table.startsWith("d2_");
}
