import { NextResponse } from 'next/server';
import { requireD1Access } from '@/utils/d1Access';
import { getSupabaseApiClient } from '@/utils/supabase/api';
import { diffFields, logActivity } from '@/utils/d1ActivityLog';
import { duplicateRequirementMessage, findDuplicateRequirement, isRequirementCategory, REQUIREMENT_CATEGORIES } from '@/utils/positionRequirement';
import { friendlyErrorMessage } from '@/utils/d1ApiError';

type Context = { params: Promise<{ position_id: string; requirement_id: string }> };

const FIELDS = ['category', 'requirement', 'is_mandatory', 'requested_by', 'sort_order'];

function errorResponse(err: unknown) {
  const message = friendlyErrorMessage(err);
  return NextResponse.json({ success: false, error: { code: 'INTERNAL_SERVER_ERROR', message } }, { status: 500 });
}

function validationError(message: string) {
  return NextResponse.json({ success: false, error: { code: 'VALIDATION_ERROR', message } }, { status: 400 });
}

export async function PUT(request: Request, { params }: Context) {
  try {
    const denied = await requireD1Access('edit');
    if (denied) return denied;
    const { position_id, requirement_id } = await params;
    const body = await request.json();
    const supabase = getSupabaseApiClient();

    const { data: before, error: beforeError } = await supabase
      .from('d1_position_requirements')
      .select(FIELDS.join(', '))
      .match({ id: requirement_id, position_id })
      .is('deleted_at', null)
      .maybeSingle();
    if (beforeError) throw beforeError;
    if (!before) {
      return NextResponse.json({ success: false, error: { code: 'NOT_FOUND', message: 'Requirement tidak ditemukan' } }, { status: 404 });
    }
    const current = before as unknown as Record<string, unknown>;

    const payload: Record<string, unknown> = {};
    if (body.category !== undefined) {
      if (!isRequirementCategory(body.category)) return validationError(`Kategori harus salah satu: ${REQUIREMENT_CATEGORIES.join(', ')}`);
      payload.category = body.category;
    }
    if (body.requirement !== undefined) {
      const text = typeof body.requirement === 'string' ? body.requirement.trim() : '';
      if (text.length < 3 || text.length > 300) return validationError('Isi requirement 3–300 karakter');
      payload.requirement = text;
      const duplicate = await findDuplicateRequirement(supabase, position_id, text, requirement_id);
      if (duplicate) {
        return NextResponse.json(
          { success: false, error: { code: 'CONFLICT', message: duplicateRequirementMessage(text, duplicate.category) } },
          { status: 409 }
        );
      }
    }
    if (body.is_mandatory !== undefined) payload.is_mandatory = body.is_mandatory !== false;
    if (body.requested_by !== undefined) {
      payload.requested_by = typeof body.requested_by === 'string' && body.requested_by.trim() ? body.requested_by.trim() : null;
    }
    if (body.sort_order !== undefined) {
      const order = Number(body.sort_order);
      if (!Number.isInteger(order) || order < 0) return validationError('Urutan harus bilangan bulat ≥ 0');
      payload.sort_order = order;
    }

    const finalCategory = (payload.category ?? current.category) as string;
    const finalRequestedBy = payload.requested_by !== undefined ? payload.requested_by : current.requested_by;
    if (finalCategory === 'Khusus Peminta' && !finalRequestedBy) {
      return validationError('Requirement khusus peminta wajib mencantumkan siapa yang meminta');
    }

    const changes = diffFields(current, payload, FIELDS);
    if (!changes) return NextResponse.json({ success: true, message: 'Tidak ada perubahan', data: before });

    const { data, error } = await supabase
      .from('d1_position_requirements')
      .update({ ...payload, updated_at: new Date().toISOString() })
      .match({ id: requirement_id, position_id })
      .select('id, position_id, category, requirement, is_mandatory, requested_by, sort_order')
      .single();
    if (error) throw error;

    const warning = await logActivity(supabase, {
      entity_type: 'requirement',
      entity_id: requirement_id,
      position_id,
      action: 'update',
      summary: `Requirement diubah: ${data.requirement} (${Object.keys(changes.newValue).join(', ')})`,
      old_value: changes.oldValue,
      new_value: changes.newValue,
    });

    return NextResponse.json({ success: true, data, warning });
  } catch (err: unknown) {
    return errorResponse(err);
  }
}

/** Soft delete. */
export async function DELETE(_request: Request, { params }: Context) {
  try {
    const denied = await requireD1Access('delete');
    if (denied) return denied;
    const { position_id, requirement_id } = await params;
    const supabase = getSupabaseApiClient();
    const { data, error } = await supabase
      .from('d1_position_requirements')
      .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .match({ id: requirement_id, position_id })
      .is('deleted_at', null)
      .select('id, category, requirement')
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      return NextResponse.json({ success: false, error: { code: 'NOT_FOUND', message: 'Requirement tidak ditemukan' } }, { status: 404 });
    }

    const warning = await logActivity(supabase, {
      entity_type: 'requirement',
      entity_id: requirement_id,
      position_id,
      action: 'delete',
      summary: `Requirement dinonaktifkan (${data.category}): ${data.requirement}`,
      old_value: { category: data.category, requirement: data.requirement },
      new_value: null,
    });

    return NextResponse.json({ success: true, message: 'Requirement dinonaktifkan', warning });
  } catch (err: unknown) {
    return errorResponse(err);
  }
}
