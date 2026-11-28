"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertCircle, History, RefreshCw, Search, X } from "lucide-react";
import Pagination, { type PageSize } from "@/components/d1/Pagination";
import { useLanguage } from "@/utils/i18n/d1Language";
import { LogPageSkeleton } from "@/components/posisi-kompetensi/PageSkeletons";
import { TableSkeleton } from "@/components/posisi-kompetensi/Skeleton";
import { useDialogA11y } from "@/utils/useDialogA11y";

type EntityType = "kpi" | "position" | "department" | "certification" | "competency" | "requirement" | "report";
type Action = "create" | "update" | "delete" | "restore";

interface ActivityLog {
  id: string;
  entity_type: EntityType;
  entity_id: string | null;
  position_id: string | null;
  action: Action;
  summary: string;
  old_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
  changed_by: string | null;
  changed_by_name?: string | null;
  changed_at: string;
}

const ENTITY_LABEL: Record<EntityType, string> = {
  kpi: "KPI",
  position: "Posisi",
  department: "Departemen",
  certification: "Sertifikasi",
  competency: "Kompetensi",
  requirement: "Requirement",
  report: "Laporan",
};

const ACTION_STYLE: Record<Action, { label: string; className: string }> = {
  create: { label: "Tambah", className: "border-[#bbf0d2] bg-[#eaf7f0] text-[#16834b]" },
  update: { label: "Ubah", className: "border-[#b9d6ff] bg-[#edf6ff] text-[#1971c2]" },
  delete: { label: "Hapus (soft)", className: "border-[#fecaca] bg-[#fff1f2] text-[#d64545]" },
  restore: { label: "Pulihkan", className: "border-[#99f6e4] bg-[#e6fffa] text-[#069494]" },
};

function formatValue(value: Record<string, unknown> | null) {
  if (!value) return "—";
  return Object.entries(value)
    .map(([key, val]) => `${key}: ${val === null || val === undefined ? "-" : String(val)}`)
    .join(" · ");
}

