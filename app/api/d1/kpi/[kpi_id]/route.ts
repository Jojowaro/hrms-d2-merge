import { NextResponse } from 'next/server';
import { requireD1Access } from '@/utils/d1Access';
import { getSupabaseApiClient } from '@/utils/supabase/api';
import { isNonKpiPosition, isValidKpiTarget, NON_KPI_POSITION_MESSAGE } from '@/utils/kpiScore';
import { getActorEmail, snapshot, writeKpiLogs } from '@/utils/d1KpiLog';
import { friendlyErrorMessage } from '@/utils/d1ApiError';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const keyOf = (name: string) => name.trim().toLocaleLowerCase('id-ID');

type KpiDefinitionRow = {
  id: string;
  position_id: string;
  kpi_name: string;
  kpi_target: string;
  kpi_weight: number;
  is_active: boolean | null;
  deleted_at: string | null;
};

function validationError(message: string, details?: Record<string, unknown>, status = 400) {
  return NextResponse.json(
    { success: false, error: { code: 'VALIDATION_ERROR', message, ...(details ? { details } : {}) } },
    { status }
  );
}

function notFound(message: string) {
  return NextResponse.json({ success: false, error: { code: 'NOT_FOUND', message } }, { status: 404 });
}

/**
 * Endpoint lama untuk mengubah SATU KPI (dipakai tim lain). UI memakai PUT /api/d1/kpi/position/[position_id].
 * Aturan sama dengan PUT per posisi: KPI harus ada & aktif, posisi Active & bukan non-KPI, nama wajib & unik
 * per posisi, target 1–100, bobot bulat 1–100, dan total bobot KPI aktif posisi setelah diubah tetap 100%.
 */
