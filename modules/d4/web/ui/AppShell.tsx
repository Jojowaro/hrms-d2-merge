"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import AppNavbar from "@/components/AppNavbar";
import { catalogFor, roleForPosition, type KpiCatalogSet } from "../../kpi/catalog";
import { canFillDaily } from "../../shared/rules";
import { msg, type Translate } from "../../shared/text";
import { useD4 } from "../data/D4DataProvider";
import { canWrite, developmentNeeds, needsTraining, thisMonth, today, visibleEmployees, type Snapshot } from "../data/selectors";
import { useLanguage } from "../i18n/LanguageProvider";
import { LanguageToggle } from "../i18n/LanguageToggle";

// Web gabungan: sidebar & navbar D4 diganti shell bersama (components/AppShell.tsx + components/AppNavbar.tsx,
// gaya CRM week9). Menu D4 ada di sidebar bersama (components/Sidebar.tsx). Logout otomatis karena idle ditangani
// SessionIdleGuard D3 untuk semua halaman, jadi IdleLogout D4 tidak dipasang lagi.

// People Dashboard first: it is the HR landing page and the summary the other five pages feed (decision 13 Nov 2026).
export const D4_MENU = [
  { href: "/dashboard", label: "People Dashboard" },
  { href: "/performance", label: "Performance Review" },
  { href: "/daily-kpi", label: "Daily KPI" },
  { href: "/competency", label: "Competency Gap" },
  { href: "/development", label: "Development Requirement" },
  { href: "/training", label: "Training Tracking" },
] as const;

// An employee only ever sees their own data, so the team lists are left out: /dashboard is their own profile.
const EMPLOYEE_MENU = [
  { href: "/dashboard", label: msg("My Performance") },
  { href: "/daily-kpi", label: "Daily KPI" },
] as const;


// HR and Manager read the same in both languages (the Indonesian copy says "manager").
export const roleLabel: Record<string, string> = { HR: "HR", MANAGER: "Manager", MANAGEMENT: msg("Management"), EMPLOYEE: msg("Employee") };

type Notification = { id: string; title: string; text: string; href: string; action: string };

/** B5 (interview D4, 14 Oct 2026): everyone with a KPI role scores today's Daily KPI; until then this is their notification. */
function useNotifications(): Notification[] {
  const { snapshot, catalog } = useD4();
  const { t } = useLanguage();
  if (!snapshot) return [];
  return [dailyReminder(snapshot, catalog, t), trainingReminder(snapshot, t)].filter((item): item is Notification => Boolean(item));
}

function dailyReminder(snapshot: Snapshot, catalog: KpiCatalogSet | null, t: Translate): Notification | null {
  if (!snapshot.kpiDaily || !canFillDaily(snapshot.role, snapshot.actorEmployeeId)) return null;
  const periodCatalog = catalog ? catalogFor(catalog, thisMonth()) : null;
  const me = snapshot.reference.employees.find((item) => item.id === snapshot.actorEmployeeId);
  if (!periodCatalog || !roleForPosition(periodCatalog, me?.positionId)) return null;
  const day = today();
  if (snapshot.kpiDaily.some((entry) => entry.employeeId === snapshot.actorEmployeeId && entry.entryDate === day)) return null;
  return { id: `daily-kpi-${snapshot.actorEmployeeId}-${day}`, title: t("Daily KPI hari ini belum diisi"), text: t("Isi skor Core KPI Anda sebelum pulang."), href: "/daily-kpi", action: t("Isi sekarang") };
}

/** PST 2 (Kei): HR and managers see who still needs training without opening the dashboard first. */
function trainingReminder(snapshot: Snapshot, t: Translate): Notification | null {
  if (!canWrite(snapshot)) return null;
  const visible = new Set(visibleEmployees(snapshot).map((item) => item.id));
  const waiting = developmentNeeds(snapshot).filter((need) => visible.has(need.employeeId) && needsTraining(snapshot, need));
  if (!waiting.length) return null;
  const people = new Set(waiting.map((need) => need.employeeId)).size;
  return { id: `need-training-${waiting.map((need) => need.needId).join(",")}`, title: t("{people} pegawai belum punya training", { people }),
    text: t("{count} development requirement terbuka menunggu training.", { count: waiting.length }), href: "/development", action: t("Buat training") };
}

// The last reminder that was opened or dismissed, per browser: the panel opens by itself once per reminder, not on every page.
const SEEN_KEY = "d4-notification-seen";
const wasSeen = (id: string) => { try { return localStorage.getItem(SEEN_KEY) === id; } catch { return false; } };
const markSeen = (id: string) => { try { localStorage.setItem(SEEN_KEY, id); } catch { /* blocked storage: it opens again next load */ } };

