import { NextResponse } from 'next/server';
import { requireD1Access } from '@/utils/d1Access';
import { getSupabaseApiClient } from '@/utils/supabase/api';
import { logActivity } from '@/utils/d1ActivityLog';
import { duplicateRequirementMessage, findDuplicateRequirement, isRequirementCategory, REQUIREMENT_CATEGORIES } from '@/utils/positionRequirement';
import { friendlyErrorMessage } from '@/utils/d1ApiError';

type Context = { params: Promise<{ position_id: string }> };

const SELECT = 'id, position_id, category, requirement, is_mandatory, requested_by, sort_order';

function errorResponse(err: unknown) {
  const message = friendlyErrorMessage(err);
  const code = typeof err === 'object' && err && 'code' in err ? String((err as { code: unknown }).code) : '';
  if (code === 'PGRST205' || code === '42P01') {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'TABLE_MISSING',
          message: 'Tabel requirement posisi belum ada. Jalankan migrasi 20261109_d1_position_requirements.sql di Supabase.',
        },
      },
      { status: 503 }
    );
  }
  return NextResponse.json({ success: false, error: { code: 'INTERNAL_SERVER_ERROR', message } }, { status: 500 });
}

/**
 * Checklist requirement posisi (aktif saja), urut per kategori.
 * Dipakai D2 sebagai checklist sebelum kandidat pindah tahap.
 */
export async function GET(_request: Request, { params }: Context) {
  try {
    const { position_id } = await params;
    const supabase = getSupabaseApiClient();
    const { data, error } = await supabase
      .from('d1_position_requirements')
      .select(SELECT)
      .eq('position_id', position_id)
      .is('deleted_at', null)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true });
    if (error) throw error;

    const order = new Map(REQUIREMENT_CATEGORIES.map((category, index) => [category, index]));
    const items = (data || []).sort(
      (a, b) => (order.get(a.category) ?? 99) - (order.get(b.category) ?? 99) || a.sort_order - b.sort_order
    );
    return NextResponse.json({ success: true, data: items });
  } catch (err: unknown) {
    return errorResponse(err);
  }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const denied = await requireD1Access('edit');
    if (denied) return denied;
    const { position_id } = await params;
    const body = await request.json();
    const category = body.category;
    const requirement = typeof body.requirement === 'string' ? body.requirement.trim() : '';
    const requestedBy = typeof body.requested_by === 'string' && body.requested_by.trim() ? body.requested_by.trim() : null;

    if (!isRequirementCategory(category)) {
      return NextResponse.json(
        { success: false, error: { code: 'VALIDATION_ERROR', message: `Kategori harus salah satu: ${REQUIREMENT_CATEGORIES.join(', ')}` } },
        { status: 400 }
      );
    }
    if (requirement.length < 3 || requirement.length > 300) {
      return NextResponse.json(
        { success: false, error: { code: 'VALIDATION_ERROR', message: 'Isi requirement 3–300 karakter' } },
        { status: 400 }
      );
    }
    if (category === 'Khusus Peminta' && !requestedBy) {
      return NextResponse.json(
        { success: false, error: { code: 'VALIDATION_ERROR', message: 'Requirement khusus peminta wajib mencantumkan siapa yang meminta' } },
        { status: 400 }
      );
    }

    const supabase = getSupabaseApiClient();
    const { data: position, error: positionError } = await supabase
      .from('d1_job_positions')
      .select('id, nama_posisi, status_posisi')
      .eq('id', position_id)
      .maybeSingle();
    if (positionError) throw positionError;
    if (!position || position.status_posisi === 'Deleted') {
      return NextResponse.json(
        { success: false, error: { code: 'NOT_FOUND', message: 'Posisi tidak ditemukan atau sudah dihapus' } },
        { status: 404 }
      );
    }

    const duplicate = await findDuplicateRequirement(supabase, position_id, requirement);
    if (duplicate) {
      return NextResponse.json(
        { success: false, error: { code: 'CONFLICT', message: duplicateRequirementMessage(requirement, duplicate.category) } },
        { status: 409 }
      );
    }

    const { count, error: countError } = await supabase
      .from('d1_position_requirements')
      .select('id', { count: 'exact', head: true })
      .eq('position_id', position_id)
      .is('deleted_at', null);
    if (countError) throw countError;

    const { data, error } = await supabase
      .from('d1_position_requirements')
      .insert({
        position_id,
        category,
        requirement,
        is_mandatory: body.is_mandatory !== false,
        requested_by: requestedBy,
        sort_order: (count || 0) + 1,
      })
      .select(SELECT)
      .single();
    if (error) throw error;

    const warning = await logActivity(supabase, {
      entity_type: 'requirement',
      entity_id: data.id,
      position_id,
      action: 'create',
      summary: `Requirement ditambahkan (${category}) untuk ${position.nama_posisi}: ${requirement}`,
      old_value: null,
      new_value: { category, requirement, is_mandatory: data.is_mandatory, requested_by: requestedBy },
    });

    return NextResponse.json({ success: true, data, warning }, { status: 201 });
  } catch (err: unknown) {
    return errorResponse(err);
  }
}
