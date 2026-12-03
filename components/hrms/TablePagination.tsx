"use client";

import PageCapsule from "@/components/ui/PageCapsule";
import PaginationInfo from "@/components/ui/PaginationInfo";
import { paginationClass as p } from "@/components/ui/pagination";

// Ukuran halaman awal untuk tabel D3 (pilihan lain dari PAGE_SIZE_OPTIONS gabungan).
export const DEFAULT_TABLE_PAGE_SIZE = 10;

type TablePaginationProps = {
  page: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  /** Diisi = tampilkan pemilih "per page" (10/20/50/100). */
  onPageSizeChange?: (pageSize: number) => void;
};

// Footer pagination tabel, gaya sama di semua modul web gabungan:
// kiri "Page x of y | per page [10]", kanan kapsul nomor halaman.
export default function TablePagination({ page, pageSize, totalItems, onPageChange, onPageSizeChange }: TablePaginationProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const currentPage = Math.min(Math.max(page, 1), totalPages);

  if (totalItems === 0 || (!onPageSizeChange && totalItems <= pageSize)) return null;

  return (
    <div className={`${p.nav} border-t border-slate-200 bg-white px-4 py-3`}>
      <PaginationInfo
        page={currentPage}
        totalPages={totalPages}
        pageSize={pageSize}
        onPageSizeChange={onPageSizeChange && ((size) => { onPageSizeChange(size); onPageChange(1); })}
      />
      <PageCapsule page={currentPage} totalPages={totalPages} onPageChange={onPageChange} />
    </div>
  );
}
