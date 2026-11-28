"use client";

import { confirmAction, confirmDelete, notifyAuto } from "@/utils/d1Alert";
import { useState, useMemo, useEffect, FormEvent } from "react";
import { Pagination, type PageSize } from "@/components/d1/Pagination";
import {
  usePosisiKompetensiRole,
} from "@/components/posisi-kompetensi/PosisiKompetensiShell";
import {
  Briefcase,
  CheckCircle2,
  Download,
  Edit2,
  Eye,
  Filter,
  Plus,
  Search,
  Trash2,
  X,
  AlertCircle,
  Building2,
  Award,
  Loader2,
  XCircle,
  RotateCcw,
} from "lucide-react";
import ExportPositionsModal from "@/components/posisi-kompetensi/ExportPositionsModal";
import { POSITION_LEVELS, canReportTo } from "@/utils/positionLevel";
import { REQUIREMENT_CATEGORIES, type PositionRequirement, type RequirementCategory } from "@/utils/positionRequirement";
import { useLanguage } from "@/utils/i18n/d1Language";
import { PosisiPageSkeleton } from "@/components/posisi-kompetensi/PageSkeletons";
import { ListSkeleton, NumberSkeleton, TableSkeleton } from "@/components/posisi-kompetensi/Skeleton";
import { fetchAllPositions } from "@/utils/fetchAllPositions";
import { useDialogA11y } from "@/utils/useDialogA11y";

export interface PositionItem {
  id: string;
  nama_posisi?: string;
  name?: string;
  id_departments?: string;
  d1_departments?: { id: string; nama_departemen: string } | null;
  departemen?: string;
  department?: string;
  deskripsi_posisi?: string;
  deskripsi?: string;
  status_posisi?: "Active" | "Inactive" | "Deleted";
  status?: string;
  created_at?: string;
  position_code?: string;
  job_code?: string;
  level_jabatan?: string | null;
  reports_to_position_id?: string | null;
}

interface CertificationRequirement {
  id: string;
  certification_name: string;
  issuing_authority: string | null;
  regulation_reference: string | null;
  is_required: boolean;
  notes: string | null;
  validity_months: number | null;
}

