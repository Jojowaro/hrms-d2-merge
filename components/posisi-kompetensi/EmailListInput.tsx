"use client";

import { Mail, X } from "lucide-react";
import { useLanguage } from "@/utils/i18n/d1Language";

// Daftar email penerima: satu field per email. Begitu field terakhir diisi,
// field kosong baru ("Tambah email") muncul di bawahnya, tanpa batas jumlah.
export const EMAIL_FORMAT = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;

type Props = {
  /** Semua isian termasuk field kosong terakhir. */
  values: string[];
  onChange: (values: string[]) => void;
  disabled?: boolean;
};

/** Pastikan selalu ada tepat satu field kosong di akhir. */
export function withTrailingEmpty(list: string[]) {
  const filled = list.filter((value, index) => value.trim() !== "" || index === list.length - 1);
  const trimmedEnd = [...filled];
  while (trimmedEnd.length > 1 && trimmedEnd[trimmedEnd.length - 1].trim() === "" && trimmedEnd[trimmedEnd.length - 2].trim() === "") {
    trimmedEnd.pop();
  }
  if (trimmedEnd.length === 0 || trimmedEnd[trimmedEnd.length - 1].trim() !== "") trimmedEnd.push("");
  return trimmedEnd;
}

export default function EmailListInput({ values, onChange, disabled = false }: Props) {
  const { t } = useLanguage();
  const normalized = values.map((value) => value.trim().toLowerCase());

  const update = (index: number, value: string) => {
    const next = [...values];
    next[index] = value;
    // Field terakhir mulai diisi -> tambahkan field kosong baru di bawahnya.
    if (index === values.length - 1 && value.trim() !== "") next.push("");
    onChange(next);
  };

  const remove = (index: number) => onChange(withTrailingEmpty(values.filter((_, i) => i !== index)));

  // Field tengah yang dikosongkan dirapikan saat ditinggalkan (bukan saat mengetik, supaya kursor tidak lompat).
  const handleBlur = () => onChange(withTrailingEmpty(values));

  return (
    <div className="space-y-2">
      {values.map((value, index) => {
        const isLast = index === values.length - 1;
        const trimmed = value.trim();
        const invalid = trimmed !== "" && !EMAIL_FORMAT.test(trimmed);
        const duplicate = trimmed !== "" && normalized.indexOf(trimmed.toLowerCase()) !== index;
        const hasError = invalid || duplicate;
        return (
          <div key={index}>
            <div className="relative">
              <Mail size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#4d5f81]/60" />
              <input
                type="email"
                inputMode="email"
                autoComplete="off"
                value={value}
                disabled={disabled}
                onChange={(event) => update(index, event.target.value)}
                onBlur={handleBlur}
                placeholder={isLast ? t("Tambah email") : ""}
                aria-label={isLast ? t("Tambah email penerima") : t("Email penerima {number}", { number: index + 1 })}
                aria-invalid={hasError}
                className={`w-full rounded-lg border bg-white py-2 pl-8 pr-8 text-xs font-semibold text-[#1e3765] outline-none transition-colors duration-300 ease-in-out disabled:bg-[#f7f8ff] disabled:opacity-70 ${
                  hasError ? "border-[#d64545] focus:border-[#d64545]" : "border-[#becabd]/60 focus:border-[#069494]"
                }`}
              />
              {!isLast && !disabled && (
                <button
                  type="button"
                  onClick={() => remove(index)}
                  aria-label={t("Hapus email {email}", { email: trimmed || index + 1 })}
                  title={t("Hapus email ini")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[#4d5f81] transition-colors duration-300 ease-in-out hover:bg-[#fff1f2] hover:text-[#d64545]"
                >
                  <X size={13} />
                </button>
              )}
            </div>
            {hasError && (
              <p className="mt-1 text-[11px] font-semibold text-[#d64545]">
                {duplicate ? t("Email ini sudah ada di daftar.") : t("Format email tidak valid (contoh: nama@andima.co.id).")}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
