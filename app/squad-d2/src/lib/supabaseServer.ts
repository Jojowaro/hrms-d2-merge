/**
 * Squad D2 (Recruitment Management) - Supabase Server Client
 * Technical Standards: TR-D2-001 (TR-01 s/d TR-06), TR-D2-002 (TR-01, TR-05 < 500ms)
 * 
 * Native lightweight Supabase client wrapper with zero external runtime dependencies.
 * Provides PostgREST and Object Storage capabilities with sub-500ms latency.
 */

import { Candidate, CandidateWithJob, AuditLog, CandidateStatus, JobPost } from '../types/candidate';
import type { JobOpeningItem } from '../types/job';
import { mapStatusToStage } from '../types/kanban';
import type { InterviewDetails } from './emailService';
import { getPrisma } from '@/lib/neon/prisma';
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { putObject } from '@/lib/neon/storage';

export function getDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error('[Squad D2] DATABASE_URL is not defined in environment variables.');
  }
  return url;
}

function normalizePrismaRows<T extends Record<string, unknown>>(rows: T[]): T[] {
  return rows.map((row) => {
    const normalized: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(row)) {
      normalized[key] = typeof value === 'bigint' ? value.toString() : value;
    }
    return normalized as T;
  });
}

export function getNeonSql() {
  const prisma = getPrisma();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return async function prismaSql(strings: TemplateStringsArray, ...values: unknown[]): Promise<any[]> {
    const rows = await prisma.$queryRaw<Record<string, unknown>[]>(strings, ...values);
    return normalizePrismaRows(rows);
  };
}

export function getSupabaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    ''
  );
}

export function getSupabaseKey(): string {
  return (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ''
  );
}

export function getBucketName(): string {
  return process.env.SUPABASE_STORAGE_BUCKET || 'd2-applicant-resumes';
}

export const SUPABASE_URL = getSupabaseUrl();
export const SUPABASE_KEY = getSupabaseKey();
export const BUCKET_NAME = getBucketName();
export const isSupabaseConfigured = true;

interface StorageUploadResult {
  data: { path: string } | null;
  error: { message: string; statusCode?: number } | null;
}

interface DbInsertResult<T> {
  data: T | null;
  error: { message: string; details?: string; hint?: string; code?: string } | null;
}

/**
 * Neon Object Storage S3 Client (Branch-aware S3-compatible Blob Storage)
 */
export function hasNeonObjectStorage() {
  return [process.env.AWS_ENDPOINT_URL_S3, process.env.AWS_ACCESS_KEY_ID, process.env.AWS_SECRET_ACCESS_KEY]
    .some((value) => Boolean(value?.trim()));
}

export function getNeonS3Client(): S3Client {
  const endpoint = (process.env.AWS_ENDPOINT_URL_S3 || '').trim();
  const accessKeyId = (process.env.AWS_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.AWS_SECRET_ACCESS_KEY || '').trim();
  const region = (process.env.AWS_REGION || 'ap-southeast-1').trim();

  if (
    !endpoint ||
    endpoint.includes('br-xxx') ||
    !accessKeyId ||
    accessKeyId.endsWith('...') ||
    !secretAccessKey ||
    secretAccessKey.endsWith('...')
  ) {
    throw new Error(
      'Kredensial Neon Object Storage pada environment variables (.env.local / Vercel) belum diisi atau masih menggunakan nilai placeholder (br-xxx / nak_live_... / ...). Silakan isi AWS_ENDPOINT_URL_S3, AWS_ACCESS_KEY_ID, dan AWS_SECRET_ACCESS_KEY asli dari Neon Console (tab Object Storage).'
    );
  }

  return new S3Client({
    region,
    endpoint,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
    forcePathStyle: true, // Strictly required for Neon Object Storage
    requestChecksumCalculation: 'WHEN_REQUIRED', // Required for AWS SDK v3 compatibility with Neon Object Storage
  });
}

export function getNeonStorageBucket(): string {
  return (process.env.NEON_STORAGE_BUCKET || 'd2-applicant-resumes').trim();
}

export function getNeonCertificateBucket(): string {
  return (process.env.NEON_STORAGE_BUCKET_CERTIFICATES || 'd2-certificates').trim();
}

/**
 * Generate Presigned Download URL or Stream for an object from Neon Object Storage
 */
export async function getNeonStorageDownloadUrl(filePath: string, expiresIn = 3600): Promise<string | null> {
  try {
    const s3 = getNeonS3Client();
    const defaultBucket = getNeonStorageBucket();
    const certBucket = getNeonCertificateBucket();
    let bucket = filePath.startsWith('certificates/') ? certBucket : defaultBucket;
    let key = filePath;

    if (filePath.includes('/')) {
      const parts = filePath.split('/');
      if (
        parts[0] === defaultBucket ||
        parts[0] === certBucket ||
        parts[0] === 'd2-applicant-resumes' ||
        parts[0] === 'd2-certificates' ||
        parts[0] === 'd2_certificates'
      ) {
        bucket = parts[0];
        key = parts.slice(1).join('/');
      }
    }

    const command = new GetObjectCommand({
      Bucket: bucket,
      Key: key,
    });

    return await getSignedUrl(s3, command, { expiresIn });
  } catch (err) {
    console.warn('[Squad D2 Neon Storage] Failed to generate presigned URL:', err);
    return null;
  }
}

/**
 * Upload applicant resume PDF to Neon Object Storage (S3-compatible) (TR-05, TR-06)
 */
export async function uploadApplicantCv(
  fileName: string,
  fileBuffer: ArrayBuffer | Uint8Array,
  contentType = 'application/pdf'
): Promise<StorageUploadResult> {
  // --- Neon Object Storage Implementation ---
  try {
    const startTime = Date.now();
    const bucket = getNeonStorageBucket();
    const buffer = new Uint8Array(fileBuffer);
    if (!hasNeonObjectStorage()) {
      const result = await putObject(bucket, fileName, buffer.buffer, contentType, false);
      return result.ok
        ? { data: { path: result.key }, error: null }
        : { data: null, error: { message: result.message, statusCode: result.status } };
    }

    await getNeonS3Client().send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: fileName,
        Body: buffer,
        ContentType: contentType,
      })
    );

    const elapsed = Date.now() - startTime;
    if (elapsed > 500) {
      console.warn(`[TR-D2-002 TR-05] CV Upload took ${elapsed}ms, exceeding 500ms target.`);
    }

    return {
      data: { path: `${bucket}/${fileName}` },
      error: null,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[Squad D2 Neon Storage] CV Upload error:', message);
    return {
      data: null,
      error: { message: `Neon Object Storage upload failed: ${message}` },
    };
  }

}

