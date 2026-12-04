"use client";

import { notifyAuto } from "@/utils/d1Alert";
import { useD1Departments } from "@/utils/useD1Departments";
import { useState, useEffect, useMemo, useRef } from "react";
import Pagination, { type PageSize } from "@/components/d1/Pagination";
import {
  Download,
  Filter,
  Search,
  Users,
  AlertCircle,
  RefreshCw,
  Eye,
  TrendingUp,
  TrendingDown,
  X,
  Target,
  BarChart3,
} from "lucide-react";
import ExportGapModal from "@/components/posisi-kompetensi/ExportGapModal";
import type { GapAnalysisResponse, GapItem } from "@/types/gap";
import {
  KPI_STATUS_DESCRIPTION,
  KPI_STATUS_LABEL,
  KPI_STATUS_ORDER,
  KPI_STATUS_STYLE,
  type KpiStatus,
} from "@/utils/kpiScore";
import { CERT_STATUS_STYLE } from "@/utils/certStatus";
import { useLanguage } from "@/utils/i18n/d1Language";
import { GapPageSkeleton } from "@/components/posisi-kompetensi/PageSkeletons";
import { NumberSkeleton, TableSkeleton } from "@/components/posisi-kompetensi/Skeleton";
import { useDialogA11y } from "@/utils/useDialogA11y";

// Bandingkan nama departemen tanpa membedakan huruf besar/kecil dan spasi di ujung.
const sameDepartment = (a: string | null | undefined, b: string) => String(a || "").trim().toLocaleLowerCase("id-ID") === b.trim().toLocaleLowerCase("id-ID");

// Lebar kolom tabel gap (Karyawan, Posisi, Target, Skor, Gap, Status, Aksi); dipakai tabel & skeleton-nya.
const GAP_COLUMN_WIDTHS = ["w-[24%]", "w-[24%]", "w-[10%]", "w-[9%]", "w-[9%]", "w-[13%]", "w-[11%]"];

function formatScore(value: number | null) {
  return value === null ? "—" : String(value);
}

