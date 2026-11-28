"use client";

import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { AlertCircle, Award, FileSpreadsheet, FileText, Layers, LineChart, Loader2, Save, Settings, Sheet } from "lucide-react";
import { usePosisiKompetensiRole } from "@/components/posisi-kompetensi/PosisiKompetensiShell";
import { exportPositionsToCSV, exportPositionsToExcel, exportPositionsToPDF } from "@/utils/exportPositions";
import { exportKpiToCSV, exportKpiToExcel, exportKpiToPDF } from "@/utils/exportKpi";
import { exportGapToCSV, exportGapToExcel, exportGapToPDF } from "@/utils/exportGapAnalysis";
import type { PositionItem } from "@/types/posisi";
import type { GapItem } from "@/types/gap";
import type { KpiRow, PositionKpiGroup } from "@/app/manajemen-posisi-dan-kompetensi/kpi/page";
import { notify as swalNotify } from "@/utils/d1Alert";
import MonthDayPicker from "@/components/posisi-kompetensi/MonthDayPicker";
import EmailListInput, { withTrailingEmpty } from "@/components/posisi-kompetensi/EmailListInput";
import { translate, useLanguage } from "@/utils/i18n/d1Language";
import { fetchAllPositions } from "@/utils/fetchAllPositions";
import { LaporanPageSkeleton } from "@/components/posisi-kompetensi/PageSkeletons";
import { NumberSkeleton, Skeleton } from "@/components/posisi-kompetensi/Skeleton";

type Frequency = "HARIAN" | "MINGGUAN" | "BULANAN";

interface ReportSettings {
  enabled: boolean;
  frequency: Frequency;
  day_of_week: number;
  day_of_month: number;
  send_time: string;
  recipients: string[];
  updated_by?: string | null;
  changed_by_name?: string | null;
  updated_at?: string | null;
}

const DAYS = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];

const DEFAULT_SETTINGS: ReportSettings = {
  enabled: false,
  frequency: "MINGGUAN",
  day_of_week: 1,
  day_of_month: 1,
  send_time: "08:00",
  recipients: [],
};

type ExportFormat = "csv" | "excel" | "pdf";

