// Nomor halaman di kapsul pagination (aturan D1, sama untuk semua tabel):
//   sampai 7 halaman tampil semua; selain itu  1 2 3 4 5 … 24  /  1 … 4 5 6 … 24  /  1 … 20 21 22 23 24.
export function pageList(current: number, total: number): (number | "...")[] {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);
  if (current <= 4) return [1, 2, 3, 4, 5, "...", total];
  if (current >= total - 3) return [1, "...", total - 4, total - 3, total - 2, total - 1, total];
  return [1, "...", current - 1, current, current + 1, "...", total];
}

// Gaya pagination tabel web gabungan (D1–D4), sama di semua modul:
//   kiri  "Page 1 of 4 | per page [10 v]"  (components/ui/PaginationInfo.tsx)
//   kanan kapsul "‹ 1 2 3 4 5 … 24 ›" dengan lingkaran biru bergeser untuk halaman aktif (components/ui/PageCapsule.tsx).
export const paginationClass = {
  nav: "flex w-full select-none flex-col items-center justify-between gap-3 text-[13px] text-[#4d5f81] md:flex-row",
  info: "flex flex-wrap items-center justify-center gap-y-2 text-[13px] text-[#4d5f81] md:justify-start",
  number: "font-bold text-[#121b2e]",
  /** Garis tegak pemisah "Page 1 of 4 | per page". */
  divider: "mx-3.5 h-3.5 w-px bg-[#d8dce2]",
  pageSizeLabel: "inline-flex items-center gap-2",
  /** Kotak pilihan jumlah baris (select bawaan D1/D3/Feedback, tombol dropdown D4). */
  pageSize: "inline-flex h-10 w-[88px] cursor-pointer appearance-none items-center justify-between rounded-xl border border-[#d8dce2] bg-white pl-3.5 text-[13px] font-medium text-[#121b2e] outline-none transition-colors duration-300 ease-in-out hover:border-[#b9c0cc] focus:border-[#2b79d3] focus-visible:border-[#2b79d3]",
  pageSizeChevron: "pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-[#121b2e]",
  /** Kapsul nomor halaman (components/ui/PageCapsule.tsx). */
  capsule: "inline-flex h-10 shrink-0 select-none items-center gap-1 rounded-xl border border-[#d8dce2] bg-white px-2.5",
  arrow: "flex h-8 w-6 shrink-0 items-center justify-center rounded-md transition-colors duration-300 ease-in-out",
  arrowEnabled: "cursor-pointer text-[#121b2e] hover:bg-[#f1f3ff]",
  arrowDisabled: "pointer-events-none cursor-not-allowed text-[#121b2e]/25",
  page: "relative flex h-8 w-7 items-center justify-center text-[13px] font-medium transition-colors duration-300 ease-in-out sm:w-8",
  pageActive: "text-white",
  pageIdle: "cursor-pointer text-[#656565] hover:text-[#2b79d3]",
  ellipsis: "relative flex h-8 w-7 items-center justify-center font-semibold text-[#656565] sm:w-8",
};

/** Pilihan jumlah baris per halaman untuk semua tabel. */
export const PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const;
