// Ambil SEMUA posisi dari /api/d1/positions (API membatasi 100 baris per halaman).
// Dipakai halaman Posisi, Definisi KPI, dan Laporan supaya data di atas 100 posisi tidak hilang diam-diam.

const PAGE_SIZE = 100;

type PositionsPage<T> = {
  success: boolean;
  data?: { total?: number; positions?: T[] };
  error?: { message?: string };
};

export async function fetchAllPositions<T = Record<string, unknown>>(extraQuery = ""): Promise<T[]> {
  const url = (page: number) => `/api/d1/positions?limit=${PAGE_SIZE}&page=${page}${extraQuery ? `&${extraQuery}` : ""}`;

  const firstRes = await fetch(url(1));
  const first = (await firstRes.json()) as PositionsPage<T>;
  if (!firstRes.ok || !first.success) {
    throw new Error(first.error?.message || "Gagal memuat data posisi.");
  }

  const positions = [...(first.data?.positions ?? [])];
  const total = first.data?.total ?? positions.length;
  const pageCount = Math.ceil(total / PAGE_SIZE);
  if (pageCount <= 1) return positions;

  // Halaman berikutnya diambil paralel lalu digabung sesuai urutan halaman.
  const rest = await Promise.all(
    Array.from({ length: pageCount - 1 }, async (_, index) => {
      const res = await fetch(url(index + 2));
      const json = (await res.json()) as PositionsPage<T>;
      if (!res.ok || !json.success) throw new Error(json.error?.message || "Gagal memuat data posisi.");
      return json.data?.positions ?? [];
    })
  );
  for (const page of rest) positions.push(...page);

  // Jaga-jaga bila data berubah di tengah pengambilan: buang duplikat berdasarkan id.
  const seen = new Set<unknown>();
  return positions.filter((position) => {
    const id = (position as { id?: unknown }).id;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}
