import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/lib/generated/prisma/client";
import { getPool, type RequestClaims } from "@/lib/neon/db";

const prismaGlobal = globalThis as typeof globalThis & { __hrmsPrisma?: PrismaClient };

/** Shared Prisma Client for all HRMS modules (D1–D4) backed by the Neon pg pool. */
export function getPrisma() {
  prismaGlobal.__hrmsPrisma ??= new PrismaClient({
    adapter: new PrismaPg(getPool()),
    errorFormat: "minimal",
  });
  return prismaGlobal.__hrmsPrisma;
}

/** The existing REST query builder returns rows from parameterized SQL. */
export type NeonTableQuery = {
  query<Row>(sql: string, params?: unknown[]): Promise<{ rows: Row[] }>;
};

export async function withPrismaTransaction<T>(
  claims: RequestClaims,
  run: (client: NeonTableQuery) => Promise<T>,
  { rollback = false }: { rollback?: boolean } = {},
): Promise<T> {
  // Throwing this marker tells Prisma to roll back even when the request succeeded.
  const rollbackMarker = new Error("Rollback requested by the client");
  let result: { value: T } | undefined;
  try {
    return await getPrisma().$transaction(async (tx) => {
      await tx.$queryRaw`
        select set_config('TimeZone', 'UTC', true),
               set_config('request.jwt.claim.sub', ${claims.sub ?? ""}, true),
               set_config('request.jwt.claim.role', ${claims.role}, true),
               set_config('request.jwt.claims', ${JSON.stringify(claims)}, true)
      `;

      const value = await run({
        async query<Row>(sql: string, params: unknown[] = []) {
          // SQL is compiled from the database schema by postgrest.ts.
          // Request values are bound separately as PostgreSQL parameters.
          if (params.length === 0 && /^\s*(?:--[^\n]*\n\s*)*create\s+/i.test(sql)) {
            await tx.$executeRawUnsafe(sql);
            return { rows: [] as Row[] };
          }
          if (params.length === 0) {
            return { rows: await tx.$queryRawUnsafe<Row[]>(sql) };
          }
          return { rows: await tx.$queryRawUnsafe<Row[]>(sql, ...params) };
        },
      });
      if (rollback) {
        result = { value };
        throw rollbackMarker;
      }
      return value;
    }, { maxWait: 15_000, timeout: 60_000 });
  } catch (error) {
    if (error === rollbackMarker && result) return result.value;
    const prismaError = error as {
      code?: string;
      meta?: {
        code?: string;
        message?: string;
        driverAdapterError?: { cause?: { originalCode?: string; originalMessage?: string } };
      };
    };
    if (prismaError?.code === "P2010") {
      // Preserve the PostgreSQL code used by existing D1–D4 API error handling.
      const driverError = prismaError.meta?.driverAdapterError?.cause;
      const code = driverError?.originalCode ?? prismaError.meta?.code;
      const message = driverError?.originalMessage ?? prismaError.meta?.message;
      if (code) throw Object.assign(new Error(message ?? "Database error", { cause: error }), { code });
    }
    throw error;
  }
}
