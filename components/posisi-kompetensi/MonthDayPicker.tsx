"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronDown } from "lucide-react";
import { useLanguage } from "@/utils/i18n/d1Language";

// Pemilih "tanggal pengiriman bulanan" berbentuk kalender.
// Nilai yang disimpan hanya tanggal (1–28) karena laporan dikirim setiap bulan;
// tanggal 29–31 dinonaktifkan supaya tanggal itu ada di semua bulan (termasuk Februari).
// Nama bulan mengikuti bahasa aktif lewat Intl (locale dari useLanguage).
const WEEKDAYS = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const WEEKDAYS_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const MAX_MONTHLY_DAY = 28;

type Props = {
  value: number;
  onChange: (day: number) => void;
  disabled?: boolean;
};

export default function MonthDayPicker({ value, onChange, disabled = false }: Props) {
  const { t, lang, locale } = useLanguage();
  const [open, setOpen] = useState(false);
  const today = new Date();
  const rootRef = useRef<HTMLDivElement>(null);

  // Tutup bila klik di luar kalender atau tekan Escape.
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

  // Grid mengikuti susunan hari bulan berjalan (tanpa judul bulan; yang dipilih hanya tanggalnya).
  const year = today.getFullYear();
  const month = today.getMonth();
  const leadingBlanks = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: leadingBlanks }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  const isToday = (day: number) =>
    day === today.getDate() && month === today.getMonth() && year === today.getFullYear();

  // Pengiriman berikutnya: tanggal terpilih bulan ini bila belum lewat, kalau sudah lewat bulan depan.
  const nextSend = (() => {
    const thisMonth = new Date(today.getFullYear(), today.getMonth(), value);
    const base = thisMonth >= new Date(today.getFullYear(), today.getMonth(), today.getDate())
      ? thisMonth
      : new Date(today.getFullYear(), today.getMonth() + 1, value);
    return base.toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" });
  })();

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="flex w-full items-center justify-between rounded-lg border border-[#becabd]/60 bg-white px-3 py-2 text-xs font-semibold text-[#1e3765] outline-none transition-colors duration-300 ease-in-out hover:border-[#069494] focus:border-[#069494] disabled:cursor-not-allowed disabled:bg-[#f7f8ff] disabled:opacity-70"
      >
        <span className="flex items-center gap-2">
          <CalendarDays size={14} className="text-[#069494]" />
          {t("Tanggal {day} setiap bulan", { day: value })}
        </span>
        <ChevronDown size={14} className={`transition-transform duration-300 ease-in-out ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t("Pilih tanggal pengiriman")}
          className="absolute right-0 z-30 mt-2 w-full min-w-[17rem] rounded-2xl border border-[#d9e2fc] bg-white p-4 shadow-[0_8px_24px_rgba(15,35,66,0.15)]"
        >
          <div className="grid grid-cols-7 gap-1 text-center">
            {(lang === "EN" ? WEEKDAYS_EN : WEEKDAYS).map((name, index) => (
              <span
                key={name}
                className={`py-1 text-[11px] font-semibold ${index === 0 || index === 6 ? "text-[#d64545]" : "text-[#121b2e]"}`}
              >
                {name}
              </span>
            ))}
            {cells.map((day, index) => {
              if (day === null) return <span key={`blank-${index}`} />;
              const weekend = index % 7 === 0 || index % 7 === 6;
              const selected = day === value;
              const tooLate = day > MAX_MONTHLY_DAY;
              return (
                <button
                  key={day}
                  type="button"
                  disabled={tooLate}
                  title={tooLate ? t("Pilih tanggal 1–{max} supaya ada di setiap bulan", { max: MAX_MONTHLY_DAY }) : t("Kirim setiap tanggal {day}", { day })}
                  onClick={() => {
                    onChange(day);
                    setOpen(false);
                  }}
                  className={`h-8 rounded-lg text-xs transition-colors duration-300 ease-in-out ${
                    selected
                      ? "bg-[#3b6ff5] font-bold text-white shadow-sm"
                      : tooLate
                        ? "cursor-not-allowed text-[#c8cfdc] line-through"
                        : `${weekend ? "text-[#d64545]" : "text-[#4d5f81]"} hover:bg-[#eaf1fd] ${isToday(day) ? "ring-1 ring-[#3b6ff5]/50" : ""}`
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>

          <p className="mt-3 border-t border-[#d9e2fc] pt-2 text-[11px] text-[#4d5f81]">
            {t("Jadwal berikutnya:")} <b className="text-[#121b2e]">{nextSend}</b>
          </p>
        </div>
      )}
    </div>
  );
}
