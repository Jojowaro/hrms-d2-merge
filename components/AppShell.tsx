"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { clearHeaderAccountCache } from "@/components/HeaderAccount";
import Sidebar from "@/components/Sidebar";
import SessionIdleGuard from "@/components/SessionIdleGuard";
import { SidebarProvider, useSidebar } from "@/components/SidebarContext";
import { TicketNotificationProvider, TicketNotificationSource } from "@/components/TicketNotificationBell";
import { NotificationCenterProvider } from "@/components/notifications/NotificationCenter";
import FeedbackNotificationSource from "@/components/notifications/FeedbackNotificationSource";
import D4NotificationCache from "@/components/notifications/D4NotificationCache";
import { pageBgClass } from "@/components/ui/styles";

// Rute halaman internal yang memakai sidebar (gabungan D1 + D2 + D3).
const APP_ROUTE_PREFIXES = [
  // D1 - Manajemen Posisi & Kompetensi
  "/manajemen-posisi-dan-kompetensi",
  // D2 - Recruitment Pipeline (URL pendek lewat rewrite + URL asli)
  "/kanban",
  "/fit-proper",
  "/job-openings",
  "/recruitment/job-openings",
  "/squad-d2/src/app/kanban",
  "/squad-d2/src/app/fit-proper",
  "/squad-d2/src/app/job-openings",
  // D4 - Performance & Training
  "/dashboard",
  "/performance",
  "/kpi",
  "/daily-kpi",
  "/competency",
  "/development",
  "/training",
  "/profile",
  // D3 - Employee Management
  "/employees",
  "/employee-profile",
  "/biometric-enrollment",
  "/face-biometric-attendance",
  "/attendance",
  "/attendance-productivity",
  "/employee-report-ticket",
  "/feedback-reward",
];

// Layout bergaya Andima CRM week9 (components/dashboard/DashboardShell.tsx):
// - Desktop (>= 1024px): sidebar sticky 260px, dibuka/tutup lewat tombol hamburger biru di navbar.
// - HP: drawer 275px dari kiri dengan latar gelap; tertutup saat pindah halaman atau tekan Escape.
function ShellLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { isCollapsed, isMobileOpen, closeMobileSidebar } = useSidebar();

  useEffect(() => {
    closeMobileSidebar();
  }, [pathname, closeMobileSidebar]);

  useEffect(() => {
    if (!isMobileOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeMobileSidebar();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isMobileOpen, closeMobileSidebar]);

  return (
    <div className="min-h-screen bg-slate-50/50 lg:flex lg:items-start">
      {/* 1. Sidebar desktop */}
      <aside
        id="hrms-sidebar"
        aria-hidden={isCollapsed}
        inert={isCollapsed}
        className={`hidden shrink-0 overflow-hidden transition-[width] duration-300 ease-in-out lg:sticky lg:top-0 lg:block lg:h-dvh ${
          isCollapsed ? "w-0" : "w-[260px]"
        }`}
      >
        <div className={`h-full w-[260px] transition-transform duration-300 ease-in-out ${isCollapsed ? "-translate-x-full" : "translate-x-0"}`}>
          <Sidebar />
        </div>
      </aside>

      {/* 2. Drawer HP + latar */}
      {isMobileOpen && (
        <div
          aria-hidden="true"
          onClick={closeMobileSidebar}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs transition-opacity duration-300 lg:hidden"
        />
      )}
      <div
        id="hrms-mobile-drawer"
        aria-hidden={!isMobileOpen}
        inert={!isMobileOpen}
        className={`fixed inset-y-0 left-0 z-50 w-[275px] max-w-[85vw] transform bg-[#0F2342] shadow-2xl transition-transform duration-300 ease-in-out lg:hidden ${
          isMobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <Sidebar />
      </div>

      {/* 3. Konten */}
      <div className={`min-h-screen min-w-0 flex-1 overflow-x-clip ${pageBgClass}`}>{children}</div>
    </div>
  );
}

export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isAppRoute = APP_ROUTE_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  const isAuthRoute = pathname === "/login" || pathname === "/register" || pathname.startsWith("/auth/");

  // Every logout ends on /login, so the header's cached account is dropped there.
  useEffect(() => {
    if (isAuthRoute) clearHeaderAccountCache();
  }, [isAuthRoute]);

  // Login, register, portal lowongan D2 (/jobs, /registration-form), dan halaman publik lain tanpa sidebar.
  if (!isAppRoute) return <>{children}</>;

  return (
    <SidebarProvider>
      {/* Satu lonceng notifikasi untuk semua modul: sumber global dipasang di sini, sumber khusus halaman
          (tiket, D4) didaftarkan oleh halamannya sendiri. */}
      <NotificationCenterProvider>
        <TicketNotificationProvider>
          <TicketNotificationSource />
          <FeedbackNotificationSource />
          <D4NotificationCache />
          <SessionIdleGuard />
          <ShellLayout>{children}</ShellLayout>
        </TicketNotificationProvider>
      </NotificationCenterProvider>
    </SidebarProvider>
  );
}
