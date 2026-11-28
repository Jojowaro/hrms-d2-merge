import type { KpiStatus } from "@/utils/kpiScore";
import type { CertStatus } from "@/utils/certStatus";

export interface CertComplianceItem {
  requirement: string;
  is_required: boolean;
  status: CertStatus;
  employee_cert_title: string | null;
  expiry_date: string | null;
}

export interface KpiIndicatorItem {
  id: string;
  kpi_name: string;
  target: number;
  weight: number;
  /** Skor aktual dari penilaian KPI (D4). null = belum ada skor. */
  score: number | null;
  gap: number | null;
  weighted_score: number | null;
  status: KpiStatus;
}

export interface GapItem {
  id: string;
  employee_id: string;
  employee_name: string;
  avatar_initials: string;
  employment_status: string;
  join_date: string | null;
  position_id: string | null;
  position_name: string;
  department: string;
  /** false bila posisi karyawan belum punya definisi KPI di D1. */
  kpi_defined: boolean;
  total_weight: number;
  /** Target KPI posisi (rata-rata tertimbang target indikator, default 85). */
  kpi_target: number;
  /** Skor KPI aktual (tertimbang). null = belum ada skor dari D4. */
  kpi_score: number | null;
  gap: number | null;
  status: KpiStatus;
  indicators: KpiIndicatorItem[];
  /** Kepatuhan sertifikat karyawan terhadap persyaratan posisi. */
  certifications: CertComplianceItem[];
  /** Jumlah sertifikat wajib yang kedaluwarsa atau belum dimiliki. */
  cert_issue_count: number;
  /** true = karyawan fiktif dari tabel d1_kpi_scores_dummy. */
  is_dummy: boolean;
  /** Catatan dari data skor (mis. "Trainee bulan ke-2"). */
  note: string | null;
  /** Periode skor KPI (awal bulan), null bila belum dinilai. */
  score_period: string | null;
}

export interface GapAnalysisResponse {
  items: GapItem[];
  meta: {
    scope: 'trainee' | 'all';
    total_trainees: number;
    without_kpi: number;
    score_source_available: boolean;
    include_dummy: boolean;
    dummy_count: number;
    notes: string[];
  };
}
