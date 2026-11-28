import type { SupabaseClient } from '@supabase/supabase-js';
import { canReportTo, isPositionLevel, POSITION_LEVELS } from '@/utils/positionLevel';

type HierarchyInput = {
  positionId: string | null;
  level: string | null | undefined;
  reportsTo: string | null | undefined;
  /** true bila level posisi ini sedang diubah: bawahan langsung harus tetap berlevel lebih rendah. */
  levelChanged?: boolean;
};

/** Batas langkah saat menelusuri rantai atasan, supaya data lama yang sudah melingkar tidak membuat loop tanpa akhir. */
const MAX_CHAIN_STEPS = 50;

export const SUBORDINATE_LEVEL_ERROR =
  'Level jabatan tidak bisa diubah: ada bawahan langsung yang levelnya tidak lebih rendah dari level baru. Ubah dulu level atau atasan bawahan tersebut.';
export const CIRCULAR_HIERARCHY_ERROR =
  'Hierarki melingkar: atasan yang dipilih adalah bawahan (langsung atau tidak langsung) dari posisi ini. Pilih atasan lain.';
export const CHAIN_TOO_LONG_ERROR =
  'Rantai atasan terlalu panjang atau sudah melingkar. Periksa data atasan langsung pada posisi-posisi di atasnya.';

/**
 * Nama departemen aktif (belum di-soft delete) untuk id tertentu, atau null bila tidak ada.
 * Kolom lama d1_job_positions.departemen (teks, NOT NULL) harus selalu diisi sama dengan nama ini.
 */
export async function getActiveDepartmentName(supabase: SupabaseClient, departmentId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('d1_departments')
    .select('nama_departemen')
    .eq('id', departmentId)
    .is('deleted_at', null)
    .maybeSingle();
  if (error) throw error;
  return data?.nama_departemen ?? null;
}

/** Validasi level jabatan dan atasan langsung. Mengembalikan pesan error, atau null bila valid. */
export async function validateHierarchy(supabase: SupabaseClient, input: HierarchyInput): Promise<string | null> {
  const { positionId, level, reportsTo, levelChanged } = input;

  if (level !== undefined && level !== null && !isPositionLevel(level)) {
    return `Level jabatan tidak valid. Pilihan: ${POSITION_LEVELS.join(', ')}`;
  }

  // Level berubah: setiap bawahan langsung (yang belum Deleted) harus tetap berlevel lebih rendah.
  // Level kosong pada data lama tidak bisa dibandingkan, jadi dilewati di sini; pengecekan siklus di bawah tetap jalan.
  if (positionId && levelChanged) {
    const { data: subordinates, error: subordinatesError } = await supabase
      .from('d1_job_positions')
      .select('id, level_jabatan')
      .eq('reports_to_position_id', positionId)
      .neq('status_posisi', 'Deleted');
    if (subordinatesError) throw subordinatesError;
    if ((subordinates || []).some((sub) => !canReportTo(sub.level_jabatan, level))) {
      return SUBORDINATE_LEVEL_ERROR;
    }
  }

  if (!reportsTo) return null;
  if (positionId && reportsTo === positionId) return 'Posisi tidak bisa menjadi atasan dirinya sendiri';

  const { data: manager, error } = await supabase
    .from('d1_job_positions')
    .select('id, nama_posisi, status_posisi, level_jabatan, reports_to_position_id')
    .eq('id', reportsTo)
    .maybeSingle();
  if (error) throw error;
  if (!manager) return 'Posisi atasan tidak ditemukan';
  if (manager.status_posisi === 'Deleted') return 'Posisi atasan sudah berstatus Deleted';
  if (!canReportTo(level, manager.level_jabatan)) {
    return `Atasan harus berlevel lebih tinggi. "${manager.nama_posisi}" berlevel ${manager.level_jabatan}, posisi ini ${level}.`;
  }

  // Cegah siklus: telusuri rantai atasan mulai dari atasan baru. Bila sampai ke posisi ini, hierarki akan melingkar.
  // Pengecekan ini tidak bergantung pada level, jadi level kosong (data lama) tidak bisa melewatinya.
  if (positionId) {
    const visited = new Set<string>([manager.id]);
    let nextId: string | null = manager.reports_to_position_id ?? null;
    for (let step = 0; nextId; step++) {
      if (nextId === positionId) return CIRCULAR_HIERARCHY_ERROR;
      if (visited.has(nextId) || step >= MAX_CHAIN_STEPS) return CHAIN_TOO_LONG_ERROR;
      visited.add(nextId);
      const { data: ancestor, error: ancestorError } = await supabase
        .from('d1_job_positions')
        .select('reports_to_position_id')
        .eq('id', nextId)
        .maybeSingle();
      if (ancestorError) throw ancestorError;
      nextId = ancestor?.reports_to_position_id ?? null;
    }
  }
  return null;
}
