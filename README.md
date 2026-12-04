# ANDIMA HRMS (Gabungan Modul D1–D4)

Aplikasi **Human Resource Management System (HRMS)** terpadu untuk **PT. Andima Transportindo** yang menggabungkan 4 modul utama ke dalam satu aplikasi Next.js App Router dengan database PostgreSQL (Neon) dan Prisma ORM:

- **D1 — Manajemen Posisi & Kompetensi:** departemen, posisi jabatan, requirement, sertifikasi, KPI posisi, gap analysis, laporan, dan log aktivitas.
- **D2 — Recruitment Pipeline:** portal lowongan publik (`/jobs`, `/registration-form`), kanban kandidat (`/kanban`), evaluasi Fit & Proper (`/fit-proper`), notifikasi email, dan integrasi MID.
- **D3 — Manajemen Karyawan & Presensi:** direktori & profil karyawan, presensi biometrik wajah (`/face-biometric-attendance`), presensi & produktivitas (`/attendance`, `/attendance-productivity`), tiket laporan karyawan (`/employee-report-ticket`), serta feedback & reward (`/feedback-reward`).
- **D4 — Performance & Training:** dashboard kinerja (`/dashboard`), penilaian kinerja (`/performance`), KPI bulanan & harian (`/kpi`, `/daily-kpi`), asesmen kompetensi (`/competency`), kebutuhan pengembangan (`/development`), dan catatan pelatihan (`/training`).

---

## 1. Requirement & Versi Software

### Runtime, Framework & Infrastruktur
| Komponen | Versi yang Dipakai / Disarankan | Keterangan |
| --- | --- | --- |
| **Node.js** | `>= 20.x` LTS *(diuji di `v22.22.1`)* | Runtime server Next.js |
| **npm** | `>= 10.x` *(diuji di `10.9.11`)* | Package manager (`package-lock.json`) |
| **Next.js** | `^16.4.6` (App Router + Turbopack) | Framework full-stack React |
| **React / React DOM** | `19.2.8` | Library UI |
| **TypeScript** | `^5` | Type checking |
| **Tailwind CSS** | `^4` (`@tailwindcss/postcss`) | Styling |
| **PostgreSQL** | **PostgreSQL 17** *(Neon Serverless Postgres 17.6, kompatibel PostgreSQL 16+)* | Database utama |
| **Prisma ORM** | `7.10.1` (`prisma`, `@prisma/client`, `@prisma/adapter-pg`) | ORM & driver adapter PostgreSQL |
| **PostgreSQL CLI (`psql`)** | `>= 16` | Untuk menjalankan file migrasi SQL |
| **Nginx** | `>= 1.18` *(disarankan `1.24+`)* | Reverse proxy & SSL termination di server production |
| **PM2** *(atau `systemd`)* | `>= 5.x` | Process manager untuk menjaga server Next.js tetap hidup |

### Dependensi Utama (`package.json`)
| Paket | Versi | Kegunaan |
| --- | --- | --- |
| `next` | `^16.4.6` | Web framework (SSR, API Routes, Proxy/Middleware) |
| `react`, `react-dom` | `19.2.8` | UI rendering |
| `@prisma/client`, `@prisma/adapter-pg`, `prisma` | `7.10.1` | Prisma Client & PostgreSQL pool adapter untuk D1–D4 |
| `pg`, `@types/pg` | `^8.23.1` | Koneksi pool PostgreSQL |
| `@supabase/ssr`, `@supabase/supabase-js` | `^0.12.7`, `^2.117.2` | Client adapter menuju internal API `/api/neon` |
| `@vladmandic/human` | `3.3.6` | Deteksi & pengenalan wajah di browser (presensi biometrik D3) |
| `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner` | `^3.1181.0` | Penyimpanan file opsional berbasis S3/R2 (dokumen D2) |
| `nodemailer` | `^10.1.0` | Pengiriman email notifikasi kandidat (D2) |
| `jspdf`, `jspdf-autotable` | `^4.2.1`, `^5.0.8` | Ekspor laporan PDF |
| `xlsx` | `^0.18.5` | Ekspor laporan Excel |
| `lucide-react` | `^1.47.0` | Ikon UI |
| `sweetalert2` | `^11.26.25` | Dialog konfirmasi & notifikasi |
| `@fontsource-variable/geist`, `@fontsource-variable/geist-mono`, `@fontsource-variable/inter`, `@fontsource/poppins` | `^5.3.0` | Font lokal (tanpa dependensi Google Fonts eksternal saat runtime) |

