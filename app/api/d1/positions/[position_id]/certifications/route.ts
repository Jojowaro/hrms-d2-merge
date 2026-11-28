import { NextResponse } from 'next/server';
import { requireD1Access } from '@/utils/d1Access';
import { getSupabaseApiClient } from '@/utils/supabase/api';
import { logActivity } from '@/utils/d1ActivityLog';
import { friendlyErrorMessage } from '@/utils/d1ApiError';

export async function GET(request: Request, { params }: { params: Promise<{ position_id: string }> }) {
  try {
    const supabase = getSupabaseApiClient();
    const { position_id } = await params;

    const { data, error } = await supabase
      .from('d1_position_certifications')
      .select('*')
      .eq('position_id', position_id)
      .is('deleted_at', null);

    if (error) throw error;

    return NextResponse.json({
      success: true,
      data: data || []
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: { code: 'INTERNAL_SERVER_ERROR', message: friendlyErrorMessage(err) } },
      { status: 500 }
    );
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ position_id: string }> }) {
  try {
    const denied = await requireD1Access('edit');
    if (denied) return denied;
    const supabase = getSupabaseApiClient();
    const { position_id } = await params;
    const body = await request.json();

    const certName = body.certification_name || body.name || body.title;
    const issuingAuth = body.issuing_authority || body.issuing_organization || body.publisher;

    const validityMonths = body.validity_months === undefined || body.validity_months === null || body.validity_months === ''
      ? null
      : Number(body.validity_months);
    if (validityMonths !== null && (!Number.isInteger(validityMonths) || validityMonths < 1 || validityMonths > 120)) {
      return NextResponse.json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Masa berlaku sertifikasi harus 1–120 bulan (kosongkan bila seumur hidup)' }
      }, { status: 400 });
    }

    if (!certName) {
      return NextResponse.json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Nama sertifikasi (certification_name) wajib diisi' }
      }, { status: 400 });
    }

    const { data, error } = await supabase
      .from('d1_position_certifications')
      .insert([{
        position_id: position_id,
        certification_name: certName,
        issuing_authority: issuingAuth || 'LSP / Instansi Berwenang',
        regulation_reference: body.regulation_reference || null,
        is_required: body.is_required !== undefined ? body.is_required : true,
        notes: body.notes || null,
        validity_months: validityMonths
      }])
      .select()
      .single();

    if (error) {
      if (error.code === '23505') {
        // Sertifikasi yang sama pernah di-soft delete: pulihkan dengan data terbaru.
        const { data: restored, error: restoreError } = await supabase
          .from('d1_position_certifications')
          .update({
            deleted_at: null,
            issuing_authority: issuingAuth || 'LSP / Instansi Berwenang',
            regulation_reference: body.regulation_reference || null,
            is_required: body.is_required !== undefined ? body.is_required : true,
            notes: body.notes || null,
          })
          .match({ position_id, certification_name: certName })
          .not('deleted_at', 'is', null)
          .select()
          .maybeSingle();
        if (restoreError) throw restoreError;
        if (restored) {
          const warning = await logActivity(supabase, {
            entity_type: 'certification', entity_id: restored.id, position_id, action: 'restore',
            summary: `Sertifikasi diaktifkan kembali: ${restored.certification_name}`,
            old_value: null, new_value: { certification_name: restored.certification_name, is_required: restored.is_required },
          });
          return NextResponse.json({ success: true, message: 'Certification restored', data: restored, warning }, { status: 200 });
        }
        return NextResponse.json({
          success: false,
          error: { code: 'CONFLICT', message: 'Sertifikasi dengan nama ini sudah ada di posisi ini' }
        }, { status: 409 });
      }
      throw error;
    }

    const warning = await logActivity(supabase, {
      entity_type: 'certification', entity_id: data.id, position_id, action: 'create',
      summary: `Sertifikasi ditambahkan: ${data.certification_name}`,
      old_value: null, new_value: { certification_name: data.certification_name, issuing_authority: data.issuing_authority, is_required: data.is_required },
    });

    return NextResponse.json({
      success: true,
      message: 'Certification added successfully',
      data: data,
      warning
    }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: { code: 'INTERNAL_SERVER_ERROR', message: friendlyErrorMessage(err) } },
      { status: 500 }
    );
  }
}
