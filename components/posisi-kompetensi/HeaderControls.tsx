"use client";

import { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { useLanguage, type Lang } from "@/utils/i18n/d1Language";

/** Toggle bahasa EN/ID di header. Memakai LanguageContext (utils/i18n/d1Language.tsx): semua teks D1 ikut berganti. */
export function LanguageToggle() {
  const { lang, setLang, t } = useLanguage();
  const options: Lang[] = ["EN", "ID"];

  return (
    <div
      role="radiogroup"
      aria-label={t("Bahasa")}
      className="relative inline-flex items-center rounded-full border border-[#e2e8f0] bg-[#f1f5f9] p-[3px] text-[12px] font-medium"
    >
      {/* Latar putih yang bergeser ke pilihan aktif. */}
      <span
        aria-hidden="true"
        className={`absolute top-[3px] bottom-[3px] left-[3px] w-8 rounded-full bg-white shadow-2xs transition-transform duration-300 ease-in-out ${
          lang === "ID" ? "translate-x-8" : "translate-x-0"
        }`}
      />
      {options.map((option) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={lang === option}
          onClick={() => setLang(option)}
          className={`relative z-10 w-8 py-[2px] text-[12px] transition-colors duration-300 ease-in-out ${
            lang === option ? "font-semibold text-[#191b22]" : "font-medium text-[#424753] hover:text-[#191b22]"
          }`}
        >
          {option}
        </button>
      ))}
    </div>
  );
}

/** Ikon notifikasi. Badge merah hanya muncul bila ada notifikasi (sumber data notifikasi belum ada). */
export function NotificationBell({ count = 0 }: { count?: number }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={count > 0 ? t("Notifikasi ({count} baru)", { count }) : t("Notifikasi")}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="relative grid size-9 place-items-center rounded-lg text-[#64748b] transition-colors duration-300 ease-in-out hover:bg-[#f1f3ff] hover:text-[#1e293b]"
      >
        <Bell size={18} />
        {count > 0 && (
          <span className="absolute right-0.5 top-0.5 grid min-w-4 place-items-center rounded-full bg-[#d64545] px-1 text-[10px] font-bold leading-4 text-white">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={t("Notifikasi")}
          className="absolute right-0 z-40 mt-2 w-72 rounded-2xl border border-[#d9e2fc] bg-white p-4 shadow-[0_8px_24px_rgba(15,35,66,0.15)]"
        >
          <p className="text-sm font-bold text-[#121b2e]">{t("Notifikasi")}</p>
          <p className="mt-3 py-4 text-center text-xs text-[#4d5f81]">{t("Belum ada notifikasi.")}</p>
        </div>
      )}
    </div>
  );
}
