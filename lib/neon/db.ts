// Koneksi Postgres ke Neon (server saja).
import { Pool, type PoolClient } from "pg";

type NeonGlobal = typeof globalThis & { __neonPool?: Pool };

export function getPool() {
  const g = globalThis as NeonGlobal;
  if (!g.__neonPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL belum diisi di .env.local");
    g.__neonPool = new Pool({
      // Hapus parameter libpq yang tidak dipahami node-postgres; SSL tetap wajib.
      // sslmode=require di pg sudah berarti verify-full; tulis eksplisit supaya tidak muncul SECURITY WARNING.
      connectionString: connectionString
        .replace(/([?&])channel_binding=[^&]*&?/, "$1")
        .replace(/sslmode=(require|prefer|verify-ca)/, "sslmode=verify-full")
        .replace(/[?&]$/, ""),
      ssl: { rejectUnauthorized: true },
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 15_000,
    });
  }
  return g.__neonPool;
}

/** Klaim yang dibaca SQL lewat current_setting('request.jwt.claim.sub') — pengganti auth.uid() Supabase. */
export type RequestClaims = { sub?: string; role: string; session_id?: string; email?: string };

/**
 * Jalankan fn dalam satu transaksi. Zona waktu UTC (sama seperti Supabase) dan klaim login
 * dipasang per transaksi, jadi fungsi SQL yang membaca "user saat ini" tetap bekerja.
 */
export async function withTransaction<T>(
  claims: RequestClaims,
  fn: (client: PoolClient) => Promise<T>,
  options: { rollback?: boolean } = {},
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("begin");
    await client.query(
      `select set_config('TimeZone', 'UTC', true),
              set_config('request.jwt.claim.sub', $1, true),
              set_config('request.jwt.claim.role', $2, true),
              set_config('request.jwt.claims', $3, true)`,
      [claims.sub ?? "", claims.role, JSON.stringify(claims)],
    );
    const result = await fn(client);
    // Prefer: tx=rollback (PostgREST) -> jalankan lalu batalkan; berguna untuk uji coba tanpa mengubah data.
    await client.query(options.rollback ? "rollback" : "commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
