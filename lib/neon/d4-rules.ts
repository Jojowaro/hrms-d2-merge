// Aturan D4 (Performance & Training) untuk lapisan Neon.
//
// Di Supabase, D4 menegakkan aksesnya di database: view yang membaca auth.uid(), RLS per baris, dan default kolom
// pelaku (actor_*). Di Neon semua itu belum ada (tidak ada auth.uid() dan RLS), jadi di sini ditiru tanpa mengubah
// skema Neon. Sumber aturan: supabase/migrations-d4 (terutama 20261013120000, 20261108120000, 20261120120000).
//
//   Role D4 (dokumen Role Jobdesk Fitur D4): DIR-* -> MANAGEMENT; *-MGR -> MANAGER; staf HR (HCC-*) -> HR; lainnya EMPLOYEE.
//   Baca  : HR/MANAGER/MANAGEMENT melihat semua; EMPLOYEE hanya baris miliknya (employee_id = dirinya).
//   Tulis : hanya HR/MANAGER, tidak untuk dirinya sendiri; KPI harian boleh diisi sendiri (hanya miliknya).
//           Kolom pelaku selalu diisi dari akun yang login, bukan dari isi request.

/** "User saat ini" = sub di token login (pengganti auth.uid()). */
export const CLAIM_SUB_SQL = `(nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid`;

/** Pengganti public.d4_current_employee_uuid(). */
export const D4_ME_SQL = `(select r.id from public.b2_register r
  where r.auth_user_id = ${CLAIM_SUB_SQL} and coalesce(r.is_active, true) and r.full_name is not null
    and r.registration_status in ('APPROVED', 'PROVISIONED') limit 1)`;

/**
 * Pengganti public.d4_current_role(), mengikuti dokumen "Role Jobdesk Fitur Modul D4" (28 Nov 2026):
 *   Management = Direktur (jabatan DIR-*), hanya membaca
 *   Manager    = jabatan *-MGR, termasuk HR Manager (hak tulis sama dengan HR)
 *   HR         = pegawai berjabatan HR (staf departemen HCC selain manager; juga kode sandbox POS-HR/DEMO-D3-HR)
 *   Employee   = pegawai lain
 */
export const D4_ROLE_SQL = `(select case
    when p.code like 'DIR-%' then 'MANAGEMENT'
    when p.code like '%-MGR' then 'MANAGER'
    when p.code in ('POS-HR', 'DEMO-D3-HR') or p.code like 'HCC-%' then 'HR'
    else 'EMPLOYEE' end
  from public.b2_register r left join public.d3_positions p on p.id = r.position_id
  where r.auth_user_id = ${CLAIM_SUB_SQL} and coalesce(r.is_active, true) and r.full_name is not null
    and r.registration_status in ('APPROVED', 'PROVISIONED') limit 1)`;

const READ_ALL = `${D4_ROLE_SQL} in ('HR', 'MANAGER', 'MANAGEMENT')`;