function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
        status === "Active"
          ? "border-[#bbf0d2] bg-[#eaf7f0] text-[#16834b]"
          : status === "Inactive"
            ? "border-[#fecaca] bg-[#fff1f2] text-[#d64545]"
            : "border-[#becabd] bg-[#f1f3ff] text-[#53657b]"
      }`}
    >
      <span className="size-1.5 rounded-full bg-current" />
      {status}
    </span>
  );
}

function getNamaPosisi(pos: PositionItem) {
  return pos.nama_posisi || pos.name || "";
}
function getDepartemen(pos: PositionItem) {
  return pos.departemen || pos.department || "";
}
function getDeskripsi(pos: PositionItem) {
  return pos.deskripsi_posisi || pos.deskripsi || "";
}
function getStatus(pos: PositionItem): "Active" | "Inactive" | "Deleted" {
  return (pos.status_posisi || pos.status || "Active") as "Active" | "Inactive" | "Deleted";
}

function getJobCode(pos: PositionItem) {
  return pos.job_code || "";
}


interface DepartmentItem {
  id: string;
  nama_departemen: string;
}

/** Semua posisi di bawah positionId (langsung maupun tidak langsung, semua status). */
function getDescendantIds(positions: PositionItem[], positionId: string) {
  const descendants = new Set<string>();
  const queue = [positionId];
  while (queue.length > 0) {
    const parentId = queue.shift()!;
    for (const pos of positions) {
      if (pos.reports_to_position_id === parentId && pos.id !== positionId && !descendants.has(pos.id)) {
        descendants.add(pos.id);
        queue.push(pos.id);
      }
    }
  }
  return descendants;
}

// Aksi massal dijalankan bertahap (maks. 4 request sekaligus) agar tidak menabrak batas 100 request/menit.
const BULK_CONCURRENCY = 4;

async function runBulkRequests(ids: string[], request: (id: string) => Promise<Response>) {
  const succeeded: string[] = [];
  const failed: string[] = [];
  let firstError: string | null = null;
  const queue = [...ids];
  const worker = async () => {
    while (queue.length > 0) {
      const id = queue.shift()!;
      try {
        const res = await request(id);
        const json = await res.json().catch(() => null);
        if (res.ok && json?.success) {
          succeeded.push(id);
        } else {
          failed.push(id);
          firstError ??= json?.error?.message || `HTTP ${res.status}`;
        }
      } catch {
        failed.push(id);
        firstError ??= "Tidak dapat terhubung ke server.";
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(BULK_CONCURRENCY, ids.length) }, worker));
  return { succeeded, failed, firstError: firstError as string | null };
}

function PosisiContent() {
  const { viewRole, canDelete } = usePosisiKompetensiRole();
  const { t } = useLanguage();
  const [positions, setPositions] = useState<PositionItem[]>([]);
  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState<PageSize>(10);

  const hasActiveFilters = Boolean(
    search.trim() !== "" || departmentFilter !== "ALL" || statusFilter !== "ALL"
  );
  // Label filter departemen terpilih, dipakai sebagai tooltip karena teks di kotak filter bisa terpotong.
  const departmentFilterLabel =
    departmentFilter === "ALL"
      ? t("Semua Departemen")
      : departments.find((department) => department.id === departmentFilter)?.nama_departemen || t("Semua Departemen");

  const handleResetFilter = () => {
    setSearch("");
    setDepartmentFilter("ALL");
    setStatusFilter("ALL");
    setCurrentPage(1);
  };

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [viewItem, setViewItem] = useState<PositionItem | null>(null);
  const [editItem, setEditItem] = useState<PositionItem | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Notifikasi SweetAlert2 (pesan "Error/Gagal/Sebagian" otomatis merah).
  const showNotification = (msg: string) => {
    notifyAuto(msg);
  };

  const fetchPositions = async () => {
    setLoading(true);
    setError(null);
    // Posisi diambil semua halaman (bukan hanya 100 pertama); departemen terpisah supaya
    // kegagalan memuat departemen tidak mengosongkan daftar posisi.
    const loadDepartments = async () => {
      const res = await fetch("/api/d1/departments");
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || "Gagal memuat data departemen.");
      return (json.data || []) as DepartmentItem[];
    };
    const [positionsResult, departmentsResult] = await Promise.allSettled([
      fetchAllPositions<PositionItem>(),
      loadDepartments(),
    ]);
    // Error buatan kita (pesan server) ditampilkan apa adanya; selain itu (jaringan/JSON rusak) dianggap gagal terhubung.
    const reasonMessage = (reason: unknown) =>
      reason instanceof Error && reason.name === "Error" && reason.message ? reason.message : "Tidak dapat terhubung ke server.";
    if (positionsResult.status === "fulfilled") {
      setPositions(positionsResult.value);
    } else {
      setError(reasonMessage(positionsResult.reason));
    }
    if (departmentsResult.status === "fulfilled") {
      setDepartments(departmentsResult.value);
    } else {
      showNotification(t("Gagal memuat daftar departemen: {message}", { message: t(reasonMessage(departmentsResult.reason)) }));
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchPositions();
    // Hanya dimuat sekali saat halaman dibuka; muat ulang dipicu manual setelah aksi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredPositions = useMemo(() => {
    const statusOrder = { Active: 0, Inactive: 1, Deleted: 2 };
    return positions.filter((pos) => {
      const nama = getNamaPosisi(pos).toLowerCase();
      const kode = getJobCode(pos).toLowerCase();
      const matchSearch =
        !search.trim() ||
        nama.includes(search.toLowerCase()) ||
        kode.includes(search.toLowerCase());

      const matchDept =
        departmentFilter === "ALL" || pos.id_departments === departmentFilter;
      const matchStatus =
        statusFilter === "ALL" || getStatus(pos) === statusFilter;
      return matchSearch && matchDept && matchStatus;
      
    }).sort((a, b) => statusOrder[getStatus(a)] - statusOrder[getStatus(b)]);
  }, [positions, search, departmentFilter, statusFilter]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, departmentFilter, statusFilter]);

  const pageSize = itemsPerPage === "all" ? Math.max(1, filteredPositions.length) : itemsPerPage;
  const totalPages = Math.max(1, Math.ceil(filteredPositions.length / pageSize));
  const page = Math.min(currentPage, totalPages);
  const pagePositions = filteredPositions.slice((page - 1) * pageSize, page * pageSize);

  const allPageSelected =
    pagePositions.length > 0 &&
    pagePositions.every((p) => selectedIds.includes(p.id));
  const somePageSelected =
    pagePositions.some((p) => selectedIds.includes(p.id)) && !allPageSelected;

  const handleToggleSelectAllPage = () => {
    const pageIds = pagePositions.map((p) => p.id);
    if (allPageSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const handleToggleSelectAllFiltered = () => {
    const allFilteredIds = filteredPositions.map((p) => p.id);
    if (selectedIds.length === allFilteredIds.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(allFilteredIds);
    }
  };

  const handleToggleRow = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleCreatePosition = async (body: Record<string, string | undefined>) => {
    try {
      const payload = {
        ...body,
        status_posisi: "Active",
      };

      const res = await fetch("/api/d1/positions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.success) {
        await fetchPositions();
        setIsAddOpen(false);
        showNotification(t('Posisi "{name}" berhasil ditambahkan.', { name: String(body.nama_posisi) }));
      } else {
        showNotification(t("Error: {message}", { message: t(String(json.error?.message)) }));
      }
    } catch {
      showNotification(t("Gagal menambahkan posisi."));
    }
  };

  const handleUpdatePosition = async (id: string, body: Record<string, string | undefined>) => {
    try {
      const res = await fetch(`/api/d1/positions/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (json.success) {
        await fetchPositions();
        setEditItem(null);
        showNotification(t("Posisi berhasil diperbarui."));
      } else {
        showNotification(t("Error: {message}", { message: t(String(json.error?.message)) }));
      }
    } catch {
      showNotification(t("Gagal memperbarui posisi."));
    }
  };

  const handleDeletePosition = async (id: string) => {
    try {
      const target = positions.find((p) => p.id === id);
      const res = await fetch(`/api/d1/positions/${id}`, { method: "DELETE" });
      const json = await res.json();
      if (json.success) {
        await fetchPositions();
        setSelectedIds((prev) => prev.filter((item) => item !== id));
        if (target) {
          showNotification(t('Posisi "{name}" dipindahkan ke Deleted.', { name: getNamaPosisi(target) }));
        }
      } else {
        showNotification(t("Error: {message}", { message: t(String(json.error?.message)) }));
      }
    } catch {
      showNotification(t("Gagal menghapus posisi."));
    }
  };

  const handleRestorePosition = async (id: string) => {
    try {
      const res = await fetch(`/api/d1/positions/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status_posisi: "Active" }),
      });
      const json = await res.json();
      if (json.success) {
        await fetchPositions();
        showNotification(t("Posisi berhasil dipulihkan dengan status Active."));
      } else {
        showNotification(t("Error: {message}", { message: t(String(json.error?.message)) }));
      }
    } catch {
      showNotification(t("Gagal memulihkan posisi."));
    }
  };

  const handleBulkDelete = async () => {
    // Soft delete saja: posisi yang sudah Deleted dilewati, tidak pernah dihapus permanen.
    const idsToDelete = positions
      .filter((position) => selectedIds.includes(position.id) && getStatus(position) !== "Deleted")
      .map((position) => position.id);
    const skippedCount = selectedIds.length - idsToDelete.length;
    const { succeeded, failed, firstError } = await runBulkRequests(idsToDelete, (id) =>
      fetch(`/api/d1/positions/${id}`, { method: "DELETE" })
    );
    // Yang gagal tetap terpilih supaya bisa dicoba lagi; yang berhasil/dilewati dilepas.
    setSelectedIds(failed);
    await fetchPositions();
    const skippedNote =
      skippedCount > 0 ? t("{count} posisi sudah berstatus Deleted (dilewati)", { count: skippedCount }) : "";
    if (failed.length > 0) {
      showNotification(
        [
          succeeded.length === 0
            ? t("Gagal menghapus {count} posisi. Error: {message}", { count: failed.length, message: t(firstError || "Gagal menghapus posisi.") })
            : t("Sebagian posisi gagal dihapus: {success} berhasil, {failed} gagal. Error: {message}", {
                success: succeeded.length,
                failed: failed.length,
                message: t(firstError || "Gagal menghapus posisi."),
              }),
          skippedNote,
        ].filter(Boolean).join("; ")
      );
      return;
    }
    const outcomes = [
      succeeded.length > 0 && t("{count} posisi dipindahkan ke Deleted", { count: succeeded.length }),
      skippedNote,
    ].filter(Boolean);
    showNotification(outcomes.join("; ") || t("Tidak ada posisi yang diproses."));
  };

  const handleBulkUpdateStatus = async (status: "Active" | "Inactive") => {
    // Posisi Deleted dilewati: memulihkan hanya lewat aksi Pulihkan (hak akses Manager).
    const idsToUpdate = positions
      .filter((position) => selectedIds.includes(position.id) && getStatus(position) !== "Deleted")
      .map((position) => position.id);
    const skippedCount = positions.filter(
      (position) => selectedIds.includes(position.id) && getStatus(position) === "Deleted"
    ).length;
    const { succeeded, failed, firstError } = await runBulkRequests(idsToUpdate, (id) =>
      fetch(`/api/d1/positions/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status_posisi: status }),
      })
    );
    setSelectedIds(failed);
    await fetchPositions();
    const skippedNote =
      skippedCount > 0 ? t("{count} posisi Deleted dilewati (pulihkan lewat aksi Pulihkan Posisi)", { count: skippedCount }) : "";
    if (failed.length > 0) {
      showNotification(
        [
          succeeded.length === 0
            ? t("Gagal mengubah status {count} posisi. Error: {message}", { count: failed.length, message: t(firstError || "Gagal memperbarui posisi.") })
            : t("Sebagian status posisi gagal diubah: {success} berhasil, {failed} gagal. Error: {message}", {
                success: succeeded.length,
                failed: failed.length,
                message: t(firstError || "Gagal memperbarui posisi."),
              }),
          skippedNote,
        ].filter(Boolean).join("; ")
      );
      return;
    }
    const outcomes = [
      succeeded.length > 0 &&
        t("Status {count} posisi terpilih berhasil diubah menjadi {status}.", { count: succeeded.length, status }),
      skippedNote,
    ].filter(Boolean);
    showNotification(outcomes.join("; ") || t("Tidak ada posisi yang diproses."));
  };

  // Konfirmasi SweetAlert2 (sebelumnya modal buatan sendiri).
  const namesOf = (ids: string[]) => {
    const names = positions.filter((p) => ids.includes(p.id)).map(getNamaPosisi);
    return names.length > 5 ? t("{names}, dan {count} lainnya", { names: names.slice(0, 5).join(", "), count: names.length - 5 }) : names.join(", ");
  };
  const askDeletePosition = (item: PositionItem) =>
    confirmDelete({
      title: t("Hapus posisi?"),
      text: t('Posisi "{name}" akan dipindahkan ke status Deleted. Data tidak dihapus permanen dan bisa dipulihkan.', { name: getNamaPosisi(item) }),
      confirmText: t("Ya, hapus"),
      onConfirm: () => handleDeletePosition(item.id),
    });
  const askRestorePosition = (item: PositionItem) =>
    confirmAction({
      title: t("Pulihkan posisi?"),
      text: t('Posisi "{name}" akan dikembalikan ke status Active.', { name: getNamaPosisi(item) }),
      confirmText: t("Ya, pulihkan"),
      onConfirm: () => handleRestorePosition(item.id),
    });
  const askBulkDelete = () =>
    confirmDelete({
      title: t("Hapus {count} posisi?", { count: selectedIds.length }),
      text: t("{names} akan dipindahkan ke status Deleted. Posisi yang sudah Deleted dilewati. Data bisa dipulihkan.", { names: namesOf(selectedIds) }),
      confirmText: t("Ya, hapus semua"),
      onConfirm: handleBulkDelete,
    });
  const askBulkStatus = (status: "Active" | "Inactive") =>
    confirmAction({
      title: t("Ubah status menjadi {status}?", { status }),
      text: t("{count} posisi terpilih ({names}) akan diubah menjadi {status}.", { count: selectedIds.length, names: namesOf(selectedIds), status }),
      confirmText: t("Ya, ubah"),
      onConfirm: () => handleBulkUpdateStatus(status),
    });

  const activeCount = positions.filter((p) => getStatus(p) === "Active").length;
  const inactiveCount = positions.filter((p) => getStatus(p) === "Inactive").length;
  const deptSet = new Set(positions.map(getDepartemen).filter(Boolean));

  // Muat pertama: tampilkan skeleton satu halaman penuh (bukan hanya tabel/kartu).
  if (loading && positions.length === 0) return <PosisiPageSkeleton />;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#d9e2fc] pb-5 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#121b2e]">
            {t("Posisi Pekerjaan")}
          </h1>
          <p className="mt-1 text-sm text-[#4d5f81]">
            {t("Kelola data posisi jabatan, struktur departemen, dan tingkat hirarki di PT Andima Transportindo.")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setIsExportOpen(true)}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#becabd]/80 bg-white px-4 py-2.5 text-xs font-semibold text-[#121b2e] shadow-sm transition hover:bg-[#f7f8ff] hover:border-[#1e3765]/40"
          >
            <Download size={15} className="text-[#1e3765]" />
            Download
          </button>
          {viewRole === "manager" ? (
            <button
              onClick={() => setIsAddOpen(true)}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#1d4ed8]"
            >
              <Plus size={16} /> {t("Tambah Posisi Baru")}
            </button>
          ) : (
            <span className="rounded-lg bg-[#f1f3ff] px-3 py-2 text-xs font-semibold text-[#4d5f81]">
              👁️ {t("Mode Baca Saja")}
            </span>
          )}
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#becabd]/45 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#4d5f81]">{t("Total Posisi")}</span>
            <span className="grid size-8 place-items-center rounded-lg bg-[#f1f3ff] text-[#1e3765]">
              <Briefcase size={16} />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#121b2e]">{loading ? <NumberSkeleton /> : positions.length}</p>
        </div>
        <div className="rounded-xl border border-[#becabd]/45 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#4d5f81]">{t("Posisi Aktif")}</span>
            <span className="grid size-8 place-items-center rounded-lg bg-[#eaf7f0] text-[#16834b]">
              <CheckCircle2 size={16} />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#16834b]">{loading ? <NumberSkeleton /> : activeCount}</p>
        </div>
        <div className="rounded-xl border border-[#becabd]/45 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#4d5f81]">{t("Departemen")}</span>
            <span className="grid size-8 place-items-center rounded-lg bg-[#f1f3ff] text-[#069494]">
              <Building2 size={16} />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#121b2e]">{loading ? <NumberSkeleton /> : deptSet.size}</p>
        </div>
        <div className="rounded-xl border border-[#becabd]/45 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#4d5f81]">{t("Posisi Inaktif")}</span>
            <span className="grid size-8 place-items-center rounded-lg bg-[#fff1f2] text-[#d64545]">
              <Award size={16} />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#d64545]">{loading ? <NumberSkeleton /> : inactiveCount}</p>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      {/* Satu baris flex-wrap: pencarian melebar mengisi sisa ruang, filter berlebar tetap; di ponsel semuanya selebar layar. */}
      <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-[#becabd]/45 bg-white p-3.5 shadow-sm">
        {/* Search Input with Dynamic Clear (X) Button */}
        <div className="relative w-full min-w-0 sm:w-auto sm:min-w-[220px] sm:flex-1">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#4d5f81]/70 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCurrentPage(1);
            }}
            placeholder={t("Cari nama atau kode posisi...")}
            className="w-full rounded-lg border border-[#becabd]/60 bg-[#f7f8ff] py-2 pl-9 pr-8 text-xs font-medium text-[#121b2e] outline-none transition focus:border-[#069494] focus:bg-white placeholder:text-[#4d5f81]/70"
          />
          {search.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setCurrentPage(1);
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 flex size-5 items-center justify-center rounded-full text-[#4d5f81] hover:bg-[#d9e2fc] hover:text-[#121b2e] transition"
              title={t("Hapus teks pencarian")}
              aria-label={t("Hapus teks pencarian")}
            >
              <X size={13} />
            </button>
          )}
        </div>

        {/* Filter Dropdowns & Reset Action */}
        {/* Departemen Dropdown */}
        <div className="flex w-full min-w-0 max-w-full items-center gap-1.5 rounded-lg border border-[#becabd]/60 bg-[#f7f8ff] px-3 py-2 text-xs text-[#4d5f81] transition focus-within:border-[#069494] focus-within:bg-white sm:w-56">
          <Filter size={13} className="text-[#4d5f81]/80 shrink-0" />
          <select
            value={departmentFilter}
            onChange={(e) => {
              setDepartmentFilter(e.target.value);
              setCurrentPage(1);
            }}
            title={departmentFilterLabel}
            className="min-w-0 max-w-full flex-1 truncate bg-transparent font-semibold text-[#1e3765] outline-none cursor-pointer"
          >
            <option value="ALL">{t("Semua Departemen")}</option>
            {departments.map((department) => (
              <option key={department.id} value={department.id}>{department.nama_departemen}</option>
            ))}
          </select>
        </div>

        {/* Status Dropdown */}
        <div className="flex w-full min-w-0 max-w-full items-center gap-1.5 rounded-lg border border-[#becabd]/60 bg-[#f7f8ff] px-3 py-2 text-xs text-[#4d5f81] transition focus-within:border-[#069494] focus-within:bg-white sm:w-40">
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setCurrentPage(1);
            }}
            title={statusFilter === "ALL" ? t("Semua Status") : statusFilter}
            className="min-w-0 max-w-full flex-1 truncate bg-transparent font-semibold text-[#1e3765] outline-none cursor-pointer"
          >
            <option value="ALL">{t("Semua Status")}</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
            <option value="Deleted">Deleted</option>
          </select>
        </div>

        {/* Reset Filter Button */}
        <button
          type="button"
          onClick={handleResetFilter}
          disabled={!hasActiveFilters}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold transition ${
            hasActiveFilters
              ? "border-[#d64545]/30 bg-[#fff1f2] text-[#d64545] hover:bg-[#ffe4e6] hover:border-[#d64545]/50 cursor-pointer shadow-sm"
              : "border-[#becabd]/50 bg-[#f7f8ff] text-[#4d5f81]/50 cursor-not-allowed opacity-60"
          }`}
          title={hasActiveFilters ? t("Reset semua filter dan pencarian") : t("Tidak ada filter aktif")}
        >
          <RotateCcw size={13} />
          {t("Reset Filter")}
        </button>
      </div>

      {/* Multi-Select Action Banner */}
      {selectedIds.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#16834b]/30 bg-[#eaf7f0] px-4 py-3 text-xs text-[#121b2e] shadow-sm">
          <div className="flex items-center gap-2 font-medium">
            <span className="flex size-6 items-center justify-center rounded-full bg-[#16834b] text-white font-bold text-[11px]">
              {selectedIds.length}
            </span>
            <span className="font-semibold text-[#121b2e]">{t("posisi terpilih")}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {viewRole === "manager" && (
              <>
                <button
                  type="button"
                  onClick={() => askBulkStatus("Active")}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#16834b] px-3 py-1.5 font-bold text-white shadow-sm transition hover:bg-[#006838]"
                  title={t("Ubah status terpilih menjadi Active")}
                >
                  <CheckCircle2 size={13} />
                  Active Status
                </button>
                <button
                  type="button"
                  onClick={() => askBulkStatus("Inactive")}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#53657b] px-3 py-1.5 font-bold text-white shadow-sm transition hover:bg-[#394960]"
                  title={t("Ubah status terpilih menjadi Inactive")}
                >
                  <XCircle size={13} />
                  Inactive Status
                </button>
                {canDelete && (
                  <button
                    type="button"
                    onClick={askBulkDelete}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#d64545] px-3 py-1.5 font-bold text-white shadow-sm transition hover:bg-[#b91c1c]"
                  >
                    <Trash2 size={13} />
                    {t("Hapus Terpilih ({count})", { count: selectedIds.length })}
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="rounded-lg border border-[#becabd]/60 bg-white px-3 py-1.5 font-semibold text-[#4d5f81] hover:bg-[#f7f8ff]"
            >
              {t("Batalkan Pilihan")}
            </button>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-[#becabd]/45 bg-white shadow-sm">
        {loading ? (
          <TableSkeleton
            bare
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
        ) : error ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-[#d64545]">
            <AlertCircle size={18} /> {t(error)}
          </div>
        ) : (
          <>
          <div className="overflow-x-auto">
            {/* Lebar kolom tetap (table-fixed + colgroup) supaya posisi kolom sama di setiap halaman,
                filter, dan jumlah data; tidak lagi dihitung ulang dari isi baris. */}
            <table className="w-full table-fixed text-left text-xs">
              <colgroup>
                <col className="w-12" />
                {/* Layar lebar (xl): kolom nama dibatasi 480px (cukup untuk nama posisi terpanjang dalam 1 baris)
                    supaya Departemen tidak terdorong jauh ke kanan; sisa ruang diberikan ke Departemen. */}
                <col className="xl:w-[30rem]" />
                <col className="hidden w-1/4 sm:table-column xl:w-auto" />
                <col className="hidden w-[7.5rem] sm:table-column" />
                <col className="w-28 sm:w-32" />
              </colgroup>
              <thead className="border-b border-[#becabd]/35 bg-[#f7f8ff] text-[11px] font-bold uppercase tracking-wider text-[#4d5f81]">
                <tr>
                  <th className="px-4 py-3.5 text-center w-12" title={t("Pilih Semua di Halaman Ini")}>
                    <div className="flex items-center justify-center">
                      <input
                        type="checkbox"
                        checked={allPageSelected}
                        ref={(el) => {
                          if (el) el.indeterminate = somePageSelected;
                        }}
                        onChange={handleToggleSelectAllPage}
                        className="size-4 rounded border-[#becabd] text-[#16834b] focus:ring-[#16834b] cursor-pointer accent-[#16834b]"
                      />
                    </div>
                  </th>
                  <th className="px-3 py-3.5 sm:px-4">{t("Kode / Nama Posisi")}</th>
                  <th className="hidden px-4 py-3.5 sm:table-cell">{t("Departemen")}</th>
                  <th className="hidden px-4 py-3.5 sm:table-cell">Status</th>
                  <th className="px-2 py-3.5 text-center sm:px-4">{t("Aksi")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#becabd]/25">
                {pagePositions.map((item) => {
                  const isSelected = selectedIds.includes(item.id);
                  return (
                    <tr
                      key={item.id}
                      className={`transition ${
                        isSelected ? "bg-[#eaf7f0]/60" : "hover:bg-[#f7f8ff]"
                      }`}
                    >
                      <td className="px-4 py-3.5 text-center">
                        <div className="flex items-center justify-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleToggleRow(item.id)}
                            className="size-4 rounded border-[#becabd] text-[#16834b] focus:ring-[#16834b] cursor-pointer accent-[#16834b]"
                          />
                        </div>
                      </td>
                      <td className="px-3 py-3.5 sm:px-4">
                        <p className="break-words font-bold text-[#121b2e]">{getNamaPosisi(item)}</p>
                        <p className="text-[10px] text-[#4d5f81]">
                          {getJobCode(item)}
                          {item.level_jabatan && <> · <span className="font-semibold text-[#1e3765]">{item.level_jabatan}</span></>}
                        </p>
                        {/* Di HP, departemen dan status ditaruh di bawah nama supaya tabel tidak melebar ke kanan. */}
                        <div className="mt-1.5 space-y-1 sm:hidden">
                          <p className="break-words text-[11px] text-[#3f4940]">{getDepartemen(item)}</p>
                          <StatusBadge status={getStatus(item)} />
                        </div>
                      </td>
                      <td className="hidden truncate px-4 py-3.5 text-[#3f4940] sm:table-cell" title={getDepartemen(item)}>
                        {getDepartemen(item)}
                      </td>
                      <td className="hidden px-4 py-3.5 sm:table-cell">
                        <StatusBadge status={getStatus(item)} />
                      </td>
                      <td className="px-2 py-3.5 text-center sm:px-4">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => setViewItem(item)}
                            className="rounded p-1.5 text-[#4d5f81] transition hover:bg-[#f1f3ff] hover:text-[#1e3765]"
                            title={t("Lihat Detail")}
                          >
                            <Eye size={15} />
                          </button>
                          {viewRole === "manager" && getStatus(item) !== "Deleted" && (
                            <>
                              <button
                                onClick={() => setEditItem(item)}
                                className="rounded p-1.5 text-[#4d5f81] transition hover:bg-[#f1f3ff] hover:text-[#069494]"
                                title={t("Edit Posisi")}
                              >
                                <Edit2 size={15} />
                              </button>
                              {canDelete && (
                                <button
                                  onClick={() => askDeletePosition(item)}
                                  className="rounded p-1.5 text-[#4d5f81] transition hover:bg-[#fff1f2] hover:text-[#d64545]"
                                  title={t("Hapus Posisi")}
                                >
                                  <Trash2 size={15} />
                                </button>
                              )}
                            </>
                          )}
                          {canDelete && getStatus(item) === "Deleted" && (
                            <>
                              <button
                                onClick={() => askRestorePosition(item)}
                                className="rounded p-1.5 text-[#16834b] transition hover:bg-[#eaf7f0]"
                                title={t("Pulihkan Posisi")}
                                aria-label={t("Pulihkan Posisi")}
                              >
                                <RotateCcw size={15} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredPositions.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center text-sm text-[#4d5f81]">
                      {t("Tidak ada data posisi yang sesuai.")}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {filteredPositions.length > 0 && (
            <div className="border-t border-[#becabd]/35 px-4 py-3">
              <Pagination variant="pill" currentPage={page} totalPages={totalPages} onPageChange={setCurrentPage} pageSize={itemsPerPage} pageSizeOptions={[10, 20, 50, 100]} onPageSizeChange={(size) => { setItemsPerPage(size); setCurrentPage(1); }} />
            </div>
          )}
          </>
        )}
      </div>

      {/* Modal: Tambah */}
      {isAddOpen && (
        <PositionFormModal
          title={t("Tambah Posisi Baru")}
          isEdit={false}
          departments={departments}
          positions={positions}
          onClose={() => setIsAddOpen(false)}
          onSubmit={(vals) => handleCreatePosition(vals)}
        />
      )}

      {/* Modal: Edit */}
      {editItem && (
        <PositionFormModal
          title={t("Edit Posisi")}
          isEdit={true}
          departments={departments}
          positions={positions}
          currentId={editItem.id}
          canManageDetails={viewRole === "manager"}
          canDeleteDetails={canDelete}
          initialValues={{
            level_jabatan: editItem.level_jabatan || "",
            reports_to_position_id: editItem.reports_to_position_id || "",
            nama_posisi: getNamaPosisi(editItem),
            id_departments: editItem.id_departments,
            deskripsi: getDeskripsi(editItem),
            status_posisi: getStatus(editItem) === "Inactive" ? "Inactive" : "Active",
            job_code: getJobCode(editItem),
          }}
          onClose={() => setEditItem(null)}
          onSubmit={(vals) => handleUpdatePosition(editItem.id, vals)}
        />
      )}

      {/* Modal: View Detail */}
      {viewItem && (
        <PositionDetailModal
          item={viewItem}
          positions={positions}
          onClose={() => setViewItem(null)}
        />
      )}

      {/* Modal: Export / Download */}
      {isExportOpen && (
        <ExportPositionsModal
          allPositions={positions}
          filteredPositions={filteredPositions}
          onClose={() => setIsExportOpen(false)}
          onSuccessToast={showNotification}
        />
      )}
    </div>
  );
}

function PositionFormModal({
  title,
  isEdit = false,
  initialValues,
  departments,
  positions,
  currentId,
  canManageDetails = false,
  canDeleteDetails = false,
  onClose,
  onSubmit,
}: {
  title: string;
  isEdit?: boolean;
  departments: DepartmentItem[];
  positions: PositionItem[];
  currentId?: string;
  canManageDetails?: boolean;
  canDeleteDetails?: boolean;
  initialValues?: {
    level_jabatan?: string;
    reports_to_position_id?: string;
    nama_posisi?: string;
    id_departments?: string;
    deskripsi?: string;
    job_code?: string;
    status_posisi?: "Active" | "Inactive" | "Deleted";
  };
  onClose: () => void;
  onSubmit: (vals: Record<string, string | undefined>) => void;
}) {
  const { t } = useLanguage();
  const [jobCode] = useState(initialValues?.job_code || "");
  const [namaPosisi, setNamaPosisi] = useState(initialValues?.nama_posisi || "");
  const [departmentId, setDepartmentId] = useState(initialValues?.id_departments || departments[0]?.id || "");
  const [deskripsi, setDeskripsi] = useState(initialValues?.deskripsi || "");
  const [statusPosisi, setStatusPosisi] = useState<"Active" | "Inactive">(
    initialValues?.status_posisi === "Inactive" ? "Inactive" : "Active"
  );
  const [levelJabatan, setLevelJabatan] = useState(initialValues?.level_jabatan || "Officer");
  const [reportsTo, setReportsTo] = useState(initialValues?.reports_to_position_id || "");
  // Kandidat atasan: posisi lain yang tidak Deleted, berlevel lebih tinggi, dan bukan bawahan posisi ini
  // (di kedalaman berapa pun) supaya hierarki tidak melingkar.
  const descendantIds = useMemo(
    () => (currentId ? getDescendantIds(positions, currentId) : new Set<string>()),
    [positions, currentId]
  );
  const managerOptions = positions
    .filter(
      (pos) =>
        pos.id !== currentId &&
        !descendantIds.has(pos.id) &&
        getStatus(pos) !== "Deleted" &&
        canReportTo(levelJabatan, pos.level_jabatan)
    )
    .sort((a, b) => getNamaPosisi(a).localeCompare(getNamaPosisi(b)));
  const reportsToStillValid = !reportsTo || managerOptions.some((pos) => pos.id === reportsTo);
  // Bawahan langsung dihitung dari posisi lain (diatur lewat kolom Atasan di posisi bawahan), jadi hanya ditampilkan.
  const subordinateNames = currentId
    ? positions
        .filter((pos) => pos.reports_to_position_id === currentId && getStatus(pos) !== "Deleted")
        .map(getNamaPosisi)
    : [];
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<{ nama_posisi?: string; deskripsi?: string }>({});

  const validate = () => {
    const errs: { nama_posisi?: string; deskripsi?: string } = {};
    if (!namaPosisi.trim() || namaPosisi.trim().length < 3 || namaPosisi.trim().length > 100) {
      errs.nama_posisi = t("Nama posisi wajib diisi antara 3 - 100 karakter.");
    }
    if (deskripsi && deskripsi.length > 500) {
      errs.deskripsi = t("Deskripsi tidak boleh melebihi 500 karakter.");
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    setIsSubmitting(true);
    await onSubmit({
      ...(isEdit && jobCode ? { job_code: jobCode } : {}),
      nama_posisi: namaPosisi.trim(),
      id_departments: departmentId,
      // Saat edit kirim "" (bukan undefined) supaya deskripsi yang dikosongkan benar-benar terhapus.
      deskripsi_posisi: isEdit ? deskripsi.trim() : deskripsi.trim() || undefined,
      status_posisi: isEdit ? statusPosisi : "Active",
      level_jabatan: levelJabatan,
      reports_to_position_id: reportsToStillValid ? reportsTo : "",
    });
    setIsSubmitting(false);
  };
  // Esc/fokus/scroll-lock; Esc diabaikan selama penyimpanan berjalan.
  const dialogRef = useDialogA11y<HTMLDivElement>(onClose, !isSubmitting);

  return (
    // Responsif: modal tidak pernah lebih tinggi dari layar; judul & tombol tetap terlihat, isi form yang digulir.
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f2342]/45 p-3 sm:p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="position-form-modal-title"
        className={`flex max-h-[calc(100dvh-1.5rem)] w-full flex-col overflow-hidden rounded-xl bg-white shadow-2xl sm:max-h-[90vh] ${isEdit ? "max-w-2xl" : "max-w-lg"}`}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[#d9e2fc] px-4 py-3.5 sm:px-6 sm:py-4">
          <h2 id="position-form-modal-title" className="text-base font-bold text-[#121b2e]">{title}</h2>
          <button onClick={onClose} className="rounded p-1 text-[#4d5f81] hover:bg-[#f1f3ff]" aria-label={t("Tutup")}>
            <X size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 text-xs sm:p-6">
        <form id="position-form" onSubmit={handleSubmit} className="space-y-4">
          {isEdit && (
            <div>
              <label className="block font-bold text-[#3f4940] mb-1">
                {t("Kode Posisi")}
              </label>
              <input
                type="text"
                value={jobCode}
                disabled
                className="w-full rounded-lg border border-[#becabd]/60 bg-[#f1f3ff] px-3 py-2.5 text-[#4d5f81] font-semibold cursor-not-allowed outline-none"
              />
            </div>
          )}
          <div>
            <label className="block font-bold text-[#3f4940] mb-1">
              {t("Nama Posisi")} <span className="text-[#d64545]">*</span>
            </label>
            <input
              type="text"
              value={namaPosisi}
              onChange={(e) => setNamaPosisi(e.target.value)}
              placeholder={t("Contoh: Financial Analyst")}
              className={`w-full rounded-lg border bg-white px-3 py-2.5 outline-none focus:border-[#069494] ${
                errors.nama_posisi ? "border-[#d64545]" : "border-[#becabd]/60"
              }`}
            />
            {errors.nama_posisi && (
              <p className="mt-1 text-[11px] font-semibold text-[#d64545]">{errors.nama_posisi}</p>
            )}
          </div>
          <div>
            <label className="block font-bold text-[#3f4940] mb-1">
              {t("Departemen")} <span className="text-[#d64545]">*</span>
            </label>
            <select
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="w-full rounded-lg border border-[#becabd]/60 bg-white px-3 py-2.5 outline-none focus:border-[#069494]"
            >
              {departments.map((department) => (
                <option key={department.id} value={department.id}>{department.nama_departemen}</option>
              ))}
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block font-bold text-[#3f4940] mb-1">
                {t("Level Jabatan")} <span className="text-[#d64545]">*</span>
              </label>
              <select
                value={levelJabatan}
                onChange={(e) => setLevelJabatan(e.target.value)}
                className="w-full rounded-lg border border-[#becabd]/60 bg-white px-3 py-2.5 outline-none focus:border-[#069494]"
              >
                {POSITION_LEVELS.map((level) => (
                  <option key={level} value={level}>{level}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-[#3f4940] mb-1">{t("Atasan Langsung")}</label>
              <select
                value={reportsToStillValid ? reportsTo : ""}
                onChange={(e) => setReportsTo(e.target.value)}
                className="w-full rounded-lg border border-[#becabd]/60 bg-white px-3 py-2.5 outline-none focus:border-[#069494]"
              >
                <option value="">{t("— Tidak ada / puncak hierarki —")}</option>
                {managerOptions.map((pos) => (
                  <option key={pos.id} value={pos.id}>
                    {getNamaPosisi(pos)}{pos.level_jabatan ? ` (${pos.level_jabatan})` : ""}
                  </option>
                ))}
              </select>
              {!reportsToStillValid && (
                <p className="mt-1 text-[11px] font-semibold text-[#a16207]">{t("Atasan sebelumnya tidak lagi berlevel lebih tinggi; pilih ulang.")}</p>
              )}
            </div>
          </div>
          <div>
            <div className="flex justify-between items-center mb-1">
              <label className="font-bold text-[#3f4940]">{t("Deskripsi Posisi")}</label>
              <span className="text-[10px] text-[#4d5f81]">{deskripsi.length}/500</span>
            </div>
            <textarea
              value={deskripsi}
              onChange={(e) => setDeskripsi(e.target.value)}
              rows={3}
              placeholder={t("Jelaskan peran utama dan tanggung jawab posisi...")}
              className={`w-full resize-none rounded-lg border bg-white p-3 outline-none focus:border-[#069494] ${
                errors.deskripsi ? "border-[#d64545]" : "border-[#becabd]/60"
              }`}
            />
            {errors.deskripsi && (
              <p className="mt-1 text-[11px] font-semibold text-[#d64545]">{errors.deskripsi}</p>
            )}
          </div>
          {isEdit && (
            <div>
              <label className="block font-bold text-[#3f4940] mb-1">{t("Status Posisi")}</label>
              <div className="flex gap-4">
                {(["Active", "Inactive"] as const).map((s) => (
                  <label key={s} className="flex items-center gap-2 cursor-pointer font-medium text-[#121b2e]">
                    <input
                      type="radio"
                      name="status"
                      value={s}
                      checked={statusPosisi === s}
                      onChange={() => setStatusPosisi(s)}
                      className={s === "Active" ? "accent-[#16834b]" : "accent-[#d64545]"}
                    />
                    {s}
                  </label>
                ))}
              </div>
            </div>
          )}
          {isEdit && (
            <div>
              <label className="block font-bold text-[#3f4940] mb-1">{t("Bawahan Langsung")}</label>
              <input
                type="text"
                value={subordinateNames.length > 0 ? subordinateNames.join(", ") : "-"}
                disabled
                className="w-full rounded-lg border border-[#becabd]/60 bg-[#f1f3ff] px-3 py-2.5 text-[#4d5f81] font-medium cursor-not-allowed outline-none"
              />
            </div>
          )}
        </form>
        {isEdit && currentId && (
          <div className="space-y-5 border-t border-[#d9e2fc] pt-5">
            <PositionRequirementChecklist positionId={currentId} canEdit={canManageDetails} canDelete={canDeleteDetails} />
            <CertificationRequirements positionId={currentId} canEdit={canManageDetails} canDelete={canDeleteDetails} />
          </div>
        )}
        </div>
          <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-[#d9e2fc] bg-white px-4 py-3 sm:flex-row sm:justify-end sm:px-6">
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-lg px-4 py-2.5 text-xs font-bold text-[#4d5f81] hover:bg-[#f1f3ff] sm:w-auto sm:py-2"
            >
              {t("Batal")}
            </button>
            <button
              type="submit"
              form="position-form"
              disabled={isSubmitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#1d4ed8] disabled:opacity-50 sm:w-auto sm:py-2"
            >
              {isSubmitting && <Loader2 size={14} className="animate-spin" />}
              {t("Simpan Posisi")}
            </button>
          </div>
      </div>
    </div>
  );
}

// Detail Posisi hanya untuk melihat. Semua perubahan (termasuk requirement & sertifikasi) lewat Edit Posisi.
function PositionDetailModal({
  item,
  positions,
  onClose,
}: {
  item: PositionItem;
  positions: PositionItem[];
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const manager = positions.find((pos) => pos.id === item.reports_to_position_id);
  const subordinates = positions.filter((pos) => pos.reports_to_position_id === item.id && getStatus(pos) !== "Deleted");
  const dialogRef = useDialogA11y<HTMLDivElement>(onClose);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f2342]/45 p-3 sm:p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="position-detail-modal-title"
        className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-lg flex-col overflow-hidden rounded-xl bg-white shadow-2xl sm:max-h-[90vh]"
      >
        <div className="flex shrink-0 items-center justify-between bg-[#1e3765] px-4 py-3.5 text-white sm:px-6 sm:py-4">
          <div id="position-detail-modal-title">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#77d8cd]">{t("Kode Posisi")}</p>
            <h2 className="text-base font-bold text-white">{getJobCode(item) || "-"}</h2>
          </div>
          <button type="button" onClick={onClose} className="rounded p-1 text-[#d9e2fc] hover:bg-white/10" aria-label={t("Tutup")}>
            <X size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-xs text-[#3f4940] sm:p-6">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#4d5f81]">{t("Nama Posisi")}</span>
            <p className="font-bold text-[#121b2e] text-sm">{getNamaPosisi(item) || "-"}</p>
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#4d5f81]">{t("Departemen")}</span>
            <p className="font-semibold text-[#121b2e]">{getDepartemen(item)}</p>
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#4d5f81]">{t("Level Jabatan")}</span>
            <p className="font-semibold text-[#121b2e]">{item.level_jabatan || "-"}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#4d5f81]">{t("Atasan Langsung")}</span>
              <p className="font-semibold text-[#121b2e]">
                {manager ? `${getNamaPosisi(manager)}${manager.level_jabatan ? ` (${manager.level_jabatan})` : ""}` : "-"}
              </p>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#4d5f81]">{t("Bawahan Langsung")}</span>
              <p className="font-semibold text-[#121b2e]">
                {subordinates.length > 0 ? subordinates.map(getNamaPosisi).join(", ") : "-"}
              </p>
            </div>
          </div>
          <div>
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#4d5f81]">Status</span>
              <div className="mt-1">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                    getStatus(item) === "Active"
                      ? "border-[#bbf0d2] bg-[#eaf7f0] text-[#16834b]"
                      : "border-[#fecaca] bg-[#fff1f2] text-[#d64545]"
                  }`}
                >
                  <span className="size-1.5 rounded-full bg-current" />
                  {getStatus(item)}
                </span>
              </div>
            </div>
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#4d5f81]">{t("Deskripsi Posisi")}</span>
            <p className="mt-1 leading-relaxed bg-[#f7f8ff] p-3 rounded-lg border border-[#becabd]/35">
              {getDeskripsi(item) || t("Tidak ada deskripsi rinci yang tersedia.")}
            </p>
          </div>
          <PositionRequirementChecklist positionId={item.id} canEdit={false} canDelete={false} />
          <CertificationRequirements positionId={item.id} canEdit={false} canDelete={false} />
        </div>
        <div className="flex shrink-0 justify-end border-t border-[#d9e2fc] bg-[#f7f8ff] px-4 py-3 sm:px-6">
          <button
            onClick={onClose}
            className="rounded-lg bg-[#1e3765] px-4 py-2 text-xs font-bold text-white hover:bg-[#0f2342]"
          >
            {t("Tutup")}
          </button>
        </div>
      </div>
    </div>
  );
}

