import type { SupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/d1-server';

// Log aktivitas D1: setiap perubahan data (KPI, posisi, departemen, sertifikasi, kompetensi)
// dicatat ke tabel d1_activity_logs. Permintaan MID (B1) dan aturan bersama "log activity".

export type D1EntityType = 'kpi' | 'position' | 'department' | 'certification' | 'competency' | 'requirement' | 'report';
export type D1Action = 'create' | 'update' | 'delete' | 'restore';
type JsonRecord = Record<string, unknown>;

export type ActivityEntry = {
  entity_type: D1EntityType;
  entity_id: string | null;
  position_id: string | null;
  action: D1Action;
  summary: string;
  old_value: JsonRecord | null;
  new_value: JsonRecord | null;
};

export const LOG_WARNING = 'Perubahan tersimpan, tetapi log aktivitas gagal dicatat.';

/** Email user Supabase yang login, atau null bila belum login (mis. akun demo). */
export async function getActorEmail(): Promise<string | null> {
  try {
    const cookieStore = await cookies();
    const { data } = await createClient(cookieStore).auth.getUser();
    return data.user?.email ?? null;
  } catch {
    return null;
  }
}

/** Ambil hanya field yang berubah supaya log ringkas. */
export function diffFields(before: JsonRecord, after: JsonRecord, fields: string[]) {
  const oldValue: JsonRecord = {};
  const newValue: JsonRecord = {};
  for (const field of fields) {
    if (!(field in after)) continue;
    const a = before[field] ?? null;
    const b = after[field] ?? null;
    if (JSON.stringify(a) !== JSON.stringify(b)) {
      oldValue[field] = a;
      newValue[field] = b;
    }
  }
  return Object.keys(newValue).length > 0 ? { oldValue, newValue } : null;
}

/**
 * Menyimpan log. Tidak menggagalkan operasi utama bila gagal (mis. migrasi belum dijalankan);
 * kegagalan dikembalikan sebagai pesan peringatan untuk respons API.
 */
export async function writeActivityLogs(
  supabase: SupabaseClient,
  entries: ActivityEntry[],
  actor?: string | null
): Promise<string | null> {
  if (entries.length === 0) return null;
  const changedBy = actor === undefined ? await getActorEmail() : actor;
  const { error } = await supabase
    .from('d1_activity_logs')
    .insert(entries.map((entry) => ({ ...entry, changed_by: changedBy })));
  if (error) {
    console.error('Gagal menulis log aktivitas D1', { code: error.code, message: error.message });
    return LOG_WARNING;
  }
  return null;
}

export function logActivity(supabase: SupabaseClient, entry: ActivityEntry) {
  return writeActivityLogs(supabase, [entry]);
}
