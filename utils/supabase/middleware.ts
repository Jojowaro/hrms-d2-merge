import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { NEON_API_BASE, NEON_AUTH_COOKIE, NEON_PUBLIC_KEY } from "@/lib/neon/config";
import { getPrisma } from "@/lib/neon/prisma";
import { neonServerFetch } from "@/lib/neon/server-fetch";
import { isHrOrManager, isStaffOnlyApi, isStaffOnlyPage } from "@/lib/access-rules";

// Rute internal yang wajib login (gabungan D1 + D2 + D3).
// Rute publik D2 (/jobs, /registration-form) sengaja tidak dimasukkan.
const protectedPathPrefixes = [
  // D1 - Manajemen Posisi & Kompetensi
  "/manajemen-posisi-dan-kompetensi",
  // D2 - Recruitment Pipeline
  "/kanban",
  "/fit-proper",
  "/job-openings",
  "/recruitment/job-openings",
  "/squad-d2/src/app/kanban",
  "/squad-d2/src/app/fit-proper",
  "/squad-d2/src/app/job-openings",
  // D4 - Performance & Training
  "/dashboard",
  "/performance",
  "/kpi",
  "/daily-kpi",
  "/competency",
  "/development",
  "/training",
  "/profile",
  // D3 - Employee Management
  "/employees",
  "/employee-profile",
  "/biometric-enrollment",
  "/face-biometric-attendance",
  "/attendance",
  "/attendance-productivity",
  "/employee-report-ticket",
  "/feedback-reward",
];

function isProtectedPath(pathname: string) {
  // "/" = landing page setelah login (dicek persis, bukan sebagai prefix).
  if (pathname === "/") return true;
  return protectedPathPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

// extraRequestHeaders: header tambahan untuk render halaman (mis. nonce CSP D1 dari proxy.ts).
export async function updateSession(request: NextRequest, extraRequestHeaders: Record<string, string> = {}) {
  const forwardHeaders = () => {
    const headers = new Headers(request.headers);
    for (const [key, value] of Object.entries(extraRequestHeaders)) headers.set(key, value);
    return headers;
  };

  let supabaseResponse = NextResponse.next({
    request: {
      headers: forwardHeaders(),
    },
  });

  // Sesi login & query dijalankan langsung ke Neon (lib/neon), bukan ke Supabase.
  const supabase = createServerClient(
    NEON_API_BASE,
    NEON_PUBLIC_KEY,
    {
      cookieOptions: { name: NEON_AUTH_COOKIE },
      global: { fetch: neonServerFetch },
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            void options;
            request.cookies.set(name, value);
          })
          supabaseResponse = NextResponse.next({
            request: { headers: forwardHeaders() },
          })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    },
  );

  // getUser validates the access token and refreshes the response cookies when
  // needed. Do not use getSession here because it does not validate the token.
  const { data: { user } } = await supabase.auth.getUser();
  const { pathname } = request.nextUrl;

  const redirectToLogin = (reason?: string) => {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = reason ? `?reason=${reason}` : "";
    const response = NextResponse.redirect(loginUrl);

    // Keep cookies refreshed or cleared by the SSR Supabase adapter when the
    // redirect response replaces the in-progress response.
    supabaseResponse.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
    return response;
  };

  const protectedPath = isProtectedPath(pathname);
  const staffOnlyApi = isStaffOnlyApi(pathname);
  const staffOnlyPage = isStaffOnlyPage(pathname);

  if (protectedPath && !user) {
    return redirectToLogin();
  }

  if ((staffOnlyApi || staffOnlyPage) && !user) {
    if (staffOnlyApi) return NextResponse.json({ success: false, message: "Login diperlukan." }, { status: 401 });
    return redirectToLogin();
  }

  // Jalankan cek idle session dan cek role HR/Manager secara paralel (Prisma langsung tanpa PostgREST/loadSchema)
  // untuk memangkas round-trip serial sebelum halaman mulai dirender (LCP).
  if (user && (protectedPath || staffOnlyApi || staffOnlyPage)) {
    const [idleResult, account] = await Promise.all([
      protectedPath ? supabase.rpc("d3_get_idle_session_status") : Promise.resolve(null),
      staffOnlyApi || staffOnlyPage
        ? getPrisma().b2_register.findFirst({
            where: { auth_user_id: user.id, is_active: true },
            select: { app_role: true },
          }).catch(() => null)
        : Promise.resolve(null),
    ]);

    if (idleResult) {
      const idleSession = Array.isArray(idleResult.data) ? idleResult.data[0] as { status?: string } | undefined : undefined;

      // Do not evict a valid user during a transient API failure. A concrete
      // non-ACTIVE status is enforced server-side on every protected route.
      if (!idleResult.error && idleSession?.status && idleSession.status !== "ACTIVE") {
        await supabase.auth.signOut({ scope: "local" });
        const reason = idleSession.status === "LOCATION_UNMAPPED"
          ? "location"
          : idleSession.status === "PROFILE_UNAVAILABLE"
            ? "profile"
            : "idle";
        return redirectToLogin(reason);
      }
    }

    // Aturan role (lib/access-rules.ts): D1, D2, dan Presensi & Produktivitas D3 hanya untuk HR & Manager.
    if ((staffOnlyApi || staffOnlyPage) && !isHrOrManager(account?.app_role as string | undefined)) {
      if (staffOnlyApi) return NextResponse.json({ success: false, message: "Fitur ini hanya untuk HR atau Manager." }, { status: 403 });
      const landingUrl = request.nextUrl.clone();
      landingUrl.pathname = "/";
      landingUrl.search = "?akses=ditolak";
      const response = NextResponse.redirect(landingUrl);
      supabaseResponse.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
      return response;
    }
  }

  if (user && (pathname === "/login" || pathname === "/register")) {
    const appUrl = request.nextUrl.clone();
    appUrl.pathname = "/"; // sudah login -> landing page
    appUrl.search = "";
    return NextResponse.redirect(appUrl);
  }

  return supabaseResponse;
}
