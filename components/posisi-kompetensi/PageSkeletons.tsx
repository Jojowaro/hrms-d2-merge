"use client";

import { useLanguage } from "@/utils/i18n/d1Language";
import { CardGridSkeleton, Skeleton, TableSkeleton } from "@/components/posisi-kompetensi/Skeleton";

// Skeleton SATU HALAMAN PENUH untuk tiap halaman D1 (judul, tombol, kartu ringkasan, filter, tabel/kartu).
// Ditampilkan saat data pertama kali dimuat dan oleh loading.tsx tiap route saat berpindah halaman.

function FullPage({ label, children }: { label: string; children: React.ReactNode }) {
  const { t } = useLanguage();
  return (
    <div role="status" aria-busy="true" aria-live="polite" className="space-y-6">
      <span className="sr-only">{t(label)}</span>
      {children}
    </div>
  );
}

/** Judul halaman + deskripsi + tombol di kanan (sama dengan header halaman D1). */
function PageHeaderSkeleton({ buttons = 2, eyebrow = false, extra }: { buttons?: number; eyebrow?: boolean; extra?: React.ReactNode }) {
  return (
    <div aria-hidden="true" className="flex flex-col justify-between gap-4 border-b border-[#d9e2fc] pb-5 sm:flex-row sm:items-end">
      <div className="space-y-2">
        {eyebrow && <Skeleton className="h-3 w-24" />}
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-72 max-w-full sm:w-[28rem]" />
        {extra}
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        {Array.from({ length: buttons }, (_, index) => (
          <Skeleton key={index} className={`h-10 rounded-lg ${index === buttons - 1 ? "w-40" : "w-28"}`} />
        ))}
      </div>
    </div>
  );
}

/** Kartu ringkasan berisi label, ikon, dan angka. */
function StatCardsSkeleton({ count = 4, withNote = false }: { count?: number; withNote?: boolean }) {
  return (
    <div aria-hidden="true" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="rounded-xl border border-[#becabd]/45 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="size-8 rounded-lg" />
          </div>
          <Skeleton className="mt-3 h-7 w-12" />
          {withNote && <Skeleton className="mt-2 h-2.5 w-28" />}
        </div>
      ))}
    </div>
  );
}

/** Bar pencarian + filter. */
function ToolbarSkeleton({ filters = 2, extraButton = false }: { filters?: number; extraButton?: boolean }) {
  return (
    <div aria-hidden="true" className="flex flex-col gap-3 rounded-xl border border-[#becabd]/45 bg-white p-3.5 shadow-sm md:flex-row md:items-center">
      <Skeleton className="h-10 w-full rounded-lg md:flex-1" />
      <div className="flex flex-wrap gap-2.5">
        {Array.from({ length: filters }, (_, index) => (
          <Skeleton key={index} className={`h-10 rounded-lg ${index === 0 ? "w-44" : "w-32"}`} />
        ))}
        {extraButton && <Skeleton className="h-10 w-28 rounded-lg" />}
      </div>
    </div>
  );
}

export function PosisiPageSkeleton() {
  return (
    <FullPage label="Memuat data posisi...">
      <PageHeaderSkeleton buttons={2} />
      <StatCardsSkeleton count={4} />
      <ToolbarSkeleton filters={2} extraButton />
      <TableSkeleton
        rows={10}
        label="Memuat data posisi..."
        columns={[
          { kind: "checkbox", className: "w-12" },
          { kind: "twoLines" },
          { kind: "text", hideOnMobile: true, className: "w-1/4" },
          { kind: "badge", hideOnMobile: true, className: "w-[7.5rem]" },
          { kind: "actions", className: "w-28 sm:w-32" },
        ]}
      />
    </FullPage>
  );
}

export function KpiPageSkeleton() {
  return (
    <FullPage label="Memuat data KPI...">
      <PageHeaderSkeleton buttons={2} />
      <ToolbarSkeleton filters={1} />
      <CardGridSkeleton count={6} label="Memuat data KPI..." />
    </FullPage>
  );
}

export function GapPageSkeleton() {
  return (
    <FullPage label="Memuat data karyawan dan definisi KPI...">
      <PageHeaderSkeleton
        buttons={2}
        extra={
          <div className="flex items-center gap-3 pt-1">
            <Skeleton className="h-8 w-56 rounded-lg" />
            <Skeleton className="h-4 w-32" />
          </div>
        }
      />
      <StatCardsSkeleton count={4} withNote />
      <ToolbarSkeleton filters={2} />
      <TableSkeleton
        rows={8}
        label="Memuat data karyawan dan definisi KPI..."
        columns={[
          // Lebar sama dengan GAP_COLUMN_WIDTHS di halaman Gap Analysis.
          { kind: "twoLines", className: "w-[24%]" },
          { kind: "twoLines", className: "w-[24%]" },
          { kind: "text", align: "center", className: "w-[10%]" },
          { kind: "text", align: "center", className: "w-[9%]" },
          { kind: "text", align: "center", className: "w-[9%]" },
          { kind: "badge", align: "center", className: "w-[13%]" },
          { kind: "text", align: "center", className: "w-[11%]" },
        ]}
      />
    </FullPage>
  );
}

