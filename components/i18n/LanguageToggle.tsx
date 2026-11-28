"use client";

import { useLanguage, type SupportedLanguage, type TranslationKey } from "@/components/i18n/LanguageProvider";

// Text labels instead of flag emoji: Windows does not render regional-indicator
// flags (it shows the letters "ID" / "GB" in boxes), so plain text looks the
// same on Windows, macOS, and mobile. EN comes first and is the default
// (QA BUG-D3-026).
const options: { value: SupportedLanguage; label: string; nameKey: TranslationKey }[] = [
  { value: "en", label: "EN", nameKey: "english" },
  { value: "id", label: "ID", nameKey: "indonesian" },
];

export default function LanguageToggle() {
  const { language, setLanguage, t } = useLanguage();

  return (
    <div
      role="group"
      aria-label={t("language")}
      className="inline-flex shrink-0 items-center rounded-full border border-[#e2e8f0] bg-[#f1f5f9] p-[3px] text-[12px] font-medium"
    >
      {options.map((option) => {
        const isActive = language === option.value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => setLanguage(option.value)}
            aria-pressed={isActive}
            title={t(option.nameKey)}
            className={`cursor-pointer rounded-full px-[8px] py-[2px] text-[12px] font-medium transition-all ${
              isActive ? "bg-white font-semibold text-[#191b22] shadow-2xs" : "text-[#424753] hover:text-[#191b22]"
            }`}
          >
            <span aria-hidden="true">{option.label}</span>
            <span className="sr-only">{t(option.nameKey)}</span>
          </button>
        );
      })}
    </div>
  );
}
