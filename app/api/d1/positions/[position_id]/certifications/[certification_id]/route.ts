import { NextResponse } from 'next/server';
import { requireD1Access } from '@/utils/d1Access';
import { getSupabaseApiClient } from '@/utils/supabase/api';
import { diffFields, logActivity } from '@/utils/d1ActivityLog';
import { friendlyErrorMessage } from '@/utils/d1ApiError';
import { findCertHolders } from '@/utils/d1CertHolders';

const CERT_LOG_FIELDS = ['certification_name', 'issuing_authority', 'regulation_reference', 'is_required', 'notes', 'validity_months'];

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ position_id: string; certification_id: string }> }
) {
  try {
    const denied = await requireD1Access('edit');
    if (denied) return denied;
    const supabase = getSupabaseApiClient();
    const { position_id, certification_id } = await params;
    const body = await request.json();

    const updatePayload: Record<string, any> = {};
    if (body.certification_name !== undefined) updatePayload.certification_name = body.certification_name;
    if (body.name !== undefined) updatePayload.certification_name = body.name;
    if (body.issuing_authority !== undefined) updatePayload.issuing_authority = body.issuing_authority;
    if (body.regulation_reference !== undefined) updatePayload.regulation_reference = body.regulation_reference;
    if (body.is_required !== undefined) updatePayload.is_required = body.is_required;
    if (body.notes !== undefined) updatePayload.notes = body.notes;
    if (body.validity_months !== undefined) {
      const months = body.validity_months === null || body.validity_months === '' ? null : Number(body.validity_months);
      if (months !== null && (!Number.isInteger(months) || months < 1 || months > 120)) {
        return NextResponse.json(
          { success: false, error: { code: 'VALIDATION_ERROR', message: 'Masa berlaku sertifikasi harus 1–120 bulan' } },
          { status: 400 }
        );
      }
      updatePayload.validity_months = months;
    }

    const { data: before } = await supabase
      .from('d1_position_certifications')
      .select(CERT_LOG_FIELDS.join(', '))
      .match({ id: certification_id, position_id: position_id })
      .maybeSingle();

    const { data, error } = await supabase
      .from('d1_position_certifications')
      .update(updatePayload)
      .match({ id: certification_id, position_id: position_id })
      .is('deleted_at', null)
      .select()
      .single();

    if (error) throw error;

    const changes = before ? diffFields(before as unknown as Record<string, unknown>, updatePayload, CERT_LOG_FIELDS) : null;
    const warning = changes
      ? await logActivity(supabase, {
          entity_type: 'certification', entity_id: certification_id, position_id, action: 'update',
          summary: `Sertifikasi diubah: ${data.certification_name} (${Object.keys(changes.newValue).join(', ')})`,
          old_value: changes.oldValue, new_value: changes.newValue,
        })
      : null;

    return NextResponse.json({
      success: true,
      message: 'Certification updated successfully',
      data: data,
      warning
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: { code: 'INTERNAL_SERVER_ERROR', message: friendlyErrorMessage(err) } },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ position_id: string; certification_id: string }> }
) {
  return PUT(request, context);
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ position_id: string; certification_id: string }> }
) {
  try {
    const denied = await requireD1Access('delete');
    if (denied) return denied;
    const supabase = getSupabaseApiClient();
    const { position_id, certification_id } = await params;
    const force = new URL(request.url).searchParams.get('force') === '1';

    // Cek ke data D3 dulu: bila karyawan aktual di posisi ini sudah memiliki sertifikat tersebut
    // (atau D3 tidak bisa dicek), kembalikan peringatan; penghapusan butuh konfirmasi ulang (?force=1).
    if (!force) {
      const { data: target, error: targetError } = await supabase
        .from('d1_position_certifications')
        .select('certification_name, d1_job_positions ( nama_posisi )')
        .match({ id: certification_id, position_id })
        .is('deleted_at', null)
        .maybeSingle();
      if (targetError) throw targetError;
      if (!target) {
        return NextResponse.json(
          { success: false, error: { code: 'NOT_FOUND', message: 'Sertifikasi tidak ditemukan' } },
          { status: 404 }
        );
      }
      const positionName = (target.d1_job_positions as { nama_posisi?: string } | null)?.nama_posisi || '';
      const check = await findCertHolders(positionName, target.certification_name);
      if (check.status === 'unavailable') {
        return NextResponse.json({
          success: false,
          error: {
            code: 'CERT_CHECK_UNAVAILABLE',
            message: `${check.message} Belum bisa dipastikan apakah ada karyawan yang memiliki sertifikat "${target.certification_name}".`,
          },
        }, { status: 409 });
      }
      if (check.holders.length > 0) {
        const shown = check.holders.slice(0, 5).join(', ') + (check.holders.length > 5 ? `, dan ${check.holders.length - 5} lainnya` : '');
        return NextResponse.json({
          success: false,
          error: {
            code: 'CERT_IN_USE',
            message: `Sertifikat "${target.certification_name}" sudah tercatat pada ${check.holders.length} karyawan di posisi ini (${shown}).`,
            holders: check.holders,
          },
        }, { status: 409 });
      }
    }

    // Soft delete: isi deleted_at, baris tetap ada (butuh migrasi 20261108_d1_soft_delete.sql).
    const { data, error } = await supabase
      .from('d1_position_certifications')
      .update({ deleted_at: new Date().toISOString() })
      .match({ id: certification_id, position_id: position_id })
      .is('deleted_at', null)
      .select('id, certification_name')
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return NextResponse.json(
        { success: false, error: { code: 'NOT_FOUND', message: 'Sertifikasi tidak ditemukan' } },
        { status: 404 }
      );
    }

    const warning = await logActivity(supabase, {
      entity_type: 'certification', entity_id: certification_id, position_id, action: 'delete',
      summary: `Sertifikasi dinonaktifkan: ${data.certification_name}`,
      old_value: { certification_name: data.certification_name }, new_value: null,
    });

    return NextResponse.json({
      success: true,
      message: 'Certification deleted successfully',
      warning
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: { code: 'INTERNAL_SERVER_ERROR', message: friendlyErrorMessage(err) } },
      { status: 500 }
    );
  }
}