function StatusBadge({ status }: { status: KpiStatus }) {
  const { t } = useLanguage();
  const style = KPI_STATUS_STYLE[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold ${style.badge}`}>
      <span className={`size-1.5 rounded-full ${style.dot}`} />
      {t(status)}
    </span>
  );
}

// Warna Gap mengikuti Status KPI (High hijau / Average kuning / Under merah) supaya keduanya tidak bertentangan.
// Sebelumnya warna gap memakai pita tetap terhadap target (0 s.d. -5 = kuning), padahal status dihitung dari
// skor absolut, sehingga target 90 & skor 88 tampil "High" hijau tetapi gap kuning.
function GapBadge({ gap, status }: { gap: number | null; status: KpiStatus }) {
  if (gap === null) {
    return <span className="text-xs font-bold text-[#4d5f81]">—</span>;
  }
  const tone =
    status === "High"
      ? "bg-[#eaf7f0] text-[#16834b] border border-[#bbf0d2]"
      : status === "Average"
        ? "bg-[#fffbeb] text-[#a16207] border border-[#fde68a]"
        : status === "Under"
          ? "bg-[#fff1f2] text-[#d64545] border border-[#fecaca]"
          : "bg-[#f1f3ff] text-[#4d5f81] border border-[#d9e2fc]";
  return (
    <span
      className={`inline-flex items-center justify-center min-w-[42px] px-2 py-0.5 rounded-full font-extrabold text-xs transition ${tone}`}
    >
      {gap > 0 ? `+${gap}` : gap}
    </span>
  );
}

function GapAnalysisContent() {
  const [tableData, setTableData] = useState<GapItem[]>([]);
  const [meta, setMeta] = useState<GapAnalysisResponse["meta"] | null>(null);
  const [loading, setLoading] = useState(true);
  const [scope, setScope] = useState<"trainee" | "all">("trainee");
  // Default memakai data asli dari D3 + penilaian KPI D4; data dummy hanya tampil jika dicentang manual.
  const [includeDummy, setIncludeDummy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [selectedDept, setSelectedDept] = useState("ALL");
  const [selectedStatus, setSelectedStatus] = useState("ALL");
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState<PageSize>(10);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [detailItem, setDetailItem] = useState<GapItem | null>(null);
  const { t } = useLanguage();

  const showNotification = (msg: string) => {
    notifyAuto(msg);
  };

  // Permintaan yang sedang berjalan. Hanya respons permintaan terakhir yang dipakai, supaya ganti
  // Trainee/Semua atau toggle dummy dengan cepat tidak menampilkan data scope yang salah.
  const activeRequestRef = useRef<AbortController | null>(null);

  // Data asli: karyawan trainee dari D3 + definisi KPI posisi dari D1.
  const loadData = async (controller: AbortController, targetScope: "trainee" | "all", withDummy: boolean) => {
    const isStale = () => controller.signal.aborted || activeRequestRef.current !== controller;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (targetScope === "all") params.set("scope", "all");
      if (withDummy) params.set("dummy", "1");
      const query = params.toString();
      const res = await fetch(`/api/d1/gap-analysis${query ? `?${query}` : ""}`, { signal: controller.signal });
      const json = await res.json();
      if (isStale()) return;
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || "Gagal memuat data gap analysis.");
      }
      const data = json.data as GapAnalysisResponse;
      setTableData(data.items);
      setMeta(data.meta);
    } catch (err: unknown) {
      // Permintaan yang dibatalkan (AbortError) atau sudah digantikan permintaan baru diabaikan.
      if (isStale() || (err instanceof DOMException && err.name === "AbortError")) return;
      setTableData([]);
      setMeta(null);
      setError(err instanceof Error ? err.message : "Gagal memuat data dari server.");
    } finally {
      if (activeRequestRef.current === controller) {
        activeRequestRef.current = null;
        setLoading(false);
      }
    }
  };

  // Mulai permintaan baru dan batalkan permintaan sebelumnya yang belum selesai.
  const fetchData = (targetScope: "trainee" | "all" = scope, withDummy: boolean = includeDummy) => {
    activeRequestRef.current?.abort();
    const controller = new AbortController();
    activeRequestRef.current = controller;
    void loadData(controller, targetScope, withDummy);
    return controller;
  };

  useEffect(() => {
    const controller = fetchData(scope, includeDummy);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, includeDummy]);

  // Pilihan filter dari tabel departemen (halaman Departemen) + departemen yang muncul di data.
  const dataDepartments = useMemo(
    () => Array.from(new Set(tableData.map((item) => item.department).filter(Boolean))),
    [tableData]
  );
  const departments = useD1Departments(dataDepartments);

  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    return tableData.filter((item) => {
      const matchSearch =
        !query ||
        item.employee_name.toLowerCase().includes(query) ||
        item.employee_id.toLowerCase().includes(query) ||
        item.position_name.toLowerCase().includes(query) ||
        item.department.toLowerCase().includes(query);
      const matchDept = selectedDept === "ALL" || sameDepartment(item.department, selectedDept);
      const matchStatus = selectedStatus === "ALL" || item.status === selectedStatus;
      return matchSearch && matchDept && matchStatus;
    });
  }, [tableData, search, selectedDept, selectedStatus]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, selectedDept, selectedStatus]);

  const pageSize = itemsPerPage === "all" ? Math.max(1, filteredItems.length) : itemsPerPage;
  const totalPages = Math.max(1, Math.ceil(filteredItems.length / pageSize));
  const page = Math.min(currentPage, totalPages);
  const pageItems = filteredItems.slice((page - 1) * pageSize, page * pageSize);

  const countByStatus = (status: KpiStatus) => filteredItems.filter((i) => i.status === status).length;
  const countUnscored = countByStatus("Belum Dinilai");

  // Muat pertama: tampilkan skeleton satu halaman penuh (bukan hanya tabel/kartu).
  if (loading && tableData.length === 0) return <GapPageSkeleton />;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#d9e2fc] pb-5 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#121b2e]">
            {t("Analisis Kesenjangan Kinerja KPI (Gap Analysis)")}
          </h1>
          <p className="mt-1 text-sm text-[#4d5f81]">
            {t("Gap KPI karyawan terhadap target KPI posisinya. Standar target 85. Utamanya untuk trainee dan karyawan promosi.")}
          </p>
          <div className="mt-3 inline-flex rounded-lg border border-[#becabd]/60 bg-[#f7f8ff] p-0.5 text-xs font-semibold">
            {([
              ["trainee", "Trainee (Probation / Intern)"],
              ["all", "Semua karyawan aktif"],
            ] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setScope(value)}
                aria-pressed={scope === value}
                className={`rounded-md px-3 py-1.5 transition ${
                  scope === value ? "bg-[#1e3765] text-white shadow-sm" : "text-[#1e3765] hover:bg-white"
                }`}
              >
                {t(label)}
              </button>
            ))}
          </div>
          <label className="mt-3 ml-3 inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#4d5f81]">
            <input
              type="checkbox"
              checked={includeDummy}
              onChange={(e) => setIncludeDummy(e.target.checked)}
              className="accent-[#a16207]"
            />
            {t("Tampilkan data dummy")}
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => fetchData()}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#becabd]/80 bg-white px-3.5 py-2.5 text-xs font-semibold text-[#1e3765] shadow-sm transition hover:bg-[#f7f8ff] hover:border-[#1e3765]/40 disabled:opacity-50"
            title={t("Muat ulang data karyawan dan KPI")}
          >
            <RefreshCw size={14} className="text-[#069494]" />
            {t("Muat Ulang")}
          </button>
          <button
            type="button"
            onClick={() => setIsExportOpen(true)}
            disabled={loading || tableData.length === 0}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#1e3765] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#0f2342] disabled:opacity-50"
            title={t("Download Laporan Gap Analysis")}
          >
            <Download size={15} />
            {t("Download Laporan")}
          </button>
        </div>
      </div>

      {/* Hanya peringatan yang perlu ditindaklanjuti (mis. tabel belum ada), bukan keterangan umum. */}
      {meta && meta.notes.some((note) => /belum ada\. Jalankan|tidak dapat dibaca/.test(note)) && (
        <div className="flex items-center gap-2 rounded-lg border border-[#fecaca] bg-[#fff1f2] px-4 py-3 text-xs font-semibold text-[#d64545]">
          <AlertCircle size={15} />
          {meta.notes.filter((note) => /belum ada\. Jalankan|tidak dapat dibaca/.test(note)).map((note) => t(note)).join(" ")}
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#becabd]/45 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#4d5f81]">{scope === "all" ? t("Karyawan Aktif") : t("Karyawan Trainee")}</span>
            <span className="grid size-8 place-items-center rounded-lg bg-[#f1f3ff] text-[#1e3765]">
              <Users size={16} />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#121b2e]">{loading ? <NumberSkeleton /> : filteredItems.length}</p>
          <p className="mt-0.5 text-[11px] text-[#4d5f81]">{t("{n} belum dinilai", { n: countUnscored })}</p>
        </div>

        {(["High", "Average", "Under"] as const).map((status) => {
          const style = KPI_STATUS_STYLE[status];
          const Icon = status === "High" ? TrendingUp : status === "Average" ? Target : TrendingDown;
          return (
            <div key={status} className="rounded-xl border border-[#becabd]/45 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#4d5f81]">{t(KPI_STATUS_LABEL[status])}</span>
                <span className={`grid size-8 place-items-center rounded-lg border ${style.badge}`}>
                  <Icon size={16} />
                </span>
              </div>
              <p className={`mt-2 text-2xl font-bold ${style.text}`}>{loading ? <NumberSkeleton /> : countByStatus(status)}</p>
              <p className="mt-0.5 text-[11px] text-[#4d5f81]">{t(KPI_STATUS_DESCRIPTION[status])}</p>
            </div>
          );
        })}
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#becabd]/45 bg-white p-4 shadow-sm md:flex-row md:items-center text-xs">
        <div className="relative min-w-0 flex-1">
          <Search size={16} className="absolute left-3 top-3 text-[#4d5f81]/70" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("Cari nama karyawan, ID karyawan, posisi, atau departemen...")}
            className="w-full rounded-lg border border-[#becabd]/60 bg-[#f7f8ff] py-2 pl-9 pr-3 outline-none focus:border-[#069494]"
          />
        </div>
        {/* Lebar filter tetap (tidak ikut panjang opsi / bahasa); min-w-0 + max-w-full supaya opsi
            departemen yang panjang tidak melebarkan halaman di layar HP. */}
        <div className="flex min-w-0 max-w-full flex-col gap-2 sm:flex-row">
          <div className="flex w-full min-w-0 max-w-full items-center gap-1.5 rounded-lg border border-[#becabd]/60 bg-[#f7f8ff] px-2.5 py-1.5 text-[#4d5f81] sm:w-56">
            <Filter size={14} className="shrink-0" />
            <select
              value={selectedDept}
              onChange={(e) => setSelectedDept(e.target.value)}
              title={selectedDept === "ALL" ? t("Semua Departemen") : selectedDept}
              className="w-full min-w-0 max-w-full flex-1 truncate bg-transparent font-semibold text-[#1e3765] outline-none"
            >
              <option value="ALL">{t("Semua Departemen")}</option>
              {departments.map((department) => (
                <option key={department} value={department}>
                  {department}
                </option>
              ))}
            </select>
          </div>

          <div className="flex w-full min-w-0 max-w-full items-center gap-1.5 rounded-lg border border-[#becabd]/60 bg-[#f7f8ff] px-2.5 py-1.5 text-[#4d5f81] sm:w-44">
            <BarChart3 size={14} className="shrink-0" />
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              title={selectedStatus === "ALL" ? t("Semua Status") : t(KPI_STATUS_LABEL[selectedStatus as KpiStatus] ?? selectedStatus)}
              className="w-full min-w-0 max-w-full flex-1 truncate bg-transparent font-semibold text-[#1e3765] outline-none"
            >
              <option value="ALL">{t("Semua Status")}</option>
              {KPI_STATUS_ORDER.map((status) => (
                <option key={status} value={status}>
                  {t(KPI_STATUS_LABEL[status])}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg bg-[#fff1f2] border border-[#fecaca] px-4 py-3 text-xs font-semibold text-[#d64545]">
          <AlertCircle size={15} /> {t(error)}
        </div>
      )}

      {loading ? (
        <TableSkeleton
          rows={8}
          label="Memuat data karyawan dan definisi KPI..."
          columns={GAP_COLUMN_WIDTHS.map((className, index) => ({
            className,
            kind: index < 2 ? "twoLines" : index === 5 ? "badge" : "text",
            ...(index < 2 ? {} : { align: "center" as const }),
          }))}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#becabd]/45 bg-white shadow-sm">
          <div className="overflow-x-auto">
            {/* Lebar kolom tetap (table-fixed + colgroup) supaya kolom tidak melompat saat filter berubah;
                min-w menjaga kolom tidak terlalu sempit di HP (wrapper di atas bisa digeser horizontal). */}
            <table className="w-full min-w-[880px] table-fixed text-left text-xs">
              <colgroup>
                {GAP_COLUMN_WIDTHS.map((width, index) => (
                  <col key={index} className={width} />
                ))}
              </colgroup>
              <thead className="border-b border-[#becabd]/35 bg-[#f7f8ff] text-[11px] font-bold uppercase tracking-wider text-[#4d5f81]">
                <tr>
                  <th className="px-4 py-3.5">{t("Karyawan")}</th>
                  <th className="px-4 py-3.5">{t("Posisi")}</th>
                  <th className="px-2 py-3.5 text-center">{t("Target KPI Posisi")}</th>
                  <th className="px-2 py-3.5 text-center">{t("Skor KPI")}</th>
                  <th className="px-2 py-3.5 text-center">Gap</th>
                  <th className="px-2 py-3.5 text-center">Status</th>
                  <th className="px-2 py-3.5 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#becabd]/25">
                {pageItems.map((item) => (
                  <tr key={item.id} className="transition hover:bg-[#f7f8ff]">
                    <td className="px-4 py-3.5">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="grid size-8 shrink-0 place-items-center rounded-full bg-[#1e3765] text-xs font-bold text-white shadow-xs">
                          {item.avatar_initials}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="flex min-w-0 items-center font-bold text-[#121b2e]">
                            <span className="truncate" title={item.employee_name}>
                              {item.employee_name}
                            </span>
                            {item.is_dummy && (
                              <span className="ml-1.5 shrink-0 rounded border border-[#fde68a] bg-[#fffbeb] px-1.5 py-0.5 text-[9px] font-extrabold tracking-wider text-[#a16207]">
                                DUMMY
                              </span>
                            )}
                          </p>
                          <p
                            className="truncate text-[10px] text-[#4d5f81]"
                            title={[item.employee_id, item.employment_status, item.note].filter(Boolean).join(" · ")}
                          >
                            {item.employee_id} · {item.employment_status}
                            {item.note && <> · {item.note}</>}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <p className="truncate font-bold text-[#1e3765]" title={item.position_name}>
                        {item.position_name}
                      </p>
                      <p className="break-words text-[10px] text-[#4d5f81]">
                        {item.department} ·{" "}
                        {item.kpi_defined ? (
                          <span className="font-semibold text-[#1e3765]">
                            {t("{n} Indikator KPI ({weight}%)", { n: item.indicators.length, weight: item.total_weight })}
                          </span>
                        ) : (
                          <span className="font-semibold text-[#a16207]">{t("KPI posisi belum didefinisikan")}</span>
                        )}
                      </p>
                      {item.certifications.length > 0 && (
                        <span
                          className={`mt-1 inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                            item.cert_issue_count > 0 ? CERT_STATUS_STYLE["Kedaluwarsa"] : CERT_STATUS_STYLE["Valid"]
                          }`}
                        >
                          {item.cert_issue_count > 0
                            ? t("{n} sertifikat wajib bermasalah", { n: item.cert_issue_count })
                            : t("Sertifikat lengkap")}
                        </span>
                      )}
                    </td>

                    <td className="px-2 py-3.5 text-center">
                      <span className="font-extrabold text-[#1e3765] text-sm">{item.kpi_target}</span>
                    </td>

                    <td className="px-2 py-3.5 text-center">
                      <span className="font-extrabold text-[#121b2e] text-sm">{formatScore(item.kpi_score)}</span>
                    </td>

                    <td className="px-2 py-3.5 text-center">
                      <GapBadge gap={item.gap} status={item.status} />
                    </td>

                    <td className="px-2 py-3.5 text-center">
                      <StatusBadge status={item.status} />
                    </td>

                    <td className="px-2 py-3.5 text-center">
                      <button
                        type="button"
                        onClick={() => setDetailItem(item)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#becabd]/80 bg-white px-3 py-1.5 text-xs font-bold text-[#1e3765] shadow-xs transition hover:bg-[#1e3765] hover:text-white hover:border-[#1e3765]"
                        title={t("Tampilkan rincian indikator kinerja")}
                      >
                        <Eye size={13} />
                        <span>Show</span>
                      </button>
                    </td>
                  </tr>
                ))}

                {filteredItems.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-6 py-12 text-center text-sm text-[#4d5f81]">
                      {tableData.length === 0 && !error
                        ? scope === "all"
                          ? t("Tidak ada karyawan aktif yang terlihat untuk akun ini.")
                          : t("Belum ada karyawan berstatus Probation atau Intern. Pilih \"Semua karyawan aktif\" untuk melihat karyawan lain.")
                        : t("Tidak ada data yang cocok dengan filter atau pencarian.")}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {filteredItems.length > 0 && (
            <div className="border-t border-[#becabd]/35 px-4 py-3">
              <Pagination variant="pill"
                currentPage={page}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
                pageSize={itemsPerPage}
                onPageSizeChange={(size) => { setItemsPerPage(size); setCurrentPage(1); }}
              />
            </div>
          )}
        </div>
      )}

      {detailItem && <KpiDetailModal item={detailItem} onClose={() => setDetailItem(null)} />}

      {isExportOpen && (
        <ExportGapModal
          allGaps={tableData}
          filteredGaps={filteredItems}
          onClose={() => setIsExportOpen(false)}
          onSuccessToast={showNotification}
        />
      )}
    </div>
  );
}

function KpiDetailModal({ item, onClose }: { item: GapItem; onClose: () => void }) {
  const { t, locale } = useLanguage();
  // Esc menutup, fokus terkunci di modal, scroll halaman dikunci, fokus kembali ke tombol "Show".
  const dialogRef = useDialogA11y<HTMLDivElement>(onClose);
  const indicators = item.indicators;
  const [indicatorPage, setIndicatorPage] = useState(1);
  const [indicatorPageSize, setIndicatorPageSize] = useState<PageSize>(10);
  const indicatorPageLength = indicatorPageSize === "all" ? Math.max(1, indicators.length) : indicatorPageSize;
  const indicatorTotalPages = Math.max(1, Math.ceil(indicators.length / indicatorPageLength));
  const resolvedIndicatorPage = Math.min(indicatorPage, indicatorTotalPages);
  const visibleIndicators = indicators.slice(
    (resolvedIndicatorPage - 1) * indicatorPageLength,
    resolvedIndicatorPage * indicatorPageLength
  );

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-[#0f2342]/55 backdrop-blur-xs p-4 overflow-y-auto animate-in fade-in duration-200">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="gap-kpi-detail-title"
        className="w-full max-w-4xl rounded-2xl bg-white shadow-2xl overflow-hidden border border-[#becabd]/40 text-xs"
      >
        <div className="flex items-center justify-between border-b border-[#d9e2fc] bg-[#0f2342] px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <div className="grid size-9 place-items-center rounded-lg bg-white/10 text-[#77d8cd]">
              <BarChart3 size={19} />
            </div>
            <div>
              <h2 id="gap-kpi-detail-title" className="text-base font-bold text-white">{t("Rincian Indikator Kinerja (KPI Breakdown)")}</h2>
              <p className="text-[11px] text-[#d9e2fc]/80 mt-0.5">
                {item.is_dummy && <b className="mr-1 text-[#fde68a]">{t("[DATA DUMMY]")}</b>}
                {t("Karyawan:")} <b>{item.employee_name}</b> ({item.employee_id}, {item.employment_status}) · {t("Posisi:")}{" "}
                <b>{item.position_name}</b> ({item.department})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("Tutup")}
            title={t("Tutup")}
            className="rounded-lg p-1.5 text-[#d9e2fc] hover:bg-white/10 transition"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-[#becabd]/45 bg-[#f7f8ff] p-3 text-center">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#4d5f81]">{t("Target KPI Posisi")}</span>
              <p className="mt-1 text-lg font-extrabold text-[#1e3765]">{item.kpi_target}</p>
            </div>
            <div className="rounded-xl border border-[#becabd]/45 bg-[#f7f8ff] p-3 text-center">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#4d5f81]">{t("Skor KPI (Aktual)")}</span>
              <p className="mt-1 text-lg font-extrabold text-[#121b2e]">{formatScore(item.kpi_score)}</p>
            </div>
            <div className="rounded-xl border border-[#becabd]/45 bg-[#f7f8ff] p-3 text-center">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#4d5f81]">{t("Gap Keseluruhan")}</span>
              <div className="mt-1">
                <GapBadge gap={item.gap} status={item.status} />
              </div>
            </div>
            <div className="rounded-xl border border-[#becabd]/45 bg-[#f7f8ff] p-3 text-center">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#4d5f81]">Status</span>
              <div className="mt-1">
                <StatusBadge status={item.status} />
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="font-bold text-[#121b2e] flex items-center gap-1.5">
                <Target size={15} className="text-[#069494]" />
                {t("Indikator Kinerja Posisi")}
              </p>
              <span className="text-[11px] text-[#4d5f81]">{t("Total {n} Indikator Kinerja", { n: indicators.length })}</span>
            </div>

            <div className="overflow-hidden rounded-xl border border-[#becabd]/45 bg-white shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#becabd]/35 bg-[#f7f8ff] text-[11px] font-bold uppercase tracking-wider text-[#4d5f81]">
                    <tr>
                      <th className="px-3.5 py-3 text-center">{t("No")}</th>
                      <th className="px-3.5 py-3">{t("Indikator Kinerja (KPI)")}</th>
                      <th className="px-3.5 py-3 text-center">Target</th>
                      <th className="px-3.5 py-3 text-center">{t("Bobot")}</th>
                      <th className="px-3.5 py-3 text-center">{t("Skor")}</th>
                      <th className="px-3.5 py-3 text-center">Gap (Δ)</th>
                      <th className="px-3.5 py-3 text-center">{t("Skor Berbobot")}</th>
                      <th className="px-3.5 py-3 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#becabd]/25">
                    {visibleIndicators.map((ind, idx) => (
                      <tr key={ind.id} className="transition hover:bg-[#f8faff]">
                        <td className="px-3.5 py-3 text-center font-bold text-[#4d5f81]">
                          {(resolvedIndicatorPage - 1) * indicatorPageLength + idx + 1}
                        </td>
                        <td className="px-3.5 py-3 font-bold text-[#121b2e]">{ind.kpi_name}</td>
                        <td className="px-3.5 py-3 text-center font-semibold text-[#1e3765]">{ind.target}</td>
                        <td className="px-3.5 py-3 text-center">
                          <span className="inline-flex rounded-md bg-[#f1f3ff] px-2 py-0.5 font-bold text-[#1e3765]">
                            {ind.weight}%
                          </span>
                        </td>
                        <td className="px-3.5 py-3 text-center font-bold text-[#121b2e]">{formatScore(ind.score)}</td>
                        <td className="px-3.5 py-3 text-center">
                          <GapBadge gap={ind.gap} status={ind.status} />
                        </td>
                        <td className="px-3.5 py-3 text-center font-bold text-[#1e3765]">
                          {formatScore(ind.weighted_score)}
                        </td>
                        <td className="px-3.5 py-3 text-center">
                          <StatusBadge status={ind.status} />
                        </td>
                      </tr>
                    ))}
                    {indicators.length === 0 && (
                      <tr>
                        <td colSpan={8} className="px-3.5 py-8 text-center text-[#a16207] font-semibold">
                          {t("Posisi ini belum punya definisi KPI di menu Definisi KPI.")}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              {indicators.length > 0 && (
                <div className="border-t border-[#becabd]/35 px-3.5 py-3">
                  <Pagination variant="pill"
                    currentPage={resolvedIndicatorPage}
                    totalPages={indicatorTotalPages}
                    onPageChange={setIndicatorPage}
                    pageSize={indicatorPageSize}
                    onPageSizeChange={(size) => { setIndicatorPageSize(size); setIndicatorPage(1); }}
                  />
                </div>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <p className="font-bold text-[#121b2e]">{t("Kepatuhan Sertifikasi Posisi")}</p>
            {item.certifications.length === 0 ? (
              <p className="rounded-lg border border-dashed border-[#becabd]/60 p-3 text-center text-[#4d5f81]">
                {t("Posisi ini belum punya persyaratan sertifikasi.")}
              </p>
            ) : (
              <div className="overflow-hidden rounded-xl border border-[#becabd]/45">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#becabd]/35 bg-[#f7f8ff] text-[11px] font-bold uppercase tracking-wider text-[#4d5f81]">
                    <tr>
                      <th className="px-3.5 py-2.5">{t("Persyaratan")}</th>
                      <th className="px-3.5 py-2.5">{t("Sertifikat Karyawan")}</th>
                      <th className="px-3.5 py-2.5">{t("Berlaku s/d")}</th>
                      <th className="px-3.5 py-2.5 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#becabd]/25">
                    {item.certifications.map((cert) => (
                      <tr key={cert.requirement}>
                        <td className="px-3.5 py-2.5 font-semibold text-[#121b2e]">
                          {cert.requirement}
                          <span className="ml-1 text-[10px] font-normal text-[#4d5f81]">({cert.is_required ? t("wajib") : t("opsional")})</span>
                        </td>
                        <td className="px-3.5 py-2.5 text-[#4d5f81]">{cert.employee_cert_title || "—"}</td>
                        <td className="px-3.5 py-2.5 text-[#4d5f81]">
                          {cert.expiry_date ? new Date(cert.expiry_date).toLocaleDateString(locale, { dateStyle: "medium" }) : "—"}
                        </td>
                        <td className="px-3.5 py-2.5 text-center">
                          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${CERT_STATUS_STYLE[cert.status]}`}>
                            {t(cert.status)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#d9e2fc] bg-[#f7f8ff] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#1e3765] px-5 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#0f2342] transition"
          >
            {t("Tutup")}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function GapAnalysisPage() {
  return (
    <GapAnalysisContent />
  );
}
