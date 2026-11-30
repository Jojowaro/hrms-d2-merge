"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useLanguage } from "@/components/i18n/LanguageProvider";
import { useNotificationSource } from "@/components/notifications/NotificationCenter";
import { createClient } from "@/utils/supabase/client";

// Pengingat D4 (Daily KPI belum diisi, pegawai belum punya training) dihitung dari data D4 yang hanya dimuat di
// halaman D4. Supaya tetap ada di lonceng gabungan saat membuka modul lain, D4 menyimpan pengingat terakhirnya
// (per akun, per hari, dua bahasa) dan komponen ini menampilkannya di luar halaman D4.
export type CachedD4Reminder = { id: string; href: string; title: { id: string; en: string }; text: { id: string; en: string }; action: { id: string; en: string } };
type CacheEntry = { day: string; items: CachedD4Reminder[] };

const cacheKey = (authUserId: string) => `andima-d4-reminders:${authUserId}`;
const localDay = () => new Date().toLocaleDateString("en-CA");

export function writeD4ReminderCache(authUserId: string, items: CachedD4Reminder[]) {
  try { localStorage.setItem(cacheKey(authUserId), JSON.stringify({ day: localDay(), items } satisfies CacheEntry)); } catch { /* storage diblokir */ }
}

function readD4ReminderCache(authUserId: string): CachedD4Reminder[] {
  try {
    const entry = JSON.parse(localStorage.getItem(cacheKey(authUserId)) ?? "null") as CacheEntry | null;
    return entry && entry.day === localDay() ? entry.items : [];
  } catch {
    return [];
  }
}

export default function D4NotificationCache() {
  const router = useRouter();
  const pathname = usePathname();
  const { language } = useLanguage();
  const [items, setItems] = useState<CachedD4Reminder[]>([]);

  // Dibaca ulang setiap pindah halaman: halaman D4 yang baru dibuka bisa sudah memperbarui cache.
  useEffect(() => {
    let cancelled = false;
    void createClient().auth.getSession().then(({ data }) => {
      if (!cancelled) setItems(data.session ? readD4ReminderCache(data.session.user.id) : []);
    });
    return () => { cancelled = true; };
  }, [pathname]);

  useNotificationSource("d4-cache", items.length ? {
    key: "d4-cache",
    label: language === "id" ? "Kinerja & Pelatihan" : "Performance & Training",
    items: items.map((item) => ({
      id: item.id,
      title: item.title[language],
      message: item.text[language],
      tone: "red",
      actionLabel: item.action[language],
      onSelect: () => router.push(item.href),
    })),
  } : null);

  return null;
}
