"use client";

import { KeyboardEvent, useCallback, useEffect, useId, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";
import { useLanguage } from "@/components/i18n/LanguageProvider";

// Date field used everywhere in D3 instead of <input type="date">. The native
// picker looks different in Safari, Chrome, macOS and Windows; this one is drawn
// by the app, so every browser shows the same calendar (the Figma design: month
// title with arrows, Sun–Sat header with the weekend in red, the chosen day in
// a blue block). Values are "YYYY-MM-DD" strings, the same as the native input.

const GAP = 6;
const EDGE = 8;
const PANEL_WIDTH = 304;
const PANEL_HEIGHT = 372;

const MONTHS = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  id: ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"],
};
const MONTHS_SHORT = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  id: ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"],
};
const WEEKDAYS = {
  en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  id: ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"],
};
const TEXT = {
  en: { placeholder: "Select date", today: "Today", clear: "Clear", previousMonth: "Previous month", nextMonth: "Next month", previousYear: "Previous year", nextYear: "Next year", chooseMonth: "Choose month and year", open: "Open calendar" },
  id: { placeholder: "Pilih tanggal", today: "Hari ini", clear: "Hapus", previousMonth: "Bulan sebelumnya", nextMonth: "Bulan berikutnya", previousYear: "Tahun sebelumnya", nextYear: "Tahun berikutnya", chooseMonth: "Pilih bulan dan tahun", open: "Buka kalender" },
};

type Month = { year: number; month: number };
type Placement = { left: number; top: number; upward: boolean };

const pad = (value: number) => String(value).padStart(2, "0");
const toIso = (year: number, month: number, day: number) => `${year}-${pad(month + 1)}-${pad(day)}`;
const isIso = (value: string | undefined): value is string => Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));

