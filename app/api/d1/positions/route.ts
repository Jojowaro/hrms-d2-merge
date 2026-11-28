import { NextResponse } from 'next/server';
import { requireD1Access } from '@/utils/d1Access';
import { getSupabaseApiClient } from '@/utils/supabase/api';
import { logActivity } from '@/utils/d1ActivityLog';
import { getActiveDepartmentName, validateHierarchy } from '@/utils/d1PositionHierarchy';
import { friendlyErrorMessage } from '@/utils/d1ApiError';

type SupabaseApi = ReturnType<typeof getSupabaseApiClient>;

// Kode posisi berurutan JP001, JP002, ... (bukan angka acak).
async function nextJobCode(supabase: SupabaseApi) {
  const { data, error } = await supabase.from('d1_job_positions').select('job_code');
  if (error) throw error;
  const max = (data || []).reduce((highest, row) => {
    const match = /^JP-?(\d+)$/i.exec(String(row.job_code || '').trim());
    // Abaikan kode acak lama berformat JP-1234 supaya urutan tetap rapi.
    if (!match || String(row.job_code).includes('-')) return highest;
    return Math.max(highest, Number(match[1]));
  }, 0);
  return `JP${String(max + 1).padStart(3, '0')}`;
}

const baseName = (name: string) => name.trim().replace(/\s+\d+$/, '').replace(/\s+/g, ' ').toLocaleLowerCase('id-ID');

// Arahan Mas Bram: posisi sama yang ditambah diberi nomor berikutnya (mis. "Sales Administration Associate 2").
async function suggestNumberedName(supabase: SupabaseApi, name: string) {
  const { data, error } = await supabase.from('d1_job_positions').select('nama_posisi');
  if (error) throw error;
  const matches = (data || [])
    .map((row) => String(row.nama_posisi || '').trim())
    .filter((existing) => baseName(existing) === baseName(name));
  if (matches.length === 0) return null;
  // Pakai penulisan nama yang sudah ada di data, bukan ketikan user.
  const base = matches[0].replace(/\s+\d+$/, '');
  const used = matches.map((existing) => Number(/\s(\d+)$/.exec(existing)?.[1] || 1));
  return `${base} ${Math.max(...used) + 1}`;
}

