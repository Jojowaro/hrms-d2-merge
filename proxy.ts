import type { NextRequest } from "next/server";
import { updateSession } from "@/utils/supabase/middleware";
import { applySecurityHeaders, buildPageCsp, checkCsrf, checkRateLimit, checkTextInput, createNonce } from "@/utils/d1Security";

// Proxy gabungan D1 + D2 + D3.
// - Semua rute: sesi Supabase diperbarui & rute internal dilindungi (lihat utils/supabase/middleware.ts).
// - API D1 (/api/d1/*): rate limit, CSRF, dan filter teks aneh dari D1, plus security header API.
// - Halaman D1 (/manajemen-posisi-dan-kompetensi/*): CSP ber-nonce dari D1.
const D1_API_PREFIX = "/api/d1";
const D1_PAGE_PREFIX = "/manajemen-posisi-dan-kompetensi";

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  if (pathname === D1_API_PREFIX || pathname.startsWith(`${D1_API_PREFIX}/`)) {
    const blocked = checkRateLimit(request) ?? checkCsrf(request) ?? (await checkTextInput(request));
    if (blocked) return applySecurityHeaders(blocked, pathname);
    return applySecurityHeaders(await updateSession(request), pathname);
  }

  if (pathname === D1_PAGE_PREFIX || pathname.startsWith(`${D1_PAGE_PREFIX}/`)) {
    const nonce = createNonce();
    const csp = buildPageCsp(nonce);
    const response = await updateSession(request, { "x-nonce": nonce, "Content-Security-Policy": csp });
    return applySecurityHeaders(response, pathname, csp);
  }

  return updateSession(request);
}

export const config = {
  matcher: [
    // /api/neon (API database Neon) tidak perlu lewat proxy: auth-nya diperiksa di lib/neon/handler.ts.
    "/((?!_next/static|_next/image|favicon.ico|api/neon|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|css|js|map|txt)$).*)",
  ],
};
