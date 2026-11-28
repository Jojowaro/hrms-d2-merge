// Kategori requirement posisi. Dipakai D1 untuk mendefinisikan dan D2 sebagai checklist kandidat.
export const REQUIREMENT_CATEGORIES = [
  "Pendidikan",
  "Pengalaman",
  "Keahlian",
  "Lisensi & Dokumen",
  "Kondisi Kerja",
  "Khusus Peminta",
] as const;

export type RequirementCategory = (typeof REQUIREMENT_CATEGORIES)[number];

export function isRequirementCategory(value: unknown): value is RequirementCategory {
  return typeof value === "string" && (REQUIREMENT_CATEGORIES as readonly string[]).includes(value);
}

export interface PositionRequirement {
  id: string;
  position_id: string;
  category: RequirementCategory;
  requirement: string;
  is_mandatory: boolean;
  requested_by: string | null;
  sort_order: number;
}

/** Requirement aktif lain di posisi yang sama dengan isi yang sama (tanpa membedakan huruf besar/kecil). */
export async function findDuplicateRequirement(
  supabase: import('@supabase/supabase-js').SupabaseClient,
  positionId: string,
  text: string,
  excludeId?: string
) {
  const escaped = text.trim().replace(/[\\%_]/g, (char) => `\\${char}`);
  let query = supabase
    .from('d1_position_requirements')
    .select('id, category')
    .eq('position_id', positionId)
    .is('deleted_at', null)
    .ilike('requirement', escaped)
    .limit(1);
  if (excludeId) query = query.neq('id', excludeId);
  const { data, error } = await query;
  if (error) throw error;
  return (data || [])[0] as { id: string; category: string } | undefined;
}

export const duplicateRequirementMessage = (text: string, category: string) =>
  `Requirement "${text.trim()}" sudah ada di posisi ini (kategori ${category}).`;
