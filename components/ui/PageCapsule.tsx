"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { Fragment, useLayoutEffect, useRef, useState } from "react";
import { useLanguage } from "@/components/i18n/LanguageProvider";
import { pageList, paginationClass as p } from "@/components/ui/pagination";

const DOT = 20; // diameter lingkaran biru halaman aktif (px)

type PageCapsuleProps = {
  page: number;
  totalPages: number;
  /** Halaman di state komponen: tombol biasa. */
  onPageChange?: (page: number) => void;
  /** Halaman di URL: tautan per halaman (dipakai UrlPageCapsule). */
  hrefFor?: (page: number) => string;
  /** Awalan data-testid tombol (D4: "btn-page" -> btn-page-prev, btn-page-3, btn-page-next). */
  testIdPrefix?: string;
};

/**
 * Kapsul nomor halaman bersama untuk semua tabel web gabungan (gaya D1):
 *   ‹ 1 2 3 4 5 … 24 ›   /   ‹ 1 … 4 5 6 … 24 ›
 * Halaman aktif ditandai lingkaran biru yang bergeser halus saat pindah halaman.
 */
export default function PageCapsule({ page, totalPages, onPageChange, hrefFor, testIdPrefix }: PageCapsuleProps) {
  const { language } = useLanguage();
  const isId = language === "id";
  const listRef = useRef<HTMLDivElement>(null);
  const [dotX, setDotX] = useState<number | null>(null);

  // Posisi lingkaran diukur dari tombol halaman aktif, jadi tetap pas di HP maupun desktop.
  useLayoutEffect(() => {
    const measure = () => {
      const active = listRef.current?.querySelector<HTMLElement>("[aria-current='page']");
      setDotX(active ? active.offsetLeft + (active.offsetWidth - DOT) / 2 : null);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [page, totalPages]);

  const testId = (suffix: string | number) => (testIdPrefix ? `${testIdPrefix}-${suffix}` : undefined);

  const control = (target: number, disabled: boolean, className: string, children: React.ReactNode, extra: { label?: string; current?: boolean; id: string | number }) => {
    const common = { className, "aria-label": extra.label, "aria-current": extra.current ? ("page" as const) : undefined, "data-testid": testId(extra.id) };
    if (hrefFor) {
      return disabled
        ? <span {...common} aria-disabled="true">{children}</span>
        : <Link {...common} href={hrefFor(target)}>{children}</Link>;
    }
    return <button {...common} type="button" disabled={disabled} onClick={() => onPageChange?.(target)}>{children}</button>;
  };

  const isFirst = page <= 1;
  const isLast = page >= totalPages;

  return (
    <nav aria-label={isId ? "Navigasi halaman" : "Pagination"} className={p.capsule}>
      {control(page - 1, isFirst, `${p.arrow} ${isFirst ? p.arrowDisabled : p.arrowEnabled}`,
        <ChevronLeft aria-hidden="true" size={16} strokeWidth={3} />, { label: isId ? "Halaman sebelumnya" : "Previous page", id: "prev" })}
      <div ref={listRef} className="relative flex items-center gap-0.5 sm:gap-[9px]">
        {dotX !== null && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 rounded-full bg-[#2b79d3] transition-transform duration-300 ease-[cubic-bezier(0.42,0,0.58,1)]"
            style={{ width: DOT, height: DOT, left: 0, marginTop: -DOT / 2, transform: `translateX(${dotX}px)` }}
          />
        )}
        {pageList(page, totalPages).map((item, index) => item === "..." ? (
          <span key={`gap-${index}`} aria-hidden="true" className={p.ellipsis}>…</span>
        ) : (
          <Fragment key={item}>
            {control(item, false, `${p.page} ${item === page ? p.pageActive : p.pageIdle}`, item,
              { label: `${isId ? "Halaman" : "Page"} ${item}`, current: item === page, id: item })}
          </Fragment>
        ))}
      </div>
      {control(page + 1, isLast, `${p.arrow} ${isLast ? p.arrowDisabled : p.arrowEnabled}`,
        <ChevronRight aria-hidden="true" size={16} strokeWidth={3} />, { label: isId ? "Halaman berikutnya" : "Next page", id: "next" })}
    </nav>
  );
}

/** Untuk halaman server yang menyimpan halaman di URL (Feedback & Reward): tautan yang mengganti ?<pageParam>=. */
export function UrlPageCapsule({ page, totalPages, pageParam = "page" }: { page: number; totalPages: number; pageParam?: string }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const hrefFor = (target: number) => {
    const query = new URLSearchParams(searchParams.toString());
    query.set(pageParam, String(target));
    return `${pathname}?${query.toString()}`;
  };
  return <PageCapsule page={page} totalPages={totalPages} hrefFor={hrefFor} />;
}
