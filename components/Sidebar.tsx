"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronDown, ScanFace, Users } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { useLanguage } from "@/components/i18n/LanguageProvider";
import { useSidebar } from "@/components/SidebarContext";
import type { AppRole } from "@/lib/access-rules";

// Sidebar gabungan HRMS. Gaya visual diambil dari Andima CRM
// (branch week9, components/dashboard/Sidebar.tsx);
// isi menu ditumpuk dari sidebar masing-masing squad D1, D2, dan D3.

type Label = { id: string; en: string };

type MenuItem = {
  label: Label;
  href: string;
  /** Rute lain yang ikut menandai menu ini aktif (mis. halaman detail di bawahnya). */
  activePrefixes?: string[];
  /** Hanya tampil untuk role ini (null = semua role). */
  roles?: AppRole[];
  /** D4: hanya tampil untuk role D4 ini. */
  d4Roles?: D4Role[];
};

/** Role D4 dari view d4_user_access (lib/neon/d4-rules.ts), ditentukan dari jabatan. */
type D4Role = "HR" | "MANAGER" | "MANAGEMENT" | "EMPLOYEE";
const D4_TEAM_ROLES: D4Role[] = ["HR", "MANAGER", "MANAGEMENT"];

type MenuSection = {
  key: "d1" | "d2" | "d3" | "d4";
  /** Hanya tampil untuk role ini (tanpa = semua role). Aturan lengkap: lib/access-rules.ts. */
  roles?: AppRole[];
  code: string;
  label: Label;
  items: MenuItem[];
};

const MENU_SECTIONS: MenuSection[] = [
  {
    key: "d1",
    code: "D1",
    roles: ["HR", "MANAGER"],
    label: { id: "Manajemen Posisi & Kompetensi", en: "Position & Competency" },
    items: [
      { label: { id: "Departemen", en: "Departments" }, href: "/manajemen-posisi-dan-kompetensi/departemen" },
      { label: { id: "Posisi Pekerjaan", en: "Job Positions" }, href: "/manajemen-posisi-dan-kompetensi/posisi" },
      { label: { id: "Definisi KPI", en: "KPI Definitions" }, href: "/manajemen-posisi-dan-kompetensi/kpi" },
      { label: { id: "Analisis Kesenjangan", en: "Gap Analysis" }, href: "/manajemen-posisi-dan-kompetensi/gap-analysis" },
      { label: { id: "Laporan & Ekspor", en: "Reports & Export" }, href: "/manajemen-posisi-dan-kompetensi/laporan" },
      { label: { id: "Log Aktivitas", en: "Activity Log" }, href: "/manajemen-posisi-dan-kompetensi/log-aktivitas" },
    ],
  },
  {
    key: "d2",
    code: "D2",
    roles: ["HR", "MANAGER"],
    label: { id: "Recruitment Pipeline", en: "Recruitment Pipeline" },
    items: [
      {
        label: { id: "Pipeline Kandidat", en: "Candidate Pipeline" },
        href: "/kanban",
        activePrefixes: ["/squad-d2/src/app/kanban", "/fit-proper", "/squad-d2/src/app/fit-proper"],
      },
      {
        label: { id: "Manajemen Lowongan", en: "Job Openings" },
        href: "/recruitment/job-openings",
        activePrefixes: ["/job-openings", "/squad-d2/src/app/job-openings"],
      },
      {
        label: { id: "Portal Lowongan Kerja", en: "Job Portal" },
        href: "/jobs",
        activePrefixes: ["/registration-form", "/squad-d2/src/app/jobs", "/squad-d2/src/app/register"],
      },
    ],
  },
  {
    key: "d3",
    code: "D3",
    label: { id: "Manajemen Karyawan", en: "Employee Management" },
    items: [
      { label: { id: "Manajemen Profil Karyawan", en: "Employee Profile Management" }, href: "/employees", activePrefixes: ["/employee-profile"] },
      { label: { id: "Registrasi Biometrik", en: "Biometric Registration" }, href: "/biometric-enrollment" },
      { label: { id: "Riwayat & Koreksi Presensi", en: "Attendance History & Correction" }, href: "/attendance" },
      { label: { id: "Presensi & Produktivitas", en: "Attendance & Productivity" }, href: "/attendance-productivity", roles: ["HR", "MANAGER"] },
      { label: { id: "Feedback & Reward", en: "Feedback & Reward" }, href: "/feedback-reward" },
      { label: { id: "Laporan & Tiket Karyawan", en: "Employee Report & Ticket" }, href: "/employee-report-ticket" },
    ],
  },
  {
    // D4 mengikuti aturannya sendiri: Employee hanya melihat kinerja sendiri + Daily KPI; HR/Manager/Management melihat tim.
    key: "d4",
    code: "D4",
    label: { id: "Kinerja & Training", en: "Performance & Training" },
    items: [
      { label: { id: "Kinerja Saya", en: "My Performance" }, href: "/dashboard", d4Roles: ["EMPLOYEE"] },
      { label: { id: "People Dashboard", en: "People Dashboard" }, href: "/dashboard", d4Roles: D4_TEAM_ROLES },
      { label: { id: "Performance Review", en: "Performance Review" }, href: "/performance", activePrefixes: ["/kpi"], d4Roles: D4_TEAM_ROLES },
      { label: { id: "Daily KPI", en: "Daily KPI" }, href: "/daily-kpi" },
      { label: { id: "Competency Gap", en: "Competency Gap" }, href: "/competency", d4Roles: D4_TEAM_ROLES },
      { label: { id: "Development Requirement", en: "Development Requirement" }, href: "/development", d4Roles: D4_TEAM_ROLES },
      { label: { id: "Training Tracking", en: "Training Tracking" }, href: "/training", d4Roles: D4_TEAM_ROLES },
    ],
  },
];

