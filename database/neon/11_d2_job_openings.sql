-- ====================================================================
-- SQUAD D2: TABEL KONFIGURASI BUKA/TUTUP LOWONGAN (d2_job_openings)
-- Relasi 1-to-1 ke public.d1_job_positions (tidak mengubah tabel D1)
-- ====================================================================

CREATE TABLE IF NOT EXISTS public.d2_job_openings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL UNIQUE REFERENCES public.d1_job_positions(id) ON DELETE CASCADE,
  is_open BOOLEAN NOT NULL DEFAULT false,
  updated_by VARCHAR(150),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_d2_job_openings_is_open
  ON public.d2_job_openings (is_open);

COMMENT ON TABLE public.d2_job_openings IS
  'Squad D2 - Pengaturan buka/tutup lowongan kerja yang terhubung ke d1_job_positions untuk tampilan publik Job List dan validasi pendaftaran.';
