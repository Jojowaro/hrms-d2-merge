"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useLanguage } from "@/components/i18n/LanguageProvider";
import { useNotificationSource, type NotificationTone } from "@/components/notifications/NotificationCenter";
import { createClient } from "@/utils/supabase/client";

// Sumber "feedback" untuk lonceng gabungan: notifikasi Feedback & Reward D3 yang belum dibaca
// (tabel d3_feedback_reward_notifications; aturan baris D3 hanya memberi notifikasi milik penerimanya).
type FeedbackNotification = { id: string; entity_id: string; entity_type: string; event_type: string; message: string; created_at: string };

const SYNC_MS = 30_000;

const isReward = (entityType: string) => entityType.toUpperCase() === "REWARD";

function tone(entityType: string): NotificationTone {
  return isReward(entityType) ? "green" : "blue";
}

// Pesan di tabel ditulis server dalam Bahasa Indonesia; teks per jenis kejadian supaya ikut bahasa yang dipilih.
const EVENT_TEXT: Record<string, { id: string; en: string }> = {
  FEEDBACK_CREATED: { id: "Feedback baru tersedia untuk Anda.", en: "New feedback is available for you." },
  FEEDBACK_UPDATED: { id: "Feedback Anda telah diperbarui.", en: "Your feedback has been updated." },
  FEEDBACK_STATUS_CHANGED: { id: "Status feedback Anda telah diperbarui.", en: "Your feedback status has been updated." },
  REWARD_SUBMITTED: { id: "Reward baru telah diajukan untuk Anda.", en: "A new reward has been submitted for you." },
};

export default function FeedbackNotificationSource() {
  const router = useRouter();
  const pathname = usePathname();
  const { language } = useLanguage();
  const [items, setItems] = useState<FeedbackNotification[] | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    try {
      const { data, error, count } = await createClient()
        .from("d3_feedback_reward_notifications")
        .select("id, entity_id, entity_type, event_type, message, created_at", { count: "exact" })
        .is("read_at", null)
        .order("created_at", { ascending: false })
        .limit(20);
      // Akun tanpa data pegawai D3 (atau tanpa akses) cukup tidak punya notifikasi Feedback & Reward.
      setItems(error ? null : ((data ?? []) as FeedbackNotification[]));
      if (!error) setUnreadCount(count ?? data?.length ?? 0);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Muat saat pindah halaman (mis. setelah membaca di halaman Feedback & Reward) dan tiap 30 detik saat tab terlihat.
  useEffect(() => {
    const first = window.setTimeout(() => void refresh(), 0);
    const interval = window.setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, SYNC_MS);
    const changed = () => void refresh();
    window.addEventListener("d3:feedback-notifications-changed", changed);
    return () => { window.clearTimeout(first); window.clearInterval(interval); window.removeEventListener("d3:feedback-notifications-changed", changed); };
  }, [refresh, pathname]);

  const markRead = useCallback(async (ids: string[]) => {
    if (!ids.length) return;
    const { error } = await createClient().from("d3_feedback_reward_notifications").update({ read_at: new Date().toISOString() }).in("id", ids);
    if (error) return;
    window.dispatchEvent(new Event("d3:feedback-notifications-changed"));
    router.refresh();
  }, [router]);

  const markAllRead = useCallback(async () => {
    const { error } = await createClient().from("d3_feedback_reward_notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
    if (error) return;
    window.dispatchEvent(new Event("d3:feedback-notifications-changed"));
    router.refresh();
  }, [router]);

  useNotificationSource("feedback", items ? {
    key: "feedback",
    label: "Feedback & Reward",
    unreadCount,
    items: items.map((item) => ({
      id: item.id,
      title: EVENT_TEXT[item.event_type]?.[language] ?? item.message,
      at: item.created_at,
      tone: tone(item.entity_type),
      actionLabel: language === "id" ? "Buka Feedback & Reward" : "Open Feedback & Reward",
      onSelect: () => {
        void markRead([item.id]);
        router.push(`/feedback-reward/${isReward(item.entity_type) ? "reward" : "feedback"}/${item.entity_id}`);
      },
    })),
    isLoading,
    onRefresh: () => void refresh(),
    onReadAll: () => void markAllRead(),
  } : null);

  return null;
}