/** View D4 yang belum ada di Neon, ditiru sebagai subquery (hanya baca). */
export const VIRTUAL_RELATIONS: Record<string, { sql: string; columns: [string, string][] }> = {
  d4_user_access: {
    sql: `select ${CLAIM_SUB_SQL} as auth_user_id, ${D4_ROLE_SQL} as app_role, ${D4_ME_SQL} as employee_id where ${D4_ME_SQL} is not null`,
    columns: [["auth_user_id", "uuid"], ["app_role", "text"], ["employee_id", "uuid"]],
  },
  d4_employee: {
    sql: `select r.id, r.employee_id, r.full_name, r.position_id, r.departement_id as department_id, r.employment_status
      from public.b2_register r
      where coalesce(r.is_active, true) and r.full_name is not null and r.auth_user_id is not null
        and (${READ_ALL} or r.auth_user_id = ${CLAIM_SUB_SQL})`,
    columns: [["id", "uuid"], ["employee_id", "character varying"], ["full_name", "character varying"], ["position_id", "uuid"], ["department_id", "uuid"], ["employment_status", "character varying"]],
  },
  d4_employee_skills: {
    sql: `select s.id, r.id as employee_id, s.competency_id, s.proficiency_level, s.evidence_notes
      from public.d3_employee_skills s
      join public.d3_employee e on e.id = s.employee_id
      join public.b2_register r on lower(r.email::text) = lower(e.email::text)
      where coalesce(r.is_active, true) and r.full_name is not null
        and (${READ_ALL} or r.auth_user_id = ${CLAIM_SUB_SQL})`,
    columns: [["id", "uuid"], ["employee_id", "uuid"], ["competency_id", "uuid"], ["proficiency_level", "integer"], ["evidence_notes", "text"]],
  },
  // Tabel lama D3 yang dibaca D4 tetapi tidak dimigrasikan ke Neon. Dokumen D4 (EMPLOYEE-RULES-D4, SR-D4-EMP-06)
  // menyatakan data ini memang tampil kosong untuk akun B2, jadi ditiru sebagai relasi kosong.
  employee_kpi: {
    sql: `select null::uuid as id, null::uuid as employee_id, null::varchar as period, null::numeric as kpi_score, null::text as notes, null::timestamptz as created_at where false`,
    columns: [["id", "uuid"], ["employee_id", "uuid"], ["period", "character varying"], ["kpi_score", "numeric"], ["notes", "text"], ["created_at", "timestamp with time zone"]],
  },
  position_requirements: {
    sql: `select null::uuid as id, null::uuid as position_id, null::uuid as competency_id, null::integer as min_proficiency_level, null::boolean as is_mandatory where false`,
    columns: [["id", "uuid"], ["position_id", "uuid"], ["competency_id", "uuid"], ["min_proficiency_level", "integer"], ["is_mandatory", "boolean"]],
  },
};

/** Tabel D4 berisi data pegawai (kolom employee_id) yang dibatasi per baris. */
const OWNED_TABLES = new Set([
  "d4_competency_assessments",
  "d4_development_needs",
  "d4_kpi_assessments",
  "d4_performance_evaluations",
  "d4_training_records",
  "d4_kpi_daily_entries",
]);

/** Riwayat (versions): mengikuti hak baca baris induknya. */
const HISTORY_TABLES: Record<string, { parent: string; key: string }> = {
  d4_development_need_versions: { parent: "d4_development_needs", key: "development_need_id" },
  d4_training_versions: { parent: "d4_training_records", key: "training_id" },
};

export function isD4Table(table: string) {
  return table.startsWith("d4_");
}

/** Filter baris (pengganti RLS select) untuk user login; null = tanpa filter. */
export function d4ReadFilterSql(table: string, alias: string): string | null {
  if (OWNED_TABLES.has(table)) return `(${READ_ALL} or ${alias}."employee_id" = ${D4_ME_SQL})`;
  const history = HISTORY_TABLES[table];
  if (history) {
    return `exists (select 1 from public."${history.parent}" _p where _p.id = ${alias}."${history.key}" and (${READ_ALL} or _p.employee_id = ${D4_ME_SQL}))`;
  }
  return null; // katalog KPI dsb.: boleh dibaca semua user login
}

export type D4WriteContext = { role: string | null; me: string | null; sub: string };

/** Tabel D4 yang boleh ditulis lewat API (semua insert-only, sesuai desain D4). */
const WRITABLE_TABLES = new Set([...OWNED_TABLES, ...Object.keys(HISTORY_TABLES), "d4_period_reopenings"]);

/**
 * Periksa & lengkapi baris yang akan di-insert (pengganti RLS "with check" + default kolom pelaku).
 * parentOwner: employee_id baris induk untuk tabel riwayat (diambil pemanggil).
 * Mengembalikan pesan error bila ditolak.
 */
