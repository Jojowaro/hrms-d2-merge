// Metadata skema public di Neon (kolom, tipe, primary key, foreign key) untuk menerjemahkan
// request PostgREST ke SQL. Di-cache beberapa menit.
import type { NeonTableQuery } from "@/lib/neon/prisma";
import { getPool } from "@/lib/neon/db";
import { VIRTUAL_RELATIONS } from "@/lib/neon/d4-rules";

export type ColumnInfo = { name: string; type: string; category: string };
export type TableInfo = { name: string; kind: string; columns: Map<string, ColumnInfo>; columnOrder: string[]; primaryKey: string[] };
export type ForeignKey = { name: string; table: string; columns: string[]; refTable: string; refColumns: string[] };
export type SchemaInfo = { tables: Map<string, TableInfo>; foreignKeys: ForeignKey[]; loadedAt: number };

export type FunctionInfo = {
  name: string;
  schema: string;
  returnsSet: boolean;
  returnType: string;
  returnTypeKind: string; // b = base, c = composite, p = pseudo (record/void), e = enum, d = domain
  args: { name: string; type: string }[];
};

const CACHE_MS = 30 * 60_000;
const HRMS_TABLE_REGEX = "^(d[1-4]_|b2_register$|b3_log_login$|position_requirements$|view_employee_certifications$)";

/**
 * Relasi "virtual": ada di Supabase dulu, tapi sengaja TIDAK dibuat sebagai foreign key di Neon karena menyentuh
 * tabel b2_register milik MID (lihat database/neon/06_relasi_ke_b2_register.sql — butuh persetujuan MID).
 * Hanya dipakai untuk embed/join di query (mis. select=b2_register!d3_attendances_b2_register_id_fkey(...)),
 * tidak membuat constraint apa pun di database. Diabaikan bila FK aslinya sudah ada.
 */
const VIRTUAL_FOREIGN_KEYS: ForeignKey[] = [
  { name: "d3_attendances_b2_register_id_fkey", table: "d3_attendances", columns: ["b2_register_id"], refTable: "b2_register", refColumns: ["id"] },
  { name: "d3_attendance_audit_log_actor_b2_register_id_fkey", table: "d3_attendance_audit_log", columns: ["actor_b2_register_id"], refTable: "b2_register", refColumns: ["id"] },
  { name: "d3_attendance_audit_log_target_b2_register_id_fkey", table: "d3_attendance_audit_log", columns: ["target_b2_register_id"], refTable: "b2_register", refColumns: ["id"] },
  { name: "d3_attendance_closings_closed_by_b2_register_id_fkey", table: "d3_attendance_closings", columns: ["closed_by_b2_register_id"], refTable: "b2_register", refColumns: ["id"] },
  { name: "d3_attendance_closings_reopened_by_b2_register_id_fkey", table: "d3_attendance_closings", columns: ["reopened_by_b2_register_id"], refTable: "b2_register", refColumns: ["id"] },
  { name: "d3_attendance_corrections_requested_by_b2_register_id_fkey", table: "d3_attendance_corrections", columns: ["requested_by_b2_register_id"], refTable: "b2_register", refColumns: ["id"] },
  { name: "d3_attendance_corrections_reviewed_by_b2_register_id_fkey", table: "d3_attendance_corrections", columns: ["reviewed_by_b2_register_id"], refTable: "b2_register", refColumns: ["id"] },
  { name: "b2_register_departement_id_fkey", table: "b2_register", columns: ["departement_id"], refTable: "d3_departments", refColumns: ["id"] },
];
type SchemaGlobal = typeof globalThis & { __neonSchema?: Promise<SchemaInfo> };

