// Bahasa bersama web gabungan (D1, D2, D3, D4, sidebar, navbar).
//
// Satu sumber: cookie "andima-hrms-language" ("en" | "id"), default English. Setiap squad tetap memakai kamus dan
// Context-nya sendiri, tetapi semuanya membaca cookie ini saat render pertama dan saling mengikuti lewat event
// window "andima-language-change" (tab yang sama) serta event "storage" (tab lain).

export type AppLanguage = "en" | "id";

export const LANGUAGE_COOKIE = "andima-hrms-language";
export const DEFAULT_APP_LANGUAGE: AppLanguage = "en";
const LANGUAGE_EVENT = "andima-language-change";
/** Diisi juga supaya tab lain ikut berganti (event "storage" hanya muncul untuk localStorage). */
const STORAGE_KEY = "andima-hrms-language-v2";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function normalizeAppLanguage(value: string | null | undefined): AppLanguage {
  return value?.toLowerCase() === "id" ? "id" : "en";
}

/** Bahasa dari cookie (browser). Di server pakai cookies() dan normalizeAppLanguage. */
export function readAppLanguage(): AppLanguage {
  if (typeof document === "undefined") return DEFAULT_APP_LANGUAGE;
  const match = document.cookie.match(new RegExp(`(?:^|; )${LANGUAGE_COOKIE}=([^;]*)`));
  return normalizeAppLanguage(match?.[1]);
}

/** Ganti bahasa untuk semua modul sekaligus. */
export function setAppLanguage(language: AppLanguage) {
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${LANGUAGE_COOKIE}=${language}; path=/; max-age=${COOKIE_MAX_AGE}; samesite=lax${secure}`;
  try {
    window.localStorage.setItem(STORAGE_KEY, language);
  } catch {
    // Penyimpanan diblokir: cookie tetap menyimpan pilihan.
  }
  document.documentElement.lang = language;
  window.dispatchEvent(new CustomEvent<AppLanguage>(LANGUAGE_EVENT, { detail: language }));
}

/** Dengarkan perubahan bahasa dari modul mana pun (tab ini atau tab lain). Mengembalikan fungsi berhenti. */
export function onAppLanguageChange(listener: (language: AppLanguage) => void) {
  const onLocal = (event: Event) => listener(normalizeAppLanguage((event as CustomEvent<AppLanguage>).detail));
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY && event.newValue) listener(normalizeAppLanguage(event.newValue));
  };
  window.addEventListener(LANGUAGE_EVENT, onLocal);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(LANGUAGE_EVENT, onLocal);
    window.removeEventListener("storage", onStorage);
  };
}
