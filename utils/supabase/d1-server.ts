// Klien server versi D1: menerima cookieStore secara eksplisit (sinkron). Query dijalankan ke Neon.
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NEON_API_BASE, NEON_AUTH_COOKIE, NEON_PUBLIC_KEY } from "@/lib/neon/config";
import { neonServerFetch } from "@/lib/neon/server-fetch";

export const createClient = (cookieStore: Awaited<ReturnType<typeof cookies>>) => {
  return createServerClient(NEON_API_BASE, NEON_PUBLIC_KEY, {
    cookieOptions: { name: NEON_AUTH_COOKIE },
    global: { fetch: neonServerFetch },
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Dipanggil dari Server Component: abaikan, proxy yang memperbarui sesi.
        }
      },
    },
  });
};
