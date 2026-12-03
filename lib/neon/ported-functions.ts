// File ini DIBUAT OTOMATIS oleh scripts/generate-neon-d3-rules.mjs dari database/neon/90_ditunda_auth.sql.
// Jangan diedit manual; ubah generatornya lalu jalankan ulang (npm run generate:d3-rules).
//
// Fungsi & aturan baris (RLS) D3 yang di Supabase bergantung pada auth.uid(). Di Neon fungsi dibuat sebagai fungsi
// sementara (pg_temp) per transaksi, dan aturan baris ditegakkan oleh lib/neon/postgrest.ts. Skema Neon tidak berubah.
// Tabel role lama d3_user_access diganti view sementara pg_temp.d3_user_access_neon yang dibangun dari b2_register.

/** Fungsi RPC yang boleh dipanggil aplikasi (dipetakan ke pg_temp). */
export const PORTED_RPC_NAMES = new Set<string>(["d3_current_legacy_employee_uuid","d3_current_b2_employee_context","d3_ensure_b2_employee_mirror","d3_active_d1_position_options","d3_get_idle_session_status","d3_start_idle_session","d3_touch_idle_session","d3_update_b2_employee_employment_status","d3_update_b2_employee_profile"]);

/** View d3_user_access_neon + semua fungsi D3 non-trigger, urut dari dependensi paling dasar. */
export const PORTED_FUNCTIONS_SQL: string = "CREATE OR REPLACE TEMP VIEW d3_user_access_neon AS\n  select r.auth_user_id,\n         r.app_role,\n         coalesce(source.employee_id, legacy.id) as employee_id\n  from public.b2_register r\n  left join public.d3_b2_employee_sources source on source.b2_register_id = r.id\n  left join lateral (\n    select e.id from public.d3_employee e where lower(e.email::text) = lower(r.email::text) limit 1\n  ) legacy on true\n  where coalesce(r.is_active, true) and r.auth_user_id is not null;\n\n\nCREATE OR REPLACE FUNCTION pg_temp.d3_current_role()\n RETURNS d3_app_role\n LANGUAGE sql\n STABLE\n SET search_path TO 'pg_catalog', 'public'\nAS $function$\n  select coalesce(\n    (\n      select registration.app_role\n      from public.b2_register registration\n      where registration.auth_user_id = (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid \n        and registration.is_active = true\n      limit 1\n    ),\n    'EMPLOYEE'::public.d3_app_role\n  )\n$function$;\n\n\nCREATE OR REPLACE FUNCTION pg_temp.d3_active_d1_position_options()\n RETURNS TABLE(position_id uuid, position_code character varying, position_title character varying, department_id uuid, department_code character varying, department_name character varying)\n LANGUAGE sql\n STABLE\n SET search_path TO ''\nAS $function$select p.id,p.code,p.title,d.id,d.code,d.name from public.d3_positions p join public.d3_departments d on d.id=p.department_id where d.code in('FAT','HCC','COM')and (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid is not null and pg_temp.d3_current_role()='HR'::public.d3_app_role order by d.name,p.title$function$;\n\n\nCREATE OR REPLACE FUNCTION pg_temp.d3_current_access_role()\n RETURNS d3_app_role\n LANGUAGE sql\n STABLE\n SET search_path TO 'pg_catalog', 'public'\nAS $function$\n  select access.app_role\n  from pg_temp.d3_user_access_neon access\n  where access.auth_user_id = (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid \n  limit 1\n$function$;\n\n\nCREATE OR REPLACE FUNCTION pg_temp.d3_current_access_employee_id()\n RETURNS uuid\n LANGUAGE sql\n STABLE\n SET search_path TO 'pg_catalog', 'public'\nAS $function$\n  select access.employee_id\n  from pg_temp.d3_user_access_neon access\n  where access.auth_user_id = (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid \n  limit 1\n$function$;\n\n\nCREATE OR REPLACE FUNCTION pg_temp.d3_is_current_b2_employee(p_b2_register_id uuid)\n RETURNS boolean\n LANGUAGE sql\n STABLE\n SET search_path TO 'pg_catalog', 'public'\nAS $function$\n  select exists (select 1 from public.d3_b2_employee_sources source where source.b2_register_id = p_b2_register_id and source.employee_id = pg_temp.d3_current_access_employee_id())\n$function$;\n\n\nCREATE OR REPLACE FUNCTION pg_temp.d3_is_direct_manager_of(p_employee_id uuid)\n RETURNS boolean\n LANGUAGE sql\n STABLE\n SET search_path TO 'pg_catalog', 'public'\nAS $function$\n  select coalesce((select pg_temp.d3_current_access_role()), 'EMPLOYEE'::public.d3_app_role) = 'MANAGER'::public.d3_app_role\n    and exists (\n      select 1\n      from public.d3_employee_reporting reporting\n      where reporting.manager_employee_id = pg_temp.d3_current_access_employee_id()\n        and reporting.subordinate_employee_id = p_employee_id\n        and reporting.is_active is true\n        and reporting.effective_from <= current_date\n        and (reporting.effective_to is null or reporting.effective_to >= current_date)\n    )\n$function$;\n\n\nCREATE OR REPLACE FUNCTION pg_temp.d3_can_manage_b2_attendance(p_b2_register_id uuid)\n RETURNS boolean\n LANGUAGE sql\n STABLE\n SET search_path TO 'pg_catalog', 'public'\nAS $function$\n  select pg_temp.d3_is_current_b2_employee(p_b2_register_id) or coalesce((select pg_temp.d3_current_access_role()), 'EMPLOYEE'::public.d3_app_role) = 'HR'::public.d3_app_role or exists (select 1 from public.d3_b2_employee_sources source where source.b2_register_id = p_b2_register_id and pg_temp.d3_is_direct_manager_of(source.employee_id))\n$function$;\n\n\nCREATE OR REPLACE FUNCTION pg_temp.d3_can_manage_employee_profile(p_employee_id uuid)\n RETURNS boolean\n LANGUAGE sql\n STABLE\n SET search_path TO 'pg_catalog', 'public'\nAS $function$\n  select coalesce((select pg_temp.d3_current_access_role()), 'EMPLOYEE'::public.d3_app_role) = 'HR'::public.d3_app_role\n      or pg_temp.d3_is_direct_manager_of(p_employee_id)\n$function$;\n\n\nCREATE OR REPLACE FUNCTION pg_temp.d3_can_manage_sensitive_employee(p_employee_id uuid)\n RETURNS boolean\n LANGUAGE sql\n STABLE\n SET search_path TO 'pg_catalog', 'public'\nAS $function$\n  select coalesce((select pg_temp.d3_current_access_role()), 'EMPLOYEE'::public.d3_app_role) = 'HR'::public.d3_app_role or pg_temp.d3_is_direct_manager_of(p_employee_id)\n$function$;\n\n\nCREATE OR REPLACE FUNCTION pg_temp.d3_can_view_b2_attendance(p_b2_register_id uuid)\n RETURNS boolean\n LANGUAGE sql\n STABLE\n SET search_path TO 'pg_catalog', 'public'\nAS $function$\n  select coalesce((select pg_temp.d3_current_access_role()), 'EMPLOYEE'::public.d3_app_role) = 'HR'::public.d3_app_role or pg_temp.d3_is_current_b2_employee(p_b2_register_id) or exists (select 1 from public.d3_b2_employee_sources source where source.b2_register_id = p_b2_register_id and pg_temp.d3_is_direct_manager_of(source.employee_id))\n$function$;\n\n\nCREATE OR REPLACE FUNCTION pg_temp.d3_can_view_employee(p_employee_id uuid)\n RETURNS boolean\n LANGUAGE sql\n STABLE\n SET search_path TO 'pg_catalog', 'public'\nAS $function$\n  select coalesce((select pg_temp.d3_current_access_role()), 'EMPLOYEE'::public.d3_app_role) in ('HR'::public.d3_app_role, 'MANAGEMENT'::public.d3_app_role)\n      or pg_temp.d3_current_access_employee_id() = p_employee_id\n      or pg_temp.d3_is_direct_manager_of(p_employee_id)\n$function$;\n\n\nCREATE OR REPLACE FUNCTION pg_temp.d3_current_legacy_employee_uuid()\n RETURNS uuid\n LANGUAGE sql\n STABLE\n SET search_path TO 'pg_catalog', 'public'\nAS $function$\n  select employee.id\n  from public.b2_register registration\n  join public.d3_employee employee\n    on lower(employee.email) = lower(registration.email)\n  where registration.auth_user_id = (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid \n    and registration.is_active = true\n  limit 1\n$function$;\n\n\nCREATE OR REPLACE FUNCTION pg_temp.d3_can_view_employee_profile(p_employee_id uuid)\n RETURNS boolean\n LANGUAGE sql\n STABLE\n SET search_path TO 'pg_catalog', 'public'\nAS $function$\n  select\n    (select (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid ) is not null\n    and (\n      (select pg_temp.d3_current_role()) = 'HR'::public.d3_app_role\n      or p_employee_id = (select pg_temp.d3_current_legacy_employee_uuid())\n      or (\n        (select pg_temp.d3_current_role()) = 'MANAGER'::public.d3_app_role\n        and exists (\n          select 1\n          from pg_temp.d3_user_access_neon as access\n          join public.d3_employee_reporting as reporting\n            on reporting.manager_employee_id = access.employee_id\n          where access.auth_user_id = (select (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid )\n            and reporting.subordinate_employee_id = p_employee_id\n            and reporting.is_active is true\n            and reporting.effective_from <= current_date\n            and (reporting.effective_to is null or reporting.effective_to >= current_date)\n        )\n      )\n    )\n$function$;\n\n\nCREATE OR REPLACE FUNCTION pg_temp.d3_can_view_sensitive_employee(p_employee_id uuid)\n RETURNS boolean\n LANGUAGE sql\n STABLE\n SET search_path TO 'pg_catalog', 'public'\nAS $function$\n  select coalesce((select pg_temp.d3_current_access_role()), 'EMPLOYEE'::public.d3_app_role) = 'HR'::public.d3_app_role or pg_temp.d3_current_access_employee_id() = p_employee_id or pg_temp.d3_is_direct_manager_of(p_employee_id)\n$function$;\n\n\nCREATE OR REPLACE FUNCTION pg_temp.d3_current_b2_employee_context()\n RETURNS TABLE(employee_uuid uuid, employee_code character varying, full_name character varying, email character varying)\n LANGUAGE sql\n STABLE\n SET search_path TO 'pg_catalog', 'public'\nAS $function$\n  select\n    employee.id,\n    registration.employee_id,\n    registration.full_name,\n    registration.email\n  from public.b2_register registration\n  join public.d3_employee employee\n    on lower(employee.email) = lower(registration.email)\n  where registration.auth_user_id = (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid \n    and registration.is_active = true\n  limit 1\n$function$;\n\n\nCREATE OR REPLACE FUNCTION pg_temp.d3_current_b2_register_uuid()\n RETURNS uuid\n LANGUAGE sql\n STABLE\n SET search_path TO 'pg_catalog', 'public'\nAS $function$\n  select registration.id\n  from public.b2_register as registration\n  where registration.auth_user_id = (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid \n    and registration.is_active = true\n  limit 1;\n$function$;\n\n\nCREATE OR REPLACE FUNCTION pg_temp.d3_current_employee_uuid()\n RETURNS uuid\n LANGUAGE sql\n STABLE\n SET search_path TO 'pg_catalog', 'public'\nAS $function$\n  select pg_temp.d3_current_legacy_employee_uuid()\n$function$;\n\n\nCREATE OR REPLACE FUNCTION pg_temp.d3_current_idle_logout_profile()\n RETURNS TABLE(b2_register_id uuid, employee_id uuid, work_location text, time_zone text)\n LANGUAGE sql\n STABLE\n SET search_path TO ''\nAS $function$\n  select\n    registration.id,\n    source.employee_id,\n    pg_catalog.upper(pg_catalog.btrim(employee.work_location)),\n    timezone.time_zone\n  from public.b2_register as registration\n  join public.d3_b2_employee_sources as source\n    on source.b2_register_id = registration.id\n  join public.d3_employee as employee\n    on employee.id = source.employee_id\n  left join private.d3_work_location_timezones as timezone\n    on timezone.work_location = pg_catalog.upper(pg_catalog.btrim(employee.work_location))\n    and timezone.is_active is true\n  where registration.auth_user_id = (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid \n    and registration.is_active is true\n  limit 1;\n$function$;\n\n\nCREATE OR REPLACE FUNCTION pg_temp.d3_ensure_b2_employee_mirror(p_b2_register_id uuid)\n RETURNS TABLE(employee_id uuid)\n LANGUAGE plpgsql\n SET search_path TO 'pg_catalog', 'public'\nAS $function$\ndeclare\n  v_d3_employee_id uuid;\n  v_d3_employee_code text;\n  v_d3_email text;\n  v_b2_employee_code text;\n  v_full_name text;\n  v_email text;\n  v_phone text;\n  v_status text;\n  v_position_id uuid;\n  v_department_id uuid;\n  v_join_date date;\nbegin\n  if (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid  is null or pg_temp.d3_current_role() <> 'HR'::public.d3_app_role then\n    raise exception 'Only authenticated HR users may provision employee profiles' using errcode = '42501';\n  end if;\n  select source.employee_id into v_d3_employee_id\n  from public.d3_b2_employee_sources source\n  where source.b2_register_id = p_b2_register_id;\n  if v_d3_employee_id is not null then\n    return query select v_d3_employee_id;\n    return;\n  end if;\n\n  select b2.employee_id, b2.full_name, b2.email, b2.phone,\n         upper(coalesce(b2.employment_status, 'PROBATION')),\n         b2.position_id, b2.departement_id, b2.created_at::date\n    into v_b2_employee_code, v_full_name, v_email, v_phone, v_status,\n         v_position_id, v_department_id, v_join_date\n  from public.b2_register b2\n  where b2.id = p_b2_register_id and b2.is_active = true\n  for update;\n\n  if not found then\n    raise exception 'B2 employee was not found' using errcode = 'P0002';\n  end if;\n  if nullif(btrim(coalesce(v_full_name, '')), '') is null\n    or nullif(btrim(coalesce(v_email, '')), '') is null\n    or v_position_id is null\n    or v_department_id is null then\n    raise exception 'B2 employee profile is incomplete for D3 provisioning' using errcode = '22023';\n  end if;\n\n  select employee.id into v_d3_employee_id\n  from public.d3_employee employee\n  where lower(employee.email) = lower(btrim(v_email))\n    and lower(btrim(employee.full_name)) = lower(btrim(v_full_name));\n\n  if v_d3_employee_id is not null then\n    if exists (select 1 from public.d3_b2_employee_sources source\n               where source.employee_id = v_d3_employee_id) then\n      raise exception 'The matching D3 employee is already mapped to another B2 employee' using errcode = '23505';\n    end if;\n    insert into public.d3_b2_employee_sources (b2_register_id, employee_id, link_kind)\n    values (p_b2_register_id, v_d3_employee_id, 'MATCHED');\n    return query select v_d3_employee_id;\n    return;\n  end if;\n\n  v_d3_employee_code := v_b2_employee_code;\n  if exists (select 1 from public.d3_employee employee where employee.employee_id = v_d3_employee_code) then\n    v_d3_employee_code := 'B2-' || replace(left(p_b2_register_id::text, 8), '-', '');\n  end if;\n  v_d3_email := lower(btrim(v_email));\n  if exists (select 1 from public.d3_employee employee where lower(employee.email) = v_d3_email) then\n    v_d3_email := 'b2+' || replace(p_b2_register_id::text, '-', '') || '@internal.andima.invalid';\n  end if;\n\n  insert into public.d3_employee (\n    employee_id, full_name, email, phone, join_date, employment_status,\n    position_id, department_id, work_location\n  ) values (\n    v_d3_employee_code, btrim(v_full_name), v_d3_email,\n    nullif(btrim(coalesce(v_phone, '')), ''), v_join_date,\n    case when v_status in ('PERMANENT', 'CONTRACT', 'PROBATION', 'INTERN', 'RESIGNED', 'TERMINATED')\n      then v_status else 'PROBATION' end,\n    v_position_id, v_department_id, 'HQ'\n  )\n  returning id into v_d3_employee_id;\n\n  insert into public.d3_b2_employee_sources (b2_register_id, employee_id, link_kind)\n  values (p_b2_register_id, v_d3_employee_id, 'CREATED');\n\n  return query select v_d3_employee_id;\nend;\n$function$;\n\n\nCREATE OR REPLACE FUNCTION pg_temp.d3_feedback_employee_uuid()\n RETURNS uuid\n LANGUAGE sql\n STABLE\n SET search_path TO 'pg_catalog', 'public'\nAS $function$ select dua.employee_id from pg_temp.d3_user_access_neon dua where dua.auth_user_id = (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid  limit 1 $function$;\n\n\nCREATE OR REPLACE FUNCTION pg_temp.d3_feedback_is_subordinate(target_id uuid)\n RETURNS boolean\n LANGUAGE sql\n STABLE\n SET search_path TO 'pg_catalog', 'public'\nAS $function$ select exists (select 1 from public.d3_employee_reporting r where r.manager_employee_id = pg_temp.d3_feedback_employee_uuid() and r.subordinate_employee_id = target_id and r.is_active = true and r.effective_from <= current_date and (r.effective_to is null or r.effective_to >= current_date)) $function$;\n\n\nCREATE OR REPLACE FUNCTION pg_temp.d3_feedback_role()\n RETURNS text\n LANGUAGE sql\n STABLE\n SET search_path TO 'pg_catalog', 'public'\nAS $function$ select dua.app_role::text from pg_temp.d3_user_access_neon dua where dua.auth_user_id = (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid  limit 1 $function$;\n\n\nCREATE OR REPLACE FUNCTION pg_temp.d3_get_idle_session_status()\n RETURNS TABLE(status text, expires_at timestamp with time zone, time_zone text, work_location text, idle_timeout_seconds integer, warning_seconds integer)\n LANGUAGE plpgsql\n SET search_path TO ''\nAS $function$\ndeclare\n  v_user_id uuid := (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid ;\n  v_session_id uuid;\n  v_now timestamptz := pg_catalog.clock_timestamp();\n  v_b2_register_id uuid;\n  v_employee_id uuid;\n  v_work_location text;\n  v_time_zone text;\n  v_expires_at timestamptz;\n  v_idle_timeout_seconds integer;\n  v_warning_seconds integer;\nbegin\n  if v_user_id is null then\n    raise exception 'Authenticated user is required' using errcode = '42501';\n  end if;\n\n  v_session_id := nullif(\n    coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb ->> 'session_id',\n    ''\n  )::uuid;\n  if v_session_id is null then\n    raise exception 'A valid Supabase session is required' using errcode = '42501';\n  end if;\n\n  select policy.idle_timeout_seconds, policy.warning_seconds\n    into v_idle_timeout_seconds, v_warning_seconds\n  from private.d3_idle_logout_policy as policy\n  where policy.policy_key = 'default';\n\n  if not found then\n    raise exception 'Automatic logout policy is not configured' using errcode = 'P0001';\n  end if;\n\n  select profile.b2_register_id, profile.employee_id, profile.work_location, profile.time_zone\n    into v_b2_register_id, v_employee_id, v_work_location, v_time_zone\n  from pg_temp.d3_current_idle_logout_profile() as profile;\n\n  if not found then\n    return query\n    select\n      'PROFILE_UNAVAILABLE'::text,\n      null::timestamptz,\n      null::text,\n      null::text,\n      v_idle_timeout_seconds,\n      v_warning_seconds;\n    return;\n  end if;\n\n  if v_time_zone is null then\n    return query\n    select\n      'LOCATION_UNMAPPED'::text,\n      null::timestamptz,\n      null::text,\n      v_work_location,\n      v_idle_timeout_seconds,\n      v_warning_seconds;\n    return;\n  end if;\n\n  select session.expires_at\n    into v_expires_at\n  from private.d3_idle_sessions as session\n  where session.session_id = v_session_id\n    and session.auth_user_id = v_user_id\n    and session.b2_register_id = v_b2_register_id\n    and session.employee_id = v_employee_id;\n\n  if not found then\n    return query\n    select\n      'MISSING_SESSION'::text,\n      null::timestamptz,\n      v_time_zone,\n      v_work_location,\n      v_idle_timeout_seconds,\n      v_warning_seconds;\n    return;\n  end if;\n\n  if v_expires_at <= v_now then\n    return query\n    select\n      'EXPIRED'::text,\n      v_expires_at,\n      v_time_zone,\n      v_work_location,\n      v_idle_timeout_seconds,\n      v_warning_seconds;\n    return;\n  end if;\n\n  return query\n  select\n    'ACTIVE'::text,\n    v_expires_at,\n    v_time_zone,\n    v_work_location,\n    v_idle_timeout_seconds,\n    v_warning_seconds;\nend;\n$function$;\n\n\nCREATE OR REPLACE FUNCTION pg_temp.d3_start_idle_session()\n RETURNS TABLE(status text, expires_at timestamp with time zone, time_zone text, work_location text, idle_timeout_seconds integer, warning_seconds integer)\n LANGUAGE plpgsql\n SET search_path TO ''\nAS $function$\ndeclare\n  v_user_id uuid := (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid ;\n  v_session_id uuid;\n  v_now timestamptz := pg_catalog.clock_timestamp();\n  v_b2_register_id uuid;\n  v_employee_id uuid;\n  v_work_location text;\n  v_time_zone text;\n  v_idle_timeout_seconds integer;\n  v_warning_seconds integer;\nbegin\n  if v_user_id is null then\n    raise exception 'Authenticated user is required' using errcode = '42501';\n  end if;\n\n  v_session_id := nullif(\n    coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb ->> 'session_id',\n    ''\n  )::uuid;\n  if v_session_id is null then\n    raise exception 'A valid Supabase session is required' using errcode = '42501';\n  end if;\n\n  select policy.idle_timeout_seconds, policy.warning_seconds\n    into v_idle_timeout_seconds, v_warning_seconds\n  from private.d3_idle_logout_policy as policy\n  where policy.policy_key = 'default';\n\n  if not found then\n    raise exception 'Automatic logout policy is not configured' using errcode = 'P0001';\n  end if;\n\n  select profile.b2_register_id, profile.employee_id, profile.work_location, profile.time_zone\n    into v_b2_register_id, v_employee_id, v_work_location, v_time_zone\n  from pg_temp.d3_current_idle_logout_profile() as profile;\n\n  if not found then\n    raise exception 'Employee profile is not linked to an active D3 employee' using errcode = 'P0001';\n  end if;\n\n  if v_time_zone is null then\n    raise exception 'Work location is not configured for automatic logout. Contact HR.' using errcode = 'P0001';\n  end if;\n\n  -- Expired rows are not audit records. Remove only stale state, retaining\n  -- active sessions from other browsers/devices.\n  delete from private.d3_idle_sessions as idle_session\n  where idle_session.expires_at < v_now - interval '1 day';\n\n  insert into private.d3_idle_sessions (\n    session_id,\n    auth_user_id,\n    b2_register_id,\n    employee_id,\n    work_location,\n    time_zone,\n    started_at,\n    last_activity_at,\n    expires_at\n  ) values (\n    v_session_id,\n    v_user_id,\n    v_b2_register_id,\n    v_employee_id,\n    v_work_location,\n    v_time_zone,\n    v_now,\n    v_now,\n    v_now + v_idle_timeout_seconds * interval '1 second'\n  )\n  on conflict (session_id) do update\n  set auth_user_id = excluded.auth_user_id,\n      b2_register_id = excluded.b2_register_id,\n      employee_id = excluded.employee_id,\n      work_location = excluded.work_location,\n      time_zone = excluded.time_zone,\n      started_at = excluded.started_at,\n      last_activity_at = excluded.last_activity_at,\n      expires_at = excluded.expires_at;\n\n  return query select * from pg_temp.d3_get_idle_session_status();\nend;\n$function$;\n\n\nCREATE OR REPLACE FUNCTION pg_temp.d3_touch_idle_session()\n RETURNS TABLE(status text, expires_at timestamp with time zone, time_zone text, work_location text, idle_timeout_seconds integer, warning_seconds integer)\n LANGUAGE plpgsql\n SET search_path TO ''\nAS $function$\ndeclare\n  v_user_id uuid := (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid ;\n  v_session_id uuid;\n  v_now timestamptz := pg_catalog.clock_timestamp();\n  v_b2_register_id uuid;\n  v_employee_id uuid;\n  v_work_location text;\n  v_time_zone text;\n  v_idle_timeout_seconds integer;\n  v_current_status text;\nbegin\n  if v_user_id is null then\n    raise exception 'Authenticated user is required' using errcode = '42501';\n  end if;\n\n  v_session_id := nullif(\n    coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb ->> 'session_id',\n    ''\n  )::uuid;\n  if v_session_id is null then\n    raise exception 'A valid Supabase session is required' using errcode = '42501';\n  end if;\n\n  select current_status.status\n    into v_current_status\n  from pg_temp.d3_get_idle_session_status() as current_status;\n\n  if v_current_status is distinct from 'ACTIVE' then\n    return query select * from pg_temp.d3_get_idle_session_status();\n    return;\n  end if;\n\n  select policy.idle_timeout_seconds\n    into v_idle_timeout_seconds\n  from private.d3_idle_logout_policy as policy\n  where policy.policy_key = 'default';\n\n  select profile.b2_register_id, profile.employee_id, profile.work_location, profile.time_zone\n    into v_b2_register_id, v_employee_id, v_work_location, v_time_zone\n  from pg_temp.d3_current_idle_logout_profile() as profile;\n\n  update private.d3_idle_sessions as session\n  set b2_register_id = v_b2_register_id,\n      employee_id = v_employee_id,\n      work_location = v_work_location,\n      time_zone = v_time_zone,\n      last_activity_at = v_now,\n      expires_at = v_now + v_idle_timeout_seconds * interval '1 second'\n  where session.session_id = v_session_id\n    and session.auth_user_id = v_user_id\n    and session.expires_at > v_now;\n\n  return query select * from pg_temp.d3_get_idle_session_status();\nend;\n$function$;\n\n\nCREATE OR REPLACE FUNCTION pg_temp.d3_update_b2_employee_employment_status(p_b2_register_id uuid, p_employment_status text)\n RETURNS TABLE(employee_id text, employment_status text)\n LANGUAGE plpgsql\n SET search_path TO 'pg_catalog', 'public'\nAS $function$\ndeclare\n  v_employee_id text;\n  v_status text := upper(btrim(coalesce(p_employment_status, '')));\n  v_current_status text;\n  v_d3_employee_id uuid;\nbegin\n  if (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid  is null or pg_temp.d3_current_role() <> 'HR'::public.d3_app_role then\n    raise exception 'Only authenticated HR users may change employment status' using errcode = '42501';\n  end if;\n  if v_status not in ('PERMANENT', 'CONTRACT', 'PROBATION', 'INTERN', 'RESIGNED', 'TERMINATED') then\n    raise exception 'Employment status is invalid' using errcode = '22023';\n  end if;\n\n  select b2.employee_id, upper(coalesce(b2.employment_status, ''))\n    into v_employee_id, v_current_status\n  from public.b2_register b2\n  where b2.id = p_b2_register_id and b2.is_active = true\n  for update;\n\n  if not found then\n    raise exception 'B2 employee was not found' using errcode = 'P0002';\n  end if;\n  if v_current_status = 'PERMANENT' and v_status not in ('PERMANENT', 'RESIGNED', 'TERMINATED') then\n    raise exception 'A permanent employee may only change to RESIGNED or TERMINATED' using errcode = '22023';\n  end if;\n  if v_current_status in ('RESIGNED', 'TERMINATED') and v_status <> v_current_status then\n    raise exception 'A resigned or terminated employee has a final employment status' using errcode = '22023';\n  end if;\n\n  update public.b2_register set employment_status = lower(v_status) where id = p_b2_register_id;\n\n  select source.employee_id into v_d3_employee_id\n  from public.d3_b2_employee_sources source\n  where source.b2_register_id = p_b2_register_id;\n\n  if v_d3_employee_id is not null then\n    update public.d3_employee set employment_status = v_status where id = v_d3_employee_id;\n  end if;\n\n  return query select v_employee_id, v_status;\nend;\n$function$;\n\n\nCREATE OR REPLACE FUNCTION pg_temp.d3_update_b2_employee_profile(p_b2_register_id uuid, p_full_name text, p_email text, p_phone text, p_position_id uuid, p_department_id uuid, p_work_location text)\nreturns table(employee_id text)\nlanguage plpgsql\nsecurity definer\nset search_path to 'pg_catalog', 'public'\nas $function$\ndeclare v_employee_id text; v_d3_employee_id uuid; v_d3_email text; v_current_name text; v_current_location text; v_current_email text; v_status text;\nbegin\n  select b2.employee_id, source.employee_id, b2.full_name, b2.email, b2.employment_status\n    into v_employee_id, v_d3_employee_id, v_current_name, v_current_email, v_status\n  from public.b2_register b2\n  join public.d3_b2_employee_sources source on source.b2_register_id = b2.id\n  where b2.id = p_b2_register_id and b2.is_active is true\n  for update;\n  if not found then raise exception 'B2 employee was not found' using errcode = 'P0002'; end if;\n  if (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid  is null or not pg_temp.d3_can_manage_employee_profile(v_d3_employee_id) then\n    raise exception 'Only HR or the direct manager may update this employee profile' using errcode = '42501';\n  end if;\n  if upper(btrim(coalesce(v_status, ''))) in ('RESIGNED', 'TERMINATED') then\n    raise exception 'Employee profile is read-only' using errcode = 'P0001';\n  end if;\n  if nullif(btrim(coalesce(p_full_name, '')), '') is null\n     or p_position_id is null or p_department_id is null\n     or nullif(btrim(coalesce(p_work_location, '')), '') is null then\n    raise exception 'Employee profile fields are incomplete' using errcode = '22023';\n  end if;\n  -- Limits (same as the web form).\n  select employee.work_location into v_current_location from public.d3_employee employee where employee.id = v_d3_employee_id;\n  if btrim(p_full_name) is distinct from btrim(coalesce(v_current_name, '')) and char_length(btrim(p_full_name)) > 55 then\n    raise exception 'Employee name is too long' using errcode = '22001';\n  end if;\n  if char_length(btrim(coalesce(p_phone, ''))) > 20 then\n    raise exception 'Phone is too long' using errcode = '22001';\n  end if;\n  if btrim(p_work_location) not in ('Jakarta', 'Semarang', 'Surabaya', 'Balikpapan')\n     and btrim(p_work_location) is distinct from btrim(coalesce(v_current_location, '')) then\n    raise exception 'Work location is not in the list' using errcode = '22023';\n  end if;\n  if not exists (select 1 from public.d3_positions where id = p_position_id and department_id = p_department_id) then\n    raise exception 'Position does not belong to department' using errcode = '22023';\n  end if;\n  update public.b2_register\n  set full_name = btrim(p_full_name), phone = nullif(btrim(coalesce(p_phone, '')), ''), position_id = p_position_id,\n      departement_id = p_department_id\n  where id = p_b2_register_id;\n  select employee.email into v_d3_email from public.d3_employee employee where employee.id = v_d3_employee_id;\n  if exists (select 1 from public.d3_employee employee where lower(employee.email) = lower(btrim(v_current_email)) and employee.id <> v_d3_employee_id) then\n    v_d3_email := null;\n  else\n    v_d3_email := lower(btrim(v_current_email));\n  end if;\n  update public.d3_employee\n  set full_name = btrim(p_full_name), email = coalesce(v_d3_email, email),\n      phone = nullif(btrim(coalesce(p_phone, '')), ''), position_id = p_position_id,\n      department_id = p_department_id, work_location = btrim(p_work_location)\n  where id = v_d3_employee_id;\n  insert into public.d3_employee_audit_log (employee_record_id, action, actor_auth_user_id, actor_employee_id, changed_fields)\n  values (v_d3_employee_id, 'UPDATE', (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid , pg_temp.d3_current_access_employee_id(), array['profile']);\n  return query select v_employee_id;\nend;\n$function$;";

