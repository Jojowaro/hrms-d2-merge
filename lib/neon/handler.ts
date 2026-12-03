// Dispatcher API Neon: melayani path yang biasa dipanggil supabase-js.
//   /rest/v1/<tabel>       -> PostgREST (lib/neon/postgrest.ts)
//   /rest/v1/rpc/<fungsi>  -> RPC
//   /auth/v1/...           -> login (lib/neon/auth.ts)
//   /storage/v1/...        -> file (lib/neon/storage.ts)
// Dipanggil dari route app/api/neon/[...path] (browser) dan langsung di proses server (lib/neon/server-fetch.ts).
import { randomUUID } from "node:crypto";
import { getPool, withTransaction, type RequestClaims } from "@/lib/neon/db";
import { withPrismaTransaction, type NeonTableQuery } from "@/lib/neon/prisma";
import { isStaffOnlyTable } from "@/lib/access-rules";
import { NEON_API_PATH, NEON_PUBLIC_KEY } from "@/lib/neon/config";
import { executeRpc, executeTableRequest, PostgrestError, type Access, type PostgrestResult } from "@/lib/neon/postgrest";
import { AuthError, readAccessToken, refreshSession, signInWithPassword, signUp, updatePassword, userFromClaims, type AccessClaims } from "@/lib/neon/auth";
import { createSignedPath, getObject, putObject, removeObjects, resolveObjectPath, verifySignedPath } from "@/lib/neon/storage";
import { getSchema } from "@/lib/neon/schema";

type ResolvedAccess = Access & { claims?: AccessClaims };

const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };

function json(status: number, body: unknown, extra: Record<string, string> = {}) {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...extra } });
}

function bearerToken(headers: Headers) {
  return headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ?? "";
}

function resolveAccess(headers: Headers): ResolvedAccess {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bearer = bearerToken(headers);
  const apikey = headers.get("apikey") ?? "";
  if (serviceKey && (bearer === serviceKey || apikey === serviceKey)) return { role: "service_role" };
  if (bearer && bearer !== NEON_PUBLIC_KEY) {
    const claims = readAccessToken(bearer);
    if (!claims) throw new PostgrestError(401, "PGRST301", "JWT expired or invalid", null, "Silakan login ulang.");
    // Role dari token (ditandatangani AUTH_SECRET, diperbarui tiap refresh token ~1 jam).
    const appRole = typeof claims.user_metadata?.role === "string" ? claims.user_metadata.role : undefined;
    return { role: "authenticated", userId: claims.sub, appRole, claims };
  }
  return { role: "anon" };
}

function claimsFor(access: ResolvedAccess): RequestClaims {
  return {
    role: access.role,
    sub: access.userId,
    session_id: access.claims?.session_id,
    email: access.claims?.email,
  };
}

async function readJsonBody(request: Request): Promise<unknown> {
  const text = await request.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    throw new PostgrestError(400, "PGRST102", "Empty or invalid json");
  }
}

function postgrestResponse(result: PostgrestResult) {
  const headers: Record<string, string> = {};
  if (result.contentRange) headers["Content-Range"] = result.contentRange;
  if (result.empty) return new Response(null, { status: result.status, headers: { "Cache-Control": "no-store", ...headers } });
  return json(result.status, result.body, headers);
}

function databaseError(error: unknown) {
  if (error instanceof PostgrestError) {
    return json(error.status, { code: error.code, message: error.message, details: error.details, hint: error.hint });
  }
  const pgError = error as { code?: string; message?: string; detail?: string; hint?: string };
  if (pgError?.code && /^[0-9A-Z]{5}$/.test(pgError.code)) {
    const status =
      pgError.code === "23505" || pgError.code === "23503" ? 409 :
      pgError.code === "42501" ? 403 :
      pgError.code === "42P01" || pgError.code === "42883" ? 404 :
      pgError.code === "P0002" ? 404 :
      400;
    return json(status, { code: pgError.code, message: pgError.message ?? "Database error", details: pgError.detail ?? null, hint: pgError.hint ?? null });
  }
  console.error("[neon] request gagal:", error);
  return json(503, { code: "PGRST000", message: "Database Neon tidak dapat dihubungi", details: String(pgError?.message ?? error), hint: null });
}

// ----------------------------------------------------------------------------
// REST
// ----------------------------------------------------------------------------

