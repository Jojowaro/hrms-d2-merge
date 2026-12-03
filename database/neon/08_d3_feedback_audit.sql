-- Review the existing triggers and take a backup before applying to a shared database.
-- Rollback: drop the three triggers and the two private functions created below.
begin;

do $block$
begin
  if exists (
    select 1 from pg_catalog.pg_trigger
    where tgrelid in ('public.d3_employee_feedback'::regclass, 'public.d3_employee_rewards'::regclass)
      and tgname in ('d3_employee_feedback_audit', 'd3_employee_rewards_audit', 'd3_employee_feedback_guard_update')
      and not tgisinternal
  ) then
    raise exception 'Existing D3 feedback triggers require review before applying this script';
  end if;
end;
$block$;

create or replace function private.d3_neon_feedback_audit_and_notify()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $function$
declare
  actor_auth uuid := nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  actor uuid;
  action_name text;
  event_name text;
  message_text text;
  entity_name text;
begin
  select source.employee_id into actor
  from public.b2_register registration
  join public.d3_b2_employee_sources source on source.b2_register_id = registration.id
  where registration.auth_user_id = actor_auth and registration.is_active is true
  limit 1;

  if tg_table_name = 'd3_employee_feedback' then
    entity_name := 'FEEDBACK';
    action_name := case when tg_op = 'INSERT' then 'CREATE' when old.follow_up_status is distinct from new.follow_up_status then 'STATUS_CHANGE' else 'UPDATE' end;
    event_name := case when tg_op = 'INSERT' then 'FEEDBACK_CREATED' when old.follow_up_status is distinct from new.follow_up_status then 'FEEDBACK_STATUS_CHANGED' else 'FEEDBACK_UPDATED' end;
    message_text := case when tg_op = 'INSERT' then 'Feedback baru tersedia untuk Anda.' else 'Feedback Anda telah diperbarui.' end;
    insert into public.d3_feedback_reward_audit_log(entity_type, entity_id, target_employee_id, action, actor_auth_user_id, actor_employee_id, before_data, after_data)
    values (entity_name, new.id, new.employee_id, action_name, actor_auth, actor, case when tg_op = 'UPDATE' then to_jsonb(old) else null end, to_jsonb(new));
  else
    entity_name := 'REWARD';
    action_name := case when tg_op = 'INSERT' then 'SUBMIT' when old.status is distinct from new.status then case new.status when 'APPROVED' then 'APPROVE' when 'REJECTED' then 'REJECT' when 'PUBLISHED' then 'PUBLISH' else 'UPDATE' end else 'UPDATE' end;
    event_name := case when tg_op = 'INSERT' then 'REWARD_SUBMITTED' else 'REWARD_STATUS_CHANGED' end;
    message_text := case when tg_op = 'INSERT' then 'Reward baru telah diajukan untuk Anda.' else 'Status reward Anda telah diperbarui.' end;
    insert into public.d3_feedback_reward_audit_log(entity_type, entity_id, target_employee_id, action, actor_auth_user_id, actor_employee_id, before_data, after_data, reason)
    values (entity_name, new.id, new.employee_id, action_name, actor_auth, actor, case when tg_op = 'UPDATE' then to_jsonb(old) else null end, to_jsonb(new), new.approval_reason);
  end if;

  insert into public.d3_feedback_reward_notifications(recipient_employee_id, entity_type, entity_id, event_type, message)
  select distinct recipient_id, entity_name, new.id, event_name, message_text
  from (
    select new.employee_id as recipient_id
    union all select actor
    union all
    select source.employee_id
    from public.b2_register registration
    join public.d3_b2_employee_sources source on source.b2_register_id = registration.id
    where registration.is_active is true and registration.app_role = 'HR'
  ) recipients
  where recipient_id is not null;
  return new;
end;
$function$;

create or replace function private.d3_neon_feedback_guard()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $function$
declare
  actor_role text;
begin
  select app_role::text into actor_role from public.b2_register
  where auth_user_id = nullif(current_setting('request.jwt.claim.sub', true), '')::uuid and is_active is true
  limit 1;
  if actor_role in ('EMPLOYEE', 'STAFF') then
    if old.employee_id is distinct from new.employee_id or old.given_by is distinct from new.given_by
      or old.date is distinct from new.date or old.title is distinct from new.title
      or old.feedback_type is distinct from new.feedback_type or old.category is distinct from new.category
      or old.feedback_text is distinct from new.feedback_text or old.follow_up_text is distinct from new.follow_up_text
      or old.target_date is distinct from new.target_date then
      raise exception 'Employee may only update feedback progress' using errcode = '42501';
    end if;
    if (old.follow_up_status = 'NEW' and new.follow_up_status not in ('NEW', 'READ'))
      or (old.follow_up_status = 'READ' and new.follow_up_status not in ('READ', 'IN_PROGRESS'))
      or (old.follow_up_status in ('IN_PROGRESS', 'COMPLETED') and new.follow_up_status is distinct from old.follow_up_status) then
      raise exception 'Invalid feedback status transition' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$function$;

revoke all on function private.d3_neon_feedback_audit_and_notify() from public;
revoke all on function private.d3_neon_feedback_guard() from public;

-- Existing triggers with these names cause an error, so they must be inspected before deployment.
create trigger d3_neon_feedback_audit after insert or update on public.d3_employee_feedback
for each row execute function private.d3_neon_feedback_audit_and_notify();
create trigger d3_neon_rewards_audit after insert or update on public.d3_employee_rewards
for each row execute function private.d3_neon_feedback_audit_and_notify();
create trigger d3_neon_feedback_guard before update on public.d3_employee_feedback
for each row execute function private.d3_neon_feedback_guard();

commit;