async function loadSchema(): Promise<SchemaInfo> {
  const pool = getPool();
  const [columns, constraints] = await Promise.all([
    pool.query<{ table_name: string; relkind: string; column_name: string; type: string; category: string }>(`
      select c.relname as table_name, c.relkind::text as relkind, a.attname as column_name,
             format_type(a.atttypid, a.atttypmod) as type, t.typcategory::text as category
      from pg_attribute a
      join pg_class c on c.oid = a.attrelid
      join pg_namespace n on n.oid = c.relnamespace
      join pg_type t on t.oid = a.atttypid
      where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p', 'f')
        and c.relname ~ $1
        and a.attnum > 0 and not a.attisdropped
      order by c.relname, a.attnum`, [HRMS_TABLE_REGEX]),
    pool.query<{ conname: string; contype: string; table_name: string; cols: string[]; ref_table: string | null; ref_cols: string[] }>(`
      select con.conname, con.contype::text as contype, c.relname as table_name,
             array(select a.attname::text from unnest(con.conkey) with ordinality k(num, ord)
                   join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.num order by k.ord) as cols,
             fc.relname as ref_table,
             coalesce(array(select a.attname::text from unnest(con.confkey) with ordinality k(num, ord)
                   join pg_attribute a on a.attrelid = con.confrelid and a.attnum = k.num order by k.ord), '{}') as ref_cols
      from pg_constraint con
      join pg_class c on c.oid = con.conrelid
      join pg_namespace n on n.oid = c.relnamespace
      left join pg_class fc on fc.oid = con.confrelid
      left join pg_namespace fn on fn.oid = fc.relnamespace
      where n.nspname = 'public' and con.contype in ('p', 'f')
        and c.relname ~ $1
        and (con.contype = 'p' or fn.nspname = 'public')`, [HRMS_TABLE_REGEX]),
  ]);

  const tables = new Map<string, TableInfo>();
  for (const row of columns.rows) {
    let table = tables.get(row.table_name);
    if (!table) {
      table = { name: row.table_name, kind: row.relkind, columns: new Map(), columnOrder: [], primaryKey: [] };
      tables.set(row.table_name, table);
    }
    table.columns.set(row.column_name, { name: row.column_name, type: row.type, category: row.category });
    table.columnOrder.push(row.column_name);
  }

  const foreignKeys: ForeignKey[] = [];
  for (const row of constraints.rows) {
    if (row.contype === "p") {
      const table = tables.get(row.table_name);
      if (table) table.primaryKey = row.cols;
    } else if (row.ref_table) {
      foreignKeys.push({ name: row.conname, table: row.table_name, columns: row.cols, refTable: row.ref_table, refColumns: row.ref_cols });
    }
  }

  // View D4 yang ditiru (lib/neon/d4-rules.ts): didaftarkan sebagai tabel hanya-baca.
  for (const [name, relation] of Object.entries(VIRTUAL_RELATIONS)) {
    if (tables.has(name)) continue;
    tables.set(name, {
      name,
      kind: "virtual",
      columns: new Map(relation.columns.map(([column, type]) => [column, { name: column, type, category: "" }])),
      columnOrder: relation.columns.map(([column]) => column),
      primaryKey: [],
    });
  }

  for (const virtual of VIRTUAL_FOREIGN_KEYS) {
    const exists = foreignKeys.some((fk) => fk.name === virtual.name);
    const tablesExist = tables.get(virtual.table)?.columns.has(virtual.columns[0]) && tables.get(virtual.refTable)?.columns.has(virtual.refColumns[0]);
    if (!exists && tablesExist) foreignKeys.push(virtual);
  }

  return { tables, foreignKeys, loadedAt: Date.now() };
}

export async function getSchema(): Promise<SchemaInfo> {
  const g = globalThis as SchemaGlobal & { __neonSchemaRefreshing?: boolean };
  if (g.__neonSchema) {
    const schema = await g.__neonSchema.catch(() => null);
    if (schema) {
      // Cache kedaluwarsa: tetap pakai yang lama dan perbarui di latar, supaya request tidak menunggu.
      if (Date.now() - schema.loadedAt >= CACHE_MS && !g.__neonSchemaRefreshing) {
        g.__neonSchemaRefreshing = true;
        loadSchema()
          .then((fresh) => { g.__neonSchema = Promise.resolve(fresh); })
          .catch(() => undefined)
          .finally(() => { g.__neonSchemaRefreshing = false; });
      }
      return schema;
    }
  }
  g.__neonSchema = loadSchema();
  g.__neonSchema.catch(() => {
    g.__neonSchema = undefined;
  });
  return g.__neonSchema;
}

/** Cari fungsi di schema tertentu ("public" atau "pg_temp" untuk fungsi D3 hasil porting). */
export async function getFunction(client: NeonTableQuery, schema: "public" | "pg_temp", name: string): Promise<FunctionInfo | null> {
  const result = await client.query<{
    proname: string;
    proretset: boolean;
    rettype: string;
    typtype: string;
    argnames: string[] | null;
    argmodes: string[] | null;
    argtypes: string[];
    nargs: number;
  }>(
    `select p.proname, p.proretset, format_type(p.prorettype, null) as rettype, t.typtype::text as typtype,
            p.proargnames as argnames, p.proargmodes::text[] as argmodes,
            array(select format_type(x, null) from unnest(p.proargtypes) x) as argtypes, p.pronargs as nargs
     from pg_proc p
     join pg_type t on t.oid = p.prorettype
     where p.proname = $1
       and p.pronamespace = case when $2 = 'pg_temp' then pg_my_temp_schema() else 'public'::regnamespace end
     order by p.pronargs
     limit 1`,
    [name, schema],
  );
  const row = result.rows[0];
  if (!row) return null;

  // proargnames memuat juga argumen OUT/TABLE; ambil hanya argumen input (sesuai urutan proargtypes).
  const names = row.argnames ?? [];
  const modes = row.argmodes ?? names.map(() => "i");
  const inputNames = names.filter((_, index) => ["i", "b", "v"].includes(modes[index] ?? "i"));
  return {
    name: row.proname,
    schema,
    returnsSet: row.proretset,
    returnType: row.rettype,
    returnTypeKind: row.typtype,
    args: row.argtypes.map((type, index) => ({ name: inputNames[index] ?? `$${index + 1}`, type })),
  };
}
