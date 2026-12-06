import { NextRequest, NextResponse } from 'next/server';
import { readAccessToken } from '@/lib/neon/auth';
import { NEON_AUTH_COOKIE } from '@/lib/neon/config';
import {
  getJobOpeningsForManagement,
  upsertJobOpeningStatus,
} from '@/app/squad-d2/src/lib/supabaseServer';

export const dynamic = 'force-dynamic';

function extractUpdatedBy(request: NextRequest, fallback?: unknown): string {
  try {
    const rawCookie = request.cookies.get(NEON_AUTH_COOKIE)?.value;
    if (rawCookie) {
      const jsonStr = rawCookie.startsWith('base64-')
        ? Buffer.from(rawCookie.slice(7), 'base64url').toString('utf8')
        : rawCookie;
      const parsed = JSON.parse(jsonStr) as { access_token?: string };
      if (parsed.access_token) {
        const claims = readAccessToken(parsed.access_token);
        const fullName =
          typeof claims?.user_metadata?.full_name === 'string'
            ? claims.user_metadata.full_name.trim()
            : '';
        if (fullName) return fullName;
        if (claims?.email) return claims.email;
      }
    }
  } catch {
    // Fallback to body or default actor label
  }

  if (typeof fallback === 'string' && fallback.trim()) {
    return fallback.trim();
  }
  return 'HR Staff';
}

/**
 * GET /api/squad-d2/job-openings
 * Mengambil seluruh posisi Active dari d1_job_positions beserta status Open/Closed di d2_job_openings.
 */
export async function GET() {
  try {
    const items = await getJobOpeningsForManagement();
    return NextResponse.json(
      {
        success: true,
        count: items.length,
        data: items,
      },
      { status: 200 }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Gagal mengambil daftar lowongan kerja';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

async function handleUpsert(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) {
      return NextResponse.json(
        { success: false, message: 'Body JSON tidak valid.' },
        { status: 400 }
      );
    }

    const jobId =
      typeof body.jobId === 'string'
        ? body.jobId
        : typeof body.job_id === 'string'
          ? body.job_id
          : '';
    const isOpenValue =
      typeof body.isOpen === 'boolean'
        ? body.isOpen
        : typeof body.is_open === 'boolean'
          ? body.is_open
          : null;

    if (!jobId.trim() || isOpenValue === null) {
      return NextResponse.json(
        { success: false, message: 'jobId (string) dan isOpen (boolean) wajib diisi.' },
        { status: 400 }
      );
    }

    const updatedBy = extractUpdatedBy(request, body.updatedBy ?? body.updated_by);
    const result = await upsertJobOpeningStatus({
      jobId: jobId.trim(),
      isOpen: isOpenValue,
      updatedBy,
    });

    if (!result.success || !result.data) {
      return NextResponse.json(
        { success: false, message: result.error || 'Gagal memperbarui status lowongan.' },
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: result.data.is_open
          ? `Lowongan "${result.data.nama_posisi}" berhasil dibuka di Job List publik.`
          : `Lowongan "${result.data.nama_posisi}" berhasil ditutup dan disembunyikan dari Job List publik.`,
        data: result.data,
      },
      { status: 200 }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Gagal memperbarui status lowongan kerja';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  return handleUpsert(request);
}

export async function PATCH(request: NextRequest) {
  return handleUpsert(request);
}
