"use client";

import { confirmAction, confirmDelete, notifyAuto } from "@/utils/d1Alert";
import { KPI_DRAFT_DEBOUNCE_MS, clearKpiDraft, loadKpiDraft, purgeExpiredKpiDrafts, saveKpiDraft, toDraftRows } from "@/utils/kpiDraft";
import { useD1Departments } from "@/utils/useD1Departments";
import { useState, useEffect, useMemo, useRef, FormEvent } from "react";
import {
  usePosisiKompetensiRole,
} from "@/components/posisi-kompetensi/PosisiKompetensiShell";
import {
  Award,
  Pencil,
  ChevronRight,
  Download,
  Plus,
  Trash2,
  X,
  AlertCircle,
  Save,
  Clock,
  BarChart3,
  Loader2,
  Search,
  History,
} from "lucide-react";
import ExportKpiModal from "@/components/posisi-kompetensi/ExportKpiModal";
import { fetchAllPositions } from "@/utils/fetchAllPositions";
import { useLanguage, type TranslateVars } from "@/utils/i18n/d1Language";
import SearchableSelect from "@/components/posisi-kompetensi/SearchableSelect";
import { KpiPageSkeleton } from "@/components/posisi-kompetensi/PageSkeletons";
import { CardGridSkeleton, ListSkeleton } from "@/components/posisi-kompetensi/Skeleton";
import { useDialogA11y } from "@/utils/useDialogA11y";
import {
  KPI_DEFAULT_TARGET,
  isNonKpiPosition,
  isValidKpiTarget,
} from "@/utils/kpiScore";

// Bandingkan nama departemen tanpa membedakan huruf besar/kecil dan spasi di ujung.
const sameDepartment = (a: string | null | undefined, b: string) => String(a || "").trim().toLocaleLowerCase("id-ID") === b.trim().toLocaleLowerCase("id-ID");
// Nama panjang di daftar pilihan dipotong supaya kotak filter tidak melebar.
const shortLabel = (text: string, max = 40) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

export interface KpiRow {
  id?: string;
  position_id?: string;
  updated_at?: string | null;
  created_at?: string | null;
  kpi_name?: string;
  nama_kpi?: string;
  kpi_target?: string;
  target_kpi?: string;
  kpi_weight?: number;
  bobot_kpi?: number;
}

interface PositionOption {
  id: string;
  nama_posisi?: string;
  name?: string;
  departemen?: string;
  department?: string;
  status_posisi?: string;
  level_jabatan?: string | null;
}

interface KpiLogItem {
  id: string;
  action: "create" | "update" | "delete" | "restore";
  old_value: { kpi_name: string; kpi_target: string; kpi_weight: number } | null;
  new_value: { kpi_name: string; kpi_target: string; kpi_weight: number } | null;
  changed_by: string | null;
  changed_by_name?: string | null;
  changed_at: string;
}

export interface PositionKpiGroup {
  position_id: string;
  positionName: string;
  department: string;
  kpis: KpiRow[];
  totalWeight: number;
  updated_at?: string;
  /** Status posisi saat ini; KPI hanya bisa diubah bila posisi Active. */
  positionStatus?: string;
}

function getKpiName(k: KpiRow) { return k.kpi_name || k.nama_kpi || ""; }
function getKpiTarget(k: KpiRow) { return k.kpi_target || k.target_kpi || ""; }
function findDuplicateKpiNameIndex(kpis: KpiRow[]) {
  const names = new Set<string>();
  return kpis.findIndex((kpi) => {
    const name = getKpiName(kpi).trim().toLocaleLowerCase("id-ID");
    if (!name) return false;
    if (names.has(name)) return true;
    names.add(name);
    return false;
  });
}
function getKpiWeight(k: KpiRow) { return Number(k.kpi_weight ?? k.bobot_kpi ?? 0); }
// Versi data KPI satu posisi = updated_at terbaru (teks asli dari server, dikirim balik saat simpan untuk cek bentrok).
function getLatestUpdatedAt(kpis: KpiRow[]) {
  let latest: string | undefined;
  for (const kpi of kpis) {
    const value = kpi.updated_at || kpi.created_at;
    if (!value) continue;
    if (!latest) { latest = value; continue; }
    const diff = Date.parse(value) - Date.parse(latest);
    if (diff > 0 || (diff === 0 && value > latest)) latest = value;
  }
  return latest;
}
// Target posisi = rata-rata target indikator ditimbang bobot (skala 1–100), bukan dijumlah.
function getWeightedKpiTarget(kpis: KpiRow[]) {
  if (kpis.length === 0) return null;
  const targets = kpis.map((kpi) => Number(getKpiTarget(kpi).trim()));
  if (targets.some((target) => !Number.isFinite(target))) return null;
  const totalWeight = kpis.reduce((sum, kpi) => sum + getKpiWeight(kpi), 0);
  if (totalWeight <= 0) return null;
  const weighted = kpis.reduce((sum, kpi, index) => sum + targets[index] * getKpiWeight(kpi), 0) / totalWeight;
  return Math.round(weighted * 10) / 10;
}

// KPI hanya bisa diisi untuk posisi berstatus Active; posisi Inactive harus diaktifkan dulu.
function canHaveKpi(position: PositionOption) {
  return position.status_posisi === "Active" && !isNonKpiPosition(position.nama_posisi || position.name, position.level_jabatan);
}