async function handleRest(request: Request, url: URL, rest: string[]) {
  try {
    const access = resolveAccess(request.headers);
    // Tabel/RPC khusus HR & Manager (D1, D2): role dibaca segar dari b2_register, bukan dari token (token baru
    // diperbarui ~1 jam), supaya perubahan role langsung berlaku tanpa login ulang.
    const target = rest[0] === "rpc" ? rest[1] ?? "" : decodeURIComponent(rest[0] ?? "");
    if (access.role === "authenticated" && access.userId && isStaffOnlyTable(target)) {
      const fresh = await getPool().query<{ app_role: string }>(
        "select app_role::text as app_role from public.b2_register where auth_user_id = $1 and coalesce(is_active, true) limit 1",
        [access.userId],
      );
      access.appRole = fresh.rows[0]?.app_role;
    }
    const txOptions = { rollback: /tx=rollback/.test(request.headers.get("prefer") ?? "") };
    if (rest[0] === "rpc" && rest[1]) {
      const args = (request.method === "GET" || request.method === "HEAD"
        ? Object.fromEntries(url.searchParams.entries())
        : ((await readJsonBody(request)) ?? {})) as Record<string, unknown>;
      const result = await withPrismaTransaction(claimsFor(access), (client) => executeRpc(client, access, rest[1], args, request.headers), txOptions);
      return postgrestResponse(result);
    }
    if (rest.length !== 1) return json(404, { code: "PGRST125", message: "Invalid path specified in request URL", details: null, hint: null });
    const body = ["POST", "PATCH", "PUT"].includes(request.method) ? await readJsonBody(request) : null;
    // Skema dimuat sebelum transaksi supaya tidak butuh koneksi kedua saat koneksi transaksi sedang dipegang.
    const schema = await getSchema();
    const execute = (client: NeonTableQuery) => executeTableRequest(client, access, {
      method: request.method,
      table: target,
      params: url.searchParams,
      headers: request.headers,
      body,
    }, schema);
    const result = await withPrismaTransaction(claimsFor(access), execute, txOptions);
    return postgrestResponse(result);
  } catch (error) {
    return databaseError(error);
  }
}

// ----------------------------------------------------------------------------
// AUTH
// ----------------------------------------------------------------------------

function authError(status: number, code: string, message: string) {
  return json(status, { code, error_code: code, msg: message, message });
}

async function handleAuth(request: Request, url: URL, rest: string[]) {
  const endpoint = rest[0];
  try {
    if (endpoint === "token" && request.method === "POST") {
      const grantType = url.searchParams.get("grant_type");
      const body = ((await readJsonBody(request)) ?? {}) as Record<string, string>;
      if (grantType === "password") {
        const session = await withTransaction({ role: "anon" }, (client) => signInWithPassword(client, body.email, body.password));
        return json(200, session);
      }
      if (grantType === "refresh_token") {
        const session = await withTransaction({ role: "anon" }, (client) => refreshSession(client, body.refresh_token));
        return json(200, session);
      }
      return authError(400, "unsupported_grant_type", `Grant type ${grantType} belum didukung`);
    }

    if (endpoint === "user") {
      const claims = readAccessToken(bearerToken(request.headers));
      if (!claims) return authError(401, "bad_jwt", "invalid JWT: unable to parse or verify signature, token is expired");
      if (request.method === "GET") return json(200, userFromClaims(claims));
      if (request.method === "PUT") {
        const body = ((await readJsonBody(request)) ?? {}) as { password?: string; current_password?: string; email?: string; data?: unknown };
        if (!body.password || body.email || body.data) return authError(400, "not_supported", "Versi Neon hanya mendukung ganti password.");
        const user = await withTransaction({ role: "authenticated", sub: claims.sub }, (client) =>
          updatePassword(client, claims.sub, body.current_password ?? "", body.password ?? ""),
        );
        return json(200, user);
      }
      return authError(400, "not_supported", "Ubah akun belum didukung pada versi Neon");
    }

    if (endpoint === "logout") return new Response(null, { status: 204 });

    if (endpoint === "signup" && request.method === "POST") {
      const body = ((await readJsonBody(request)) ?? {}) as { email?: string; password?: string; data?: Record<string, unknown> };
      const user = await withTransaction({ role: "anon" }, (client) => signUp(client, body.email ?? "", body.password ?? "", body.data ?? {}));
      return json(200, user);
    }

    if (endpoint === "settings") {
      return json(200, { external: { email: true }, disable_signup: false, mailer_autoconfirm: true, phone_autoconfirm: false });
    }

    return authError(400, "not_supported", `Endpoint auth "${endpoint}" belum didukung pada versi Neon`);
  } catch (error) {
    if (error instanceof AuthError) return authError(error.status, error.code, error.message);
    if (error instanceof PostgrestError) return authError(error.status, error.code, error.message);
    console.error("[neon] auth gagal:", error);
    return authError(500, "unexpected_failure", "Login belum dapat diproses. Periksa koneksi database.");
  }
}

