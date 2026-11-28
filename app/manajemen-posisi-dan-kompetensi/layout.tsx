import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { LANGUAGE_COOKIE, normalizeAppLanguage } from "@/lib/language";
import PosisiKompetensiShell from "@/components/posisi-kompetensi/PosisiKompetensiShell";
import { LanguageProvider } from "@/utils/i18n/d1Language";

// Shell (sidebar + header) dipasang sekali di layout, jadi tidak dibuat ulang saat pindah halaman D1.
// Akibatnya tombol bulat dan status sidebar tidak "melompat" setiap ganti halaman.
export default async function ManajemenPosisiLayout({ children }: { children: ReactNode }) {
  // Bahasa bersama web gabungan (cookie), supaya render pertama sudah dalam bahasa yang dipilih.
  const language = normalizeAppLanguage((await cookies()).get(LANGUAGE_COOKIE)?.value);
  // LanguageProvider (React Context) membungkus shell + semua halaman D1 supaya toggle EN/ID berlaku di mana saja.
  return (
    <LanguageProvider initialLanguage={language}>
      <PosisiKompetensiShell>{children}</PosisiKompetensiShell>
    </LanguageProvider>
  );
}
