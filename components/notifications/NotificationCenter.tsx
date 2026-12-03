"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Bell, RefreshCw } from "lucide-react";
import { useLanguage } from "@/components/i18n/LanguageProvider";

// Pusat notifikasi web gabungan: SATU lonceng di navbar (components/AppNavbar.tsx) untuk semua modul.
// Setiap modul mendaftarkan "sumber" notifikasinya lewat useNotificationSource; lonceng menggabungkan semuanya.
//   ticket    tiket laporan karyawan D3      (components/TicketNotificationBell.tsx, halaman tiket menimpa sendiri)
//   feedback  Feedback & Reward D3           (components/notifications/FeedbackNotificationSource.tsx)
//   d4        pengingat Performance & Training D4 (modules/d4/web/ui/AppShell.tsx; di luar D4 dari cache terakhir)

export type NotificationTone = "red" | "green" | "teal" | "blue" | "amber";

export type CenterNotification = {
  id: string;
  title: string;
  message?: string;
  /** ISO date-time, shown under the message. */
  at?: string;
  tone: NotificationTone;
  /** Small call to action under the message (e.g. "Fill in now"). */
  actionLabel?: string;
  onSelect: () => void;
};

export type NotificationSource = {
  key: string;
  /** Module name shown above the source's notifications. */
  label: string;
  items: CenterNotification[];
  unreadCount?: number;
  onReadAll?: () => void;
  onRefresh?: () => void;
  isLoading?: boolean;
  /** D4 rule (B5): the panel opens by itself once per new set of reminders, except on the page they point to. */
  autoOpen?: { key: string; skipPath?: string };
};

// Urutan modul di panel.
const SOURCE_ORDER = ["d4", "d4-cache", "ticket", "feedback"];

const SourcesContext = createContext<Record<string, NotificationSource>>({});
const SetSourceContext = createContext<(key: string, source: NotificationSource | null) => void>(() => {});

export function NotificationCenterProvider({ children }: { children: ReactNode }) {
  const [sources, setSources] = useState<Record<string, NotificationSource>>({});
  const setSource = useCallback((key: string, source: NotificationSource | null) => {
    setSources((current) => {
      if (!source) {
        if (!(key in current)) return current;
        const next = { ...current };
        delete next[key];
        return next;
      }
      return { ...current, [key]: source };
    });
  }, []);
  return (
    <SetSourceContext.Provider value={setSource}>
      <SourcesContext.Provider value={sources}>{children}</SourcesContext.Provider>
    </SetSourceContext.Provider>
  );
}

/** Daftarkan (atau perbarui) sumber notifikasi selama komponen ini tampil. null = tidak ada sumber. */
export function useNotificationSource(key: string, source: NotificationSource | null) {
  const setSource = useContext(SetSourceContext);
  // Diperbarui setiap render: isi notifikasi berubah bersama data modul.
  useEffect(() => { setSource(key, source); });
  useEffect(() => () => setSource(key, null), [key, setSource]);
}

const toneClass: Record<NotificationTone, string> = {
  red: "bg-[#DC2626]",
  green: "bg-emerald-500",
  teal: "bg-[#14B8A6]",
  blue: "bg-[#3B6FF5]",
  amber: "bg-amber-500",
};

const SEEN_PREFIX = "andima-notification-seen:";
const wasSeen = (source: string, key: string) => { try { return localStorage.getItem(SEEN_PREFIX + source) === key; } catch { return false; } };
const markSeen = (source: string, key: string) => { try { localStorage.setItem(SEEN_PREFIX + source, key); } catch { /* storage diblokir: panel terbuka lagi lain kali */ } };

