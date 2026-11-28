// Kamus EN untuk D1 (posisi). Kunci = teks sumber Bahasa Indonesia persis seperti di kode, nilai = Bahasa Inggris.
// Placeholder {nama} harus sama di kunci dan nilai.
export const posisiEn: Record<string, string> = {
  // Halaman Posisi: header, ringkasan, filter
  "Posisi Pekerjaan": "Job Positions",
  "Kelola data posisi jabatan, struktur departemen, dan tingkat hirarki di PT Andima Transportindo.":
    "Manage job positions, department structure, and hierarchy levels at PT Andima Transportindo.",
  "Tambah Posisi Baru": "Add New Position",
  "Mode Baca Saja": "Read-Only Mode",
  "Total Posisi": "Total Positions",
  "Posisi Aktif": "Active Positions",
  "Posisi Inaktif": "Inactive Positions",
  "Departemen": "Department",
  "Cari nama atau kode posisi...": "Search position name or code...",
  "Hapus teks pencarian": "Clear search",
  "Semua Departemen": "All Departments",
  "Semua Status": "All Statuses",
  "Reset semua filter dan pencarian": "Reset all filters and search",
  "Tidak ada filter aktif": "No active filters",
  "Reset Filter": "Reset Filters",

  // Aksi massal
  "posisi terpilih": "positions selected",
  "Ubah status terpilih menjadi Active": "Set selected to Active",
  "Ubah status terpilih menjadi Inactive": "Set selected to Inactive",
  "Hapus Terpilih ({count})": "Delete Selected ({count})",
  "Batalkan Pilihan": "Clear Selection",

  // Tabel
  "Memuat data posisi...": "Loading positions...",
  "Pilih Semua di Halaman Ini": "Select All on This Page",
  "Kode / Nama Posisi": "Code / Position Name",
  "Aksi": "Actions",
  "Lihat Detail": "View Details",
  "Edit Posisi": "Edit Position",
  "Hapus Posisi": "Delete Position",
  "Pulihkan Posisi": "Restore Position",
  "Tidak ada data posisi yang sesuai.": "No matching positions found.",

  // Notifikasi
  "Gagal memuat data posisi.": "Failed to load positions.",
  "Tidak dapat terhubung ke server.": "Unable to connect to the server.",
  'Posisi "{name}" berhasil ditambahkan.': 'Position "{name}" added successfully.',
  "Error: {message}": "Error: {message}",
  "Gagal menambahkan posisi.": "Failed to add position.",
  "Posisi berhasil diperbarui.": "Position updated successfully.",
  "Gagal memperbarui posisi.": "Failed to update position.",
  'Posisi "{name}" dipindahkan ke Deleted.': 'Position "{name}" moved to Deleted.',
  "Gagal menghapus posisi.": "Failed to delete position.",
  "Posisi berhasil dipulihkan dengan status Active.": "Position restored with Active status.",
  "Gagal memulihkan posisi.": "Failed to restore position.",
  "{count} posisi dipindahkan ke Deleted": "{count} position(s) moved to Deleted",
  "{count} posisi sudah berstatus Deleted (dilewati)": "{count} position(s) already Deleted (skipped)",
  "Tidak ada posisi yang diproses.": "No positions were processed.",
  "Sebagian atau seluruh posisi gagal dihapus.": "Failed to delete some or all positions.",
  "Status {count} posisi terpilih berhasil diubah menjadi {status}.":
    "Status of {count} selected position(s) changed to {status}.",
  "Sebagian atau seluruh status posisi gagal diperbarui.": "Failed to update the status of some or all positions.",
  "Sebagian posisi gagal dihapus: {success} berhasil, {failed} gagal. Error: {message}":
    "Partially failed to delete positions: {success} succeeded, {failed} failed. Error: {message}",
  "Sebagian status posisi gagal diubah: {success} berhasil, {failed} gagal. Error: {message}":
    "Partially failed to change position status: {success} succeeded, {failed} failed. Error: {message}",
  "{count} posisi Deleted dilewati (pulihkan lewat aksi Pulihkan Posisi)":
    "{count} Deleted position(s) skipped (restore them with the Restore Position action)",
  "Gagal memuat daftar departemen: {message}": "Failed to load the department list: {message}",
  "Gagal memuat data departemen.": "Failed to load departments.",

  // Konfirmasi
  "{names}, dan {count} lainnya": "{names}, and {count} more",
  "Hapus posisi?": "Delete position?",
  'Posisi "{name}" akan dipindahkan ke status Deleted. Data tidak dihapus permanen dan bisa dipulihkan.':
    'Position "{name}" will be moved to Deleted status. The data is not permanently deleted and can be restored.',
  "Ya, hapus": "Yes, delete",
  "Pulihkan posisi?": "Restore position?",
  'Posisi "{name}" akan dikembalikan ke status Active.': 'Position "{name}" will be restored to Active status.',
  "Ya, pulihkan": "Yes, restore",
  "Hapus {count} posisi?": "Delete {count} position(s)?",
  "{names} akan dipindahkan ke status Deleted. Posisi yang sudah Deleted dilewati. Data bisa dipulihkan.":
    "{names} will be moved to Deleted status. Positions already Deleted will be skipped. The data can be restored.",
  "Ya, hapus semua": "Yes, delete all",
  "Ubah status menjadi {status}?": "Change status to {status}?",
  "{count} posisi terpilih ({names}) akan diubah menjadi {status}.":
    "{count} selected position(s) ({names}) will be changed to {status}.",
  "Ya, ubah": "Yes, change",

  // Form tambah/edit posisi
  "Nama posisi wajib diisi antara 3 - 100 karakter.": "Position name is required and must be 3–100 characters.",
  "Deskripsi tidak boleh melebihi 500 karakter.": "Description cannot exceed 500 characters.",
  "Tutup": "Close",
  "Kode Posisi": "Position Code",
  "Nama Posisi": "Position Name",
  "Contoh: Financial Analyst": "e.g. Financial Analyst",
  "Level Jabatan": "Job Level",
  "Atasan Langsung": "Direct Supervisor",
  "— Tidak ada / puncak hierarki —": "— None / top of hierarchy —",
  "Atasan sebelumnya tidak lagi berlevel lebih tinggi; pilih ulang.":
    "The previous supervisor is no longer at a higher level; please select again.",
  "Deskripsi Posisi": "Position Description",
  "Jelaskan peran utama dan tanggung jawab posisi...": "Describe the main role and responsibilities of the position...",
  "Status Posisi": "Position Status",
  "Bawahan Langsung": "Direct Reports",
  "Batal": "Cancel",
  "Simpan Posisi": "Save Position",
  "Simpan": "Save",
  "Tambah": "Add",

  // Detail posisi
  "Tidak ada deskripsi rinci yang tersedia.": "No detailed description available.",

  // Requirement posisi
  "Gagal memuat data: {message}": "Failed to load data: {message}",
  "Coba lagi": "Try again",
  "Gagal memuat requirement.": "Failed to load requirements.",
  "Gagal menambah requirement.": "Failed to add requirement.",
  "Nonaktifkan requirement?": "Deactivate requirement?",
  '"{name}" tidak lagi tampil di checklist posisi ini. Data tetap tersimpan.':
    '"{name}" will no longer appear in this position\'s checklist. The data is kept.',
  "Ya, nonaktifkan": "Yes, deactivate",
  "Gagal menonaktifkan requirement.": "Failed to deactivate requirement.",
  "Requirement Posisi": "Position Requirements",
  "Memuat...": "Loading...",
  "Belum ada requirement.": "No requirements yet.",
  "(nilai tambah)": "(nice to have)",
  "Diminta oleh: {name}": "Requested by: {name}",
  "Nonaktifkan requirement": "Deactivate requirement",
  "Contoh: Minimal S1 Akuntansi / Perpajakan": "e.g. Minimum bachelor's degree in Accounting / Taxation",
  "Diminta oleh (nama / jabatan peminta)": "Requested by (requester's name / title)",
  "Wajib (tidak dicentang = nilai tambah)": "Mandatory (unchecked = nice to have)",
  // Kategori requirement (nilai DB, hanya diterjemahkan saat ditampilkan)
  "Pendidikan": "Education",
  "Pengalaman": "Experience",
  "Keahlian": "Skills",
  "Lisensi & Dokumen": "Licenses & Documents",
  "Kondisi Kerja": "Working Conditions",
  "Khusus Peminta": "Requester-Specific",

  // Persyaratan sertifikasi
  "Gagal memuat sertifikasi.": "Failed to load certifications.",
  "Nama sertifikasi wajib diisi.": "Certification name is required.",
  "Gagal menambah sertifikasi.": "Failed to add certification.",
  "Nonaktifkan sertifikasi?": "Deactivate certification?",
  '"{name}" tidak lagi menjadi persyaratan posisi ini. Data tetap tersimpan.':
    '"{name}" will no longer be a requirement for this position. The data is kept.',
  "Sertifikat masih dimiliki karyawan": "Certificate is still held by employees",
  "Data D3 belum bisa dicek": "D3 data cannot be checked yet",
  "{message} Tetap nonaktifkan persyaratan ini?": "{message} Deactivate this requirement anyway?",
  "Tetap nonaktifkan": "Deactivate anyway",
  "Gagal menonaktifkan sertifikasi.": "Failed to deactivate certification.",
  'Persyaratan "{name}" dinonaktifkan.': 'Requirement "{name}" deactivated.',
  "Persyaratan Sertifikasi": "Certification Requirements",
  "Belum ada persyaratan sertifikasi.": "No certification requirements yet.",
  "Wajib": "Mandatory",
  "Opsional": "Optional",
  "Masa berlaku:": "Validity:",
  "{count} bulan": "{count} months",
  "seumur hidup / tidak ditentukan": "lifetime / unspecified",
  "Nonaktifkan persyaratan": "Deactivate requirement",
  "Nama sertifikasi, mis. Brevet A/B, Dangerous Goods, PPJK": "Certification name, e.g. Brevet A/B, Dangerous Goods, PPJK",
  "Penerbit (opsional)": "Issuer (optional)",
  "Masa berlaku (bulan)": "Validity (months)",
  "Wajib untuk posisi ini": "Mandatory for this position",

  // Modal download / export
  "File PDF (.pdf) laporan posisi berhasil diunduh.": "Position report PDF (.pdf) downloaded successfully.",
  "File Excel (.xlsx) laporan posisi berhasil diunduh.": "Position report Excel file (.xlsx) downloaded successfully.",
  "File CSV (.csv) data posisi berhasil diunduh.": "Position data CSV file (.csv) downloaded successfully.",
  "Terjadi kesalahan saat memproses unduhan data.": "An error occurred while processing the download.",
  "Dokumen PDF (Siap Cetak)": "PDF Document (Print-Ready)",
  "Format laporan eksekutif formal dengan kop resmi PT Andima Transportindo & kolom persetujuan.":
    "Formal executive report format with the official PT Andima Transportindo letterhead & approval section.",
  "Microsoft Excel (.xlsx)": "Microsoft Excel (.xlsx)",
  "Tabel spreadsheet format OpenXML (.xlsx) dengan kolom rapi dan ringkasan metrik.":
    "OpenXML (.xlsx) spreadsheet with neatly arranged columns and a metrics summary.",
  "File Data CSV (.csv)": "CSV Data File (.csv)",
  "Format data mentah berstandar RFC-4180 (UTF-8 BOM), siap untuk analisis atau integrasi data.":
    "RFC-4180 raw data format (UTF-8 BOM), ready for analysis or data integration.",
  "Download Laporan Posisi": "Download Position Report",
  "Pilih format berkas untuk laporan eksekutif": "Choose a file format for the executive report",
  "1. Pilih Format Berkas": "1. Choose File Format",
  "Menyiapkan...": "Preparing...",
  "Download {format}": "Download {format}",

  // Pesan dari API /api/d1/positions (ditampilkan apa adanya lewat t())
  "Nama posisi dan departemen wajib diisi": "Position name and department are required",
  "Departemen tidak ditemukan atau sudah dihapus": "Department not found or has been deleted",
  "Database masih membatasi posisi hanya untuk departemen lama. Jalankan migrasi 20261110_d1_drop_departemen_check.sql di Supabase.":
    "The database still restricts positions to legacy departments. Run migration 20261110_d1_drop_departemen_check.sql in Supabase.",
  "Posisi tidak ditemukan": "Position not found",
  "Nama posisi wajib diisi antara 3 - 100 karakter": "Position name is required and must be 3–100 characters",
  "Departemen wajib diisi": "Department is required",
  "Deskripsi tidak boleh melebihi 500 karakter": "Description cannot exceed 500 characters",
  "Status posisi tidak valid": "Invalid position status",
  "Departemen posisi ini sudah dihapus. Pulihkan dulu departemennya (tambahkan lagi nama yang sama di halaman Departemen), lalu pulihkan posisi ini.":
    "This position's department has been deleted. Restore the department first (add the same name again on the Departments page), then restore this position.",
  "Kode posisi wajib diisi": "Position code is required",
  "Tidak ada data posisi untuk diperbarui": "No position data to update",
  "Posisi dengan nama/kode ini sudah ada": "A position with this name/code already exists",
  "Posisi sudah berstatus Deleted. Data tidak dihapus permanen; pulihkan bila diperlukan.":
    "Position is already Deleted. The data is not permanently deleted; restore it if needed.",
  "Posisi tidak bisa menjadi atasan dirinya sendiri": "A position cannot be its own supervisor",
  "Posisi atasan tidak ditemukan": "Supervisor position not found",
  "Posisi atasan sudah berstatus Deleted": "Supervisor position is already Deleted",
  "Level jabatan tidak bisa diubah: ada bawahan langsung yang levelnya tidak lebih rendah dari level baru. Ubah dulu level atau atasan bawahan tersebut.":
    "The job level cannot be changed: a direct subordinate's level is not lower than the new level. Change that subordinate's level or supervisor first.",
  "Hierarki melingkar: atasan yang dipilih adalah bawahan (langsung atau tidak langsung) dari posisi ini. Pilih atasan lain.":
    "Circular hierarchy: the selected supervisor is a (direct or indirect) subordinate of this position. Choose another supervisor.",
  "Rantai atasan terlalu panjang atau sudah melingkar. Periksa data atasan langsung pada posisi-posisi di atasnya.":
    "The supervisor chain is too long or already circular. Check the direct supervisor of the positions above it.",
  // .../requirements
  "Tabel requirement posisi belum ada. Jalankan migrasi 20261109_d1_position_requirements.sql di Supabase.":
    "The position requirements table does not exist yet. Run migration 20261109_d1_position_requirements.sql in Supabase.",
  "Isi requirement 3–300 karakter": "Requirement text must be 3–300 characters",
  "Requirement khusus peminta wajib mencantumkan siapa yang meminta": "Requester-specific requirements must state who requested them",
  "Posisi tidak ditemukan atau sudah dihapus": "Position not found or has been deleted",
  "Requirement tidak ditemukan": "Requirement not found",
  // .../certifications
  "Masa berlaku sertifikasi harus 1–120 bulan (kosongkan bila seumur hidup)":
    "Certification validity must be 1–120 months (leave blank for lifetime)",
  "Nama sertifikasi (certification_name) wajib diisi": "Certification name (certification_name) is required",
  "Sertifikasi dengan nama ini sudah ada di posisi ini": "A certification with this name already exists for this position",
  "Sertifikasi tidak ditemukan": "Certification not found",
  // Umum dari server (friendlyErrorMessage, log aktivitas)
  "Server database tidak dapat dihubungi. Periksa koneksi lalu coba lagi.":
    "The database server cannot be reached. Check your connection and try again.",
  "Terjadi kesalahan pada server. Silakan coba lagi atau hubungi admin.":
    "A server error occurred. Please try again or contact an administrator.",
  "Perubahan tersimpan, tetapi log aktivitas gagal dicatat.": "Changes saved, but the activity log could not be recorded.",
  "Gagal menghapus {count} posisi. Error: {message}": "Failed to delete {count} positions. Error: {message}",
  "Gagal mengubah status {count} posisi. Error: {message}": "Failed to change the status of {count} positions. Error: {message}",
};