export async function PUT(request: Request, { params }: { params: Promise<{ kpi_id: string }> }) {
  try {
    const denied = await requireD1Access('edit');
    if (denied) return denied;
    const supabase = getSupabaseApiClient();
    const { kpi_id } = await params;
    const rawBody: unknown = await request.json();
    const body = (rawBody && typeof rawBody === 'object' && !Array.isArray(rawBody) ? rawBody : {}) as Record<string, unknown>;

    // KPI harus ada dan masih aktif (bukan soft delete).
    if (!UUID_PATTERN.test(kpi_id)) return notFound('Definisi KPI tidak ditemukan');
    const { data: beforeData, error: beforeError } = await supabase
      .from('d1_kpi_definitions')
      .select('id, position_id, kpi_name, kpi_target, kpi_weight, is_active, deleted_at')
      .eq('id', kpi_id)
      .maybeSingle();
    if (beforeError) throw beforeError;
    const before = beforeData as KpiDefinitionRow | null;
    if (!before || before.is_active === false || before.deleted_at) {
      return notFound('Definisi KPI tidak ditemukan');
    }

    const updatePayload: { kpi_name?: string; kpi_target?: string; kpi_weight?: number } = {};
    const rawName = body.name !== undefined ? body.name : body.kpi_name;
    const rawTarget = body.target !== undefined ? body.target : body.kpi_target;
    const rawWeight = body.weight !== undefined ? body.weight : body.kpi_weight;

    if (rawName !== undefined) {
      if (typeof rawName !== 'string' || !rawName.trim()) {
        return validationError('Nama KPI wajib diisi');
      }
      updatePayload.kpi_name = rawName.trim();
    }
    if (rawTarget !== undefined) {
      if ((typeof rawTarget !== 'string' && typeof rawTarget !== 'number') || !isValidKpiTarget(rawTarget)) {
        return validationError('Target KPI harus angka bulat 1–100 (standar 85)');
      }
      updatePayload.kpi_target = String(rawTarget).trim();
    }
    if (rawWeight !== undefined) {
      const weight = Number(rawWeight);
      if (rawWeight === null || rawWeight === '' || !Number.isInteger(weight) || weight < 1 || weight > 100) {
        return validationError('Bobot KPI harus angka bulat 1–100%');
      }
      updatePayload.kpi_weight = weight;
    }
    if (Object.keys(updatePayload).length === 0) {
      return validationError('Tidak ada data KPI yang diubah. Isi kpi_name, kpi_target, atau kpi_weight.');
    }

    // Posisi KPI harus masih ada, Active, dan bukan posisi non-KPI.
    const { data: position, error: positionError } = await supabase
      .from('d1_job_positions')
      .select('id, nama_posisi, status_posisi, level_jabatan')
      .eq('id', before.position_id)
      .maybeSingle();
    if (positionError) throw positionError;
    if (!position || position.status_posisi === 'Deleted') {
      return notFound('Posisi tidak ditemukan atau sudah dihapus');
    }
    if (position.status_posisi !== 'Active') {
      return validationError('KPI hanya bisa diisi untuk posisi berstatus Active. Aktifkan posisi terlebih dahulu.');
    }
    if (isNonKpiPosition(position.nama_posisi, position.level_jabatan)) {
      return validationError(NON_KPI_POSITION_MESSAGE);
    }

    // KPI aktif lain di posisi yang sama: untuk cek nama unik dan total bobot.
    const { data: siblingRows, error: siblingError } = await supabase
      .from('d1_kpi_definitions')
      .select('id, kpi_name, kpi_weight')
      .eq('position_id', before.position_id)
      .neq('id', kpi_id)
      .or('is_active.is.null,is_active.eq.true');
    if (siblingError) throw siblingError;
    const siblings = (siblingRows || []) as { id: string; kpi_name: string; kpi_weight: number }[];

    if (updatePayload.kpi_name !== undefined) {
      const key = keyOf(updatePayload.kpi_name);
      if (siblings.some((row) => keyOf(String(row.kpi_name ?? '')) === key)) {
        return validationError('Nama KPI tersebut sudah terdaftar untuk posisi ini. Gunakan nama KPI yang berbeda.');
      }
    }

    const otherWeight = siblings.reduce((sum, row) => sum + Number(row.kpi_weight || 0), 0);
    const newWeight = updatePayload.kpi_weight ?? Number(before.kpi_weight || 0);
    const totalWeight = otherWeight + newWeight;
    if (totalWeight !== 100) {
      return validationError(
        'Total bobot KPI aktif posisi ini harus tetap 100% setelah perubahan. Untuk mengubah bobot beberapa KPI sekaligus, gunakan PUT /api/d1/kpi/position/[position_id].',
        { position_id: before.position_id, other_weight: otherWeight, new_weight: newWeight, total_weight: totalWeight }
      );
    }

    // Filter is_active lagi supaya KPI yang baru saja dihapus orang lain tidak ikut diubah.
    const { data, error } = await supabase
      .from('d1_kpi_definitions')
      .update({ ...updatePayload, updated_at: new Date().toISOString() })
      .eq('id', kpi_id)
      .or('is_active.is.null,is_active.eq.true')
      .select()
      .maybeSingle();

    if (error) {
      if (error.code === '23514' && error.message.includes('kpi_name_check')) {
        return validationError('Nama KPI tidak memenuhi aturan database. Periksa kembali nama KPI yang diisi.');
      }
      if (error.code === '23505') {
        return validationError('Nama KPI tersebut sudah terdaftar untuk posisi ini. Gunakan nama KPI yang berbeda.', undefined, 409);
      }
      throw error;
    }
    if (!data) return notFound('Definisi KPI tidak ditemukan');

    const logWarning = await writeKpiLogs(
      supabase,
      [{ position_id: before.position_id, kpi_id, action: 'update', old_value: snapshot(before), new_value: snapshot(data) }],
      await getActorEmail()
    );

    return NextResponse.json({
      success: true,
      message: 'KPI definition updated successfully',
      data: data,
      warning: logWarning
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: { code: 'INTERNAL_SERVER_ERROR', message: friendlyErrorMessage(err) } },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ kpi_id: string }> }) {
  return PUT(request, context);
}

export async function DELETE(request: Request, { params }: { params: Promise<{ kpi_id: string }> }) {
  try {
    const denied = await requireD1Access('delete');
    if (denied) return denied;
    const supabase = getSupabaseApiClient();
    const { kpi_id } = await params;

    // Soft delete: tandai tidak aktif + catat waktu hapus (deleted_at), jangan hapus barisnya.
    const { data, error } = await supabase
      .from('d1_kpi_definitions')
      .update({ is_active: false, deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('id', kpi_id)
      .or('is_active.is.null,is_active.eq.true')
      .select('id, position_id, kpi_name, kpi_target, kpi_weight')
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return NextResponse.json(
        { success: false, error: { code: 'NOT_FOUND', message: 'Definisi KPI tidak ditemukan' } },
        { status: 404 }
      );
    }

    const logWarning = await writeKpiLogs(
      supabase,
      [{ position_id: data.position_id, kpi_id, action: 'delete', old_value: snapshot(data), new_value: null }],
      await getActorEmail()
    );

    return NextResponse.json({
      success: true,
      message: 'KPI definition moved to inactive (soft delete)',
      warning: logWarning
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: { code: 'INTERNAL_SERVER_ERROR', message: friendlyErrorMessage(err) } },
      { status: 500 }
    );
  }
}
