"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import AppNavbar from "@/components/AppNavbar";
import { writeD4ReminderCache } from "@/components/notifications/D4NotificationCache";
import { useNotificationSource } from "@/components/notifications/NotificationCenter";
import { createClient } from "@/utils/supabase/client";
import { catalogFor, roleForPosition, type KpiCatalogSet } from "../../kpi/catalog";
import { canFillDaily } from "../../shared/rules";
import { msg, type Translate } from "../../shared/text";
import { useD4 } from "../data/D4DataProvider";
import { canWrite, developmentNeeds, needsTraining, thisMonth, today, visibleEmployees, type Snapshot } from "../data/selectors";
import { translator, useLanguage } from "../i18n/LanguageProvider";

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

/**
 * B5 (interview D4, 14 Oct 2026): everyone with a KPI role scores today's Daily KPI; until then this is their notification.
 * Web gabungan: pengingat D4 masuk ke lonceng gabungan di navbar (components/notifications/NotificationCenter.tsx),
 * dan disimpan (dua bahasa) supaya tetap tampil di lonceng saat membuka modul lain.
 */
function useD4Notifications() {
  const router = useRouter();
  const { snapshot, catalog } = useD4();
  const { language, t } = useLanguage();
  const build = (lang: "en" | "id") => snapshot
    ? [dailyReminder(snapshot, catalog, translator(lang)), trainingReminder(snapshot, translator(lang))].filter((item): item is Notification => Boolean(item))
    : [];
  const english = build("en");
  const indonesian = build("id");
  const current = language === "id" ? indonesian : english;
  const key = english.map((item) => item.id).join("|");

  useEffect(() => {
    if (!snapshot) return;
    let cancelled = false;
    void createClient().auth.getSession().then(({ data }) => {
      if (cancelled || !data.session) return;
      writeD4ReminderCache(data.session.user.id, english.map((item, index) => ({
        id: item.id,
        href: item.href,
        title: { en: item.title, id: indonesian[index].title },
        text: { en: item.text, id: indonesian[index].text },
        action: { en: item.action, id: indonesian[index].action },
      })));
    });
    return () => { cancelled = true; };
    // Disimpan ulang hanya bila isi pengingat berubah.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot, key]);

  useNotificationSource("d4", snapshot ? {
    key: "d4",
    label: t("Performance & Training"),
    items: current.map((item) => ({ id: item.id, title: item.title, message: item.text, tone: "red", actionLabel: item.action, onSelect: () => router.push(item.href) })),
    // Terbuka sendiri sekali per set pengingat, kecuali di halaman yang dituju pengingat pertama.
    autoOpen: current.length ? { key, skipPath: current[0].href } : undefined,
  } : null);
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

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { snapshot, mode } = useD4();
  const { t } = useLanguage();
  useD4Notifications();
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
      ]}
    />
    <main id="main" className="mx-auto w-full max-w-[1600px] space-y-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
  </div>;
}
