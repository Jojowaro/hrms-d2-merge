'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Briefcase,
  Building2,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Globe,
  Loader2,
  Lock,
  MapPin,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import Header from '@/components/d2/Header';
import { JobOpeningItem } from '../../types/job';
import { useLanguage } from '@/lib/d2-i18n/LanguageContext';

type StatusFilter = 'all' | 'open' | 'closed';

interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  description?: string;
}

const PAGE_SIZE_OPTIONS = [5, 10, 20, 50] as const;

export default function JobOpeningsManagementPage() {
  const { language } = useLanguage();
  const isId = language === 'id';

  const [items, setItems] = useState<JobOpeningItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(10);

  const [openDropdownJobId, setOpenDropdownJobId] = useState<string | null>(null);
  const [updatingJobId, setUpdatingJobId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const addToast = useCallback(
    (type: 'success' | 'error' | 'info', title: string, description?: string) => {
      const id = crypto.randomUUID();
      setToasts((prev) => [...prev, { id, type, title, description }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const reloadData = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await fetch('/api/squad-d2/job-openings', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(
          json.message ||
            (isId ? 'Gagal memuat data lowongan kerja.' : 'Failed to load job openings.')
        );
      }
      setItems(Array.isArray(json.data) ? json.data : []);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : isId
            ? 'Gagal menghubungi server.'
            : 'Unable to reach server.';
      setLoadError(msg);
    } finally {
      setIsLoading(false);
    }
  }, [isId]);

  useEffect(() => {
    let active = true;
    fetch('/api/squad-d2/job-openings', { cache: 'no-store' })
      .then(async (res) => {
        const json = await res.json();
        if (!active) return;
        if (!res.ok || !json.success) {
          throw new Error(json.message || 'Failed to load job openings.');
        }
        setItems(Array.isArray(json.data) ? json.data : []);
        setLoadError(null);
      })
      .catch((err) => {
        if (!active) return;
        const msg = err instanceof Error ? err.message : 'Unable to reach server.';
        setLoadError(msg);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest('[data-opening-dropdown="true"]')) {
        setOpenDropdownJobId(null);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const summary = useMemo(() => {
    const total = items.length;
    const openCount = items.filter((item) => item.is_open).length;
    const closedCount = total - openCount;
    return { total, openCount, closedCount };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter === 'open' && !item.is_open) return false;
      if (statusFilter === 'closed' && item.is_open) return false;
      if (!q) return true;
      return (
        item.nama_posisi.toLowerCase().includes(q) ||
        item.job_code.toLowerCase().includes(q) ||
        item.departemen.toLowerCase().includes(q) ||
        item.location.toLowerCase().includes(q)
      );
    });
  }, [items, searchQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedItems = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredItems.slice(start, start + pageSize);
  }, [filteredItems, safePage, pageSize]);

  const visiblePageNumbers = useMemo(() => {
    if (totalPages <= 5) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const pages: Array<number | 'ellipsis-left' | 'ellipsis-right'> = [1];
    const start = Math.max(2, safePage - 1);
    const end = Math.min(totalPages - 1, safePage + 1);

    if (start > 2) pages.push('ellipsis-left');
    for (let p = start; p <= end; p += 1) pages.push(p);
    if (end < totalPages - 1) pages.push('ellipsis-right');
    pages.push(totalPages);
    return pages;
  }, [totalPages, safePage]);

  const handleToggleOpening = async (item: JobOpeningItem, nextIsOpen: boolean) => {
    setOpenDropdownJobId(null);
    if (item.is_open === nextIsOpen || updatingJobId === item.id) return;

    const previousItems = items;
    setUpdatingJobId(item.id);
    setItems((prev) =>
      prev.map((row) =>
        row.id === item.id
          ? { ...row, is_open: nextIsOpen, updated_at: new Date().toISOString() }
          : row
      )
    );

    try {
      const res = await fetch('/api/squad-d2/job-openings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobId: item.id,
          isOpen: nextIsOpen,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.data) {
        throw new Error(
          json.message ||
            (isId ? 'Gagal menyimpan status lowongan.' : 'Failed to update job opening status.')
        );
      }

      setItems((prev) =>
        prev.map((row) => (row.id === item.id ? (json.data as JobOpeningItem) : row))
      );

      addToast(
        'success',
        nextIsOpen
          ? isId
            ? 'Lowongan Dibuka'
            : 'Job Opening Opened'
          : isId
            ? 'Lowongan Ditutup'
            : 'Job Opening Closed',
        nextIsOpen
          ? isId
            ? `"${item.nama_posisi}" kini tampil di Job List publik.`
            : `"${item.nama_posisi}" is now visible on the public Job List.`
          : isId
            ? `"${item.nama_posisi}" disembunyikan dari Job List publik.`
            : `"${item.nama_posisi}" is now hidden from the public Job List.`
      );
    } catch (err) {
      setItems(previousItems);
      const msg =
        err instanceof Error
          ? err.message
          : isId
            ? 'Gagal memperbarui status lowongan.'
            : 'Failed to update job opening status.';
      addToast('error', isId ? 'Gagal Memperbarui Status' : 'Update Failed', msg);
    } finally {
      setUpdatingJobId(null);
    }
  };

  const formatTimestamp = (iso: string | null) => {
    if (!iso) return '-';
    try {
      return new Date(iso).toLocaleString(isId ? 'id-ID' : 'en-US', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '-';
    }
  };

  const renderDropdown = (item: JobOpeningItem, align: 'left' | 'right' = 'right') => {
    const isUpdating = updatingJobId === item.id;
    const isDropdownOpen = openDropdownJobId === item.id;

    return (
      <div className="relative inline-block text-left" data-opening-dropdown="true">
        <button
          type="button"
          disabled={isUpdating}
          aria-expanded={isDropdownOpen}
          aria-haspopup="menu"
          onClick={() =>
            setOpenDropdownJobId((prev) => (prev === item.id ? null : item.id))
          }
          className={`h-9 min-w-[116px] px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-between gap-2 transition-all shadow-2xs cursor-pointer disabled:opacity-60 ${
            item.is_open
              ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
              : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300'
          }`}
        >
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            {isUpdating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : item.is_open ? (
              <Globe className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            )}
            <span>
              {item.is_open
                ? isId
                  ? 'Dibuka'
                  : 'Open'
                : isId
                  ? 'Ditutup'
                  : 'Closed'}
            </span>
          </span>
          <ChevronDown
            className={`w-4 h-4 shrink-0 transition-transform duration-150 ${
              isDropdownOpen ? 'rotate-180' : ''
            } ${item.is_open ? 'text-white/90' : 'text-slate-500'}`}
          />
        </button>

        {isDropdownOpen && (
          <div
            role="menu"
            className={`absolute ${
              align === 'right' ? 'right-0' : 'left-0'
            } mt-1.5 w-44 bg-white rounded-xl shadow-xl border border-slate-200 p-1.5 z-50 text-left whitespace-normal animate-in fade-in zoom-in-95 duration-100`}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => handleToggleOpening(item, true)}
              className={`w-full px-3 py-2 rounded-lg flex items-center justify-between gap-2 text-xs font-semibold transition-colors cursor-pointer ${
                item.is_open
                  ? 'bg-emerald-50 text-emerald-800'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <Globe className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>{isId ? 'Dibuka (Open)' : 'Open'}</span>
              </span>
              {item.is_open && <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => handleToggleOpening(item, false)}
              className={`w-full px-3 py-2 rounded-lg flex items-center justify-between gap-2 text-xs font-semibold transition-colors cursor-pointer mt-0.5 ${
                !item.is_open
                  ? 'bg-rose-50 text-rose-800'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                <span>{isId ? 'Ditutup (Closed)' : 'Closed'}</span>
              </span>
              {!item.is_open && <Check className="w-3.5 h-3.5 text-rose-600 shrink-0" />}
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] flex flex-col text-slate-800 font-sans antialiased">
      <Header />

      <main className="flex-1 px-4 sm:px-6 lg:px-8 py-5 sm:py-6 w-full max-w-[1440px] mx-auto flex flex-col gap-5">
        {/* Page Heading */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-extrabold text-slate-900 tracking-tight leading-tight">
              {isId ? 'MANAJEMEN LOWONGAN KERJA' : 'JOB OPENING MANAGEMENT'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              {isId
                ? 'Atur status Buka atau Tutup untuk posisi aktif yang tampil di portal publik Job List.'
                : 'Control Open and Closed recruitment status for active positions displayed on the public Job List.'}
            </p>
          </div>

          <Link
            href="/jobs"
            target="_blank"
            rel="noopener noreferrer"
            className="h-10 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-2 shadow-2xs transition-colors self-start sm:self-auto shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span>{isId ? 'Lihat Job List Publik' : 'View Public Job List'}</span>
          </Link>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 sm:gap-4">
          <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-2xs flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 truncate">
                {isId ? 'Total Posisi Aktif' : 'Active Positions'}
              </p>
              <p className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-1">
                {summary.total}
              </p>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center shrink-0">
              <Briefcase className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white rounded-2xl p-4 sm:p-5 border border-emerald-200/80 shadow-2xs flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 truncate">
                {isId ? 'Lowongan Dibuka (Open)' : 'Open Positions'}
              </p>
              <p className="text-2xl sm:text-3xl font-extrabold text-emerald-700 mt-1">
                {summary.openCount}
              </p>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
              <Globe className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-2xs flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 truncate">
                {isId ? 'Lowongan Ditutup (Closed)' : 'Closed Positions'}
              </p>
              <p className="text-2xl sm:text-3xl font-extrabold text-rose-600 mt-1">
                {summary.closedCount}
              </p>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-rose-50 border border-rose-100 text-rose-600 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* Main White Container */}
        <div className="flex-1 bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-slate-200/90 shadow-[0_8px_30px_rgb(0,0,0,0.05)] flex flex-col gap-4">
          {/* Search & Filter Toolbar */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="relative flex-1 md:max-w-md">
              <div className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                <Search className="w-4 h-4" />
              </div>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder={
                  isId
                    ? 'Cari nama posisi, kode, atau departemen...'
                    : 'Search position, code, or department...'
                }
                className="w-full h-10 pl-10 pr-9 rounded-xl border border-slate-200/90 bg-[#f1f5f9]/40 text-slate-800 text-xs placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 focus:bg-white transition-all shadow-2xs"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setCurrentPage(1);
                  }}
                  aria-label={isId ? 'Hapus pencarian' : 'Clear search'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-200/50 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 sm:inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/80 gap-1">
              {(
                [
                  { id: 'all', label: isId ? `Semua (${summary.total})` : `All (${summary.total})` },
                  { id: 'open', label: isId ? `Dibuka (${summary.openCount})` : `Open (${summary.openCount})` },
                  { id: 'closed', label: isId ? `Ditutup (${summary.closedCount})` : `Closed (${summary.closedCount})` },
                ] as const
              ).map((tab) => {
                const active = statusFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setStatusFilter(tab.id);
                      setCurrentPage(1);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer text-center whitespace-nowrap ${
                      active
                        ? 'bg-[#1565d8] text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {loadError && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{loadError}</span>
              </div>
              <button
                type="button"
                onClick={reloadData}
                className="font-bold underline cursor-pointer self-start sm:self-auto shrink-0"
              >
                {isId ? 'Coba Lagi' : 'Retry'}
              </button>
            </div>
          )}

          {isLoading ? (
            <div className="space-y-3 py-1">
              {[1, 2, 3, 4, 5].map((idx) => (
                <div
                  key={`skeleton-${idx}`}
                  className="h-16 rounded-2xl bg-slate-100/80 animate-pulse border border-slate-200/60"
                />
              ))}
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="py-12 px-4 text-center border border-dashed border-slate-200 rounded-2xl bg-slate-50/50">
              <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 text-slate-400 flex items-center justify-center mx-auto mb-3 shadow-2xs">
                <Sparkles className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-slate-800">
                {items.length === 0
                  ? isId
                    ? 'Belum ada posisi aktif yang tersedia'
                    : 'No active positions available'
                  : isId
                    ? 'Tidak ada posisi yang sesuai filter'
                    : 'No positions match your filter'}
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                {items.length === 0
                  ? isId
                    ? 'Tambahkan atau aktifkan posisi pekerjaan terlebih dahulu agar dapat dikelola untuk rekrutmen.'
                    : 'Create or activate job positions first before managing them for recruitment.'
                  : isId
                    ? 'Coba ubah kata kunci pencarian atau pilih filter Semua.'
                    : 'Try adjusting your search query or switching back to All.'}
              </p>
              {(searchQuery || statusFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter('all');
                    setCurrentPage(1);
                  }}
                  className="mt-4 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                >
                  {isId ? 'Reset Filter' : 'Reset Filters'}
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Mobile & Small Tablet Card Layout (< md) - Zero horizontal scroll */}
              <div className="grid grid-cols-1 gap-3 md:hidden">
                {paginatedItems.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs flex flex-col gap-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono font-bold text-[11px] border border-slate-200 mb-1.5">
                          {item.job_code || '-'}
                        </span>
                        <h3 className="font-bold text-slate-900 text-sm leading-snug break-words">
                          {item.nama_posisi}
                        </h3>
                      </div>

                      {item.is_open ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-[11px] shrink-0">
                          <Globe className="w-3 h-3" />
                          {isId ? 'Dibuka' : 'Open'}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-bold text-[11px] shrink-0">
                          <Lock className="w-3 h-3" />
                          {isId ? 'Ditutup' : 'Closed'}
                        </span>
                      )}
                    </div>

                    {item.deskripsi_posisi && (
                      <p className="text-xs text-slate-500 line-clamp-2">
                        {item.deskripsi_posisi}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{item.departemen}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{item.location}</span>
                      </span>
                    </div>

                    <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-3">
                      <div className="text-[11px] text-slate-400 min-w-0 truncate">
                        {item.updated_by
                          ? `${item.updated_by} • ${formatTimestamp(item.updated_at)}`
                          : isId
                            ? 'Belum pernah diatur'
                            : 'Not configured yet'}
                      </div>
                      {renderDropdown(item, 'right')}
                    </div>
                  </div>
                ))}
              </div>

              {/* Tablet & Desktop Table Layout (>= md) - Fitted columns, NO horizontal scroll */}
              <div className="hidden md:block rounded-2xl border border-slate-200/80">
                <table className="w-full table-fixed text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500 bg-slate-50/80">
                      <th className="py-3 px-3 lg:px-4 w-[11%] rounded-tl-2xl">
                        {isId ? 'Kode' : 'Code'}
                      </th>
                      <th className="py-3 px-3 lg:px-4 w-[27%]">
                        {isId ? 'Posisi Pekerjaan' : 'Job Position'}
                      </th>
                      <th className="py-3 px-3 lg:px-4 w-[19%]">
                        {isId ? 'Departemen' : 'Department'}
                      </th>
                      <th className="py-3 px-3 lg:px-4 w-[14%] hidden lg:table-cell">
                        {isId ? 'Lokasi' : 'Location'}
                      </th>
                      <th className="py-3 px-3 lg:px-4 w-[15%]">
                        {isId ? 'Status Publik' : 'Public Status'}
                      </th>
                      <th className="py-3 px-3 lg:px-4 w-[14%] text-center rounded-tr-2xl">
                        {isId ? 'Atur Status' : 'Manage'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {paginatedItems.map((item) => (
                      <tr
                        key={item.id}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td className="py-3.5 px-3 lg:px-4 align-middle">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono font-bold text-[11px] border border-slate-200">
                            {item.job_code || '-'}
                          </span>
                        </td>

                        <td className="py-3.5 px-3 lg:px-4 align-middle">
                          <p className="font-bold text-slate-900 text-xs lg:text-sm leading-snug truncate">
                            {item.nama_posisi}
                          </p>
                          {item.deskripsi_posisi && (
                            <p className="text-[11px] text-slate-500 truncate mt-0.5">
                              {item.deskripsi_posisi}
                            </p>
                          )}
                          <p className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5 lg:hidden truncate">
                            <MapPin className="w-3 h-3 shrink-0" />
                            <span className="truncate">{item.location}</span>
                          </p>
                        </td>

                        <td className="py-3.5 px-3 lg:px-4 align-middle">
                          <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium max-w-full">
                            <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="truncate">{item.departemen}</span>
                          </span>
                        </td>

                        <td className="py-3.5 px-3 lg:px-4 align-middle hidden lg:table-cell">
                          <span className="inline-flex items-center gap-1.5 text-slate-600 max-w-full">
                            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="truncate">{item.location}</span>
                          </span>
                        </td>

                        <td className="py-3.5 px-3 lg:px-4 align-middle">
                          <div className="min-w-0">
                            {item.is_open ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-[11px]">
                                <Globe className="w-3 h-3 shrink-0" />
                                <span>{isId ? 'Dibuka' : 'Open'}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-bold text-[11px]">
                                <Lock className="w-3 h-3 shrink-0" />
                                <span>{isId ? 'Ditutup' : 'Closed'}</span>
                              </span>
                            )}
                            {item.updated_by && (
                              <p className="text-[10px] text-slate-400 mt-1 truncate">
                                {item.updated_by} • {formatTimestamp(item.updated_at)}
                              </p>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 px-3 lg:px-4 align-middle text-right">
                          {renderDropdown(item, 'right')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Pagination Bar (Bottom of Table) */}
              <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3">
                {/* Left: Page X of Y | per page [10 v] */}
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 text-xs text-slate-500">
                  <span>
                    {isId ? (
                      <>
                        Halaman <strong className="text-slate-800">{safePage}</strong> dari{' '}
                        <strong className="text-slate-800">{totalPages}</strong>
                      </>
                    ) : (
                      <>
                        Page <strong className="text-slate-800">{safePage}</strong> of{' '}
                        <strong className="text-slate-800">{totalPages}</strong>
                      </>
                    )}
                  </span>

                  <span className="text-slate-300 select-none">|</span>

                  <div className="inline-flex items-center gap-2">
                    <span>{isId ? 'per halaman' : 'per page'}</span>
                    <div className="relative inline-flex items-center">
                      <select
                        aria-label={isId ? 'Jumlah per halaman' : 'Items per page'}
                        value={pageSize}
                        onChange={(e) => {
                          setPageSize(Number(e.target.value));
                          setCurrentPage(1);
                        }}
                        className="appearance-none h-8 pl-3 pr-7 rounded-full border border-slate-200 bg-white text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer shadow-2xs"
                      >
                        {PAGE_SIZE_OPTIONS.map((size) => (
                          <option key={size} value={size}>
                            {size}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5" />
                    </div>
                  </div>
                </div>

                {/* Right: Pill Page Navigator (< 1 2 3 4 >) */}
                <div className="inline-flex items-center gap-1 px-2 py-1 rounded-full border border-slate-200 bg-white shadow-2xs">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    aria-label={isId ? 'Halaman sebelumnya' : 'Previous page'}
                    className="w-7 h-7 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-35 disabled:hover:bg-transparent cursor-pointer disabled:cursor-not-allowed transition-colors"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>

                  {visiblePageNumbers.map((entry) =>
                    typeof entry === 'number' ? (
                      <button
                        key={entry}
                        type="button"
                        onClick={() => setCurrentPage(entry)}
                        aria-current={entry === safePage ? 'page' : undefined}
                        className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-colors cursor-pointer ${
                          entry === safePage
                            ? 'bg-[#2563eb] text-white shadow-xs'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                        }`}
                      >
                        {entry}
                      </button>
                    ) : (
                      <span
                        key={entry}
                        className="px-1 text-xs text-slate-400 select-none"
                      >
                        …
                      </span>
                    )
                  )}

                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    aria-label={isId ? 'Halaman berikutnya' : 'Next page'}
                    className="w-7 h-7 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-35 disabled:hover:bg-transparent cursor-pointer disabled:cursor-not-allowed transition-colors"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </main>

      {/* Toast Notifications */}
      <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm w-full px-4 sm:px-0 pointer-events-none">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto p-4 rounded-2xl shadow-xl border flex items-start gap-3 animate-in slide-in-from-bottom-3 duration-200 ${
              toast.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-900'
                : toast.type === 'info'
                  ? 'bg-blue-50 border-blue-200 text-blue-900'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
            }`}
          >
            {toast.type === 'error' ? (
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            ) : toast.type === 'info' ? (
              <Briefcase className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
            ) : (
              <Check className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            )}
            <div className="flex-1 text-xs">
              <h5 className="font-bold leading-snug">{toast.title}</h5>
              {toast.description && (
                <p className="mt-0.5 opacity-90 leading-relaxed">{toast.description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
              className="text-slate-400 hover:text-slate-700 shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
