import { NextRequest, NextResponse } from 'next/server';
import { getNeonSql } from '@/app/squad-d2/src/lib/supabaseServer';

export const dynamic = 'force-dynamic';

/**
 * GET /api/squad-d2/applications
 * Specification: Restrukturisasi Skema Multi-Posisi & Relasi One-to-Many (Squad D2)
 * Acceptance Criteria 1: Pemisahan profil d2_candidates dan lamaran d2_applications
 * Target View: d2_applications / v_d2_applications (dengan fallback ke d2_application_history)
 */
export async function GET(request: NextRequest) {
  try {
    const sql = getNeonSql();
    const { searchParams } = new URL(request.url);

    const candidateId = searchParams.get('candidateId') || searchParams.get('candidate_id');
    const jobId = searchParams.get('jobId') || searchParams.get('job_id');
    const status = searchParams.get('status');
    const email = searchParams.get('email');

    let rawData: any[] = [];

    // 1. Try querying d2_applications view via Neon SQL
    try {
      rawData = await sql`
        SELECT * FROM d2_applications
        WHERE is_deleted IS NOT TRUE
          AND (${candidateId}::text IS NULL OR candidate_id::text = ${candidateId})
          AND (${jobId}::text IS NULL OR job_id::text = ${jobId})
          AND (${status}::text IS NULL OR status = ${status})
          AND (${email}::text IS NULL OR email = ${email})
        ORDER BY application_date DESC
      `;
    } catch {
      // 2. Fallback to d2_application_history if view is not yet executed in Neon DB
      rawData = await sql`
        SELECT * FROM d2_application_history
        WHERE is_deleted IS NOT TRUE
          AND (${candidateId}::text IS NULL OR candidate_id::text = ${candidateId})
          AND (${jobId}::text IS NULL OR job_id::text = ${jobId})
          AND (${status}::text IS NULL OR status = ${status})
          AND (${email}::text IS NULL OR email = ${email})
        ORDER BY application_date DESC
      `;
    }

    const formattedData = Array.isArray(rawData)
      ? rawData.map((item: any) => ({
          application_id: item.application_id || item.id,
          id: item.id,
          candidate_id: item.candidate_id,
          full_name: item.full_name,
          email: item.email,
          nik: item.nik,
          phone_number: item.phone_number,
          job_id: item.job_id,
          job_title: item.job_title,
          application_date: item.application_date,
          application_round: item.application_round || 1,
          status: item.status,
          rejected_at_stage: item.rejected_at_stage || null,
          employee_user_id: item.employee_user_id || item.generated_user_id || null,
          initial_level: item.initial_level || item.employment_type || null,
          is_deleted: item.is_deleted || false,
          created_at: item.created_at,
        }))
      : [];

    return NextResponse.json(
      {
        success: true,
        count: formattedData.length,
        data: formattedData,
      },
      { status: 200 }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