export async function GET(request: Request) {
  try {
    const supabase = getSupabaseApiClient();
    const { searchParams } = new URL(request.url);
    // Nilai tidak valid (mis. "abc") jatuh ke default, bukan NaN.
    const page = Math.max(1, parseInt(searchParams.get('page') || '1') || 1);
    const limit = Math.min(Math.max(1, parseInt(searchParams.get('limit') || '10') || 10), 100);
    const departmentId = searchParams.get('id_departments') || searchParams.get('department');
    const status = searchParams.get('status') || searchParams.get('status_posisi');
    const search = searchParams.get('search');
    
    const start = (page - 1) * limit;
    const end = start + limit - 1;

    let query = supabase
      .from('d1_job_positions')
      .select('*, d1_departments ( id, nama_departemen )', { count: 'exact' });

    if (departmentId && departmentId !== 'ALL') {
      query = query.eq('id_departments', departmentId);
    }
    if (status && status !== 'ALL') {
      query = query.eq('status_posisi', status);
    }
    // Karakter , ( ) * % \ punya arti khusus di filter or() PostgREST, jadi dibuang dari kata kunci.
    const keyword = (search || '').replace(/[,()*%\\]/g, ' ').trim();
    if (keyword) {
      query = query.or(`nama_posisi.ilike.%${keyword}%,job_code.ilike.%${keyword}%`);
    }

    const { data, count, error } = await query.order('created_at', { ascending: false }).range(start, end);

    if (error) throw error;

    const positions = (data || []).map((position) => ({
      ...position,
      departemen: (position.d1_departments as { nama_departemen?: string } | null)?.nama_departemen || '',
    }));

    return NextResponse.json({
      success: true,
      data: {
        total: count || 0,
        page: page,
        limit: limit,
        positions
      }
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: { code: 'INTERNAL_SERVER_ERROR', message: friendlyErrorMessage(err) } },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const denied = await requireD1Access('edit');
    if (denied) return denied;
    const supabase = getSupabaseApiClient();
    const body = await request.json();
    
    const namaPosisi = body.nama_posisi || body.name || body.title;
    const departmentId = body.id_departments;
    const deskripsi = body.deskripsi_posisi || body.deskripsi || body.description;
    const statusPosisi = body.status_posisi || body.status || 'Active';
    const requestedCode = body.job_code || body.position_code;
    const levelJabatan = body.level_jabatan || null;
    const reportsTo = body.reports_to_position_id || null;

    if (!namaPosisi || !departmentId) {
      return NextResponse.json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Validation failed',
          details: [{ field: 'all', message: 'Nama posisi dan departemen wajib diisi' }]
        }
      }, { status: 400 });
    }

    const departmentName = await getActiveDepartmentName(supabase, String(departmentId));
    if (!departmentName) {
      return NextResponse.json(
        { success: false, error: { code: 'VALIDATION_ERROR', message: 'Departemen tidak ditemukan atau sudah dihapus' } },
        { status: 400 }
      );
    }

    const hierarchyError = await validateHierarchy(supabase, { positionId: null, level: levelJabatan, reportsTo });
    if (hierarchyError) {
      return NextResponse.json({ success: false, error: { code: 'VALIDATION_ERROR', message: hierarchyError } }, { status: 400 });
    }

    // Nama posisi tidak boleh kembar; sarankan nomor berikutnya bila sudah ada.
    const { data: sameName, error: sameNameError } = await supabase
      .from('d1_job_positions')
      .select('id')
      .ilike('nama_posisi', String(namaPosisi).trim())
      .limit(1);
    if (sameNameError) throw sameNameError;
    if ((sameName || []).length > 0) {
      const suggestion = await suggestNumberedName(supabase, String(namaPosisi));
      return NextResponse.json({
        success: false,
        error: {
          code: 'CONFLICT',
          message: `Posisi "${String(namaPosisi).trim()}" sudah ada. Untuk posisi yang sama, gunakan nomor berikutnya: "${suggestion}".`,
          suggestion,
        }
      }, { status: 409 });
    }

    const jobCode = typeof requestedCode === 'string' && requestedCode.trim()
      ? requestedCode.trim()
      : await nextJobCode(supabase);

    const payload: Record<string, any> = {
      nama_posisi: String(namaPosisi).trim(),
      id_departments: departmentId,
      // Kolom teks lama (NOT NULL) ikut diisi supaya konsisten dengan id_departments.
      departemen: departmentName,
      status_posisi: statusPosisi,
      job_code: jobCode,
      level_jabatan: levelJabatan,
      reports_to_position_id: reportsTo,
    };

    if (deskripsi !== undefined) payload.deskripsi_posisi = deskripsi;

    const { data, error } = await supabase
      .from('d1_job_positions')
      .insert([payload])
      .select()
      .single();

    if (error) {
      if (error.code === '23514' && error.message.includes('departemen_check')) {
        return NextResponse.json({
          success: false,
          error: {
            code: 'DEPARTMENT_NOT_ALLOWED',
            message: 'Database masih membatasi posisi hanya untuk departemen lama. Jalankan migrasi 20261110_d1_drop_departemen_check.sql di Supabase.',
          }
        }, { status: 400 });
      }
      if (error.code === '23505') {
        const suggestion = await suggestNumberedName(supabase, String(namaPosisi));
        return NextResponse.json({
          success: false,
          error: {
            code: 'CONFLICT',
            message: suggestion
              ? `Posisi "${namaPosisi}" sudah ada. Untuk posisi yang sama, gunakan nomor berikutnya: "${suggestion}".`
              : 'Posisi dengan nama/kode ini sudah ada',
            suggestion,
          }
        }, { status: 409 });
      }
      throw error;
    }

    const warning = await logActivity(supabase, {
      entity_type: 'position',
      entity_id: data.id,
      position_id: data.id,
      action: 'create',
      summary: `Posisi ditambahkan: ${data.nama_posisi} (${data.job_code})`,
      old_value: null,
      new_value: { nama_posisi: data.nama_posisi, job_code: data.job_code, id_departments: data.id_departments, status_posisi: data.status_posisi, level_jabatan: data.level_jabatan, reports_to_position_id: data.reports_to_position_id },
    });

    return NextResponse.json({
      success: true,
      message: 'Position created successfully',
      data: data,
      warning
    }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: { code: 'INTERNAL_SERVER_ERROR', message: friendlyErrorMessage(err) } },
      { status: 500 }
    );
  }
}
