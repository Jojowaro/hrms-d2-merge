import { NextRequest, NextResponse } from 'next/server';
import { resolveD2Role } from '@/lib/d2-roles';
import { createClient } from '@/utils/supabase/server';
import { FitProperRequirement, RequirementStatus } from '@/app/squad-d2/src/types/candidate';
import { getNeonSql, updateCandidateStatusAndLog } from '@/app/squad-d2/src/lib/supabaseServer';

export const dynamic = 'force-dynamic';

interface CandidateEvaluationState {
  candidateId: string;
  positionId?: string;
  positionTitle?: string;
  threshold: number; // Percentage, e.g. 80
  requirements: FitProperRequirement[];
  decision?: 'Lolos Fit & Proper' | 'Tolak' | null;
  decisionNotes?: string | null;
  updatedAt: string;
}

// In-memory fallback cache across API calls
const evaluationStore: Map<string, CandidateEvaluationState> = new Map();

const DEFAULT_REQUIREMENT_NAMES = [
  'Leadership',
  'Capability',
  'Experience',
  'Certification',
  'Skill',
  'Communication',
  'Teamwork',
  'Respect',
  'Kindness',
];

/**
 * Fetch candidate and cross-schema JOIN data from Squad D1 (d1_job_positions & d1_position_certifications)
 * Specification: FR-D2-003 FR-03.1, TR-D2-002 TR-03 (< 500ms target)
 */
async function getJoinedCandidateAndPosition(candidateId: string) {
  let candidate: any = null;
  let position: any = null;
  let certifications: any[] = [];

  try {
    const sql = getNeonSql();

    // 1. Fetch candidate from d2_candidates via Neon SQL
    const candidates = await sql`
      SELECT * FROM d2_candidates WHERE id::text = ${candidateId} LIMIT 1
    `;
    if (candidates && candidates.length > 0) {
      candidate = candidates[0];
    }

    const jobId = candidate?.job_id;
    if (jobId) {
      // 2. Cross-schema query JOIN to Squad D1 tables via Neon SQL (safe fallback if D1 certifications table is not in Neon)
      const [positions, certs] = await Promise.all([
        sql`SELECT * FROM d1_job_positions WHERE id::text = ${String(jobId)} LIMIT 1`.catch(() => []),
        sql`SELECT * FROM d1_position_certifications WHERE position_id::text = ${String(jobId)}`.catch(() => []),
      ]);

      if (Array.isArray(positions) && positions.length > 0) {
        position = positions[0];
      }
      if (Array.isArray(certs)) {
        certifications = certs;
      }
    }
  } catch (err) {
    console.warn('[Fit & Proper API] Neon JOIN query error:', err);
  }

  /* --- Supabase Fetch (Archived for History) ---
  const baseUrl = getSupabaseUrl().replace(/\/$/, '');
  const supabaseKey = getSupabaseKey();
  try {
    const candRes = await fetch(
      `${baseUrl}/rest/v1/d2_candidates?id=eq.${encodeURIComponent(candidateId)}&select=*`,
      { headers: { 'Authorization': `Bearer ${supabaseKey}`, 'apikey': supabaseKey }, cache: 'no-store' }
    );
    if (candRes.ok) {
      const candidates = await candRes.json();
      if (candidates && candidates.length > 0) candidate = candidates[0];
    }
    const jobId = candidate?.job_id;
    if (jobId) {
      const [posRes, certRes] = await Promise.all([
        fetch(`${baseUrl}/rest/v1/d1_job_positions?id=eq.${encodeURIComponent(jobId)}&select=*`, { headers: { 'Authorization': `Bearer ${supabaseKey}`, 'apikey': supabaseKey }, cache: 'no-store' }),
        fetch(`${baseUrl}/rest/v1/d1_position_certifications?position_id=eq.${encodeURIComponent(jobId)}&select=*`, { headers: { 'Authorization': `Bearer ${supabaseKey}`, 'apikey': supabaseKey }, cache: 'no-store' }),
      ]);
      if (posRes.ok) { const positions = await posRes.json(); if (positions && positions.length > 0) position = positions[0]; }
      if (certRes.ok) { const certs = await certRes.json(); if (Array.isArray(certs)) certifications = certs; }
    }
  } catch (err) {
    console.warn('[Fit & Proper API] Direct Supabase JOIN query error:', err);
  }
  --- End Supabase Fetch --- */

  return { candidate, position, certifications };
}

