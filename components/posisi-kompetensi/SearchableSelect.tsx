"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { useLanguage } from "@/utils/i18n/d1Language";

// Dropdown yang bisa diketik (combobox): ketik untuk menyaring, panah atas/bawah untuk memilih, Enter untuk konfirmasi.
// Daftar pilihan memakai posisi "fixed" supaya tidak terpotong oleh modal yang overflow-hidden.

export type SearchableOption = {
  value: string;
  label: string;
  /** Teks kecil di bawah label (mis. nama departemen); ikut dicari. */
  hint?: string;
};

type Props = {
  options: SearchableOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  emptyText?: string;
  disabled?: boolean;
  /** Label untuk pembaca layar bila tidak ada <label htmlFor>. */
  ariaLabel?: string;
  id?: string;
};

const normalize = (text: string) => text.toLowerCase().normalize("NFKD").replace(/\s+/g, " ").trim();

export default function SearchableSelect({ options, value, onChange, placeholder, emptyText, disabled = false, ariaLabel, id }: Props) {
  const { t } = useLanguage();
  const autoId = useId();
  const inputId = id ?? `searchable-${autoId}`;
  const listId = `${inputId}-list`;

  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selected = options.find((option) => option.value === value);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [panel, setPanel] = useState<{ left: number; top: number; width: number; maxHeight: number; above: boolean } | null>(null);

  // Urutan hasil: nama diawali kata kunci > ada kata di nama yang diawali kata kunci > nama mengandung kata kunci
  // > hanya cocok di keterangan (mis. departemen).
  const filtered = useMemo(() => {
    const q = normalize(query);
    if (!q) return options;
    const rank = (option: SearchableOption) => {
      const label = normalize(option.label);
      if (label.startsWith(q)) return 0;
      if (label.split(/[\s()/,&-]+/).some((word) => word.startsWith(q))) return 1;
      if (label.includes(q)) return 2;
      if (normalize(option.hint ?? "").includes(q)) return 3;
      return -1;
    };
    return options
      .map((option, index) => ({ option, index, score: rank(option) }))
      .filter((item) => item.score >= 0)
      .sort((a, b) => a.score - b.score || a.index - b.index)
      .map((item) => item.option);
  }, [options, query]);

  const openList = () => {
    if (disabled) return;
    setOpen(true);
    setQuery("");
    const index = options.findIndex((option) => option.value === value);
    setActiveIndex(index >= 0 ? index : 0);
  };

  const closeList = () => {
    setOpen(false);
    setQuery("");
  };

  const choose = (option: SearchableOption) => {
    onChange(option.value);
    closeList();
    inputRef.current?.blur();
  };

  // Posisi daftar mengikuti input (di bawah, atau di atas bila ruang bawah sempit).
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const rect = wrapperRef.current?.getBoundingClientRect();
      if (!rect) return;
      const spaceBelow = window.innerHeight - rect.bottom - 12;
      const spaceAbove = rect.top - 12;
      const above = spaceBelow < 200 && spaceAbove > spaceBelow;
      const maxHeight = Math.max(160, Math.min(288, above ? spaceAbove : spaceBelow));
      setPanel({ left: rect.left, width: rect.width, top: above ? rect.top - 4 : rect.bottom + 4, maxHeight, above });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  // Tutup bila klik di luar.
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      const target = event.target as Node;
      if (wrapperRef.current?.contains(target) || listRef.current?.contains(target)) return;
      closeList();
    };
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, [open]);

  // Jaga opsi aktif tetap terlihat saat bernavigasi dengan keyboard.
  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open]);

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        openList();
        return;
      }
      const delta = event.key === "ArrowDown" ? 1 : -1;
      setActiveIndex((index) => (filtered.length ? (index + delta + filtered.length) % filtered.length : 0));
    } else if (event.key === "Enter") {
      if (!open) return;
      event.preventDefault();
      const option = filtered[activeIndex];
      if (option) choose(option);
    } else if (event.key === "Escape") {
      if (!open) return;
      // Tutup daftar saja, jangan ikut menutup modal. React (App Router) memasang listener di document,
      // sama dengan listener Esc modal, jadi perlu stopImmediatePropagation + defaultPrevented.
      event.preventDefault();
      event.stopPropagation();
      event.nativeEvent.stopImmediatePropagation();
      closeList();
    } else if (event.key === "Tab") {
      if (open) closeList();
    }
  };

  const activeOption = open ? filtered[activeIndex] : undefined;

  return (
    <div ref={wrapperRef} className="relative">
      <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#4d5f81]/70" />
      <input
        ref={inputRef}
        id={inputId}
        type="text"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={activeOption ? `${listId}-${activeOption.value}` : undefined}
        autoComplete="off"
        disabled={disabled}
        value={open ? query : selected?.label ?? ""}
        placeholder={open ? selected?.label || placeholder || t("Ketik untuk mencari...") : placeholder || t("Ketik untuk mencari...")}
        onFocus={openList}
        onClick={() => !open && openList()}
        onChange={(event) => {
          let next = event.target.value;
          if (!open) {
            // Daftar tertutup: input sedang menampilkan nama terpilih. Ketikan baru dimulai sebagai pencarian baru,
            // bukan ditempel di belakang nama itu.
            const label = selected?.label ?? "";
            if (label && next.startsWith(label)) next = next.slice(label.length);
            setOpen(true);
          }
          setQuery(next);
          setActiveIndex(0);
        }}
        onKeyDown={onKeyDown}
        className="w-full rounded-lg border border-[#becabd]/60 bg-white py-3 pl-9 pr-9 text-xs font-semibold text-[#121b2e] outline-none transition-colors duration-300 ease-in-out placeholder:font-medium placeholder:text-[#4d5f81]/70 focus:border-[#069494] disabled:cursor-not-allowed disabled:bg-[#f7f8ff]"
      />
      <ChevronDown
        size={16}
        className={`pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#4d5f81] transition-transform duration-300 ease-in-out ${open ? "rotate-180" : ""}`}
      />

      {open && panel && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          style={{
            left: panel.left,
            width: panel.width,
            maxHeight: panel.maxHeight,
            top: panel.above ? undefined : panel.top,
            bottom: panel.above ? window.innerHeight - panel.top : undefined,
          }}
          className="fixed z-[70] overflow-y-auto rounded-lg border border-[#d9e2fc] bg-white py-1 shadow-[0_8px_24px_rgba(15,35,66,0.18)]"
        >
          {filtered.length === 0 ? (
            <li className="px-3 py-3 text-center text-xs text-[#4d5f81]">{emptyText || t("Tidak ada yang cocok.")}</li>
          ) : (
            filtered.map((option, index) => {
              const isSelected = option.value === value;
              const isActive = index === activeIndex;
              return (
                <li
                  key={option.value}
                  id={`${listId}-${option.value}`}
                  data-index={index}
                  role="option"
                  aria-selected={isSelected}
                  // mousedown (bukan click) supaya terpilih sebelum input kehilangan fokus.
                  onMouseDown={(event) => {
                    event.preventDefault();
                    choose(option);
                  }}
                  onMouseEnter={() => setActiveIndex(index)}
                  className={`flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-xs ${isActive ? "bg-[#eaf1fd]" : ""}`}
                >
                  <span className="min-w-0">
                    <span className={`block truncate ${isSelected ? "font-bold text-[#2563EB]" : "font-semibold text-[#121b2e]"}`}>{option.label}</span>
                    {option.hint && <span className="block truncate text-[10px] text-[#4d5f81]">{option.hint}</span>}
                  </span>
                  {isSelected && <Check size={14} className="shrink-0 text-[#2563EB]" />}
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
