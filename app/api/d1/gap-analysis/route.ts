import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/d1-server';
import { getSupabaseApiClient } from '@/utils/supabase/api';
import { getPrisma } from '@/lib/neon/prisma';
import { scaleMaxOf } from '@/modules/d4/kpi/scale';
import { KPI_DEFAULT_TARGET, getKpiCategory, weightedScore } from '@/utils/kpiScore';
import type { CertComplianceItem, GapAnalysisResponse, GapItem, KpiIndicatorItem } from '@/types/gap';
import { certMatches, getCertStatus } from '@/utils/certStatus';
import { friendlyErrorMessage } from '@/utils/d1ApiError';
import { requireD1Access } from '@/utils/d1Access';
import { callD3, D3UnavailableError } from '@/utils/d3Resilience';
import { saveGapSnapshot } from '@/utils/d1GapHistory';

type CertRequirementRow = { position_id: string; certification_name: string; is_required: boolean | null };
type ScoreRow = {
  employee_ref: string;
  employee_name: string;
  employment_status: string;
  position_id: string;
  kpi_id: string;
  score: number;
  period: string;
  is_dummy: boolean;
  note: string | null;
};
type EmployeeCertRow = { employee_id: string; title: string | null; expiry_date: string | null };

// Arahan Mas Bram (D4 14 Okt): competency gap hanya untuk trainee atau karyawan yang dipromosikan,
// dan presentasi wajib memakai nama karyawan asli.
// Trainee = karyawan baru berstatus PROBATION / INTERN di data karyawan D3.
const TRAINEE_STATUSES = ['PROBATION', 'INTERN'];
// Mode "semua": seluruh karyawan aktif (dipakai juga untuk mengecek karyawan promosi,
// karena D3 belum punya penanda promosi). Karyawan keluar tidak ikut.
const INACTIVE_STATUSES = ['RESIGNED', 'TERMINATED'];

type EmployeeRow = {
  id: string;
  employee_id: string;
  full_name: string;
  position_title: string | null;
  department_name: string | null;
  employment_status: string | null;
  join_date: string | null;
};

type PositionRow = {
  id: string;
  nama_posisi: string | null;
  status_posisi: string | null;
  d1_departments: { nama_departemen?: string } | null;
};

type KpiRow = {
  id: string;
  position_id: string;
  kpi_name: string;
  kpi_target: string | number | null;
  kpi_weight: number | null;
};

