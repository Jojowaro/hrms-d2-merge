"use client";

import Swal, { type SweetAlertIcon } from "sweetalert2";
import { translate } from "@/utils/i18n/d1Language";

// Alert & notifikasi modul D1 memakai SweetAlert2 (menyamakan dengan desain Figma).
// Semua popup bersudut 16px (kelas d1-swal di globals.css). Alert hapus diberi garis & tombol merah.

const baseClass = {
  popup: "d1-swal",
  title: "d1-swal-title",
  htmlContainer: "d1-swal-text",
  actions: "d1-swal-actions",
  confirmButton: "d1-swal-btn d1-swal-btn-confirm",
  cancelButton: "d1-swal-btn d1-swal-btn-cancel",
};

type ConfirmOptions = {
  title: string;
  text: string;
  confirmText?: string;
  cancelText?: string;
  /** Dijalankan saat tombol konfirmasi ditekan; popup menampilkan loading sampai selesai. */
  onConfirm?: () => Promise<void> | void;
};

async function runConfirm(options: ConfirmOptions, variant: "danger" | "default", icon: SweetAlertIcon) {
  const result = await Swal.fire({
    // titleText = teks biasa (judul sering berisi nama data); tidak dirender sebagai HTML.
    titleText: options.title,
    text: options.text,
    icon,
    showCancelButton: true,
    // Teks dari halaman sudah diterjemahkan di sana; tombol default diterjemahkan di sini.
    confirmButtonText: options.confirmText ?? translate(variant === "danger" ? "Ya, hapus" : "Ya, lanjutkan"),
    cancelButtonText: options.cancelText ?? translate("Batal"),
    reverseButtons: true,
    focusCancel: variant === "danger",
    buttonsStyling: false,
    customClass: {
      ...baseClass,
      popup: `${baseClass.popup}${variant === "danger" ? " d1-swal-danger" : ""}`,
      confirmButton: `${baseClass.confirmButton}${variant === "danger" ? " d1-swal-btn-danger" : ""}`,
    },
    showLoaderOnConfirm: Boolean(options.onConfirm),
    allowOutsideClick: () => !Swal.isLoading(),
    preConfirm: options.onConfirm ? async () => { await options.onConfirm?.(); } : undefined,
  });
  return result.isConfirmed;
}

/** Konfirmasi hapus: garis & tombol merah. Mengembalikan true bila dikonfirmasi. */
export function confirmDelete(options: ConfirmOptions) {
  return runConfirm(options, "danger", "warning");
}

/** Konfirmasi aksi biasa (pulihkan, ubah status, dst.). */
export function confirmAction(options: ConfirmOptions) {
  return runConfirm(options, "default", "question");
}

const Toast = Swal.mixin({
  toast: true,
  position: "top-end",
  showConfirmButton: false,
  timer: 3500,
  timerProgressBar: true,
  customClass: { popup: "d1-swal d1-swal-toast", title: "d1-swal-toast-title" },
  didOpen: (toast) => {
    toast.addEventListener("mouseenter", Swal.stopTimer);
    toast.addEventListener("mouseleave", Swal.resumeTimer);
  },
});

/** Notifikasi singkat di pojok kanan atas. */
export function notify(message: string, type: "success" | "error" | "warning" | "info" = "success") {
  // titleText = teks biasa; pesan berisi nama data (mis. "<style>…") tidak dirender sebagai HTML.
  return Toast.fire({ icon: type, titleText: message });
}

/** Tebak jenis notifikasi dari isi pesan (pesan gagal/error = merah). */
export function notifyAuto(message: string) {
  const isError = /^(error|gagal|sebagian|failed|partially)/i.test(message.trim());
  return notify(message, isError ? "error" : "success");
}
