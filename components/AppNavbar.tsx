"use client";

import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import { Menu } from "lucide-react";
import HeaderAccount from "@/components/HeaderAccount";
import LanguageToggle from "@/components/i18n/LanguageToggle";
import { NotificationBell } from "@/components/notifications/NotificationCenter";
import { useSidebar } from "@/components/SidebarContext";

// Navbar bersama untuk SEMUA halaman (D1–D4), gaya Andima CRM week9 (components/dashboard/DashboardHeader.tsx):
// hamburger biru, "ANDIMA HRMS", breadcrumb, lalu di kanan (dipisah garis tipis) toggle bahasa yang sama,
// satu lonceng notifikasi gabungan semua modul (components/notifications/NotificationCenter.tsx), dan profil.
// Modul hanya mengisi breadcrumb; `actions` hanya untuk tambahan khusus (mis. label pratinjau D4).
// Tinggi 58px dipertahankan karena halaman D3 (mis. presensi wajah) menghitung sisa layar dari angka ini.
type AppNavbarProps = {
  breadcrumbs: ReactNode[];
  /** Kontrol tambahan sebelum toggle bahasa (jarang dipakai). */
  actions?: ReactNode[];
  /** Bila diisi, chip akun menjadi tautan (mis. D4: ke halaman profil untuk ganti password). */
  accountHref?: string;
  accountLabel?: string;
};

export default function AppNavbar({ breadcrumbs, actions: extraActions = [], accountHref, accountLabel }: AppNavbarProps) {
  const actions = [...extraActions, <LanguageToggle key="lang" />, <NotificationBell key="bell" />];
  const { toggleSidebar } = useSidebar();
  const current = breadcrumbs[breadcrumbs.length - 1];

  return (
    <header className="sticky top-0 z-30 flex h-[58px] shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2 shadow-2xs sm:gap-3 sm:px-6">
      {/* Kiri: hamburger + ANDIMA HRMS + pemisah + breadcrumb */}
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={toggleSidebar}
          aria-label="Toggle navigation"
          aria-controls="hrms-sidebar hrms-mobile-drawer"
          className="flex size-[36px] shrink-0 cursor-pointer items-center justify-center rounded-[8px] bg-[#1565d8] text-white shadow-xs transition-colors hover:bg-[#0f52b8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1565d8]/40"
        >
          <Menu className="h-[18px] w-[18px] text-white" strokeWidth={2.2} />
        </button>

        <span className="hidden whitespace-nowrap text-[15px] font-bold tracking-tight text-slate-900 md:inline">ANDIMA HRMS</span>
        <span className="mx-1 hidden select-none text-sm font-light text-slate-300 md:inline" aria-hidden="true">|</span>

        {/* HP: hanya halaman saat ini */}
        <span className="truncate text-[13px] font-semibold text-[#1565d8] sm:hidden">{current}</span>

        {/* Tablet/desktop: breadcrumb lengkap */}
        <nav aria-label="Breadcrumb" className="hidden min-w-0 flex-wrap items-center text-[13px] font-medium leading-none sm:flex">
          {breadcrumbs.map((label, index) => {
            const isLast = index === breadcrumbs.length - 1;
            return (
              <span key={index} className="flex items-center">
                {index > 0 && <span className="mx-1.5 select-none text-xs text-slate-400">/</span>}
                <span className={`max-w-[160px] truncate md:max-w-none ${isLast ? "font-semibold text-[#1565d8]" : "text-slate-600"}`}>{label}</span>
              </span>
            );
          })}
        </nav>
      </div>

      {/* Kanan: kontrol squad | profil */}
      <div className="flex shrink-0 items-center gap-2 sm:gap-3.5">
        {actions.map((action, index) => (
          <Fragment key={index}>
            {index > 0 && <div className="hidden h-5 w-px bg-slate-200 sm:block" aria-hidden="true" />}
            {action}
          </Fragment>
        ))}
        <div className="hidden h-5 w-px bg-slate-200 sm:block" aria-hidden="true" />
        {accountHref ? (
          <Link href={accountHref} aria-label={accountLabel} title={accountLabel} className="-mx-1.5 rounded-lg px-1.5 py-1 transition-colors hover:bg-slate-100">
            <HeaderAccount />
          </Link>
        ) : (
          <HeaderAccount />
        )}
      </div>
    </header>
  );
}