export function prepareD4Insert(
  table: string,
  rows: Record<string, unknown>[],
  ctx: D4WriteContext,
  columns: Set<string>,
  parentOwner: (row: Record<string, unknown>) => string | null | undefined,
): string | null {
  if (!WRITABLE_TABLES.has(table)) return `Tabel ${table} tidak dapat diubah lewat API.`;
  if (!ctx.me || !ctx.role) return "Akun ini belum diberi akses ke data HRMS.";
  const writer = ctx.role === "HR" || ctx.role === "MANAGER";

  for (const row of rows) {
    if (table === "d4_kpi_daily_entries") {
      // Daily KPI: diisi sendiri, hanya untuk dirinya; Direktur (Management) tidak mengisi.
      if (ctx.role === "MANAGEMENT") return "Direktur tidak mengisi Daily KPI; peran Management hanya membaca.";
      if (row.employee_id !== ctx.me) return "Daily KPI hanya dapat diisi untuk diri sendiri.";
    } else if (table === "d4_period_reopenings") {
      if (ctx.role !== "HR") return "Hanya HR yang dapat membuka kembali periode.";
    } else {
      if (!writer) return "Hanya HR atau manager yang dapat mengubah data ini.";
      const owner = OWNED_TABLES.has(table) ? row.employee_id : parentOwner(row);
      if (!owner) return "Data induk tidak ditemukan.";
      if (owner === ctx.me) return "Anda tidak dapat menilai atau mengubah data diri sendiri.";
    }
    // Kolom pelaku selalu dari akun yang login.
    if (columns.has("actor_auth_user_id")) row.actor_auth_user_id = ctx.sub;
    if (columns.has("actor_employee_id")) row.actor_employee_id = ctx.me;
  }
  return null;
}

export function historyParent(table: string) {
  return HISTORY_TABLES[table] ?? null;
}

/**
 * RPC D4 versi Neon (pg_temp): sama dengan fungsi di Neon, ditambah kolom pelaku dan cek role,
 * karena versi Neon mengandalkan default kolom yang tidak ada.
 */
export const D4_PORTED_RPC_NAMES = ["d4_create_development_need", "d4_create_training_record"];

const D4_GUARD = `
  if ${D4_ME_SQL} is null then raise exception 'Akun ini belum diberi akses ke data HRMS.' using errcode = '42501'; end if;
  if ${D4_ROLE_SQL} not in ('HR', 'MANAGER') then raise exception 'Hanya HR atau manager yang dapat mengubah data ini.' using errcode = '42501'; end if;
  if p_employee_id = ${D4_ME_SQL} then raise exception 'Anda tidak dapat mengubah data diri sendiri.' using errcode = '42501'; end if;`;

export const D4_PORTED_FUNCTIONS_SQL = `
CREATE OR REPLACE FUNCTION pg_temp.d4_create_development_need(p_employee_id uuid, p_source_type character varying, p_source_ref uuid, p_objective text, p_priority character varying, p_notes text, p_method text DEFAULT NULL::text, p_pic text DEFAULT NULL::text)
 RETURNS uuid LANGUAGE plpgsql AS $function$
declare v_id uuid;
begin${D4_GUARD}
  insert into public.d4_development_needs (
    employee_id, source_type, position_requirement_id, competency_assessment_id, kpi_assessment_id, objective, priority, method, pic,
    actor_employee_id, actor_auth_user_id
  ) values (
    p_employee_id, p_source_type,
    case when p_source_type = 'competency_gap' then p_source_ref end,
    case when p_source_type = 'role_change' then p_source_ref end,
    case when p_source_type = 'performance_context' then p_source_ref end,
    p_objective, p_priority, nullif(btrim(p_method), ''), nullif(btrim(p_pic), ''),
    ${D4_ME_SQL}, ${CLAIM_SUB_SQL}
  ) returning id into v_id;
  insert into public.d4_development_need_versions (development_need_id, revision, status, notes, actor_employee_id, actor_auth_user_id)
    values (v_id, 1, 'Identified', coalesce(p_notes, ''), ${D4_ME_SQL}, ${CLAIM_SUB_SQL});
  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION pg_temp.d4_create_training_record(p_employee_id uuid, p_development_need_id uuid, p_activity text, p_activity_date date, p_status character varying, p_result text, p_notes text)
 RETURNS uuid LANGUAGE plpgsql AS $function$
declare v_id uuid;
begin${D4_GUARD}
  insert into public.d4_training_records (employee_id, development_need_id, activity, activity_date, actor_employee_id, actor_auth_user_id)
    values (p_employee_id, p_development_need_id, p_activity, p_activity_date, ${D4_ME_SQL}, ${CLAIM_SUB_SQL})
    returning id into v_id;
  insert into public.d4_training_versions (training_id, revision, status, result, notes, actor_employee_id, actor_auth_user_id)
    values (v_id, 1, p_status, coalesce(p_result, ''), coalesce(p_notes, ''), ${D4_ME_SQL}, ${CLAIM_SUB_SQL});
  return v_id;
end;
$function$;
`;
