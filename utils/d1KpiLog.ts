import type { SupabaseClient } from '@supabase/supabase-js';
import { writeActivityLogs, getActorEmail } from '@/utils/d1ActivityLog';

// Pembungkus log KPI di atas log aktivitas D1 (entity_type = 'kpi').
export { getActorEmail };

export type KpiLogAction = 'create' | 'update' | 'delete' | 'restore';

export type KpiSnapshot = {
  kpi_name: string;
  kpi_target: string;
  kpi_weight: number;
};

export type KpiLogEntry = {
  position_id: string;
  kpi_id: string | null;
  action: KpiLogAction;
  old_value: KpiSnapshot | null;
  new_value: KpiSnapshot | null;
};

export function snapshot(row: { kpi_name?: unknown; kpi_target?: unknown; kpi_weight?: unknown }): KpiSnapshot {
  return {
    kpi_name: String(row.kpi_name ?? ''),
    kpi_target: String(row.kpi_target ?? ''),
    kpi_weight: Number(row.kpi_weight ?? 0),
  };
}

const ACTION_TEXT: Record<KpiLogAction, string> = {
  create: 'KPI ditambahkan',
  update: 'KPI diubah',
  delete: 'KPI dinonaktifkan',
  restore: 'KPI diaktifkan kembali',
};

export function writeKpiLogs(supabase: SupabaseClient, entries: KpiLogEntry[], actor: string | null) {
  return writeActivityLogs(
    supabase,
    entries.map((entry) => ({
      entity_type: 'kpi' as const,
      entity_id: entry.kpi_id,
      position_id: entry.position_id,
      action: entry.action,
      summary: `${ACTION_TEXT[entry.action]}: ${(entry.new_value ?? entry.old_value)?.kpi_name ?? '-'}`,
      old_value: entry.old_value,
      new_value: entry.new_value,
    })),
    actor
  );
}
