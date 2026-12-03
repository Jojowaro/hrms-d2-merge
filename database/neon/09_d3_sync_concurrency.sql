-- Replaces only the B2-to-D3 sync function. Review schema and back up the existing function before deployment.
begin;
CREATE OR REPLACE FUNCTION private.d3_sync_employee_from_b2(p_b2_register_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare v_b2_id uuid; v_employee_code text; v_full_name text; v_email text; v_phone text; v_position_id uuid; v_department_id uuid; v_employment_status text; v_created_at timestamptz; v_is_active boolean; v_employee_id uuid; v_candidate_count integer; v_link_kind text; v_status text;
begin
  select register.id, register.employee_id, register.full_name, register.email, register.phone, register.position_id, register.departement_id, register.employment_status, register.created_at, register.is_active into v_b2_id, v_employee_code, v_full_name, v_email, v_phone, v_position_id, v_department_id, v_employment_status, v_created_at, v_is_active from public.b2_register register where register.id = p_b2_register_id;
  if not found or v_is_active is not true or exists (select 1 from public.d3_b2_employee_sources source where source.b2_register_id = v_b2_id) then return; end if;
  if nullif(btrim(v_employee_code), '') is null or nullif(btrim(v_full_name), '') is null or nullif(btrim(v_email), '') is null or v_position_id is null or v_department_id is null or v_created_at is null then
    insert into public.d3_employee_sync_events (b2_register_id,event_kind,message) values (v_b2_id,'WAITING_MASTER','Registrasi B2 aktif belum memiliki data employee yang lengkap.') on conflict (b2_register_id,event_kind) do update set message=excluded.message; return;
  end if;
  if not exists (select 1 from public.d3_departments department where department.id=v_department_id) or not exists (select 1 from public.d3_positions position where position.id=v_position_id and position.department_id=v_department_id) then
    insert into public.d3_employee_sync_events (b2_register_id,event_kind,message) values (v_b2_id,'WAITING_MASTER','Menunggu mapping Department dan Position D3 yang valid.') on conflict (b2_register_id,event_kind) do update set message=excluded.message; return;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('d3:b2:employee:' || lower(btrim(v_employee_code))));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('d3:b2:email:' || lower(btrim(v_email))));
  if exists (select 1 from public.d3_b2_employee_sources source where source.b2_register_id = v_b2_id) then return; end if;
  select count(*) into v_candidate_count from public.d3_employee employee where lower(btrim(employee.employee_id))=lower(btrim(v_employee_code)) or lower(btrim(employee.email))=lower(btrim(v_email));
  if v_candidate_count>1 then insert into public.d3_employee_sync_events (b2_register_id,event_kind,message) values (v_b2_id,'AMBIGUOUS_IDENTIFIER','Employee ID atau email B2 cocok dengan lebih dari satu employee D3.') on conflict (b2_register_id,event_kind) do update set message=excluded.message; return; end if;
  if v_candidate_count=1 then
    select employee.id into v_employee_id from public.d3_employee employee where lower(btrim(employee.employee_id))=lower(btrim(v_employee_code)) or lower(btrim(employee.email))=lower(btrim(v_email)) limit 1;
    if exists (select 1 from public.d3_b2_employee_sources source where source.employee_id=v_employee_id) then
      update public.d3_employee_sync_events set event_kind='AMBIGUOUS_IDENTIFIER',employee_id=v_employee_id,message='Employee D3 yang cocok sudah terhubung ke registrasi B2 lain; tidak dibuat duplikasi.' where b2_register_id=v_b2_id and event_kind='MATCHED';
      insert into public.d3_employee_sync_events (b2_register_id,employee_id,event_kind,message) values (v_b2_id,v_employee_id,'AMBIGUOUS_IDENTIFIER','Employee D3 yang cocok sudah terhubung ke registrasi B2 lain; tidak dibuat duplikasi.') on conflict (b2_register_id,event_kind) do update set employee_id=excluded.employee_id,message=excluded.message; return;
    end if;
    v_link_kind:='MATCHED';
  else
    v_status:=upper(btrim(coalesce(v_employment_status,''))); if v_status not in ('PERMANENT','CONTRACT','PROBATION','INTERN','RESIGNED','TERMINATED') then v_status:='PROBATION'; end if;
    insert into public.d3_employee (employee_id,full_name,email,phone,position_id,department_id,employment_status,join_date,work_location) values (btrim(v_employee_code),btrim(v_full_name),lower(btrim(v_email)),nullif(btrim(v_phone),''),v_position_id,v_department_id,v_status,v_created_at::date,'HQ') returning id into v_employee_id;
    v_link_kind:='CREATED';
  end if;
  insert into public.d3_b2_employee_sources (b2_register_id,employee_id,link_kind) values (v_b2_id,v_employee_id,v_link_kind);
  insert into public.d3_employee_sync_events (b2_register_id,employee_id,event_kind,message) values (v_b2_id,v_employee_id,v_link_kind,case when v_link_kind='CREATED' then 'Employee baru dibuat otomatis dari registrasi B2 aktif.' else 'Employee D3 yang sudah ada berhasil dikaitkan ke registrasi B2 aktif.' end) on conflict (b2_register_id,event_kind) do update set employee_id=excluded.employee_id,message=excluded.message;
exception when unique_violation then
  insert into public.d3_employee_sync_events (b2_register_id,event_kind,message) values (v_b2_id,'AMBIGUOUS_IDENTIFIER','Identitas B2 tidak dapat dikaitkan secara aman ke employee D3.') on conflict (b2_register_id,event_kind) do update set message=excluded.message;
when others then
  insert into public.d3_employee_sync_events (b2_register_id,event_kind,message) values (v_b2_id,'SYNC_ERROR','Sinkronisasi employee B2 gagal diproses dengan aman.') on conflict (b2_register_id,event_kind) do update set message=excluded.message;
end;
$function$;
commit;
