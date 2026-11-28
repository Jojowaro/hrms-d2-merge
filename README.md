# ANDIMA HRMS — Web Gabungan D1 + D2 + D3

Satu aplikasi Next.js 16 (App Router) + Supabase yang menggabungkan fitur squad D1, D2, dan D3.
Sidebar & navbar memakai gaya **Andima CRM** (`PISD-X-ANDIMA/Andima-CRM`, branch `week9`).

## Sumber

| Bagian | Repo | Branch |
|---|---|---|
| Gaya sidebar & navbar | PISD-X-ANDIMA/Andima-CRM | `week9` |
| D1 — Manajemen Posisi & Kompetensi | valentaditya/hrms-deploy | `main` |
| D2 — Recruitment Pipeline | Jojowaro/deploy_minggu_5 | `main` |
| D3 — Employee Management (basis proyek) | PISD-X-ANDIMA/Andima-HRMS | `D3-003-neon-migrated-ready` |

## Alur

`/login` → **`/` landing page** (dari D1: pilih modul divisi) → modul **Human Resources** → fitur HRMS.
Modul divisi lain ditampilkan sebagai "Belum tersedia". Klik logo ANDIMA di sidebar untuk kembali ke landing page.

## Hak akses per role

Aturan ada di `lib/access-rules.ts` dan dipakai sidebar, proxy, serta API Neon. Role dibaca dari `b2_register.app_role`.

| Fitur | HR | Non-HR (Employee, Manager, dll.) |
|---|---|---|
| D1 Manajemen Posisi & Kompetensi | ✅ | ❌ |
| D2 Recruitment Pipeline (kanban, fit & proper) | ✅ | ❌ |
| D2 Portal Lowongan (`/jobs`) | ✅ publik | ✅ publik |
| D3 Presensi & Produktivitas | ✅ | ❌ |
| D3 fitur lain (Presensi, Profil, Biometrik, Riwayat Presensi, Feedback & Reward, Laporan & Tiket) | ✅ | ✅ |

Non-HR yang membuka halaman khusus HR diarahkan ke landing page dengan pesan; API khusus HR membalas 403.

## Menu (sidebar)

- **Presensi** → `/face-biometric-attendance` (D3)
- **HRMS**
  - **D1 · Manajemen Posisi & Kompetensi** — Departemen, Posisi Pekerjaan, Definisi KPI, Analisis Kesenjangan, Laporan & Ekspor, Log Aktivitas (`/manajemen-posisi-dan-kompetensi/*`)
  - **D2 · Recruitment Pipeline** — Pipeline Kandidat (`/kanban`, termasuk `/fit-proper`), Portal Lowongan Kerja (`/jobs`, publik)
  - **D3 · Manajemen Karyawan** — Profil Karyawan, Registrasi Biometrik, Riwayat & Koreksi Presensi, Presensi & Produktivitas (HR/Manager), Feedback & Reward, Laporan & Tiket

## Struktur penting

| File | Isi |
|---|---|
| `components/AppShell.tsx` | Layout gabungan (gaya CRM DashboardShell): sidebar sticky, bisa disembunyikan, drawer di HP |
| `components/Sidebar.tsx` | Sidebar gaya CRM; daftar menu ada di `MENU_SECTIONS` |
| `components/AppNavbar.tsx` | Navbar bersama gaya CRM (breadcrumb + akun). Dipakai oleh header D1, D2, D3 |
| `components/AppHeader.tsx` | Header halaman D3 → AppNavbar + toggle bahasa + lonceng tiket |
| `components/posisi-kompetensi/PosisiKompetensiShell.tsx` | Shell D1 → AppNavbar + toggle bahasa D1 + lonceng D1 |
| `components/d2/Header.tsx` | Header D2 → AppNavbar + toggle bahasa D2 + lonceng |
| `proxy.ts` | Sesi Supabase untuk semua rute + keamanan D1 (rate limit, CSRF, CSP) untuk `/api/d1` & halaman D1 |
| `utils/supabase/middleware.ts` | Daftar rute wajib login (D1, D2, D3) + cek role halaman sistem D2 |
| `next.config.ts` | Rewrite URL pendek D2 (`/jobs`, `/registration-form`, `/kanban`, `/fit-proper`) |

