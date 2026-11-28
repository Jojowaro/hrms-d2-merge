import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/d1-server';
import { accessFromAppRole, canDo, type D1Access, type D1Action } from '@/utils/d1AccessRules';

/** Role D1 untuk user yang login, dibaca dari b2_register.app_role. Tanpa sesi = readonly. */
export async function getD1Access(): Promise<{ access: D1Access; email: string | null }> {
  try {
    const cookieStore = await cookies();
    const supabase = createClient(cookieStore);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { access: 'readonly', email: null };

    // Web gabungan: role dari b2_register (sumber role bersama D1–D4), bukan d3_user_access yang tidak disinkronkan di Neon.
    const { data, error } = await supabase
      .from('b2_register')
      .select('app_role')
      .eq('auth_user_id', user.id)
      .eq('is_active', true)
      .maybeSingle();
    if (error) {
      console.error('Gagal membaca role D1', { code: error.code, message: error.message });
      return { access: 'readonly', email: user.email ?? null };
    }
    return { access: accessFromAppRole(data?.app_role), email: user.email ?? null };
  } catch {
    return { access: 'readonly', email: null };
  }
}

/**
 * Tolak permintaan bila role tidak cukup. Pakai di awal handler POST/PUT/PATCH/DELETE:
 *   const denied = await requireD1Access('edit'); if (denied) return denied;
 */
export async function requireD1Access(action: D1Action): Promise<NextResponse | null> {
  const { access, email } = await getD1Access();
  if (canDo(access, action)) return null;

  if (!email) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message:
            action === 'view_gap'
              ? 'Analisis Kesenjangan butuh login akun Supabase dengan role HR atau Manager.'
              : action === 'view_logs'
                ? 'Log aktivitas dan riwayat perubahan butuh login akun Supabase dengan role HR atau Manager.'
                : 'Mode baca saja. Login dengan akun Supabase (role HR atau Manager) untuk mengubah data D1.',
        },
      },
      { status: 401 }
    );
  }
  return NextResponse.json(
    {
      success: false,
      error: {
        code: 'FORBIDDEN',
        message:
          action === 'delete'
            ? 'Hanya role Manager yang boleh menghapus atau memulihkan data D1.'
            : action === 'view_gap'
              ? 'Akses ditolak: Analisis Kesenjangan hanya untuk HR Manager dan Admin (role HR atau Manager).'
              : action === 'view_logs'
                ? 'Akses ditolak: log aktivitas dan riwayat perubahan hanya untuk role HR atau Manager.'
                : 'Role akun ini hanya boleh melihat data D1. Perubahan butuh role HR atau Manager.',
      },
    },
    { status: 403 }
  );
}
