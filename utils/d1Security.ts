import { NextResponse, type NextRequest } from "next/server";
import { findBadText } from "@/utils/d1TextGuard";

// Penguatan keamanan (kartu Planka "[Security & Infra] Penguatan Keamanan, Audit Log, & Rate Limiting").
// Dipanggil dari proxy.ts untuk setiap permintaan.

const API_PREFIX = "/api/d1";

/**
 * CSP halaman dengan nonce (panduan Next.js 16, guides/content-security-policy):
 *  - script: hanya script ber-nonce dari Next.js ('strict-dynamic'); tanpa 'unsafe-inline'.
 *  - style: 'unsafe-inline' karena komponen memakai atribut style={...} dan SweetAlert2 menyuntikkan CSS.
 *  - connect: Supabase (login & baca role langsung dari browser).
 */
export function buildPageCsp(nonce: string) {
  const isDev = process.env.NODE_ENV === "development";
  const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const supabaseWs = supabase.replace(/^https:/, "wss:");
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    // Gambar dari luar yang dipakai halaman login/register: latar (Unsplash) dan logo (Vercel Blob).
    "img-src 'self' blob: data: https://images.unsplash.com https://hebbkx1anhila5yf.public.blob.vercel-storage.com",
    // Web gabungan: CSP dokumen tetap berlaku saat pindah halaman tanpa reload, jadi fitur D3
    // (model biometrik & peta lokasi presensi) ikut diizinkan agar tidak terblokir setelah membuka halaman D1.
    "frame-src https://www.openstreetmap.org https://www.google.com",
    "font-src 'self' data:",
    `connect-src 'self' ${supabase} ${supabaseWs} https://vladmandic.github.io${isDev ? " ws: http://localhost:*" : ""}`.trim(),
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

export function createNonce() {
  return Buffer.from(crypto.randomUUID()).toString("base64");
}

/** Security headers OWASP. CSP ketat untuk API; halaman memakai CSP ber-nonce (pageCsp). */
export function applySecurityHeaders(response: NextResponse, pathname: string, pageCsp?: string) {
  const headers = response.headers;
  headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  // Web gabungan: kamera & lokasi tetap boleh untuk situs sendiri (presensi biometrik D3).
  headers.set("Permissions-Policy", "camera=(self), microphone=(), geolocation=(self)");
  if (pathname.startsWith("/api/")) {
    headers.set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    headers.set("Cache-Control", "no-store");
  } else if (pageCsp) {
    headers.set("Content-Security-Policy", pageCsp);
  }
  return response;
}

/**
 * CSRF: permintaan yang mengubah data (POST/PUT/PATCH/DELETE) ke API D1 harus berasal dari situs ini sendiri.
 * Browser selalu mengirim header Origin pada permintaan lintas situs, jadi Origin yang berbeda host ditolak (403).
 * Permintaan tanpa Origin/Sec-Fetch-Site (mis. Postman, curl) bukan jalur serangan CSRF karena tidak membawa cookie korban.
 */
export function checkCsrf(request: NextRequest): NextResponse | null {
  if (!request.nextUrl.pathname.startsWith(API_PREFIX)) return null;
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return null;

  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");

  let originHost: string | null = null;
  if (origin) {
    try {
      originHost = new URL(origin).host;
    } catch {
      originHost = "invalid";
    }
  }

  const crossSite = (originHost !== null && originHost !== host) || fetchSite === "cross-site";
  if (!crossSite) return null;

  return NextResponse.json(
    { success: false, error: { code: "CSRF_REJECTED", message: "Permintaan ditolak: asal permintaan tidak sah (CSRF)." } },
    { status: 403 }
  );
}

// Rate limiting: 100 permintaan per menit per klien (per server instance).
const WINDOW_MS = 60_000;
export const RATE_LIMIT = 100;
const hits = new Map<string, number[]>();

/**
 * Kunci rate limit = IP klien dari header yang diisi platform (Vercel menimpa x-real-ip / x-forwarded-for
 * dengan IP asli, jadi tidak bisa dipalsukan klien). Header buatan klien seperti Authorization / x-api-key
 * TIDAK dipakai lagi: sebelumnya header acak di setiap request memberi kuota baru (rate limit bisa di-bypass).
 * Catatan: penyimpanan masih in-memory per instance server; untuk batas global antar-instance perlu store
 * bersama (mis. Upstash Redis).
 */
function clientKey(request: NextRequest) {
  const realIp = request.headers.get("x-real-ip")?.trim();
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return `ip:${realIp || forwarded || "local"}`;
}

export function checkRateLimit(request: NextRequest): NextResponse | null {
  if (!request.nextUrl.pathname.startsWith(API_PREFIX)) return null;
  const now = Date.now();
  const key = clientKey(request);
  const recent = (hits.get(key) || []).filter((time) => now - time < WINDOW_MS);
  recent.push(now);
  hits.set(key, recent);

  // Bersihkan klien lama supaya memori tidak membengkak.
  if (hits.size > 5000) {
    for (const [k, times] of hits) if (now - times[times.length - 1] > WINDOW_MS) hits.delete(k);
  }

  if (recent.length <= RATE_LIMIT) return null;
  const retryAfter = Math.max(1, Math.ceil((WINDOW_MS - (now - recent[0])) / 1000));
  console.warn(`[D1 rate limit] ${key} melebihi ${RATE_LIMIT} permintaan/menit di ${request.nextUrl.pathname}`);
  return NextResponse.json(
    { success: false, error: { code: "RATE_LIMITED", message: `Terlalu banyak permintaan. Coba lagi dalam ${retryAfter} detik.` } },
    { status: 429, headers: { "Retry-After": String(retryAfter), "X-RateLimit-Limit": String(RATE_LIMIT) } }
  );
}

/**
 * Validasi teks semua isian D1: tolak zalgo, karakter tersembunyi, dan karakter kontrol
 * di setiap field JSON pada POST/PUT/PATCH ke /api/d1 (lihat utils/d1TextGuard.ts).
 */
export async function checkTextInput(request: NextRequest): Promise<NextResponse | null> {
  if (!request.nextUrl.pathname.startsWith(API_PREFIX)) return null;
  if (!["POST", "PUT", "PATCH"].includes(request.method)) return null;

  // Body kosong dibiarkan (route yang memvalidasi). Body berisi wajib JSON: sebelumnya Content-Type lain
  // (mis. text/plain) melewati pemeriksaan ini, padahal route tetap membaca body sebagai JSON.
  const raw = await request.clone().text();
  if (!raw.trim()) return null;
  if (!(request.headers.get("content-type") || "").toLowerCase().includes("application/json")) {
    return NextResponse.json(
      { success: false, error: { code: "UNSUPPORTED_MEDIA_TYPE", message: "Format data harus JSON (Content-Type: application/json)." } },
      { status: 415 }
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json(
      { success: false, error: { code: "VALIDATION_ERROR", message: "Format data tidak valid (JSON rusak)." } },
      { status: 400 }
    );
  }
  const problem = findBadText(body);
  if (!problem) return null;
  return NextResponse.json({ success: false, error: { code: "INVALID_TEXT", message: problem } }, { status: 400 });
}
