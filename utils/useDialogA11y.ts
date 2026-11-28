"use client";

import { useEffect, useRef } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Aksesibilitas modal D1:
 *  - Esc menutup modal (kecuali sedang menyimpan / `canClose` false).
 *  - Fokus terkunci di dalam modal (Tab / Shift+Tab berputar di dalamnya).
 *  - Saat dibuka, fokus pindah ke elemen pertama di modal; saat ditutup, kembali ke elemen sebelumnya.
 *  - Scroll halaman di belakang modal dikunci.
 *
 * Pakai: const ref = useDialogA11y<HTMLDivElement>(onClose);
 *        <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="...">...</div>
 * SweetAlert2 punya penanganan fokusnya sendiri; saat popup Swal terbuka, hook ini tidak ikut campur.
 */
export function useDialogA11y<T extends HTMLElement>(onClose: () => void, canClose = true) {
  const ref = useRef<T>(null);
  const onCloseRef = useRef(onClose);
  const canCloseRef = useRef(canClose);

  useEffect(() => {
    onCloseRef.current = onClose;
    canCloseRef.current = canClose;
  });

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusables = () =>
      [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);

    // Fokus awal: elemen dengan [data-autofocus], kalau tidak ada elemen pertama, kalau tidak ada dialog itu sendiri.
    const initial = dialog.querySelector<HTMLElement>("[data-autofocus]") ?? focusables()[0];
    if (!dialog.hasAttribute("tabindex")) dialog.setAttribute("tabindex", "-1");
    (initial ?? dialog).focus({ preventScroll: true });

    const onKeyDown = (event: KeyboardEvent) => {
      // Biarkan SweetAlert2 menangani tombolnya sendiri bila popup konfirmasi sedang tampil.
      if (document.querySelector(".swal2-container")) return;
      if (event.key === "Escape") {
        // Komponen di dalam modal (mis. daftar pilihan) yang sudah menangani Esc menandai event-nya.
        if (event.defaultPrevented || !canCloseRef.current) return;
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusables();
      if (items.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !dialog.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !dialog.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previouslyFocused && document.contains(previouslyFocused)) previouslyFocused.focus({ preventScroll: true });
    };
  }, []);

  return ref;
}
