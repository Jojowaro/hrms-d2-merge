// Penerjemah request PostgREST (yang dikirim supabase-js / fetch ke /rest/v1) menjadi SQL di Neon.
// Mendukung subset yang dipakai D1, D2, D3: select kolom + alias + cast + embed relasi (FK),
// filter (eq, neq, gt, gte, lt, lte, like, ilike, is, in, cs, cd, ov, match, fts, not, or/and),
// order, limit/offset, count, single(), insert/upsert/update/delete dengan return=representation, dan RPC.
import type { PoolClient } from "pg";
import type { NeonTableQuery } from "@/lib/neon/prisma";
import { getFunction, type ForeignKey, type SchemaInfo, type TableInfo } from "@/lib/neon/schema";
import { D3_POLICIES, PORTED_FUNCTIONS_SQL, PORTED_RPC_NAMES } from "@/lib/neon/ported-functions";
import { isD1Table, isHrOrManager, isStaffOnlyTable } from "@/lib/access-rules";
import {
  D4_ME_SQL,
  D4_PORTED_FUNCTIONS_SQL,
  D4_PORTED_RPC_NAMES,
  D4_ROLE_SQL,
  VIRTUAL_RELATIONS,
  d4ReadFilterSql,
  historyParent,
  isD4Table,
  prepareD4Insert,
} from "@/lib/neon/d4-rules";

export class PostgrestError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details: string | null = null,
    public hint: string | null = null,
  ) {
    super(message);
  }
}

export type AccessRole = "anon" | "authenticated" | "service_role";
/** appRole = b2_register.app_role dari token login (dipakai aturan khusus HR). */
export type Access = { role: AccessRole; userId?: string; appRole?: string };

// ----------------------------------------------------------------------------
// Aturan akses (pengganti RLS Supabase yang belum terpasang di Neon)
// ----------------------------------------------------------------------------

/** Kolom yang tidak pernah bisa dibaca/ditulis lewat API (juga untuk kunci server). Password hanya dibaca lib/neon/auth.ts. */
const HIDDEN_COLUMNS: Record<string, Set<string>> = {
  b2_register: new Set(["password"]),
};

/** Tabel akun/role: hanya boleh ditulis server (service role) atau lewat endpoint signup. */
const SERVER_WRITE_ONLY_TABLES = new Set(["b2_register", "d3_user_access", "b3_log_login"]);

/** Baca tanpa login (halaman register): tabel -> kolom yang boleh dibaca & difilter. */
const ANON_READ_COLUMNS: Record<string, Set<string>> = {
  b2_register: new Set(["employee_id", "created_at"]),
};

function isHidden(table: string, column: string) {
  return HIDDEN_COLUMNS[table]?.has(column) ?? false;
}

function assertColumnAllowed(access: Access, table: string, column: string) {
  if (isHidden(table, column)) {
    throw new PostgrestError(403, "42501", `permission denied for column ${column} of table ${table}`);
  }
  if (access.role === "anon" && !ANON_READ_COLUMNS[table]?.has(column)) {
    throw new PostgrestError(401, "42501", `permission denied for table ${table}`, null, "Login diperlukan.");
  }
}

function assertTableAccess(access: Access, table: string, write: boolean) {
  if (access.role === "service_role") return;
  if (access.role === "anon") {
    if (write || !ANON_READ_COLUMNS[table]) {
      throw new PostgrestError(401, "42501", `permission denied for table ${table}`, null, "Login diperlukan.");
    }
    return;
  }
  // D1 & D2 hanya untuk HR & Manager (lib/access-rules.ts).
  if (isStaffOnlyTable(table) && !isHrOrManager(access.appRole)) {
    throw new PostgrestError(403, "42501", `permission denied for table ${table}`, null, "Fitur ini hanya untuk HR atau Manager.");
  }
  if (write && (isD1Table(table) || SERVER_WRITE_ONLY_TABLES.has(table))) {
    throw new PostgrestError(403, "42501", `permission denied for table ${table}`, null, "Tabel ini hanya bisa diubah dari server.");
  }
}

// ----------------------------------------------------------------------------
// Utilitas
// ----------------------------------------------------------------------------

const quoteIdent = (name: string) => `"${name.replace(/"/g, '""')}"`;
const SAFE_TYPE = /^[a-z_][a-z0-9_ ]*(\(\d+(,\s*\d+)?\))?(\[\])*$/i;

function safeType(type: string) {
  if (!SAFE_TYPE.test(type)) throw new PostgrestError(400, "PGRST100", `unsupported type ${type}`);
  return type;
}

/** Pisahkan berdasarkan pemisah di level teratas (tidak di dalam kurung atau tanda kutip). */
function splitTopLevel(input: string, separator = ","): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quoted = false;
  let current = "";
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (char === "\\" && quoted && i + 1 < input.length) {
      current += char + input[++i];
      continue;
    }
    if (char === '"') quoted = !quoted;
    if (!quoted) {
      if (char === "(") depth++;
      if (char === ")") depth--;
      if (char === separator && depth === 0) {
        parts.push(current);
        current = "";
        continue;
      }
    }
    current += char;
  }
  parts.push(current);
  return parts.map((part) => part.trim()).filter((part) => part.length > 0);
}

function unquote(value: string) {
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1).replace(/\\(.)/g, "$1");
  }
  return value;
}

class Params {
  values: unknown[] = [];
  add(value: unknown, type?: string) {
    this.values.push(value);
    return type ? `$${this.values.length}::${safeType(type)}` : `$${this.values.length}`;
  }
}

