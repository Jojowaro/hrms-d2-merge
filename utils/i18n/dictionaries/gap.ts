// Kamus EN untuk D1 (gap). Kunci = teks sumber Bahasa Indonesia persis seperti di kode, nilai = Bahasa Inggris.
// Placeholder {nama} harus sama di kunci dan nilai.
export const gapEn: Record<string, string> = {
  // Halaman Gap Analysis: header & filter
  "Analisis Kesenjangan Kinerja KPI (Gap Analysis)": "KPI Performance Gap Analysis",
  "Gap KPI karyawan terhadap target KPI posisinya. Standar target 85. Utamanya untuk trainee dan karyawan promosi.":
    "Employee KPI gap against their position's KPI target. Standard target is 85. Mainly for trainees and promoted employees.",
  "Trainee (Probation / Intern)": "Trainees (Probation / Intern)",
  "Semua karyawan aktif": "All active employees",
  "Tampilkan data dummy": "Show dummy data",
  "Muat ulang data karyawan dan KPI": "Reload employee and KPI data",
  "Muat Ulang": "Reload",
  "Download Laporan Gap Analysis": "Download Gap Analysis Report",
  "Download Laporan": "Download Report",
  "Cari nama karyawan, ID karyawan, posisi, atau departemen...": "Search employee name, employee ID, position, or department...",
  "Semua Departemen": "All Departments",
  "Semua Status": "All Statuses",

  // Kartu ringkasan & status KPI (utils/kpiScore.ts)
  "Karyawan Aktif": "Active Employees",
  "Karyawan Trainee": "Trainee Employees",
  "{n} belum dinilai": "{n} not yet scored",
  "High": "High",
  "Average": "Average",
  "Under": "Under",
  "Belum Dinilai": "Not Yet Scored",
  "High (> 85)": "High (> 85)",
  "Average (80–85)": "Average (80–85)",
  "Under (< 80)": "Under (< 80)",
  "Skor KPI di atas 85": "KPI score above 85",
  "Skor KPI 80 sampai 85": "KPI score from 80 to 85",
  "Skor KPI di bawah 80, perlu perhatian HR": "KPI score below 80, needs HR attention",
  "Belum ada skor KPI dari penilaian (D4)": "No KPI score from appraisal (D4) yet",

  // Tabel karyawan
  "Memuat data karyawan dan definisi KPI...": "Loading employee data and KPI definitions...",
  "Karyawan": "Employee",
  "Posisi": "Position",
  "Target KPI Posisi": "Position KPI Target",
  "Skor KPI": "KPI Score",
  "{n} Indikator KPI ({weight}%)": "{n} KPI Indicators ({weight}%)",
  "KPI posisi belum didefinisikan": "Position KPI not defined yet",
  "{n} sertifikat wajib bermasalah": "{n} required certificate(s) with issues",
  "Sertifikat lengkap": "Certificates complete",
  "Tampilkan rincian indikator kinerja": "Show performance indicator details",
  "Tidak ada karyawan aktif yang terlihat untuk akun ini.": "No active employees are visible to this account.",
  "Belum ada karyawan berstatus Probation atau Intern. Pilih \"Semua karyawan aktif\" untuk melihat karyawan lain.":
    "No employees with Probation or Intern status yet. Choose \"All active employees\" to see other employees.",
  "Tidak ada data yang cocok dengan filter atau pencarian.": "No data matches the filter or search.",

  // Modal rincian KPI
  "Rincian Indikator Kinerja (KPI Breakdown)": "KPI Breakdown",
  "[DATA DUMMY]": "[DUMMY DATA]",
  "Karyawan:": "Employee:",
  "Posisi:": "Position:",
  "Skor KPI (Aktual)": "KPI Score (Actual)",
  "Gap Keseluruhan": "Overall Gap",
  "Indikator Kinerja Posisi": "Position Performance Indicators",
  "Total {n} Indikator Kinerja": "Total {n} Performance Indicators",
  "No": "No.",
  "Indikator Kinerja (KPI)": "Performance Indicator (KPI)",
  "Bobot": "Weight",
  "Skor": "Score",
  "Skor Berbobot": "Weighted Score",
  "Posisi ini belum punya definisi KPI di menu Definisi KPI.": "This position has no KPI definition in the KPI Definition menu yet.",
  "Kepatuhan Sertifikasi Posisi": "Position Certification Compliance",
  "Posisi ini belum punya persyaratan sertifikasi.": "This position has no certification requirements yet.",
  "Persyaratan": "Requirement",
  "Sertifikat Karyawan": "Employee Certificate",
  "Berlaku s/d": "Valid Until",
  "wajib": "required",
  "opsional": "optional",
  "Valid": "Valid",
  "Akan Habis": "Expiring Soon",
  "Kedaluwarsa": "Expired",
  "Belum Punya": "Not Held",
  "Tutup": "Close",

  // Pesan error & catatan dari server (app/api/d1/gap-analysis/route.ts)
  "Gagal memuat data gap analysis.": "Failed to load gap analysis data.",
  "Gagal memuat data dari server.": "Failed to load data from the server.",
  "Data karyawan butuh login akun Supabase (akun hasil Register), atau isi SUPABASE_SERVICE_ROLE_KEY di .env.local untuk pengecekan lokal.":
    "Employee data requires signing in with a Supabase account (an account created via Register), or set SUPABASE_SERVICE_ROLE_KEY in .env.local for local testing.",
  "Server database tidak dapat dihubungi. Periksa koneksi lalu coba lagi.": "The database server cannot be reached. Check your connection and try again.",
  "Terjadi kesalahan pada server. Silakan coba lagi atau hubungi admin.": "A server error occurred. Please try again or contact an admin.",
  "Sertifikat karyawan dari D3 tidak dapat dibaca untuk akun ini; status sertifikat dianggap \"Belum Punya\".":
    "Employee certificates from D3 cannot be read for this account; certificate status is treated as \"Not Held\".",
  "Tabel skor KPI (d1_kpi_scores) belum ada. Jalankan migrasi 20261109_d1_kpi_scores.sql.":
    "The KPI score table (d1_kpi_scores) does not exist yet. Run migration 20261109_d1_kpi_scores.sql.",

  // Modal ekspor (components/posisi-kompetensi/ExportGapModal.tsx)
  "File PDF (.pdf) gap analysis berhasil diunduh.": "Gap analysis PDF file (.pdf) downloaded successfully.",
  "File Excel (.xlsx) gap analysis berhasil diunduh.": "Gap analysis Excel file (.xlsx) downloaded successfully.",
  "File CSV (.csv) gap analysis berhasil diunduh.": "Gap analysis CSV file (.csv) downloaded successfully.",
  "Terjadi kesalahan saat memproses unduhan analisis kesenjangan.": "An error occurred while processing the gap analysis download.",
  "Dokumen PDF (Siap Cetak)": "PDF Document (Print-Ready)",
  "Rekomendasi Owner": "Owner's Recommendation",
  "Format landscape eksekutif formal dengan kop resmi PT Andima Transportindo, matriks gap, dan rekomendasi.":
    "Formal executive landscape format with the official PT Andima Transportindo letterhead, gap matrix, and recommendations.",
  "Microsoft Excel (.xlsx)": "Microsoft Excel (.xlsx)",
  "Lengkap & Terstruktur": "Complete & Structured",
  "Tabel spreadsheet OpenXML (.xlsx) dengan kolom standar, level aktual, selisih gap, dan tindak lanjut.":
    "OpenXML spreadsheet table (.xlsx) with standard, actual level, gap difference, and follow-up columns.",
  "File Data CSV (.csv)": "CSV Data File (.csv)",
  "Universal": "Universal",
  "Format data teks terpisah koma (RFC-4180 UTF-8 BOM) untuk analisis spreadsheet atau integrasi HCIS.":
    "Comma-separated text data format (RFC-4180 UTF-8 BOM) for spreadsheet analysis or HCIS integration.",
  "Pilih format berkas untuk laporan kesenjangan kompetensi": "Choose a file format for the competency gap report",
  "1. Pilih Format Berkas": "1. Choose File Format",
  "Batal": "Cancel",
  "Menyiapkan...": "Preparing...",
  "Download {format}": "Download {format}",
};