function parseIso(value: string | undefined) {
  if (!isIso(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  if (month < 1 || month > 12 || day < 1 || day > daysIn(year, month - 1)) return null;
  return { year, month: month - 1, day };
}

function daysIn(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate();
}

function todayIso() {
  const now = new Date();
  return toIso(now.getFullYear(), now.getMonth(), now.getDate());
}

// Same day number in another month, clamped to that month's length.
function shiftDate(iso: string, days: number, months = 0) {
  const date = parseIso(iso);
  if (!date) return iso;
  if (months) {
    const target = new Date(date.year, date.month + months, 1);
    return toIso(target.getFullYear(), target.getMonth(), Math.min(date.day, daysIn(target.getFullYear(), target.getMonth())));
  }
  const target = new Date(date.year, date.month, date.day + days);
  return toIso(target.getFullYear(), target.getMonth(), target.getDate());
}

function clampIso(iso: string, min?: string, max?: string) {
  if (isIso(min) && iso < min) return min;
  if (isIso(max) && iso > max) return max;
  return iso;
}

export function formatDisplayDate(iso: string | undefined, language: "en" | "id") {
  const date = parseIso(iso);
  if (!date) return "";
  return `${date.day} ${MONTHS_SHORT[language][date.month]} ${date.year}`;
}

export default function DatePicker({
  value,
  defaultValue = "",
  onChange,
  name,
  id,
  min,
  max,
  required = false,
  disabled = false,
  clearable,
  placeholder,
  ariaLabel,
  ariaDescribedBy,
  invalid = false,
  className = "",
  triggerClassName,
}: {
  value?: string;
  defaultValue?: string;
  onChange?: (next: string) => void;
  name?: string;
  id?: string;
  min?: string;
  max?: string;
  required?: boolean;
  disabled?: boolean;
  // Shows a small × to empty the field. Defaults to on for optional fields.
  clearable?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  ariaDescribedBy?: string;
  invalid?: boolean;
  className?: string;
  // Classes for the field itself, so it matches the inputs around it.
  triggerClassName?: string;
}) {
  const { language } = useLanguage();
  const lang = language === "id" ? "id" : "en";
  const text = TEXT[lang];
  const generatedId = useId();
  const triggerId = id ?? `date-${generatedId}`;
  const panelId = `${triggerId}-calendar`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [innerValue, setInnerValue] = useState(defaultValue);
  const current = value ?? innerValue;
  const selected = parseIso(current) ? current : "";
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"days" | "months">("days");
  const [shown, setShown] = useState<Month>(() => monthOf(clampIso(selected || todayIso(), min, max)));
  const [focusDay, setFocusDay] = useState(selected || todayIso());
  const [placement, setPlacement] = useState<Placement | null>(null);
  const canClear = (clearable ?? !required) && Boolean(selected) && !disabled;
  const today = todayIso();
  const todayAllowed = isAllowed(today, min, max);

  const place = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const roomBelow = window.innerHeight - rect.bottom - GAP - EDGE;
    const roomAbove = rect.top - GAP - EDGE;
    const upward = roomBelow < PANEL_HEIGHT && roomAbove > roomBelow;
    const width = Math.min(PANEL_WIDTH, window.innerWidth - EDGE * 2);
    const left = Math.max(EDGE, Math.min(rect.left, window.innerWidth - width - EDGE));
    setPlacement({ left, top: upward ? rect.top - GAP : rect.bottom + GAP, upward });
  }, []);

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  function openPanel() {
    if (disabled) return;
    const start = clampIso(selected || today, min, max);
    setShown(monthOf(start));
    setFocusDay(start);
    setView("days");
    place();
    setOpen(true);
  }

  function commit(next: string) {
    if (value === undefined) setInnerValue(next);
    onChange?.(next);
  }

  function choose(iso: string) {
    if (!isAllowed(iso, min, max)) return;
    commit(iso);
    close(true);
  }

  useEffect(() => {
    if (!open) return;
    const onMove = () => place();
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      close(false);
    };
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [close, open, place]);

  // Move keyboard focus to the active day while the calendar is open.
  useEffect(() => {
    if (!open || view !== "days") return;
    panelRef.current?.querySelector<HTMLButtonElement>(`[data-date="${focusDay}"]`)?.focus({ preventScroll: true });
  }, [focusDay, open, view, shown]);

  // A native date input goes back to its default when its form is reset (the
  // filters' Reset button); the uncontrolled picker does the same.
  useEffect(() => {
    const form = inputRef.current?.form;
    if (!form || value !== undefined) return;
    const onReset = () => setInnerValue(defaultValue);
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [defaultValue, value]);

  function moveFocus(next: string) {
    const clamped = clampIso(next, min, max);
    setFocusDay(clamped);
    const month = monthOf(clamped);
    if (month.year !== shown.year || month.month !== shown.month) setShown(month);
  }

  function onGridKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const weekday = new Date(...ymd(focusDay)).getDay();
    if (event.key === "ArrowLeft") moveFocus(shiftDate(focusDay, -1));
    else if (event.key === "ArrowRight") moveFocus(shiftDate(focusDay, 1));
    else if (event.key === "ArrowUp") moveFocus(shiftDate(focusDay, -7));
    else if (event.key === "ArrowDown") moveFocus(shiftDate(focusDay, 7));
    else if (event.key === "Home") moveFocus(shiftDate(focusDay, -weekday));
    else if (event.key === "End") moveFocus(shiftDate(focusDay, 6 - weekday));
    else if (event.key === "PageUp") moveFocus(shiftDate(focusDay, 0, event.shiftKey ? -12 : -1));
    else if (event.key === "PageDown") moveFocus(shiftDate(focusDay, 0, event.shiftKey ? 12 : 1));
    else if (event.key === "Enter" || event.key === " ") choose(focusDay);
    else return;
    event.preventDefault();
  }

  function onPanelKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (view === "months") setView("days");
      else close(true);
    }
  }

  function changeMonth(step: number) {
    const next = new Date(shown.year, shown.month + step, 1);
    setShown({ year: next.getFullYear(), month: next.getMonth() });
  }

  const minMonth = parseIso(min);
  const maxMonth = parseIso(max);
  const canGoBack = !minMonth || shown.year > minMonth.year || (shown.year === minMonth.year && shown.month > minMonth.month);
  const canGoForward = !maxMonth || shown.year < maxMonth.year || (shown.year === maxMonth.year && shown.month < maxMonth.month);
  const canYearBack = !minMonth || shown.year > minMonth.year;
  const canYearForward = !maxMonth || shown.year < maxMonth.year;

  const firstWeekday = new Date(shown.year, shown.month, 1).getDay();
  const dayCount = daysIn(shown.year, shown.month);
  const cells: (string | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: dayCount }, (_, index) => toIso(shown.year, shown.month, index + 1)),
  ];

  const borderClass = invalid ? "border-red-500!" : "";
  const fieldClass = triggerClassName ?? "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800";

  return (
    <span className={`relative block min-w-0 ${className}`}>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        aria-label={ariaLabel ? `${ariaLabel}${selected ? `: ${formatDisplayDate(selected, lang)}` : ""}` : undefined}
        aria-describedby={ariaDescribedBy}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        disabled={disabled}
        onClick={() => (open ? close(false) : openPanel())}
        onKeyDown={(event) => { if (event.key === "ArrowDown") { event.preventDefault(); openPanel(); } }}
        className={`${fieldClass} ${borderClass} flex items-center gap-2 text-left outline-none transition focus-visible:border-[#3B6FF5] focus-visible:ring-2 focus-visible:ring-[#3B6FF5]/20 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500 ${canClear ? "pr-9" : ""}`}
      >
        <span className={`min-w-0 flex-1 truncate tabular-nums ${selected ? "" : "text-slate-400"}`}>{selected ? formatDisplayDate(selected, lang) : placeholder ?? text.placeholder}</span>
        {!canClear && <CalendarDays aria-hidden="true" className="size-4 shrink-0 text-slate-400" />}
      </button>
      {canClear && (
        <button
          type="button"
          aria-label={`${text.clear}${ariaLabel ? ` ${ariaLabel}` : ""}`}
          onClick={(event) => { event.preventDefault(); commit(""); triggerRef.current?.focus(); }}
          className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      )}
      {name !== undefined && (
        <input
          ref={inputRef}
          tabIndex={-1}
          aria-hidden="true"
          name={name}
          required={required}
          value={selected}
          onChange={() => undefined}
          onFocus={() => triggerRef.current?.focus()}
          className="pointer-events-none absolute inset-x-0 bottom-0 h-px w-full opacity-0"
        />
      )}
      {open && placement && (
        <div
          ref={panelRef}
          id={panelId}
          role="dialog"
          aria-modal="false"
          aria-label={ariaLabel ?? text.open}
          onKeyDown={onPanelKeyDown}
          // The panel sits inside the field's <label> on most forms; a click that
          // bubbled to it would "click" the field again and toggle the panel.
          onClick={(event) => event.preventDefault()}
          style={{ position: "fixed", left: placement.left, top: placement.top, width: Math.min(PANEL_WIDTH, typeof window === "undefined" ? PANEL_WIDTH : window.innerWidth - EDGE * 2), transform: placement.upward ? "translateY(-100%)" : undefined }}
          className="z-[70] rounded-lg border border-[#DBE1E4] bg-white px-3 pb-3 pt-3.5 font-[family-name:var(--font-inter)] shadow-[0_12px_32px_rgba(15,35,66,0.12)]"
        >
          <div className="flex items-center justify-between gap-2 px-1.5">
            <button
              type="button"
              aria-label={text.chooseMonth}
              aria-expanded={view === "months"}
              onClick={() => setView(view === "days" ? "months" : "days")}
              className="rounded-md px-1 py-0.5 text-base font-medium text-[#171D2F] outline-none transition hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-[#3B6FF5]/30"
            >
              {view === "days" ? `${MONTHS[lang][shown.month]} ${shown.year}` : shown.year}
            </button>
            <div className="flex items-center gap-1">
              <button type="button" aria-label={view === "days" ? text.previousMonth : text.previousYear} disabled={view === "days" ? !canGoBack : !canYearBack} onClick={() => (view === "days" ? changeMonth(-1) : setShown({ ...shown, year: shown.year - 1 }))} className="grid size-8 place-items-center rounded-md text-[#171D2F] outline-none transition hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-[#3B6FF5]/30 disabled:pointer-events-none disabled:text-[#B6C2CF]">
                <ChevronLeft className="size-5" aria-hidden="true" />
              </button>
              <button type="button" aria-label={view === "days" ? text.nextMonth : text.nextYear} disabled={view === "days" ? !canGoForward : !canYearForward} onClick={() => (view === "days" ? changeMonth(1) : setShown({ ...shown, year: shown.year + 1 }))} className="grid size-8 place-items-center rounded-md text-[#171D2F] outline-none transition hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-[#3B6FF5]/30 disabled:pointer-events-none disabled:text-[#B6C2CF]">
                <ChevronRight className="size-5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {view === "days" ? (
            <>
              <div className="mt-3 grid grid-cols-7 text-center text-xs" aria-hidden="true">
                {WEEKDAYS[lang].map((day, index) => (
                  <span key={day} className={`py-1.5 ${index === 0 || index === 6 ? "text-[#E5625F]" : "text-[#171D2F]"}`}>{day}</span>
                ))}
              </div>
              <div role="grid" aria-label={`${MONTHS[lang][shown.month]} ${shown.year}`} onKeyDown={onGridKeyDown} className="grid grid-cols-7 gap-y-1">
                {cells.map((iso, index) => {
                  if (!iso) return <span key={`blank-${index}`} aria-hidden="true" />;
                  const day = Number(iso.slice(8));
                  const isSelected = iso === selected;
                  const allowed = isAllowed(iso, min, max);
                  const isSunday = index % 7 === 0;
                  const isToday = iso === today;
                  return (
                    <button
                      key={iso}
                      type="button"
                      role="gridcell"
                      data-date={iso}
                      tabIndex={iso === focusDay ? 0 : -1}
                      aria-selected={isSelected}
                      aria-current={isToday ? "date" : undefined}
                      aria-label={`${day} ${MONTHS[lang][shown.month]} ${shown.year}`}
                      disabled={!allowed}
                      onClick={() => choose(iso)}
                      className={`mx-auto flex h-9 w-full max-w-10 items-center justify-center rounded-[10px] text-sm tabular-nums outline-none transition focus-visible:ring-2 focus-visible:ring-[#3B6FF5]/40 ${
                        isSelected
                          ? "bg-[#4A6FEA] font-medium text-white"
                          : !allowed
                            ? "cursor-not-allowed text-slate-300"
                            : `cursor-pointer hover:bg-[#EEF0F6] ${isSunday ? "text-[#E5625F]" : "text-[#6B7280]"} ${isToday ? "font-semibold underline decoration-[#4A6FEA] decoration-2 underline-offset-4" : ""}`
                      }`}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="mt-3 grid grid-cols-3 gap-2">
              {MONTHS_SHORT[lang].map((label, month) => {
                const first = toIso(shown.year, month, 1);
                const last = toIso(shown.year, month, daysIn(shown.year, month));
                const allowed = !(isIso(max) && first > max) && !(isIso(min) && last < min);
                const isCurrent = selected && monthOf(selected).year === shown.year && monthOf(selected).month === month;
                return (
                  <button
                    key={label}
                    type="button"
                    disabled={!allowed}
                    onClick={() => { setShown({ year: shown.year, month }); setFocusDay(clampIso(toIso(shown.year, month, 1), min, max)); setView("days"); }}
                    className={`h-11 rounded-[10px] text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-[#3B6FF5]/40 ${isCurrent ? "bg-[#4A6FEA] font-medium text-white" : allowed ? "text-[#171D2F] hover:bg-[#EEF0F6]" : "cursor-not-allowed text-slate-300"}`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}

          {(todayAllowed || canClear) && view === "days" && (
            <div className="mt-2 flex items-center justify-between border-t border-slate-100 px-1.5 pt-2 text-xs font-semibold">
              {todayAllowed ? <button type="button" onClick={() => choose(today)} className="rounded-md px-1.5 py-1 text-[#3B6FF5] transition hover:bg-blue-50">{text.today}</button> : <span />}
              {canClear && <button type="button" onClick={() => { commit(""); close(true); }} className="rounded-md px-1.5 py-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800">{text.clear}</button>}
            </div>
          )}
        </div>
      )}
    </span>
  );
}

function monthOf(iso: string): Month {
  const date = parseIso(iso);
  if (!date) {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }
  return { year: date.year, month: date.month };
}

function ymd(iso: string): [number, number, number] {
  const date = parseIso(iso);
  return date ? [date.year, date.month, date.day] : [1970, 0, 1];
}

function isAllowed(iso: string, min?: string, max?: string) {
  return !(isIso(min) && iso < min) && !(isIso(max) && iso > max);
}