function formatDate(value: string, language: "id" | "en") {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(language === "id" ? "id-ID" : "en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
}

/** Lonceng gabungan di navbar bersama. */
export function NotificationBell() {
  const pathname = usePathname();
  const { language } = useLanguage();
  const isId = language === "id";
  const all = useContext(SourcesContext);
  const sources = useMemo(() => {
    const list = Object.values(all).filter((source) => !(source.key === "d4-cache" && all.d4));
    return list.sort((a, b) => SOURCE_ORDER.indexOf(a.key) - SOURCE_ORDER.indexOf(b.key));
  }, [all]);
  const count = sources.reduce((total, source) => total + (source.unreadCount ?? source.items.length), 0);
  const isLoading = sources.some((source) => source.isLoading);

  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const wrapper = useRef<HTMLDivElement>(null);

  const pendingAutoOpen = sources.filter((source) => source.autoOpen && source.items.length > 0
    && source.autoOpen.skipPath !== pathname && !dismissed.includes(`${source.key}|${source.autoOpen.key}`) && !wasSeen(source.key, source.autoOpen.key));
  const shown = open || pendingAutoOpen.length > 0;

  const close = useCallback(() => {
    for (const source of sources) {
      if (source.autoOpen && source.items.length) {
        markSeen(source.key, source.autoOpen.key);
        setDismissed((current) => [...current, `${source.key}|${source.autoOpen!.key}`]);
      }
    }
    setOpen(false);
  }, [sources]);

  useEffect(() => {
    if (!shown) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    const onPointer = (event: MouseEvent) => { if (!wrapper.current?.contains(event.target as Node)) close(); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onPointer); };
  }, [shown, close]);

  const label = isId ? "Notifikasi" : "Notifications";
  const withItems = sources.filter((source) => source.items.length > 0);

  return (
    <div ref={wrapper} className="relative flex h-full items-center">
      <button
        type="button"
        data-testid="btn-notifications"
        onClick={() => (shown ? close() : setOpen(true))}
        aria-expanded={shown}
        aria-haspopup="dialog"
        aria-label={count > 0 ? `${label} (${count})` : label}
        className="relative cursor-pointer rounded-lg p-1.5 text-[#334155] transition-colors hover:bg-slate-100"
      >
        <Bell aria-hidden="true" className="size-[18px]" strokeWidth={1.9} />
        {count > 0 && (
          <span data-testid="notification-badge" aria-hidden="true" className="absolute -right-1 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#DC2626] px-1 text-[9.5px] font-bold leading-none text-white shadow-2xs">
            {count > 9 ? "9+" : count}
          </span>
        )}
      </button>

      {shown && (
        <section
          role="dialog"
          aria-label={label}
          data-testid="notification-panel"
          className="absolute right-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-lg max-sm:fixed max-sm:inset-x-3 max-sm:top-[62px] max-sm:mt-0 max-sm:w-auto"
        >
          <div className="flex items-center justify-between gap-3 border-b border-[#F1F5F9] px-3.5 py-2.5">
            <p className="text-[12.5px] font-bold text-[#121B2E]">{label}{count > 0 && <span className="ml-1.5 font-semibold text-[#64748B]">({count})</span>}</p>
            <button
              type="button"
              onClick={() => sources.forEach((source) => source.onRefresh?.())}
              disabled={isLoading}
              aria-label={isId ? "Muat ulang notifikasi" : "Refresh notifications"}
              className="inline-flex size-7 cursor-pointer items-center justify-center rounded text-slate-500 transition hover:bg-slate-100 disabled:opacity-50"
            >
              <RefreshCw size={13} className={isLoading ? "animate-spin" : ""} />
            </button>
          </div>
          <div className="max-h-[26rem] overflow-y-auto text-[12px]">
            {withItems.length === 0 ? (
              <p className="px-3.5 py-6 text-center text-[11.5px] text-[#64748B]">{isId ? "Tidak ada notifikasi baru." : "No new notifications."}</p>
            ) : withItems.map((source) => (
              <div key={source.key} className="border-b border-[#F1F5F9] last:border-b-0">
                <div className="flex items-center justify-between gap-3 bg-slate-50/70 px-3.5 py-1.5">
                  <span className="text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#64748B]">{source.label}</span>
                  {source.onReadAll && (
                    <button type="button" onClick={source.onReadAll} className="cursor-pointer text-[11px] font-semibold text-[#3B6FF5] hover:underline">
                      {isId ? "Baca semua" : "Read all"}
                    </button>
                  )}
                </div>
                <div className="divide-y divide-[#F1F5F9]">
                  {source.items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      data-testid="notification-item"
                      onClick={() => { close(); item.onSelect(); }}
                      className="flex w-full cursor-pointer items-start gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-slate-50"
                    >
                      <span className={`mt-1.5 size-2 shrink-0 rounded-full ${toneClass[item.tone]}`} />
                      <span className="min-w-0">
                        <span className="block font-semibold text-[#121B2E] [overflow-wrap:anywhere]">{item.title}</span>
                        {item.message && <span className="mt-0.5 block text-[11px] leading-4 text-[#64748B] [overflow-wrap:anywhere]">{item.message}</span>}
                        {item.at && <span className="mt-1 block text-[10.5px] text-slate-400">{formatDate(item.at, language)}</span>}
                        {item.actionLabel && <span className="mt-1.5 inline-block text-[11px] font-semibold text-[#3B6FF5]">{item.actionLabel}</span>}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
