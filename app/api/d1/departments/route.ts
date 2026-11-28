import { NextResponse } from 'next/server';
import { requireD1Access } from '@/utils/d1Access';
import { getSupabaseApiClient } from '@/utils/supabase/api';
import { logActivity } from '@/utils/d1ActivityLog';
import { friendlyErrorMessage } from '@/utils/d1ApiError';
import { cleanDepartmentName, DEPARTMENT_NAME_CHARS_MESSAGE, exactIlikePattern, hasOnlyAllowedDepartmentChars, isValidDepartmentNameLength } from '@/utils/d1DepartmentName';

export async function GET() {
  try {
    const supabase = getSupabaseApiClient();
    const { data, error } = await supabase
      .from('d1_departments')
      .select('id, nama_departemen, created_at')
      .is('deleted_at', null)
      .order('nama_departemen', { ascending: true });

    if (error) throw error;

    return NextResponse.json({ success: true, data: data || [] });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: friendlyErrorMessage(err),
        },
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const denied = await requireD1Access('edit');
    if (denied) return denied;
    const supabase = getSupabaseApiClient();
    const body = await request.json();
    const namaDepartemen = body.nama_departemen;

    if (typeof namaDepartemen !== 'string' || !isValidDepartmentNameLength(namaDepartemen)) {
      return NextResponse.json(
        { success: false, error: { code: 'VALIDATION_ERROR', message: 'Nama departemen wajib diisi, 3–40 karakter' } },
        { status: 400 }
      );
    }

    const cleanName = cleanDepartmentName(namaDepartemen);
    if (!hasOnlyAllowedDepartmentChars(cleanName)) {
      return NextResponse.json(
        { success: false, error: { code: 'VALIDATION_ERROR', message: DEPARTMENT_NAME_CHARS_MESSAGE } },
        { status: 400 }
      );
    }

    // Database belum punya aturan unik untuk nama, jadi dicek di sini (tidak peka huruf besar/kecil).
    const { data: sameName, error: sameNameError } = await supabase
      .from('d1_departments')
      .select('id, nama_departemen, created_at, deleted_at')
      .ilike('nama_departemen', exactIlikePattern(cleanName));
    if (sameNameError) throw sameNameError;

    if ((sameName || []).some((row) => row.deleted_at === null)) {
      return NextResponse.json(
        { success: false, error: { code: 'CONFLICT', message: `Departemen "${cleanName}" sudah ada` } },
        { status: 409 }
      );
    }

    // Nama yang sama pernah di-soft delete: pulihkan baris lama, jangan buat duplikat.
    const deletedRow = (sameName || []).find((row) => row.deleted_at !== null);
    if (deletedRow) {
      const { data: restored, error: restoreError } = await supabase
        .from('d1_departments')
        .update({ deleted_at: null })
        .eq('id', deletedRow.id)
        .select('id, nama_departemen, created_at')
        .single();
      if (restoreError) throw restoreError;
      const warning = await logActivity(supabase, {
        entity_type: 'department', entity_id: restored.id, position_id: null, action: 'restore',
        summary: `Departemen dipulihkan: ${restored.nama_departemen}`,
        old_value: null, new_value: { nama_departemen: restored.nama_departemen },
      });
      return NextResponse.json({ success: true, data: restored, restored: true, warning }, { status: 200 });
    }

    const { data, error } = await supabase
      .from('d1_departments')
      .insert({ nama_departemen: cleanName })
      .select('id, nama_departemen, created_at')
      .single();

    if (error) {
      if (error.code === '23505') {
        return NextResponse.json(
          { success: false, error: { code: 'CONFLICT', message: `Departemen "${cleanName}" sudah ada` } },
          { status: 409 }
        );
      }
      throw error;
    }

    const warning = await logActivity(supabase, {
      entity_type: 'department', entity_id: data.id, position_id: null, action: 'create',
      summary: `Departemen ditambahkan: ${data.nama_departemen}`,
      old_value: null, new_value: { nama_departemen: data.nama_departemen },
    });
    return NextResponse.json({ success: true, data, warning }, { status: 201 });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: friendlyErrorMessage(err),
        },
      },
      { status: 500 }
    );
  }
}