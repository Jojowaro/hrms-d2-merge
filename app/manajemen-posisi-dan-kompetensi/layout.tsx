import type { ReactNode } from "react";
import PosisiKompetensiShell from "@/components/posisi-kompetensi/PosisiKompetensiShell";
import { LanguageProvider } from "@/utils/i18n/d1Language";

// Shell (sidebar + header) dipasang sekali di layout, jadi tidak dibuat ulang saat pindah halaman D1.
// Akibatnya tombol bulat dan status sidebar tidak "melompat" setiap ganti halaman.
export default function ManajemenPosisiLayout({ children }: { children: ReactNode }) {
  // LanguageProvider (React Context) membungkus shell + semua halaman D1 supaya toggle EN/ID berlaku di mana saja.
  return (
    <LanguageProvider>
      <PosisiKompetensiShell>{children}</PosisiKompetensiShell>
    </LanguageProvider>
  );
}
