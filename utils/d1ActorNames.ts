import type { SupabaseClient } from '@supabase/supabase-js';

// Log D1 menyimpan email pengubah (changed_by). Untuk tampilan, email diganti nama:
// nama lengkap dari b2_register bila ada, kalau tidak dari bagian sebelum "@" (mis. "manajemen" -> "Manajemen").
// Nilai yang bukan email (mis. "SQL integrasi D4") dibiarkan apa adanya.

function nameFromEmail(email: string) {
  const local = email.split('@')[0] || email;
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export async function withActorNames<T extends { changed_by: string | null }>(
  supabase: SupabaseClient,
  rows: T[]
): Promise<(T & { changed_by_name: string | null })[]> {
  const emails = [...new Set(rows.map((row) => row.changed_by).filter((value): value is string => !!value && value.includes('@')))];
  const names = new Map<string, string>();

  if (emails.length > 0) {
    // Hanya kolom email dan full_name yang dibaca.
    const { data } = await supabase.from('b2_register').select('email, full_name').in('email', emails);
    for (const row of (data || []) as { email: string | null; full_name: string | null }[]) {
      if (row.email && row.full_name?.trim()) names.set(row.email.toLowerCase(), row.full_name.trim());
    }
  }

  return rows.map((row) => {
    const actor = row.changed_by;
    if (!actor) return { ...row, changed_by_name: null };
    if (!actor.includes('@')) return { ...row, changed_by_name: actor };
    return { ...row, changed_by_name: names.get(actor.toLowerCase()) ?? nameFromEmail(actor) };
  });
}
