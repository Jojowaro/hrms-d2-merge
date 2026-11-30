"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { messages, type SupportedLanguage, type TranslationKey } from "@/lib/i18n";
import { onAppLanguageChange, setAppLanguage } from "@/lib/language";

export type { SupportedLanguage, TranslationKey } from "@/lib/i18n";
export { pageTitleKey } from "@/lib/i18n";

type LanguageContextValue = {
  language: SupportedLanguage;
  setLanguage: (language: SupportedLanguage) => void;
  t: (key: TranslationKey) => string;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

// Web gabungan: pilihan bahasa disimpan di cookie bersama (lib/language.ts) dan diikuti D1, D2, D3, D4.
// Versi D3 sebelumnya mendahulukan localStorage di atas cookie; itu membuat pilihan bahasa dari modul lain
// (mis. D4) kembali ke pilihan lama setiap halaman dimuat ulang, jadi dihapus.

export function LanguageProvider({ children, initialLanguage = "en" }: { children: React.ReactNode; initialLanguage?: SupportedLanguage }) {
  const router = useRouter();
  const [language, setLanguageState] = useState<SupportedLanguage>(initialLanguage);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  // Ikuti toggle bahasa dari modul mana pun; render ulang halaman server D3 dalam bahasa baru.
  // router.refresh() dipanggil di luar setState (memanggilnya di dalam updater memicu error React "setState in render").
  const languageRef = useRef(language);
  useEffect(() => { languageRef.current = language; }, [language]);
  useEffect(() => onAppLanguageChange((next) => {
    if (languageRef.current === next) return;
    languageRef.current = next;
    setLanguageState(next);
    router.refresh();
  }), [router]);

  const setLanguage = useCallback((nextLanguage: SupportedLanguage) => {
    if (nextLanguage === language) return;
    setAppLanguage(nextLanguage);
  }, [language]);

  const value = useMemo<LanguageContextValue>(() => ({ language, setLanguage, t: (key) => messages[language][key] }), [language, setLanguage]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("useLanguage must be used inside LanguageProvider");
  return context;
}
