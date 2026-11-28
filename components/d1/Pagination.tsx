"use client";

import React, { useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useLanguage } from "@/utils/i18n/d1Language";

export interface PaginationProps {
  currentPage?: number;
  totalPages?: number;
  onPageChange?: (page: number) => void;
  pageSize?: PageSize;
  onPageSizeChange?: (pageSize: PageSize) => void;
  pageSizeOptions?: number[];
  className?: string;
  /** "pill" (halaman D1): footer lengkap. Kiri "Page X of Y | per halaman [jumlah]", kanan kapsul nomor halaman
      dengan lingkaran aktif yang bergeser (ease-in-out 300 ms). */
  variant?: "default" | "pill";
}

export type PageSize = number | "all";

// Pilihan jumlah data per halaman untuk semua tabel: 10, 20, 50, 100 (opsi "Semua" dihapus).
const DEFAULT_PAGE_SIZE_OPTIONS = [10, 20, 50, 100];

export const Pagination: React.FC<PaginationProps> = ({
  currentPage = 1,
  totalPages = 24,
  onPageChange,
  pageSize = 10,
  onPageSizeChange,
  pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
  className = "",
  variant = "default",
}) => {
  const handlePageClick = (page: number) => {
    if (page >= 1 && page <= totalPages && page !== currentPage) {
      onPageChange?.(page);
    }
  };

  const handlePageSizeChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    const nextPageSize: PageSize = event.target.value === "all" ? "all" : Number(event.target.value);
    onPageSizeChange?.(nextPageSize);
    onPageChange?.(1);
  };

  const pageItems: (number | "...")[] = (() => {
    if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
    if (currentPage <= 4) return [1, 2, 3, 4, 5, "...", totalPages];
    if (currentPage >= totalPages - 3) {
      return [1, "...", totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
    }
    return [1, "...", currentPage - 1, currentPage, currentPage + 1, "...", totalPages];
  })();

  if (variant === "pill") {
    return (
      <PillPagination
        currentPage={currentPage}
        totalPages={totalPages}
        pageItems={pageItems}
        onPageClick={handlePageClick}
        pageSize={pageSize}
        pageSizeOptions={pageSizeOptions}
        onPageSizeChange={handlePageSizeChange}
        className={className}
      />
    );
  }

  return (
    <div className={`flex flex-wrap items-center gap-3 ${className}`}>
      <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600">
        <span className="sr-only">Jumlah data per halaman</span>
        <select
          aria-label="Jumlah data per halaman"
          value={pageSize}
          onChange={handlePageSizeChange}
          className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 outline-none focus:border-slate-400"
        >
          {pageSizeOptions.map((size) => (
            <option key={size} value={size}>{size}</option>
          ))}
        </select>
        per halaman
      </label>
      <nav
        aria-label="Pagination Navigation"
        className="inline-flex items-center gap-2 font-sans select-none"
      >
      {/* Previous Button */}
      <button
        type="button"
        onClick={() => handlePageClick(currentPage - 1)}
        disabled={currentPage <= 1}
        className={`h-10 rounded-lg border-2 px-3 text-sm font-medium transition-colors ${
          currentPage <= 1
            ? "border-slate-100 bg-white text-slate-300 cursor-not-allowed"
            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
        }`}
        aria-label="Previous Page"
      >
        Previous
      </button>

      {/* Page Numbers */}
      <div className="flex items-center gap-1.5 sm:gap-2">
        {(() => {
          if (totalPages <= 7) {
            return Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
              <button
                key={page}
                type="button"
                onClick={() => handlePageClick(page)}
                className={`h-10 w-10 rounded-lg border-2 text-sm font-semibold flex items-center justify-center transition-colors ${
                  currentPage === page
                    ? "border-[#4b6df0] bg-[#4b6df0] text-white"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                }`}
              >
                {page}
              </button>
            ));
          }

          const pages: (number | string)[] = [];
          if (currentPage <= 4) {
            pages.push(1, 2, 3, 4, 5, "...", totalPages);
          } else if (currentPage >= totalPages - 3) {
            pages.push(1, "...", totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages);
          } else {
            pages.push(1, "...", currentPage - 1, currentPage, currentPage + 1, "...", totalPages);
          }

          return pages.map((p, idx) => {
            if (p === "...") {
              return (
                <span
                  key={`ellipsis-${idx}`}
                  className="h-10 w-8 flex items-center justify-center text-slate-400 font-bold text-sm select-none"
                >
                  ...
                </span>
              );
            }
            const pageNum = Number(p);
            return (
              <button
                key={pageNum}
                type="button"
                onClick={() => handlePageClick(pageNum)}
                className={`h-10 w-10 rounded-lg border-2 text-sm font-semibold flex items-center justify-center transition-colors ${
                  currentPage === pageNum
                    ? "border-[#4b6df0] bg-[#4b6df0] text-white"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                }`}
              >
                {pageNum}
              </button>
            );
          });
        })()}
      </div>

      {/* Next Button */}
      <button
        type="button"
        onClick={() => handlePageClick(currentPage + 1)}
        disabled={currentPage >= totalPages}
        className={`h-10 rounded-lg border-2 px-3 text-sm font-medium transition-colors ${
          currentPage >= totalPages
            ? "border-slate-100 bg-white text-slate-300 cursor-not-allowed"
            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
        }`}
        aria-label="Next Page"
      >
        Next
      </button>
      </nav>
    </div>
  );
};

