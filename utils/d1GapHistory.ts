import type { SupabaseClient } from '@supabase/supabase-js';
import type { GapItem } from '@/types/gap';

// Snapshot Matriks Gap Analysis ke d1_gap_analysis_history (satu baris per karyawan per bulan),
// lalu hapus snapshot yang lebih tua dari 24 bulan (retensi minimal 24 bulan).
export const GAP_HISTORY_RETENTION_MONTHS = 24;

function monthStart(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)).toISOString().slice(0, 10);
}

export async function saveGapSnapshot(supabase: SupabaseClient, items: GapItem[]): Promise<string | null> {
  if (items.length === 0) return null;
  const now = new Date();
  const period = monthStart(now);
  const rows = items.map((item) => ({
    period,
    employee_ref: item.employee_id,
    employee_name: item.employee_name,
    is_dummy: Boolean(item.is_dummy),
    position_id: item.position_id,
    position_name: item.position_name,
    department: item.department,
    kpi_target: item.kpi_target,
    kpi_score: item.kpi_score,
    gap: item.gap,
    status: item.status,
    captured_at: now.toISOString(),
  }));

  const { error } = await supabase
    .from('d1_gap_analysis_history')
    .upsert(rows, { onConflict: 'period,employee_ref,is_dummy' });
  if (error) {
    if (error.code === 'PGRST205' || error.code === '42P01') {
      return 'Riwayat snapshot Gap belum aktif: jalankan migrasi 20261117_d1_gap_analysis_history.sql.';
    }
    console.error('Gagal menyimpan snapshot gap', { code: error.code, message: error.message });
    return null;
  }

  const cutoff = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - GAP_HISTORY_RETENTION_MONTHS, 1));
  const { error: purgeError } = await supabase
    .from('d1_gap_analysis_history')
    .delete()
    .lt('period', monthStart(cutoff));
  if (purgeError) console.error('Gagal membersihkan snapshot gap lama', { code: purgeError.code, message: purgeError.message });
  return null;
}
