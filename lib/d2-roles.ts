// Peran D2 (Recruitment) di web gabungan, sesuai aturan D2 yang diketik pengguna (29 Nov 2026):
//   HR Manager  = Kepala Departemen HR → jabatan "HR Manager" (kode HCC-HR-MGR). Satu-satunya yang boleh mengambil
//                 keputusan Lolos/Tolak di Fit & Proper.
//   HR Recruiter = staf HR lain yang bisa membuka D2 (app_role HR / MANAGER). Fitur lain sama dengan HR Manager.
// Akses halaman/API D2 sendiri tetap dibatasi HR & Manager di proxy (lib/access-rules.ts).
import type { SupabaseClient } from "@supabase/supabase-js";

export type D2Role = "HR Manager" | "HR Recruiter";

export const HR_MANAGER_POSITION_CODE = "HCC-HR-MGR";

export function isHrManagerPosition(code?: string | null, title?: string | null) {
  return (code ?? "").toUpperCase().startsWith(HR_MANAGER_POSITION_CODE) || (title ?? "").trim().toLowerCase() === "hr manager";
}

/** Peran D2 akun yang login (null = bukan staf HR). Bekerja di browser maupun server. */
export async function resolveD2Role(supabase: SupabaseClient, authUserId: string): Promise<D2Role | null> {
  const { data: account } = await supabase
    .from("b2_register")
    .select("app_role, position_id")
    .eq("auth_user_id", authUserId)
    .eq("is_active", true)
    .maybeSingle();
  if (!account) return null;

  const { data: position } = account.position_id
    ? await supabase.from("d3_positions").select("code, title").eq("id", account.position_id).maybeSingle()
    : { data: null };

  if (isHrManagerPosition(position?.code as string | undefined, position?.title as string | undefined)) return "HR Manager";
  if (account.app_role === "HR" || account.app_role === "MANAGER") return "HR Recruiter";
  return null;
}
