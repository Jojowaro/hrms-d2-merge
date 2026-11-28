// Ketahanan koneksi ke data Squad D3 (kartu Planka "Engine Kalkulasi & Matriks Gap Analysis"):
//  - Retry Policy: maksimal 3x percobaan ulang dengan exponential backoff (200ms, 400ms, 800ms)
//    hanya untuk gangguan koneksi/server (bukan error izin atau query).
//  - Circuit Breaker: setelah 3 kegagalan beruntun, permintaan ke D3 langsung ditolak selama 30 detik
//    supaya tidak membanjiri layanan D3 yang sedang down.

type QueryResult<T> = { data: T | null; error: { message?: string; code?: string; status?: number } | null };

const MAX_RETRIES = 3;
const BASE_DELAY_MS = 200;
const FAILURE_THRESHOLD = 3;
const OPEN_MS = 30_000;

const breaker = { failures: 0, openUntil: 0 };

export class D3UnavailableError extends Error {
  retryAfterSeconds: number;
  constructor(retryAfterSeconds: number) {
    super(`Layanan data karyawan Squad D3 sedang tidak tersedia. Coba lagi dalam ${retryAfterSeconds} detik.`);
    this.name = "D3UnavailableError";
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

function isTransient(error: { message?: string; code?: string; status?: number } | null | unknown) {
  if (!error) return false;
  const err = error as { message?: string; code?: string; status?: number };
  const text = `${err.message || ""} ${err.code || ""}`;
  return (typeof err.status === "number" && err.status >= 500) || /fetch failed|network|timeout|ECONN|ETIMEDOUT|ENOTFOUND|socket|502|503|504/i.test(text);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function d3BreakerState() {
  const now = Date.now();
  return { failures: breaker.failures, open: breaker.openUntil > now, retryAfterSeconds: Math.max(0, Math.ceil((breaker.openUntil - now) / 1000)) };
}

/**
 * Jalankan query ke D3 dengan retry + circuit breaker.
 * `run` harus membuat query baru setiap dipanggil (builder Supabase dieksekusi ulang tiap percobaan).
 */
export async function callD3<T>(label: string, run: () => PromiseLike<QueryResult<T>>): Promise<QueryResult<T>> {
  const state = d3BreakerState();
  if (state.open) throw new D3UnavailableError(state.retryAfterSeconds);

  let last: QueryResult<T> | null = null;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      last = await run();
    } catch (thrown) {
      last = { data: null, error: { message: thrown instanceof Error ? thrown.message : String(thrown) } };
    }
    if (!last.error || !isTransient(last.error)) {
      breaker.failures = 0;
      return last;
    }
    if (attempt < MAX_RETRIES) {
      const delay = BASE_DELAY_MS * 2 ** attempt;
      console.warn(`[D3 retry] ${label}: percobaan ${attempt + 1} gagal (${last.error.message}); ulang dalam ${delay}ms`);
      await sleep(delay);
    }
  }

  breaker.failures += 1;
  if (breaker.failures >= FAILURE_THRESHOLD) {
    breaker.openUntil = Date.now() + OPEN_MS;
    console.error(`[D3 circuit breaker] terbuka ${OPEN_MS / 1000} detik setelah ${breaker.failures} kegagalan beruntun (${label}).`);
  }
  return last as QueryResult<T>;
}