// ----------------------------------------------------------------------------
// Parse "select"
// ----------------------------------------------------------------------------

type ColumnField = { kind: "column"; name: string; path: string[]; asText: boolean[]; alias?: string; cast?: string };
type StarField = { kind: "star" };
type EmbedField = { kind: "embed"; relation: string; alias?: string; hint?: string; inner: boolean; node: QueryNode };
type SelectField = ColumnField | StarField | EmbedField;

type Condition =
  | { kind: "cond"; column: string; negate: boolean; op: string; modifier?: string; value: string }
  | { kind: "logic"; op: "and" | "or"; negate: boolean; children: Condition[] };

type OrderItem = { column: string; descending: boolean; nulls?: "first" | "last" };

type QueryNode = {
  fields: SelectField[];
  conditions: Condition[];
  order: OrderItem[];
  limit?: number;
  offset?: number;
};

function emptyNode(fields: SelectField[]): QueryNode {
  return { fields, conditions: [], order: [] };
}

function parseSelect(raw: string | null): SelectField[] {
  const value = (raw ?? "*").replace(/\s+(?=(?:[^"]*"[^"]*")*[^"]*$)/g, "");
  if (!value || value === "*") return [{ kind: "star" }];
  return splitTopLevel(value).map(parseSelectItem);
}

function parseSelectItem(item: string): SelectField {
  if (item === "*") return { kind: "star" };
  const paren = item.indexOf("(");
  if (paren > -1 && item.endsWith(")")) {
    let head = item.slice(0, paren);
    const inner = item.slice(paren + 1, -1);
    let alias: string | undefined;
    const colon = head.indexOf(":");
    if (colon > -1) {
      alias = head.slice(0, colon);
      head = head.slice(colon + 1);
    }
    if (head.startsWith("...")) throw new PostgrestError(400, "PGRST100", "spread embedding (...) belum didukung");
    const [relation, ...hints] = head.split("!");
    return {
      kind: "embed",
      relation,
      alias,
      hint: hints.find((hint) => hint !== "inner" && hint !== "left"),
      inner: hints.includes("inner"),
      node: emptyNode(parseSelect(inner)),
    };
  }

  let name = item;
  let cast: string | undefined;
  const castIndex = name.indexOf("::");
  if (castIndex > -1) {
    cast = safeType(name.slice(castIndex + 2));
    name = name.slice(0, castIndex);
  }
  let alias: string | undefined;
  const colon = name.indexOf(":");
  if (colon > -1) {
    alias = name.slice(0, colon);
    name = name.slice(colon + 1);
  }
  // Path JSON: kolom->kunci->>kunci
  const segments = name.split(/(->>|->)/);
  const column = segments[0];
  const path: string[] = [];
  const asText: boolean[] = [];
  for (let i = 1; i < segments.length; i += 2) {
    asText.push(segments[i] === "->>");
    path.push(segments[i + 1]);
  }
  return { kind: "column", name: column, path, asText, alias, cast };
}

// ----------------------------------------------------------------------------
// Parse filter, logika or/and, order
// ----------------------------------------------------------------------------

const FILTER_OPS = new Set([
  "eq", "neq", "gt", "gte", "lt", "lte", "like", "ilike", "match", "imatch", "is", "isdistinct", "in",
  "cs", "cd", "ov", "sl", "sr", "nxl", "nxr", "adj", "fts", "plfts", "phfts", "wfts",
]);

/** "not.in.(1,2)" -> { negate, op, value } */
function parseOperatorValue(raw: string): { negate: boolean; op: string; modifier?: string; value: string } {
  let rest = raw;
  let negate = false;
  if (rest.startsWith("not.")) {
    negate = true;
    rest = rest.slice(4);
  }
  const dot = rest.indexOf(".");
  const opToken = dot === -1 ? rest : rest.slice(0, dot);
  const value = dot === -1 ? "" : rest.slice(dot + 1);
  const match = /^([a-z]+)(?:\(([a-z_]+)\))?$/.exec(opToken);
  if (!match || !FILTER_OPS.has(match[1])) {
    throw new PostgrestError(400, "PGRST100", `"failed to parse filter (${raw})"`);
  }
  return { negate, op: match[1], modifier: match[2], value };
}

function parseLogic(op: "and" | "or", negate: boolean, raw: string): Condition {
  const body = raw.trim();
  if (!body.startsWith("(") || !body.endsWith(")")) {
    throw new PostgrestError(400, "PGRST100", `"failed to parse logic tree (${raw})"`);
  }
  const children = splitTopLevel(body.slice(1, -1)).map((item): Condition => {
    const nested = /^(not\.)?(and|or)(\(.*\))$/.exec(item);
    if (nested) return parseLogic(nested[2] as "and" | "or", Boolean(nested[1]), nested[3]);
    const dot = item.indexOf(".");
    if (dot === -1) throw new PostgrestError(400, "PGRST100", `"failed to parse logic tree (${raw})"`);
    return { kind: "cond", column: item.slice(0, dot), ...parseOperatorValue(item.slice(dot + 1)) };
  });
  return { kind: "logic", op, negate, children };
}

function parseOrder(raw: string): OrderItem[] {
  return splitTopLevel(raw).map((item) => {
    const parts = item.split(".");
    const column = parts[0];
    let descending = false;
    let nulls: "first" | "last" | undefined;
    for (const part of parts.slice(1)) {
      if (part === "desc") descending = true;
      else if (part === "asc") descending = false;
      else if (part === "nullsfirst") nulls = "first";
      else if (part === "nullslast") nulls = "last";
    }
    return { column, descending, nulls };
  });
}

const RESERVED_PARAMS = new Set(["select", "order", "limit", "offset", "on_conflict", "columns"]);

function findEmbedNode(node: QueryNode, path: string[]): QueryNode {
  let current = node;
  for (const segment of path) {
    const embed = current.fields.find(
      (field): field is EmbedField => field.kind === "embed" && (field.alias ?? field.relation) === segment,
    );
    if (!embed) throw new PostgrestError(400, "PGRST108", `'${segment}' is not an embedded resource in this request`);
    current = embed.node;
  }
  return current;
}

/** Ubah search params menjadi pohon query (filter top-level & embed). */
function parseQuery(params: URLSearchParams): QueryNode {
  const root = emptyNode(parseSelect(params.get("select")));
  for (const [key, value] of params.entries()) {
    if (RESERVED_PARAMS.has(key)) continue;
    const segments = key.split(".");
    // Logika: or / and / not.or / not.and, boleh diawali path embed: rel.or
    const logicIndex = segments.findIndex((segment, index) =>
      (segment === "or" || segment === "and") && (index === segments.length - 1),
    );
    if (logicIndex > -1) {
      const negate = segments[logicIndex - 1] === "not";
      const embedPath = segments.slice(0, negate ? logicIndex - 1 : logicIndex);
      findEmbedNode(root, embedPath).conditions.push(parseLogic(segments[logicIndex] as "and" | "or", negate, value));
      continue;
    }
    const last = segments[segments.length - 1];
    if (segments.length > 1 && (last === "order" || last === "limit" || last === "offset")) {
      const target = findEmbedNode(root, segments.slice(0, -1));
      if (last === "order") target.order = parseOrder(value);
      else if (last === "limit") target.limit = Number(value);
      else target.offset = Number(value);
      continue;
    }
    const target = findEmbedNode(root, segments.slice(0, -1));
    target.conditions.push({ kind: "cond", column: last, ...parseOperatorValue(value) });
  }
  const order = params.get("order");
  if (order) root.order = parseOrder(order);
  const limit = params.get("limit");
  if (limit !== null) root.limit = Number(limit);
  const offset = params.get("offset");
  if (offset !== null) root.offset = Number(offset);
  return root;
}

// ----------------------------------------------------------------------------
// Pembangun SQL
// ----------------------------------------------------------------------------

/** usesD3Rules: query memakai aturan baris D3 → fungsi bantunya (pg_temp) harus dibuat dulu di transaksi ini. */
type BuildContext = { schema: SchemaInfo; params: Params; access: Access; aliasCounter: number; usesD3Rules?: boolean };

type PolicyMode = "select" | "update" | "delete";

function getTable(schema: SchemaInfo, name: string): TableInfo {
  const table = schema.tables.get(name);
  if (!table) {
    throw new PostgrestError(404, "PGRST205", `Could not find the table 'public.${name}' in the schema cache`);
  }
  return table;
}

function columnRef(table: TableInfo, alias: string, column: string, access: Access) {
  if (!table.columns.has(column)) {
    throw new PostgrestError(400, "42703", `column ${table.name}.${column} does not exist`);
  }
  assertColumnAllowed(access, table.name, column);
  return `${alias}.${quoteIdent(column)}`;
}

function conditionSql(ctx: BuildContext, table: TableInfo, alias: string, condition: Condition): string {
  if (condition.kind === "logic") {
    const parts = condition.children.map((child) => conditionSql(ctx, table, alias, child));
    const joined = parts.length ? `(${parts.join(condition.op === "and" ? " and " : " or ")})` : "true";
    return condition.negate ? `not ${joined}` : joined;
  }

  const ref = columnRef(table, alias, condition.column, ctx.access);
  const type = table.columns.get(condition.column)!.type;
  const { op, value } = condition;
  let sql: string;
  switch (op) {
    case "eq": sql = `${ref} = ${ctx.params.add(value)}`; break;
    case "neq": sql = `${ref} <> ${ctx.params.add(value)}`; break;
    case "gt": sql = `${ref} > ${ctx.params.add(value)}`; break;
    case "gte": sql = `${ref} >= ${ctx.params.add(value)}`; break;
    case "lt": sql = `${ref} < ${ctx.params.add(value)}`; break;
    case "lte": sql = `${ref} <= ${ctx.params.add(value)}`; break;
    case "like": sql = `${ref}::text like ${ctx.params.add(value.replace(/\*/g, "%"))}`; break;
    case "ilike": sql = `${ref}::text ilike ${ctx.params.add(value.replace(/\*/g, "%"))}`; break;
    case "match": sql = `${ref}::text ~ ${ctx.params.add(value)}`; break;
    case "imatch": sql = `${ref}::text ~* ${ctx.params.add(value)}`; break;
    case "isdistinct": sql = `${ref} is distinct from ${ctx.params.add(value)}`; break;
    case "is": {
      const normalized = value.toLowerCase();
      const literal = { null: "null", true: "true", false: "false", unknown: "unknown", not_null: "not null" }[normalized];
      if (!literal) throw new PostgrestError(400, "PGRST100", `"failed to parse filter (is.${value})"`);
      sql = `${ref} is ${literal}`;
      break;
    }
    case "in": {
      const inner = value.startsWith("(") && value.endsWith(")") ? value.slice(1, -1) : value;
      const items = inner === "" ? [] : splitTopLevel(inner).map(unquote);
      sql = items.length ? `${ref} = any(${ctx.params.add(items, `${type}[]`)})` : "false";
      break;
    }
    case "cs": sql = `${ref} @> ${ctx.params.add(value, type)}`; break;
    case "cd": sql = `${ref} <@ ${ctx.params.add(value, type)}`; break;
    case "ov": {
      const arrayValue = value.startsWith("(") ? `{${value.slice(1, -1)}}` : value;
      sql = `${ref} && ${ctx.params.add(arrayValue, type)}`;
      break;
    }
    case "sl": sql = `${ref} << ${ctx.params.add(value, type)}`; break;
    case "sr": sql = `${ref} >> ${ctx.params.add(value, type)}`; break;
    case "nxl": sql = `${ref} &< ${ctx.params.add(value, type)}`; break;
    case "nxr": sql = `${ref} &> ${ctx.params.add(value, type)}`; break;
    case "adj": sql = `${ref} -|- ${ctx.params.add(value, type)}`; break;
    case "fts":
    case "plfts":
    case "phfts":
    case "wfts": {
      const fn = { fts: "to_tsquery", plfts: "plainto_tsquery", phfts: "phraseto_tsquery", wfts: "websearch_to_tsquery" }[op];
      const config = condition.modifier ? `${ctx.params.add(condition.modifier)}::regconfig, ` : "";
      const vector = type === "tsvector" ? ref : `to_tsvector(${config}${ref}::text)`;
      sql = `${vector} @@ ${fn}(${config}${ctx.params.add(value)})`;
      break;
    }
    default:
      throw new PostgrestError(400, "PGRST100", `operator ${op} belum didukung`);
  }
  return condition.negate ? `not (${sql})` : sql;
}

type ResolvedEmbed = { target: TableInfo; many: boolean; pairs: { child: string; parent: string }[] };

function resolveEmbed(schema: SchemaInfo, parent: TableInfo, field: EmbedField): ResolvedEmbed {
  const { relation, hint } = field;
  type Candidate = { fk: ForeignKey; many: boolean; target: string };
  const candidates: Candidate[] = [];
  for (const fk of schema.foreignKeys) {
    // banyak-ke-satu: parent punya FK ke relation (atau relation = nama kolom FK / nama constraint)
    if (fk.table === parent.name && (fk.refTable === relation || fk.name === relation || (fk.columns.length === 1 && fk.columns[0] === relation))) {
      candidates.push({ fk, many: false, target: fk.refTable });
    }
    // satu-ke-banyak: relation punya FK ke parent
    if (fk.refTable === parent.name && (fk.table === relation || fk.name === relation)) {
      candidates.push({ fk, many: true, target: fk.table });
    }
  }
  let filtered = candidates;
  if (hint) {
    filtered = candidates.filter(
      (candidate) =>
        candidate.fk.name === hint ||
        candidate.target === hint ||
        (candidate.fk.columns.length === 1 && candidate.fk.columns[0] === hint),
    );
  }
  // Relasi ke diri sendiri tanpa hint: utamakan banyak-ke-satu (seperti kolom "parent").
  filtered.sort((a, b) => Number(a.many) - Number(b.many));
  const chosen = filtered[0];
  if (!chosen) {
    throw new PostgrestError(
      400,
      "PGRST200",
      `Could not find a relationship between '${parent.name}' and '${relation}' in the schema cache`,
    );
  }
  const target = getTable(schema, chosen.target);
  const pairs = chosen.fk.columns.map((column, index) =>
    chosen.many
      ? { child: column, parent: chosen.fk.refColumns[index] }
      : { child: chosen.fk.refColumns[index], parent: column },
  );
  return { target, many: chosen.many, pairs };
}

function joinSql(resolved: ResolvedEmbed, childAlias: string, parentAlias: string) {
  return resolved.pairs
    .map((pair) => `${childAlias}.${quoteIdent(pair.child)} = ${parentAlias}.${quoteIdent(pair.parent)}`)
    .join(" and ");
}

function orderSql(table: TableInfo, alias: string, order: OrderItem[], access: Access) {
  if (!order.length) return "";
  return ` order by ${order
    .map((item) => {
      const ref = columnRef(table, alias, item.column, access);
      return `${ref} ${item.descending ? "desc" : "asc"}${item.nulls ? ` nulls ${item.nulls}` : ""}`;
    })
    .join(", ")}`;
}

function limitSql(node: QueryNode) {
  let sql = "";
  if (node.limit !== undefined && Number.isFinite(node.limit)) sql += ` limit ${Math.max(0, Math.floor(node.limit))}`;
  if (node.offset !== undefined && Number.isFinite(node.offset)) sql += ` offset ${Math.max(0, Math.floor(node.offset))}`;
  return sql;
}

/** Sumber FROM untuk tabel: tabel asli, atau subquery untuk view D4 yang ditiru (lib/neon/d4-rules.ts). */
function relationSql(table: TableInfo) {
  const virtual = VIRTUAL_RELATIONS[table.name];
  return virtual ? `(${virtual.sql})` : `public.${quoteIdent(table.name)}`;
}

/** Ekspresi policy D3 memakai nama tabelnya sendiri (mis. b2_register.id); di query kita tabel diberi alias. */
function qualifyPolicy(expression: string, table: string, alias: string) {
  return expression.replace(new RegExp(`(?<![\\w.])${table}\\.`, "g"), `${alias}.`);
}

/**
 * Filter baris pengganti RLS bagi user login biasa (bukan kunci server, bukan tamu):
 *  - D4: lib/neon/d4-rules.ts
 *  - D3 + b2_register: aturan RLS asli D3 (lib/neon/ported-functions.ts, dibuat scripts/generate-neon-d3-rules.mjs)
 */
function rowFilterSql(ctx: BuildContext, table: TableInfo, alias: string, mode: PolicyMode = "select"): string | null {
  if (ctx.access.role !== "authenticated") return null;
  if (isD4Table(table.name)) return mode === "select" ? d4ReadFilterSql(table.name, alias) : null;
  const policies = D3_POLICIES[table.name];
  if (!policies) return null;
  ctx.usesD3Rules = true;
  const expressions = mode === "select"
    ? policies.select
    : mode === "delete"
      ? policies.delete
      : policies.update.map((policy) => policy.using).filter((value): value is string => Boolean(value));
  // RLS aktif tanpa aturan yang cocok = tidak ada baris yang boleh disentuh.
  if (!expressions.length) return "false";
  return `(${expressions.map((expression) => `(${qualifyPolicy(expression, table.name, alias)})`).join(" or ")})`;
}

/** Daftar kolom SELECT (ekspresi AS "kunci") untuk node pada tabel/alias tertentu. */
function selectListSql(ctx: BuildContext, node: QueryNode, table: TableInfo, alias: string): string {
  const items: string[] = [];
  for (const field of node.fields) {
    if (field.kind === "star") {
      for (const column of table.columnOrder) {
        if (isHidden(table.name, column)) continue;
        if (ctx.access.role === "anon" && !ANON_READ_COLUMNS[table.name]?.has(column)) continue;
        items.push(`${alias}.${quoteIdent(column)} as ${quoteIdent(column)}`);
      }
      continue;
    }
    if (field.kind === "column") {
      let expression = columnRef(table, alias, field.name, ctx.access);
      field.path.forEach((key, index) => {
        expression = `${expression}${field.asText[index] ? "->>" : "->"}${ctx.params.add(key)}::text`;
      });
      if (field.path.length) expression = `(${expression})`;
      if (field.cast) expression = `${expression}::${field.cast}`;
      const key = field.alias ?? (field.path.length ? field.path[field.path.length - 1] : field.name);
      items.push(`${expression} as ${quoteIdent(key)}`);
      continue;
    }
    // embed
    const resolved = resolveEmbed(ctx.schema, table, field);
    assertTableAccess(ctx.access, resolved.target.name, false);
    const childAlias = `t${++ctx.aliasCounter}`;
    const rowAlias = `_e${ctx.aliasCounter}`;
    const childSelect = selectListSql(ctx, field.node, resolved.target, childAlias);
    const where = [joinSql(resolved, childAlias, alias), ...field.node.conditions.map((c) => conditionSql(ctx, resolved.target, childAlias, c))];
    const childFilter = rowFilterSql(ctx, resolved.target, childAlias);
    if (childFilter) where.push(childFilter);
    const from = `from ${relationSql(resolved.target)} ${childAlias} where ${where.join(" and ")}`;
    const key = quoteIdent(field.alias ?? field.relation);
    if (resolved.many) {
      const inner = `select ${childSelect} ${from}${orderSql(resolved.target, childAlias, field.node.order, ctx.access)}${limitSql(field.node)}`;
      items.push(`coalesce((select jsonb_agg(to_jsonb(${rowAlias})) from (${inner}) ${rowAlias}), '[]'::jsonb) as ${key}`);
    } else {
      items.push(`(select to_jsonb(${rowAlias}) from (select ${childSelect} ${from} limit 1) ${rowAlias}) as ${key}`);
    }
  }
  if (!items.length) throw new PostgrestError(400, "PGRST100", "select kosong");
  return items.join(", ");
}

/** Kondisi WHERE top-level, termasuk syarat !inner pada embed. */
function whereSql(ctx: BuildContext, node: QueryNode, table: TableInfo, alias: string, mode: PolicyMode = "select"): string {
  const parts = node.conditions.map((condition) => conditionSql(ctx, table, alias, condition));
  const filter = rowFilterSql(ctx, table, alias, mode);
  if (filter) parts.push(filter);
  for (const field of node.fields) {
    if (field.kind !== "embed" || !field.inner) continue;
    const resolved = resolveEmbed(ctx.schema, table, field);
    const childAlias = `t${++ctx.aliasCounter}`;
    const childWhere = [joinSql(resolved, childAlias, alias), ...field.node.conditions.map((c) => conditionSql(ctx, resolved.target, childAlias, c))];
    const childFilter = rowFilterSql(ctx, resolved.target, childAlias);
    if (childFilter) childWhere.push(childFilter);
    parts.push(`exists (select 1 from ${relationSql(resolved.target)} ${childAlias} where ${childWhere.join(" and ")})`);
  }
  return parts.length ? ` where ${parts.join(" and ")}` : "";
}

// ----------------------------------------------------------------------------
// Encode nilai untuk insert/update
// ----------------------------------------------------------------------------

function encodeValue(value: unknown, type: string) {
  if (value === null || value === undefined) return null;
  const isJson = type === "json" || type === "jsonb";
  if (isJson) return JSON.stringify(value);
  if (typeof value === "object" && !Array.isArray(value)) return JSON.stringify(value);
  return value;
}

// ----------------------------------------------------------------------------
// Eksekusi
// ----------------------------------------------------------------------------

export type PostgrestResult = { status: number; body: unknown; contentRange?: string; empty?: boolean };

type Prefer = { returnRepresentation: boolean; count?: string; resolution?: "merge" | "ignore"; missingDefault: boolean };

function parsePrefer(header: string | null): Prefer {
  const value = header ?? "";
  return {
    returnRepresentation: /return=representation/.test(value),
    count: /count=(exact|planned|estimated)/.exec(value)?.[1],
    resolution: /resolution=merge-duplicates/.test(value) ? "merge" : /resolution=ignore-duplicates/.test(value) ? "ignore" : undefined,
    missingDefault: /missing=default/.test(value),
  };
}

function wantsSingleObject(accept: string | null) {
  return Boolean(accept && accept.includes("application/vnd.pgrst.object+json"));
}

function singleOrError(rows: unknown[]) {
  if (rows.length !== 1) {
    throw new PostgrestError(
      406,
      "PGRST116",
      "JSON object requested, multiple (or no) rows returned",
      `The result contains ${rows.length} rows`,
    );
  }
  return rows[0];
}

function contentRange(offset: number, rowCount: number, total?: number | null) {
  const range = rowCount > 0 ? `${offset}-${offset + rowCount - 1}` : "*";
  return `${range}/${total ?? "*"}`;
}

export type TableRequest = {
  method: string;
  table: string;
  params: URLSearchParams;
  headers: Headers;
  body: unknown;
};

/** Aturan tulis D4 (pengganti RLS "with check" + default kolom pelaku). Mengubah rows di tempat. */
async function applyD4InsertRules(client: NeonTableQuery, table: TableInfo, rows: Record<string, unknown>[]) {
  const identity = await client.query<{ role: string | null; me: string | null; sub: string | null }>(
    `select ${D4_ROLE_SQL} as role, ${D4_ME_SQL} as me, nullif(current_setting('request.jwt.claim.sub', true), '') as sub`,
  );
  const { role, me, sub } = identity.rows[0] ?? { role: null, me: null, sub: null };
  const parent = historyParent(table.name);
  let owners = new Map<string, string>();
  if (parent) {
    const ids = rows.map((row) => String(row[parent.key] ?? "")).filter(Boolean);
    const result = await client.query<{ id: string; employee_id: string }>(
      `select id::text, employee_id::text from public.${quoteIdent(parent.parent)} where id::text = any($1::text[])`,
      [ids],
    );
    owners = new Map(result.rows.map((row) => [row.id, row.employee_id]));
  }
  const denied = prepareD4Insert(table.name, rows, { role, me, sub: sub ?? "" }, new Set(table.columns.keys()), (row) =>
    parent ? owners.get(String(row[parent.key] ?? "")) : null,
  );
  if (denied) throw new PostgrestError(403, "42501", denied);
}

/**
 * schema wajib dimuat pemanggil SEBELUM transaksi dibuka (lihat handler.ts): memuat skema butuh koneksi pool
 * tersendiri, dan kalau dilakukan di dalam transaksi, request paralel bisa saling menunggu koneksi (deadlock pool).
 */
export async function executeTableRequest(client: NeonTableQuery, access: Access, request: TableRequest, schema: SchemaInfo): Promise<PostgrestResult> {
  const table = getTable(schema, request.table);
  const method = request.method.toUpperCase();
  const write = !["GET", "HEAD"].includes(method);
  assertTableAccess(access, table.name, write);

  const prefer = parsePrefer(request.headers.get("prefer"));
  const single = wantsSingleObject(request.headers.get("accept"));
  const node = parseQuery(request.params);
  const ctx: BuildContext = { schema, params: new Params(), access, aliasCounter: 0 };
  const source = relationSql(table);
  if (write && VIRTUAL_RELATIONS[table.name]) {
    throw new PostgrestError(405, "PGRST117", `${table.name} hanya bisa dibaca`);
  }
  // D4 dirancang insert-only (riwayat lewat tabel *_versions): ubah/hapus langsung hanya untuk kode server.
  if (isD4Table(table.name) && access.role !== "service_role" && (method === "PATCH" || method === "DELETE")) {
    throw new PostgrestError(403, "42501", `permission denied for table ${table.name}`, null, "Data D4 tidak dapat diubah atau dihapus langsung.");
  }

  if (method === "GET" || method === "HEAD") {
    const where = whereSql(ctx, node, table, "t0");
    const selectList = selectListSql(ctx, node, table, "t0");
    if (ctx.usesD3Rules) await client.query(PORTED_FUNCTIONS_SQL);
    const sql = `select to_jsonb(_r) as r from (select ${selectList} from ${source} t0${where}${orderSql(table, "t0", node.order, access)}${limitSql(node)}) _r`;
    const rows = method === "HEAD" ? [] : (await client.query<{ r: unknown }>(sql, ctx.params.values)).rows.map((row) => row.r);

    let total: number | null = null;
    if (prefer.count || method === "HEAD") {
      const countCtx: BuildContext = { schema, params: new Params(), access, aliasCounter: 0 };
      const countWhere = whereSql(countCtx, node, table, "t0");
      if (countCtx.usesD3Rules && !ctx.usesD3Rules) await client.query(PORTED_FUNCTIONS_SQL);
      const countResult = await client.query<{ c: string }>(`select count(*)::bigint as c from ${source} t0${countWhere}`, countCtx.params.values);
      total = Number(countResult.rows[0]?.c ?? 0);
    }
    const range = contentRange(node.offset ?? 0, rows.length, total);
    if (method === "HEAD") return { status: 200, body: null, contentRange: range, empty: true };
    return { status: 200, body: single ? singleOrError(rows) : rows, contentRange: range };
  }

  let mutation: string;
  if (method === "POST") {
    const rows = (Array.isArray(request.body) ? request.body : [request.body]) as Record<string, unknown>[];
    if (!rows.length || rows.some((row) => !row || typeof row !== "object")) {
      throw new PostgrestError(400, "PGRST102", "Empty or invalid json");
    }
    if (isD4Table(table.name) && access.role !== "service_role") {
      await applyD4InsertRules(client, table, rows);
    }
    const columnsParam = request.params.get("columns");
    const columns = columnsParam
      ? Array.from(new Set([
          ...columnsParam.split(",").map((column) => column.replace(/"/g, "").trim()).filter(Boolean),
          // Kolom pelaku D4 yang diisi applyD4InsertRules tidak ada di parameter columns dari supabase-js.
          ...(isD4Table(table.name) ? ["actor_auth_user_id", "actor_employee_id"].filter((column) => table.columns.has(column) && column in rows[0]) : []),
        ]))
      : Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
    for (const column of columns) {
      if (!table.columns.has(column)) {
        throw new PostgrestError(400, "PGRST204", `Could not find the '${column}' column of '${table.name}' in the schema cache`);
      }
      assertColumnAllowed(access, table.name, column);
    }
    const values = rows.map(
      (row) =>
        `(${columns
          .map((column) => {
            const type = table.columns.get(column)!.type;
            if (!(column in row)) return prefer.missingDefault || !columnsParam ? "default" : "null";
            return ctx.params.add(encodeValue(row[column], type), type);
          })
          .join(", ")})`,
    );
    let conflict = "";
    if (prefer.resolution) {
      const target = request.params.get("on_conflict")?.split(",").map((column) => column.trim()).filter(Boolean) ?? table.primaryKey;
      if (!target.length) throw new PostgrestError(400, "PGRST100", "upsert butuh on_conflict atau primary key");
      target.forEach((column) => columnRef(table, "t0", column, access));
      const updates = columns.filter((column) => !target.includes(column));
      conflict =
        prefer.resolution === "ignore" || !updates.length
          ? ` on conflict (${target.map(quoteIdent).join(", ")}) do nothing`
          : ` on conflict (${target.map(quoteIdent).join(", ")}) do update set ${updates
              .map((column) => `${quoteIdent(column)} = excluded.${quoteIdent(column)}`)
              .join(", ")}`;
    }
    const columnList = columns.length ? `(${columns.map(quoteIdent).join(", ")})` : "";
    const valuesSql = columns.length ? `values ${values.join(", ")}` : "default values";
    mutation = `insert into ${source} as t0 ${columnList} ${valuesSql}${conflict} returning t0.*`;
  } else if (method === "PATCH") {
    const patch = request.body as Record<string, unknown> | null;
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) throw new PostgrestError(400, "PGRST102", "Empty or invalid json");
    const sets = Object.entries(patch).map(([column, value]) => {
      if (!table.columns.has(column)) {
        throw new PostgrestError(400, "PGRST204", `Could not find the '${column}' column of '${table.name}' in the schema cache`);
      }
      assertColumnAllowed(access, table.name, column);
      const type = table.columns.get(column)!.type;
      return `${quoteIdent(column)} = ${ctx.params.add(encodeValue(value, type), type)}`;
    });
    if (!sets.length) return { status: prefer.returnRepresentation ? 200 : 204, body: prefer.returnRepresentation ? [] : null, empty: !prefer.returnRepresentation };
    mutation = `update ${source} as t0 set ${sets.join(", ")}${whereSql(ctx, { ...node, fields: [] }, table, "t0", "update")} returning t0.*`;
  } else if (method === "DELETE") {
    mutation = `delete from ${source} as t0${whereSql(ctx, { ...node, fields: [] }, table, "t0", "delete")} returning t0.*`;
  } else {
    throw new PostgrestError(405, "PGRST117", `Unsupported HTTP method: ${method}`);
  }

  const created = method === "POST";

  // Tabel dengan aturan baris D3: baris hasil tulis dicek dengan "WITH CHECK" sebelum transaksi disimpan.
  const d3Policies = access.role === "authenticated" ? D3_POLICIES[table.name] : undefined;
  if (d3Policies) {
    await client.query(PORTED_FUNCTIONS_SQL);
    const written = await client.query<{ rows: unknown[] }>(
      `with _mut as (${mutation}) select coalesce(jsonb_agg(to_jsonb(_mut)), '[]'::jsonb) as rows from _mut`,
      ctx.params.values,
    );
    const writtenRows = written.rows[0]?.rows ?? [];
    const checks = method === "POST"
      ? d3Policies.insert
      : method === "PATCH"
        ? d3Policies.update.map((policy) => policy.check).filter((value): value is string => Boolean(value))
        : [];
    if (writtenRows.length && method !== "DELETE") {
      const allowed = checks.length ? checks.map((check) => `(${check})`).join(" or ") : "false";
      const verdict = await client.query<{ bad: number }>(
        `select count(*)::int as bad from jsonb_populate_recordset(null::public.${quoteIdent(table.name)}, $1::jsonb) as ${quoteIdent(table.name)}
         where not coalesce((${allowed}), false)`,
        [JSON.stringify(writtenRows)],
      );
      if ((verdict.rows[0]?.bad ?? 0) > 0) {
        throw new PostgrestError(403, "42501", `new row violates row-level security policy for table "${table.name}"`);
      }
    }
    if (!prefer.returnRepresentation) {
      return { status: created ? 201 : 204, body: null, empty: true, contentRange: contentRange(0, writtenRows.length, prefer.count ? writtenRows.length : null) };
    }
    const outputCtx: BuildContext = { schema, params: new Params(), access, aliasCounter: 0 };
    const selectList = selectListSql(outputCtx, node, table, "t0");
    const rowsParam = outputCtx.params.add(JSON.stringify(writtenRows), "jsonb");
    const rows = (
      await client.query<{ r: unknown }>(
        `select to_jsonb(_r) as r from (select ${selectList} from jsonb_populate_recordset(null::public.${quoteIdent(table.name)}, ${rowsParam}) t0) _r`,
        outputCtx.params.values,
      )
    ).rows.map((row) => row.r);
    return { status: created ? 201 : 200, body: single ? singleOrError(rows) : rows, contentRange: contentRange(0, rows.length, prefer.count ? rows.length : null) };
  }

  if (!prefer.returnRepresentation) {
    const result = await client.query<{ c: string }>(`with _mut as (${mutation}) select count(*)::bigint as c from _mut`, ctx.params.values);
    const count = Number(result.rows[0]?.c ?? 0);
    return { status: created ? 201 : 204, body: null, empty: true, contentRange: contentRange(0, count, prefer.count ? count : null) };
  }

  // Kolom hasil: pakai "select" dari URL (boleh embed) terhadap baris yang baru ditulis.
  const selectList = selectListSql(ctx, node, table, "t0");
  if (ctx.usesD3Rules) await client.query(PORTED_FUNCTIONS_SQL);
  const rows = (
    await client.query<{ r: unknown }>(`with _mut as (${mutation}) select to_jsonb(_r) as r from (select ${selectList} from _mut t0) _r`, ctx.params.values)
  ).rows.map((row) => row.r);
  return {
    status: created ? 201 : 200,
    body: single ? singleOrError(rows) : rows,
    contentRange: contentRange(0, rows.length, prefer.count ? rows.length : null),
  };
}

// ----------------------------------------------------------------------------
// RPC
// ----------------------------------------------------------------------------

/** Fungsi public yang boleh dipanggil sebagai RPC (bukan fungsi internal/pgcrypto/trigger). */
const PUBLIC_RPC_PATTERN = /^(d1|d2|d3)_/;

export async function executeRpc(
  client: NeonTableQuery,
  access: Access,
  name: string,
  args: Record<string, unknown>,
  headers: Headers,
): Promise<PostgrestResult> {
  if (access.role === "anon") {
    throw new PostgrestError(401, "42501", `permission denied for function ${name}`, null, "Login diperlukan.");
  }
  let schemaName: "public" | "pg_temp";
  if (PORTED_RPC_NAMES.has(name)) {
    await client.query(PORTED_FUNCTIONS_SQL);
    schemaName = "pg_temp";
  } else if (D4_PORTED_RPC_NAMES.includes(name)) {
    await client.query(D4_PORTED_FUNCTIONS_SQL);
    schemaName = "pg_temp";
  } else if (PUBLIC_RPC_PATTERN.test(name)) {
    if (access.role !== "service_role" && isStaffOnlyTable(name) && !isHrOrManager(access.appRole)) {
      throw new PostgrestError(403, "42501", `permission denied for function ${name}`, null, "Fitur ini hanya untuk HR atau Manager.");
    }
    schemaName = "public";
  } else {
    throw new PostgrestError(404, "PGRST202", `Could not find the function public.${name} in the schema cache`);
  }

  const fn = await getFunction(client, schemaName, name);
  if (!fn || fn.returnType === "trigger") {
    throw new PostgrestError(404, "PGRST202", `Could not find the function public.${name} in the schema cache`);
  }

  const params = new Params();
  const argSql = Object.entries(args ?? {}).map(([key, value]) => {
    const arg = fn.args.find((candidate) => candidate.name === key);
    if (!arg) {
      throw new PostgrestError(404, "PGRST202", `Could not find the function public.${name}(${Object.keys(args).join(", ")}) in the schema cache`);
    }
    return `${quoteIdent(key)} => ${params.add(encodeValue(value, arg.type), arg.type)}`;
  });
  const call = `${schemaName}.${quoteIdent(name)}(${argSql.join(", ")})`;
  const single = wantsSingleObject(headers.get("accept"));

  if (fn.returnType === "void") {
    await client.query(`select ${call}`, params.values);
    return { status: 204, body: null, empty: true };
  }
  const composite = fn.returnTypeKind === "c" || fn.returnType === "record";
  if (fn.returnsSet) {
    const sql = composite
      ? `select to_jsonb(_r) as r from ${call} as _r`
      : `select to_jsonb(_r.v) as r from ${call} as _r(v)`;
    const rows = (await client.query<{ r: unknown }>(sql, params.values)).rows.map((row) => row.r);
    return { status: 200, body: single ? singleOrError(rows) : rows };
  }
  if (composite) {
    const rows = (await client.query<{ r: unknown }>(`select to_jsonb(_r) as r from ${call} as _r`, params.values)).rows;
    return { status: 200, body: rows[0]?.r ?? null };
  }
  const result = await client.query<{ r: unknown }>(`select to_jsonb(${call}) as r`, params.values);
  return { status: 200, body: result.rows[0]?.r ?? null };
}