// ----------------------------------------------------------------------------
// STORAGE
// ----------------------------------------------------------------------------

function storageError(status: number, error: string, message: string) {
  return json(status, { statusCode: String(status), error, message });
}

async function readUpload(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    for (const value of form.values()) {
      if (typeof value !== "string") return { data: await value.arrayBuffer(), contentType: value.type || "application/octet-stream" };
    }
    throw new Error("File tidak ditemukan di form upload");
  }
  return { data: await request.arrayBuffer(), contentType: contentType || "application/octet-stream" };
}

function fileResponse(file: { data: Buffer; contentType: string }) {
  return new Response(new Uint8Array(file.data), { status: 200, headers: { "Content-Type": file.contentType, "Cache-Control": "private, max-age=60" } });
}

const PRIVATE_D3_BUCKETS = new Set(["d3-biometric-face-samples", "d3-ticket-attachments"]);

async function authorizeD3Object(access: ResolvedAccess, bucket: string, objectPath: string, operation: "read" | "write" | "delete") {
  if (!PRIVATE_D3_BUCKETS.has(bucket) || access.role === "service_role") return;
  const { key } = resolveObjectPath(bucket, objectPath);
  const [owner, ticketId] = key.split("/");
  if (!access.userId) throw new PostgrestError(403, "forbidden", "Akses file ditolak");

  const active = await getPool().query("select 1 from public.b2_register where auth_user_id = $1 and is_active = true limit 1", [access.userId]);
  if (!active.rowCount) throw new PostgrestError(403, "forbidden", "Akses file ditolak");
  if (bucket === "d3-biometric-face-samples") {
    if (owner !== access.userId) throw new PostgrestError(403, "forbidden", "Akses file ditolak");
    return;
  }
  if (operation === "delete" || (operation === "write" && owner !== access.userId)) {
    throw new PostgrestError(403, "forbidden", "Akses file ditolak");
  }

  const schema = await getSchema();
  const params = new URLSearchParams({ select: "id", storage_path: `eq.${key}`, limit: "1" });
  if (operation === "write") {
    const own = await getPool().query<{ employee_id: string }>(
      "select source.employee_id from public.b2_register registration join public.d3_b2_employee_sources source on source.b2_register_id = registration.id where registration.auth_user_id = $1 and registration.is_active = true limit 1",
      [access.userId],
    );
    if (!own.rows[0]) throw new PostgrestError(403, "forbidden", "Akses file ditolak");
    params.delete("storage_path");
    params.set("id", `eq.${ticketId}`);
    params.set("employee_id", `eq.${own.rows[0].employee_id}`);
  }
  const result = await withPrismaTransaction(claimsFor(access), (client) => executeTableRequest(client, access, {
    method: "GET", table: operation === "write" ? "d3_tickets" : "d3_ticket_attachments",
    params, headers: new Headers(), body: null,
  }, schema));
  if (!Array.isArray(result.body) || result.body.length === 0) {
    throw new PostgrestError(403, "forbidden", "Akses file ditolak");
  }
}

