import { NextResponse } from 'next/server';
import { requireD1Access } from '@/utils/d1Access';
import { getSupabaseApiClient } from '@/utils/supabase/api';
import { logActivity } from '@/utils/d1ActivityLog';
import { friendlyErrorMessage } from '@/utils/d1ApiError';
import { cleanDepartmentName, DEPARTMENT_NAME_CHARS_MESSAGE, exactIlikePattern, hasOnlyAllowedDepartmentChars, isValidDepartmentNameLength } from '@/utils/d1DepartmentName';

type DepartmentContext = { params: Promise<{ department_id: string }> };

export async function PUT(request: Request, { params }: DepartmentContext) {
  try {
    const denied = await requireD1Access('edit');
    if (denied) return denied;
    const supabase = getSupabaseApiClient();
    const { department_id } = await params;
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

    const { data: before } = await supabase
      .from('d1_departments')
      .select('nama_departemen')
      .eq('id', department_id)
      .maybeSingle();

    // Nama tidak boleh sama dengan departemen aktif lain (tidak peka huruf besar/kecil).
    const { data: sameName, error: sameNameError } = await supabase
      .from('d1_departments')
      .select('id')
      .ilike('nama_departemen', exactIlikePattern(cleanName))
      .is('deleted_at', null)
      .neq('id', department_id)
      .limit(1);
    if (sameNameError) throw sameNameError;
    if ((sameName || []).length > 0) {
      return NextResponse.json(
        { success: false, error: { code: 'CONFLICT', message: `Departemen "${cleanName}" sudah ada` } },
        { status: 409 }
      );
    }

    const { data, error } = await supabase
      .from('d1_departments')
      .update({ nama_departemen: cleanName })
      .eq('id', department_id)
      .is('deleted_at', null)
      .select('id, nama_departemen, created_at')
      .maybeSingle();

    if (error) {
      if (error.code === '23505') {
        return NextResponse.json(
          { success: false, error: { code: 'CONFLICT', message: `Departemen "${cleanName}" sudah ada` } },
          { status: 409 }
        );
      }
      throw error;
    }
    if (!data) {
      return NextResponse.json(
        { success: false, error: { code: 'NOT_FOUND', message: 'Departemen tidak ditemukan' } },
        { status: 404 }
      );
    }

    const warning = before?.nama_departemen === data.nama_departemen
      ? null
      : await logActivity(supabase, {
          entity_type: 'department', entity_id: department_id, position_id: null, action: 'update',
          summary: `Departemen diubah: ${before?.nama_departemen ?? '-'} → ${data.nama_departemen}`,
          old_value: { nama_departemen: before?.nama_departemen ?? null }, new_value: { nama_departemen: data.nama_departemen },
        });
    return NextResponse.json({ success: true, data, warning });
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

export async function DELETE(_request: Request, { params }: DepartmentContext) {
  try {
    const denied = await requireD1Access('delete');
    if (denied) return denied;
    const supabase = getSupabaseApiClient();
    const { department_id } = await params;
    const { count, error: usageError } = await supabase
      .from('d1_job_positions')
      .select('id', { count: 'exact', head: true })
      .eq('id_departments', department_id)
      // Posisi yang sudah Deleted tidak menghalangi; memulihkannya nanti wajib memilih departemen aktif.
      .neq('status_posisi', 'Deleted');

    if (usageError) throw usageError;
    if ((count || 0) > 0) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'DEPARTMENT_IN_USE',
            message: 'Departemen masih digunakan oleh posisi. Pindahkan posisi tersebut sebelum menghapus departemen.',
          },
        },
        { status: 409 }
      );
    }

    // Soft delete: isi deleted_at, baris tetap ada (butuh migrasi 20261108_d1_soft_delete.sql).
    const { data, error } = await supabase
      .from('d1_departments')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', department_id)
      .is('deleted_at', null)
      .select('id, nama_departemen')
      .maybeSingle();

    if (error) {
      if (error.code === '23503') {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: 'DEPARTMENT_IN_USE',
              message: 'Departemen masih digunakan. Pindahkan data terkait sebelum menghapusnya.',
            },
          },
          { status: 409 }
        );
      }
      throw error;
    }
    if (!data) {
      return NextResponse.json(
        { success: false, error: { code: 'NOT_FOUND', message: 'Departemen tidak ditemukan' } },
        { status: 404 }
      );
    }

    const warning = await logActivity(supabase, {
      entity_type: 'department', entity_id: department_id, position_id: null, action: 'delete',
      summary: `Departemen dihapus (soft delete): ${data.nama_departemen}`,
      old_value: { nama_departemen: data.nama_departemen }, new_value: null,
    });
    return NextResponse.json({ success: true, message: 'Departemen berhasil dihapus', warning });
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