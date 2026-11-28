"use client";

import { FormEvent, useEffect, useState } from "react";
import { Building2, Check, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import Pagination, { type PageSize } from "@/components/d1/Pagination";
import { confirmDelete, notify } from "@/utils/d1Alert";
import { usePosisiKompetensiRole } from "@/components/posisi-kompetensi/PosisiKompetensiShell";
import { useLanguage } from "@/utils/i18n/d1Language";
import { DepartemenPageSkeleton } from "@/components/posisi-kompetensi/PageSkeletons";
import { Skeleton, TableRowsSkeleton } from "@/components/posisi-kompetensi/Skeleton";
import { DEPARTMENT_NAME_CHARS_MESSAGE, DEPARTMENT_NAME_MIN, hasOnlyAllowedDepartmentChars, stripDisallowedDepartmentChars } from "@/utils/d1DepartmentName";

type Department = {
  id: string;
  nama_departemen: string;
  created_at?: string;
};

export default function DepartmentsPage() {
  return (
    <DepartmentsContent />
  );
}

function DepartmentsContent() {
  const { canEdit, canDelete } = usePosisiKompetensiRole();
  const { t, locale } = useLanguage();
  const [departments, setDepartments] = useState<Department[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [editingDepartment, setEditingDepartment] = useState<Department | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState<PageSize>(10);

  // Pesan server berbahasa Indonesia; nama kembar dari server dipetakan ke teks yang sama dengan validasi lokal.
  const translateMessage = (message: string) => {
    const duplicate = /^Departemen "(.+)" sudah ada\.?$/.exec(message);
    return duplicate ? t('Departemen "{name}" sudah ada.', { name: duplicate[1] }) : t(message);
  };

  const loadDepartments = async () => {
    try {
      const response = await fetch("/api/d1/departments");
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error?.message || "Gagal memuat departemen.");
      setDepartments(result.data || []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Gagal memuat departemen.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let isMounted = true;
    fetch("/api/d1/departments")
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error(result.error?.message || "Gagal memuat departemen.");
        }
        return result.data || [];
      })
      .then((data) => {
        if (isMounted) setDepartments(data);
      })
      .catch((loadError: unknown) => {
        if (isMounted) {
          setError(loadError instanceof Error ? loadError.message : "Gagal memuat departemen.");
        }
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const pageSize = itemsPerPage === "all" ? Math.max(1, departments.length) : itemsPerPage;
  const totalPages = Math.max(1, Math.ceil(departments.length / pageSize));
  const page = Math.min(currentPage, totalPages);
  const visibleDepartments = departments.slice((page - 1) * pageSize, page * pageSize);

  // Cek nama kembar langsung saat mengetik (server tetap memeriksa ulang).
  const normalizedName = name.trim().replace(/\s+/g, " ").toLowerCase();
  // Minimal 3 karakter (setelah spasi dirapikan); pesan baru muncul setelah mulai mengetik.
  const nameTooShort = normalizedName.length > 0 && normalizedName.length < DEPARTMENT_NAME_MIN;
  // Hanya huruf, angka, spasi, koma dan &. Karakter lain dibuang saat mengetik; nama lama yang masih
  // mengandung karakter lain (mis. saat Ubah) ditandai merah dan harus diperbaiki dulu.
  const nameHasInvalidChars = !hasOnlyAllowedDepartmentChars(name);
  const [blockedCharNotice, setBlockedCharNotice] = useState(false);
  const duplicateDepartment = normalizedName
    ? departments.find(
        (department) =>
          department.id !== editingDepartment?.id &&
          department.nama_departemen.trim().replace(/\s+/g, " ").toLowerCase() === normalizedName
      )
    : undefined;

  const resetForm = () => {
    setEditingDepartment(null);
    setBlockedCharNotice(false);
    setName("");
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError("Nama departemen wajib diisi.");
      return;
    }
    if (nameTooShort) {
      notify(t("Nama departemen minimal {min} karakter.", { min: DEPARTMENT_NAME_MIN }), "error");
      return;
    }
    if (nameHasInvalidChars) {
      notify(t(DEPARTMENT_NAME_CHARS_MESSAGE), "error");
      return;
    }
    if (duplicateDepartment) {
      notify(t('Departemen "{name}" sudah ada.', { name: duplicateDepartment.nama_departemen }), "error");
      return;
    }

    setIsSaving(true);
    setError("");
    try {
      const response = await fetch(
        editingDepartment ? `/api/d1/departments/${editingDepartment.id}` : "/api/d1/departments",
        {
          method: editingDepartment ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nama_departemen: cleanName }),
        }
      );
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error?.message || "Gagal menyimpan departemen.");
      notify(editingDepartment ? t('Departemen "{name}" berhasil diperbarui.', { name: cleanName }) : t('Departemen "{name}" berhasil ditambahkan.', { name: cleanName }));
      resetForm();
      await loadDepartments();
    } catch (saveError) {
      notify(translateMessage(saveError instanceof Error ? saveError.message : "Gagal menyimpan departemen."), "error");
    } finally {
      setIsSaving(false);
    }
  };

  const startEditing = (department: Department) => {
    setEditingDepartment(department);
    setName(department.nama_departemen);
    setError("");
  };

  const handleDelete = async (department: Department) => {
    setError("");
    try {
      const response = await fetch(`/api/d1/departments/${department.id}`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error?.message || "Gagal menghapus departemen.");
      notify(t('Departemen "{name}" berhasil dihapus.', { name: department.nama_departemen }));
      await loadDepartments();
    } catch (deleteError) {
      notify(translateMessage(deleteError instanceof Error ? deleteError.message : "Gagal menghapus departemen."), "error");
    }
  };

  const askDelete = (department: Department) =>
    confirmDelete({
      title: t("Hapus departemen?"),
      text: t('Departemen "{name}" akan dihapus. Departemen yang masih digunakan posisi tidak dapat dihapus.', { name: department.nama_departemen }),
      confirmText: t("Ya, hapus"),
      onConfirm: () => handleDelete(department),
    });

  // Muat pertama: tampilkan skeleton satu halaman penuh (bukan hanya tabel/kartu).
  if (isLoading && departments.length === 0) return <DepartemenPageSkeleton />;

  return (
    <>
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 border-b border-[#d9e2fc] pb-5 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#16834b]">{t("Master Data")}</p>
            <h1 className="mt-1 text-2xl font-bold text-[#121b2e]">{t("Departemen")}</h1>
            <p className="mt-1 text-sm text-[#4d5f81]">{t("Kelola daftar departemen yang digunakan pada posisi pekerjaan.")}</p>
          </div>
          <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#4d5f81]">
            <Building2 size={17} /> {isLoading ? <Skeleton className="h-4 w-24" /> : t("{count} departemen", { count: departments.length })}
          </span>
        </div>

        {error && (
          <div role="alert" className="border border-[#fecaca] bg-[#fff1f2] px-4 py-3 text-sm font-semibold text-[#b42318]">
            {translateMessage(error)}
          </div>
        )}

        {canEdit && (
        // Kartu putih yang serasi dengan tabel di bawahnya (web gabungan).
        <section className="rounded-lg border border-[#becabd]/50 bg-white p-4 sm:p-5">
          <h2 className="text-sm font-bold text-[#121b2e]">
            {editingDepartment ? t("Ubah Departemen") : t("Tambah Departemen Baru")}
          </h2>
          <form onSubmit={handleSubmit} className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-start">
            <label className="flex-1 text-xs font-semibold text-[#4d5f81]">
              <span className="flex items-center justify-between">
                {t("Nama Departemen")}
                <span className={name.length >= 40 ? "text-[#d64545]" : "text-[#4d5f81]/70"}>{name.length}/40</span>
              </span>
              <input
                value={name}
                onChange={(event) => {
                  const raw = event.target.value;
                  const allowed = stripDisallowedDepartmentChars(raw);
                  setBlockedCharNotice(allowed !== raw);
                  setName(allowed.slice(0, 40));
                }}
                maxLength={40}
                required
                placeholder={t("Contoh: Human Capital & Culture")}
                aria-invalid={Boolean(duplicateDepartment) || nameTooShort || nameHasInvalidChars}
                aria-describedby="department-name-rule"
                className={`mt-1.5 w-full rounded-md border bg-white px-3 py-2.5 text-sm text-[#121b2e] outline-none ${
                  duplicateDepartment || nameTooShort || nameHasInvalidChars ? "border-[#d64545] focus:border-[#d64545]" : "border-[#becabd]/70 focus:border-[#069494]"
                }`}
              />
              {/* Aturan karakter: abu-abu biasa, merah saat ada karakter yang ditolak / nama lama tidak sesuai. */}
              <span
                id="department-name-rule"
                className={`mt-1 block text-[11px] ${blockedCharNotice || nameHasInvalidChars ? "font-semibold text-[#d64545]" : "font-medium text-[#4d5f81]/80"}`}
              >
                {t(DEPARTMENT_NAME_CHARS_MESSAGE)}
              </span>
              {nameTooShort && (
                <span className="mt-1 block text-[11px] font-semibold text-[#d64545]">
                  {t("Nama departemen minimal {min} karakter.", { min: DEPARTMENT_NAME_MIN })}
                </span>
              )}
              {duplicateDepartment && (
                <span className="mt-1 block text-[11px] font-semibold text-[#d64545]">
                  {t('Departemen "{name}" sudah ada.', { name: duplicateDepartment.nama_departemen })}
                </span>
              )}
            </label>
            {/* Sejajar dengan kotak isian (bukan dengan teks petunjuk di bawahnya): label 16px + jarak 6px. */}
            <div className="flex gap-2 sm:pt-[22px]">
              <button
                type="submit"
                disabled={isSaving || Boolean(duplicateDepartment) || nameTooShort || nameHasInvalidChars}
                className="inline-flex items-center justify-center gap-2 rounded-md bg-[#2563EB] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#1d4ed8] disabled:opacity-60"
              >
                {isSaving ? <Loader2 size={16} className="animate-spin" /> : editingDepartment ? <Check size={16} /> : <Plus size={16} />}
                {editingDepartment ? t("Simpan Perubahan") : t("Tambah")}
              </button>
              {editingDepartment && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="inline-flex items-center gap-2 rounded-md border border-[#becabd]/70 px-4 py-2.5 text-sm font-semibold text-[#4d5f81] hover:bg-[#f1f3ff]"
                >
                  <X size={16} /> {t("Batal")}
                </button>
              )}
            </div>
          </form>
        </section>
        )}

        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#121b2e]">{t("Daftar Departemen")}</h2>
            <button
              type="button"
              onClick={() => {
                setError("");
                setIsLoading(true);
                void loadDepartments();
              }}
              disabled={isLoading}
              className="text-xs font-semibold text-[#006838] hover:underline disabled:opacity-50"
            >
              {t("Muat ulang")}
            </button>
          </div>
          <div className="overflow-hidden rounded-lg border border-[#becabd]/50 bg-white">
            <div className="overflow-x-auto">
              {/* table-fixed + colgroup: nama departemen panjang tanpa spasi tidak lagi melebarkan kolom. */}
              <table className="w-full min-w-[520px] table-fixed text-left text-sm">
                <colgroup>
                  <col />
                  <col className="w-[160px]" />
                  <col className="w-[112px]" />
                </colgroup>
                <thead className="bg-[#f1f3ff] text-xs uppercase text-[#4d5f81]">
                  <tr>
                    <th className="px-4 py-3 font-bold">{t("Nama Departemen")}</th>
                    <th className="px-4 py-3 font-bold">{t("Dibuat")}</th>
                    <th className="px-4 py-3 text-right font-bold">{t("Aksi")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#becabd]/30">
                  {isLoading ? (
                    <TableRowsSkeleton rows={6} columns={[{ kind: "text" }, { kind: "text", className: "w-[160px]" }, { kind: "text", align: "right", className: "w-[112px]" }]} />
                  ) : departments.length === 0 ? (
                    <tr><td colSpan={3} className="px-4 py-10 text-center text-sm text-[#4d5f81]">{t("Belum ada departemen.")}</td></tr>
                  ) : visibleDepartments.map((department) => (
                    <tr key={department.id} className="hover:bg-[#f7f8ff]">
                      <td className="truncate px-4 py-3 font-semibold text-[#121b2e]" title={department.nama_departemen}>{department.nama_departemen}</td>
                      <td className="px-4 py-3 text-xs text-[#4d5f81]">
                        {department.created_at ? new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(department.created_at)) : "-"}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          {canEdit && (
                          <button
                            type="button"
                            onClick={() => startEditing(department)}
                            title={t("Ubah {name}", { name: department.nama_departemen })}
                            aria-label={t("Ubah {name}", { name: department.nama_departemen })}
                            className="grid size-8 place-items-center rounded text-[#1e3765] hover:bg-[#d9e2fc]"
                          ><Pencil size={15} /></button>
                          )}
                          {canDelete && (
                          <button
                            type="button"
                            onClick={() => askDelete(department)}
                            title={t("Hapus {name}", { name: department.nama_departemen })}
                            aria-label={t("Hapus {name}", { name: department.nama_departemen })}
                            className="grid size-8 place-items-center rounded text-[#b42318] hover:bg-[#fff1f2]"
                          ><Trash2 size={15} /></button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {departments.length > 0 && (
              <div className="border-t border-[#becabd]/35 px-4 py-3">
                <Pagination variant="pill" currentPage={page} totalPages={totalPages} onPageChange={setCurrentPage} pageSize={itemsPerPage} onPageSizeChange={(size) => { setItemsPerPage(size); setCurrentPage(1); }} />
              </div>
            )}
          </div>
        </section>
      </div>

    </>
  );
}