---

## 2. Instalasi & Konfigurasi Environment

### 2.1 Clone & Install Dependensi
```bash
git clone <URL_REPOSITORY>
cd hrms-gabungan
npm ci
```
> `npm ci` (atau `npm install`) otomatis menjalankan script `postinstall` → `npm run generate:prisma` (`prisma generate`) untuk menghasilkan Prisma Client di `lib/generated/prisma`.

### 2.2 Konfigurasi `.env.local`
Salin template `.env.example` menjadi `.env.local` (untuk lokal/server):
```bash
cp .env.example .env.local
```

Isi variabel berikut di `.env.local`:

#### Variabel Wajib
| Variabel | Contoh / Nilai | Keterangan |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql://USER:PASS@HOST-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require` | Connection string PostgreSQL/Neon (disarankan memakai endpoint `-pooler`) |
| `AUTH_SECRET` | *(min. 32 karakter acak)* | Kunci penandatanganan JWT sesi login. Buat dengan:<br>`node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `NEXT_PUBLIC_SUPABASE_URL` | `http://neon.local/api/neon` | **Jangan diganti ke `supabase.co`** — mengarahkan adapter ke API Neon internal |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `neon-public` | Kunci publik adapter internal |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `neon-public` | Kunci anon adapter internal |
| `SUPABASE_SERVICE_ROLE_KEY` | *(string acak rahasia, server-only)* | Kunci internal server untuk API D1 & D2 (jangan diawali `NEXT_PUBLIC_`) |
| `NEXT_PUBLIC_APP_URL` | `https://hrms.domain-anda.com` *(atau `http://localhost:3000` di lokal)* | URL publik aplikasi (dipakai di link email & redirect) |