async function handleStorage(request: Request, url: URL, rest: string[]) {
  if (rest[0] !== "object") return storageError(404, "not_found", "Endpoint storage belum didukung");
  const [, first, ...remaining] = rest;
  try {
    // Unduh lewat signed URL: tanpa header login, cukup token di URL.
    if (first === "sign" && request.method === "GET") {
      const [bucket, ...objectPath] = remaining;
      const token = url.searchParams.get("token") ?? "";
      if (!verifySignedPath(bucket, objectPath.join("/"), token)) return storageError(400, "InvalidJWT", "Invalid or expired signed URL");
      return fileResponse(await getObject(bucket, objectPath.join("/")));
    }
    if (first === "public") {
      const [bucket, ...objectPath] = remaining;
      const publicBuckets = (process.env.NEON_PUBLIC_BUCKETS ?? "").split(",").map((name) => name.trim()).filter(Boolean);
      if (PRIVATE_D3_BUCKETS.has(bucket) || !publicBuckets.includes(bucket)) return storageError(404, "not_found", "Bucket not found");
      return fileResponse(await getObject(bucket, objectPath.join("/")));
    }

    const access = resolveAccess(request.headers);
    if (access.role === "anon") return storageError(401, "Unauthorized", "Login diperlukan");

    if (first === "sign" && request.method === "POST") {
      const [bucket, ...objectPath] = remaining;
      const body = ((await readJsonBody(request)) ?? {}) as { expiresIn?: number; paths?: string[] };
      if (!objectPath.length && Array.isArray(body.paths)) {
        await Promise.all(body.paths.map((path) => authorizeD3Object(access, bucket, path, "read")));
        return json(200, body.paths.map((path) => ({ path, signedURL: createSignedPath(bucket, path, body.expiresIn ?? 60), error: null })));
      }
      await authorizeD3Object(access, bucket, objectPath.join("/"), "read");
      return json(200, { signedURL: createSignedPath(bucket, objectPath.join("/"), body.expiresIn ?? 60) });
    }
    if (first === "list" && request.method === "POST") return json(200, []);

    const bucket = first === "authenticated" ? remaining[0] : first;
    const objectPath = (first === "authenticated" ? remaining.slice(1) : remaining).join("/");

    if (request.method === "DELETE") {
      const body = ((await readJsonBody(request)) ?? {}) as { prefixes?: string[] };
      const paths = objectPath ? [objectPath] : body.prefixes ?? [];
      await Promise.all(paths.map((path) => authorizeD3Object(access, bucket, path, "delete")));
      return json(200, await removeObjects(bucket, paths));
    }
    if (request.method === "GET") {
      await authorizeD3Object(access, bucket, objectPath, "read");
      return fileResponse(await getObject(bucket, objectPath));
    }
    if (request.method === "POST" || request.method === "PUT") {
      await authorizeD3Object(access, bucket, objectPath, "write");
      const upload = await readUpload(request);
      const upsert = request.method === "PUT" || request.headers.get("x-upsert") === "true";
      if (bucket === "d3-ticket-attachments" && upsert) return storageError(403, "forbidden", "Akses file ditolak");
      if (PRIVATE_D3_BUCKETS.has(bucket)) {
        const allowed = bucket === "d3-biometric-face-samples" ? ["image/webp", "image/jpeg"] : ["image/webp", "image/jpeg", "image/png"];
        if (!allowed.includes(upload.contentType) || upload.data.byteLength > 5242880) return storageError(400, "invalid_file", "Jenis atau ukuran file tidak valid");
        if (bucket === "d3-ticket-attachments" && !/\.(jpe?g|png|webp)$/i.test(objectPath)) return storageError(400, "invalid_file", "Nama file tidak valid");
      }
      const result = await putObject(bucket, objectPath, upload.data, upload.contentType, upsert);
      if (!result.ok) return storageError(result.status, result.error, result.message);
      return json(200, { Key: result.key, Id: randomUUID(), path: objectPath });
    }
    return storageError(405, "method_not_allowed", "Method tidak didukung");
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === "ENOENT") return storageError(404, "not_found", "Object not found");
    if (error instanceof PostgrestError) return storageError(error.status, error.code, error.message);
    return storageError(400, "invalid_request", error instanceof Error ? error.message : "Permintaan storage tidak valid");
  }
}

// ----------------------------------------------------------------------------

export async function handleNeonRequest(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const index = url.pathname.indexOf(NEON_API_PATH);
  const segments = (index >= 0 ? url.pathname.slice(index + NEON_API_PATH.length) : url.pathname).split("/").filter(Boolean);
  const [service, version, ...rest] = segments;

  if (request.method === "OPTIONS") return new Response(null, { status: 204 });
  if (version !== "v1") return json(404, { message: "Not found" });
  if (service === "rest") return handleRest(request, url, rest);
  if (service === "auth") return handleAuth(request, url, rest);
  if (service === "storage") return handleStorage(request, url, rest);
  return json(404, { message: "Not found" });
}