const normalize = (value: string | null | undefined) =>
  (value || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('id-ID');

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function toTarget(value: KpiRow['kpi_target']) {
  const parsed = typeof value === 'number' ? value : parseFloat(String(value ?? ''));
  return Number.isFinite(parsed) ? parsed : KPI_DEFAULT_TARGET;
}

export async function GET(request: Request) {
  try {
    // Hanya HR Manager & Admin (role HR atau Manager); lainnya 401 (belum login) / 403 Forbidden.
    const denied = await requireD1Access('view_gap');
    if (denied) return denied;

    // Data karyawan milik D3 hanya bisa dibaca user Supabase yang login.
    const searchParams = new URL(request.url).searchParams;
    const scope = searchParams.get('scope') === 'all' ? 'all' : 'trainee';
    // Default tanpa data dummy: hanya tampil jika diminta eksplisit (?dummy=1).
    const includeDummy = searchParams.get('dummy') === '1';
    const cookieStore = await cookies();
    const userClient = createClient(cookieStore);
    const { data: { user } } = await userClient.auth.getUser();
    const d1 = getSupabaseApiClient();

    // SEMENTARA (selama masalah login belum dibereskan): tanpa sesi login, data karyawan dibaca
    // dengan service role key dari .env.local. Hanya aktif di luar production.
    // TODO: hapus fallback ini setelah login Supabase dipakai untuk semua akun.
    const canUseDevFallback =
      process.env.NODE_ENV !== 'production' && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);

    if (!user && !canUseDevFallback) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'UNAUTHORIZED',
            message: 'Data karyawan butuh login akun Supabase (akun hasil Register), atau isi SUPABASE_SERVICE_ROLE_KEY di .env.local untuk pengecekan lokal.',
          },
        },
        { status: 401 }
      );
    }

    const employeeClient = user ? userClient : d1;
    // Data karyawan D3 dibaca lewat retry + circuit breaker (utils/d3Resilience.ts).
    const buildEmployeeQuery = () => {
      const base = employeeClient
        .from('d3_view_employee_360')
        .select('id, employee_id, full_name, position_title, department_name, employment_status, join_date');
      const filtered = scope === 'all'
        ? base.not('employment_status', 'in', `(${INACTIVE_STATUSES.join(',')})`)
        : base.in('employment_status', TRAINEE_STATUSES);
      return filtered.order('employee_id', { ascending: true }).returns<EmployeeRow[]>();
    };

    const [employeeRes, positionRes, kpiRes] = await Promise.all([
      callD3('d3_view_employee_360', buildEmployeeQuery),
      d1
        .from('d1_job_positions')
        .select('id, nama_posisi, status_posisi, d1_departments ( nama_departemen )')
        .neq('status_posisi', 'Deleted')
        .order('id', { ascending: true })
        .returns<PositionRow[]>(),
      d1
        .from('d1_kpi_definitions')
        .select('id, position_id, kpi_name, kpi_target, kpi_weight')
        .or('is_active.is.null,is_active.eq.true')
        .returns<KpiRow[]>(),
    ]);

    if (employeeRes.error) throw employeeRes.error;
    if (positionRes.error) throw positionRes.error;
    if (kpiRes.error) throw kpiRes.error;

    // Persyaratan sertifikasi posisi (D1) dan sertifikat milik karyawan (D3).
    const { data: certRequirementRows, error: certRequirementError } = await d1
      .from('d1_position_certifications')
      .select('position_id, certification_name, is_required')
      .is('deleted_at', null)
      .returns<CertRequirementRow[]>();
    if (certRequirementError) throw certRequirementError;
    const requirementsByPosition = new Map<string, CertRequirementRow[]>();
    for (const row of certRequirementRows || []) {
      const list = requirementsByPosition.get(row.position_id) || [];
      list.push(row);
      requirementsByPosition.set(row.position_id, list);
    }

    const employeeIds = (employeeRes.data || []).map((employee) => employee.id);
    const certsByEmployee = new Map<string, EmployeeCertRow[]>();
    let certNote: string | null = null;
    if (employeeIds.length > 0) {
      const { data: certRows, error: certError } = await callD3('view_employee_certifications', () =>
        employeeClient
          .from('view_employee_certifications')
          .select('employee_id, title, expiry_date')
          .in('employee_id', employeeIds)
          .returns<EmployeeCertRow[]>()
      );
      if (certError) {
        certNote = 'Sertifikat karyawan dari D3 tidak dapat dibaca untuk akun ini; status sertifikat dianggap "Belum Punya".';
        console.error('Gagal membaca sertifikat karyawan', { code: certError.code, message: certError.message });
      }
      for (const row of certRows || []) {
        const list = certsByEmployee.get(row.employee_id) || [];
        list.push(row);
        certsByEmployee.set(row.employee_id, list);
      }
    }

    // Karyawan D3 dicocokkan ke posisi D1 lewat NAMA posisi: D3 belum punya ID/kode posisi D1
    // (dicek: 0 kode yang cocok), jadi belum ada relasi ID. Supaya hasilnya tetap stabil:
    // nama dinormalisasi di kedua sisi (trim, huruf kecil, spasi ganda dirapikan), posisi Deleted
    // tidak pernah dipakai, dan bila beberapa posisi D1 bernama sama, posisi Active didahulukan
    // daripada Inactive; seri terakhir diputus dengan id supaya urutannya selalu sama.
    const positionRank = (position: PositionRow) => (position.status_posisi === 'Active' ? 0 : 1);
    const matchablePositions = (positionRes.data || [])
      .filter((position) => position.status_posisi !== 'Deleted')
      .sort((a, b) => positionRank(a) - positionRank(b) || a.id.localeCompare(b.id));
    const positionsByName = new Map<string, PositionRow>();
    for (const position of matchablePositions) {
      const key = normalize(position.nama_posisi);
      if (key && !positionsByName.has(key)) positionsByName.set(key, position);
    }

    const kpisByPosition = new Map<string, KpiRow[]>();
    for (const kpi of kpiRes.data || []) {
      const list = kpisByPosition.get(kpi.position_id) || [];
      list.push(kpi);
      kpisByPosition.set(kpi.position_id, list);
    }

    // Skor KPI asli: gabungan dari d1_kpi_scores dan penilaian KPI D4 (d4_kpi_assessments, status completed, skala 1-100).
    // Data uji dari tabel terpisah d1_kpi_scores_dummy hanya dimuat bila includeDummy=true.
    const SCORE_COLUMNS = 'employee_ref, employee_name, employment_status, position_id, kpi_id, score, period, note';
    const isMissingTable = (code?: string) => code === 'PGRST205' || code === '42P01';
    const prisma = getPrisma();
    const [realScoreRes, dummyScoreRes, d4AssessmentRows, d3PositionMappings] = await Promise.all([
      d1.from('d1_kpi_scores').select(SCORE_COLUMNS).order('period', { ascending: false }),
      includeDummy
        ? d1.from('d1_kpi_scores_dummy').select(SCORE_COLUMNS).order('period', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
      employeeIds.length > 0
        ? prisma.d4_kpi_assessments.findMany({
            where: { employee_id: { in: employeeIds }, status: 'completed' },
            orderBy: [{ period: 'desc' }, { created_at: 'desc' }],
            select: {
              id: true,
              employee_id: true,
              period: true,
              lines: true,
              overall_score: true,
              general_notes: true,
              definition_version: true,
            },
          }).catch(() => [])
        : Promise.resolve([]),
      prisma.d3_d1_position_mappings.findMany({
        where: { is_active: true },
        select: {
          d1_position_id: true,
          source_position_name: true,
          d3_positions: { select: { title: true } },
        },
      }).catch(() => []),
    ]);

    type D4Line = {
      indicator_order?: number;
      kpi_name?: string;
      weight_percent?: number;
      target?: string | number | null;
      raw_score?: number | null;
    };
    type D4Assessment = (typeof d4AssessmentRows)[number];

    // Ambil penilaian KPI D4 skala 1-100 terbaru per karyawan (employee_id = d3_view_employee_360.id).
    const d4AssessmentsByEmployee = new Map<string, D4Assessment>();
    for (const row of d4AssessmentRows) {
      if (scaleMaxOf(row.definition_version) !== 100) continue;
      if (!d4AssessmentsByEmployee.has(row.employee_id)) {
        d4AssessmentsByEmployee.set(row.employee_id, row);
      }
    }

    const positionsById = new Map((positionRes.data || []).map((position) => [position.id, position]));
    // Mapping posisi D3 -> D1 (memakai tabel d3_d1_position_mappings sebagai tambahan pencocokan nama).
    for (const mapping of d3PositionMappings) {
      const d1Pos = positionsById.get(mapping.d1_position_id);
      if (!d1Pos || d1Pos.status_posisi === 'Deleted') continue;
      const d3TitleKey = normalize(mapping.d3_positions?.title);
      if (d3TitleKey && !positionsByName.has(d3TitleKey)) positionsByName.set(d3TitleKey, d1Pos);
      const sourceNameKey = normalize(mapping.source_position_name);
      if (sourceNameKey && !positionsByName.has(sourceNameKey)) positionsByName.set(sourceNameKey, d1Pos);
    }

    let scoreNote: string | null = null;
    if (realScoreRes.error) {
      if (!isMissingTable(realScoreRes.error.code)) throw realScoreRes.error;
      scoreNote = 'Tabel skor KPI (d1_kpi_scores) belum ada. Jalankan migrasi 20261109_d1_kpi_scores.sql.';
    }
    // Tabel dummy boleh tidak ada (mis. sudah dihapus sebelum presentasi).
    if (dummyScoreRes.error && !isMissingTable(dummyScoreRes.error.code)) throw dummyScoreRes.error;

    const scoreRows: ScoreRow[] = [
      ...((realScoreRes.data || []) as Omit<ScoreRow, 'is_dummy'>[]).map((row) => ({ ...row, is_dummy: false })),
      ...((dummyScoreRes.data || []) as Omit<ScoreRow, 'is_dummy'>[]).map((row) => ({ ...row, is_dummy: true })),
    ];

    // Ambil skor periode terbaru untuk setiap (karyawan, indikator).
    // Kunci diberi awalan sumber supaya skor asli dan skor dummy tidak pernah tercampur.
    const scoreKey = (isDummy: boolean, employeeRef: string) => `${isDummy ? 'dummy' : 'real'}:${employeeRef}`;
    const latestScores = new Map<string, Map<string, ScoreRow>>();
    for (const row of scoreRows) {
      const key = scoreKey(row.is_dummy, row.employee_ref);
      const byKpi = latestScores.get(key) || new Map<string, ScoreRow>();
      if (!byKpi.has(row.kpi_id)) byKpi.set(row.kpi_id, row);
      latestScores.set(key, byKpi);
    }

    type BuildInput = {
      key: string;
      employeeUuid?: string;
      employeeId: string;
      name: string;
      status: string;
      joinDate: string | null;
      position: PositionRow | null;
      fallbackPositionTitle: string | null;
      fallbackDepartment: string | null;
      ownedCerts: EmployeeCertRow[];
      isDummy: boolean;
    };

    const buildItem = (input: BuildInput): GapItem => {
      const { position } = input;
      const kpis = position ? kpisByPosition.get(position.id) || [] : [];
      const scores = latestScores.get(scoreKey(input.isDummy, input.employeeId));
      const d4Assessment = !input.isDummy && input.employeeUuid ? d4AssessmentsByEmployee.get(input.employeeUuid) : undefined;
      const d4Lines: D4Line[] = Array.isArray(d4Assessment?.lines) ? (d4Assessment.lines as D4Line[]) : [];

      let indicators: KpiIndicatorItem[] = [];
      let totalWeight = kpis.reduce((sum, kpi) => sum + Number(kpi.kpi_weight || 0), 0);
      let kpiScore: number | null = null;
      let note: string | null = null;
      let scorePeriod: string | null = null;

      // 1. Jika ada skor asli di d1_kpi_scores (atau dummy saat mode dummy), pakai indikator D1 + skor tersebut.
      if (scores && scores.size > 0) {
        indicators = kpis.map((kpi) => {
          const target = toTarget(kpi.kpi_target);
          const weight = Number(kpi.kpi_weight || 0);
          const score = scores.get(kpi.id)?.score ?? null;
          return {
            id: kpi.id,
            kpi_name: kpi.kpi_name,
            target,
            weight,
            score,
            gap: score === null ? null : Math.round((score - target) * 10) / 10,
            weighted_score: score === null ? null : weightedScore(score, weight),
            status: getKpiCategory(score),
          };
        });
        const allScored = indicators.length > 0 && indicators.every((ind) => ind.score !== null);
        kpiScore = allScored && totalWeight > 0
          ? Math.round((indicators.reduce((acc, ind) => acc + (ind.score as number) * ind.weight, 0) / totalWeight) * 10) / 10
          : null;
        const anyScore = [...scores.values()][0];
        note = anyScore?.note ?? null;
        scorePeriod = anyScore?.period ?? null;
      } else if (d4Assessment && d4Lines.length > 0) {
        // 2. Sumber utama data nyata: penilaian KPI terbaru dari D4 (d4_kpi_assessments).
        const d4ByName = new Map<string, D4Line>();
        for (const line of d4Lines) {
          const nameKey = normalize(line.kpi_name);
          if (nameKey && !d4ByName.has(nameKey)) d4ByName.set(nameKey, line);
        }

        const matchedAllD1 = kpis.length > 0 && kpis.every((kpi) => d4ByName.has(normalize(kpi.kpi_name)));
        if (matchedAllD1) {
          indicators = kpis.map((kpi) => {
            const target = toTarget(kpi.kpi_target);
            const weight = Number(kpi.kpi_weight || 0);
            const rawScore = d4ByName.get(normalize(kpi.kpi_name))?.raw_score;
            const score = typeof rawScore === 'number' && Number.isFinite(rawScore) ? rawScore : null;
            return {
              id: kpi.id,
              kpi_name: kpi.kpi_name,
              target,
              weight,
              score,
              gap: score === null ? null : Math.round((score - target) * 10) / 10,
              weighted_score: score === null ? null : weightedScore(score, weight),
              status: getKpiCategory(score),
            };
          });
        } else {
          // Gunakan indikator langsung dari scorecard D4 agar seluruh hasil penilaian D4 tetap terbaca akurat.
          indicators = d4Lines.map((line, index) => {
            const target = toTarget(line.target ?? KPI_DEFAULT_TARGET);
            const weight = Number(line.weight_percent || 0);
            const rawScore = line.raw_score;
            const score = typeof rawScore === 'number' && Number.isFinite(rawScore) ? rawScore : null;
            return {
              id: `d4-${d4Assessment.id}-${line.indicator_order ?? index + 1}`,
              kpi_name: line.kpi_name || `KPI ${index + 1}`,
              target,
              weight,
              score,
              gap: score === null ? null : Math.round((score - target) * 10) / 10,
              weighted_score: score === null ? null : weightedScore(score, weight),
              status: getKpiCategory(score),
            };
          });
          totalWeight = indicators.reduce((sum, ind) => sum + ind.weight, 0);
        }

        const overallNum = d4Assessment.overall_score !== null ? Number(d4Assessment.overall_score) : null;
        if (overallNum !== null && Number.isFinite(overallNum)) {
          kpiScore = Math.round(overallNum * 10) / 10;
        } else {
          const allScored = indicators.length > 0 && indicators.every((ind) => ind.score !== null);
          kpiScore = allScored && totalWeight > 0
            ? Math.round((indicators.reduce((acc, ind) => acc + (ind.score as number) * ind.weight, 0) / totalWeight) * 10) / 10
            : null;
        }
        note = d4Assessment.general_notes?.trim() || null;
        scorePeriod = `${d4Assessment.period}-01`;
      } else {
        // 3. Belum ada skor di D1 maupun D4: tampilkan target indikator D1 dengan status "Belum Dinilai".
        indicators = kpis.map((kpi) => {
          const target = toTarget(kpi.kpi_target);
          const weight = Number(kpi.kpi_weight || 0);
          return {
            id: kpi.id,
            kpi_name: kpi.kpi_name,
            target,
            weight,
            score: null,
            gap: null,
            weighted_score: null,
            status: getKpiCategory(null),
          };
        });
      }

      const kpiTarget = indicators.length === 0
        ? KPI_DEFAULT_TARGET
        : totalWeight > 0
          ? Math.round((indicators.reduce((acc, ind) => acc + ind.target * ind.weight, 0) / totalWeight) * 10) / 10
          : Math.round((indicators.reduce((acc, ind) => acc + ind.target, 0) / indicators.length) * 10) / 10;

      const certifications: CertComplianceItem[] = (position ? requirementsByPosition.get(position.id) || [] : []).map((req) => {
        const owned = input.ownedCerts
          .filter((cert) => certMatches(req.certification_name, cert.title))
          .sort((a, b) => String(b.expiry_date || '9999').localeCompare(String(a.expiry_date || '9999')))[0];
        return {
          requirement: req.certification_name,
          is_required: req.is_required !== false,
          status: owned ? getCertStatus(owned.expiry_date) : 'Belum Punya',
          employee_cert_title: owned?.title ?? null,
          expiry_date: owned?.expiry_date ?? null,
        };
      });

      return {
        id: input.key,
        certifications,
        cert_issue_count: certifications.filter(
          (cert) => cert.is_required && (cert.status === 'Kedaluwarsa' || cert.status === 'Belum Punya')
        ).length,
        employee_id: input.employeeId,
        employee_name: input.name,
        avatar_initials: initials(input.name),
        employment_status: input.status,
        join_date: input.joinDate,
        position_id: position?.id || null,
        position_name: position?.nama_posisi || input.fallbackPositionTitle || '-',
        department: position?.d1_departments?.nama_departemen || input.fallbackDepartment || '-',
        kpi_defined: indicators.length > 0,
        total_weight: totalWeight,
        kpi_target: kpiTarget,
        kpi_score: kpiScore,
        gap: kpiScore === null ? null : Math.round((kpiScore - kpiTarget) * 10) / 10,
        status: getKpiCategory(kpiScore),
        indicators,
        is_dummy: input.isDummy,
        note,
        score_period: scorePeriod,
      };
    };

    const realItems: GapItem[] = (employeeRes.data || []).map((employee) =>
      buildItem({
        key: `gap-${employee.id}`,
        employeeUuid: employee.id,
        employeeId: employee.employee_id,
        name: employee.full_name,
        status: employee.employment_status || '',
        joinDate: employee.join_date,
        position: positionsByName.get(normalize(employee.position_title)) || null,
        fallbackPositionTitle: employee.position_title,
        fallbackDepartment: employee.department_name,
        ownedCerts: certsByEmployee.get(employee.id) || [],
        isDummy: false,
      })
    );

    // Karyawan dummy: dikelompokkan dari baris tabel d1_kpi_scores_dummy, disaring sesuai scope yang sama.
    const realIds = new Set(realItems.map((item) => item.employee_id));
    const dummyEmployees = new Map<string, ScoreRow>();
    for (const row of scoreRows) {
      if (!row.is_dummy || realIds.has(row.employee_ref) || dummyEmployees.has(row.employee_ref)) continue;
      const status = row.employment_status.toUpperCase();
      const inScope = scope === 'all' ? !INACTIVE_STATUSES.includes(status) : TRAINEE_STATUSES.includes(status);
      if (inScope) dummyEmployees.set(row.employee_ref, row);
    }
    const dummyItems: GapItem[] = includeDummy
      ? [...dummyEmployees.values()].map((row) =>
          buildItem({
            key: `gap-dummy-${row.employee_ref}`,
            employeeId: row.employee_ref,
            name: row.employee_name,
            status: row.employment_status.toUpperCase(),
            joinDate: null,
            position: positionsById.get(row.position_id) || null,
            fallbackPositionTitle: null,
            fallbackDepartment: null,
            ownedCerts: [],
            isDummy: true,
          })
        )
      : [];

    const items = [...realItems, ...dummyItems];
    // Snapshot bulanan ke d1_gap_analysis_history (retensi 24 bulan). Gagal simpan tidak menggagalkan halaman.
    const historyNote = await saveGapSnapshot(d1, items);
    const scoreSourceAvailable = (realScoreRes.data || []).length > 0 || d4AssessmentsByEmployee.size > 0;

    const response: GapAnalysisResponse = {
      items,
      meta: {
        scope,
        total_trainees: items.length,
        without_kpi: items.filter((item) => !item.kpi_defined).length,
        score_source_available: scoreSourceAvailable,
        include_dummy: includeDummy,
        dummy_count: dummyEmployees.size,
        notes: [
          ...(user ? [] : ['Mode pengecekan lokal: data karyawan dibaca tanpa login (service role key). Jangan dipakai di production.']),
          scope === 'all'
            ? 'Menampilkan semua karyawan aktif di data D3 (bukan hanya trainee). Aturan Mas Bram: gap utamanya untuk trainee dan karyawan promosi.'
            : 'Daftar diambil dari data karyawan D3 dengan status PROBATION atau INTERN (trainee).',
          ...(user ? ['Data karyawan yang terlihat mengikuti hak akses akun yang login di D3.'] : []),
          ...(certNote ? [certNote] : []),
          'Karyawan yang dipromosikan belum bisa ditarik otomatis karena data promosi belum ada di D3.',
          ...(scoreNote ? [scoreNote] : []),
          ...(dummyEmployees.size > 0
            ? [`${dummyEmployees.size} karyawan DUMMY dari tabel d1_kpi_scores_dummy ${includeDummy ? 'ikut ditampilkan' : 'disembunyikan'}. Mas Bram: presentasi wajib memakai nama karyawan asli, jadi sembunyikan data dummy saat presentasi.`]
            : []),
          'Skor KPI nyata diambil otomatis dari penilaian D4 (d4_kpi_assessments) dan tabel d1_kpi_scores. Karyawan tanpa penilaian tampil "Belum Dinilai".',
          ...(historyNote ? [historyNote] : []),
        ],
      },
    };

    return NextResponse.json({ success: true, data: response });
  } catch (err: unknown) {
    if (err instanceof D3UnavailableError) {
      return NextResponse.json(
        { success: false, error: { code: 'D3_UNAVAILABLE', message: err.message } },
        { status: 503, headers: { 'Retry-After': String(err.retryAfterSeconds) } }
      );
    }
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: friendlyErrorMessage(err),
        },
      },
      { status: 500 }
    );
  }
}