type PillPaginationProps = {
  currentPage: number;
  totalPages: number;
  pageItems: (number | "...")[];
  onPageClick: (page: number) => void;
  pageSize: PageSize;
  pageSizeOptions: number[];
  onPageSizeChange: (event: React.ChangeEvent<HTMLSelectElement>) => void;
  className: string;
};

// ease-in-out standar CSS (cubic-bezier 0.42, 0, 0.58, 1), 300 ms.
const PILL_EASE = "duration-300 ease-[cubic-bezier(0.42,0,0.58,1)]";
const PILL_DOT = 20; // diameter lingkaran halaman aktif (px)

function PillPagination({ currentPage, totalPages, pageItems, onPageClick, pageSize, pageSizeOptions, onPageSizeChange, className }: PillPaginationProps) {
  // Di luar LanguageProvider (halaman non-D1) t() tetap mengembalikan teks Indonesia.
  const { t } = useLanguage();
  const listRef = useRef<HTMLDivElement>(null);
  const [dotX, setDotX] = useState<number | null>(null);

  // Posisi lingkaran aktif diukur dari tombol halaman aktif, jadi tetap pas walau jarak tombol berbeda di HP dan desktop.
  useLayoutEffect(() => {
    const measure = () => {
      const active = listRef.current?.querySelector<HTMLElement>("[aria-current='page']");
      setDotX(active ? active.offsetLeft + (active.offsetWidth - PILL_DOT) / 2 : null);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [currentPage, totalPages]);

  const arrowClass = (disabled: boolean) =>
    `flex h-8 w-6 shrink-0 items-center justify-center rounded-md transition-colors ${PILL_EASE} ${
      disabled ? "cursor-not-allowed text-[#121b2e]/25" : "cursor-pointer text-[#121b2e] hover:bg-[#f1f3ff]"
    }`;

  return (
    <div className={`flex flex-col gap-3 text-[13px] text-[#4d5f81] sm:flex-row sm:items-center sm:justify-between ${className}`}>
      <div className="flex flex-wrap items-center gap-y-2">
        <span>
          {t("Halaman")} <b className="font-bold text-[#121b2e]">{currentPage}</b> {t("dari")} <b className="font-bold text-[#121b2e]">{totalPages}</b>
        </span>
        <span aria-hidden="true" className="mx-3.5 h-3.5 w-px bg-[#d8dce2]" />
        <label className="inline-flex items-center gap-2">
          {t("per halaman")}
          <span className="relative">
            <select
              aria-label={t("Jumlah data per halaman")}
              value={pageSize}
              onChange={onPageSizeChange}
              className="h-10 w-[88px] cursor-pointer appearance-none rounded-xl border border-[#d8dce2] bg-white pl-3.5 pr-8 text-[13px] font-medium text-[#121b2e] outline-none transition-colors duration-300 ease-in-out focus:border-[#2b79d3]"
            >
              {pageSizeOptions.map((size) => (
                <option key={size} value={size}>{size}</option>
              ))}
            </select>
            <ChevronDown size={16} strokeWidth={3} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#121b2e]" />
          </span>
        </label>
      </div>

      <nav
        aria-label={t("Navigasi halaman")}
        className="inline-flex h-10 select-none items-center gap-1 self-start rounded-xl border border-[#d8dce2] bg-white px-2.5 sm:self-auto"
      >
        <button
          type="button"
          onClick={() => onPageClick(currentPage - 1)}
          disabled={currentPage <= 1}
          className={arrowClass(currentPage <= 1)}
          aria-label={t("Halaman sebelumnya")}
        >
          <ChevronLeft size={16} strokeWidth={3} />
        </button>
        <div ref={listRef} className="relative flex items-center gap-0.5 sm:gap-[9px]">
          {dotX !== null && (
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute top-1/2 rounded-full bg-[#2b79d3] transition-transform ${PILL_EASE}`}
              style={{ width: PILL_DOT, height: PILL_DOT, left: 0, marginTop: -PILL_DOT / 2, transform: `translateX(${dotX}px)` }}
            />
          )}
          {pageItems.map((item, idx) =>
            item === "..." ? (
              <span key={`ellipsis-${idx}`} className="relative flex h-8 w-7 items-center justify-center font-semibold text-[#656565] sm:w-8">
                …
              </span>
            ) : (
              <button
                key={`page-${idx}`}
                type="button"
                onClick={() => onPageClick(item)}
                aria-current={item === currentPage ? "page" : undefined}
                className={`relative flex h-8 w-7 items-center justify-center text-[13px] font-medium transition-colors sm:w-8 ${PILL_EASE} ${
                  item === currentPage ? "text-white" : "cursor-pointer text-[#656565] hover:text-[#2b79d3]"
                }`}
              >
                {item}
              </button>
            )
          )}
        </div>
        <button
          type="button"
          onClick={() => onPageClick(currentPage + 1)}
          disabled={currentPage >= totalPages}
          className={arrowClass(currentPage >= totalPages)}
          aria-label={t("Halaman berikutnya")}
        >
          <ChevronRight size={16} strokeWidth={3} />
        </button>
      </nav>
    </div>
  );
}

export default Pagination;