function ReportCard({
  title,
  description,
  icon: Icon,
  totalLabel,
  total,
  loading,
  onExport,
}: {
  title: string;
  description: string;
  icon: ComponentType<{ size?: number }>;
  totalLabel: string;
  total: number;
  loading: boolean;
  onExport: (format: ExportFormat) => void;
}) {
  const disabled = loading || total === 0;
  const buttonClass =
    "inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-40";
  return (
    <div className="flex flex-col gap-4 rounded-xl border border-[#becabd]/45 bg-white p-5 shadow-sm md:flex-row md:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#eaf7f0] text-[#069494]">
          <Icon size={20} />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-bold uppercase tracking-wide text-[#121b2e]">{title}</h2>
          <p className="mt-0.5 text-xs text-[#4d5f81]">{description}</p>
        </div>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between md:justify-end md:gap-4">
        <div className="text-left md:w-40 md:text-right">
          <p className="text-[11px] font-semibold text-[#4d5f81]">{totalLabel}</p>
          <div className="mt-0.5 h-8 text-2xl font-bold text-[#121b2e]">
            {loading ? <NumberSkeleton className="mt-1 h-7 w-14 md:ml-auto" /> : total}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:flex">
          <button type="button" disabled={disabled} onClick={() => onExport("csv")} className={`${buttonClass} border-[#becabd]/80 text-[#1e3765] hover:bg-[#f1f3ff]`}>
            <FileText size={14} /> CSV
          </button>
          <button type="button" disabled={disabled} onClick={() => onExport("excel")} className={`${buttonClass} border-[#bbf0d2] text-[#16834b] hover:bg-[#eaf7f0]`}>
            <FileSpreadsheet size={14} /> Excel
          </button>
          <button type="button" disabled={disabled} onClick={() => onExport("pdf")} className={`${buttonClass} border-[#fecaca] text-[#d64545] hover:bg-[#fff1f2]`}>
            <Sheet size={14} /> PDF
          </button>
        </div>
      </div>
    </div>
  );
}

function SettingRow({ label, children, alignTop = false }: { label: string; children: ReactNode; alignTop?: boolean }) {
  return (
    <div className={`flex flex-col gap-1.5 border-b border-[#becabd]/25 py-3 last:border-b-0 sm:flex-row sm:justify-between ${alignTop ? "sm:items-start" : "sm:items-center"}`}>
      <span className={`text-xs font-bold text-[#3f4940] ${alignTop ? "sm:pt-2" : ""}`}>{label}</span>
      <div className="w-full sm:w-72">{children}</div>
    </div>
  );
}

function LaporanContent() {
  const { canEdit } = usePosisiKompetensiRole();
  const { t, locale } = useLanguage();

  const [loading, setLoading] = useState(true);
  const [positions, setPositions] = useState<PositionItem[]>([]);
  const [kpiGroups, setKpiGroups] = useState<PositionKpiGroup[]>([]);
  const [gapItems, setGapItems] = useState<GapItem[]>([]);

  const [settings, setSettings] = useState<ReportSettings>(DEFAULT_SETTINGS);
  // Satu field per email; selalu ada satu field kosong di akhir untuk menambah email.
  const [recipientInputs, setRecipientInputs] = useState<string[]>([""]);
  const [settingsLoading, setSettingsLoading] = useState(true);
  const [settingsError, setSettingsError] = useState("");
  const [saving, setSaving] = useState(false);

  // Notifikasi SweetAlert2 (toast kanan atas, sudut 16px).
  const notify = (type: "success" | "error", message: string) => {
    swalNotify(message, type);
  };

  // Pesan server berbahasa Indonesia; pesan yang memuat nilai dipetakan ke pola kamus.
  const translateMessage = (message: string) => {
    const invalidEmail = /^Email tidak valid: (.+)$/.exec(message);
    if (invalidEmail) return t("Email tidak valid: {email}", { email: invalidEmail[1] });
    const maxRecipients = /^Maksimal (\d+) email penerima\.$/.exec(message);
    if (maxRecipients) return t("Maksimal {count} email penerima.", { count: maxRecipients[1] });
    return t(message);
  };

  useEffect(() => {
    let active = true;
    async function loadReports() {
      try {
        // Semua posisi (bukan hanya 100 pertama) supaya laporan tidak terpotong diam-diam.
        const [posData, kpiRes, gapRes] = await Promise.all([
          fetchAllPositions<PositionItem>(),
          fetch("/api/d1/kpi").then((r) => r.json()),
          fetch("/api/d1/gap-analysis?scope=all").then((r) => r.json()),
        ]);
        if (!active) return;
        const visible = posData.filter((p) => p.status_posisi !== "Deleted");
        const kpiData: (KpiRow & { position_id?: string })[] = kpiRes.success ? kpiRes.data : [];
        const groups: PositionKpiGroup[] = visible
          .map((pos) => {
            const kpis = kpiData.filter((k) => k.position_id === pos.id);
            return {
              position_id: pos.id,
              positionName: pos.nama_posisi || pos.name || "",
              department: pos.departemen || pos.department || "",
              kpis,
              totalWeight: kpis.reduce((sum, k) => sum + Number(k.kpi_weight ?? k.bobot_kpi ?? 0), 0),
            };
          })
          .filter((group) => group.kpis.length > 0);
        setPositions(visible);
        setKpiGroups(groups);
        setGapItems(gapRes.success ? gapRes.data.items : []);
      } catch {
        if (active) notify("error", translate("Gagal memuat data laporan."));
      } finally {
        if (active) setLoading(false);
      }
    }
    async function loadSettings() {
      try {
        const json = await fetch("/api/d1/report-settings").then((r) => r.json());
        if (!active) return;
        if (!json.success) throw new Error(json.error?.message || "Gagal memuat pengaturan.");
        if (json.data) {
          const data = { ...DEFAULT_SETTINGS, ...json.data, send_time: String(json.data.send_time || "08:00").slice(0, 5) };
          setSettings(data);
          setRecipientInputs(withTrailingEmpty(data.recipients || []));
        }
      } catch (err) {
        if (active) setSettingsError(err instanceof Error ? err.message : "Gagal memuat pengaturan.");
      } finally {
        if (active) setSettingsLoading(false);
      }
    }
    loadReports();
    loadSettings();
    return () => {
      active = false;
    };
  }, []);

  const totalKpi = kpiGroups.reduce((sum, group) => sum + group.kpis.length, 0);

  const exportPositions = (format: ExportFormat) => {
    if (format === "csv") exportPositionsToCSV(positions);
    else if (format === "excel") exportPositionsToExcel(positions);
    else exportPositionsToPDF(positions);
  };
  const exportKpi = (format: ExportFormat) => {
    if (format === "csv") exportKpiToCSV(kpiGroups);
    else if (format === "excel") exportKpiToExcel(kpiGroups);
    else exportKpiToPDF(kpiGroups);
  };
  const exportGap = (format: ExportFormat) => {
    if (format === "csv") exportGapToCSV(gapItems);
    else if (format === "excel") exportGapToExcel(gapItems);
    else exportGapToPDF(gapItems);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/d1/report-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...settings, recipients: recipientInputs.map((email) => email.trim()).filter(Boolean) }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || "Gagal menyimpan pengaturan.");
      const data = { ...DEFAULT_SETTINGS, ...json.data, send_time: String(json.data.send_time || "08:00").slice(0, 5) };
      setSettings(data);
      setRecipientInputs(withTrailingEmpty(data.recipients || []));
      notify("success", t("Pengaturan ekspor otomatis tersimpan."));
    } catch (err) {
      notify("error", translateMessage(err instanceof Error ? err.message : "Gagal menyimpan pengaturan."));
    } finally {
      setSaving(false);
    }
  };

  const disabled = !canEdit || settingsLoading || saving || !!settingsError;
  const fieldClass =
    "w-full rounded-lg border border-[#becabd]/60 bg-white px-3 py-2 text-xs font-semibold text-[#1e3765] outline-none focus:border-[#069494] disabled:bg-[#f7f8ff] disabled:opacity-70";
  const lastUpdatedDate = settings.updated_at
    ? new Date(settings.updated_at).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" })
    : null;
  const lastUpdated = lastUpdatedDate
    ? settings.changed_by_name
      ? t("Terakhir diubah {date} oleh {name}", { date: lastUpdatedDate, name: settings.changed_by_name })
      : t("Terakhir diubah {date}", { date: lastUpdatedDate })
    : null;

  // Muat pertama: tampilkan skeleton satu halaman penuh (bukan hanya tabel/kartu).
  if (loading && settingsLoading) return <LaporanPageSkeleton />;

  return (
    <div className="space-y-6">

      <div className="border-b border-[#d9e2fc] pb-5">
        <h1 className="text-2xl font-bold tracking-tight text-[#121b2e]">{t("Laporan & Ekspor Data")}</h1>
        <p className="mt-1 text-sm text-[#4d5f81]">{t("Unduh dan kelola laporan HRMS dalam berbagai format.")}</p>
      </div>

      <div className="space-y-4">
        <ReportCard
          title={t("Laporan Posisi Pekerjaan")}
          description={t("Kode, nama, departemen, status, dan deskripsi posisi.")}
          icon={Layers}
          totalLabel={t("Total Posisi")}
          total={positions.length}
          loading={loading}
          onExport={exportPositions}
        />
        <ReportCard
          title={t("Laporan KPI")}
          description={t("Indikator, target, dan bobot KPI per posisi.")}
          icon={Award}
          totalLabel={t("Total KPI")}
          total={totalKpi}
          loading={loading}
          onExport={exportKpi}
        />
        <ReportCard
          title={t("Laporan Gap Analysis")}
          description={t("Skor KPI karyawan, gap terhadap target, dan status.")}
          icon={LineChart}
          totalLabel={t("Total Karyawan Dinilai")}
          total={gapItems.length}
          loading={loading}
          onExport={exportGap}
        />
      </div>

      <div className="rounded-xl border border-[#becabd]/45 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex items-center gap-2 border-b border-[#becabd]/35 pb-3">
          <Settings size={18} className="text-[#069494]" />
          <h2 className="text-sm font-bold uppercase tracking-wide text-[#121b2e]">{t("Pengaturan Ekspor Otomatis")}</h2>
        </div>

        {settingsError ? (
          <p className="mt-4 flex items-center gap-2 rounded-lg border border-[#fecaca] bg-[#fff1f2] px-4 py-3 text-xs font-semibold text-[#d64545]">
            <AlertCircle size={15} /> {translateMessage(settingsError)}
          </p>
        ) : settingsLoading ? (
          <div className="mt-2" role="status" aria-busy="true">
            <span className="sr-only">{t("Memuat pengaturan...")}</span>
            {[0, 1, 2, 3, 4].map((row) => (
              <div key={row} aria-hidden="true" className="flex flex-col gap-2 border-b border-[#becabd]/25 py-3 last:border-b-0 sm:flex-row sm:items-center sm:justify-between">
                <Skeleton className="h-3.5 w-32" />
                <Skeleton className={`h-9 ${row === 0 ? "w-11 rounded-full" : "w-full sm:w-72"}`} />
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-2">
            <SettingRow label={t("Status Pengiriman")}>
              <div className="flex justify-start sm:justify-end">
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.enabled}
                  aria-label={t("Status pengiriman")}
                  disabled={disabled}
                  onClick={() => setSettings((s) => ({ ...s, enabled: !s.enabled }))}
                  className={`relative inline-flex h-7 w-14 items-center rounded-full transition-colors duration-300 ease-in-out disabled:cursor-not-allowed disabled:opacity-60 ${
                    settings.enabled ? "bg-[#16834b]" : "bg-[#becabd]"
                  }`}
                >
                  <span
                    className={`absolute left-1 size-5 rounded-full bg-white shadow transition-transform duration-300 ease-in-out ${
                      settings.enabled ? "translate-x-7" : "translate-x-0"
                    }`}
                  />
                  <span className={`w-full px-2 text-[9px] font-bold text-white ${settings.enabled ? "text-left" : "text-right"}`}>
                    {settings.enabled ? "ON" : "OFF"}
                  </span>
                </button>
              </div>
            </SettingRow>
            <SettingRow label={t("Frekuensi")}>
              <select
                value={settings.frequency}
                disabled={disabled}
                onChange={(e) => setSettings((s) => ({ ...s, frequency: e.target.value as Frequency }))}
                className={fieldClass}
              >
                <option value="HARIAN">{t("Harian")}</option>
                <option value="MINGGUAN">{t("Mingguan")}</option>
                <option value="BULANAN">{t("Bulanan")}</option>
              </select>
            </SettingRow>
            {settings.frequency === "MINGGUAN" && (
              <SettingRow label={t("Hari Pengiriman")}>
                <select
                  value={settings.day_of_week}
                  disabled={disabled}
                  onChange={(e) => setSettings((s) => ({ ...s, day_of_week: Number(e.target.value) }))}
                  className={fieldClass}
                >
                  {DAYS.map((day, index) => (
                    <option key={day} value={index + 1}>{t(day)}</option>
                  ))}
                </select>
              </SettingRow>
            )}
            {settings.frequency === "BULANAN" && (
              <SettingRow label={t("Tanggal Pengiriman")}>
                <MonthDayPicker
                  value={settings.day_of_month}
                  disabled={disabled}
                  onChange={(day) => setSettings((s) => ({ ...s, day_of_month: day }))}
                />
              </SettingRow>
            )}
            <SettingRow label={t("Waktu Pengiriman (WIB)")}>
              <input
                type="time"
                value={settings.send_time}
                disabled={disabled}
                onChange={(e) => setSettings((s) => ({ ...s, send_time: e.target.value }))}
                className={fieldClass}
              />
            </SettingRow>
            <SettingRow label={t("Email Penerima")} alignTop>
              <EmailListInput values={recipientInputs} onChange={setRecipientInputs} disabled={disabled} />
            </SettingRow>
          </div>
        )}

        <div className="mt-3 flex flex-col-reverse gap-3 border-t border-[#becabd]/35 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[11px] text-[#4d5f81]">{lastUpdated ?? ""}</p>
          {canEdit && !settingsError && (
            <button
              type="button"
              onClick={handleSave}
              disabled={disabled}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#16834b] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#006838] disabled:opacity-50"
            >
              {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} {t("Simpan Pengaturan")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function LaporanPage() {
  return (
    <LaporanContent />
  );
}
