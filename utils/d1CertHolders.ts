import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/d1-server';
import { certMatches } from '@/utils/certStatus';
import { callD3, D3UnavailableError } from '@/utils/d3Resilience';

// Referential integrity sertifikasi (kartu Planka "Modul Persyaratan Sertifikasi & Lisensi"):
// sebelum persyaratan sertifikasi posisi dinonaktifkan, cek ke data D3 apakah karyawan aktual
// di posisi itu sudah memiliki sertifikat tersebut.

const normalize = (value: string | null | undefined) =>
  (value || '').toLocaleLowerCase('id-ID').replace(/\s+/g, ' ').trim();

export type CertHolderCheck =
  | { status: 'ok'; holders: string[] }
  | { status: 'unavailable'; message: string };

export async function findCertHolders(positionName: string, certificationName: string): Promise<CertHolderCheck> {
  try {
    const cookieStore = await cookies();
    const client = createClient(cookieStore);

    const employees = await callD3('d3_view_employee_360 (cek sertifikasi)', () =>
      client.from('d3_view_employee_360').select('id, full_name, position_title').returns<{ id: string; full_name: string; position_title: string | null }[]>()
    );
    if (employees.error) {
      return { status: 'unavailable', message: 'Data karyawan D3 tidak dapat dibaca untuk akun ini.' };
    }
    const target = normalize(positionName);
    const inPosition = (employees.data || []).filter((employee) => normalize(employee.position_title) === target);
    if (inPosition.length === 0) return { status: 'ok', holders: [] };

    const certs = await callD3('view_employee_certifications (cek sertifikasi)', () =>
      client
        .from('view_employee_certifications')
        .select('employee_id, title')
        .in('employee_id', inPosition.map((employee) => employee.id))
        .returns<{ employee_id: string; title: string | null }[]>()
    );
    if (certs.error) {
      return { status: 'unavailable', message: 'Sertifikat karyawan D3 tidak dapat dibaca untuk akun ini.' };
    }
    const holderIds = new Set((certs.data || []).filter((row) => certMatches(certificationName, row.title)).map((row) => row.employee_id));
    return { status: 'ok', holders: inPosition.filter((employee) => holderIds.has(employee.id)).map((employee) => employee.full_name) };
  } catch (err) {
    if (err instanceof D3UnavailableError) return { status: 'unavailable', message: err.message };
    return { status: 'unavailable', message: 'Pengecekan ke data D3 gagal.' };
  }
}
