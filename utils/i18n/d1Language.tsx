"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { EN_DICTIONARY } from "@/utils/i18n/dictionaries";
import { onAppLanguageChange, readAppLanguage, setAppLanguage, type AppLanguage } from "@/lib/language";

// Bahasa modul D1 memakai React Context API.
// - Teks sumber di kode tetap Bahasa Indonesia dan sekaligus menjadi kunci kamus.
// - t("Tambah Posisi Baru") -> "Add New Position" saat EN; teks yang belum ada di kamus tampil apa adanya.
// - Variabel: t("Menampilkan {from}–{to}", { from: 1, to: 10 }).

export type Lang = "ID" | "EN";
export type TranslateVars = Record<string, string | number>;

// Web gabungan: pilihan bahasa disimpan di cookie bersama (lib/language.ts), default English.
const toLang = (language: AppLanguage): Lang => (language === "id" ? "ID" : "EN");

// Bahasa aktif untuk kode di luar komponen React (mis. helper SweetAlert di utils/d1Alert.ts).
// Di browser langsung dari cookie bersama, supaya helper di luar React memakai bahasa yang benar sejak awal.
let activeLang: Lang = typeof document === "undefined" ? "EN" : toLang(readAppLanguage());
const reportedMissing = new Set<string>();

function fill(text: string, vars?: TranslateVars) {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, key: string) => (key in vars ? String(vars[key]) : match));
}

/** Terjemahkan teks ke bahasa tertentu (default: bahasa aktif). Aman dipanggil di luar komponen. */
export function translate(text: string, vars?: TranslateVars, lang: Lang = activeLang) {
  if (lang === "EN") {
    const english = EN_DICTIONARY[text];
    if (english === undefined && process.env.NODE_ENV === "development" && text && !reportedMissing.has(text)) {
      reportedMissing.add(text);
      console.warn(`[D1 i18n] Belum ada terjemahan EN: "${text}"`);
    }
    return fill(english ?? text, vars);
  }
  return fill(text, vars);
}

export function getActiveLang() {
  return activeLang;
}

/** Locale untuk format tanggal/angka. */
export function localeFor(lang: Lang) {
  return lang === "EN" ? "en-GB" : "id-ID";
}

type LanguageContextValue = {
  lang: Lang;
  setLang: (lang: Lang) => void;
  /** Terjemahkan teks sumber (Bahasa Indonesia) ke bahasa aktif. */
  t: (text: string, vars?: TranslateVars) => string;
  /** Locale untuk toLocaleDateString / Intl ("id-ID" atau "en-GB"). */
  locale: string;
};

// Nilai default dipakai komponen yang dirender di luar Provider: English (bahasa awal web gabungan), tanpa error.
const LanguageContext = createContext<LanguageContextValue>({
  lang: "EN",
  setLang: () => {},
  t: (text, vars) => translate(text, vars, "EN"),
  locale: localeFor("EN"),
});

export function LanguageProvider({ children, initialLanguage = "en" }: { children: ReactNode; initialLanguage?: AppLanguage }) {
  // Bahasa awal dari cookie bersama, dibaca server (app/manajemen-posisi-dan-kompetensi/layout.tsx).
  const [lang, setLangState] = useState<Lang>(() => toLang(initialLanguage));

  // Ikuti toggle bahasa dari modul mana pun (sidebar, D2, D3, D4).
  useEffect(() => onAppLanguageChange((next) => setLangState(toLang(next))), []);

  useEffect(() => {
    activeLang = lang;
    document.documentElement.lang = lang === "EN" ? "en" : "id";
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    activeLang = next;
    setAppLanguage(next === "EN" ? "en" : "id");
  }, []);

  const t = useCallback((text: string, vars?: TranslateVars) => translate(text, vars, lang), [lang]);

  const value = useMemo(() => ({ lang, setLang, t, locale: localeFor(lang) }), [lang, setLang, t]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}
