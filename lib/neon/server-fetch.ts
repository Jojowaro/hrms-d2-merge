// fetch versi server: request ke NEON_API_BASE dijalankan langsung di proses ini (tanpa HTTP),
// request lain diteruskan ke fetch biasa.
import { isNeonApiUrl } from "@/lib/neon/config";
import { handleNeonRequest } from "@/lib/neon/handler";

type FetchGlobal = typeof globalThis & { __neonOriginalFetch?: typeof fetch };

function originalFetch(): typeof fetch {
  const g = globalThis as FetchGlobal;
  return g.__neonOriginalFetch ?? g.fetch;
}

function requestUrl(input: RequestInfo | URL) {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

export const neonServerFetch: typeof fetch = async (input, init) => {
  if (!isNeonApiUrl(requestUrl(input))) return originalFetch()(input, init);
  const request = input instanceof Request ? new Request(input, init) : new Request(requestUrl(input), init);
  return handleNeonRequest(request);
};

/**
 * Pasang neonServerFetch sebagai fetch global di server, supaya kode D2 yang memanggil
 * fetch(`${SUPABASE_URL}/rest/v1/...`) secara langsung juga diarahkan ke Neon.
 */
export function installGlobalNeonFetch() {
  const g = globalThis as FetchGlobal;
  if (g.__neonOriginalFetch) return;
  g.__neonOriginalFetch = g.fetch;
  g.fetch = neonServerFetch;
}