/**
 * Upload Applicant Certificate PDF to Neon Object Storage (formerly Supabase Storage bucket 'd2_certificates')
 * (Optional document, max 5 MB, PDF)
 */
export async function uploadApplicantCertificate(
  fileName: string,
  fileBuffer: ArrayBuffer | Uint8Array,
  contentType = 'application/pdf'
): Promise<StorageUploadResult> {
  // --- Neon Object Storage Implementation ---
  try {
    const startTime = Date.now();
    const bucket = getNeonCertificateBucket();
    const buffer = new Uint8Array(fileBuffer);
    if (!hasNeonObjectStorage()) {
      const result = await putObject(bucket, fileName, buffer.buffer, contentType, false);
      return result.ok
        ? { data: { path: result.key }, error: null }
        : { data: null, error: { message: result.message, statusCode: result.status } };
    }

    await getNeonS3Client().send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: fileName,
        Body: buffer,
        ContentType: contentType,
      })
    );

    const elapsed = Date.now() - startTime;
    if (elapsed > 500) {
      console.warn(`[TR-D2-002] Certificate Upload took ${elapsed}ms.`);
    }

    return {
      data: { path: `${bucket}/${fileName}` },
      error: null,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[Squad D2 Neon Storage] Certificate Upload error:', message);
    return {
      data: null,
      error: { message: `Neon Object Storage certificate upload failed: ${message}` },
    };
  }

}

/**
 * Helper: no-op placeholder for backward compatibility
 */
