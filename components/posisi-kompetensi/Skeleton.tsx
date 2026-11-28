"use client";

import { useLanguage } from "@/utils/i18n/d1Language";

// Skeleton loading untuk halaman D1: kerangka abu-abu berdenyut yang meniru bentuk konten,
// dipakai selama data dimuat (menggantikan spinner "Memuat...").

/** Satu balok skeleton. Ukuran/bentuk diatur lewat className (mis. "h-4 w-32 rounded"). */
export function Skeleton({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`block animate-pulse rounded-md bg-[#e6ebf5] ${className}`} />;
}

/** Pembungkus yang memberi tahu pembaca layar bahwa konten sedang dimuat. */
function LoadingRegion({ label, className = "", children }: { label: string; className?: string; children: React.ReactNode }) {
  const { t } = useLanguage();
  return (
    <div role="status" aria-busy="true" aria-live="polite" className={className}>
      <span className="sr-only">{t(label)}</span>
      {children}
    </div>
  );
}

// Lebar bervariasi supaya baris skeleton terlihat seperti teks asli.
const WIDTHS = ["w-3/4", "w-1/2", "w-2/3", "w-5/6", "w-2/5", "w-3/5"];

type Column = {
  /** Kelas lebar kolom header/sel (mis. "w-12"), opsional. */
  className?: string;
  /** Bentuk isi sel. */
  kind?: "text" | "twoLines" | "badge" | "actions" | "checkbox";
  align?: "left" | "center" | "right";
  /** Sembunyikan kolom di layar kecil (ikut "hidden sm:table-cell" di tabel aslinya). */
  hideOnMobile?: boolean;
};

function Cell({ column, row }: { column: Column; row: number }) {
  const width = WIDTHS[row % WIDTHS.length];
  const justify = column.align === "center" ? "mx-auto" : column.align === "right" ? "ml-auto" : "";
  switch (column.kind) {
    case "checkbox":
      return <Skeleton className={`size-4 rounded ${justify || "mx-auto"}`} />;
    case "twoLines":
      return (
        <div className="space-y-1.5">
          <Skeleton className={`h-3.5 ${width}`} />
          <Skeleton className="h-2.5 w-1/3" />
        </div>
      );
    case "badge":
      return <Skeleton className={`h-5 w-16 rounded-full ${justify}`} />;
    case "actions":
      return (
        <div className={`flex gap-2 ${column.align === "right" ? "justify-end" : "justify-center"}`}>
          <Skeleton className="size-6 rounded" />
          <Skeleton className="size-6 rounded" />
          <Skeleton className="size-6 rounded" />
        </div>
      );
    default:
      return <Skeleton className={`h-3.5 ${width} ${justify}`} />;
  }
}

/** Baris-baris tabel skeleton (dipakai di dalam <tbody> yang sudah ada). */
export function TableRowsSkeleton({ columns, rows = 6 }: { columns: Column[]; rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }, (_, row) => (
        <tr key={row} aria-hidden="true">
          {columns.map((column, index) => (
            <td key={index} className={`px-4 py-4 ${column.hideOnMobile ? "hidden sm:table-cell" : ""} ${column.className ?? ""}`}>
              <Cell column={column} row={row} />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

/** Tabel skeleton lengkap (header + baris) untuk halaman yang menyembunyikan tabel saat memuat. */
export function TableSkeleton({
  columns,
  rows = 8,
  label = "Memuat data...",
  bare = false,
}: {
  columns: Column[];
  rows?: number;
  label?: string;
  /** true bila sudah berada di dalam kartu tabel (tanpa border/latar sendiri). */
  bare?: boolean;
}) {
  return (
    <LoadingRegion label={label} className={bare ? "" : "overflow-hidden rounded-xl border border-[#becabd]/45 bg-white shadow-sm"}>
      <div className="overflow-x-auto">
        <table className="w-full table-fixed text-left text-xs">
          <thead className="border-b border-[#becabd]/35 bg-[#f7f8ff]">
            <tr>
              {columns.map((column, index) => (
                <th key={index} className={`px-4 py-3.5 ${column.hideOnMobile ? "hidden sm:table-cell" : ""} ${column.className ?? ""}`}>
                  <Skeleton
                    className={`h-2.5 ${column.kind === "checkbox" ? "mx-auto size-4 rounded" : column.kind === "actions" ? "mx-auto w-10" : "w-20"} ${
                      column.align === "center" ? "mx-auto" : column.align === "right" ? "ml-auto" : ""
                    }`}
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#becabd]/25">
            <TableRowsSkeleton columns={columns} rows={rows} />
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between border-t border-[#becabd]/35 px-4 py-3">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-10 w-48 rounded-xl" />
      </div>
    </LoadingRegion>
  );
}

/** Kartu-kartu skeleton (mis. kartu Definisi KPI). */
export function CardGridSkeleton({ count = 6, label = "Memuat data..." }: { count?: number; label?: string }) {
  return (
    <LoadingRegion label={label} className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} aria-hidden="true" className="space-y-4 rounded-xl border border-[#becabd]/45 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className={`h-4 ${WIDTHS[index % WIDTHS.length]}`} />
              <Skeleton className="h-3 w-1/3" />
            </div>
            <div className="flex gap-1.5">
              <Skeleton className="size-6 rounded" />
              <Skeleton className="size-6 rounded" />
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="flex justify-between">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-3 w-10" />
            </div>
            <Skeleton className="h-2 w-full rounded-full" />
          </div>
          <div className="space-y-2.5 border-t border-[#becabd]/30 pt-3">
            {[0, 1, 2].map((line) => (
              <div key={line} className="flex items-center justify-between gap-3">
                <Skeleton className={`h-3 ${WIDTHS[(index + line) % WIDTHS.length]}`} />
                <Skeleton className="h-3 w-8" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </LoadingRegion>
  );
}

/** Daftar baris sederhana (mis. requirement/sertifikasi di detail posisi, riwayat KPI). */
export function ListSkeleton({ rows = 3, label = "Memuat..." }: { rows?: number; label?: string }) {
  return (
    <LoadingRegion label={label} className="space-y-2">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} aria-hidden="true" className="flex items-center gap-2">
          <Skeleton className="size-3.5 rounded" />
          <Skeleton className={`h-3 ${WIDTHS[index % WIDTHS.length]}`} />
        </div>
      ))}
    </LoadingRegion>
  );
}

/** Angka statistik yang sedang dimuat (kartu ringkasan). */
export function NumberSkeleton({ className = "h-7 w-12" }: { className?: string }) {
  return <Skeleton className={className} />;
}
