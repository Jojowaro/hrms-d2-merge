import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NEON_API_BASE, NEON_AUTH_COOKIE, NEON_PUBLIC_KEY } from "@/lib/neon/config";
import { neonServerFetch } from "@/lib/neon/server-fetch";

// Klien "Supabase" untuk Server Component / Route Handler, dijalankan langsung ke Neon (lib/neon).
export async function createClient() {
  const cookieStore = await cookies();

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
          // Cookie write is unavailable from Server Components, but valid in route handlers.
        }
      },
    },
  });
}
