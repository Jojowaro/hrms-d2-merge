"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useNotificationSource, type CenterNotification, type NotificationTone } from "@/components/notifications/NotificationCenter";
import { createClient } from "@/utils/supabase/client";
import { useLanguage } from "@/components/i18n/LanguageProvider";
import {
  buildTicketNotifications,
  loadTicketNotificationSource,
  readTicketNotificationIds,
  ticketNotificationCopy,
  writeTicketNotificationIds,
  type TicketNotification,
  type TicketNotificationSource,
} from "@/lib/ticket-notifications";

// Warna titik per jenis notifikasi tiket di lonceng gabungan.
export const ticketTone: Record<TicketNotification["kind"], NotificationTone> = {
  submitted: "green",
  overdue: "red",
  status: "teal",
  followup: "blue",
};

/** Ubah notifikasi tiket menjadi item lonceng gabungan. */
export function ticketCenterItems(notifications: TicketNotification[], onSelect: (ticketId: string, notificationId: string) => void): CenterNotification[] {
  return notifications.map((notification) => ({
    id: notification.id,
    title: notification.ticketTitle,
    message: notification.message,
    at: notification.at,
    tone: ticketTone[notification.kind],
    onSelect: () => onSelect(notification.ticketId, notification.id),
  }));
}

type BellState = {
  status: "loading" | "ready" | "none";
  source: TicketNotificationSource | null;
  syncedAt: number;
  readIds: string[];
  isLoading: boolean;
  refresh: () => Promise<void>;
  markRead: (ids: string[]) => void;
};

const BellContext = createContext<BellState | null>(null);

const isTicketRoute = (pathname: string) => pathname === "/employee-report-ticket" || pathname.startsWith("/employee-report-ticket/");

// Lives in the app shell, so the bell keeps its data while the user moves
// between pages (no reload, no header jump on every navigation). It pauses on
// the ticket page, which loads the same tickets itself and feeds its own bell.
export function TicketNotificationProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const onTicketPage = isTicketRoute(pathname);
  const [status, setStatus] = useState<BellState["status"]>("loading");
  const [source, setSource] = useState<TicketNotificationSource | null>(null);
  const [syncedAt, setSyncedAt] = useState(0);
  const [readIds, setReadIds] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    try {
      const next = await loadTicketNotificationSource(createClient());
      setSource(next);
      setStatus(next ? "ready" : "none");
      setSyncedAt(Date.now());
      if (next) setReadIds(readTicketNotificationIds(next.authUserId));
    } catch {
      // Keep the last list; the bell is a convenience, not the ticket page.
      setStatus((current) => (current === "loading" ? "none" : current));
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Load when the shell mounts and again after leaving the ticket page (read
  // state may have changed there), then sync every 15 s while the tab is visible.
  useEffect(() => {
    if (onTicketPage) return;
    const first = window.setTimeout(() => void refresh(), 0);
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 15_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(interval);
    };
  }, [onTicketPage, refresh]);

  const markRead = useCallback((ids: string[]) => {
    if (!source) return;
    setReadIds((current) => writeTicketNotificationIds(source.authUserId, [...current, ...ids]));
  }, [source]);

  const value = useMemo<BellState>(() => ({ status, source, syncedAt, readIds, isLoading, refresh, markRead }), [status, source, syncedAt, readIds, isLoading, refresh, markRead]);
  return <BellContext.Provider value={value}>{children}</BellContext.Provider>;
}

// Sumber "ticket" untuk lonceng gabungan di semua halaman kecuali halaman tiket,
// yang mendaftarkan sumbernya sendiri dari tiket yang sudah dimuat (app/employee-report-ticket/page.tsx).
export function TicketNotificationSource() {
  const router = useRouter();
  const pathname = usePathname();
  const { language } = useLanguage();
  const bell = useContext(BellContext);
  const copy = ticketNotificationCopy(language);

  const notifications = useMemo(() => {
    if (!bell?.source) return [];
    const read = new Set(bell.readIds);
    return buildTicketNotifications({ role: bell.source.role, viewerEmployeeId: bell.source.viewerEmployeeId, tickets: bell.source.tickets, syncedAt: bell.syncedAt, language })
      .filter((notification) => !read.has(notification.id));
  }, [bell, language]);

  const active = Boolean(bell?.source) && !isTicketRoute(pathname);
  useNotificationSource("ticket", active && bell ? {
    key: "ticket",
    label: copy.notifications,
    items: ticketCenterItems(notifications, (ticketId, notificationId) => {
      bell.markRead([notificationId]);
      router.push(`/employee-report-ticket?ticket=${encodeURIComponent(ticketId)}`);
    }),
    isLoading: bell.isLoading,
    onRefresh: () => void bell.refresh(),
    onReadAll: () => bell.markRead(notifications.map((notification) => notification.id)),
  } : null);

  return null;
}
