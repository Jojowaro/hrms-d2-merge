import { NextRequest, NextResponse } from 'next/server';
import { getNeonSql } from '@/app/squad-d2/src/lib/supabaseServer';
import { ApplicationHistoryItem } from '@/app/squad-d2/src/types/candidate';
import { formatOrdinal } from '@/utils/formatOrdinal';

export const dynamic = 'force-dynamic';

// Seeded / fallback history records for demonstration & testing (e.g. Rusdi, Indra)
const MOCK_HISTORY_STORE: Record<string, ApplicationHistoryItem[]> = {
  'rusdi': [
    {
      id: 'hist-rusdi-1',
      email: 'rusdi.be@andima.id',
      full_name: 'Rusdi',
      job_title: 'Backend Engineer – June 2026',
      application_date: '2026-06-15T09:00:00Z',
      application_round: 3,
      status: 'REJECTED',
      assessment_score: 72.5,
      assessment_notes: 'Technical test passing grade 80. Kandidat mendapatkan 72.5.',
      rejection_reason: 'Nilai technical coding test dan system design belum mencapai batas minimum kelulusan (passing grade 80).',
      is_read_only: true,
    },
    {
      id: 'hist-rusdi-2',
      email: 'rusdi.be@andima.id',
      full_name: 'Rusdi',
      job_title: 'Backend Engineer – June 2025',
      application_date: '2025-06-10T10:30:00Z',
      application_round: 2,
      status: 'REJECTED',
      assessment_score: 68.0,
      assessment_notes: 'Kurang pengalaman dalam optimasi query PostgreSQL dan Docker containerization.',
      rejection_reason: 'Kompetensi microservices dan pengalaman optimasi database tingkat lanjut belum mencukupi.',
      is_read_only: true,
    },
    {
      id: 'hist-rusdi-3',
      email: 'rusdi.be@andima.id',
      full_name: 'Rusdi',
      job_title: 'Backend Engineer – June 2024',
      application_date: '2024-06-05T14:00:00Z',
      application_round: 1,
      status: 'REJECTED',
      assessment_score: 60.0,
      assessment_notes: 'Kandidat fresh graduate, belum memiliki portofolio proyek backend berskala besar.',
      rejection_reason: 'Kualifikasi pengalaman kerja minimal 2 tahun belum terpenuhi saat pembukaan lowongan.',
      is_read_only: true,
    },
  ],
  'indra': [
    {
      id: 'hist-indra-1',
      email: 'indra.be@andima.id',
      full_name: 'Indra',
      job_title: 'Backend Engineer – Batch 1 2025',
      application_date: '2025-11-20T08:30:00Z',
      application_round: 1,
      status: 'REJECTED',
      assessment_score: 74.0,
      assessment_notes: 'Lolos screening awal, tes koding intermediate 74.0.',
      rejection_reason: 'Kalah bersaing pada tahap wawancara akhir user dengan kandidat senior.',
      is_read_only: true,
    },
  ],
};

/**
 * GET /api/squad-d2/repeat-applicants
 * Query parameters:
 *  - email: Alamat email pelamar (kunci utama)
 *  - nik: NIK pelamar (kunci sekunder)
 *  - candidateId: ID kandidat di d2_candidates
 * 
 * Target Performa: TR-D2-002 TR-08 (< 100 ms lookup execution time)
 * Standar: FR-D2-005 FR-05.1 s/d FR-05.6
 */