File yang dipindah supaya tidak bentrok antar squad:

- D1 `components/Pagination.tsx` → `components/d1/Pagination.tsx`
- D1 `utils/supabase/server.ts` → `utils/supabase/d1-server.ts` (signature `createClient(cookieStore)`)
- D2 `lib/i18n/*` → `lib/d2-i18n/*`
- D2 `components/Header.tsx` → `components/d2/Header.tsx`

## Database: Neon

Semua squad memakai satu database **Neon** (`DATABASE_URL` di `.env.local`). Nama tabel sama seperti
di Supabase dulu, jadi kode D1/D2/D3 yang memakai `supabase-js` **tidak diubah**: `supabase-js`
diarahkan ke API internal `/api/neon` yang menerjemahkan request ke SQL di Neon.

| File | Isi |
|---|---|
| `lib/neon/postgrest.ts` | Pengganti PostgREST: `.from().select/insert/update/upsert/delete`, filter, embed relasi, count, `single()`, RPC |
| `lib/neon/auth.ts` | Pengganti Supabase Auth: login dari tabel `b2_register` (email + password), token JWT (`AUTH_SECRET`) |
| `lib/neon/storage.ts` | Pengganti Supabase Storage: file disimpan di folder `NEON_STORAGE_DIR` |
| `lib/neon/ported-functions.ts` | RPC D3 (dari `database/neon/90_ditunda_auth.sql`) yang dijalankan sebagai fungsi sementara `pg_temp` — skema Neon tidak diubah |
| `lib/neon/handler.ts` | Dispatcher `/rest/v1`, `/auth/v1`, `/storage/v1` |
| `app/api/neon/[...path]/route.ts` | Endpoint untuk browser |
| `instrumentation.ts` | Mengalihkan `fetch` mentah D2 ke `/rest/v1` ke Neon |

Aturan akses (pengganti RLS Supabase, yang belum terpasang di Neon):
- Tanpa login: hanya boleh membaca `b2_register.employee_id` (dipakai halaman register).
- Login: boleh membaca/menulis tabel aplikasi, kecuali `b2_register`, `d3_user_access`, `b3_log_login` (hanya dari server).
- Kolom `b2_register.password` tidak pernah bisa dibaca lewat API.
- Kunci server (`SUPABASE_SERVICE_ROLE_KEY`) dipakai API D1 & D2 di server.

## Menjalankan

```bash
npm install
cp .env.example .env.local   # isi DATABASE_URL Neon, AUTH_SECRET, SUPABASE_SERVICE_ROLE_KEY
npm run dev
```

Migrasi database ada di `supabase/migrations` (D3 + D2) dan `database/neon` (D3).

## Catatan yang masih perlu dibereskan

- **Password di `b2_register` masih teks biasa** untuk akun lama. Login mendukung keduanya; akun baru dari halaman register disimpan sebagai hash bcrypt. Sebaiknya akun lama di-hash (koordinasi dengan pemilik tabel B2/MID).
- **Aturan akses masih per tabel**, belum per baris seperti RLS Supabase (user login bisa membaca data tabel aplikasi milik user lain lewat API).
- **Trigger audit D3** di `90_ditunda_auth.sql` belum aktif di Neon, jadi log audit otomatis D3 belum tercatat.
- **File lama di Supabase Storage** tidak ikut pindah; file baru disimpan lokal (tidak permanen di hosting serverless).
- D1 membaca role dari tabel `d3_user_access`, D3 & sidebar dari `b2_register`.
- **Tiga sistem bahasa terpisah** (D1, D2, D3 masing-masing punya toggle EN/ID sendiri).
- Error `npm run lint` yang tersisa berasal dari kode asli D1/D2 (`no-explicit-any`, `set-state-in-effect`), bukan dari penggabungan.
