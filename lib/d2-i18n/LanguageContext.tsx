"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { en, type TranslationType } from "./en";
import { id } from "./id";
import { onAppLanguageChange, setAppLanguage } from "@/lib/language";

export type Language = "en" | "id";

type NestedKeyOf<ObjectType extends object> = {
  [Key in keyof ObjectType & (string | number)]: ObjectType[Key] extends object
    ? `${Key}` | `${Key}.${NestedKeyOf<ObjectType[Key]>}`
    : `${Key}`;
}[keyof ObjectType & (string | number)];

export type TranslationKey = NestedKeyOf<TranslationType>;
export type TranslationParams = Record<string, string | number>;

interface LanguageContextProps {
  language: Language;
  setLanguage: (lang: Language) => void;
  toggleLanguage: () => void;
  t: (
    key: string,
    fallbackOrParams?: string | TranslationParams,
    paramsOrFallback?: TranslationParams | string
  ) => string;
}

// Web gabungan: pilihan bahasa disimpan di cookie bersama (lib/language.ts), default English.

const dictionaries: Record<Language, TranslationType> = {
  en,
  id,
};

function interpolate(template: string, params?: TranslationParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, token: string) => {
    const value = params[token];
    return value !== undefined && value !== null ? String(value) : match;
  });
}

function resolveKey(dictionary: TranslationType, path: string): string | undefined {
  const keys = path.split(".");
  let current: unknown = dictionary;

  for (const key of keys) {
    if (current && typeof current === "object" && key in current) {
      current = (current as Record<string, unknown>)[key];
    } else {
      return undefined;
    }
  }

  return typeof current === "string" ? current : undefined;
}

const LanguageContext = createContext<LanguageContextProps>({
  language: "en",
  setLanguage: () => {},
  toggleLanguage: () => {},
  t: (
    key: string,
    fallbackOrParams?: string | TranslationParams,
    paramsOrFallback?: TranslationParams | string
  ) => {
    let fallback = key;
    let activeParams: TranslationParams | undefined = undefined;
    if (typeof fallbackOrParams === "string") {
      fallback = fallbackOrParams;
      if (typeof paramsOrFallback === "object") activeParams = paramsOrFallback as TranslationParams;
    } else if (typeof fallbackOrParams === "object") {
      activeParams = fallbackOrParams as TranslationParams;
      if (typeof paramsOrFallback === "string") fallback = paramsOrFallback;
    }
    return interpolate(fallback, activeParams);
  },
});

export function LanguageProvider({ children, initialLanguage = "en" }: { children: React.ReactNode; initialLanguage?: Language }) {
  // Bahasa awal dari cookie bersama, dibaca server di app/layout.tsx.
  const [language, setLanguageState] = useState<Language>(initialLanguage);

  // Ikuti toggle bahasa dari modul mana pun (sidebar, D1, D3, D4).
  useEffect(() => onAppLanguageChange(setLanguageState), []);

  const setLanguage = useCallback((nextLang: Language) => {
    setAppLanguage(nextLang);
  }, []);

  const toggleLanguage = useCallback(() => {
    setAppLanguage(language === "en" ? "id" : "en");
  }, [language]);

  const t = useCallback(
    (
      path: string,
      arg1?: string | TranslationParams,
      arg2?: TranslationParams | string
    ): string => {
      let fallback: string | undefined = undefined;
      let activeParams: TranslationParams | undefined = undefined;

      if (typeof arg1 === "string") {
        fallback = arg1;
        if (typeof arg2 === "object" && arg2 !== null) {
          activeParams = arg2 as TranslationParams;
        }
      } else if (typeof arg1 === "object" && arg1 !== null) {
        activeParams = arg1 as TranslationParams;
        if (typeof arg2 === "string") {
          fallback = arg2;
        }
      }

      const localized = resolveKey(dictionaries[language], path);
      if (localized !== undefined) {
        return interpolate(localized, activeParams);
      }

      // Fallback to English dictionary if missing in target
      const englishFallback = resolveKey(dictionaries.en, path);
      if (englishFallback !== undefined) {
        return interpolate(englishFallback, activeParams);
      }

      return interpolate(fallback ?? path, activeParams);
    },
    [language]
  );

  const value = useMemo(
    () => ({ language, setLanguage, toggleLanguage, t }),
    [language, setLanguage, toggleLanguage, t]
  );

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error("useLanguage must be used within a LanguageProvider");
  }
  return context;
}
