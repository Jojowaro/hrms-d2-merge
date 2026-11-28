// Konfigurasi bersama lapisan Neon (aman diimpor dari browser maupun server).
//
// Kode D1/D2/D3 memakai supabase-js. supabase-js hanya memanggil HTTP API (PostgREST untuk tabel,
// GoTrue untuk login, Storage untuk file). API itu kini dilayani aplikasi ini sendiri di /api/neon,
// yang menjalankan query ke database Neon. URL di bawah adalah alamat "palsu" yang dikenali
// oleh fetch khusus (lib/neon/browser-fetch.ts dan lib/neon/server-fetch.ts).

export const NEON_API_BASE = "http://neon.local/api/neon";
export const NEON_API_PATH = "/api/neon";

/** Nama cookie sesi login (sama untuk browser & server). */
export const NEON_AUTH_COOKIE = "sb-neon-auth-token";

/** Kunci publik pengganti anon key Supabase (bukan rahasia). */
export const NEON_PUBLIC_KEY = "neon-public";

export function isNeonApiUrl(url: string) {
  return url.startsWith(NEON_API_BASE);
}
