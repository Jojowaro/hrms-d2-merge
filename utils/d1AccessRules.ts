// Aturan hak akses D1 (dipakai server dan tampilan).
// Arahan Mas Bram: minimal tiga level user; direktur/manajemen hanya membaca.
//  - manager  : role MANAGER (b2_register.app_role) -> tambah, ubah, hapus (soft delete), pulihkan
//  - hr       : role HR -> tambah dan ubah, tidak bisa hapus/pulihkan
//  - readonly : role EMPLOYEE, tanpa login, atau akun demo Manajemen -> hanya melihat

export type D1Access = "manager" | "hr" | "readonly";
// view_logs: log aktivitas, riwayat KPI, dan email penerima laporan (berisi email & data internal).
export type D1Action = "edit" | "delete" | "view_gap" | "view_logs";

export function accessFromAppRole(appRole: string | null | undefined): D1Access {
  if (appRole === "MANAGER") return "manager";
  if (appRole === "HR") return "hr";
  return "readonly";
}

export function canDo(access: D1Access, action: D1Action) {
  // Gap Analysis (data kinerja karyawan) hanya untuk HR Manager & Admin: role HR atau Manager.
  if (action === "edit" || action === "view_gap" || action === "view_logs") return access === "manager" || access === "hr";
  return access === "manager";
}

export const D1_ACCESS_LABEL: Record<D1Access, string> = {
  manager: "Manager (ubah & hapus)",
  hr: "HR (tambah & ubah)",
  readonly: "Baca saja",
};
