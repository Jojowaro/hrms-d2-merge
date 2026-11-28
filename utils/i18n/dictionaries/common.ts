// Kamus EN untuk D1 (common): shell, header, sidebar, pagination, tombol default alert.
// Kunci = teks sumber Bahasa Indonesia persis seperti di kode, nilai = Bahasa Inggris.
// Placeholder {nama} harus sama di kunci dan nilai.
export const commonEn: Record<string, string> = {
  // Header & breadcrumb
  "Manajemen Posisi & Kompetensi": "Position & Competency Management",
  "Posisi Pekerjaan": "Job Positions",
  "Departemen": "Department",
  "Definisi KPI": "KPI Definitions",
  "Analisis Kesenjangan": "Gap Analysis",
  "Analisis Kesenjangan (Gap)": "Gap Analysis",
  "Laporan & Ekspor": "Reports & Export",
  "Log Aktivitas": "Activity Log",
  "Modul": "Module",
  "Buka sidebar": "Open sidebar",
  "Tutup sidebar": "Close sidebar",
  "Logout": "Logout",
  "Bahasa": "Language",
  "Notifikasi": "Notifications",
  "Notifikasi ({count} baru)": "Notifications ({count} new)",
  "Belum ada notifikasi.": "No notifications yet.",

  // Pagination
  "Halaman": "Page",
  "dari": "of",
  "per halaman": "per page",
  "Jumlah data per halaman": "Rows per page",
  "Semua": "All",
  "Navigasi halaman": "Pagination",
  "Halaman sebelumnya": "Previous page",
  "Halaman berikutnya": "Next page",

  // Tombol default SweetAlert
  "Ya, hapus": "Yes, delete",
  "Ya, lanjutkan": "Yes, continue",
  "Batal": "Cancel",
  "Tutup": "Close",

  // Hak akses log & riwayat (utils/d1Access.ts)
  "Log aktivitas dan riwayat perubahan butuh login akun Supabase dengan role HR atau Manager.": "Activity logs and change history require signing in with an HR or Manager account.",
  "Akses ditolak: log aktivitas dan riwayat perubahan hanya untuk role HR atau Manager.": "Access denied: activity logs and change history are for HR or Manager roles only.",

  "Format data harus JSON (Content-Type: application/json).": "Data must be sent as JSON (Content-Type: application/json).",

  // Skeleton loading (teks untuk pembaca layar)
  "Memuat data...": "Loading data...",
  "Memuat...": "Loading...",
  "Memuat pengaturan...": "Loading settings...",

  // Pesan server umum (utils/d1ApiError.ts); disamakan untuk semua halaman.
  "Terjadi kesalahan pada server. Silakan coba lagi atau hubungi admin.": "A server error occurred. Please try again or contact an admin.",
  "Ketik untuk mencari...": "Type to search...",
  "Tidak ada yang cocok.": "No matches.",
};