#### Variabel Opsional (Sesuai Fitur yang Digunakan)
| Variabel | Keterangan |
| --- | --- |
| `NEON_STORAGE_DIR` | Folder lokal penyimpanan file upload jika tidak memakai S3 (default `.neon-storage`). Pastikan folder ini bisa ditulis oleh user proses Node.js di server. |
| `NEON_PUBLIC_BUCKETS` | Daftar nama bucket publik (dipisah koma, default kosong). |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Konfigurasi SMTP untuk email notifikasi kandidat D2 (`nodemailer`). |
| `MID_INTEGRATION_API_KEY` | API key untuk endpoint integrasi MID (`/api/v1/integrations/mid/metrics`). |
| `AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `NEON_STORAGE_BUCKET`, `NEON_STORAGE_BUCKET_CERTIFICATES` | Konfigurasi S3 / R2 / Neon Object Storage untuk penyimpanan dokumen pelamar D2 secara persisten. |

---

## 3. Cara Menjalankan Migrasi Database

Proyek ini menggunakan **skema PostgreSQL bersama** (Neon / PostgreSQL 17) dengan file migrasi SQL di folder `database/neon/` dan `supabase/migrations-d4/`, serta **Prisma Client** (`prisma/schema.prisma`) untuk akses data D1–D4.

### 3.1 Menjalankan Migrasi SQL ke PostgreSQL / Neon
Pastikan `DATABASE_URL` sudah diset di terminal (untuk migrasi, gunakan **direct connection** jika tersedia, atau pooled URL yang mendukung DDL):
```bash
export DATABASE_URL="postgresql://USER:PASSWORD@HOST/neondb?sslmode=require"
```

Jalankan file migrasi inti di `database/neon/` **secara berurutan**:
```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/neon/01_tabel.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/neon/03_relasi_index.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/neon/04_fungsi_trigger_view.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/neon/05_b2_register.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/neon/08_d3_feedback_audit.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/neon/09_d3_sync_concurrency.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/neon/10_d3_attendance_and_ticket_guards.sql
```

> **Catatan Penting Migrasi:**
> - `06_relasi_ke_b2_register.sql` dan `07_trigger_di_b2_register.sql` bersifat **opsional** (menyentuh tabel bersama `b2_register` milik MID; jika tidak dijalankan, aplikasi tetap berjalan normal karena relasi virtual ditangani di `lib/neon/schema.ts`).
> - **`90_ditunda_auth.sql` JANGAN dijalankan** di PostgreSQL/Neon biasa karena bergantung pada `auth.users` / `auth.uid()` milik Supabase; aturan akses & fungsi D3/D4 di Neon sudah di-porting di `lib/neon/ported-functions.ts` dan `lib/neon/d4-rules.ts`.
> - Jika setup dari database kosong untuk modul **D4**, jalankan juga migrasi berurutan di `supabase/migrations-d4/`:
>   ```bash
>   for f in supabase/migrations-d4/*.sql; do
>     echo "Running $f ..."
>     psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f"
>   done
>   ```
> - Jika database sudah memiliki tabel D1–D4 (misalnya memakai database Neon tim yang sudah aktif), migrasi di atas **tidak perlu dijalankan ulang**.

### 3.2 Generate Prisma Client & Verifikasi Schema
Setelah database siap (atau setiap kali `prisma/schema.prisma` berubah), jalankan:
```bash
npx prisma validate
npm run generate:prisma
```
Untuk melihat/inspeksi isi tabel secara visual:
```bash
npx prisma studio
```

---

## 4. Cara Build & Menjalankan Aplikasi

### 4.1 Mode Development (Lokal)
```bash
npm run dev
```
Aplikasi berjalan di `http://localhost:3000`.

### 4.2 Verifikasi Typecheck & Lint
```bash
npm run typecheck
npm run lint
```

### 4.3 Production Build & Start
```bash
npm ci
npm run generate:prisma
npm run build
npm run start
```
Secara default, Next.js production server listen di `http://127.0.0.1:3000` (port bisa diubah lewat environment variable `PORT`, misalnya `PORT=3000`).

---

## 5. Cara Serve Production dengan Nginx

Karena Next.js menggunakan **App Router + Server Components + API Routes**, aplikasi dijalankan sebagai **Node.js server** di port lokal (misalnya `127.0.0.1:3000`), lalu **Nginx** bertindak sebagai **reverse proxy** di port `80`/`443`:

```text
Browser (HTTPS :443) ──▶ Nginx Reverse Proxy ──▶ Next.js Server (127.0.0.1:3000) ──▶ PostgreSQL / Neon
```

### 5.1 Jalankan Next.js dengan Process Manager (PM2)
Install PM2 secara global (sekali saja):
```bash
sudo npm install -g pm2
```

Masuk ke folder proyek, build, lalu jalankan lewat PM2:
```bash
cd /path/to/hrms-gabungan
npm ci
npm run generate:prisma
npm run build

NODE_ENV=production PORT=3000 pm2 start npm --name "andima-hrms" -- start
pm2 save
pm2 startup
```

Cek status & log:
```bash
pm2 status
pm2 logs andima-hrms
```

*(Alternatif tanpa PM2: gunakan `systemd` service yang menjalankan `/usr/bin/npm run start` dengan `WorkingDirectory=/path/to/hrms-gabungan` dan `Environment=NODE_ENV=production PORT=3000`.)*

### 5.2 Konfigurasi Nginx Reverse Proxy
Buat file konfigurasi baru di `/etc/nginx/sites-available/andima-hrms`:

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name hrms.domain-anda.com;

    # Batas ukuran upload (untuk CV pelamar D2, lampiran tiket & foto biometrik D3)
    client_max_body_size 20M;

    # Kompresi Gzip untuk mempercepat LCP & transfer aset
    gzip on;
    gzip_vary on;
    gzip_proxied any;
    gzip_comp_level 6;
    gzip_types text/plain text/css application/json application/javascript text/xml application/xml text/javascript image/svg+xml;

    # Cache aset statis hasil build Next.js (hash-based, aman di-cache permanen)
    location /_next/static/ {
        proxy_pass http://127.0.0.1:3000;
        expires 365d;
        add_header Cache-Control "public, immutable";
    }

    # Teruskan semua request halaman & API ke Next.js server
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;

        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";

        proxy_connect_timeout 60s;
        proxy_send_timeout 60s;
        proxy_read_timeout 60s;
        proxy_buffering off;
    }
}
```

### 5.3 Aktifkan Konfigurasi & Reload Nginx
```bash
sudo ln -s /etc/nginx/sites-available/andima-hrms /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

### 5.4 Aktifkan HTTPS (SSL) dengan Certbot *(Wajib untuk Presensi Biometrik)*
Browser modern **mewajibkan HTTPS** agar akses **kamera** dan **geolokasi** (fitur Presensi Biometrik Wajah D3) bisa berjalan di domain production:
```bash
sudo apt install certbot python3-certbot-nginx -y
sudo certbot --nginx -d hrms.domain-anda.com
```
Certbot otomatis mengubah konfigurasi Nginx menjadi port `443` (HTTPS) + redirect HTTP → HTTPS serta mengatur perpanjangan sertifikat otomatis.

### 5.5 Update / Redeploy di Server Nginx
Setiap kali ada update kode dari Git:
```bash
cd /path/to/hrms-gabungan
git pull
npm ci
npm run generate:prisma
npm run build
pm2 restart andima-hrms
```

---

## 6. Daftar Script NPM

| Script | Perintah | Fungsi |
| --- | --- | --- |
| `npm run dev` | `next dev` | Menjalankan server development (Turbopack) |
| `npm run build` | `next build` | Build production |
| `npm run start` | `next start` | Menjalankan hasil build production |
| `npm run lint` | `eslint` | Menjalankan linter ESLint |
| `npm run typecheck` | `tsc --noEmit` | Pengecekan tipe TypeScript |
| `npm run generate:prisma` | `prisma generate` | Generate Prisma Client (`lib/generated/prisma`) |
| `npm run generate:d3-rules` | `node scripts/generate-neon-d3-rules.mjs` | Regenerasi aturan porting D3 untuk Neon |
| `npm run test:rls:d3` | `bash scripts/test-d3-profile-rls.sh` | Uji aturan akses profil D3 |
| `npm run test:session-idle` | `bash scripts/test-d3-automatic-idle-logout.sh` | Uji automatic idle logout D3 |

---

## 7. Struktur Folder Utama

```text
hrms-gabungan/
├── app/                     # Next.js App Router (halaman & API routes D1–D4 + /api/neon)
├── components/              # Komponen UI bersama (Sidebar, AppShell, LandingPage, dll.)
├── database/neon/           # Skrip migrasi SQL PostgreSQL/Neon
├── docs/                    # Dokumentasi & runbook modul
├── lib/neon/                # Koneksi DB, Prisma Client (prisma.ts), handler PostgREST, auth, storage
├── modules/d4/              # Logika server & komponen modul D4 (Performance & Training)
├── prisma/                  # schema.prisma (56 model & 3 enum untuk D1–D4)
├── prisma.config.ts         # Konfigurasi Prisma 7 (membaca DATABASE_URL / .env.local)
├── proxy.ts                 # Middleware/Proxy Next.js 16 (sesi, proteksi rute, keamanan D1)
├── public/                  # Aset statis & model biometrik
├── scripts/                 # Skrip utilitas & pengujian
├── supabase/                # Riwayat migrasi SQL (D2, D3, D4) & skrip tes SQL
├── utils/                   # Helper akses, validasi, & adapter client
├── .env.example             # Template environment variables
└── vercel.json              # Konfigurasi region deployment (sin1 / Singapore)
```
