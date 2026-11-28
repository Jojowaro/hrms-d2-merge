import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { NEON_API_BASE } from '@/lib/neon/config';
import { neonServerFetch } from '@/lib/neon/server-fetch';

// Klien untuk API route D1 (hanya di server). Memakai kunci server (SUPABASE_SERVICE_ROLE_KEY di .env.local)
// sehingga boleh menulis data D1; query dijalankan langsung ke Neon (lib/neon).
export function getSupabaseApiClient() {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!serviceKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY belum diisi di .env.local (kunci server untuk API D1).');
  }
  return createClient(NEON_API_BASE, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: neonServerFetch },
  });
}