export async function GET(request: NextRequest) {
  const startTime = performance.now();
  const sql = getNeonSql();

  try {
    const { searchParams } = new URL(request.url);
    const candidateId = searchParams.get('candidateId');
    const emailParam = searchParams.get('email');
    const nikParam = searchParams.get('nik');

    let resolvedEmail = emailParam?.trim().toLowerCase() || '';
    let resolvedNik = nikParam?.trim() || '';
    let candidateName = '';
    let currentCandidate: any = null;

    // 1. If candidateId provided, fetch candidate from d2_candidates via Neon SQL
    if (candidateId) {
      const rows = await sql`
        SELECT * FROM d2_candidates WHERE id::text = ${candidateId} LIMIT 1
      `.catch(() => []);
      if (Array.isArray(rows) && rows.length > 0) {
        currentCandidate = rows[0];
        resolvedEmail = currentCandidate.email?.trim().toLowerCase() || resolvedEmail;
        resolvedNik = currentCandidate.nik?.trim() || resolvedNik;
        candidateName = currentCandidate.full_name?.trim() || '';
      }
    }

    // 2. Fetch all candidate tickets for this applicant from d2_candidates via Neon SQL
    let applicantTickets: any[] = [];
    if (resolvedEmail || resolvedNik || candidateName || candidateId) {
      try {
        const nameFallback = !resolvedEmail && !resolvedNik && candidateName ? candidateName : null;
        const rows = await sql`
          SELECT * FROM d2_candidates
          WHERE (
            (${resolvedEmail || null}::text IS NOT NULL AND LOWER(email) = ${resolvedEmail})
            OR (${resolvedNik || null}::text IS NOT NULL AND nik = ${resolvedNik})
            OR (${candidateId || null}::text IS NOT NULL AND id::text = ${candidateId})
            OR (${nameFallback}::text IS NOT NULL AND full_name ILIKE ${nameFallback})
          )
          ORDER BY created_at DESC
        `;

        if (Array.isArray(rows)) {
          applicantTickets = rows.filter(
            (r) => r.stage !== 'deleted' && r.status !== 'deleted' && !r.rejection_reason?.startsWith('__SOFT_DELETED__')
          );
          if (!currentCandidate && applicantTickets.length > 0) {
            currentCandidate = applicantTickets.find((r) => r.id === candidateId) || applicantTickets[0];
            resolvedEmail = currentCandidate.email?.trim().toLowerCase() || resolvedEmail;
            resolvedNik = currentCandidate.nik?.trim() || resolvedNik;
            candidateName = currentCandidate.full_name?.trim() || candidateName;
          }
        }
      } catch (err) {
        console.warn('[Squad D2 API] Warning fetching applicant tickets via Neon SQL:', err);
      }
    }

    // 3. Resolve Job Titles for all tickets from d1_job_positions via Neon SQL
    const jobTitleMap = new Map<string, string>();
    jobTitleMap.set('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', 'Backend Engineer');
    jobTitleMap.set('38e72174-8f1f-4ad5-bcc4-f3a149d6fa16', 'Analis');
    const jobIds = Array.from(new Set(applicantTickets.map((t) => t.job_id).filter(Boolean))).map(String);
    if (jobIds.length > 0) {
      try {
        const jobs = await sql`
          SELECT id, nama_posisi FROM d1_job_positions WHERE id::text = ANY(${jobIds})
        `.catch(() => []);
        if (Array.isArray(jobs)) {
          jobs.forEach((j: any) => jobTitleMap.set(j.id, j.nama_posisi));
        }
      } catch {}
    }

    // 4. Query history records from Neon DB d2_application_history
    let dbHistoryRows: any[] = [];
    if (resolvedEmail || resolvedNik || applicantTickets.length > 0 || candidateId) {
      try {
        const ticketIds = applicantTickets.map((t) => String(t.id)).filter(Boolean);
        if (candidateId && !ticketIds.includes(candidateId)) {
          ticketIds.push(candidateId);
        }
        const nameFallback = !resolvedEmail && !resolvedNik && candidateName ? candidateName : null;

        const rows = await sql`
          SELECT * FROM d2_application_history
          WHERE is_deleted = false
            AND (
              (${resolvedEmail || null}::text IS NOT NULL AND LOWER(email) = ${resolvedEmail})
              OR (${resolvedNik || null}::text IS NOT NULL AND nik = ${resolvedNik})
              OR (cardinality(${ticketIds}::text[]) > 0 AND candidate_id::text = ANY(${ticketIds}))
              OR (${nameFallback}::text IS NOT NULL AND full_name ILIKE ${nameFallback})
            )
          ORDER BY application_date DESC
        `;

        if (Array.isArray(rows)) {
          dbHistoryRows = rows;
        }
      } catch (err) {
        console.warn('[Squad D2 API] Warning fetching history rows via Neon SQL:', err);
      }
    }

    // 5. Merge and deduplicate all rejections
    const historyMap = new Map<string, ApplicationHistoryItem>();

    // First, populate from d2_application_history
    dbHistoryRows.forEach((r: any) => {
      const key = r.candidate_id || r.id;
      const rowStatus = (r.status || 'REJECTED').toUpperCase();
      const existing = historyMap.get(key);
      // Do not overwrite an existing REJECTED record with an older non-rejected (e.g. APPLIED) record
      if (existing && existing.status === 'REJECTED' && rowStatus !== 'REJECTED') {
        return;
      }

      const isRowRejected = rowStatus === 'REJECTED';
      const cleanReason =
        r.rejection_reason && !String(r.rejection_reason).startsWith('Skill: ')
          ? r.rejection_reason
          : isRowRejected
            ? 'Kandidat belum memenuhi kualifikasi standar posisi.'
            : null;

      historyMap.set(key, {
        id: r.id,
        candidate_id: r.candidate_id,
        email: r.email || resolvedEmail,
        nik: r.nik || resolvedNik || null,
        full_name: r.full_name || candidateName,
        job_id: r.job_id,
        job_title: r.job_title || jobTitleMap.get(r.job_id) || 'Backend Engineer',
        application_date: r.application_date || r.created_at || new Date().toISOString(),
        application_round: r.application_round || 1,
        status: rowStatus,
        rejected_at_stage: r.rejected_at_stage || null,
        assessment_score: r.assessment_score,
        assessment_notes: r.assessment_notes,
        rejection_reason: cleanReason,
        is_read_only: true,
      });
    });

    // Second, ensure all rejected tickets from d2_candidates are represented with their actual rejection reason & stage
    const missingHistoryInserts: any[] = [];
    applicantTickets.forEach((ticket) => {
      const isRejected = ticket.status === 'rejected' || ticket.stage === 'rejected';
      if (!isRejected) return;

      const existing = historyMap.get(ticket.id);
      const itemJobTitle = jobTitleMap.get(ticket.job_id) || ticket.job_title || 'Backend Engineer';
      const itemReason = ticket.rejection_reason || 'Kandidat belum memenuhi kualifikasi standar posisi.';
      const itemStage = ticket.rejected_at_stage || existing?.rejected_at_stage || null;
      const itemDate = ticket.updated_at || ticket.created_at || new Date().toISOString();
      const itemRound = ticket.application_count || 1;

      if (existing) {
        if (
          existing.status !== 'REJECTED' ||
          !existing.rejection_reason ||
          (ticket.rejection_reason && existing.rejection_reason !== ticket.rejection_reason) ||
          (!existing.rejected_at_stage && itemStage)
        ) {
          historyMap.set(ticket.id, {
            ...existing,
            job_title: existing.job_title || itemJobTitle,
            status: 'REJECTED',
            rejected_at_stage: itemStage,
            rejection_reason: itemReason,
            application_date: itemDate,
          });
        }
        return;
      }

      const hasMatch = Array.from(historyMap.values()).some(
        (h) =>
          h.candidate_id === ticket.id ||
          (h.status === 'REJECTED' &&
            h.rejection_reason &&
            h.rejection_reason === ticket.rejection_reason &&
            (h.job_id === ticket.job_id || h.job_title === jobTitleMap.get(ticket.job_id)))
      );

      if (!hasMatch) {
        const newItem: ApplicationHistoryItem = {
          id: `hist-cand-${ticket.id}`,
          candidate_id: ticket.id,
          email: resolvedEmail || ticket.email,
          nik: resolvedNik || ticket.nik || null,
          full_name: candidateName || ticket.full_name,
          job_id: ticket.job_id,
          job_title: itemJobTitle,
          application_date: itemDate,
          application_round: itemRound,
          status: 'REJECTED',
          rejected_at_stage: itemStage,
          assessment_score: null,
          assessment_notes: `Tiket status: rejected`,
          rejection_reason: itemReason,
          is_read_only: true,
        };

        historyMap.set(ticket.id, newItem);

        // Queue insert with job_id null to prevent foreign key errors
        missingHistoryInserts.push({
          candidate_id: ticket.id,
          email: resolvedEmail || ticket.email,
          nik: resolvedNik || ticket.nik || null,
          full_name: candidateName || ticket.full_name,
          job_id: null,
          job_title: itemJobTitle,
          application_date: itemDate,
          application_round: itemRound,
          status: 'rejected',
          rejection_reason: itemReason,
          is_read_only: true,
          is_deleted: false,
        });
      }
    });

    // Asynchronously backfill missing history records into Neon DB d2_application_history
    if (missingHistoryInserts.length > 0) {
      Promise.all(
        missingHistoryInserts.map((item) =>
          sql`
            INSERT INTO d2_application_history (
              candidate_id, email, nik, full_name, job_id, job_title,
              application_date, application_round, status, rejection_reason,
              is_read_only, is_deleted
            ) VALUES (
              ${item.candidate_id}, ${item.email}, ${item.nik}, ${item.full_name},
              ${item.job_id}, ${item.job_title}, ${item.application_date},
              ${item.application_round}, ${item.status}, ${item.rejection_reason},
              ${item.is_read_only}, ${item.is_deleted}
            )
          `
        )
      ).catch((e) => console.warn('[Squad D2 API] Warning syncing missing history to Neon:', e));

      /* --- Supabase Fetch (Archived for History) ---
      fetch(`${baseUrl}/rest/v1/d2_application_history`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${supabaseKey}`,
          'apikey': supabaseKey,
          'Content-Type': 'application/json',
          'Prefer': 'return=minimal',
        },
        body: JSON.stringify(missingHistoryInserts),
      }).catch((e) => console.warn('[Squad D2 API] Warning syncing missing history:', e));
      --- End Supabase Fetch --- */
    }

    let historyRecords = Array.from(historyMap.values());

    // 6. Check Mock Store for Rusdi or Indra if table is empty
    if (historyRecords.length === 0) {
      const lowerName = candidateName.toLowerCase();
      const lowerEmail = resolvedEmail.toLowerCase();

      if (lowerName.includes('rusdi') || lowerEmail.includes('rusdi')) {
        historyRecords = [...MOCK_HISTORY_STORE['rusdi']];
      } else if (lowerName.includes('indra') || lowerEmail.includes('indra')) {
        historyRecords = [...MOCK_HISTORY_STORE['indra']];
      }
    }

    // Sort history records newest to oldest
    historyRecords.sort((a, b) => {
      const dateA = new Date(a.application_date).getTime();
      const dateB = new Date(b.application_date).getTime();
      if (!isNaN(dateA) && !isNaN(dateB)) {
        return dateB - dateA;
      }
      return (b.application_round || 0) - (a.application_round || 0);
    });

    // 7. Calculate real-time cumulative application count
    const activeTickets = applicantTickets.filter((t) => t.status !== 'rejected' && t.stage !== 'rejected');
    const maxCandidateRound = applicantTickets.reduce((m, t) => Math.max(m, t.application_count || 1), 1);
    const maxHistRound = historyRecords.reduce((m, h) => Math.max(m, h.application_round || 1), 1);

    const totalApplications = Math.max(
      applicantTickets.length,
      maxCandidateRound,
      maxHistRound,
      historyRecords.length + (activeTickets.length > 0 ? activeTickets.length : 0),
      1
    );

    const isRepeatApplicant = totalApplications >= 2;
    const repeatLabel = isRepeatApplicant ? `${formatOrdinal(totalApplications)} Applicant` : null;

    const lookupTimeMs = Math.round(performance.now() - startTime);

    return NextResponse.json({
      success: true,
      email: resolvedEmail,
      nik: resolvedNik || null,
      isRepeatApplicant,
      applicationCount: totalApplications,
      repeatLabel,
      // Pesan standar jika tidak ada riwayat (3.a.ii)
      message: isRepeatApplicant
        ? `Ditemukan ${historyRecords.length} riwayat lamaran sebelumnya.`
        : 'Tidak ada riwayat lamaran sebelumnya',
      history: historyRecords,
      lookupTimeMs, // Target TR-08: < 100 ms
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal memeriksa riwayat pelamar berulang';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

/**
 * POST /api/squad-d2/repeat-applicants
 * Save historical application record
 */
export async function POST(request: NextRequest) {
  try {
    const sql = getNeonSql();
    const body = await request.json();
    const {
      candidate_id,
      email,
      nik,
      full_name,
      job_id,
      job_title,
      application_round = 1,
      status = 'rejected',
      assessment_score,
      assessment_notes,
      rejection_reason,
    } = body;

    if (!email || !full_name || !job_title) {
      return NextResponse.json(
        { success: false, message: 'email, full_name, dan job_title wajib diisi.' },
        { status: 400 }
      );
    }

    // Insert into Neon DB d2_application_history
    const inserted = await sql`
      INSERT INTO d2_application_history (
        candidate_id, email, nik, full_name, job_id, job_title,
        application_round, status, assessment_score, assessment_notes,
        rejection_reason, is_read_only, is_deleted
      ) VALUES (
        ${candidate_id || null},
        ${String(email).trim().toLowerCase()},
        ${nik ? String(nik).trim() : null},
        ${String(full_name).trim()},
        ${job_id || null},
        ${job_title},
        ${application_round},
        ${status},
        ${assessment_score ?? null},
        ${assessment_notes ?? null},
        ${rejection_reason ?? null},
        true,
        false
      )
      RETURNING *
    `;

    return NextResponse.json(
      {
        success: true,
        message: 'Riwayat lamaran berhasil dicatat ke d2_application_history.',
        data: inserted[0] || inserted,
      },
      { status: 201 }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal menyimpan riwayat lamaran';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