/**
 * Initialize or get candidate evaluation state
 */
async function getOrCreateCandidateState(candidateId: string): Promise<CandidateEvaluationState> {
  let state = evaluationStore.get(candidateId);
  if (!state) {
    // Fetch live joined data from Supabase D1
    const { candidate, position, certifications } = await getJoinedCandidateAndPosition(candidateId);

    // Build initial requirement list based on D1 certifications and standard dimensions
    const initialNames: string[] = [];

    // Add required certifications from D1
    certifications.forEach((c) => {
      if (c.certification_name) {
        initialNames.push(`Sertifikasi: ${c.certification_name}`);
      }
    });

    // Add standard dimensions (Image 1 & Image 2)
    DEFAULT_REQUIREMENT_NAMES.forEach((name) => {
      if (!initialNames.includes(name)) {
        initialNames.push(name);
      }
    });

    const finalNames = initialNames.length > 0 ? initialNames : DEFAULT_REQUIREMENT_NAMES;
    const initialActive = ['Leadership', 'Capability', 'Experience', 'Certification', 'Skill', 'Communication'];
    const defaultPercentages: Record<string, number> = {
      Leadership: 80,
      Capability: 50,
      Experience: 50,
      Certification: 50,
      Skill: 50,
      Communication: 10,
    };

    const defaultReqs: FitProperRequirement[] = finalNames.map((name, index) => ({
      id: `req-${candidateId}-${index + 1}-${Date.now() + index}`,
      candidate_id: candidateId,
      name,
      status: initialActive.includes(name) ? 'Fullfilled' : null,
      percentage: defaultPercentages[name] !== undefined ? defaultPercentages[name] : 50,
      is_deleted: false,
      created_at: new Date(Date.now() - (finalNames.length - index) * 60000).toISOString(),
    }));

    state = {
      candidateId,
      positionId: position?.id || candidate?.job_id,
      positionTitle: position?.nama_posisi || 'Backend Engineer',
      threshold: 80,
      requirements: defaultReqs,
      decision: null,
      decisionNotes: null,
      updatedAt: new Date().toISOString(),
    };
    evaluationStore.set(candidateId, state);
  }
  return state;
}

/**
 * Persist evaluation to Neon DB d2_fit_proper_evaluations
 */
async function tryPersistToSupabase(state: CandidateEvaluationState, calculation: any) {
  try {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(state.candidateId)) return;

    const sql = getNeonSql();
    const nowIso = new Date().toISOString();
    const detailsJson = JSON.stringify(state.requirements);
    const safePositionId = state.positionId && uuidRegex.test(String(state.positionId))
      ? String(state.positionId)
      : null;

    const existing = await sql`
      SELECT id FROM d2_fit_proper_evaluations
      WHERE candidate_id::text = ${state.candidateId} AND is_deleted = false
      LIMIT 1
    `.catch(() => []);

    if (Array.isArray(existing) && existing.length > 0) {
      await sql`
        UPDATE d2_fit_proper_evaluations
        SET
          position_id = ${safePositionId}::uuid,
          threshold_percentage = ${state.threshold},
          total_requirements = ${calculation.totalCount},
          fulfilled_requirements = ${calculation.fulfilledCount},
          missing_requirements = ${calculation.missingRequirements},
          overall_match_percentage = ${calculation.percentage},
          capability_fit_status = ${calculation.capabilityFit},
          evaluation_details = ${detailsJson}::jsonb,
          decision = ${state.decision || null},
          notes = ${state.decisionNotes || null},
          updated_at = ${nowIso}::timestamptz
        WHERE id::text = ${String(existing[0].id)}
      `;
    } else {
      await sql`
        INSERT INTO d2_fit_proper_evaluations (
          candidate_id,
          position_id,
          threshold_percentage,
          total_requirements,
          fulfilled_requirements,
          missing_requirements,
          overall_match_percentage,
          capability_fit_status,
          evaluation_details,
          decision,
          notes,
          is_deleted,
          updated_at
        ) VALUES (
          ${state.candidateId}::uuid,
          ${safePositionId}::uuid,
          ${state.threshold},
          ${calculation.totalCount},
          ${calculation.fulfilledCount},
          ${calculation.missingRequirements},
          ${calculation.percentage},
          ${calculation.capabilityFit},
          ${detailsJson}::jsonb,
          ${state.decision || null},
          ${state.decisionNotes || null},
          false,
          ${nowIso}::timestamptz
        )
      `;
    }
  } catch {
    // Graceful fallback if table not yet created in Neon DB
  }

}

