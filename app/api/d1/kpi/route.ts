import { NextResponse } from 'next/server';
import { requireD1Access } from '@/utils/d1Access';
import { getSupabaseApiClient } from '@/utils/supabase/api';
import { isNonKpiPosition, isValidKpiTarget, NON_KPI_POSITION_MESSAGE } from '@/utils/kpiScore';
import { getActorEmail, snapshot, writeKpiLogs, type KpiLogEntry } from '@/utils/d1KpiLog';
import { friendlyErrorMessage } from '@/utils/d1ApiError';

export async function GET(request: Request) {
  try {
    const supabase = getSupabaseApiClient();
    const { searchParams } = new URL(request.url);
    const positionId = searchParams.get('position_id');

    // Soft delete: KPI yang dihapus disimpan dengan is_active = false dan tidak ditampilkan.
    let query = supabase
      .from('d1_kpi_definitions')
      .select('*')
      .or('is_active.is.null,is_active.eq.true');
    if (positionId) {
      query = query.eq('position_id', positionId);
    }

    const { data, error } = await query;
    if (error) throw error;

    return NextResponse.json({
      success: true,
      data: data || []
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: { code: 'INTERNAL_SERVER_ERROR', message: friendlyErrorMessage(err) } },
      { status: 500 }
    );
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const keyOf = (name: string) => name.trim().toLocaleLowerCase('id-ID');

function validationError(message: string, details?: Record<string, unknown>, status = 400) {
  return NextResponse.json(
    { success: false, error: { code: 'VALIDATION_ERROR', message, ...(details ? { details } : {}) } },
    { status }
  );
}

type PositionRow = { id: string; nama_posisi: string | null; level_jabatan: string | null; status_posisi: string | null };
type KpiPayload = { position_id: string; kpi_name: string; kpi_target: string; kpi_weight: number };

/**
 * Endpoint lama untuk MENAMBAH KPI (dipakai tim lain). UI memakai PUT /api/d1/kpi/position/[position_id].
 * Aturan sama dengan PUT per posisi: bobot bulat 1–100, nama unik per posisi, posisi ada + Active + bukan non-KPI,
 * dan total bobot KPI aktif posisi SETELAH ditambah (KPI lama + KPI baru) harus tepat 100%.
 */
export async function POST(request: Request) {
  try {
    const denied = await requireD1Access('edit');
    if (denied) return denied;
    const supabase = getSupabaseApiClient();
    const body: unknown = await request.json();
    const bodyObject = (body && typeof body === 'object' && !Array.isArray(body) ? body : {}) as Record<string, unknown>;

    let kpiList: unknown[] = [];
    const positionId = bodyObject.position_id;

    if (Array.isArray(body)) {
      kpiList = body;
    } else if (Array.isArray(bodyObject.kpis)) {
      kpiList = bodyObject.kpis;
    } else {
      kpiList = [body];
    }

    if (kpiList.length === 0) {
      return validationError('Daftar KPI (kpis) tidak boleh kosong');
    }

    if (typeof positionId !== 'string' || !positionId.trim()) {
      return validationError('Posisi wajib dipilih');
    }

    const kpiPayload: KpiPayload[] = [];
    for (const [index, raw] of kpiList.entries()) {
      const kpi = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
      const name = kpi.kpi_name ?? kpi.name ?? kpi.title;
      const target = kpi.kpi_target ?? kpi.target;
      const weight = Number(kpi.kpi_weight ?? kpi.weight);
      const itemPosition = kpi.position_id;

      if (typeof name !== 'string' || !name.trim()) {
        return validationError(`Nama KPI pada baris ${index + 1} wajib diisi`);
      }
      if (typeof target !== 'string' || !isValidKpiTarget(target)) {
        return validationError(`Target KPI pada baris ${index + 1} harus angka bulat 1–100 (standar 85)`);
      }
      if (!Number.isInteger(weight) || weight < 1 || weight > 100) {
        return validationError(`Bobot KPI pada baris ${index + 1} harus angka bulat 1–100%`);
      }

      kpiPayload.push({
        position_id: typeof itemPosition === 'string' && itemPosition.trim() ? itemPosition.trim() : positionId.trim(),
        kpi_name: name.trim(),
        kpi_target: target.trim(),
        kpi_weight: weight,
      });
    }

    const seenKpis = new Set<string>();
    for (const [index, kpi] of kpiPayload.entries()) {
      const duplicateKey = `${kpi.position_id}\u0000${keyOf(kpi.kpi_name)}`;
      if (seenKpis.has(duplicateKey)) {
        return validationError(`Nama KPI pada baris ${index + 1} duplikat untuk posisi ini`);
      }
      seenKpis.add(duplicateKey);
    }

    // Posisi harus ada (ID tidak valid / tidak ditemukan -> 404, bukan 500), Active, dan bukan posisi non-KPI.
    const positionIds = [...new Set(kpiPayload.map((kpi) => kpi.position_id))];
    if (positionIds.some((id) => !UUID_PATTERN.test(id))) {
      return NextResponse.json(
        { success: false, error: { code: 'NOT_FOUND', message: 'Posisi tidak ditemukan atau sudah dihapus' } },
        { status: 404 }
      );
    }
    const { data: targetPositions, error: positionError } = await supabase
      .from('d1_job_positions')
      .select('id, nama_posisi, level_jabatan, status_posisi')
      .in('id', positionIds);
    if (positionError) throw positionError;
    const positionsById = new Map(((targetPositions || []) as PositionRow[]).map((position) => [position.id, position]));
    if (positionIds.some((id) => !positionsById.has(id) || positionsById.get(id)?.status_posisi === 'Deleted')) {
      return NextResponse.json(
        { success: false, error: { code: 'NOT_FOUND', message: 'Posisi tidak ditemukan atau sudah dihapus' } },
        { status: 404 }
      );
    }
    // KPI hanya untuk posisi Active; posisi Inactive harus diaktifkan dulu.
    if ([...positionsById.values()].some((position) => position.status_posisi !== 'Active')) {
      return validationError('KPI hanya bisa diisi untuk posisi berstatus Active. Aktifkan posisi terlebih dahulu.');
    }
    // KPI hanya sampai level direktur.
    if ([...positionsById.values()].some((position) => isNonKpiPosition(position.nama_posisi, position.level_jabatan))) {
      return validationError(NON_KPI_POSITION_MESSAGE);
    }

    // KPI yang sudah ada di posisi tersebut: aktif (untuk total bobot & nama unik) dan nonaktif (untuk diaktifkan kembali).
    const { data: existingRows, error: existingError } = await supabase
      .from('d1_kpi_definitions')
      .select('id, position_id, kpi_name, kpi_weight, is_active')
      .in('position_id', positionIds);
    if (existingError) throw existingError;

    const activeKeys = new Set<string>();
    const activeWeightByPosition = new Map<string, number>();
    const inactiveByKey = new Map<string, string>();
    for (const row of (existingRows || []) as { id: string; position_id: string; kpi_name: string; kpi_weight: number; is_active: boolean | null }[]) {
      const key = `${row.position_id}\u0000${keyOf(String(row.kpi_name))}`;
      if (row.is_active === false) {
        if (!inactiveByKey.has(key)) inactiveByKey.set(key, row.id);
      } else {
        activeKeys.add(key);
        activeWeightByPosition.set(row.position_id, (activeWeightByPosition.get(row.position_id) ?? 0) + Number(row.kpi_weight || 0));
      }
    }

    // Nama KPI baru tidak boleh sama dengan KPI aktif yang sudah ada di posisi itu.
    for (const kpi of kpiPayload) {
      if (activeKeys.has(`${kpi.position_id}\u0000${keyOf(kpi.kpi_name)}`)) {
        return validationError(
          'Nama KPI tersebut sudah terdaftar untuk posisi ini. Gunakan nama KPI yang berbeda.',
          { position_id: kpi.position_id, kpi_name: kpi.kpi_name }
        );
      }
    }

    // Total bobot dihitung bersama KPI aktif yang sudah ada, supaya penambahan tidak membuat total > 100%.
    for (const id of positionIds) {
      const existingWeight = activeWeightByPosition.get(id) ?? 0;
      const newWeight = kpiPayload.filter((kpi) => kpi.position_id === id).reduce((sum, kpi) => sum + kpi.kpi_weight, 0);
      const totalWeight = existingWeight + newWeight;
      if (totalWeight !== 100) {
        return validationError(
          'Total bobot KPI aktif posisi (KPI yang sudah ada + KPI baru) harus tepat 100%. Untuk mengganti seluruh KPI posisi, gunakan PUT /api/d1/kpi/position/[position_id].',
          { position_id: id, existing_weight: existingWeight, new_weight: newWeight, total_weight: totalWeight }
        );
      }
    }

    // KPI yang pernah di-soft delete dengan nama yang sama diaktifkan kembali,
    // bukan dibuat baris baru, supaya riwayat tetap utuh dan tidak bentrok dengan constraint unik.
    const toInsert: KpiPayload[] = [];
    const reactivated: Record<string, unknown>[] = [];
    const logs: KpiLogEntry[] = [];
    const now = new Date().toISOString();
    for (const kpi of kpiPayload) {
      const inactiveId = inactiveByKey.get(`${kpi.position_id}\u0000${keyOf(kpi.kpi_name)}`);
      if (!inactiveId) {
        toInsert.push(kpi);
        continue;
      }
      const { data: restored, error: restoreError } = await supabase
        .from('d1_kpi_definitions')
        .update({ ...kpi, is_active: true, deleted_at: null, updated_at: now })
        .eq('id', inactiveId)
        .select()
        .single();
      if (restoreError) throw restoreError;
      reactivated.push(restored);
      logs.push({ position_id: kpi.position_id, kpi_id: inactiveId, action: 'restore', old_value: null, new_value: snapshot(kpi) });
    }

    const { data: inserted, error } = toInsert.length > 0
      ? await supabase.from('d1_kpi_definitions').insert(toInsert.map((kpi) => ({ ...kpi, updated_at: now }))).select()
      : { data: [], error: null };
    const data = [...reactivated, ...(inserted || [])];

    if (error) {
      if (error.code === '23514' && error.message.includes('kpi_name_check')) {
        return validationError('Nama KPI tidak memenuhi aturan database. Periksa kembali nama KPI yang diisi.');
      }
      if (error.code === '23505') {
        return validationError('Nama KPI tersebut sudah terdaftar untuk posisi ini. Gunakan nama KPI yang berbeda.', undefined, 409);
      }
      throw error;
    }

    for (const row of inserted || []) {
      logs.push({ position_id: row.position_id, kpi_id: row.id, action: 'create', old_value: null, new_value: snapshot(row) });
    }
    const logWarning = await writeKpiLogs(supabase, logs, await getActorEmail());

    return NextResponse.json({
      success: true,
      message: 'KPI definitions created successfully',
      data: data,
      warning: logWarning
    }, { status: 201 });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: { code: 'INTERNAL_SERVER_ERROR', message: friendlyErrorMessage(err) } },
      { status: 500 }
    );
  }
}