function LogAktivitasContent() {
  const { t, locale } = useLanguage();
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [entityFilter, setEntityFilter] = useState<"ALL" | EntityType>("ALL");
  const [actionFilter, setActionFilter] = useState<"ALL" | Action>("ALL");
  const [search, setSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSize>(20);
  const [detail, setDetail] = useState<ActivityLog | null>(null);

  const loadLogs = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/d1/activity-logs?limit=500");
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || "Gagal memuat log aktivitas.");
      setLogs(json.data);
    } catch (err: unknown) {
      setLogs([]);
      setError(err instanceof Error ? err.message : "Gagal memuat log aktivitas.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLogs();
  }, []);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return logs.filter((log) => {
      const matchEntity = entityFilter === "ALL" || log.entity_type === entityFilter;
      const matchAction = actionFilter === "ALL" || log.action === actionFilter;
      const matchSearch =
        !query ||
        log.summary.toLowerCase().includes(query) ||
        (log.changed_by || "").toLowerCase().includes(query) ||
        (log.changed_by_name || "").toLowerCase().includes(query);
      return matchEntity && matchAction && matchSearch;
    });
  }, [logs, entityFilter, actionFilter, search]);

  const pageLength = pageSize === "all" ? Math.max(1, filtered.length) : pageSize;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageLength));
  const page = Math.min(currentPage, totalPages);
  const pageItems = filtered.slice((page - 1) * pageLength, page * pageLength);

  // Muat pertama: tampilkan skeleton satu halaman penuh (bukan hanya tabel/kartu).
  if (loading && logs.length === 0) return <LogPageSkeleton />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-[#d9e2fc] pb-5 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#121b2e]">{t("Log Aktivitas")}</h1>
          <p className="mt-1 text-sm text-[#4d5f81]">
            {t("Riwayat perubahan posisi, departemen, KPI, sertifikasi, dan requirement.")}
          </p>
        </div>
        <button
          type="button"
          onClick={loadLogs}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#becabd]/80 bg-white px-3.5 py-2.5 text-xs font-semibold text-[#1e3765] shadow-sm transition hover:bg-[#f7f8ff] disabled:opacity-50"
        >
          <RefreshCw size={14} className="text-[#069494]" /> {t("Muat Ulang")}
        </button>
      </div>

      {/* Filter berlebar tetap (w-44) supaya toolbar tidak bergeser saat bahasa diganti; di HP semua kontrol selebar layar. */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#becabd]/45 bg-white p-4 text-xs shadow-sm sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative min-w-0 flex-1 sm:basis-48">
          <Search size={16} className="absolute left-3 top-2.5 text-[#4d5f81]/70" />
          <input
            type="search"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
            placeholder={t("Cari ringkasan atau nama pengubah...")}
            className="w-full rounded-lg border border-[#becabd]/60 bg-[#f7f8ff] py-2 pl-9 pr-3 outline-none focus:border-[#069494]"
          />
        </div>
        <select
          value={entityFilter}
          onChange={(e) => { setEntityFilter(e.target.value as "ALL" | EntityType); setCurrentPage(1); }}
          aria-label={t("Filter jenis data")}
          className="w-full min-w-0 shrink-0 truncate rounded-lg border border-[#becabd]/60 bg-[#f7f8ff] px-3 py-2 font-semibold text-[#1e3765] outline-none sm:w-44"
        >
          <option value="ALL">{t("Semua Data")}</option>
          {(Object.keys(ENTITY_LABEL) as EntityType[]).map((type) => (
            <option key={type} value={type}>{t(ENTITY_LABEL[type])}</option>
          ))}
        </select>
        <select
          value={actionFilter}
          onChange={(e) => { setActionFilter(e.target.value as "ALL" | Action); setCurrentPage(1); }}
          aria-label={t("Filter aksi")}
          className="w-full min-w-0 shrink-0 truncate rounded-lg border border-[#becabd]/60 bg-[#f7f8ff] px-3 py-2 font-semibold text-[#1e3765] outline-none sm:w-44"
        >
          <option value="ALL">{t("Semua Aksi")}</option>
          {(Object.keys(ACTION_STYLE) as Action[]).map((action) => (
            <option key={action} value={action}>{t(ACTION_STYLE[action].label)}</option>
          ))}
        </select>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-[#fecaca] bg-[#fff1f2] px-4 py-3 text-xs font-semibold text-[#d64545]">
          <AlertCircle size={15} /> {t(error)}
        </div>
      )}

      {loading ? (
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
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#becabd]/45 bg-white shadow-sm">
          <div className="overflow-x-auto">
            {/* Lebar kolom tetap (table-fixed + colgroup) supaya kolom tidak melompat antar halaman/filter;
                min-w menjaga tabel tetap terbaca di HP (digulir horizontal). */}
            <table className="w-full min-w-[860px] table-fixed text-left text-xs">
              <colgroup>
                <col className="w-[140px]" />
                <col className="w-[110px]" />
                <col className="w-[120px]" />
                <col />
                <col className="w-[180px]" />
                <col className="w-[90px]" />
              </colgroup>
              <thead className="border-b border-[#becabd]/35 bg-[#f7f8ff] text-[11px] font-bold uppercase tracking-wider text-[#4d5f81]">
                <tr>
                  <th className="px-4 py-3.5">{t("Waktu")}</th>
                  <th className="px-4 py-3.5">{t("Data")}</th>
                  <th className="px-4 py-3.5">{t("Aksi")}</th>
                  <th className="px-4 py-3.5">{t("Ringkasan")}</th>
                  <th className="px-4 py-3.5">{t("Oleh")}</th>
                  <th className="px-4 py-3.5 text-center">{t("Detail")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#becabd]/25">
                {pageItems.map((log) => (
                  <tr key={log.id} className="transition hover:bg-[#f7f8ff]">
                    <td className="px-4 py-3 text-[#4d5f81]">
                      {new Date(log.changed_at).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" })}
                    </td>
                    <td className="truncate px-4 py-3 font-semibold text-[#1e3765]" title={t(ENTITY_LABEL[log.entity_type])}>
                      {t(ENTITY_LABEL[log.entity_type])}
                    </td>
                    {/* Badge aksi tidak boleh terlipat ("Hapus (soft)" jadi 2 baris) walau ringkasan sangat panjang. */}
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className={`inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-bold ${ACTION_STYLE[log.action].className}`}>
                        {t(ACTION_STYLE[log.action].label)}
                      </span>
                    </td>
                    {/* Ringkasan dibatasi 2 baris; teks lengkap di tooltip (title) dan di modal Detail. */}
                    <td className="px-4 py-3 text-[#121b2e]">
                      <p className="line-clamp-2 [overflow-wrap:anywhere]" title={log.summary}>{log.summary}</p>
                    </td>
                    <td className="px-4 py-3 text-[#4d5f81]">
                      <span className="block truncate" title={log.changed_by_name || log.changed_by || t("Tanpa akun login")}>
                        {log.changed_by_name || log.changed_by || t("Tanpa akun login")}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => setDetail(log)}
                        className="rounded-lg border border-[#becabd]/80 px-2.5 py-1 font-bold text-[#1e3765] hover:bg-[#1e3765] hover:text-white"
                      >
                        {t("Lihat")}
                      </button>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center text-sm text-[#4d5f81]">
                      <History size={28} className="mx-auto mb-2 text-[#becabd]" />
                      {logs.length === 0 && !error ? t("Belum ada aktivitas tercatat.") : t("Tidak ada log yang cocok dengan filter.")}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {filtered.length > 0 && (
            <div className="border-t border-[#becabd]/35 px-4 py-3">
              <Pagination variant="pill"
                currentPage={page}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
                pageSize={pageSize}
                onPageSizeChange={(size) => { setPageSize(size); setCurrentPage(1); }}
              />
            </div>
          )}
        </div>
      )}

      {detail && <LogDetailModal detail={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}

/** Modal detail log: Esc/klik latar menutup, fokus terkunci di dalam modal (useDialogA11y). */
function LogDetailModal({ detail, onClose }: { detail: ActivityLog; onClose: () => void }) {
  const { t, locale } = useLanguage();
  const dialogRef = useDialogA11y<HTMLDivElement>(onClose);

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-[#0f2342]/45 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="log-detail-title"
        className="w-full max-w-lg overflow-hidden rounded-xl bg-white text-xs shadow-2xl outline-none"
      >
        <div className="flex items-center justify-between bg-[#0f2342] px-5 py-3.5 text-white">
          <h2 id="log-detail-title" className="text-sm font-bold">{t("Detail Log")} · {t(ENTITY_LABEL[detail.entity_type])}</h2>
          <button type="button" onClick={onClose} className="rounded p-1 hover:bg-white/10" aria-label={t("Tutup")} title={t("Tutup")}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <div className="space-y-3 p-5">
          <p className="font-semibold text-[#121b2e] [overflow-wrap:anywhere]">{detail.summary}</p>
          <p className="text-[#4d5f81] [overflow-wrap:anywhere]">
            {new Date(detail.changed_at).toLocaleString(locale, { dateStyle: "full", timeStyle: "short" })} · {detail.changed_by_name || detail.changed_by || t("Tanpa akun login")}
          </p>
          <div className="rounded-lg border border-[#becabd]/40 bg-[#f7f8ff] p-3">
            <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-[#4d5f81]">{t("Sebelum")}</p>
            <p className="break-words text-[#121b2e]">{formatValue(detail.old_value)}</p>
          </div>
          <div className="rounded-lg border border-[#becabd]/40 bg-[#f7f8ff] p-3">
            <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-[#4d5f81]">{t("Sesudah")}</p>
            <p className="break-words text-[#121b2e]">{formatValue(detail.new_value)}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LogAktivitasPage() {
  return (
    <LogAktivitasContent />
  );
}
