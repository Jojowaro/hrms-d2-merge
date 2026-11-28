"use client";

import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import AppNavbar from "@/components/AppNavbar";
import { useLanguage } from "@/utils/i18n/d1Language";
import { LanguageToggle, NotificationBell } from "@/components/posisi-kompetensi/HeaderControls";
import { createClient } from "@/utils/supabase/client";
import { accessFromAppRole, canDo, type D1Access } from "@/utils/d1AccessRules";

export type ViewRole = "manager" | "employee";

interface PosisiKompetensiContextType {
  /** "manager" = boleh tambah/ubah (role HR atau Manager); "employee" = baca saja. */
  viewRole: ViewRole;
  setViewRole: (role: ViewRole) => void;
  access: D1Access;
  canEdit: boolean;
  /** Hapus dan pulihkan hanya untuk role Manager. */
  canDelete: boolean;
  accessLoading: boolean;
}

const PosisiKompetensiContext = createContext<PosisiKompetensiContextType>({
  viewRole: "employee",
  setViewRole: () => {},
  access: "readonly",
  canEdit: false,
  canDelete: false,
  accessLoading: true,
});

export const usePosisiKompetensiRole = () => useContext(PosisiKompetensiContext);

const PAGE_TITLES: Record<string, string> = {
  "/manajemen-posisi-dan-kompetensi/posisi": "Posisi Pekerjaan",
  "/manajemen-posisi-dan-kompetensi/departemen": "Departemen",
  "/manajemen-posisi-dan-kompetensi/kpi": "Definisi KPI",
  "/manajemen-posisi-dan-kompetensi/gap-analysis": "Analisis Kesenjangan (Gap)",
  "/manajemen-posisi-dan-kompetensi/laporan": "Laporan & Ekspor",
  "/manajemen-posisi-dan-kompetensi/log-aktivitas": "Log Aktivitas",
};

type LoggedUserProfile = {
  name: string;
  role: string;
  initials: string;
};

const defaultUserProfile: LoggedUserProfile = {
  name: "Andima User",
  role: "HRMS User",
  initials: "AU",
};

export default function PosisiKompetensiShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const { t } = useLanguage();
  // Role dari b2_register.app_role; server juga memeriksa role ini di setiap perubahan data (utils/d1Access.ts).
  const [access, setAccess] = useState<D1Access>("readonly");
  const [accessLoading, setAccessLoading] = useState(true);
  const canEdit = canDo(access, "edit");
  const canDelete = canDo(access, "delete");
  const viewRole: ViewRole = canEdit ? "manager" : "employee";
  const setViewRole = () => {};
  // Nama/role tampil lewat chip akun bersama di AppNavbar; state ini dipertahankan dari D1.
  const [, setUserProfile] = useState<LoggedUserProfile>(defaultUserProfile);

  useEffect(() => {
    let isMounted = true;

    async function loadUserProfile() {
      try {
        const supabase = createClient();
        const { data: userData } = await supabase.auth.getUser();
        const user = userData.user;

        if (!user || !isMounted) {
          if (isMounted) setAccessLoading(false);
          return;
        }

        // Web gabungan: role dari b2_register (sumber role bersama), bukan d3_user_access yang tidak lagi disinkronkan di Neon.
        const { data: access } = await supabase
          .from("b2_register")
          .select("app_role")
          .eq("auth_user_id", user.id)
          .eq("is_active", true)
          .maybeSingle();

        const metadataName = user.user_metadata?.full_name;
        const name = typeof metadataName === "string" && metadataName.trim()
          ? metadataName.trim()
          : user.email?.split("@")[0] ?? "Andima User";

        const role = access?.app_role === "HR"
          ? "HR"
          : access?.app_role === "MANAGER"
            ? "Manager"
            : access?.app_role === "EMPLOYEE"
              ? "Employee"
              : "HRMS User";

        const initials = name
          .split(" ")
          .filter(Boolean)
          .map((part) => part[0])
          .join("")
          .slice(0, 2)
          .toUpperCase() || "AU";

        if (isMounted) {
          setUserProfile({ name, role, initials });
          setAccess(accessFromAppRole(access?.app_role));
          setAccessLoading(false);
        }
      } catch {
        if (isMounted) {
          setUserProfile(defaultUserProfile);
          setAccessLoading(false);
        }
      }
    }

    void loadUserProfile();
    return () => {
      isMounted = false;
    };
  }, []);

  // Nilai context stabil: buka/tutup sidebar tidak membuat seluruh isi halaman ikut di-render ulang.
  const contextValue = useMemo(
    () => ({ viewRole, setViewRole, access, canEdit, canDelete, accessLoading }),
    [viewRole, access, canEdit, canDelete, accessLoading]
  );

  // Sidebar & navbar disediakan shell gabungan (components/AppShell.tsx + AppNavbar, gaya CRM).
  return (
    <PosisiKompetensiContext.Provider value={contextValue}>
      <div className="min-h-screen bg-[#f7f8ff] text-[#121b2e]">
        <AppNavbar
          breadcrumbs={["HRMS", t("Manajemen Posisi & Kompetensi"), t(PAGE_TITLES[pathname] || "Modul")]}
          actions={[<LanguageToggle key="lang" />, <NotificationBell key="bell" />]}
        />

        {/* Page Content */}
        <div className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6">
          {children}
        </div>
      </div>
    </PosisiKompetensiContext.Provider>
  );
}