/**
 * GET /api/squad-d2/fit-proper?candidateId=...
 * FR-D2-003, Trello DOD: Response time < 500ms, accurate missing requirements algorithm
 */
export async function GET(request: NextRequest) {
  const startTime = performance.now();

  try {
    const { searchParams } = new URL(request.url);
    const candidateId = searchParams.get('candidateId') || 'default-candidate';
    const includeDeleted = searchParams.get('includeDeleted') === 'true';

    const state = await getOrCreateCandidateState(candidateId);

    const filteredReqs = includeDeleted
      ? state.requirements
      : state.requirements.filter((r) => !r.is_deleted);

    // =========================================================================
    // FIT & PROPER CALCULATION ALGORITHM (Trello Card: Target - Penuhi = Missing)
    // =========================================================================
    const activeReqs = state.requirements.filter((r) => !r.is_deleted);
    const totalCount = activeReqs.length;
    const fulfilledCount = activeReqs.filter((r) => r.status === 'Fullfilled').length;
    
    // Algoritma pengurangan sesuai Trello Card:
    // Contoh: Target 10 syarat - pelamar penuhi 7 syarat = simpan angka 3 ke database
    const missingRequirements = Math.max(0, totalCount - fulfilledCount);

    // Overall match percentage
    const percentage = totalCount > 0 ? Math.round((fulfilledCount / totalCount) * 100) : 0;
    const isFit = totalCount > 0 && percentage >= state.threshold;

    const executionTimeMs = Math.round(performance.now() - startTime);

    return NextResponse.json({
      success: true,
      candidateId,
      positionId: state.positionId,
      positionTitle: state.positionTitle,
      threshold: state.threshold,
      totalCount,
      fulfilledCount,
      missingRequirements, // Angka missing requirements akurat 100% (DOD)
      percentage,
      capabilityFit: isFit ? 'FULLFILLED' : 'UNFULLFILLED',
      decision: state.decision,
      decisionNotes: state.decisionNotes,
      requirements: filteredReqs,
      executionTimeMs, // DOD: di bawah 500 milidetik
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to fetch fit & proper data';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

/**
 * POST /api/squad-d2/fit-proper
 * Create a new requirement or execute Decision (Lolos / Tolak)
 * FR-03.3 & FR-03.4
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { candidateId, name, action, decision, reason, actorName = 'HR Manager', id } = body;

    if (!candidateId) {
      return NextResponse.json(
        { success: false, message: 'candidateId is required.' },
        { status: 400 }
      );
    }

    if (action === 'decision') {
      if (decision !== 'Lolos Fit & Proper' && decision !== 'Tolak') {
        return NextResponse.json({ success: false, message: 'Keputusan tidak valid.' }, { status: 400 });
      }

      const supabase = await createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        return NextResponse.json({ success: false, message: 'Silakan masuk terlebih dahulu.' }, { status: 401 });
      }
      if (await resolveD2Role(supabase, user.id) !== 'HR Manager') {
        return NextResponse.json({ success: false, message: 'Keputusan hanya dapat dibuat oleh HR Manager.' }, { status: 403 });
      }
    }

    const state = await getOrCreateCandidateState(candidateId);

    // =========================================================================
    // FR-03.3 & FR-03.4: Aksi Keputusan (Decision Making: Lolos / Tolak)
    // =========================================================================
    if (action === 'decision' && decision) {
      state.decision = decision;
      state.decisionNotes = reason || null;
      state.updatedAt = new Date().toISOString();

      const newStatus = decision === 'Lolos Fit & Proper' ? 'offered' : 'rejected';
      const changeReason = decision === 'Lolos Fit & Proper'
        ? `Lolos Fit & Proper (Match Score: ${Math.round((state.requirements.filter((r) => r.status === 'Fullfilled').length / Math.max(1, state.requirements.filter((r) => !r.is_deleted).length)) * 100)}%)`
        : reason || 'Tidak memenuhi kualifikasi standar posisi (Gagal Fit & Proper)';

      // Recalculate metrics for persistence
      const activeReqs = state.requirements.filter((r) => !r.is_deleted);
      const totalCount = activeReqs.length;
      const fulfilledCount = activeReqs.filter((r) => r.status === 'Fullfilled').length;
      const missingRequirements = Math.max(0, totalCount - fulfilledCount);
      const percentage = totalCount > 0 ? Math.round((fulfilledCount / totalCount) * 100) : 0;
      const isFit = totalCount > 0 && percentage >= state.threshold;

      tryPersistToSupabase(state, {
        totalCount,
        fulfilledCount,
        missingRequirements,
        percentage,
        capabilityFit: isFit ? 'FULLFILLED' : 'UNFULLFILLED',
      });

      // Update candidate status and write immutable audit log to d2_audit_logs
      const updateResult = await updateCandidateStatusAndLog({
        candidateId,
        newStatus,
        oldStatus: 'assessment',
        actorName,
        reason: changeReason,
        rejectedAtStage: 'Assessment',
        jobTitle: state.positionTitle,
      });

      if (!updateResult.success) {
        return NextResponse.json(
          { success: false, message: updateResult.error || 'Gagal memperbarui status kandidat.' },
          { status: 400 }
        );
      }

      return NextResponse.json({
        success: true,
        message: `Keputusan "${decision}" berhasil disimpan dan status kandidat diperbarui.`,
        decision,
        status: newStatus,
      });
    }

    // Add New Requirement
    if (!name || !name.trim()) {
      return NextResponse.json(
        { success: false, message: 'Requirement name is required.' },
        { status: 400 }
      );
    }

    const newReq: FitProperRequirement = {
      id: id || body.requirementId || `req-${candidateId}-${Date.now()}`,
      candidate_id: candidateId,
      name: name.trim(),
      status: body.status || null,
      percentage: typeof body.percentage === 'number' ? Math.max(0, Math.min(100, body.percentage)) : 50,
      is_deleted: false,
      created_at: new Date().toISOString(),
    };

    state.requirements.push(newReq);
    state.updatedAt = new Date().toISOString();

    return NextResponse.json(
      {
        success: true,
        message: 'Requirement created successfully',
        data: newReq,
      },
      { status: 201 }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to process request';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

/**
 * PATCH /api/squad-d2/fit-proper
 * Update requirement status, edit name, set threshold, or soft delete (is_deleted = true)
 * Standar: NEVER perform hard delete!
 */
export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json();
    const { candidateId, requirementId, name, status, percentage: newPercentage, is_deleted, threshold } = body;

    if (!candidateId) {
      return NextResponse.json(
        { success: false, message: 'candidateId is required.' },
        { status: 400 }
      );
    }

    const state = await getOrCreateCandidateState(candidateId);

    // Update threshold if provided
    if (typeof threshold === 'number' && !isNaN(threshold)) {
      state.threshold = Math.max(0, Math.min(100, threshold));
    }

    // Update requirement if requirementId provided
    if (requirementId) {
      const target = state.requirements.find((r) => r.id === requirementId);
      if (!target) {
        return NextResponse.json(
          { success: false, message: 'Requirement not found.' },
          { status: 404 }
        );
      }

      if (name !== undefined) {
        target.name = String(name).trim();
      }

      if (status !== undefined) {
        target.status = status as RequirementStatus;
      }

      if (newPercentage !== undefined && !isNaN(Number(newPercentage))) {
        target.percentage = Math.max(0, Math.min(100, Number(newPercentage)));
      }

      // Soft delete: is_deleted = true (Never hard delete)
      if (is_deleted !== undefined) {
        target.is_deleted = Boolean(is_deleted);
      }
    }

    state.updatedAt = new Date().toISOString();

    // Recalculate
    const activeReqs = state.requirements.filter((r) => !r.is_deleted);
    const totalCount = activeReqs.length;
    const fulfilledCount = activeReqs.filter((r) => r.status === 'Fullfilled').length;
    const missingRequirements = Math.max(0, totalCount - fulfilledCount);
    const percentage = totalCount > 0 ? Math.round((fulfilledCount / totalCount) * 100) : 0;
    const isFit = totalCount > 0 && percentage >= state.threshold;

    // Persist to Supabase in background
    tryPersistToSupabase(state, { totalCount, fulfilledCount, missingRequirements, percentage, capabilityFit: isFit ? 'FULLFILLED' : 'UNFULLFILLED' });

    return NextResponse.json({
      success: true,
      message: 'Updated successfully',
      candidateId,
      threshold: state.threshold,
      totalCount,
      fulfilledCount,
      missingRequirements,
      percentage,
      capabilityFit: isFit ? 'FULLFILLED' : 'UNFULLFILLED',
      requirements: state.requirements.filter((r) => !r.is_deleted),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to update requirement';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
