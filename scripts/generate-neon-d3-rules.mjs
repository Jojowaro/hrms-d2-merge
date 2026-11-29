#!/usr/bin/env node
/**
 * Generator aturan D3 untuk lapisan Neon (web gabungan).
 *
 * Sumber: database/neon/90_ditunda_auth.sql (fungsi + RLS D3 yang "ditunda" karena bergantung pada Supabase Auth).
 * Hasil : lib/neon/ported-functions.ts
 *   - PORTED_FUNCTIONS_SQL : semua fungsi non-trigger D3 sebagai fungsi sementara pg_temp, plus view sementara
 *                            pg_temp.d3_user_access_neon (pengganti tabel d3_user_access, dibangun dari b2_register
 *                            supaya role & ID pegawai selalu terkini).
 *   - PORTED_RPC_NAMES     : fungsi yang dipanggil aplikasi lewat RPC.
 *   - D3_POLICIES          : aturan baris (SELECT/INSERT/UPDATE/DELETE) per tabel D3, ditegakkan di lib/neon/postgrest.ts.
 *
 * Perubahan teks yang dilakukan:
 *   public./private.<fungsi D3>  -> pg_temp.<fungsi>   (juga panggilan tanpa awalan skema)
 *   auth.uid()                   -> klaim "sub" dari token login
 *   d3_user_access               -> pg_temp.d3_user_access_neon
 *   SECURITY DEFINER             -> dihapus (Neon tidak memakai RLS; aturan ditegakkan di aplikasi)
 *
 * Jalankan ulang bila aturan D3 berubah:  npm run generate:d3-rules
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = join(ROOT, "database/neon/90_ditunda_auth.sql");
const TARGET = join(ROOT, "lib/neon/ported-functions.ts");

const RPC_ROOTS = [
  "d3_current_legacy_employee_uuid", "d3_current_b2_employee_context", "d3_ensure_b2_employee_mirror",
  "d3_active_d1_position_options", "d3_get_idle_session_status", "d3_start_idle_session", "d3_touch_idle_session",
  "d3_update_b2_employee_employment_status", "d3_update_b2_employee_profile",
];

const CLAIM_SUB = "(nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid ";

// Pengganti tabel d3_user_access: role dari b2_register, ID pegawai D3 dari d3_b2_employee_sources (atau email sama).
const USER_ACCESS_VIEW = `
CREATE OR REPLACE TEMP VIEW d3_user_access_neon AS
  select r.auth_user_id,
         r.app_role,
         coalesce(source.employee_id, legacy.id) as employee_id
  from public.b2_register r
  left join public.d3_b2_employee_sources source on source.b2_register_id = r.id
  left join lateral (
    select e.id from public.d3_employee e where lower(e.email::text) = lower(r.email::text) limit 1
  ) legacy on true
  where coalesce(r.is_active, true) and r.auth_user_id is not null;
`;

const sql = readFileSync(SOURCE, "utf8");

// ---------------------------------------------------------------- fungsi
const defs = new Map();
for (const match of sql.matchAll(/(CREATE OR REPLACE FUNCTION (public|private)\.(\w+)\(.*?\$function\$;)/gs)) {
  const [, body, , name] = match;
  if (/RETURNS trigger/i.test(body.slice(0, 400))) continue; // trigger tidak dipasang di Neon
  defs.set(name, body);
}
const names = new Set(defs.keys());

function rewrite(text) {
  text = text.replace(/\b(public|private)\.(\w+)(\s*\()/g, (_m, schema, fn, paren) => (names.has(fn) ? "pg_temp." : `${schema}.`) + fn + paren);
  // Panggilan tanpa awalan skema (hasil pg_dump pada ekspresi policy), mis. d3_current_role().
  text = text.replace(/(?<![\w.])(\w+)(\s*\()/g, (_m, fn, paren) => (names.has(fn) ? `pg_temp.${fn}` : fn) + paren);
  text = text.replaceAll("auth.uid()", CLAIM_SUB);
  text = text.replace(/\bpublic\.d3_user_access\b/g, "pg_temp.d3_user_access_neon");
  text = text.replace(/(?<![\w.])d3_user_access(?!\w)/g, "pg_temp.d3_user_access_neon");
  return text;
}

const deps = new Map();
for (const [name, body] of defs) {
  const found = new Set();
  for (const [, fn] of body.matchAll(/(?:public|private)\.(\w+)\s*\(/g)) if (names.has(fn) && fn !== name) found.add(fn);
  deps.set(name, found);
}
const order = [];
const seen = new Set();
function visit(name) {
  if (seen.has(name)) return;
  seen.add(name);
  for (const dep of [...deps.get(name)].sort()) visit(dep);
  order.push(name);
}
for (const name of [...names].sort()) visit(name);

const functionsSql = [USER_ACCESS_VIEW.trim()];
for (const name of order) {
  const created = defs.get(name).replace(/CREATE OR REPLACE FUNCTION (public|private)\./g, "CREATE OR REPLACE FUNCTION pg_temp.");
  functionsSql.push(rewrite(created).replace(/\s*SECURITY DEFINER/g, ""));
}

// ---------------------------------------------------------------- aturan baris (policy)

/** Isi kurung yang dimulai di text[start] === "(". */
function balanced(text, start) {
  let depth = 0;
  let quote = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (c === "'") quote = !quote;
    else if (!quote) {
      if (c === "(") depth++;
      else if (c === ")") {
        depth--;
        if (depth === 0) return text.slice(start + 1, i);
      }
    }
  }
  throw new Error("kurung tidak seimbang");
}