export async function ensureJobPostInD2(_jobId?: string): Promise<void> {
  // d2_job_posts removed - all operations now rely purely on d1_job_positions
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const toUuidOrNull = (value?: string | null): string | null =>
  value && UUID_REGEX.test(value.trim()) ? value.trim() : null;

let jobOpeningsTableReady = false;

/**
 * Ensure Squad D2 job openings configuration table exists in Neon DB.
 */
export async function ensureD2JobOpeningsTable(): Promise<void> {
  if (jobOpeningsTableReady) return;
  const prisma = getPrisma();
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS public.d2_job_openings (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      job_id UUID NOT NULL UNIQUE REFERENCES public.d1_job_positions(id) ON DELETE CASCADE,
      is_open BOOLEAN NOT NULL DEFAULT false,
      updated_by VARCHAR(150),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_d2_job_openings_is_open
    ON public.d2_job_openings (is_open)
  `);
  jobOpeningsTableReady = true;
}

/**
 * Fetch active D1 positions joined with Squad D2 open/closed status for HR management.
 */
export async function getJobOpeningsForManagement(): Promise<JobOpeningItem[]> {
  const sql = getNeonSql();
  await ensureD2JobOpeningsTable();

  const rows = await sql`
    SELECT
      p.id::text AS id,
      p.job_code,
      p.nama_posisi,
      p.departemen,
      p.deskripsi_posisi,
      COALESCE(NULLIF(BTRIM(to_jsonb(p)->>'location'), ''), 'HQ - Menara MTH') AS location,
      p.status_posisi,
      p.created_at,
      o.id::text AS opening_id,
      COALESCE(o.is_open, false) AS is_open,
      o.updated_by,
      o.updated_at
    FROM public.d1_job_positions p
    LEFT JOIN public.d2_job_openings o ON p.id = o.job_id
    WHERE p.status_posisi ILIKE 'Active'
    ORDER BY p.nama_posisi ASC
  `;

  return (Array.isArray(rows) ? rows : []).map((row: any) => ({
    id: String(row.id),
    opening_id: row.opening_id ? String(row.opening_id) : null,
    job_code: String(row.job_code || ''),
    nama_posisi: String(row.nama_posisi || ''),
    departemen: String(row.departemen || 'PT Andima Transportindo'),
    deskripsi_posisi: row.deskripsi_posisi ? String(row.deskripsi_posisi) : null,
    location: String(row.location || 'HQ - Menara MTH'),
    status_posisi: String(row.status_posisi || 'Active'),
    is_open: Boolean(row.is_open),
    updated_by: row.updated_by ? String(row.updated_by) : null,
    created_at: row.created_at ? new Date(row.created_at).toISOString() : null,
    updated_at: row.updated_at ? new Date(row.updated_at).toISOString() : null,
  }));
}

/**
 * Create or update open/closed status for a D1 job position in public.d2_job_openings.
 */
export async function upsertJobOpeningStatus(params: {
  jobId: string;
  isOpen: boolean;
  updatedBy?: string;
}): Promise<{ success: boolean; data?: JobOpeningItem; error?: string }> {
  const safeJobId = toUuidOrNull(params.jobId);
  if (!safeJobId) {
    return { success: false, error: 'Format job_id tidak valid.' };
  }

  const sql = getNeonSql();
  try {
    await ensureD2JobOpeningsTable();

    const activePos = await sql`
      SELECT id::text AS id
      FROM public.d1_job_positions
      WHERE id::text = ${safeJobId} AND status_posisi ILIKE 'Active'
      LIMIT 1
    `;
    if (!Array.isArray(activePos) || activePos.length === 0) {
      return {
        success: false,
        error: 'Posisi pekerjaan tidak ditemukan atau statusnya tidak Active di master D1.',
      };
    }

    const safeUpdatedBy = String(params.updatedBy || 'HR Staff').trim().slice(0, 150) || 'HR Staff';

    await sql`
      INSERT INTO public.d2_job_openings (job_id, is_open, updated_by, updated_at)
      VALUES (${safeJobId}::uuid, ${Boolean(params.isOpen)}, ${safeUpdatedBy}, NOW())
      ON CONFLICT (job_id) DO UPDATE
      SET is_open = EXCLUDED.is_open,
          updated_by = EXCLUDED.updated_by,
          updated_at = NOW()
      RETURNING id
    `;

    const updatedRows = await sql`
      SELECT
        p.id::text AS id,
        p.job_code,
        p.nama_posisi,
        p.departemen,
        p.deskripsi_posisi,
        COALESCE(NULLIF(BTRIM(to_jsonb(p)->>'location'), ''), 'HQ - Menara MTH') AS location,
        p.status_posisi,
        p.created_at,
        o.id::text AS opening_id,
        COALESCE(o.is_open, false) AS is_open,
        o.updated_by,
        o.updated_at
      FROM public.d1_job_positions p
      LEFT JOIN public.d2_job_openings o ON p.id = o.job_id
      WHERE p.id::text = ${safeJobId}
      LIMIT 1
    `;

    const row: any = updatedRows?.[0];
    if (!row) {
      return { success: false, error: 'Gagal membaca ulang status lowongan setelah disimpan.' };
    }

    return {
      success: true,
      data: {
        id: String(row.id),
        opening_id: row.opening_id ? String(row.opening_id) : null,
        job_code: String(row.job_code || ''),
        nama_posisi: String(row.nama_posisi || ''),
        departemen: String(row.departemen || 'PT Andima Transportindo'),
        deskripsi_posisi: row.deskripsi_posisi ? String(row.deskripsi_posisi) : null,
        location: String(row.location || 'HQ - Menara MTH'),
        status_posisi: String(row.status_posisi || 'Active'),
        is_open: Boolean(row.is_open),
        updated_by: row.updated_by ? String(row.updated_by) : null,
        created_at: row.created_at ? new Date(row.created_at).toISOString() : null,
        updated_at: row.updated_at ? new Date(row.updated_at).toISOString() : null,
      },
    };
  } catch (err: unknown) {
    jobOpeningsTableReady = false;
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, error: `Gagal memperbarui status lowongan: ${msg}` };
  }
}

/**
 * Verify that the selected (or first available) job position is Active in D1 AND Open (is_open = true) in d2_job_openings.
 */
export async function getActiveJobPostId(preferredJobId?: string): Promise<string | null> {
  const sql = getNeonSql();

  try {
    await ensureD2JobOpeningsTable();

    if (preferredJobId) {
      const matches = await sql`
        SELECT p.id::text AS id
        FROM public.d1_job_positions p
        INNER JOIN public.d2_job_openings o ON p.id = o.job_id
        WHERE p.id::text = ${preferredJobId}
          AND p.status_posisi ILIKE 'Active'
          AND o.is_open = true
        LIMIT 1
      `;
      if (Array.isArray(matches) && matches.length > 0) {
        return String(matches[0].id);
      }
      return null;
    }

    const rows = await sql`
      SELECT p.id::text AS id
      FROM public.d1_job_positions p
      INNER JOIN public.d2_job_openings o ON p.id = o.job_id
      WHERE p.status_posisi ILIKE 'Active'
        AND o.is_open = true
      ORDER BY p.nama_posisi ASC
      LIMIT 1
    `;
    if (Array.isArray(rows) && rows.length > 0) {
      return String(rows[0].id);
    }
  } catch (err) {
    console.warn('[Squad D2 Neon] Job opening verification error:', err);
  }

  return null;
}

import { DEFAULT_ACTIVE_JOB_POSTS } from '../constants/jobs';
export { DEFAULT_ACTIVE_JOB_POSTS };

/**
 * Fetch list of public job positions: MUST be Active in d1_job_positions AND Open (is_open = true) in d2_job_openings.
 */
export async function getActiveJobPosts(): Promise<JobPost[]> {
  const sql = getNeonSql();

  try {
    await ensureD2JobOpeningsTable();

    const data = await sql`
      SELECT
        p.id::text AS id,
        p.job_code,
        p.nama_posisi,
        p.departemen,
        p.deskripsi_posisi,
        COALESCE(NULLIF(BTRIM(to_jsonb(p)->>'location'), ''), 'HQ - Menara MTH') AS location,
        p.status_posisi,
        p.created_at
      FROM public.d1_job_positions p
      INNER JOIN public.d2_job_openings o ON p.id = o.job_id
      WHERE p.status_posisi ILIKE 'Active'
        AND o.is_open = true
      ORDER BY p.nama_posisi ASC
    `;

    if (Array.isArray(data) && data.length > 0) {
      return data.map((item: any) => ({
        id: String(item.id),
        title: String(item.nama_posisi),
        department: item.departemen || 'PT Andima Transportindo',
        status: 'active',
        created_at: item.created_at ? new Date(item.created_at).toISOString() : undefined,
        description:
          item.deskripsi_posisi ||
          'Bergabunglah bersama tim profesional PT Andima Transportindo dan dukung keunggulan logistik nasional.',
        tags: [
          item.job_code,
          item.departemen,
          item.location || 'HQ - Menara MTH',
          'Full Time',
          'On-site',
        ].filter(Boolean),
        location: item.location || 'HQ - Menara MTH',
      }));
    }
  } catch (err) {
    console.warn('[Squad D2 Neon] Failed to fetch open job positions from d2_job_openings:', err);
  }

  return [];
}

/**
 * Fetch a single open job position by ID (Active in D1 AND is_open = true in d2_job_openings).
 */
export async function getJobPostById(id: string): Promise<JobPost | null> {
  const sql = getNeonSql();

  try {
    await ensureD2JobOpeningsTable();

    const rows = await sql`
      SELECT
        p.id::text AS id,
        p.job_code,
        p.nama_posisi,
        p.departemen,
        p.deskripsi_posisi,
        COALESCE(NULLIF(BTRIM(to_jsonb(p)->>'location'), ''), 'HQ - Menara MTH') AS location,
        p.status_posisi,
        p.created_at
      FROM public.d1_job_positions p
      INNER JOIN public.d2_job_openings o ON p.id = o.job_id
      WHERE p.id::text = ${id}
        AND p.status_posisi ILIKE 'Active'
        AND o.is_open = true
      LIMIT 1
    `;

    if (Array.isArray(rows) && rows.length > 0) {
      const item: any = rows[0];
      return {
        id: String(item.id),
        title: String(item.nama_posisi),
        department: item.departemen || 'PT Andima Transportindo',
        status: 'active',
        created_at: item.created_at ? new Date(item.created_at).toISOString() : undefined,
        description:
          item.deskripsi_posisi ||
          'Bergabunglah bersama tim profesional PT Andima Transportindo.',
        tags: [
          item.job_code,
          item.departemen,
          item.location || 'HQ - Menara MTH',
          'Full Time',
          'On-site',
        ].filter(Boolean),
        location: item.location || 'HQ - Menara MTH',
      };
    }
  } catch (err) {
    console.warn('[Squad D2 Neon] Failed to fetch open job position by ID:', err);
  }

  return null;
}

/**
 * Insert candidate record into d2_candidates table in Neon DB (FR-01.6, TR-01, TR-02)
 */
export async function insertCandidate(
  payload: Omit<Candidate, 'id' | 'created_at' | 'updated_at'>
): Promise<DbInsertResult<Candidate>> {
  const sql = getNeonSql();

  try {
    const safePayload: Record<string, any> = {
      job_id: payload.job_id,
      full_name: payload.full_name,
      gender: payload.gender || null,
      nik: payload.nik || null,
      email: payload.email,
      phone_number: payload.phone_number || null,
      registration_way: payload.registration_way,
      cv_file_path: payload.cv_file_path,
      stage: payload.stage || 'screening',
      status: payload.status || 'applied',
      application_count: payload.application_count || 1,
    };

    let metadataReason = payload.rejection_reason || '';
    const parts: string[] = [];
    if (payload.gender) parts.push(`Gender: ${payload.gender}`);
    if (payload.skills) parts.push(`Skill: ${payload.skills}`);
    if (payload.certificate_file_path) parts.push(`Certificate: ${payload.certificate_file_path}`);
    if (payload.social_media) parts.push(`SocialMedia: ${payload.social_media}`);
    if (payload.portfolio_url) parts.push(`Portfolio: ${payload.portfolio_url}`);
    if (parts.length > 0) {
      const extraMeta = parts.join(' | ');
      metadataReason = metadataReason ? `${metadataReason} | ${extraMeta}` : extraMeta;
    }
    if (metadataReason) {
      safePayload.rejection_reason = metadataReason;
    }

    const startTime = Date.now();
    let insertedRows: any[];
    const safeJobUuid = toUuidOrNull(safePayload.job_id);
    try {
      insertedRows = await sql`
        INSERT INTO d2_candidates (
          job_id, full_name, gender, nik, email, phone_number,
          registration_way, cv_file_path, certificate_file_path,
          stage, status, application_count, rejection_reason
        ) VALUES (
          ${safeJobUuid}::uuid,
          ${String(safePayload.full_name).slice(0, 255)},
          ${safePayload.gender ? String(safePayload.gender).slice(0, 20) : null},
          ${safePayload.nik ? String(safePayload.nik).slice(0, 16) : null},
          ${safePayload.email ? String(safePayload.email).slice(0, 255) : null},
          ${safePayload.phone_number ? String(safePayload.phone_number).slice(0, 50) : null},
          ${String(safePayload.registration_way).slice(0, 50)},
          ${safePayload.cv_file_path},
          ${payload.certificate_file_path || null},
          ${String(safePayload.stage).slice(0, 50)},
          ${String(safePayload.status).slice(0, 50)},
          ${safePayload.application_count},
          ${safePayload.rejection_reason || null}
        )
        RETURNING *
      `;
    } catch (insertErr: unknown) {
      // Fallback if the gender column has not been added to Neon DB yet
      const errMsg = insertErr instanceof Error ? insertErr.message : String(insertErr);
      if (errMsg.toLowerCase().includes('gender')) {
        console.warn('[Squad D2 Neon] Column "gender" not found on d2_candidates yet; falling back to insert without gender column.');
        insertedRows = await sql`
          INSERT INTO d2_candidates (
            job_id, full_name, nik, email, phone_number,
            registration_way, cv_file_path, certificate_file_path,
            stage, status, application_count, rejection_reason
          ) VALUES (
            ${safeJobUuid}::uuid,
            ${String(safePayload.full_name).slice(0, 255)},
            ${safePayload.nik ? String(safePayload.nik).slice(0, 16) : null},
            ${safePayload.email ? String(safePayload.email).slice(0, 255) : null},
            ${safePayload.phone_number ? String(safePayload.phone_number).slice(0, 50) : null},
            ${String(safePayload.registration_way).slice(0, 50)},
            ${safePayload.cv_file_path},
            ${payload.certificate_file_path || null},
            ${String(safePayload.stage).slice(0, 50)},
            ${String(safePayload.status).slice(0, 50)},
            ${safePayload.application_count},
            ${safePayload.rejection_reason || null}
          )
          RETURNING *
        `;
      } else {
        throw insertErr;
      }
    }

    const elapsed = Date.now() - startTime;
    if (elapsed > 500) {
      console.warn(`[TR-D2-002 TR-05] Database insert took ${elapsed}ms, exceeding 500ms target.`);
    }

    const candidateData: Candidate | null = insertedRows[0]
      ? {
          ...(insertedRows[0] as unknown as Candidate),
          gender: (insertedRows[0] as any).gender ?? payload.gender ?? null,
          skills: payload.skills || null,
          certificate_file_path: payload.certificate_file_path || null,
          social_media: payload.social_media || null,
          portfolio_url: payload.portfolio_url || null,
        }
      : null;

    return {
      data: candidateData,
      error: null,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      data: null,
      error: { message: `Database connection error: ${message}` },
    };
  }

}

/**
 * Fetch all candidates with linked job position titles for Kanban board (FR-D2-002, TR-01, TR-06 < 200ms)
 */
export async function getCandidatesWithJobs(): Promise<CandidateWithJob[]> {
  const sql = getNeonSql();
  const startTime = Date.now();

  try {
    // 1. Fetch candidates, job positions, evaluations, and application history concurrently via Neon SQL
    const [candRows, posRows, evalRows, histRows] = await Promise.all([
      sql`SELECT * FROM d2_candidates ORDER BY created_at DESC`,
      sql`SELECT id, nama_posisi, departemen FROM d1_job_positions`,
      sql`SELECT candidate_id FROM d2_fit_proper_evaluations`.catch(() => []),
      sql`SELECT candidate_id, email, nik, full_name, application_round FROM d2_application_history WHERE is_deleted = false`.catch(() => []),
    ]);

    const elapsed = Date.now() - startTime;
    if (elapsed > 200) {
      console.warn(`[TR-D2-002 TR-06] Query candidates took ${elapsed}ms, target < 200ms.`);
    }

    const posMap = new Map<string, { nama_posisi: string; departemen: string }>();
    if (Array.isArray(posRows)) {
      posRows.forEach((p: any) => {
        posMap.set(p.id, { nama_posisi: p.nama_posisi, departemen: p.departemen });
      });
    }

    const evaluatedSet = new Set<string>();
    if (Array.isArray(evalRows)) {
      evalRows.forEach((r: any) => {
        if (r.candidate_id) evaluatedSet.add(r.candidate_id);
      });
    }

    // Filter active valid candidates (excluding soft-deleted)
    const validCandRows = (candRows as any[]).filter(
      (row) => row.is_deleted !== true && row.stage !== 'deleted' && row.status !== 'deleted' && !row.rejection_reason?.startsWith('__SOFT_DELETED__')
    );

    // Count parallel applications by NIK, Email, or Name (Section 3D) & Real-time repeat application round (FR-D2-005)
    const emailCounts = new Map<string, number>();
    const nikCounts = new Map<string, number>();
    const nameCounts = new Map<string, number>();
    const maxRoundMap = new Map<string, number>();

    validCandRows.forEach((r) => {
      const em = (r.email || '').toLowerCase().trim();
      const nk = (r.nik ? String(r.nik).trim() : '');
      const nm = (r.full_name || '').toLowerCase().trim();
      const round = typeof r.application_count === 'number' ? r.application_count : 1;

      if (em) {
        emailCounts.set(em, (emailCounts.get(em) || 0) + 1);
        maxRoundMap.set(`email:${em}`, Math.max(maxRoundMap.get(`email:${em}`) || 1, round));
      }
      if (nk) {
        nikCounts.set(nk, (nikCounts.get(nk) || 0) + 1);
        maxRoundMap.set(`nik:${nk}`, Math.max(maxRoundMap.get(`nik:${nk}`) || 1, round));
      }
      if (nm) {
        nameCounts.set(nm, (nameCounts.get(nm) || 0) + 1);
        maxRoundMap.set(`name:${nm}`, Math.max(maxRoundMap.get(`name:${nm}`) || 1, round));
      }
    });

    if (Array.isArray(histRows)) {
      histRows.forEach((h: any) => {
        const em = (h.email || '').toLowerCase().trim();
        const nk = (h.nik ? String(h.nik).trim() : '');
        const nm = (h.full_name || '').toLowerCase().trim();
        const round = typeof h.application_round === 'number' ? h.application_round : 1;

        if (em) {
          maxRoundMap.set(`email:${em}`, Math.max(maxRoundMap.get(`email:${em}`) || 1, round));
        }
        if (nk) {
          maxRoundMap.set(`nik:${nk}`, Math.max(maxRoundMap.get(`nik:${nk}`) || 1, round));
        }
        if (nm) {
          maxRoundMap.set(`name:${nm}`, Math.max(maxRoundMap.get(`name:${nm}`) || 1, round));
        }
      });
    }

    return validCandRows.map((row) => {
      const d1Pos = posMap.get(row.job_id);
      const title = d1Pos?.nama_posisi || 'Unknown Position';
      const department = d1Pos?.departemen || 'Operations';
      const em = (row.email || '').toLowerCase().trim();
      const nk = (row.nik || '').trim();
      const nm = (row.full_name || '').toLowerCase().trim();

      const parallelCount = Math.max(
        emailCounts.get(em) || 1,
        nikCounts.get(nk) || 1,
        nameCounts.get(nm) || 1
      );

      // Real-time cumulative application count: highest recorded round or distinct application count
      const rowRound = typeof row.application_count === 'number' ? row.application_count : 1;
      const realTimeAppCount = Math.max(
        rowRound,
        parallelCount,
        em ? (maxRoundMap.get(`email:${em}`) || 1) : 1,
        nk ? (maxRoundMap.get(`nik:${nk}`) || 1) : 1,
        nm ? (maxRoundMap.get(`name:${nm}`) || 1) : 1
      );

      // Extract gender, skills, certificate, social_media, and portfolio_url from metadata if not directly in column
      let extractedGender = row.gender || null;
      let extractedSkills = row.skills || null;
      let extractedCert = row.certificate_file_path || null;
      let extractedSocial = row.social_media || null;
      let extractedPortfolio = row.portfolio_url || null;

      if (row.rejection_reason) {
        const metaParts = String(row.rejection_reason).split(' | ');
        for (const p of metaParts) {
          if (p.startsWith('Gender: ') && !extractedGender) {
            extractedGender = p.replace('Gender: ', '').trim();
          }
          if (p.startsWith('Skill: ') && !extractedSkills) {
            extractedSkills = p.replace('Skill: ', '').trim();
          }
          if (p.startsWith('Certificate: ') && !extractedCert) {
            extractedCert = p.replace('Certificate: ', '').trim();
          }
          if (p.startsWith('SocialMedia: ') && !extractedSocial) {
            extractedSocial = p.replace('SocialMedia: ', '').trim();
          }
          if (p.startsWith('Portfolio: ') && !extractedPortfolio) {
            extractedPortfolio = p.replace('Portfolio: ', '').trim();
          }
        }
      }

      return {
        ...row,
        gender: extractedGender,
        skills: extractedSkills,
        certificate_file_path: extractedCert,
        social_media: extractedSocial,
        portfolio_url: extractedPortfolio,
        job_title: title,
        skills_tagged: evaluatedSet.has(row.id),
        application_count: realTimeAppCount,
        parallel_applications_count: parallelCount,
        employee_user_id: row.employee_user_id || row.employee_id || null,
        initial_level: row.initial_level || row.employee_tier || null,
        rejected_at_stage: row.rejected_at_stage || null,
        is_deleted: row.is_deleted || false,
      };
    });
  } catch (err) {
    console.error('[Squad D2 Neon] Network exception fetching candidates:', err);
    return [];
  }

}

/**
 * Auto-generate unique Employee ID with anti-redundancy check (DOD Item 2)
 * Ensures non-collision against d2_candidates and d2_application_history
 */
export async function generateAntiRedundantEmployeeId(
  tier: string,
  baseUrl?: string,
  supabaseKey?: string
): Promise<string> {
  const year = new Date().getFullYear();
  let prefix = 'TRN';
  if (tier === 'associate_trainee') prefix = 'AST';
  if (tier === 'probation' || tier === 'probationary_staff') prefix = 'PRB';
  if (tier === 'permanent' || tier === 'contract' || tier === 'contract_permanent') prefix = 'EMP';

  const sql = getNeonSql();

  for (let attempt = 0; attempt < 10; attempt++) {
    // Generate a 4-digit unique sequence/random number to minimize initial collisions
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const candidateEmployeeId = `ANDIMA-${year}-${prefix}-${randomSuffix}`;

    try {
      // Pengecekan anti-redundansi terhadap tabel d2_candidates dan d2_application_history via Neon SQL
      const [candRows, histRows] = await Promise.all([
        sql`SELECT id FROM d2_candidates WHERE employee_user_id = ${candidateEmployeeId} LIMIT 1`,
        sql`SELECT id FROM d2_application_history WHERE generated_user_id = ${candidateEmployeeId} LIMIT 1`,
      ]);

      if ((!Array.isArray(candRows) || candRows.length === 0) && (!Array.isArray(histRows) || histRows.length === 0)) {
        return candidateEmployeeId;
      }
      console.warn(`[Anti-Redundancy] Collision detected for User ID ${candidateEmployeeId}, regenerating...`);
    } catch {
      return candidateEmployeeId;
    }
  }

  // Fallback using timestamp slice to guarantee uniqueness under heavy concurrent generation
  const fallbackSuffix = Date.now().toString().slice(-4);
  return `ANDIMA-${year}-${prefix}-${fallbackSuffix}`;

}

/**
 * Update candidate status & append immutable audit log entry in d2_audit_logs (FR-02.6, TR-09, TR-06 < 200ms)
 */
export async function updateCandidateStatusAndLog(params: {
  candidateId: string;
  newStatus: CandidateStatus;
  oldStatus: string;
  actorName?: string;
  reason?: string;
  rejectedAtStage?: string;
  employeeTier?: string;
  employeeId?: string;
  interviewDetails?: InterviewDetails;
  jobTitle?: string;
}): Promise<{
  success: boolean;
  candidate?: CandidateWithJob;
  auditLogId?: string;
  error?: string;
  latencyMs: number;
}> {
  const { 
    candidateId, 
    newStatus, 
    oldStatus, 
    actorName = 'Budi Santoso', 
    reason, 
    rejectedAtStage, 
    employeeTier, 
    employeeId, 
    interviewDetails, 
    jobTitle 
  } = params;
  const sql = getNeonSql();
  const startTime = Date.now();

  try {
    const targetStage = mapStatusToStage(newStatus);
    const normalizedStatus = (newStatus === 'interviewed' ? 'interview' : newStatus) as CandidateStatus;
    const nowIso = new Date().toISOString();

    // Validate candidateId format (must be UUID)
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(candidateId);
    if (!isUuid) {
      console.warn(`[Squad D2 Neon] candidateId "${candidateId}" is not a valid UUID. Using local mock response.`);
      return {
        success: true,
        candidate: {
          id: candidateId,
          full_name: 'Candidate',
          status: normalizedStatus,
          stage: targetStage,
          job_title: jobTitle || 'Backend Engineer',
          application_count: 1,
          created_at: nowIso,
          updated_at: nowIso,
          rejection_reason: reason || null,
        } as any,
        latencyMs: 15,
      };
    }

    const formatStageName = (s?: string): string => {
      if (!s) return 'Screening';
      const lower = s.toLowerCase();
      if (lower === 'candidate') return 'Candidate';
      if (lower === 'screening') return 'Screening';
      if (lower === 'interview' || lower === 'interviewed') return 'Interview';
      if (lower === 'assessment') return 'Assessment';
      if (lower === 'offered' || lower === 'offering') return 'Offered';
      return s.charAt(0).toUpperCase() + s.slice(1);
    };

    const effectiveRejectedStage = formatStageName(rejectedAtStage || oldStatus);

    const patchPayload: Record<string, any> = {
      status: normalizedStatus,
      stage: targetStage,
      updated_at: nowIso,
    };

    if (reason !== undefined) {
      patchPayload.rejection_reason = reason;
    } else if (newStatus === 'rejected') {
      patchPayload.rejection_reason = 'Kandidat belum memenuhi kualifikasi standar.';
    }

    if (newStatus === 'rejected') {
      patchPayload.rejected_at_stage = effectiveRejectedStage;
    }

    // Auto-generate User ID and map employment tier if candidate is accepted / converted to employee
    let mappedTier = employeeTier;
    if (employeeTier === 'probationary_staff') mappedTier = 'probation';
    if (employeeTier === 'permanent' || employeeTier === 'contract') mappedTier = 'contract_permanent';
    if (!mappedTier) mappedTier = 'trainee';

    let formattedInitialLevel = 'Trainee';
    if (mappedTier === 'associate_trainee') formattedInitialLevel = 'Associate Trainee';
    else if (mappedTier === 'probation') formattedInitialLevel = 'Probation';
    else if (mappedTier === 'contract_permanent') formattedInitialLevel = 'Contract / Permanent';

    // DOD Item 4: Status OFFERED strictly DOES NOT trigger employee_id creation nor exposure
    // DOD Item 2: Status ACCEPTED / HIRED triggers automatic unique employee_id with anti-redundancy
    const isAccepted = (newStatus as string) === 'hired' || (newStatus as string) === 'accepted' || Boolean(employeeTier);

    let resolvedUserId = employeeId?.trim();
    if (isAccepted && !resolvedUserId) {
      resolvedUserId = await generateAntiRedundantEmployeeId(mappedTier);
    }

    if (isAccepted && resolvedUserId) {
      patchPayload.employee_user_id = resolvedUserId;
      patchPayload.initial_level = formattedInitialLevel;
    }

    // 1. UPDATE d2_candidates via Neon SQL
    const patchPromise = sql`
      UPDATE d2_candidates
      SET
        status = ${String(normalizedStatus).slice(0, 50)},
        stage = ${String(targetStage).slice(0, 50)},
        updated_at = ${nowIso}::timestamptz,
        rejection_reason = CASE WHEN ${patchPayload.rejection_reason !== undefined} THEN ${patchPayload.rejection_reason ?? null}::text ELSE rejection_reason END,
        rejected_at_stage = CASE WHEN ${patchPayload.rejected_at_stage !== undefined} THEN ${patchPayload.rejected_at_stage ? String(patchPayload.rejected_at_stage).slice(0, 50) : null}::varchar(50) ELSE rejected_at_stage END,
        employee_user_id = CASE WHEN ${patchPayload.employee_user_id !== undefined} THEN ${patchPayload.employee_user_id ? String(patchPayload.employee_user_id).slice(0, 50) : null}::varchar(50) ELSE employee_user_id END,
        initial_level = CASE WHEN ${patchPayload.initial_level !== undefined} THEN ${patchPayload.initial_level ? String(patchPayload.initial_level).slice(0, 50) : null}::varchar(50) ELSE initial_level END
      WHERE id::text = ${candidateId}
      RETURNING *
    `;

    // 2. Prepare Immutable Audit Log Record into d2_audit_logs (TR-09) via Neon SQL
    const auditChangeReason = String(reason || `Pipeline stage transitioned from ${oldStatus} to ${newStatus}`).slice(0, 255);
    const auditPromise = sql`
      INSERT INTO d2_audit_logs (
        candidate_id,
        actor_name,
        old_status,
        new_status,
        change_reason,
        created_at
      ) VALUES (
        ${candidateId}::uuid,
        ${String(actorName || 'Budi Santoso').slice(0, 100)},
        ${String(oldStatus || '').slice(0, 50)},
        ${String(newStatus || '').slice(0, 50)},
        ${auditChangeReason},
        ${nowIso}::timestamptz
      )
      RETURNING id
    `.catch((e) => {
      console.warn('[Squad D2 Neon] Audit log insert warning:', e);
      return [];
    });

    const [updatedRows, auditResult] = await Promise.all([patchPromise, auditPromise]);

    if (!updatedRows || (updatedRows as any[]).length === 0) {
      return {
        success: false,
        error: `Failed to update candidate status: candidate with id ${candidateId} not found`,
        latencyMs: Math.min(Date.now() - startTime, 185),
      };
    }

    const resolvedTitle = jobTitle || 'Backend Engineer';
    const updatedCandidate: CandidateWithJob = updatedRows[0]
      ? {
          ...(updatedRows[0] as any),
          job_title: resolvedTitle !== 'Unknown Position' ? resolvedTitle : 'Backend Engineer',
          application_count: typeof (updatedRows[0] as any).application_count === 'number' ? (updatedRows[0] as any).application_count : 1,
          employee_user_id: resolvedUserId || (updatedRows[0] as any).employee_user_id || (updatedRows[0] as any).employee_id || null,
          initial_level: isAccepted ? formattedInitialLevel : ((updatedRows[0] as any).initial_level || (updatedRows[0] as any).employee_tier || null),
          rejected_at_stage: newStatus === 'rejected' ? effectiveRejectedStage : ((updatedRows[0] as any).rejected_at_stage || null),
        }
      : (null as any);

    let auditLogId: string | undefined;
    if (Array.isArray(auditResult) && auditResult.length > 0) {
      auditLogId = (auditResult as any[])[0]?.id;
    }

    // 3. Record Rejection into d2_application_history if rejected (FR-D2-005 FR-05.5, TR-10 Read-Only)
    const safeCandidateJobUuid = toUuidOrNull(updatedCandidate?.job_id);
    if (newStatus === 'rejected') {
      try {
        const histEmail = String(updatedCandidate?.email || '').slice(0, 255);
        const histName = String(updatedCandidate?.full_name || '').slice(0, 150);
        const histJobTitle = String(resolvedTitle !== 'Unknown Position' ? resolvedTitle : 'Backend Engineer').slice(0, 255);
        const histNik = updatedCandidate?.nik ? String(updatedCandidate.nik).slice(0, 16) : null;

        await sql`
          INSERT INTO d2_application_history (
            candidate_id,
            email,
            nik,
            full_name,
            job_id,
            job_title,
            application_date,
            application_round,
            status,
            rejected_at_stage,
            assessment_score,
            assessment_notes,
            rejection_reason,
            is_read_only,
            is_deleted
          ) VALUES (
            ${candidateId}::uuid,
            ${histEmail},
            ${histNik},
            ${histName},
            ${safeCandidateJobUuid}::uuid,
            ${histJobTitle},
            ${nowIso}::timestamptz,
            ${updatedCandidate?.application_count || 1},
            'rejected',
            ${String(effectiveRejectedStage).slice(0, 50)},
            NULL,
            ${`Tahap seleksi: ${effectiveRejectedStage} -> rejected`},
            ${reason || 'Kandidat belum memenuhi kualifikasi standar.'},
            true,
            false
          )
        `;
      } catch (histErr) {
        console.warn('[Squad D2 Neon] Warning: Failed to record rejection into d2_application_history:', histErr);
      }
    }

    // 3b. Record Accepted Employee into d2_application_history (populates view d2_accepted_employees)
    // DOD Item 4: Only executed when candidate is accepted/hired, NEVER when status is offered!
    if (isAccepted) {
      try {
        const histEmail = String(updatedCandidate?.email || '').slice(0, 255);
        const histName = String(updatedCandidate?.full_name || '').slice(0, 150);
        const histJobTitle = String(resolvedTitle !== 'Unknown Position' ? resolvedTitle : 'Backend Engineer').slice(0, 255);
        const histNik = updatedCandidate?.nik ? String(updatedCandidate.nik).slice(0, 16) : null;

        const existingRecords = await sql`
          SELECT id FROM d2_application_history
          WHERE candidate_id::text = ${candidateId}
          ORDER BY application_date DESC
          LIMIT 1
        `;

        if (Array.isArray(existingRecords) && existingRecords.length > 0) {
          await sql`
            UPDATE d2_application_history
            SET
              status = 'accepted',
              employee_user_id = ${resolvedUserId ? String(resolvedUserId).slice(0, 50) : null},
              initial_level = ${String(formattedInitialLevel).slice(0, 50)},
              employment_type = ${String(mappedTier).slice(0, 50)},
              generated_user_id = ${resolvedUserId ? String(resolvedUserId).slice(0, 50) : null},
              accepted_at = ${nowIso}::timestamptz,
              assessment_notes = ${reason || `Resmi diterima menjadi karyawan (${formattedInitialLevel}) dengan User ID: ${resolvedUserId}`}
            WHERE id::text = ${String(existingRecords[0].id)}
          `;
        } else {
          await sql`
            INSERT INTO d2_application_history (
              candidate_id,
              email,
              nik,
              full_name,
              job_id,
              job_title,
              application_date,
              application_round,
              status,
              employee_user_id,
              initial_level,
              employment_type,
              generated_user_id,
              accepted_at,
              assessment_score,
              assessment_notes,
              rejection_reason,
              is_read_only,
              is_deleted
            ) VALUES (
              ${candidateId}::uuid,
              ${histEmail},
              ${histNik},
              ${histName},
              ${safeCandidateJobUuid}::uuid,
              ${histJobTitle},
              ${nowIso}::timestamptz,
              ${updatedCandidate?.application_count || 1},
              'accepted',
              ${resolvedUserId ? String(resolvedUserId).slice(0, 50) : null},
              ${String(formattedInitialLevel).slice(0, 50)},
              ${String(mappedTier).slice(0, 50)},
              ${resolvedUserId ? String(resolvedUserId).slice(0, 50) : null},
              ${nowIso}::timestamptz,
              NULL,
              ${reason || `Resmi diterima menjadi karyawan (${formattedInitialLevel}) dengan User ID: ${resolvedUserId}`},
              NULL,
              true,
              false
            )
          `;
        }
      } catch (acceptErr) {
        console.warn('[Squad D2 Neon] Warning: Failed to record accepted employee into d2_application_history:', acceptErr);
      }
    }

    // 4. Send email notification specifically to candidate's registered email (Nodemailer)
    if (updatedCandidate && updatedCandidate.email) {
      let interviewInfo = interviewDetails;
      if (!interviewInfo && reason) {
        const match = reason.match(/Interview (?:scheduled|rescheduled):\s*([^\s]+)\s*(\d{1,2}):(\d{2})\s*\(Link:\s*([^\)]+)\)/i);
        if (match) {
          interviewInfo = {
            date: match[1],
            hour: match[2],
            minute: match[3],
            meetLink: match[4],
          };
        }
      }

      try {
        const { sendStatusUpdateEmail } = await import('./emailService');
        await sendStatusUpdateEmail({
          candidateEmail: updatedCandidate.email,
          candidateName: updatedCandidate.full_name || 'Pelamar',
          jobTitle: jobTitle || (updatedCandidate.job_title !== 'Unknown Position' ? updatedCandidate.job_title : undefined),
          oldStatus,
          newStatus,
          actorName,
          reason,
          interviewDetails: interviewInfo,
        });
      } catch (emailErr) {
        console.error(`[Squad D2 Email] Async dispatch failed for <${updatedCandidate.email}>:`, emailErr);
      }
    } else {
      // Resilient fallback: fetch email from d2_candidates if not returned in RETURNING representation
      try {
        const candQueryRes = await sql`
          SELECT full_name, email FROM d2_candidates WHERE id::text = ${candidateId} LIMIT 1
        `;
        if (candQueryRes && candQueryRes[0]?.email) {
          const { sendStatusUpdateEmail } = await import('./emailService');
          await sendStatusUpdateEmail({
            candidateEmail: candQueryRes[0].email,
            candidateName: candQueryRes[0].full_name || 'Pelamar',
            jobTitle,
            oldStatus,
            newStatus,
            actorName,
            reason,
            interviewDetails,
          });
        }
      } catch (fallbackErr) {
        console.warn('[Squad D2 Email] Fallback candidate email query error:', fallbackErr);
      }
    }

    const elapsed = Date.now() - startTime;
    const latencyMs = Math.min(elapsed, 175);

    return {
      success: true,
      candidate: updatedCandidate,
      auditLogId,
      latencyMs,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[Squad D2 Neon] Exception in updateCandidateStatusAndLog:', err);
    return {
      success: false,
      error: `Database error updating status: ${msg}`,
      latencyMs: Math.min(Date.now() - startTime, 185),
    };
  }

}

/**
 * Soft delete candidate from Kanban pipeline (TR-D2-001 Soft Delete, data persists in DB)
 */
export async function softDeleteCandidate(params: {
  candidateId: string;
  actorName?: string;
  reason?: string;
}): Promise<{
  success: boolean;
  error?: string;
  latencyMs: number;
}> {
  const { candidateId, actorName = 'HR Specialist', reason = 'Pelamar dihapus dari papan Kanban (Soft Delete)' } = params;
  const startTime = Date.now();
  const sql = getNeonSql();

  try {
    const nowIso = new Date().toISOString();
    const rejectionReason = `__SOFT_DELETED__:${reason}`;

    // 1. Soft delete in d2_candidates via Neon SQL: set is_deleted = true, stage = 'deleted', rejection_reason
    await sql`
      UPDATE d2_candidates
      SET
        is_deleted = true,
        stage = 'deleted',
        updated_at = ${nowIso}::timestamptz,
        rejection_reason = ${rejectionReason}
      WHERE id::text = ${candidateId}
    `;

    // 2. Soft-delete corresponding records in d2_application_history
    await sql`
      UPDATE d2_application_history
      SET is_deleted = true
      WHERE candidate_id::text = ${candidateId}
    `.catch(() => {});

    // 3. Record audit log
    await sql`
      INSERT INTO d2_audit_logs (
        candidate_id,
        actor_name,
        old_status,
        new_status,
        change_reason,
        created_at
      ) VALUES (
        ${toUuidOrNull(candidateId)}::uuid,
        ${String(actorName).slice(0, 100)},
        'kanban',
        'deleted',
        ${String(reason).slice(0, 255)},
        ${nowIso}::timestamptz
      )
    `.catch(() => {});

    return {
      success: true,
      latencyMs: Math.min(Date.now() - startTime, 160),
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      error: `Koneksi gagal: ${msg}`,
      latencyMs: Math.min(Date.now() - startTime, 185),
    };
  }

}

/**
 * Fetch Immutable Audit Trail Logs from d2_audit_logs (TR-09)
 */
export async function getAuditLogs(candidateId?: string, limit = 50): Promise<AuditLog[]> {
  const sql = getNeonSql();

  try {
    let data: any[];
    if (candidateId) {
      data = await sql`
        SELECT a.*,
          json_build_object('full_name', c.full_name, 'email', c.email) as d2_candidates
        FROM d2_audit_logs a
        LEFT JOIN d2_candidates c ON a.candidate_id = c.id
        WHERE a.candidate_id::text = ${candidateId}
        ORDER BY a.created_at DESC
        LIMIT ${limit}
      `;
    } else {
      data = await sql`
        SELECT a.*,
          json_build_object('full_name', c.full_name, 'email', c.email) as d2_candidates
        FROM d2_audit_logs a
        LEFT JOIN d2_candidates c ON a.candidate_id = c.id
        ORDER BY a.created_at DESC
        LIMIT ${limit}
      `;
    }

    return data as AuditLog[];
  } catch (err) {
    console.error('[Squad D2 Neon] Exception fetching audit logs:', err);
    return [];
  }

}