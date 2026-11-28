import { NextResponse } from 'next/server';
import { requireD1Access } from '@/utils/d1Access';
import { getSupabaseApiClient } from '@/utils/supabase/api';
import { isNonKpiPosition, isValidKpiTarget, NON_KPI_POSITION_MESSAGE } from '@/utils/kpiScore';
import { getActorEmail, snapshot, writeKpiLogs, type KpiLogEntry } from '@/utils/d1KpiLog';
import { friendlyErrorMessage } from '@/utils/d1ApiError';
import type { SupabaseClient } from '@supabase/supabase-js';

type Context = { params: Promise<{ position_id: string }> };

type KpiInput = { kpi_name: string; kpi_target: string; kpi_weight: number };

type KpiRow = {
  id: string;
  kpi_name: string;
  kpi_target: string;
  kpi_weight: number;
  is_active: boolean | null;
  updated_at?: string | null;
  created_at?: string | null;
};

type RpcChange = {
  action: KpiLogEntry['action'];
  kpi_id: string;
  old_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VERSION_CONFLICT_MESSAGE = 'Definisi KPI ini baru saja diubah orang lain. Muat ulang lalu coba lagi.';
// Fungsi RPC belum dibuat (migrasi 20261124_d1_kpi_replace_rpc.sql belum dijalankan).
const MISSING_FUNCTION_CODES = new Set(['PGRST202', '42883']);

const keyOf = (name: string) => name.trim().toLocaleLowerCase('id-ID');

function validationError(message: string, status = 400) {
  return NextResponse.json({ success: false, error: { code: 'VALIDATION_ERROR', message } }, { status });
}

function conflictError() {
  return NextResponse.json(
    { success: false, error: { code: 'CONFLICT', message: VERSION_CONFLICT_MESSAGE } },
    { status: 409 }
  );
}

function notFoundPosition() {
  return NextResponse.json(
    { success: false, error: { code: 'NOT_FOUND', message: 'Posisi tidak ditemukan atau sudah dihapus' } },
    { status: 404 }
  );
}

function serverError(err: unknown) {
  const message = friendlyErrorMessage(err);
  return NextResponse.json({ success: false, error: { code: 'INTERNAL_SERVER_ERROR', message } }, { status: 500 });
}

async function loadPosition(position_id: string) {
  // ID bukan UUID tidak mungkin ada di tabel; jawab 404, bukan error 500 dari database.
  if (!UUID_PATTERN.test(position_id)) return null;
  const supabase = getSupabaseApiClient();
  const { data, error } = await supabase
    .from('d1_job_positions')
    .select('id, nama_posisi, status_posisi, level_jabatan')
    .eq('id', position_id)
    .maybeSingle();
  if (error) throw error;
  return data as { id: string; nama_posisi: string | null; status_posisi: string | null; level_jabatan: string | null } | null;
}

/**
 * Simpan seluruh KPI satu posisi sekaligus.
 * Server membandingkan dengan KPI aktif yang ada, lalu hanya mengubah yang berbeda
 * dan mencatat setiap perubahan ke log aktivitas.
 * Body: { kpis: [...], expected_updated_at?: string } — expected_updated_at = updated_at terbaru KPI aktif
 * yang dilihat pengguna; bila data di server sudah berubah, dibalas 409.
 */
export async function PUT(request: Request, { params }: Context) {
  try {
    const denied = await requireD1Access('edit');
    if (denied) return denied;
    const { position_id } = await params;
    const body = await request.json();
    const rawList: unknown[] = Array.isArray(body?.kpis) ? body.kpis : [];

    const position = await loadPosition(position_id);
    if (!position || position.status_posisi === 'Deleted') {
      return notFoundPosition();
    }
    // KPI hanya untuk posisi Active; posisi Inactive harus diaktifkan dulu.
    if (position.status_posisi !== 'Active') {
      return validationError('KPI hanya bisa diisi untuk posisi berstatus Active. Aktifkan posisi terlebih dahulu.');
    }
    if (isNonKpiPosition(position.nama_posisi, position.level_jabatan)) {
      return validationError(NON_KPI_POSITION_MESSAGE);
    }
    if (rawList.length === 0) {
      return validationError('Daftar KPI tidak boleh kosong');
    }

    const kpis: KpiInput[] = [];
    const seen = new Set<string>();
    for (const [index, raw] of rawList.entries()) {
      const item = (raw ?? {}) as Record<string, unknown>;
      const name = String(item.kpi_name ?? '').trim();
      const target = String(item.kpi_target ?? '').trim();
      const weight = Number(item.kpi_weight);
      const row = index + 1;

      if (!name) return validationError(`Nama KPI pada baris ${row} wajib diisi`);
      if (!isValidKpiTarget(target)) {
        return validationError(`Target KPI pada baris ${row} harus angka bulat 1–100 (standar 85)`);
      }
      if (!Number.isInteger(weight) || weight < 1 || weight > 100) {
        return validationError(`Bobot KPI pada baris ${row} harus angka bulat 1–100%`);
      }
      if (seen.has(keyOf(name))) return validationError(`Nama KPI pada baris ${row} duplikat`);
      seen.add(keyOf(name));
      kpis.push({ kpi_name: name, kpi_target: target, kpi_weight: weight });
    }

    const totalWeight = kpis.reduce((sum, kpi) => sum + kpi.kpi_weight, 0);
    if (totalWeight !== 100) {
      return validationError(`Total bobot KPI harus 100%. Saat ini: ${totalWeight}%`);
    }

    // Versi data yang dilihat pengguna (updated_at terbaru KPI aktif posisi ini). Opsional.
    const rawExpected = body?.expected_updated_at;
    let expectedUpdatedAt: string | null = null;
    if (rawExpected !== undefined && rawExpected !== null && rawExpected !== '') {
      if (typeof rawExpected !== 'string' || Number.isNaN(Date.parse(rawExpected))) {
        return validationError('Versi data KPI (expected_updated_at) tidak valid.');
      }
      expectedUpdatedAt = rawExpected;
    }

    const supabase = getSupabaseApiClient();
    const actor = await getActorEmail();

    // Simpan dalam satu transaksi lewat fungsi Postgres (lihat supabase/migrations/20261124_d1_kpi_replace_rpc.sql).
    const { data: rpcData, error: rpcError } = await supabase.rpc('d1_replace_position_kpis', {
      p_position_id: position_id,
      p_kpis: kpis,
      p_actor: actor,
      p_expected_updated_at: expectedUpdatedAt,
    });

    let logs: KpiLogEntry[];
    if (!rpcError) {
      const changes = ((rpcData as { changes?: RpcChange[] } | null)?.changes ?? []) as RpcChange[];
      logs = changes.map((change) => ({
        position_id,
        kpi_id: change.kpi_id,
        action: change.action,
        old_value: change.old_value ? snapshot(change.old_value) : null,
        new_value: change.new_value ? snapshot(change.new_value) : null,
      }));
    } else if (rpcError.code && MISSING_FUNCTION_CODES.has(rpcError.code)) {
      // Migrasi belum dijalankan: pakai cara lama (tanpa transaksi) supaya aplikasi tetap berjalan.
      console.warn('[D1 KPI] Fungsi d1_replace_position_kpis belum ada; memakai penyimpanan tanpa transaksi.');
      const legacy = await replaceWithoutTransaction(supabase, position_id, kpis, expectedUpdatedAt);
      if (legacy === 'conflict') return conflictError();
      logs = legacy;
    } else if (rpcError.code === 'P0409') {
      return conflictError();
    } else if (rpcError.code === 'P0404') {
      return notFoundPosition();
    } else if (rpcError.code === 'P0422') {
      // Pesan dari fungsi kita sendiri (Bahasa Indonesia, tanpa detail teknis).
      return validationError(rpcError.message);
    } else if (rpcError.code === '23505') {
      return validationError('Nama KPI tersebut sudah terdaftar untuk posisi ini. Gunakan nama KPI yang berbeda.', 409);
    } else if (rpcError.code === '23514' && rpcError.message.includes('kpi_name_check')) {
      return validationError('Nama KPI tidak memenuhi aturan database. Periksa kembali nama KPI yang diisi.');
    } else {
      throw rpcError;
    }

    const logWarning = await writeKpiLogs(supabase, logs, actor);

    return NextResponse.json({
      success: true,
      message: logs.length === 0 ? 'Tidak ada perubahan KPI' : 'Definisi KPI tersimpan',
      data: { changes: logs.length },
      warning: logWarning,
    });
  } catch (err: unknown) {
    return serverError(err);
  }
}

/** Waktu ubah terbaru KPI aktif (sama dengan cek versi di fungsi Postgres). */
function latestActiveUpdatedAt(rows: KpiRow[]) {
  let latest: number | null = null;
  for (const row of rows) {
    if (row.is_active === false) continue;
    const time = Date.parse(String(row.updated_at || row.created_at || ''));
    if (!Number.isNaN(time) && (latest === null || time > latest)) latest = time;
  }
  return latest;
}

/**
 * Cara lama (beberapa query terpisah, TANPA transaksi). Hanya dipakai bila fungsi
 * d1_replace_position_kpis belum dibuat di database. Cek versi di sini best effort (tanpa kunci baris).
 */
async function replaceWithoutTransaction(
  supabase: SupabaseClient,
  position_id: string,
  kpis: KpiInput[],
  expectedUpdatedAt: string | null
): Promise<KpiLogEntry[] | 'conflict'> {
  const { data: existingRows, error: existingError } = await supabase
    .from('d1_kpi_definitions')
    .select('id, kpi_name, kpi_target, kpi_weight, is_active, updated_at, created_at')
    .eq('position_id', position_id);
  if (existingError) throw existingError;

  const rows = (existingRows || []) as KpiRow[];
  if (expectedUpdatedAt && latestActiveUpdatedAt(rows) !== Date.parse(expectedUpdatedAt)) {
    return 'conflict';
  }

  const activeByKey = new Map<string, KpiRow>();
  const inactiveByKey = new Map<string, KpiRow>();
  for (const row of rows) {
    const map = row.is_active === false ? inactiveByKey : activeByKey;
    if (!map.has(keyOf(row.kpi_name))) map.set(keyOf(row.kpi_name), row);
  }

  const now = new Date().toISOString();
  const logs: KpiLogEntry[] = [];

  for (const kpi of kpis) {
    const key = keyOf(kpi.kpi_name);
    const active = activeByKey.get(key);
    const inactive = inactiveByKey.get(key);

    if (active) {
      activeByKey.delete(key);
      const before = snapshot(active);
      const changed =
        before.kpi_name !== kpi.kpi_name ||
        before.kpi_target !== kpi.kpi_target ||
        before.kpi_weight !== kpi.kpi_weight;
      if (!changed) continue;
      const { error } = await supabase
        .from('d1_kpi_definitions')
        .update({ ...kpi, updated_at: now })
        .eq('id', active.id);
      if (error) throw error;
      logs.push({ position_id, kpi_id: active.id, action: 'update', old_value: before, new_value: kpi });
    } else if (inactive) {
      const { error } = await supabase
        .from('d1_kpi_definitions')
        .update({ ...kpi, is_active: true, deleted_at: null, updated_at: now })
        .eq('id', inactive.id);
      if (error) throw error;
      logs.push({ position_id, kpi_id: inactive.id, action: 'restore', old_value: snapshot(inactive), new_value: kpi });
    } else {
      const { data, error } = await supabase
        .from('d1_kpi_definitions')
        .insert({ ...kpi, position_id, updated_at: now })
        .select('id')
        .single();
      if (error) throw error;
      logs.push({ position_id, kpi_id: data.id, action: 'create', old_value: null, new_value: kpi });
    }
  }

  // KPI aktif yang tidak ada lagi di daftar baru di-soft delete.
  for (const removed of activeByKey.values()) {
    const { error } = await supabase
      .from('d1_kpi_definitions')
      .update({ is_active: false, deleted_at: now, updated_at: now })
      .eq('id', removed.id);
    if (error) throw error;
    logs.push({ position_id, kpi_id: removed.id, action: 'delete', old_value: snapshot(removed), new_value: null });
  }

  return logs;
}

/** Soft delete semua KPI aktif satu posisi, dengan log. */
export async function DELETE(_request: Request, { params }: Context) {
  try {
    const denied = await requireD1Access('delete');
    if (denied) return denied;
    const { position_id } = await params;
    const supabase = getSupabaseApiClient();

    const { data: activeRows, error: lookupError } = await supabase
      .from('d1_kpi_definitions')
      .select('id, kpi_name, kpi_target, kpi_weight')
      .eq('position_id', position_id)
      .or('is_active.is.null,is_active.eq.true');
    if (lookupError) throw lookupError;

    const rows = activeRows || [];
    if (rows.length === 0) {
      return NextResponse.json(
        { success: false, error: { code: 'NOT_FOUND', message: 'Tidak ada KPI aktif untuk posisi ini' } },
        { status: 404 }
      );
    }

    const { error } = await supabase
      .from('d1_kpi_definitions')
      .update({ is_active: false, deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .in('id', rows.map((row) => row.id));
    if (error) throw error;

    const logWarning = await writeKpiLogs(
      supabase,
      rows.map((row) => ({
        position_id,
        kpi_id: row.id,
        action: 'delete' as const,
        old_value: snapshot(row),
        new_value: null,
      })),
      await getActorEmail()
    );

    return NextResponse.json({ success: true, message: 'Definisi KPI dinonaktifkan', warning: logWarning });
  } catch (err: unknown) {
    return serverError(err);
  }
}