function LoadErrorNotice({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useLanguage();
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-[#fecaca] bg-[#fff1f2] px-3 py-2 text-[11px] font-semibold text-[#d64545]">
      <span>{t("Gagal memuat data: {message}", { message: t(message) })}</span>
      <button type="button" onClick={onRetry} className="inline-flex shrink-0 items-center gap-1 rounded px-2 py-1 text-[#1e3765] hover:bg-white">
        <RotateCcw size={12} /> {t("Coba lagi")}
      </button>
    </div>
  );
}

function PositionRequirementChecklist({ positionId, canEdit, canDelete }: { positionId: string; canEdit: boolean; canDelete: boolean }) {
  const { t } = useLanguage();
  const [items, setItems] = useState<PositionRequirement[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const emptyForm = { category: "Pendidikan" as RequirementCategory, requirement: "", is_mandatory: true, requested_by: "" };
  const [form, setForm] = useState(emptyForm);

  const load = async () => {
    setLoading(true);
    setLoadError("");
    try {
      const res = await fetch(`/api/d1/positions/${positionId}/requirements`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || "Gagal memuat requirement.");
      setItems(json.data);
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : "Gagal memuat requirement.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [positionId]);

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setSaving(true);
    setMessage("");
    try {
      const res = await fetch(`/api/d1/positions/${positionId}/requirements`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: form.category,
          requirement: form.requirement.trim(),
          is_mandatory: form.is_mandatory,
          requested_by: form.category === "Khusus Peminta" ? form.requested_by.trim() : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || "Gagal menambah requirement.");
      setForm(emptyForm);
      setIsAdding(false);
      if (json.warning) setMessage(json.warning);
      await load();
    } catch (err: unknown) {
      setMessage(err instanceof Error ? err.message : "Gagal menambah requirement.");
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (req: PositionRequirement) => {
    const ok = await confirmDelete({
      title: t("Nonaktifkan requirement?"),
      text: t('"{name}" tidak lagi tampil di checklist posisi ini. Data tetap tersimpan.', { name: req.requirement }),
      confirmText: t("Ya, nonaktifkan"),
    });
    if (!ok) return;
    setMessage("");
    const res = await fetch(`/api/d1/positions/${positionId}/requirements/${req.id}`, { method: "DELETE" });
    const json = await res.json();
    if (!res.ok || !json.success) setMessage(json.error?.message || "Gagal menonaktifkan requirement.");
    await load();
  };

  const grouped = REQUIREMENT_CATEGORIES.map((category) => ({
    category,
    rows: items.filter((req) => req.category === category),
  })).filter((group) => group.rows.length > 0);

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-[10px] font-bold uppercase tracking-wider text-[#4d5f81]">
          {t("Requirement Posisi")}
        </span>
        {canEdit && !isAdding && (
          <button type="button" onClick={() => setIsAdding(true)} className="inline-flex items-center gap-1 text-[11px] font-bold text-[#2563EB] hover:underline">
            <Plus size={13} /> {t("Tambah")}
          </button>
        )}
      </div>
      {loading ? (
        <ListSkeleton rows={3} />
      ) : loadError ? (
        <LoadErrorNotice message={loadError} onRetry={load} />
      ) : grouped.length === 0 ? (
        <p className="rounded-lg border border-dashed border-[#becabd]/60 p-3 text-center text-[#4d5f81]">{t("Belum ada requirement.")}</p>
      ) : (
        <div className="space-y-2">
          {grouped.map((group) => (
            <div key={group.category}>
              <p className="mb-1 text-[10.5px] font-bold text-[#1e3765]">{t(group.category)}</p>
              <ul className="space-y-1">
                {group.rows.map((req) => (
                  <li key={req.id} className="flex items-start justify-between gap-2 rounded-lg border border-[#becabd]/35 bg-[#f7f8ff] px-2.5 py-2">
                    <div className="flex items-start gap-2">
                      <CheckCircle2 size={14} className={`mt-0.5 shrink-0 ${req.is_mandatory ? "text-[#16834b]" : "text-[#becabd]"}`} />
                      <div>
                        <p className="text-[#121b2e]">
                          {req.requirement}
                          {!req.is_mandatory && <span className="ml-1 text-[10px] text-[#4d5f81]">{t("(nilai tambah)")}</span>}
                        </p>
                        {req.requested_by && <p className="text-[10px] text-[#4d5f81]">{t("Diminta oleh: {name}", { name: req.requested_by })}</p>}
                      </div>
                    </div>
                    {canDelete && (
                      <button type="button" onClick={() => handleRemove(req)} className="rounded p-1 text-[#4d5f81] hover:bg-[#fff1f2] hover:text-[#d64545]" title={t("Nonaktifkan requirement")} aria-label={t("Nonaktifkan requirement")}>
                        <Trash2 size={13} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      {isAdding && (
        <form onSubmit={handleAdd} className="mt-2 space-y-2 rounded-lg border border-[#d9e2fc] p-3">
          <select
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value as RequirementCategory })}
            className="w-full rounded border border-[#becabd]/60 bg-white px-2.5 py-1.5 outline-none focus:border-[#069494]"
          >
            {REQUIREMENT_CATEGORIES.map((category) => (
              <option key={category} value={category}>{t(category)}</option>
            ))}
          </select>
          <textarea
            value={form.requirement}
            onChange={(e) => setForm({ ...form, requirement: e.target.value })}
            rows={2}
            maxLength={300}
            placeholder={t("Contoh: Minimal S1 Akuntansi / Perpajakan")}
            className="w-full resize-none rounded border border-[#becabd]/60 px-2.5 py-1.5 outline-none focus:border-[#069494]"
          />
          {form.category === "Khusus Peminta" && (
            <>
              <input
                value={form.requested_by}
                onChange={(e) => setForm({ ...form, requested_by: e.target.value })}
                placeholder={t("Diminta oleh (nama / jabatan peminta)")}
                className="w-full rounded border border-[#becabd]/60 px-2.5 py-1.5 outline-none focus:border-[#069494]"
              />
            </>
          )}
          <label className="flex items-center gap-2 text-[#121b2e]">
            <input type="checkbox" checked={form.is_mandatory} onChange={(e) => setForm({ ...form, is_mandatory: e.target.checked })} className="accent-[#16834b]" />
            {t("Wajib (tidak dicentang = nilai tambah)")}
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => { setIsAdding(false); setForm(emptyForm); }} className="rounded px-3 py-1.5 font-bold text-[#4d5f81] hover:bg-[#f1f3ff]">{t("Batal")}</button>
            <button type="submit" disabled={saving || form.requirement.trim().length < 3} className="inline-flex items-center gap-1.5 rounded bg-[#2563EB] px-3 py-1.5 font-bold text-white disabled:opacity-50">
              {saving && <Loader2 size={12} className="animate-spin" />} {t("Simpan")}
            </button>
          </div>
        </form>
      )}
      {message && <p className="mt-1.5 text-[11px] font-semibold text-[#a16207]">{t(message)}</p>}
    </div>
  );
}

function CertificationRequirements({ positionId, canEdit, canDelete }: { positionId: string; canEdit: boolean; canDelete: boolean }) {
  const { t } = useLanguage();
  const [items, setItems] = useState<CertificationRequirement[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ certification_name: "", issuing_authority: "", validity_months: "", is_required: true });

  const load = async () => {
    setLoading(true);
    setLoadError("");
    try {
      const res = await fetch(`/api/d1/positions/${positionId}/certifications`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || "Gagal memuat sertifikasi.");
      setItems(json.data);
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : "Gagal memuat sertifikasi.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [positionId]);

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!form.certification_name.trim()) {
      setMessage("Nama sertifikasi wajib diisi.");
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      const res = await fetch(`/api/d1/positions/${positionId}/certifications`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          certification_name: form.certification_name.trim(),
          issuing_authority: form.issuing_authority.trim() || undefined,
          validity_months: form.validity_months ? Number(form.validity_months) : null,
          is_required: form.is_required,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || "Gagal menambah sertifikasi.");
      setForm({ certification_name: "", issuing_authority: "", validity_months: "", is_required: true });
      setIsAdding(false);
      if (json.warning) setMessage(json.warning);
      await load();
    } catch (err: unknown) {
      setMessage(err instanceof Error ? err.message : "Gagal menambah sertifikasi.");
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (cert: CertificationRequirement) => {
    const ok = await confirmDelete({
      title: t("Nonaktifkan sertifikasi?"),
      text: t('"{name}" tidak lagi menjadi persyaratan posisi ini. Data tetap tersimpan.', { name: cert.certification_name }),
      confirmText: t("Ya, nonaktifkan"),
    });
    if (!ok) return;
    setMessage("");
    const url = `/api/d1/positions/${positionId}/certifications/${cert.id}`;
    let res = await fetch(url, { method: "DELETE" });
    let json = await res.json();
    // Server mengecek data D3: bila karyawan sudah memiliki sertifikat ini (atau D3 tidak bisa dicek), minta konfirmasi ulang.
    if (res.status === 409 && ["CERT_IN_USE", "CERT_CHECK_UNAVAILABLE"].includes(json.error?.code)) {
      const proceed = await confirmDelete({
        title: json.error.code === "CERT_IN_USE" ? t("Sertifikat masih dimiliki karyawan") : t("Data D3 belum bisa dicek"),
        text: t("{message} Tetap nonaktifkan persyaratan ini?", { message: t(String(json.error.message)) }),
        confirmText: t("Tetap nonaktifkan"),
      });
      if (!proceed) return;
      res = await fetch(`${url}?force=1`, { method: "DELETE" });
      json = await res.json();
    }
    if (!res.ok || !json.success) setMessage(json.error?.message || "Gagal menonaktifkan sertifikasi.");
    else notifyAuto(t('Persyaratan "{name}" dinonaktifkan.', { name: cert.certification_name }));
    await load();
  };

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-[10px] font-bold uppercase tracking-wider text-[#4d5f81]">{t("Persyaratan Sertifikasi")}</span>
        {canEdit && !isAdding && (
          <button type="button" onClick={() => setIsAdding(true)} className="inline-flex items-center gap-1 text-[11px] font-bold text-[#2563EB] hover:underline">
            <Plus size={13} /> {t("Tambah")}
          </button>
        )}
      </div>
      {loading ? (
        <ListSkeleton rows={3} />
      ) : loadError ? (
        <LoadErrorNotice message={loadError} onRetry={load} />
      ) : items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-[#becabd]/60 p-3 text-center text-[#4d5f81]">{t("Belum ada persyaratan sertifikasi.")}</p>
      ) : (
        <ul className="space-y-1.5">
          {items.map((cert) => (
            <li key={cert.id} className="flex items-start justify-between gap-2 rounded-lg border border-[#becabd]/35 bg-[#f7f8ff] p-2.5">
              <div>
                <p className="font-bold text-[#121b2e]">
                  {cert.certification_name}{" "}
                  <span className={`ml-1 rounded px-1.5 py-0.5 text-[9.5px] font-bold ${cert.is_required ? "bg-[#1e3765] text-white" : "bg-[#e6fffa] text-[#069494]"}`}>
                    {cert.is_required ? t("Wajib") : t("Opsional")}
                  </span>
                </p>
                <p className="text-[10.5px] text-[#4d5f81]">
                  {cert.issuing_authority || "-"} · {t("Masa berlaku:")} {cert.validity_months ? t("{count} bulan", { count: cert.validity_months }) : t("seumur hidup / tidak ditentukan")}
                </p>
              </div>
              {canDelete && (
                <button type="button" onClick={() => handleRemove(cert)} className="rounded p-1 text-[#4d5f81] hover:bg-[#fff1f2] hover:text-[#d64545]" title={t("Nonaktifkan persyaratan")} aria-label={t("Nonaktifkan persyaratan")}>
                  <Trash2 size={14} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {isAdding && (
        <form onSubmit={handleAdd} className="mt-2 space-y-2 rounded-lg border border-[#d9e2fc] p-3">
          <input
            value={form.certification_name}
            onChange={(e) => setForm({ ...form, certification_name: e.target.value })}
            placeholder={t("Nama sertifikasi, mis. Brevet A/B, Dangerous Goods, PPJK")}
            className="w-full rounded border border-[#becabd]/60 px-2.5 py-1.5 outline-none focus:border-[#069494]"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              value={form.issuing_authority}
              onChange={(e) => setForm({ ...form, issuing_authority: e.target.value })}
              placeholder={t("Penerbit (opsional)")}
              className="rounded border border-[#becabd]/60 px-2.5 py-1.5 outline-none focus:border-[#069494]"
            />
            <input
              type="number"
              min={1}
              max={120}
              value={form.validity_months}
              onChange={(e) => setForm({ ...form, validity_months: e.target.value })}
              placeholder={t("Masa berlaku (bulan)")}
              className="rounded border border-[#becabd]/60 px-2.5 py-1.5 outline-none focus:border-[#069494]"
            />
          </div>
          <label className="flex items-center gap-2 text-[#121b2e]">
            <input type="checkbox" checked={form.is_required} onChange={(e) => setForm({ ...form, is_required: e.target.checked })} className="accent-[#16834b]" />
            {t("Wajib untuk posisi ini")}
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setIsAdding(false)} className="rounded px-3 py-1.5 font-bold text-[#4d5f81] hover:bg-[#f1f3ff]">{t("Batal")}</button>
            <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 rounded bg-[#2563EB] px-3 py-1.5 font-bold text-white disabled:opacity-50">
              {saving && <Loader2 size={12} className="animate-spin" />} {t("Simpan")}
            </button>
          </div>
        </form>
      )}
      {message && <p className="mt-1.5 text-[11px] font-semibold text-[#a16207]">{t(message)}</p>}
    </div>
  );
}

export default function PosisiPage() {
  return (
    <PosisiContent />
  );
}
