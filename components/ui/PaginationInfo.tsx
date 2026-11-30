"use client";

import { ChevronDown } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { useLanguage } from "@/components/i18n/LanguageProvider";
import { PAGE_SIZE_OPTIONS, paginationClass as p } from "@/components/ui/pagination";

type PaginationInfoProps = {
  page: number;
  totalPages: number;
  pageSize?: number;
  /** Diisi = tampilkan pemilih "per page" (select bawaan). */
  onPageSizeChange?: (pageSize: number) => void;
  /** Pemilih buatan modul sendiri (mis. dropdown D4); menggantikan select bawaan. */
  pageSizeControl?: ReactNode;
  pageSizeOptions?: readonly number[];
};

/** Bagian kiri footer pagination semua tabel: "Page 1 of 4 | per page [10 v]". */
export default function PaginationInfo({ page, totalPages, pageSize = 10, onPageSizeChange, pageSizeControl, pageSizeOptions = PAGE_SIZE_OPTIONS }: PaginationInfoProps) {
  const { language } = useLanguage();
  const isId = language === "id";
  const options = pageSizeOptions.includes(pageSize) ? pageSizeOptions : [...pageSizeOptions, pageSize].sort((a, b) => a - b);
  const hasPicker = Boolean(onPageSizeChange || pageSizeControl);

  return (
    <div className={p.info}>
      <span data-testid="pagination-page-info">
        {isId ? "Halaman" : "Page"} <b className={p.number}>{page}</b> {isId ? "dari" : "of"} <b className={p.number}>{totalPages}</b>
      </span>
      {hasPicker && (
        <>
          <span aria-hidden="true" className={p.divider} />
          <span className={p.pageSizeLabel}>
            {isId ? "per halaman" : "per page"}
            {pageSizeControl ?? (
              <span className="relative">
                <select
                  aria-label={isId ? "Jumlah data per halaman" : "Rows per page"}
                  value={pageSize}
                  onChange={(event) => onPageSizeChange?.(Number(event.target.value))}
                  className={`${p.pageSize} pr-8`}
                >
                  {options.map((size) => <option key={size} value={size}>{size}</option>)}
                </select>
                <ChevronDown aria-hidden="true" strokeWidth={3} className={p.pageSizeChevron} />
              </span>
            )}
          </span>
        </>
      )}
    </div>
  );
}

/** Versi untuk halaman server yang menyimpan halaman di URL (Feedback & Reward): ganti ?page_size= dan kembali ke halaman 1. */
export function UrlPaginationInfo({ page, totalPages, pageSize, withPageSize = true }: { page: number; totalPages: number; pageSize: number; withPageSize?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const changePageSize = (size: number) => {
    const query = new URLSearchParams(searchParams.toString());
    query.set("page_size", String(size));
    query.set("page", "1");
    router.push(`${pathname}?${query.toString()}`);
  };
  return <PaginationInfo page={page} totalPages={totalPages} pageSize={pageSize} onPageSizeChange={withPageSize ? changePageSize : undefined} />;
}