function KpiContent() {
  const { viewRole, canDelete } = usePosisiKompetensiRole();
  const { t, locale } = useLanguage();
  const [positions, setPositions] = useState<PositionOption[]>([]);
  const [kpiGroups, setKpiGroups] = useState<PositionKpiGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [selectedDepartment, setSelectedDepartment] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [editPositionId, setEditPositionId] = useState<string | null>(null);
  const [historyGroup, setHistoryGroup] = useState<PositionKpiGroup | null>(null);

  // Pilihan filter dari tabel departemen (halaman Departemen) + departemen yang punya KPI.
  const DEPARTMENTS = useD1Departments(kpiGroups.map((group) => group.department));

  const showNotification = (msg: string) => {
    notifyAuto(msg);
  };

  const fetchAll = async () => {
    setLoading(true);
    try {
      // Semua halaman posisi (bukan hanya 100 pertama). Bila salah satu permintaan gagal,
      // data lama tetap ditampilkan dan pengguna diberi tahu (bukan "Belum ada definisi KPI").
      const [posData, kpiData] = await Promise.all([
        fetchAllPositions<PositionOption>(),
        fetch("/api/d1/kpi").then(async (kpiRes) => {
          const kpiJson = await kpiRes.json();
          if (!kpiRes.ok || !kpiJson.success || !Array.isArray(kpiJson.data)) {
            throw new Error(kpiJson.error?.message || "Gagal memuat data dari server.");
          }
          return kpiJson.data as KpiRow[];
        }),
      ]);

      setPositions(posData);

      // Group KPIs by position
      const groups: Record<string, PositionKpiGroup> = {};
      // Posisi berstatus Deleted tidak ditampilkan; KPI-nya tetap tersimpan dan kembali saat posisi dipulihkan.
      for (const pos of posData.filter((position) => position.status_posisi !== "Deleted")) {
        const posKpis = kpiData.filter((k) => k.position_id === pos.id);
        if (posKpis.length > 0) {
          const totalWeight = posKpis.reduce((s: number, k: KpiRow) => s + getKpiWeight(k), 0);
          groups[pos.id] = {
            position_id: pos.id,
            positionName: pos.nama_posisi || pos.name || "",
            department: pos.departemen || pos.department || "",
            kpis: posKpis,
            totalWeight,
            updated_at: getLatestUpdatedAt(posKpis),
            positionStatus: pos.status_posisi,
          };
        }
      }
      setKpiGroups(Object.values(groups));
      setLoadError(false);
    } catch {
      setLoadError(true);
      showNotification(t("Gagal memuat data dari server."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchAll(); }, []);
  // Pembersih draft: hapus draft Multi-Step Form KPI yang lebih tua dari 7 hari.
  useEffect(() => { purgeExpiredKpiDrafts(); }, []);

  const filteredGroups = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return kpiGroups.filter((group) => {
      const matchesDepartment = selectedDepartment === "ALL" || sameDepartment(group.department, selectedDepartment);
      const searchableValues = [
        group.positionName,
        group.department,
        ...group.kpis.flatMap((kpi) => [getKpiName(kpi), getKpiTarget(kpi), String(getKpiWeight(kpi))]),
      ];
      const matchesSearch = !query || searchableValues.some((value) => value.toLowerCase().includes(query));
      return matchesDepartment && matchesSearch;
    });
  }, [kpiGroups, searchQuery, selectedDepartment]);

  // true hanya bila tersimpan; modal tetap terbuka dan draft tidak dihapus bila gagal.
  const handleSaveKpi = async (posId: string, kpis: KpiRow[], expectedUpdatedAt?: string): Promise<boolean> => {
    const duplicateRowIndex = findDuplicateKpiNameIndex(kpis);
    if (duplicateRowIndex !== -1) {
      showNotification(t("Nama KPI pada baris {row} sudah digunakan. Gunakan nama yang berbeda.", { row: duplicateRowIndex + 1 }));
      return false;
    }

    const invalidRow = kpis.findIndex((kpi) =>
      !getKpiName(kpi).trim() || !isValidKpiTarget(getKpiTarget(kpi)) ||
      !Number.isFinite(getKpiWeight(kpi)) || getKpiWeight(kpi) <= 0 || getKpiWeight(kpi) > 100
    );
    if (invalidRow !== -1) {
      showNotification(t("Lengkapi nama, target (angka 1–100), dan bobot KPI pada baris {row}.", { row: invalidRow + 1 }));
      return false;
    }

    const totalWeight = kpis.reduce((sum, kpi) => sum + getKpiWeight(kpi), 0);
    if (totalWeight !== 100) {
      showNotification(t("Total bobot KPI harus 100%. Saat ini {total}%.", { total: totalWeight }));
      return false;
    }

    try {
      // Satu permintaan: server membandingkan dengan KPI lama, menyimpan perubahan, dan mencatat log.
      const res = await fetch(`/api/d1/kpi/position/${posId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kpis: kpis.map((k) => ({
            kpi_name: getKpiName(k).trim(),
            kpi_target: getKpiTarget(k).trim(),
            kpi_weight: getKpiWeight(k),
          })),
          // Versi data yang sedang diedit; server membalas 409 bila KPI posisi ini sudah diubah orang lain.
          ...(expectedUpdatedAt ? { expected_updated_at: expectedUpdatedAt } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        showNotification(`Error: ${t(json.error?.message || "Gagal menyimpan KPI.")}`);
        return false;
      }

      await fetchAll();
      setIsModalOpen(false);
      setEditPositionId(null);

      const posName = positions.find((p) => p.id === posId)?.nama_posisi || positions.find((p) => p.id === posId)?.name || posId;
      showNotification(
        json.warning
          ? t(json.warning)
          : json.data?.changes === 0
            ? t('Tidak ada perubahan KPI untuk "{name}".', { name: posName })
            : t('Definisi KPI untuk "{name}" berhasil disimpan.', { name: posName })
      );
      return true;
    } catch {
      showNotification(t("Gagal menyimpan KPI."));
      return false;
    }
  };

  const handleDeleteKpiGroup = async (deleteGroup: PositionKpiGroup) => {
    try {
      const res = await fetch(`/api/d1/kpi/position/${deleteGroup.position_id}`, { method: "DELETE" });
      const json = await res.json();
      await fetchAll();
      if (!res.ok || !json.success) {
        showNotification(`Error: ${t(json.error?.message || "Gagal menghapus definisi KPI.")}`);
        return;
      }
      showNotification(json.warning ? t(json.warning) : t('Definisi KPI untuk "{name}" dinonaktifkan.', { name: deleteGroup.positionName }));
    } catch {
      showNotification(t("Gagal menghapus definisi KPI."));
    }
  };

  const askDeleteKpiGroup = (group: PositionKpiGroup) =>
    confirmDelete({
      title: t("Hapus definisi KPI?"),
      text: t('Semua definisi KPI untuk posisi "{name}" akan dinonaktifkan. Data tidak dihapus permanen dan tercatat di riwayat; KPI dengan nama yang sama aktif kembali bila disimpan ulang.', { name: group.positionName }),
      confirmText: t("Ya, nonaktifkan"),
      onConfirm: () => handleDeleteKpiGroup(group),
    });

  // Muat pertama: tampilkan skeleton satu halaman penuh (bukan hanya tabel/kartu).
  if (loading && kpiGroups.length === 0) return <KpiPageSkeleton />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-[#d9e2fc] pb-5 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#121b2e]">
            {t("Definisi KPI & Total Bobot")}
          </h1>
          {/* <p className="mt-1 text-sm text-[#4d5f81]">
            Susun indikator kinerja utama per posisi dengan validasi real-time bobot 100%.
          </p> */}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setIsExportOpen(true)}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#becabd]/80 bg-white px-4 py-2.5 text-xs font-semibold text-[#121b2e] shadow-sm transition hover:bg-[#f7f8ff] hover:border-[#1e3765]/40"
          >
            <Download size={15} className="text-[#1e3765]" />
            {t("Download")}
          </button>
          {viewRole === "manager" ? (
            <button
              onClick={() => { setEditPositionId(null); setIsModalOpen(true); }}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#1d4ed8]"
            >
              <Plus size={16} /> {t("Atur / Tambah Definisi KPI")}
            </button>
          ) : (
            <span className="rounded-lg bg-[#f1f3ff] px-3 py-2 text-xs font-semibold text-[#4d5f81]">
              👁️ {t("Mode Baca Saja")}
            </span>
          )}
        </div>
      </div>

      {/* Department Filter */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#becabd]/45 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 text-xs font-bold text-[#1e3765]">
          <BarChart3 size={16} className="text-[#069494]" />
          <span>{t("Filter Departemen:")}</span>
        </div>
        <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative w-full min-w-0 sm:w-80">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#4d5f81]/70" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t("Cari posisi, indikator KPI, atau target...")}
              aria-label={t("Cari definisi KPI")}
              className="w-full rounded-lg border border-[#becabd]/60 bg-white py-2 pl-9 pr-9 text-xs outline-none focus:border-[#069494]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label={t("Hapus pencarian")}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-[#4d5f81] hover:bg-[#f1f3ff]"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <select
            value={selectedDepartment}
            onChange={(e) => setSelectedDepartment(e.target.value)}
            aria-label={t("Filter departemen")}
            title={selectedDepartment === "ALL" ? t("Semua Departemen") : selectedDepartment}
            className="w-full min-w-0 max-w-full truncate rounded-lg border border-[#becabd]/60 bg-[#f7f8ff] px-3 py-2 text-xs font-semibold text-[#1e3765] outline-none sm:w-56 sm:shrink-0"
          >
            <option value="ALL">{t("Semua Departemen")}</option>
            {DEPARTMENTS.map((dept) => (
              <option key={dept} value={dept} title={dept}>{shortLabel(dept)}</option>
            ))}
          </select>
        </div>
      </div>

      {/* KPI Cards */}
      {loading ? (
        <CardGridSkeleton count={6} label="Memuat data KPI..." />
      ) : filteredGroups.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 py-16 text-sm text-[#4d5f81] rounded-xl border border-[#becabd]/45 bg-white">
          <Award size={32} className="text-[#becabd]" />
          <p>
            {loadError && kpiGroups.length === 0
              ? t("Gagal memuat data dari server.")
              : searchQuery.trim() || selectedDepartment !== "ALL"
                ? t("Tidak ada definisi KPI yang cocok dengan pencarian atau filter.")
                : t('Belum ada definisi KPI. Klik "Atur / Tambah Definisi KPI" untuk memulai.')}
          </p>
          {loadError && kpiGroups.length === 0 && (
            <button
              type="button"
              onClick={() => fetchAll()}
              className="mt-1 rounded-lg border border-[#becabd]/80 bg-white px-4 py-2 text-xs font-semibold text-[#1e3765] hover:bg-[#f7f8ff]"
            >
              {t("Muat Ulang")}
            </button>
          )}
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filteredGroups.map((item) => (
            <div
              key={item.position_id}
              className="flex min-w-0 flex-col justify-between rounded-xl border border-[#becabd]/45 bg-white p-5 shadow-sm transition hover:border-[#069494]/50"
            >
              <div className="min-w-0">
                <div className="flex items-start justify-between gap-2 border-b border-[#becabd]/35 pb-3">
                  {/* min-w-0 + wrap/truncate: nama posisi/departemen yang panjang tidak mendorong ikon keluar kartu */}
                  <div className="min-w-0 flex-1">
                    <h3 className="text-base font-bold text-[#121b2e] [overflow-wrap:anywhere]">{item.positionName}</h3>
                    <p className="truncate text-[11px] text-[#4d5f81]" title={item.department}>{item.department}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                  <button
                    onClick={() => setHistoryGroup(item)}
                    className="rounded p-1 text-[#1e3765] hover:bg-[#f1f3ff]"
                    title={t("Riwayat Perubahan KPI")}
                    aria-label={t("Riwayat Perubahan KPI")}
                  >
                    <History size={17} />
                  </button>
                  {viewRole === "manager" && (
                    <>
                    <button
                      onClick={() => { setEditPositionId(item.position_id); setIsModalOpen(true); }}
                      disabled={item.positionStatus !== "Active"}
                      className="rounded p-1 text-[#069494] hover:bg-[#eaf7f0] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
                      title={item.positionStatus !== "Active" ? t("Posisi {status}: aktifkan posisi terlebih dahulu untuk mengubah KPI.", { status: item.positionStatus || "-" }) : t("Edit KPI Posisi Ini")}
                    >
                      <Pencil size={16} />
                    </button>
                    {canDelete && (
                    <button
                      onClick={() => askDeleteKpiGroup(item)}
                      className="rounded p-1 text-[#4d5f81] hover:bg-[#fff1f2] hover:text-[#d64545]"
                      title={t("Hapus Definisi KPI Posisi Ini")}
                    >
                      <Trash2 size={17} />
                    </button>
                    )}
                    </>
                  )}
                  </div>
                </div>

                {/* Weight Progress */}
                <div className="my-4">
                  <div className="flex justify-between text-xs font-bold mb-1">
                    <span className="text-[#4d5f81]">{t("Total Bobot KPI:")}</span>
                    <span className={item.totalWeight === 100 ? "text-[#16834b]" : "text-[#d64545]"}>
                      {item.totalWeight}% {item.totalWeight === 100 ? t("(Sesuai)") : t("(Perlu Penyesuaian)")}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#f1f3ff] overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        item.totalWeight === 100 ? "bg-[#16834b]" : item.totalWeight > 100 ? "bg-[#d64545]" : "bg-[#b7791f]"
                      }`}
                      style={{ width: `${Math.min(item.totalWeight, 100)}%` }}
                    />
                  </div>
                </div>

                <div className="mb-4 rounded-lg border border-[#becabd]/35 bg-[#f7f8ff] px-3 py-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#4d5f81]">
                    {t("Target KPI Posisi (tertimbang)")}
                  </p>
                  <p className="mt-1 text-xs font-semibold text-[#1e3765]">
                    {getWeightedKpiTarget(item.kpis)?.toLocaleString(locale) ??
                      (item.kpis.length === 0 ? t("Belum ada target KPI") : t("Target belum valid"))}
                  </p>
                </div>

                {/* KPI List */}
                <div className="space-y-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#4d5f81]">
                    {t("Indikator Kinerja ({count})", { count: item.kpis.length })}
                  </p>
                  {item.kpis.map((kpi, i) => (
                    <div
                      key={kpi.id || i}
                      className="flex items-center justify-between rounded-lg bg-[#f7f8ff] p-2.5 text-xs border border-[#becabd]/30"
                    >
                      <div className="min-w-0 pr-2">
                        <p className="font-semibold text-[#121b2e] [overflow-wrap:anywhere]">{getKpiName(kpi)}</p>
                        <p className="text-[10px] text-[#4d5f81]">
                          {t("Target:")} <b className="text-[#1e3765]">{getKpiTarget(kpi)}</b>
                        </p>
                      </div>
                      <span className="shrink-0 rounded bg-[#1e3765] px-2 py-1 text-[11px] font-bold text-white">
                        {getKpiWeight(kpi)}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {historyGroup && (
        <KpiHistoryModal group={historyGroup} onClose={() => setHistoryGroup(null)} />
      )}
      {isModalOpen && (
        <MultiStepKpiModal
          positions={positions.filter(canHaveKpi)}
          editPositionId={editPositionId}
          existingGroups={kpiGroups}
          onClose={() => { setIsModalOpen(false); setEditPositionId(null); }}
          onSave={handleSaveKpi}
        />
      )}

      {/* Export / Download Modal */}
      {isExportOpen && (
        <ExportKpiModal
          allGroups={kpiGroups}
          filteredGroups={filteredGroups}
          selectedDepartment={selectedDepartment}
          onClose={() => setIsExportOpen(false)}
          onSuccessToast={showNotification}
        />
      )}
    </div>
  );
}

function MultiStepKpiModal({
  positions,
  editPositionId,
  existingGroups,
  onClose,
  onSave,
}: {
  positions: PositionOption[];
  editPositionId: string | null;
  existingGroups: PositionKpiGroup[];
  onClose: () => void;
  onSave: (posId: string, kpis: KpiRow[], expectedUpdatedAt?: string) => Promise<boolean>;
}) {
  const { t, locale } = useLanguage();
  const [step, setStep] = useState<1 | 2>(editPositionId ? 2 : 1);
  // Tambah baru: belum ada posisi terpilih (user memilih sendiri). Edit: langsung posisi yang diedit.
  const [positionId, setPositionId] = useState(editPositionId || "");
  const selectedPosition = positions.find((p) => p.id === positionId);
  const selectedIsNonKpi = isNonKpiPosition(selectedPosition?.nama_posisi || selectedPosition?.name, selectedPosition?.level_jabatan);
  const [isSaving, setIsSaving] = useState(false);
  const [autoSaveNotice, setAutoSaveNotice] = useState<string>("");
  // Esc/fokus/scroll-lock; Esc diabaikan selama penyimpanan berjalan. Dipanggil sebelum efek pemulihan draft
  // supaya fokus awal modal tidak merebut fokus dari popup konfirmasi SweetAlert.
  const dialogRef = useDialogA11y<HTMLDivElement>(onClose, !isSaving);

  const existing = existingGroups.find((g) => g.position_id === positionId);
  const selectedPos = positions.find((p) => p.id === positionId);
  const posName = selectedPos?.nama_posisi || selectedPos?.name || positionId;
  const posDepart = selectedPos?.departemen || selectedPos?.department || "";

  const [kpis, setKpis] = useState<KpiRow[]>(
    existing?.kpis || [
      { id: `k-${Date.now()}-1`, kpi_name: "", kpi_target: String(KPI_DEFAULT_TARGET), kpi_weight: 50 },
      { id: `k-${Date.now()}-2`, kpi_name: "", kpi_target: String(KPI_DEFAULT_TARGET), kpi_weight: 50 },
    ]
  );
  const [weightInputs, setWeightInputs] = useState<Record<string, string>>({});

  const totalWeight = useMemo(() => kpis.reduce((s, k) => s + getKpiWeight(k), 0), [kpis]);
  const hasCompleteKpiDetails = kpis.length > 0 && kpis.every((k) => getKpiName(k).trim() && isValidKpiTarget(getKpiTarget(k)));
  const duplicateKpiRowIndex = findDuplicateKpiNameIndex(kpis);
  const hasUniqueKpiNames = duplicateKpiRowIndex === -1;
  const hasValidWeights = totalWeight === 100 && kpis.every((k) => getKpiWeight(k) > 0);
  const isValid = hasCompleteKpiDetails && hasUniqueKpiNames && hasValidWeights && !selectedIsNonKpi;

  // Draft otomatis (utils/kpiDraft.ts): disimpan 300ms setelah perubahan (< 500ms), per posisi,
  // hanya nama/target/bobot. Bila isi sama dengan data tersimpan, draft dihapus.
  const baselineRows = useMemo(
    () => JSON.stringify(toDraftRows(existingGroups.find((g) => g.position_id === positionId)?.kpis || [])),
    [existingGroups, positionId]
  );
  useEffect(() => {
    if (!positionId) return;
    const timer = setTimeout(() => {
      const rows = toDraftRows(kpis);
      const isDirty = JSON.stringify(rows) !== baselineRows && rows.some((row) => row.kpi_name.trim());
      if (!isDirty) {
        clearKpiDraft(positionId);
        return;
      }
      if (saveKpiDraft(positionId, rows)) {
        setAutoSaveNotice(t("Draft tersimpan otomatis pukul {time}", { time: new Date().toLocaleTimeString(locale) }));
      }
    }, KPI_DRAFT_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [positionId, kpis, baselineRows, t, locale]);

  // Tawarkan pemulihan draft (sekali per posisi) bila ada draft < 7 hari yang berbeda dari data tersimpan.
  const offeredDraftFor = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!positionId || offeredDraftFor.current.has(positionId)) return;
    offeredDraftFor.current.add(positionId);
    const draft = loadKpiDraft(positionId);
    if (!draft || JSON.stringify(draft.kpis) === baselineRows) return;
    void confirmAction({
      title: t("Pulihkan draft KPI?"),
      text: t("Ada draft yang belum disimpan untuk posisi ini ({date}, {count} indikator).", {
        date: new Date(draft.savedAt).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" }),
        count: draft.kpis.length,
      }),
      confirmText: t("Ya, pulihkan"),
      cancelText: t("Abaikan"),
    }).then((restore) => {
      if (restore) {
        setKpis(draft.kpis.map((row, index) => ({ ...row, id: `draft-${Date.now()}-${index}` })));
        setStep(2);
      } else {
        clearKpiDraft(positionId);
      }
    });
  }, [positionId, baselineRows, t, locale]);

  const handlePositionChange = (id: string) => {
    setPositionId(id);
    const ex = existingGroups.find((g) => g.position_id === id);
    if (ex) setKpis(ex.kpis);
    else setKpis([{ id: `k-${Date.now()}`, kpi_name: "", kpi_target: String(KPI_DEFAULT_TARGET), kpi_weight: 100 }]);
  };

  const addRow = () => setKpis((prev) => {
    const currentTotal = prev.reduce((sum, kpi) => sum + getKpiWeight(kpi), 0);
    const remainingWeight = Math.max(0, 100 - currentTotal);
    let newWeight = remainingWeight;
    let nextKpis = prev;

    if (newWeight === 0) {
      const largestKpi = prev.reduce((largest, kpi) =>
        getKpiWeight(kpi) > getKpiWeight(largest) ? kpi : largest
      );
      newWeight = Math.min(10, Math.max(0, getKpiWeight(largestKpi) - 1));
      if (newWeight === 0) return prev;
      nextKpis = prev.map((kpi) => kpi.id === largestKpi.id
        ? { ...kpi, kpi_weight: getKpiWeight(kpi) - newWeight }
        : kpi
      );
    }

    return [...nextKpis, { id: `k-${Date.now()}`, kpi_name: "", kpi_target: String(KPI_DEFAULT_TARGET), kpi_weight: newWeight }];
  });
  const removeRow = (id: string) => { if (kpis.length > 1) setKpis(kpis.filter((k) => k.id !== id)); };
  const updateRow = (id: string, field: string, value: string | number) => {
    setKpis((prev) => {
      if (field !== "kpi_weight") {
        return prev.map((k) => k.id === id ? { ...k, [field]: value } : k);
      }

      const otherWeights = prev
        .filter((k) => k.id !== id)
        .reduce((sum, kpi) => sum + getKpiWeight(kpi), 0);
      const maxWeight = Math.max(0, 100 - otherWeights);
      const requestedWeight = Number(value);
      const adjustedWeight = Number.isFinite(requestedWeight) && maxWeight >= 1
        ? Math.min(Math.max(requestedWeight, 1), maxWeight)
        : 0;

      return prev.map((k) => k.id === id ? { ...k, kpi_weight: adjustedWeight } : k);
    });
  };

  const handleSave = async () => {
    const normalizedKpis = kpis.map((kpi) => ({
      ...kpi,
      kpi_weight: Math.min(getKpiWeight(kpi), 100),
    }));
    setKpis(normalizedKpis);

    const normalizedTotal = normalizedKpis.reduce((sum, kpi) => sum + getKpiWeight(kpi), 0);
    const normalizedWeightsValid = normalizedTotal === 100 && normalizedKpis.every((kpi) => getKpiWeight(kpi) > 0);
    if (!hasCompleteKpiDetails || !normalizedWeightsValid || selectedIsNonKpi) return;

    setIsSaving(true);
    // Draft hanya dihapus bila simpan berhasil; bila gagal, modal tetap terbuka dan draft tetap ada.
    const saved = await onSave(positionId, normalizedKpis, existing?.updated_at);
    if (saved) clearKpiDraft(positionId);
    setIsSaving(false);
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-[#0f2342]/45 p-4 overflow-y-auto">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="kpi-form-modal-title"
        className="w-full max-w-2xl rounded-xl bg-white shadow-2xl overflow-hidden text-xs"
      >
        <div className="flex items-center justify-between border-b border-[#d9e2fc] px-6 py-4 bg-[#0f2342] text-white">
          <div>
            <h2 id="kpi-form-modal-title" className="text-base font-bold">{t("Multi-step Form Definisi KPI")} </h2>
            <p className="text-[11px] text-[#d9e2fc]/80">
              {t("Step {step} dari 2", { step })} - {step === 1 ? t("Pilih Posisi Jabatan") : t("Definisi Indikator & Bobot")}
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded p-1 text-[#d9e2fc] hover:bg-white/10" aria-label={t("Tutup")}>
            <X size={18} />
          </button>
        </div>

        {autoSaveNotice && (
          <div className="bg-[#edf6ff] border-b border-[#b9d6ff] px-6 py-2 text-[11px] font-semibold text-[#1971c2] flex items-center gap-1.5">
            <Clock size={13} /> {autoSaveNotice}
          </div>
        )}

        <div className="p-6 space-y-6">
          {/* Step Indicator */}
          <div className="flex items-center gap-2">
            <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full font-bold ${step === 1 ? "bg-[#2563EB] text-white" : "bg-[#eaf1fd] text-[#2563EB]"}`}>
              <span>1</span> {t("Pilih Posisi")}
            </div>
            <ChevronRight size={14} className="text-[#4d5f81]" />
            <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full font-bold ${step === 2 ? "bg-[#2563EB] text-white" : "bg-[#f1f3ff] text-[#4d5f81]"}`}>
              <span>2</span> {t("Tambah Row KPI & Validasi 100%")}
            </div>
          </div>

          {step === 1 && (
            <div className="space-y-4">
              <div>
                <label htmlFor="kpi-position-picker" className="block font-bold text-[#3f4940] mb-1">{t("Pilih Posisi Jabatan:")}</label>
                {/* Bisa diketik: cari nama posisi atau departemen, lalu pilih dengan klik / panah + Enter. */}
                <SearchableSelect
                  id="kpi-position-picker"
                  value={positionId}
                  onChange={handlePositionChange}
                  placeholder={t("Pilih posisi pekerjaan...")}
                  emptyText={t("Tidak ada posisi yang cocok.")}
                  options={positions.map((pos) => ({
                    value: pos.id,
                    label: pos.nama_posisi || pos.name || pos.id,
                    hint: pos.departemen || pos.department || undefined,
                  }))}
                />
              </div>
              {selectedIsNonKpi && (
                <p className="rounded-lg border border-[#fde68a] bg-[#fffbeb] px-3 py-2 text-[11px] font-semibold text-[#a16207]">
                  {t("Posisi ini tidak boleh memiliki KPI. KPI lama hanya bisa dinonaktifkan.")}
                </p>
              )}
              <div className="rounded-lg bg-[#f7f8ff] p-4 border border-[#becabd]/35 space-y-2">
                <p className="font-bold text-[#1e3765]">{t("Detail Posisi Terpilih:")}</p>
                {selectedPos ? (
                  <>
                    <p>{t("Nama Posisi:")} <b className="text-[#121b2e]">{posName}</b></p>
                    <p>{t("Departemen:")} <b className="text-[#121b2e]">{posDepart}</b></p>
                  </>
                ) : (
                  <p className="text-[#4d5f81]">{t("Belum ada posisi yang dipilih. Pilih posisi di atas untuk melanjutkan.")}</p>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-4 border-t border-[#d9e2fc]">
                <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 font-bold text-[#4d5f81] hover:bg-[#f1f3ff]">{t("Batal")}</button>
                <button type="button" onClick={() => setStep(2)} disabled={!positionId || selectedIsNonKpi} className="rounded-lg bg-[#2563EB] px-4 py-2 font-bold text-white hover:bg-[#1d4ed8] disabled:cursor-not-allowed disabled:opacity-50">
                  {t("Lanjut ke Step 2")}
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div className="flex justify-between items-center">
                <p className="font-bold text-[#121b2e]">{t("Daftar Indikator Kinerja untuk {name}:", { name: posName })}</p>
                <button onClick={addRow} className="inline-flex items-center gap-1 text-xs font-bold text-[#2563EB] hover:underline">
                  <Plus size={14} /> {t("Tambah Row KPI")}
                </button>
              </div>

              <div className="space-y-3 max-h-[300px] overflow-y-auto pr-1">
                {kpis.map((row, idx) => (
                  <div
                    key={row.id || idx}
                    className="grid grid-cols-[minmax(0,1fr)_140px_90px_32px] gap-2 items-center bg-[#f7f8ff] p-2.5 rounded-lg border border-[#becabd]/35"
                  >
                    <input
                      type="text"
                      value={getKpiName(row)}
                      onChange={(e) => updateRow(row.id!, "kpi_name", e.target.value)}
                      placeholder={t("Nama KPI #{number}...", { number: idx + 1 })}
                      className="w-full rounded border border-[#becabd]/60 bg-white px-2.5 py-1.5 outline-none focus:border-[#069494]"
                    />
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={getKpiTarget(row)}
                      onChange={(e) => {
                        const value = e.currentTarget.value;
                        if (value === "" || (/^\d{1,3}$/.test(value) && Number(value) <= 100)) {
                          updateRow(row.id!, "kpi_target", value);
                        }
                      }}
                      placeholder={t("Target 1–100, standar 85")}
                      className="w-full rounded border border-[#becabd]/60 bg-white px-2.5 py-1.5 outline-none focus:border-[#069494]"
                    />
                    <div className="relative">
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        aria-label={t("Bobot KPI (%)")}
                        value={weightInputs[row.id!] ?? getKpiWeight(row)}
                        onChange={(e) => {
                          // Hanya angka; nilai di atas sisa bobot langsung dipotong ke sisa itu (mis. sisa 20, ketik 1888 -> 20).
                          const digits = e.currentTarget.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
                          if (digits === "") {
                            setWeightInputs((prev) => ({ ...prev, [row.id!]: "" }));
                            return;
                          }
                          const maxForRow = Math.max(0, 100 - (totalWeight - getKpiWeight(row)));
                          const clamped = Math.min(Number(digits), maxForRow);
                          setWeightInputs((prev) => ({ ...prev, [row.id!]: String(clamped) }));
                          updateRow(row.id!, "kpi_weight", clamped);
                        }}
                        onBlur={(e) => {
                          const value = e.currentTarget.value;
                          if (value !== "") {
                            updateRow(row.id!, "kpi_weight", Number(value.replace(/^0+(?=\d)/, "")));
                          }
                          setWeightInputs((prev) => {
                            const next = { ...prev };
                            delete next[row.id!];
                            return next;
                          });
                        }}
                        className="w-full rounded border border-[#becabd]/60 bg-white px-2 py-1.5 pr-5 text-right font-bold outline-none focus:border-[#069494]"
                      />
                      <span className="absolute right-1.5 top-1.5 text-[10px] text-[#4d5f81]">%</span>
                    </div>
                    <button
                      onClick={() => removeRow(row.id!)}
                      disabled={kpis.length <= 1}
                      className="text-[#4d5f81] hover:text-[#d64545] disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
              </div>

              {/* Weight Validation */}
              <div className={`p-4 rounded-xl border flex items-center justify-between ${
                duplicateKpiRowIndex !== -1 || totalWeight > 100 ? "bg-[#fff1f2] border-[#fecaca] text-[#d64545]"
                : isValid ? "bg-[#eaf7f0] border-[#bbf0d2] text-[#16834b]"
                : "bg-[#fef9c3] border-[#fde68a] text-[#b7791f]"
              }`}>
                <div className="flex items-center gap-2">
                  <AlertCircle size={18} />
                  <div>
                    <p className="font-bold">{t("Total Bobot Saat Ini: {total}%", { total: totalWeight })}</p>
                    <p className="text-[11px]">
                      {duplicateKpiRowIndex !== -1 ? t("Nama KPI pada baris {row} duplikat. Gunakan nama yang berbeda.", { row: duplicateKpiRowIndex + 1 })
                        : !hasCompleteKpiDetails ? t("Isi nama KPI dan target angka 1–100 (standar 85) pada setiap baris untuk mengaktifkan tombol simpan.")
                        : isValid ? t("Valid! Data KPI lengkap dan total bobot sudah pas 100%.")
                        : totalWeight > 100 ? t("Kelebihan {amount}%. Kurangi bobot KPI.", { amount: totalWeight - 100 })
                        : totalWeight < 100 ? t("Kurang {amount}%. Tambahkan bobot KPI hingga 100%.", { amount: 100 - totalWeight })
                        : t("Setiap KPI harus memiliki bobot lebih dari 0%.")}
                    </p>
                  </div>
                </div>
                <span className="text-xl font-bold">{totalWeight} / 100%</span>
              </div>

              <div className="flex justify-between items-center pt-4 border-t border-[#d9e2fc]">
                <button type="button" onClick={() => setStep(1)} className="rounded-lg px-3 py-2 font-bold text-[#4d5f81] hover:bg-[#f1f3ff]">
                  &larr; {t("Kembali ke Step 1")}
                </button>
                <div className="flex gap-2">
                  <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 font-bold text-[#4d5f81] hover:bg-[#f1f3ff]">{t("Batal")}</button>
                  <button
                    type="button"
                    disabled={(!hasUniqueKpiNames || (!isValid && !kpis.some((kpi) => getKpiWeight(kpi) > 100))) || isSaving}
                    onClick={handleSave}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 font-bold text-white hover:bg-[#1d4ed8] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                    {t("Simpan Definisi KPI")}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const KPI_LOG_ACTION_LABEL: Record<KpiLogItem["action"], { label: string; className: string }> = {
  create: { label: "Ditambah", className: "border-[#bbf0d2] bg-[#eaf7f0] text-[#16834b]" },
  update: { label: "Diubah", className: "border-[#b9d6ff] bg-[#edf6ff] text-[#1971c2]" },
  delete: { label: "Dinonaktifkan", className: "border-[#fecaca] bg-[#fff1f2] text-[#d64545]" },
  restore: { label: "Diaktifkan lagi", className: "border-[#99f6e4] bg-[#e6fffa] text-[#069494]" },
};

function describeKpi(value: KpiLogItem["old_value"], t: (text: string, vars?: TranslateVars) => string) {
  if (!value) return "—";
  return t("{name} · target {target} · bobot {weight}%", { name: value.kpi_name, target: value.kpi_target, weight: value.kpi_weight });
}

function KpiHistoryModal({ group, onClose }: { group: PositionKpiGroup; onClose: () => void }) {
  const { t, locale } = useLanguage();
  const [logs, setLogs] = useState<KpiLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch(`/api/d1/kpi/logs?position_id=${group.position_id}`)
      .then(async (res) => {
        const json = await res.json();
        if (!active) return;
        if (!res.ok || !json.success) throw new Error(json.error?.message || "Gagal memuat riwayat KPI.");
        setLogs(json.data);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Gagal memuat riwayat KPI.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [group.position_id]);

  const dialogRef = useDialogA11y<HTMLDivElement>(onClose);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-[#0f2342]/45 p-4 overflow-y-auto">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="kpi-history-modal-title"
        className="w-full max-w-2xl overflow-hidden rounded-xl bg-white text-xs shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#d9e2fc] bg-[#0f2342] px-6 py-4 text-white">
          <div>
            <h2 id="kpi-history-modal-title" className="text-base font-bold">{t("Riwayat Perubahan KPI")}</h2>
            <p className="text-[11px] text-[#d9e2fc]/80">{group.positionName} · {group.department}</p>
          </div>
          <button type="button" onClick={onClose} className="rounded p-1 text-[#d9e2fc] hover:bg-white/10" aria-label={t("Tutup")}>
            <X size={18} />
          </button>
        </div>
        <div className="max-h-[60vh] overflow-y-auto p-6">
          {loading ? (
            <ListSkeleton rows={5} label="Memuat riwayat..." />
          ) : error ? (
            <div className="flex items-center gap-2 rounded-lg border border-[#fecaca] bg-[#fff1f2] px-4 py-3 font-semibold text-[#d64545]">
              <AlertCircle size={15} /> {t(error)}
            </div>
          ) : logs.length === 0 ? (
            <p className="py-10 text-center text-[#4d5f81]">
              {t("Belum ada perubahan tercatat. Riwayat mulai terekam sejak fitur log diaktifkan.")}
            </p>
          ) : (
            <ol className="space-y-3">
              {logs.map((log) => {
                const action = KPI_LOG_ACTION_LABEL[log.action];
                return (
                  <li key={log.id} className="rounded-lg border border-[#becabd]/40 bg-[#f7f8ff] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${action.className}`}>
                        {t(action.label)}
                      </span>
                      <span className="text-[10px] text-[#4d5f81]">
                        {new Date(log.changed_at).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" })}
                        {" · "}
                        {log.changed_by_name || log.changed_by || t("Tanpa akun login")}
                      </span>
                    </div>
                    {log.action === "update" ? (
                      <div className="mt-2 space-y-0.5 text-[11px]">
                        <p className="text-[#4d5f81]">{t("Sebelum:")} {describeKpi(log.old_value, t)}</p>
                        <p className="font-semibold text-[#121b2e]">{t("Sesudah:")} {describeKpi(log.new_value, t)}</p>
                      </div>
                    ) : (
                      <p className="mt-2 text-[11px] font-semibold text-[#121b2e]">
                        {describeKpi(log.new_value ?? log.old_value, t)}
                      </p>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </div>
        <div className="flex justify-end border-t border-[#d9e2fc] bg-[#f7f8ff] px-6 py-3.5">
          <button onClick={onClose} className="rounded-lg bg-[#1e3765] px-5 py-2 font-bold text-white hover:bg-[#0f2342]">
            {t("Tutup")}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function KpiPage() {
  return (
    <KpiContent />
  );
}
