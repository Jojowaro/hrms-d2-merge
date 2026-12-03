"use client";

import { ChevronDown } from "lucide-react";
import { KeyboardEvent, ReactNode, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";

// Dropdown from the PISD design system (Figma, page "design system"): a pill
// trigger with a dark outline and a grey chevron, and a white rounded panel that
// repeats the placeholder in light grey above bold options, the chosen one on a
// blue-grey band. It replaces the browser's native <select>, whose list the page
// cannot style.
//
// The list is placed with position: fixed so a card or panel with overflow
// never clips it, and it opens upward when there is no room below. For plain
// HTML forms (server actions) pass `name`: the value is posted through an
// invisible input that also carries `required`, so the browser still blocks an
// empty submit.

export type SelectOption = { value: string; label: ReactNode; disabled?: boolean };

const GAP = 6;
const LIST_MAX_HEIGHT = 264;
const LIST_MIN_HEIGHT = 120;
const EDGE = 8;

const sizeClass = {
  md: { trigger: "min-h-10 px-4 py-2 text-sm", option: "px-4 py-2.5 text-sm", icon: 16, row: 40 },
  sm: { trigger: "min-h-8 px-3 py-1.5 text-xs", option: "px-3 py-2 text-xs", icon: 14, row: 32 },
} as const;

type Placement = { left: number; top: number; width: number; maxHeight: number; upward: boolean };

export default function Select({
  options,
  value,
  defaultValue = "",
  onChange,
  name,
  required = false,
  disabled = false,
  placeholder,
  ariaLabel,
  ariaDescribedBy,
  id,
  invalid = false,
  size = "md",
  align = "left",
  fullWidth = true,
  leadingIcon,
  className = "",
}: {
  options: SelectOption[];
  value?: string;
  defaultValue?: string;
  onChange?: (next: string) => void;
  name?: string;
  required?: boolean;
  disabled?: boolean;
  placeholder?: ReactNode;
  ariaLabel?: string;
  ariaDescribedBy?: string;
  id?: string;
  invalid?: boolean;
  size?: keyof typeof sizeClass;
  align?: "left" | "center";
  fullWidth?: boolean;
  leadingIcon?: ReactNode;
  className?: string;
}) {
  const listId = useId();
  const triggerId = id ?? `${listId}-trigger`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [innerValue, setInnerValue] = useState(defaultValue);
  const current = value ?? innerValue;
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<Placement | null>(null);
  const enabledIndexes = useMemo(() => options.flatMap((option, index) => (option.disabled ? [] : [index])), [options]);
  const selectedIndex = options.findIndex((option) => option.value === current);
  const [activeIndex, setActiveIndex] = useState(selectedIndex);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;
  const styles = sizeClass[size];

  const place = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    // Open downward when the full list fits below, otherwise toward the side
    // with more room, and never taller than the space on that side.
    const roomBelow = window.innerHeight - rect.bottom - GAP - EDGE;
    const roomAbove = rect.top - GAP - EDGE;
    const rows = options.length + (placeholder ? 1 : 0);
    const wanted = Math.min(LIST_MAX_HEIGHT, rows * styles.row + 10);
    const upward = roomBelow < wanted && roomAbove > roomBelow;
    const maxHeight = Math.max(LIST_MIN_HEIGHT, Math.min(LIST_MAX_HEIGHT, upward ? roomAbove : roomBelow));
    // The panel is as wide as the trigger, as in the design; long labels wrap.
    const width = Math.min(rect.width, window.innerWidth - EDGE * 2);
    const left = Math.max(EDGE, Math.min(rect.left, window.innerWidth - width - EDGE));
    setPlacement({ left, top: upward ? rect.top - GAP : rect.bottom + GAP, width, maxHeight, upward });
  }, [options.length, placeholder, styles.row]);

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  const openList = useCallback(() => {
    if (disabled) return;
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : (enabledIndexes[0] ?? -1));
    place();
    setOpen(true);
  }, [disabled, enabledIndexes, place, selectedIndex]);

  const choose = useCallback((index: number) => {
    const option = options[index];
    if (!option || option.disabled) return;
    if (value === undefined) setInnerValue(option.value);
    onChange?.(option.value);
    close(true);
  }, [close, onChange, options, value]);

  useEffect(() => {
    if (!open) return;
    const onMove = () => place();
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || listRef.current?.contains(target)) return;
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

  useEffect(() => {
    if (open) listRef.current?.focus({ preventScroll: true });
  }, [open]);

  // A native <select> goes back to its default when its form is reset (the
  // filters' Reset button); the uncontrolled dropdown does the same.
  useEffect(() => {
    const form = inputRef.current?.form;
    if (!form || value !== undefined) return;
    const onReset = () => setInnerValue(defaultValue);
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [defaultValue, value]);

  // Keep the active option visible inside the list without scrolling the page.
  useLayoutEffect(() => {
    if (!open || activeIndex < 0) return;
    const list = listRef.current;
    const option = list?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    if (!list || !option) return;
    if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop;
    else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight;
    }
  }, [activeIndex, open]);

  function move(step: number) {
    if (!enabledIndexes.length) return;
    const position = enabledIndexes.indexOf(activeIndex);
    const next = position < 0 ? (step > 0 ? 0 : enabledIndexes.length - 1) : Math.min(enabledIndexes.length - 1, Math.max(0, position + step));
    setActiveIndex(enabledIndexes[next]);
  }

  function onTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
      event.preventDefault();
      openList();
    }
  }

  function onListKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    if (event.key === "ArrowDown") move(1);
    else if (event.key === "ArrowUp") move(-1);
    else if (event.key === "PageDown") move(6);
    else if (event.key === "PageUp") move(-6);
    else if (event.key === "Home") setActiveIndex(enabledIndexes[0] ?? -1);
    else if (event.key === "End") setActiveIndex(enabledIndexes[enabledIndexes.length - 1] ?? -1);
    else if (event.key === "Enter" || event.key === " ") choose(activeIndex);
    else if (event.key === "Escape") close(true);
    else if (event.key === "Tab") { close(false); return; }
    else if (event.key.length === 1 && /\S/.test(event.key)) {
      // Typing a character jumps to the next option whose text starts with it.
      const key = event.key.toLowerCase();
      const texts = options.map((option, index) => ({ index, text: (listRef.current?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.textContent ?? "").trim().toLowerCase() }));
      const start = enabledIndexes.indexOf(activeIndex);
      const ordered = [...enabledIndexes.slice(start + 1), ...enabledIndexes.slice(0, start + 1)];
      const match = ordered.find((index) => texts[index]?.text.startsWith(key));
      if (match !== undefined) setActiveIndex(match);
    } else return;
    event.preventDefault();
  }

  const borderClass = invalid ? "border-red-500 focus-visible:ring-red-100" : "border-[#595B5D] focus-visible:ring-[#3B6FF5]/20";

  return (
    <span className={`relative inline-flex min-w-0 ${fullWidth ? "w-full" : ""} ${className}`}>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        disabled={disabled}
        onClick={() => (open ? close(false) : openList())}
        onKeyDown={onTriggerKeyDown}
        className={`flex w-full min-w-0 items-center justify-between gap-2 rounded-full border bg-white font-medium outline-none transition focus-visible:ring-2 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:opacity-70 ${borderClass} ${styles.trigger}`}
      >
        {leadingIcon && <span aria-hidden="true" className="-ml-0.5 shrink-0 text-slate-500">{leadingIcon}</span>}
        <span className={`min-w-0 flex-1 truncate ${align === "center" ? "text-center" : "text-left"} ${selected ? "text-[#171D2F]" : "text-[#868686]"}`}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown size={styles.icon} aria-hidden="true" className={`shrink-0 text-[#A5A5A5] transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {name !== undefined && (
        <input
          ref={inputRef}
          tabIndex={-1}
          aria-hidden="true"
          name={name}
          required={required}
          value={current}
          onChange={() => undefined}
          onFocus={() => triggerRef.current?.focus()}
          className="pointer-events-none absolute inset-x-0 bottom-0 h-px w-full opacity-0"
        />
      )}
      {open && placement && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={ariaLabel}
          aria-labelledby={ariaLabel ? undefined : triggerId}
          aria-activedescendant={activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
          tabIndex={-1}
          onKeyDown={onListKeyDown}
          // The list sits in the DOM inside the trigger's <label> on most forms. A
          // click that bubbles to that label would "click" the trigger again and
          // reopen the list, so the label's default action is cancelled here.
          onClick={(event) => event.preventDefault()}
          style={{
            position: "fixed",
            left: placement.left,
            top: placement.top,
            width: placement.width,
            maxHeight: placement.maxHeight,
            transform: placement.upward ? "translateY(-100%)" : undefined,
          }}
          className="z-[70] overflow-y-auto overscroll-contain rounded-2xl border border-[#DBE1E4] bg-white py-1 shadow-[0_12px_32px_rgba(15,35,66,0.12)] outline-none"
        >
          {placeholder && (
            <li role="presentation" className={`select-none font-bold text-[#CACCCE] ${styles.option} ${align === "center" ? "text-center" : ""}`}>
              {placeholder}
            </li>
          )}
          {options.map((option, index) => {
            const isSelected = index === selectedIndex;
            const isActive = index === activeIndex;
            return (
              <li
                key={option.value || `option-${index}`}
                id={`${listId}-${index}`}
                data-index={index}
                role="option"
                aria-selected={isSelected}
                aria-disabled={option.disabled || undefined}
                onPointerEnter={() => !option.disabled && setActiveIndex(index)}
                onClick={() => choose(index)}
                className={`font-bold [overflow-wrap:anywhere] ${styles.option} ${align === "center" ? "text-center tabular-nums" : ""} ${
                  option.disabled
                    ? "cursor-not-allowed text-slate-300"
                    : isSelected
                      ? "cursor-pointer bg-[#D4D7E4] text-[#171D2F]"
                      : isActive
                        ? "cursor-pointer bg-[#EEF0F6] text-[#171D2F]"
                        : "cursor-pointer text-[#434854]"
                }`}
              >
                {option.label}
              </li>
            );
          })}
        </ul>
      )}
    </span>
  );
}
