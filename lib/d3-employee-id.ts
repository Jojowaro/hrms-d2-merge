import type { SupabaseClient } from "@supabase/supabase-js";

// The employee row the D3 database rules check for the signed-in user.
//
// Ticket, ticket follow-up, feedback and reward writes are checked by RLS and
// triggers against d3_user_access.employee_id. The older email lookup
// (d3_current_legacy_employee_uuid) can point at a different d3_employee row for
// the same person, and then every write from that account was rejected (tickets
// failed with 400, follow-ups with 403). So the access row comes first; the
// email lookup is only a fallback for accounts that have no access row yet.
export async function currentD3EmployeeId(supabase: SupabaseClient, authUserId: string) {
  const { data: access, error: accessError } = await supabase
    .from("d3_user_access")
    .select("employee_id")
    .eq("auth_user_id", authUserId)
    .maybeSingle<{ employee_id: string | null }>();
  if (!accessError && access?.employee_id) return { data: access.employee_id, error: null };

  const { data: legacyEmployeeId, error: legacyError } = await supabase.rpc("d3_current_legacy_employee_uuid");
  if (typeof legacyEmployeeId === "string" && legacyEmployeeId) return { data: legacyEmployeeId, error: null };
  return { data: null, error: legacyError ?? accessError ?? null };
}