export function DepartemenPageSkeleton() {
  return (
    <FullPage label="Memuat departemen...">
      {/* Header: label kecil, judul, deskripsi, jumlah departemen */}
      <div aria-hidden="true" className="flex flex-col justify-between gap-4 border-b border-[#d9e2fc] pb-5 sm:flex-row sm:items-end">
        <div className="space-y-2">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-7 w-44" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-4 w-28" />
      </div>
      {/* Form tambah departemen */}
      <div aria-hidden="true" className="space-y-3 border-b border-[#becabd]/50 pb-6">
        <Skeleton className="h-4 w-48" />
        <div className="flex justify-between">
          <Skeleton className="h-3 w-32" />
          <Skeleton className="h-3 w-10" />
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Skeleton className="h-11 w-full rounded-md sm:flex-1" />
          <Skeleton className="h-11 w-28 rounded-md" />
        </div>
      </div>
      {/* Daftar departemen */}
      <div aria-hidden="true" className="flex items-center justify-between">
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-3 w-16" />
      </div>
      <TableSkeleton
        rows={6}
        label="Memuat departemen..."
        columns={[{ kind: "text" }, { kind: "text", className: "w-[160px]" }, { kind: "text", align: "right", className: "w-[112px]" }]}
      />
    </FullPage>
  );
}

export function LaporanPageSkeleton() {
  return (
    <FullPage label="Memuat data...">
      <div aria-hidden="true" className="space-y-2 border-b border-[#d9e2fc] pb-5">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      {/* Kartu laporan: ikon, judul, deskripsi, total, tombol CSV/Excel/PDF */}
      <div aria-hidden="true" className="space-y-4">
        {[0, 1, 2].map((card) => (
          <div key={card} className="flex flex-col gap-4 rounded-xl border border-[#becabd]/45 bg-white p-5 shadow-sm md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-4">
              <Skeleton className="size-10 rounded-lg" />
              <div className="space-y-2">
                <Skeleton className="h-4 w-48" />
                <Skeleton className="h-3 w-64 max-w-full" />
              </div>
            </div>
            <div className="flex items-center gap-4">
              <div className="space-y-1.5">
                <Skeleton className="ml-auto h-2.5 w-20" />
                <Skeleton className="ml-auto h-7 w-12" />
              </div>
              <div className="flex gap-2">
                <Skeleton className="h-9 w-16 rounded-lg" />
                <Skeleton className="h-9 w-16 rounded-lg" />
                <Skeleton className="h-9 w-16 rounded-lg" />
              </div>
            </div>
          </div>
        ))}
      </div>
      {/* Pengaturan ekspor otomatis */}
      <div aria-hidden="true" className="rounded-xl border border-[#becabd]/45 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex items-center gap-2 border-b border-[#becabd]/35 pb-3">
          <Skeleton className="size-5 rounded" />
          <Skeleton className="h-4 w-56" />
        </div>
        {[0, 1, 2, 3, 4].map((row) => (
          <div key={row} className="flex flex-col gap-2 border-b border-[#becabd]/25 py-3 last:border-b-0 sm:flex-row sm:items-center sm:justify-between">
            <Skeleton className="h-3.5 w-32" />
            <Skeleton className={`h-9 ${row === 0 ? "w-11 rounded-full" : "w-full sm:w-72"}`} />
          </div>
        ))}
        <div className="mt-4 flex justify-end">
          <Skeleton className="h-10 w-40 rounded-lg" />
        </div>
      </div>
    </FullPage>
  );
}

export function LogPageSkeleton() {
  return (
    <FullPage label="Memuat log aktivitas...">
      <PageHeaderSkeleton buttons={1} />
      <ToolbarSkeleton filters={2} />
      <TableSkeleton
        rows={10}
        label="Memuat log aktivitas..."
        columns={[
          { kind: "text", className: "w-[140px]" },
          { kind: "text", className: "w-[110px]" },
          { kind: "badge", className: "w-[120px]" },
          { kind: "text" },
          { kind: "twoLines", className: "w-[180px]" },
          { kind: "badge", align: "center", className: "w-[90px]" },
        ]}
      />
    </FullPage>
  );
}