const emptyEntry = () => ({ select: [], insert: [], update: [], delete: [] });
const policies = {};
for (const match of sql.matchAll(/create policy\s+("[^"]+"|\w+)\s+on\s+public\.(\w+)/gi)) {
  const table = match[2];
  const restStart = match.index + match[0].length;
  const head = sql.slice(restStart, sql.indexOf(";\n", restStart));
  const cmd = (head.match(/\bfor\s+(select|insert|update|delete|all)\b/i)?.[1] ?? "all").toLowerCase();
  const rolesMatch = head.match(/\bto\s+([\w, ]+?)(?=\s+using|\s+with\s+check|\s*$)/is);
  const roles = (rolesMatch ? rolesMatch[1].split(",") : ["public"]).map((role) => role.trim().toLowerCase());
  if (!roles.includes("authenticated") && !roles.includes("public")) continue;
  const usingMatch = /\busing\s*\(/i.exec(head);
  const using = usingMatch ? balanced(head, usingMatch.index + usingMatch[0].length - 1) : null;
  const checkMatch = /\bwith\s+check\s*\(/i.exec(head);
  const check = checkMatch ? balanced(head, checkMatch.index + checkMatch[0].length - 1) : null;
  const entry = (policies[table] ??= emptyEntry());
  for (const one of cmd === "all" ? ["select", "insert", "update", "delete"] : [cmd]) {
    if ((one === "select" || one === "delete") && using) entry[one].push(rewrite(using).trim());
    else if (one === "insert" && check) entry[one].push(rewrite(check).trim());
    else if (one === "update") {
      entry[one].push({
        using: using ? rewrite(using).trim() : null,
        check: check ? rewrite(check).trim() : using ? rewrite(using).trim() : null,
      });
    }
  }
}

// Spesifikasi web gabungan (aturan D3 yang diketik pengguna, 29 Nov 2026): Manager hanya melihat skill & sertifikat
// dirinya dan bawahannya (aturan asli D3 membuka skill & sertifikat semua pegawai untuk Manager).
for (const table of ["d3_employee_skills", "d3_employee_certifications"]) {
  policies[table].select = ["pg_temp.d3_can_view_employee(employee_id)"];
}

// View security_invoker di Supabase ikut RLS tabel asalnya; di Neon view dibaca langsung, jadi aturannya disalin.
const VIEW_SOURCES = { d3_view_employee_360: "d3_employee", view_employee_certifications: "d3_employee_certifications" };
for (const [view, base] of Object.entries(VIEW_SOURCES)) {
  if (policies[base]) policies[view] = { select: [...policies[base].select], insert: [], update: [], delete: [] };
}

const rlsTables = [...new Set([...[...sql.matchAll(/alter table public\.(\w+) enable row level security/gi)].map((m) => m[1]), ...Object.keys(policies)])].sort();
for (const table of rlsTables) policies[table] ??= emptyEntry();

// b2_register: aturan baca D3 dari supabase/migrations/20261109095043_d3_employee_profile_scope_helper.sql
// (+ kebijakan "own profile" B2). Penulisan b2_register tetap hanya lewat server/RPC (lib/neon/postgrest.ts).
policies.b2_register = {
  select: [rewrite(`
      auth_user_id = auth.uid()
      or (select public.d3_current_role()) = 'HR'::public.d3_app_role
      or exists (
        select 1 from public.d3_b2_employee_sources as source
        where source.b2_register_id = b2_register.id
          and private.d3_can_view_employee_profile(source.employee_id)
      )`).trim()],
  insert: [], update: [], delete: [],
};

const output = `// File ini DIBUAT OTOMATIS oleh scripts/generate-neon-d3-rules.mjs dari database/neon/90_ditunda_auth.sql.
// Jangan diedit manual; ubah generatornya lalu jalankan ulang (npm run generate:d3-rules).
//
// Fungsi & aturan baris (RLS) D3 yang di Supabase bergantung pada auth.uid(). Di Neon fungsi dibuat sebagai fungsi
// sementara (pg_temp) per transaksi, dan aturan baris ditegakkan oleh lib/neon/postgrest.ts. Skema Neon tidak berubah.
// Tabel role lama d3_user_access diganti view sementara pg_temp.d3_user_access_neon yang dibangun dari b2_register.

/** Fungsi RPC yang boleh dipanggil aplikasi (dipetakan ke pg_temp). */
export const PORTED_RPC_NAMES = new Set<string>(${JSON.stringify(RPC_ROOTS)});

/** View d3_user_access_neon + semua fungsi D3 non-trigger, urut dari dependensi paling dasar. */
export const PORTED_FUNCTIONS_SQL: string = ${JSON.stringify(functionsSql.map((part) => `\n\n${part}`).join("\n").trim())};

export type D3TablePolicies = {
  select: string[];
  insert: string[];
  update: { using: string | null; check: string | null }[];
  delete: string[];
};

/** Aturan baris per tabel (ekspresi SQL; kolom tanpa awalan mengacu ke tabel itu sendiri). */
export const D3_POLICIES: Record<string, D3TablePolicies> = ${JSON.stringify(policies, null, 2)};
`;
writeFileSync(TARGET, output);
const ruleCount = Object.values(policies).reduce((sum, p) => sum + p.select.length + p.insert.length + p.update.length + p.delete.length, 0);
console.log(`${order.length} fungsi, ${ruleCount} aturan pada ${Object.keys(policies).length} tabel -> ${relative(ROOT, TARGET)}`);
