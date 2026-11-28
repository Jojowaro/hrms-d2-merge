"use client";

import type { Language } from "../../shared/text";
import { cx } from "../ui/primitives";
import { useLanguage } from "./LanguageProvider";

// Each language names itself, so someone who cannot read the current one still finds theirs.
const OPTIONS: { value: Language; label: string; name: string }[] = [
  { value: "en", label: "EN", name: "English" },
  { value: "id", label: "ID", name: "Bahasa Indonesia" },
];

/** EN | ID switch in the header; web gabungan: same pill look as the shared navbar toggle (CRM week9). */
export function LanguageToggle() {
  const { language, setLanguage, t } = useLanguage();
  return <div role="group" aria-label={t("Language")} data-testid="language-toggle" className="inline-flex shrink-0 items-center rounded-full border border-[#e2e8f0] bg-[#f1f5f9] p-[3px] text-[12px] font-medium">
    {OPTIONS.map((option) => <button key={option.value} type="button" lang={option.value} data-testid={`btn-language-${option.value}`}
      aria-pressed={language === option.value} aria-label={`${option.label}, ${option.name}`} title={option.name} onClick={() => setLanguage(option.value)}
      className={cx("cursor-pointer rounded-full px-[8px] py-[2px] text-[12px] font-medium transition-all focus-visible:outline-2 focus-visible:outline-primary-500",
        language === option.value ? "bg-white font-semibold text-[#191b22] shadow-2xs" : "text-[#424753] hover:text-[#191b22]")}>{option.label}</button>)}
  </div>;
}
