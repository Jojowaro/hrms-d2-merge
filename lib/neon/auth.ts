// Pengganti Supabase Auth (GoTrue) di atas tabel public.b2_register di Neon.
// Token login berupa JWT HS256 yang ditandatangani AUTH_SECRET. Klaim "sub" = b2_register.auth_user_id,
// jadi kode lama yang memakai user.id / .eq("auth_user_id", user.id) tetap bekerja.
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { PoolClient } from "pg";

const ACCESS_TOKEN_SECONDS = 60 * 60; // 1 jam (sama seperti default Supabase)
const REFRESH_TOKEN_SECONDS = 60 * 60 * 24 * 30; // 30 hari

function secret() {
  const value = process.env.AUTH_SECRET;
  if (!value || value.length < 32) throw new Error("AUTH_SECRET belum diisi (minimal 32 karakter) di .env.local");
  return value;
}

const base64url = (input: Buffer | string) => Buffer.from(input).toString("base64url");

export function signToken(payload: Record<string, unknown>) {
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64url(JSON.stringify(payload));
  const signature = createHmac("sha256", secret()).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${signature}`;
}

export function verifyToken<T extends Record<string, unknown>>(token: string): T | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const expected = createHmac("sha256", secret()).update(`${parts[0]}.${parts[1]}`).digest();
  const actual = Buffer.from(parts[2], "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as T & { exp?: number };
    if (typeof payload.exp === "number" && payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

type RegisterRow = {
  id: string;
  auth_user_id: string;
  email: string | null;
  full_name: string | null;
  position_id: string | null;
  departement_id: string | null;
  app_role: string | null;
  is_active: boolean | null;
  created_at: string;
};

const REGISTER_COLUMNS = `id, auth_user_id, email, full_name, position_id, departement_id, app_role::text as app_role, is_active, created_at`;

export type AuthUser = ReturnType<typeof buildUser>;

function buildUser(row: RegisterRow, lastSignInAt?: string) {
  const createdAt = new Date(row.created_at).toISOString();
  const email = row.email ?? "";
  return {
    id: row.auth_user_id,
    aud: "authenticated",
    role: "authenticated",
    email,
    email_confirmed_at: createdAt,
    confirmed_at: createdAt,
    phone: "",
    last_sign_in_at: lastSignInAt ?? createdAt,
    app_metadata: { provider: "email", providers: ["email"], app_role: row.app_role },
    user_metadata: {
      full_name: row.full_name ?? undefined,
      position_id: row.position_id ?? undefined,
      departement_id: row.departement_id ?? undefined,
      role: row.app_role ?? undefined,
      b2_register_id: row.id,
      email,
      email_verified: true,
    },
    identities: [
      {
        id: row.auth_user_id,
        identity_id: row.auth_user_id,
        user_id: row.auth_user_id,
        provider: "email",
        identity_data: { email, sub: row.auth_user_id, email_verified: true },
        created_at: createdAt,
        updated_at: createdAt,
        last_sign_in_at: lastSignInAt ?? createdAt,
      },
    ],
    created_at: createdAt,
    updated_at: createdAt,
    is_anonymous: false,
  };
}

function issueSession(row: RegisterRow, sessionId: string = randomUUID()) {
  const now = Math.floor(Date.now() / 1000);
  const user = buildUser(row, new Date().toISOString());
  const accessToken = signToken({
    sub: row.auth_user_id,
    email: user.email,
    role: "authenticated",
    aud: "authenticated",
    session_id: sessionId,
    iat: now,
    exp: now + ACCESS_TOKEN_SECONDS,
    app_metadata: user.app_metadata,
    user_metadata: user.user_metadata,
    is_anonymous: false,
  });
  const refreshToken = signToken({ sub: row.auth_user_id, session_id: sessionId, typ: "refresh", iat: now, exp: now + REFRESH_TOKEN_SECONDS });
  return {
    access_token: accessToken,
    token_type: "bearer",
    expires_in: ACCESS_TOKEN_SECONDS,
    expires_at: now + ACCESS_TOKEN_SECONDS,
    refresh_token: refreshToken,
    user,
  };
}

export class AuthError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

/** Login email + password terhadap b2_register (password lama berupa teks biasa, akun baru bcrypt). */
export async function signInWithPassword(client: PoolClient, email: string, password: string) {
  if (!email || !password) throw new AuthError(400, "validation_failed", "Email dan password wajib diisi");
  const result = await client.query<RegisterRow & { ok: boolean }>(
    `select ${REGISTER_COLUMNS},
            case when password like '$2%' then password = crypt($2, password) else password = $2 end as ok
     from public.b2_register
     where lower(email) = lower($1) and auth_user_id is not null and password is not null
     order by is_active desc nulls last, created_at desc
     limit 1`,
    [email.trim(), password],
  );
  const row = result.rows[0];
  if (!row?.ok) throw new AuthError(400, "invalid_credentials", "Invalid login credentials");
  return issueSession(row);
}

export async function refreshSession(client: PoolClient, refreshToken: string) {
  const payload = verifyToken<{ sub: string; session_id: string; typ?: string }>(refreshToken ?? "");
  if (!payload || payload.typ !== "refresh") throw new AuthError(400, "refresh_token_not_found", "Invalid Refresh Token: Refresh Token Not Found");
  const result = await client.query<RegisterRow>(
    `select ${REGISTER_COLUMNS} from public.b2_register where auth_user_id = $1 order by is_active desc nulls last limit 1`,
    [payload.sub],
  );
  const row = result.rows[0];
  if (!row || row.is_active === false) throw new AuthError(400, "user_banned", "User account is not active");
  return issueSession(row, payload.session_id);
}

export type AccessClaims = {
  sub: string;
  email?: string;
  session_id?: string;
  role: string;
  exp: number;
  app_metadata?: Record<string, unknown>;
  user_metadata?: Record<string, unknown>;
};

export function readAccessToken(token: string): AccessClaims | null {
  const payload = verifyToken<AccessClaims & { typ?: string }>(token);
  if (!payload || payload.typ === "refresh" || payload.role !== "authenticated" || !payload.sub) return null;
  return payload;
}

/** Data user dari token (tanpa query DB) untuk GET /auth/v1/user. */
export function userFromClaims(claims: AccessClaims) {
  const metadata = claims.user_metadata ?? {};
  return buildUser(
    {
      id: String(metadata.b2_register_id ?? claims.sub),
      auth_user_id: claims.sub,
      email: claims.email ?? null,
      full_name: (metadata.full_name as string) ?? null,
      position_id: (metadata.position_id as string) ?? null,
      departement_id: (metadata.departement_id as string) ?? null,
      app_role: (metadata.role as string) ?? null,
      is_active: true,
      created_at: new Date((claims.exp - ACCESS_TOKEN_SECONDS) * 1000).toISOString(),
    },
  );
}

const SIGNUP_FIELDS = ["employee_id", "full_name", "phone", "employment_status", "position_id", "departement_id"] as const;

/**
 * Registrasi akun baru langsung ke b2_register (pengganti auth.signUp + insert terpisah).
 * Field profil dikirim lewat options.data. Password disimpan sebagai hash bcrypt (pgcrypto).
 */
export async function signUp(client: PoolClient, email: string, password: string, data: Record<string, unknown>) {
  const normalizedEmail = (email ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) throw new AuthError(400, "validation_failed", "Unable to validate email address: invalid format");
  if (!password || password.length < 6) throw new AuthError(422, "weak_password", "Password should be at least 6 characters.");

  const existing = await client.query(`select 1 from public.b2_register where lower(email) = $1 limit 1`, [normalizedEmail]);
  if (existing.rowCount) {
    // Perilaku Supabase untuk email yang sudah terdaftar: user tanpa identities.
    const fakeId = randomUUID();
    return { id: fakeId, aud: "authenticated", role: "", email: normalizedEmail, identities: [], user_metadata: {}, app_metadata: {}, created_at: new Date().toISOString() };
  }

  const id = randomUUID();
  const values = SIGNUP_FIELDS.map((field) => {
    const value = data?.[field];
    return value === undefined || value === "" ? null : String(value);
  });
  const result = await client.query<RegisterRow>(
    `insert into public.b2_register (id, auth_user_id, email, password, ${SIGNUP_FIELDS.join(", ")})
     values ($1, $1, $2, crypt($3, gen_salt('bf')), $4, $5, $6, $7, $8, $9)
     returning ${REGISTER_COLUMNS}`,
    [id, normalizedEmail, password, ...values],
  );
  return buildUser(result.rows[0]);
}

/**
 * Ganti password sendiri (PUT /auth/v1/user, dipakai halaman Profil D4). Password lama wajib benar.
 * Disimpan sebagai hash bcrypt (pgcrypto), sama seperti akun baru dari signup.
 */
export async function updatePassword(client: PoolClient, authUserId: string, currentPassword: string, nextPassword: string) {
  if (!nextPassword || nextPassword.length < 10) throw new AuthError(422, "weak_password", "Password minimal 10 karakter.");
  if (!currentPassword) throw new AuthError(400, "invalid_credentials", "Password saat ini wajib diisi.");
  if (currentPassword === nextPassword) throw new AuthError(422, "same_password", "Password baru harus berbeda dari password saat ini.");
  const check = await client.query<RegisterRow & { ok: boolean }>(
    `select ${REGISTER_COLUMNS},
            case when password like '$2%' then password = crypt($2, password) else password = $2 end as ok
     from public.b2_register where auth_user_id = $1 and password is not null
     order by is_active desc nulls last limit 1`,
    [authUserId, currentPassword],
  );
  const row = check.rows[0];
  if (!row?.ok) throw new AuthError(400, "invalid_credentials", "Password saat ini salah.");
  await client.query(`update public.b2_register set password = crypt($2, gen_salt('bf')) where id = $1`, [row.id, nextPassword]);
  return buildUser(row);
}
