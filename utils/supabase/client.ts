import { createBrowserClient } from "@supabase/ssr";
import { NEON_API_BASE, NEON_API_PATH, NEON_AUTH_COOKIE, NEON_PUBLIC_KEY } from "@/lib/neon/config";

// Klien "Supabase" untuk browser. Semua query/login kini dilayani /api/neon (database Neon),
// jadi kode D1/D2/D3 yang memakai supabase.from(...), .rpc(...), .auth, .storage tidak perlu diubah.
export function createClient() {
  // Pakai origin asli supaya signed URL file (storage) bisa langsung dibuka browser.
  const url = typeof window === "undefined" ? NEON_API_BASE : `${window.location.origin}${NEON_API_PATH}`;
  return createBrowserClient(url, NEON_PUBLIC_KEY, { cookieOptions: { name: NEON_AUTH_COOKIE } });
}
