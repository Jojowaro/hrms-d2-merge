import { NextRequest, NextResponse } from 'next/server';
import { getNeonSql } from '@/app/squad-d2/src/lib/supabaseServer';

export const dynamic = 'force-dynamic';

/**
 * GET /api/squad-d2/accepted-employees
 * Specification: Definition Of Done Item 5
 * Target View: v_d2_accepted_employees (with fallback to d2_accepted_employees & direct JOIN)
 * Consumed by: Squad D3 (Employee Management) & Internal HRMS
 */
export async function GET(request: NextRequest) {
  try {
    const sql = getNeonSql();
    const { searchParams } = new URL(request.url);
    const candidateId = searchParams.get('candidateId');
    const employeeId = searchParams.get('employeeId');

    let data: any[] = [];
    let resolvedView = 'v_d2_accepted_employees';

    // 1. Try querying v_d2_accepted_employees via Neon SQL
    try {
      data = await sql`
        SELECT * FROM v_d2_accepted_employees
        WHERE (${candidateId}::text IS NULL OR candidate_id::text = ${candidateId})
          AND (${employeeId}::text IS NULL OR generated_user_id = ${employeeId})
        ORDER BY accepted_at DESC
      `;
    } catch {
      // 2. Fallback to d2_accepted_employees view if alias view is not created
      try {
        resolvedView = 'd2_accepted_employees';
        data = await sql`
          SELECT * FROM d2_accepted_employees
          WHERE (${candidateId}::text IS NULL OR candidate_id::text = ${candidateId})
            AND (${employeeId}::text IS NULL OR generated_user_id = ${employeeId})
          ORDER BY accepted_at DESC
        `;
      } catch {
        // 3. Direct JOIN fallback if views are not created yet in Neon DB
        resolvedView = 'd2_application_history_join';
        data = await sql`
          SELECT
            app.id AS application_id,
            cand.id AS candidate_id,
            app.generated_user_id,
            cand.full_name,
            cand.nik,
            cand.email,
            cand.phone_number,
            cand.cv_file_path,
            app.job_id,
            COALESCE(app.job_title, 'Staf Operasional') AS position_title,
            'Operasional Transportasi & Logistik' AS department,
            app.status,
            app.employment_type,
            CASE app.employment_type
              WHEN 'trainee' THEN 'Trainee (Program Pelatihan Magang / Pengemudi Baru)'
              WHEN 'associate_trainee' THEN 'Associate Trainee (Junior / Operasional Lapangan)'
              WHEN 'probation' THEN 'Probation (Masa Percobaan 3 Bulan)'
              WHEN 'contract_permanent' THEN 'Contract / Permanent (Karyawan Kontrak / Tetap)'
              ELSE 'Belum Ditentukan'
            END AS employment_type_label,
            cand.registration_way AS application_source,
            app.created_at AS applied_at,
            COALESCE(app.accepted_at, app.application_date, app.created_at) AS accepted_at
          FROM d2_application_history app
          INNER JOIN d2_candidates cand ON app.candidate_id = cand.id
          WHERE LOWER(app.status) = 'accepted'
            AND (${candidateId}::text IS NULL OR app.candidate_id::text = ${candidateId})
            AND (${employeeId}::text IS NULL OR app.generated_user_id = ${employeeId})
          ORDER BY accepted_at DESC
        `;
      }
    }

    return NextResponse.json(
      {
        success: true,
        count: Array.isArray(data) ? data.length : 0,
        view: resolvedView,
        data: Array.isArray(data) ? data : [],
      },
      { status: 200 }
    );

  } catch (error) {
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
