import { NextResponse } from 'next/server';
import { requireD1Access } from '@/utils/d1Access';
import { getSupabaseApiClient } from '@/utils/supabase/api';
import { diffFields, logActivity } from '@/utils/d1ActivityLog';
import { getActiveDepartmentName, validateHierarchy } from '@/utils/d1PositionHierarchy';
import { friendlyErrorMessage } from '@/utils/d1ApiError';

const POSITION_LOG_FIELDS = ['nama_posisi', 'id_departments', 'deskripsi_posisi', 'status_posisi', 'job_code', 'level_jabatan', 'reports_to_position_id'];

export async function GET(_request: Request, { params }: { params: Promise<{ position_id: string }> }) {
  try {
    const supabase = getSupabaseApiClient();
    const { position_id } = await params;

    const { data, error } = await supabase
      .from('d1_job_positions')
      .select('*, d1_departments ( id, nama_departemen )')
      .eq('id', position_id)
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return NextResponse.json(
        { success: false, error: { code: 'NOT_FOUND', message: 'Posisi tidak ditemukan' } },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, data });
  } catch (err: unknown) {
    const message = friendlyErrorMessage(err);
    return NextResponse.json(
      { success: false, error: { code: 'INTERNAL_SERVER_ERROR', message } },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request, { params }: { params: Promise<{ position_id: string }> }) {
  try {
    const denied = await requireD1Access('edit');
    if (denied) return denied;
    const supabase = getSupabaseApiClient();
    const { position_id } = await params;
    const body = await request.json();
    const updatePayload: Record<string, string> = {};

    const namaPosisi = body.nama_posisi ?? body.name ?? body.title;
    const departmentId = body.id_departments;
    const deskripsi = body.deskripsi_posisi ?? body.deskripsi ?? body.description;
    const statusPosisi = body.status_posisi ?? body.status;
    const jobCode = body.job_code ?? body.position_code;

    if (namaPosisi !== undefined) {
      if (typeof namaPosisi !== 'string' || namaPosisi.trim().length < 3 || namaPosisi.trim().length > 100) {
        return NextResponse.json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Nama posisi wajib diisi antara 3 - 100 karakter' }
        }, { status: 400 });
      }
      updatePayload.nama_posisi = namaPosisi.trim();

      // Nama posisi tidak boleh sama dengan posisi lain (tanpa membedakan huruf besar/kecil).
      const escapedName = namaPosisi.trim().replace(/[\\%_]/g, (char) => `\\${char}`);
      const { data: sameName, error: sameNameError } = await supabase
        .from('d1_job_positions')
        .select('id, job_code')
        .ilike('nama_posisi', escapedName)
        .neq('id', position_id)
        .limit(1);
      if (sameNameError) throw sameNameError;
      if ((sameName || []).length > 0) {
        return NextResponse.json({
          success: false,
          error: {
            code: 'CONFLICT',
            message: `Nama posisi "${namaPosisi.trim()}" sudah dipakai posisi lain (${sameName![0].job_code}). Gunakan nama lain atau tambahkan nomor, misalnya "${namaPosisi.trim()} 2".`,
          }
        }, { status: 409 });
      }
    }
    if (departmentId !== undefined) {
      if (typeof departmentId !== 'string' || !departmentId.trim()) {
        return NextResponse.json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Departemen wajib diisi' }
        }, { status: 400 });
      }
      const departmentName = await getActiveDepartmentName(supabase, departmentId.trim());
      if (!departmentName) {
        return NextResponse.json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Departemen tidak ditemukan atau sudah dihapus' }
        }, { status: 400 });
      }
      updatePayload.id_departments = departmentId.trim();
      // Kolom teks lama ikut diperbarui supaya tidak tertinggal nama departemen lama.
      updatePayload.departemen = departmentName;
    }
    if (deskripsi !== undefined) {
      if (typeof deskripsi !== 'string' || deskripsi.length > 500) {
        return NextResponse.json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Deskripsi tidak boleh melebihi 500 karakter' }
        }, { status: 400 });
      }
      // String kosong tetap disimpan ("") supaya deskripsi bisa dikosongkan dari form edit.
      updatePayload.deskripsi_posisi = deskripsi.trim();
    }
    if (statusPosisi !== undefined) {
      if (statusPosisi !== 'Active' && statusPosisi !== 'Inactive' && statusPosisi !== 'Deleted') {
        return NextResponse.json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Status posisi tidak valid' }
        }, { status: 400 });
      }
      updatePayload.status_posisi = statusPosisi;

      // Memindahkan ke Deleted atau memulihkan dari Deleted setara hapus: hanya role Manager.
      const { data: currentStatus, error: currentStatusError } = await supabase
        .from('d1_job_positions')
        .select('status_posisi, id_departments')
        .eq('id', position_id)
        .maybeSingle();
      if (currentStatusError) throw currentStatusError;
      if (statusPosisi === 'Deleted' || currentStatus?.status_posisi === 'Deleted') {
        const deniedDelete = await requireD1Access('delete');
        if (deniedDelete) return deniedDelete;
      }
      // Memulihkan posisi yang departemennya sudah dihapus: wajib pilih departemen aktif di request yang sama.
      if (currentStatus?.status_posisi === 'Deleted' && statusPosisi !== 'Deleted' && departmentId === undefined) {
        const currentDepartment = currentStatus.id_departments
          ? await getActiveDepartmentName(supabase, currentStatus.id_departments)
          : null;
        if (!currentDepartment) {
          return NextResponse.json({
            success: false,
            error: {
              code: 'DEPARTMENT_DELETED',
              message: 'Departemen posisi ini sudah dihapus. Pulihkan dulu departemennya (tambahkan lagi nama yang sama di halaman Departemen), lalu pulihkan posisi ini.',
            }
          }, { status: 400 });
        }
      }
    }
    if (jobCode !== undefined) {
      if (typeof jobCode !== 'string' || !jobCode.trim()) {
        return NextResponse.json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Kode posisi wajib diisi' }
        }, { status: 400 });
      }
      updatePayload.job_code = jobCode.trim();
    }

    if (body.level_jabatan !== undefined) updatePayload.level_jabatan = body.level_jabatan || null;
    if (body.reports_to_position_id !== undefined) updatePayload.reports_to_position_id = body.reports_to_position_id || null;

    if (body.level_jabatan !== undefined || body.reports_to_position_id !== undefined) {
      const { data: current, error: currentError } = await supabase
        .from('d1_job_positions')
        .select('level_jabatan, reports_to_position_id')
        .eq('id', position_id)
        .maybeSingle();
      if (currentError) throw currentError;
      // Level berubah -> bawahan langsung dicek; atasan diisi -> rantai atasan ditelusuri agar tidak melingkar.
      const hierarchyError = await validateHierarchy(supabase, {
        positionId: position_id,
        level: body.level_jabatan !== undefined ? updatePayload.level_jabatan : current?.level_jabatan,
        reportsTo: body.reports_to_position_id !== undefined ? updatePayload.reports_to_position_id : current?.reports_to_position_id,
        levelChanged: body.level_jabatan !== undefined && (updatePayload.level_jabatan ?? null) !== (current?.level_jabatan ?? null),
      });
      if (hierarchyError) {
        return NextResponse.json({ success: false, error: { code: 'VALIDATION_ERROR', message: hierarchyError } }, { status: 400 });
      }
    }

    if (Object.keys(updatePayload).length === 0) {
      return NextResponse.json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Tidak ada data posisi untuk diperbarui' }
      }, { status: 400 });
    }

    const { data: before, error: beforeError } = await supabase
      .from('d1_job_positions')
      .select(POSITION_LOG_FIELDS.join(', '))
      .eq('id', position_id)
      .maybeSingle();
    if (beforeError) throw beforeError;

    const { data, error } = await supabase
      .from('d1_job_positions')
      .update(updatePayload)
      .eq('id', position_id)
      .select()
      .maybeSingle();

    if (error) {
      if (error.code === '23514' && error.message.includes('departemen_check')) {
        return NextResponse.json({
          success: false,
          error: {
            code: 'DEPARTMENT_NOT_ALLOWED',
            message: 'Database masih membatasi posisi hanya untuk departemen lama. Jalankan migrasi 20261110_d1_drop_departemen_check.sql di Supabase.',
          }
        }, { status: 400 });
      }
      if (error.code === '23505') {
        return NextResponse.json({
          success: false,
          error: { code: 'CONFLICT', message: 'Posisi dengan nama/kode ini sudah ada' }
        }, { status: 409 });
      }
      throw error;
    }
    if (!data) {
      return NextResponse.json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Posisi tidak ditemukan' }
      }, { status: 404 });
    }

    let warning: string | null = null;
    const changes = before ? diffFields(before as unknown as Record<string, unknown>, updatePayload, POSITION_LOG_FIELDS) : null;
    if (changes) {
      const restored = changes.oldValue.status_posisi === 'Deleted' && changes.newValue.status_posisi !== 'Deleted';
      warning = await logActivity(supabase, {
        entity_type: 'position',
        entity_id: position_id,
        position_id,
        action: restored ? 'restore' : 'update',
        summary: restored
          ? `Posisi dipulihkan: ${data.nama_posisi}`
          : `Posisi diubah: ${data.nama_posisi} (${Object.keys(changes.newValue).join(', ')})`,
        old_value: changes.oldValue,
        new_value: changes.newValue,
      });
    }

    return NextResponse.json({ success: true, message: 'Position updated successfully', data, warning });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: { code: 'INTERNAL_SERVER_ERROR', message: friendlyErrorMessage(err) } },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ position_id: string }> }) {
  try {
    const denied = await requireD1Access('delete');
    if (denied) return denied;
    const supabase = getSupabaseApiClient();
    const { position_id } = await params;

    const { data: position, error: lookupError } = await supabase
      .from('d1_job_positions')
      .select('id, status_posisi')
      .eq('id', position_id)
      .maybeSingle();

    if (lookupError) throw lookupError;
    if (!position) {
      return NextResponse.json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Posisi tidak ditemukan' }
      }, { status: 404 });
    }

    // Aturan bersama (Mas Bram, D2 16 Okt): semua data perusahaan di-soft delete.
    // Posisi tidak pernah dihapus permanen; status Deleted bisa dipulihkan kapan saja.
    // Kompetensi, sertifikasi, dan KPI posisi tetap tersimpan supaya ikut kembali saat dipulihkan.
    if (position.status_posisi === 'Deleted') {
      return NextResponse.json({
        success: false,
        error: { code: 'ALREADY_DELETED', message: 'Posisi sudah berstatus Deleted. Data tidak dihapus permanen; pulihkan bila diperlukan.' }
      }, { status: 409 });
    }

    const { data, error } = await supabase
      .from('d1_job_positions')
      .update({ status_posisi: 'Deleted' })
      .eq('id', position_id)
      .select()
      .maybeSingle();

    if (error) throw error;
    const warning = await logActivity(supabase, {
      entity_type: 'position',
      entity_id: position_id,
      position_id,
      action: 'delete',
      summary: `Posisi dipindahkan ke Deleted: ${data?.nama_posisi ?? position_id}`,
      old_value: { status_posisi: position.status_posisi },
      new_value: { status_posisi: 'Deleted' },
    });
    return NextResponse.json({ success: true, message: 'Position moved to Deleted', data, warning });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: { code: 'INTERNAL_SERVER_ERROR', message: friendlyErrorMessage(err) } },
      { status: 500 }
    );
  }
}