function NotificationBell() {
  const pathname = usePathname();
  const items = useNotifications();
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const first = items[0];
  // Seen per set of reminders, so a new one (say, someone now needs training) opens the panel again.
  const key = items.map((item) => item.id).join("|");
  // Opens by itself so nobody has to look for it, except on the page the reminder points to.
  const shown = open || (Boolean(first) && pathname !== first.href && dismissed !== key && !wasSeen(key));
  function close() {
    if (first) { markSeen(key); setDismissed(key); }
    setOpen(false);
  }
  useEffect(() => {
    if (!shown) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    const onPointer = (event: MouseEvent) => { if (!wrapper.current?.contains(event.target as Node)) close(); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onPointer); };
  });
  return <div ref={wrapper} className="relative">
    <button type="button" data-testid="btn-notifications" aria-label={items.length ? t("Notifications ({count})", { count: items.length }) : t("Notifications")} aria-expanded={shown}
      onClick={() => shown ? close() : setOpen(true)} className="relative cursor-pointer rounded-lg p-1.5 text-[#334155] transition-colors hover:bg-slate-100">
      <Bell aria-hidden="true" className="size-[18px]" strokeWidth={1.9} />
      {items.length > 0 && <span data-testid="notification-badge" className="absolute right-1 top-1 flex size-4 items-center justify-center rounded-full bg-danger text-[10px] font-semibold text-white">{items.length}</span>}
    </button>
    {/* On a phone the bell is not at the right edge, so a panel anchored to it would run off the left side: pin it to the viewport. */}
    {shown && <div role="dialog" aria-label={t("Notifications")} data-testid="notification-panel" className="absolute right-0 top-full z-50 mt-2 w-[min(320px,calc(100vw-2rem))] max-sm:fixed max-sm:inset-x-4 max-sm:top-16 max-sm:w-auto rounded-2xl border border-line bg-surface p-2 shadow-modal">
      {items.length ? items.map((item) => <Link key={item.id} href={item.href} onClick={close} data-testid="notification-item" className="block rounded-xl px-3 py-2.5 hover:bg-muted">
        <span className="flex items-center gap-2 text-sm font-semibold text-ink"><span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-danger" />{item.title}</span>
        <span className="mt-0.5 block text-xs text-ink-2">{item.text}</span>
        <span className="mt-2 inline-block text-xs font-semibold text-primary-600">{item.action}</span>
      </Link>) : <p className="px-3 py-2.5 text-sm text-ink-3">{t("Tidak ada notifikasi.")}</p>}
    </div>}
  </div>;
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { snapshot, mode } = useD4();
  const { t } = useLanguage();
  const matches = (item: { href: string }) => pathname === item.href || pathname.startsWith(`${item.href}/`);
  // An employee opens every other page from their own profile (View source), so it sits under My Performance, not a team menu.
  const current = !snapshot ? undefined : snapshot.role === "EMPLOYEE" ? EMPLOYEE_MENU.find(matches) ?? EMPLOYEE_MENU[0] : D4_MENU.find(matches);
  // /profile belongs to no menu; without this an employee's title would fall back to My Performance.
  const section = pathname.startsWith("/profile") ? t("My Profile") : current ? t(current.label) : t("Performance & Training");

  // One title per section (WCAG 2.4.2), set only once the role is known so an employee never sees an HR menu name.
  useEffect(() => {
    if (!snapshot) return;
    const title = `${section} · ANDIMA HRMS`;
    const apply = () => { if (document.title !== title) document.title = title; };
    apply();
    // Next.js writes the root layout's metadata title again after a client-side navigation.
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [snapshot, section]);

  // Latar & jarak tepi mengikuti halaman D3 (HrmsShell), supaya pindah modul tidak terasa berganti aplikasi.
  return <div className="min-h-screen font-sans text-ink">
    <AppNavbar
      breadcrumbs={["HRMS", t("Performance & Training"), section]}
      accountHref="/profile"
      accountLabel={t("My Profile")}
      actions={[
        ...(mode === "fixture" ? [<span key="preview" className="hidden rounded-full bg-warning-bg px-2.5 py-1 text-[11px] font-semibold text-warning md:inline">{t("Pratinjau · data contoh")}</span>] : []),
        <LanguageToggle key="lang" />,
        <NotificationBell key="bell" />,
      ]}
    />
    <main id="main" className="mx-auto w-full max-w-[1600px] space-y-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
  </div>;
}