const ATTENDANCE_HREF = "/face-biometric-attendance";

function isRouteOrChild(pathname: string, route: string) {
  return pathname === route || pathname.startsWith(`${route}/`);
}

function isItemActive(pathname: string, item: MenuItem) {
  return [item.href, ...(item.activePrefixes ?? [])].some((route) => isRouteOrChild(pathname, route));
}

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { language } = useLanguage();
  const { closeMobileSidebar } = useSidebar();
  const text = (label: Label) => (language === "id" ? label.id : label.en);

  const [hrmsOpen, setHrmsOpen] = useState(true);
  // null = ikuti rute aktif; true/false = pilihan pengguna.
  const [sectionOpen, setSectionOpen] = useState<Record<string, boolean | null>>({ d1: null, d2: null, d3: null });
  const [appRole, setAppRole] = useState<AppRole | null>(null);
  // undefined = belum dimuat, null = akun tidak punya identitas D4.
  const [d4Role, setD4Role] = useState<D4Role | null | undefined>(undefined);
  const [isSigningOut, setIsSigningOut] = useState(false);

  // Role hanya dipakai untuk menyembunyikan menu yang tidak boleh diakses (aturan D3).
  useEffect(() => {
    let isMounted = true;
    async function loadRole() {
      try {
        const supabase = createClient();
        const { data: userData } = await supabase.auth.getUser();
        if (!userData.user) return;
        const { data: access } = await supabase
          .from("b2_register")
          .select("app_role")
          .eq("auth_user_id", userData.user.id)
          .eq("is_active", true)
          .maybeSingle();
        const role = access?.app_role as AppRole | undefined;
        if (isMounted && role) setAppRole(role);
        const { data: d4Access } = await supabase.from("d4_user_access").select("app_role").maybeSingle();
        if (isMounted) setD4Role((d4Access?.app_role as D4Role | undefined) ?? null);
      } catch {
        // Menu tetap tampil walau role gagal dibaca.
      }
    }
    void loadRole();
    return () => {
      isMounted = false;
    };
  }, []);

  const isAttendanceActive = isRouteOrChild(pathname, ATTENDANCE_HREF);
  const activeSectionKey = MENU_SECTIONS.find((section) => section.items.some((item) => isItemActive(pathname, item)))?.key;

  async function handleSignOut() {
    setIsSigningOut(true);
    try {
      await createClient().auth.signOut({ scope: "local" }).catch(() => undefined);
      router.replace("/login");
      router.refresh();
    } finally {
      setIsSigningOut(false);
    }
  }

  return (
    <aside
      aria-label="Main Navigation"
      className="flex h-full w-full flex-col justify-between bg-[#0F2342] text-white shadow-xl select-none"
    >
      <div className="flex min-h-0 flex-1 flex-col">
        {/* Brand Header */}
        {/* Klik logo -> kembali ke landing page (pilih modul) */}
        <Link href="/" title={language === "id" ? "Kembali ke pilih modul" : "Back to module selection"} className="flex shrink-0 items-center gap-3 px-4 pt-6 pb-5 transition-opacity hover:opacity-90">
          <Image
            src="/andima-logo.png"
            alt="Andima Logo"
            width={48}
            height={40}
            className="h-10 w-12 shrink-0 object-contain drop-shadow"
            priority
          />
          <div className="flex flex-col">
            <span className="text-[20px] font-bold leading-[28px] tracking-[-0.5px] text-white">ANDIMA</span>
            <span className="text-[12px] font-normal leading-[16px] text-[rgba(217,226,252,0.8)]">Logistics Suite</span>
          </div>
        </Link>

        <nav
          onClick={(event) => {
            // HP: tutup drawer setelah salah satu menu diklik.
            if ((event.target as HTMLElement).closest("a")) closeMobileSidebar();
          }}
          className="min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain px-4 pb-4 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
        >
          {/* Presensi wajah (D3) — menu utama tersendiri */}
          <Link
            href={ATTENDANCE_HREF}
            aria-current={isAttendanceActive ? "page" : undefined}
            className={`flex h-[40px] w-full items-center gap-2.5 rounded-[8px] px-3 text-[14px] font-medium tracking-[0.07px] text-white transition-colors ${
              // Hijau seperti tombol Presensi di sidebar asli D3.
              isAttendanceActive
                ? "bg-[#047857] shadow-sm ring-2 ring-inset ring-white/30 hover:bg-[#065F46]"
                : "bg-[#059669] shadow-sm hover:bg-[#047857] active:bg-[#065F46]"
            }`}
          >
            <ScanFace className="h-[18px] w-[18px] shrink-0" strokeWidth={1.9} />
            <span className="truncate">{language === "id" ? "Presensi" : "Attendance"}</span>
          </Link>

          {/* HRMS: D1, D2, D3 ditumpuk */}
          <div>
            <button
              type="button"
              onClick={() => setHrmsOpen((value) => !value)}
              aria-expanded={hrmsOpen}
              className="flex h-[40px] w-full cursor-pointer items-center justify-between rounded-[8px] bg-[#0550d7] px-3 text-[14px] font-medium tracking-[0.07px] text-white shadow-sm transition-colors hover:bg-[#0446b8]"
            >
              <span className="flex items-center gap-2.5">
                <Users className="h-[18px] w-[18px] shrink-0" strokeWidth={1.9} />
                <span className="truncate text-left">HRMS</span>
              </span>
              <ChevronDown className={`h-4 w-4 shrink-0 transition-transform duration-200 ${hrmsOpen ? "rotate-0" : "-rotate-90"}`} />
            </button>

            {hrmsOpen && (
              <div className="mt-2.5 space-y-2">
                {MENU_SECTIONS.filter((section) =>
                  (!section.roles || (appRole !== null && section.roles.includes(appRole))) &&
                  (section.key !== "d4" || Boolean(d4Role)),
                ).map((section) => {
                  const isSectionActive = activeSectionKey === section.key;
                  const isOpen = sectionOpen[section.key] ?? isSectionActive;
                  const items = section.items.filter((item) =>
                    (!item.roles || (appRole !== null && item.roles.includes(appRole))) &&
                    (!item.d4Roles || (Boolean(d4Role) && item.d4Roles.includes(d4Role as D4Role))),
                  );

                  return (
                    <div key={section.key}>
                      {/* Sub-judul squad (gaya "role subheading" CRM week9) */}
                      <button
                        type="button"
                        onClick={() => setSectionOpen((current) => ({ ...current, [section.key]: !isOpen }))}
                        aria-expanded={isOpen}
                        className={`flex h-[40px] w-full cursor-pointer items-center gap-2 rounded-[8px] px-3 text-left text-[14px] font-medium transition-colors ${
                          isSectionActive ? "bg-[#b0c6d4] text-[#45556c]" : "bg-transparent text-white hover:bg-white/10"
                        }`}
                      >
                        <span className="min-w-0 flex-1 truncate">{text(section.label)}</span>
                        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform duration-200 ${isOpen ? "rotate-0" : "-rotate-90"}`} />
                      </button>

                      {isOpen && (
                        <div className="ml-4 mt-2 space-y-1 border-l border-white/20 pl-2.5">
                          {items.map((item) => {
                            const isActive = isItemActive(pathname, item);
                            return (
                              <Link
                                key={`${item.href}-${item.label.en}`}
                                href={item.href}
                                aria-current={isActive ? "page" : undefined}
                                className={`flex min-h-[36px] items-center rounded-[8px] px-3 py-1.5 text-[14px] leading-snug transition-colors ${
                                  isActive
                                    ? "bg-[#b0c6d4] font-medium text-[#45556c]"
                                    : "bg-transparent font-normal text-white hover:bg-white/10"
                                }`}
                              >
                                {isActive && <span className="mr-2 size-[6px] shrink-0 rounded-full bg-[#069494]" />}
                                <span>{text(item.label)}</span>
                              </Link>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </nav>
      </div>

      {/* Logout Footer */}
      <div className="shrink-0 px-4 pb-8 pt-3">
        <button
          type="button"
          onClick={() => void handleSignOut()}
          disabled={isSigningOut}
          className="flex h-[40px] w-full cursor-pointer items-center justify-center rounded-full border-2 border-[#d9364f] bg-transparent text-[16px] font-medium text-[#d9364f] transition-colors hover:bg-[#d9364f] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d9364f] disabled:opacity-60"
        >
          <span>{isSigningOut ? (language === "id" ? "Keluar..." : "Signing out...") : "Logout"}</span>
        </button>
      </div>
    </aside>
  );
}
