"use client";

import React from "react";
import PageCapsule from "@/components/ui/PageCapsule";
import PaginationInfo from "@/components/ui/PaginationInfo";
import { PAGE_SIZE_OPTIONS, paginationClass as p } from "@/components/ui/pagination";

export interface PaginationProps {
  currentPage?: number;
  totalPages?: number;
  onPageChange?: (page: number) => void;
  pageSize?: PageSize;
  onPageSizeChange?: (pageSize: PageSize) => void;
  pageSizeOptions?: number[];
  className?: string;
  /** Dipertahankan untuk kompatibilitas; semua varian memakai gaya pagination bersama web gabungan. */
  variant?: "default" | "pill";
}

export type PageSize = number | "all";

// Footer pagination D1, sama dengan semua tabel web gabungan:
// kiri "Page x of y | per page [10]" (components/ui/PaginationInfo.tsx), kanan kapsul nomor halaman (components/ui/PageCapsule.tsx).
export const Pagination: React.FC<PaginationProps> = ({
  currentPage = 1,
  totalPages = 1,
  onPageChange,
  pageSize = 10,
  onPageSizeChange,
  pageSizeOptions = [...PAGE_SIZE_OPTIONS],
  className = "",
}) => {
  const handlePageClick = (page: number) => {
    if (page >= 1 && page <= totalPages && page !== currentPage) onPageChange?.(page);
  };

  return (
    <div className={`${p.nav} ${className}`}>
      <PaginationInfo
        page={currentPage}
        totalPages={totalPages}
        pageSize={typeof pageSize === "number" ? pageSize : 10}
        pageSizeOptions={pageSizeOptions}
        onPageSizeChange={(size) => { onPageSizeChange?.(size); onPageChange?.(1); }}
      />
      <PageCapsule page={currentPage} totalPages={totalPages} onPageChange={handlePageClick} />
    </div>
  );
};

export default Pagination;