export type D3TablePolicies = {
  select: string[];
  insert: string[];
  update: { using: string | null; check: string | null }[];
  delete: string[];
};

/** Aturan baris per tabel (ekspresi SQL; kolom tanpa awalan mengacu ke tabel itu sendiri). */
export const D3_POLICIES: Record<string, D3TablePolicies> = {
  "d3_attendance_audit_log": {
    "select": [
      "(pg_temp.d3_current_role() = ANY (ARRAY['HR'::d3_app_role, 'MANAGER'::d3_app_role]))"
    ],
    "insert": [
      "(actor_b2_register_id = pg_temp.d3_current_b2_register_uuid())"
    ],
    "update": [],
    "delete": []
  },
  "d3_attendance_closings": {
    "select": [
      "true"
    ],
    "insert": [
      "((pg_temp.d3_current_role() = ANY (ARRAY['HR'::d3_app_role, 'MANAGER'::d3_app_role])) AND (closed_by_b2_register_id = pg_temp.d3_current_b2_register_uuid()))"
    ],
    "update": [
      {
        "using": "(pg_temp.d3_current_role() = ANY (ARRAY['HR'::d3_app_role, 'MANAGER'::d3_app_role]))",
        "check": "((pg_temp.d3_current_role() = ANY (ARRAY['HR'::d3_app_role, 'MANAGER'::d3_app_role])) AND (reopened_by_b2_register_id = pg_temp.d3_current_b2_register_uuid()))"
      }
    ],
    "delete": []
  },
  "d3_attendance_corrections": {
    "select": [
      "(EXISTS ( SELECT 1\n   FROM d3_attendances attendance\n  WHERE ((attendance.id = d3_attendance_corrections.attendance_id) AND pg_temp.d3_can_view_b2_attendance(attendance.b2_register_id))))"
    ],
    "insert": [
      "(EXISTS ( SELECT 1\n   FROM d3_attendances attendance\n  WHERE ((attendance.id = d3_attendance_corrections.attendance_id) AND pg_temp.d3_is_current_b2_employee(attendance.b2_register_id))))"
    ],
    "update": [
      {
        "using": "(EXISTS ( SELECT 1\n   FROM d3_attendances attendance\n  WHERE ((attendance.id = d3_attendance_corrections.attendance_id) AND pg_temp.d3_can_manage_b2_attendance(attendance.b2_register_id))))",
        "check": "(EXISTS ( SELECT 1\n   FROM d3_attendances attendance\n  WHERE ((attendance.id = d3_attendance_corrections.attendance_id) AND pg_temp.d3_can_manage_b2_attendance(attendance.b2_register_id))))"
      }
    ],
    "delete": []
  },
  "d3_attendances": {
    "select": [
      "pg_temp.d3_can_view_b2_attendance(b2_register_id)"
    ],
    "insert": [
      "pg_temp.d3_is_current_b2_employee(b2_register_id)"
    ],
    "update": [
      {
        "using": "pg_temp.d3_can_manage_b2_attendance(b2_register_id)",
        "check": "pg_temp.d3_can_manage_b2_attendance(b2_register_id)"
      }
    ],
    "delete": []
  },
  "d3_b2_employee_sources": {
    "select": [
      "((( SELECT (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid  AS uid) IS NOT NULL) AND pg_temp.d3_can_view_employee_profile(employee_id))"
    ],
    "insert": [],
    "update": [],
    "delete": []
  },
  "d3_competencies": {
    "select": [
      "(pg_temp.d3_current_role() IS NOT NULL)"
    ],
    "insert": [],
    "update": [],
    "delete": []
  },
  "d3_departments": {
    "select": [
      "(pg_temp.d3_current_role() IS NOT NULL)",
      "true"
    ],
    "insert": [
      "(( SELECT pg_temp.d3_current_role() AS d3_current_role) = 'HR'::d3_app_role)"
    ],
    "update": [
      {
        "using": "(( SELECT pg_temp.d3_current_role() AS d3_current_role) = 'HR'::d3_app_role)",
        "check": "(( SELECT pg_temp.d3_current_role() AS d3_current_role) = 'HR'::d3_app_role)"
      }
    ],
    "delete": []
  },
  "d3_employee": {
    "select": [
      "pg_temp.d3_can_view_employee(id)"
    ],
    "insert": [],
    "update": [],
    "delete": []
  },
  "d3_employee_audit_log": {
    "select": [
      "(pg_temp.d3_current_access_role() = ANY (ARRAY['HR'::d3_app_role, 'MANAGEMENT'::d3_app_role]))"
    ],
    "insert": [],
    "update": [],
    "delete": []
  },
  "d3_employee_certifications": {
    "select": [
      "pg_temp.d3_can_view_employee(employee_id)"
    ],
    "insert": [],
    "update": [],
    "delete": []
  },
  "d3_employee_directory_hidden": {
    "select": [
      "true"
    ],
    "insert": [
      "((( SELECT (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid  AS uid) = hidden_by) AND (EXISTS ( SELECT 1\n   FROM pg_temp.d3_user_access_neon access\n  WHERE ((access.auth_user_id = ( SELECT (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid  AS uid)) AND (access.app_role = 'HR'::d3_app_role)))))"
    ],
    "update": [],
    "delete": [
      "(EXISTS ( SELECT 1\n   FROM pg_temp.d3_user_access_neon access\n  WHERE ((access.auth_user_id = ( SELECT (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid  AS uid)) AND (access.app_role = 'HR'::d3_app_role))))"
    ]
  },
  "d3_employee_feedback": {
    "select": [
      "((pg_temp.d3_feedback_role() = ANY (ARRAY['EMPLOYEE'::text, 'STAFF'::text])) AND (employee_id = pg_temp.d3_feedback_employee_uuid()))",
      "(pg_temp.d3_feedback_role() = 'HR'::text)",
      "((pg_temp.d3_feedback_role() = 'MANAGER'::text) AND pg_temp.d3_feedback_is_subordinate(employee_id))"
    ],
    "insert": [
      "((pg_temp.d3_feedback_role() = 'HR'::text) AND (given_by = pg_temp.d3_feedback_employee_uuid()))",
      "((pg_temp.d3_feedback_role() = 'MANAGER'::text) AND pg_temp.d3_feedback_is_subordinate(employee_id) AND (given_by = pg_temp.d3_feedback_employee_uuid()))"
    ],
    "update": [
      {
        "using": "((pg_temp.d3_feedback_role() = ANY (ARRAY['EMPLOYEE'::text, 'STAFF'::text])) AND (employee_id = pg_temp.d3_feedback_employee_uuid()))",
        "check": "((pg_temp.d3_feedback_role() = ANY (ARRAY['EMPLOYEE'::text, 'STAFF'::text])) AND (employee_id = pg_temp.d3_feedback_employee_uuid()))"
      },
      {
        "using": "(pg_temp.d3_feedback_role() = 'HR'::text)",
        "check": "(pg_temp.d3_feedback_role() = 'HR'::text)"
      },
      {
        "using": "((pg_temp.d3_feedback_role() = 'MANAGER'::text) AND pg_temp.d3_feedback_is_subordinate(employee_id))",
        "check": "((pg_temp.d3_feedback_role() = 'MANAGER'::text) AND pg_temp.d3_feedback_is_subordinate(employee_id))"
      }
    ],
    "delete": []
  },
  "d3_employee_reporting": {
    "select": [
      "(( SELECT pg_temp.d3_current_role() AS d3_current_role) = 'HR'::d3_app_role)",
      "((( SELECT pg_temp.d3_current_role() AS d3_current_role) = 'MANAGER'::d3_app_role) AND (manager_employee_id = ( SELECT pg_temp.d3_current_employee_uuid() AS d3_current_employee_uuid)) AND (is_active = true) AND (effective_from <= CURRENT_DATE) AND ((effective_to IS NULL) OR (effective_to >= CURRENT_DATE)))"
    ],
    "insert": [
      "(( SELECT pg_temp.d3_current_role() AS d3_current_role) = 'HR'::d3_app_role)"
    ],
    "update": [
      {
        "using": "(( SELECT pg_temp.d3_current_role() AS d3_current_role) = 'HR'::d3_app_role)",
        "check": "(( SELECT pg_temp.d3_current_role() AS d3_current_role) = 'HR'::d3_app_role)"
      }
    ],
    "delete": [
      "(( SELECT pg_temp.d3_current_role() AS d3_current_role) = 'HR'::d3_app_role)"
    ]
  },
  "d3_employee_rewards": {
    "select": [
      "((pg_temp.d3_feedback_role() = ANY (ARRAY['EMPLOYEE'::text, 'STAFF'::text])) AND (employee_id = pg_temp.d3_feedback_employee_uuid()) AND ((visibility = 'PRIVATE'::text) OR (status = 'PUBLISHED'::text)))",
      "(pg_temp.d3_feedback_role() = 'HR'::text)",
      "((pg_temp.d3_feedback_role() = 'MANAGEMENT'::text) AND (status = 'PUBLISHED'::text) AND (visibility = 'PUBLIC'::text))",
      "((pg_temp.d3_feedback_role() = 'MANAGER'::text) AND pg_temp.d3_feedback_is_subordinate(employee_id))"
    ],
    "insert": [
      "((pg_temp.d3_feedback_role() = 'HR'::text) AND (proposed_by = pg_temp.d3_feedback_employee_uuid()))",
      "((pg_temp.d3_feedback_role() = 'MANAGER'::text) AND pg_temp.d3_feedback_is_subordinate(employee_id) AND (proposed_by = pg_temp.d3_feedback_employee_uuid()))"
    ],
    "update": [
      {
        "using": "(pg_temp.d3_feedback_role() = 'HR'::text)",
        "check": "(pg_temp.d3_feedback_role() = 'HR'::text)"
      }
    ],
    "delete": []
  },
  "d3_employee_skills": {
    "select": [
      "pg_temp.d3_can_view_employee(employee_id)"
    ],
    "insert": [],
    "update": [],
    "delete": []
  },
  "d3_employee_sync_events": {
    "select": [
      "(EXISTS ( SELECT 1\n   FROM pg_temp.d3_user_access_neon access\n  WHERE ((access.auth_user_id = ( SELECT (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid  AS uid)) AND (access.app_role = 'HR'::d3_app_role))))"
    ],
    "insert": [],
    "update": [],
    "delete": []
  },
  "d3_face_biometric_events": {
    "select": [
      "((auth_user_id = (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid ) OR pg_temp.d3_can_view_sensitive_employee(employee_id))"
    ],
    "insert": [
      "((auth_user_id = (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid ) AND (employee_id = pg_temp.d3_current_employee_uuid()))",
      "((auth_user_id = ( SELECT (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid  AS uid)) AND (employee_id = ( SELECT access.employee_id\n   FROM pg_temp.d3_user_access_neon access\n  WHERE (access.auth_user_id = ( SELECT (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid  AS uid)))))"
    ],
    "update": [],
    "delete": []
  },
  "d3_face_biometric_templates": {
    "select": [
      "(auth_user_id = ( SELECT (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid  AS uid))"
    ],
    "insert": [
      "((auth_user_id = (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid ) AND (employee_id = pg_temp.d3_current_employee_uuid()))"
    ],
    "update": [
      {
        "using": "(auth_user_id = (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid )",
        "check": "((auth_user_id = (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid ) AND (employee_id = pg_temp.d3_current_employee_uuid()))"
      }
    ],
    "delete": []
  },
  "d3_feedback_reward_audit_log": {
    "select": [
      "(pg_temp.d3_feedback_role() = 'HR'::text)",
      "((pg_temp.d3_feedback_role() = 'MANAGER'::text) AND pg_temp.d3_feedback_is_subordinate(target_employee_id))"
    ],
    "insert": [],
    "update": [],
    "delete": []
  },
  "d3_feedback_reward_notifications": {
    "select": [
      "(recipient_employee_id = pg_temp.d3_feedback_employee_uuid())"
    ],
    "insert": [],
    "update": [
      {
        "using": "(recipient_employee_id = pg_temp.d3_feedback_employee_uuid())",
        "check": "(recipient_employee_id = pg_temp.d3_feedback_employee_uuid())"
      }
    ],
    "delete": []
  },
  "d3_positions": {
    "select": [
      "true",
      "(pg_temp.d3_current_role() IS NOT NULL)",
      "true",
      "true"
    ],
    "insert": [],
    "update": [],
    "delete": []
  },
  "d3_ticket_attachments": {
    "select": [
      "(EXISTS ( SELECT 1\n   FROM d3_tickets ticket\n  WHERE ((ticket.id = d3_ticket_attachments.ticket_id) AND pg_temp.d3_can_view_sensitive_employee(ticket.employee_id))))"
    ],
    "insert": [
      "(EXISTS ( SELECT 1\n   FROM d3_tickets ticket\n  WHERE ((ticket.id = d3_ticket_attachments.ticket_id) AND pg_temp.d3_can_view_sensitive_employee(ticket.employee_id))))"
    ],
    "update": [],
    "delete": []
  },
  "d3_ticket_followups": {
    "select": [
      "(EXISTS ( SELECT 1\n   FROM d3_tickets ticket\n  WHERE ((ticket.id = d3_ticket_followups.ticket_id) AND pg_temp.d3_can_view_sensitive_employee(ticket.employee_id))))"
    ],
    "insert": [
      "((actor_employee_id = pg_temp.d3_current_access_employee_id()) AND (EXISTS ( SELECT 1\n   FROM d3_tickets ticket\n  WHERE ((ticket.id = d3_ticket_followups.ticket_id) AND pg_temp.d3_can_manage_sensitive_employee(ticket.employee_id)))))"
    ],
    "update": [],
    "delete": []
  },
  "d3_ticket_history": {
    "select": [
      "(EXISTS ( SELECT 1\n   FROM d3_tickets ticket\n  WHERE ((ticket.id = d3_ticket_history.ticket_id) AND pg_temp.d3_can_view_sensitive_employee(ticket.employee_id))))"
    ],
    "insert": [],
    "update": [],
    "delete": []
  },
  "d3_tickets": {
    "select": [
      "pg_temp.d3_can_view_sensitive_employee(employee_id)"
    ],
    "insert": [
      "((employee_id = pg_temp.d3_current_access_employee_id()) AND (pg_temp.d3_current_access_role() = ANY (ARRAY['EMPLOYEE'::d3_app_role, 'STAFF'::d3_app_role])))"
    ],
    "update": [
      {
        "using": "pg_temp.d3_can_manage_sensitive_employee(employee_id)",
        "check": "pg_temp.d3_can_manage_sensitive_employee(employee_id)"
      }
    ],
    "delete": []
  },
  "d3_user_access": {
    "select": [
      "(auth_user_id = ( SELECT (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid  AS uid))"
    ],
    "insert": [],
    "update": [],
    "delete": []
  },
  "d3_view_employee_360": {
    "select": [
      "pg_temp.d3_can_view_employee(id)"
    ],
    "insert": [],
    "update": [],
    "delete": []
  },
  "view_employee_certifications": {
    "select": [
      "pg_temp.d3_can_view_employee(employee_id)"
    ],
    "insert": [],
    "update": [],
    "delete": []
  },
  "d3_d1_department_mappings": {
    "select": [],
    "insert": [],
    "update": [],
    "delete": []
  },
  "d3_d1_position_mappings": {
    "select": [],
    "insert": [],
    "update": [],
    "delete": []
  },
  "b2_register": {
    "select": [
      "auth_user_id = (nullif(current_setting('request.jwt.claim.sub', true), ''))::uuid \n      or (select pg_temp.d3_current_role()) = 'HR'::public.d3_app_role\n      or exists (\n        select 1 from public.d3_b2_employee_sources as source\n        where source.b2_register_id = b2_register.id\n          and pg_temp.d3_can_view_employee_profile(source.employee_id)\n      )"
    ],
    "insert": [],
    "update": [],
    "delete": []
  }
};
