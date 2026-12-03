import type { Metadata } from "next";
import { redirect } from "next/navigation";
import LandingPage from "@/components/landing/LandingPage";
import { getPrisma } from "@/lib/neon/prisma";
import { createClient } from "@/utils/supabase/server";
import { cookies } from "next/headers";
import { LANGUAGE_COOKIE, normalizeAppLanguage } from "@/lib/language";

export const metadata: Metadata = {
  title: "Pilih Modul",
  description: "Landing page PT Andima Transportindo: pilih modul divisi.",
};

const ROLE_LABELS: Record<string, string> = { HR: "HR", MANAGER: "Manager", EMPLOYEE: "Employee", STAFF: "Staff", MANAGEMENT: "Management" };
const ROLE_LABELS_ID: Record<string, string> = { ...ROLE_LABELS, EMPLOYEE: "Karyawan", MANAGEMENT: "Manajemen" };

// Alur web gabungan: login -> landing page (halaman ini) -> fitur.
export default async function RootPage({ searchParams }: { searchParams: Promise<{ akses?: string }> }) {
  const { akses } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const account = await getPrisma().b2_register.findFirst({
    where: { auth_user_id: user.id, is_active: true },
    select: { full_name: true, app_role: true },
  });

  const role = (account?.app_role as string | null) ?? null;
  const userName = account?.full_name?.trim() || user.email?.split("@")[0] || "Pengguna";
  // Tujuan awal modul HR sama seperti aturan login D3 sebelumnya.
  const hrmsHref = role === "HR" ? "/face-biometric-attendance" : "/employees";
  const language = normalizeAppLanguage((await cookies()).get(LANGUAGE_COOKIE)?.value);
  const labels = language === "id" ? ROLE_LABELS_ID : ROLE_LABELS;

  return (
    <LandingPage
      hrmsHref={hrmsHref}
      userName={userName}
      roleLabel={role ? labels[role] ?? role : language === "id" ? "Pengguna HRMS" : "HRMS User"}
      accessDenied={akses === "ditolak"}
      language={language}
    />
  );
}
