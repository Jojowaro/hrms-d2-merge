import { NextResponse } from 'next/server';
import { getSupabaseApiClient } from '@/utils/supabase/api';
import { getD1Access, requireD1Access } from '@/utils/d1Access';
import { canDo } from '@/utils/d1AccessRules';
import { diffFields, getActorEmail, logActivity } from '@/utils/d1ActivityLog';
import { withActorNames } from '@/utils/d1ActorNames';
import { friendlyErrorMessage } from '@/utils/d1ApiError';

// Pengaturan ekspor otomatis (satu baris, id = 1) untuk halaman Laporan & Ekspor.
const FREQUENCIES = ['HARIAN', 'MINGGUAN', 'BULANAN'] as const;
// Email standar ASCII saja (tanpa huruf bertumpuk/karakter aneh).
const MAX_RECIPIENTS = 100;
const EMAIL_PATTERN = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
const LOG_FIELDS = ['enabled', 'frequency', 'day_of_week', 'day_of_month', 'send_time', 'recipients'];

function settingsError(message: string, status = 400) {
  return NextResponse.json({ success: false, error: { code: 'VALIDATION_ERROR', message } }, { status });
}

function tableMissing(error: { code?: string } | null) {
  return error?.code === 'PGRST205' || error?.code === '42P01';
}

// Dibuat baru setiap kali: isi Response hanya bisa dibaca sekali.
function missingResponse() {
  return NextResponse.json(
    {
      success: false,
      error: {
        code: 'SETTINGS_TABLE_MISSING',
        message: 'Tabel pengaturan laporan belum ada. Jalankan migrasi 20261117_d1_report_settings.sql di Supabase.',
      },
    },
    { status: 503 }
  );
}

export async function GET() {
  try {
    const supabase = getSupabaseApiClient();
    const { data, error } = await supabase.from('d1_report_settings').select('*').eq('id', 1).maybeSingle();
    if (tableMissing(error)) return missingResponse();
    if (error) throw error;
    // Email penerima & pengubah hanya untuk HR/Manager. Pengunjung/role baca saja melihat jadwal tanpa data pribadi.
    const { access } = await getD1Access();
    if (data && !canDo(access, 'view_logs')) {
      return NextResponse.json({
        success: true,
        data: { ...data, recipients: [], updated_by: null, changed_by: null, changed_by_name: null, recipients_hidden: true },
      });
    }
    const [withName] = data ? await withActorNames(supabase, [{ ...data, changed_by: data.updated_by }]) : [null];
    return NextResponse.json({ success: true, data: withName });
  } catch (err: unknown) {
    const message = friendlyErrorMessage(err);
    return NextResponse.json({ success: false, error: { code: 'INTERNAL_SERVER_ERROR', message } }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const denied = await requireD1Access('edit');
    if (denied) return denied;
    const supabase = getSupabaseApiClient();
    const body = await request.json();

    const enabled = Boolean(body.enabled);
    const frequency = String(body.frequency || '');
    const dayOfWeek = Number(body.day_of_week);
    const dayOfMonth = Number(body.day_of_month);
    const sendTime = String(body.send_time || '');
    const recipients: string[] = (Array.isArray(body.recipients) ? body.recipients : String(body.recipients || '').split(/[,;\s]+/))
      .map((email: unknown) => String(email).trim().toLowerCase())
      .filter(Boolean);
    const uniqueRecipients = [...new Set(recipients)];

    if (!(FREQUENCIES as readonly string[]).includes(frequency)) return settingsError('Frekuensi harus Harian, Mingguan, atau Bulanan.');
    if (!Number.isInteger(dayOfWeek) || dayOfWeek < 1 || dayOfWeek > 7) return settingsError('Hari pengiriman tidak valid.');
    if (!Number.isInteger(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 28) return settingsError('Tanggal pengiriman harus 1–28.');
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(sendTime)) return settingsError('Waktu pengiriman harus berformat JJ:MM.');
    // Di UI jumlah penerima tidak dibatasi; batas 100 hanya pengaman server dari kiriman massal/penyalahgunaan.
    if (uniqueRecipients.length > MAX_RECIPIENTS) return settingsError(`Maksimal ${MAX_RECIPIENTS} email penerima.`);
    const invalid = uniqueRecipients.find((email) => !EMAIL_PATTERN.test(email));
    if (invalid) return settingsError(`Email tidak valid: ${invalid}`);
    if (enabled && uniqueRecipients.length === 0) return settingsError('Isi minimal satu email penerima untuk mengaktifkan pengiriman.');

    const { data: before, error: beforeError } = await supabase.from('d1_report_settings').select('*').eq('id', 1).maybeSingle();
    if (tableMissing(beforeError)) return missingResponse();
    if (beforeError) throw beforeError;

    const actor = await getActorEmail();
    const next = {
      id: 1,
      enabled,
      frequency,
      day_of_week: dayOfWeek,
      day_of_month: dayOfMonth,
      send_time: sendTime,
      recipients: uniqueRecipients,
      updated_by: actor,
      updated_at: new Date().toISOString(),
    };
    const { data, error } = await supabase.from('d1_report_settings').upsert(next).select('*').single();
    if (error) throw error;

    const normalizedBefore = before ? { ...before, send_time: String(before.send_time || '').slice(0, 5) } : {};
    const changes = diffFields(normalizedBefore, { ...next }, LOG_FIELDS);
    let warning: string | null = null;
    if (changes) {
      warning = await logActivity(supabase, {
        entity_type: 'report',
        entity_id: null,
        position_id: null,
        action: 'update',
        summary: `Pengaturan ekspor otomatis diubah (${enabled ? 'aktif' : 'nonaktif'}, ${frequency.toLowerCase()})`,
        old_value: changes.oldValue,
        new_value: changes.newValue,
      });
    }

    const [withName] = await withActorNames(supabase, [{ ...data, changed_by: data.updated_by }]);
    return NextResponse.json({ success: true, data: withName, ...(warning ? { warning } : {}) });
  } catch (err: unknown) {
    const message = friendlyErrorMessage(err);
    return NextResponse.json({ success: false, error: { code: 'INTERNAL_SERVER_ERROR', message } }, { status: 500 });
  }
}
