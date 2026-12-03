begin;

-- Feedback & Reward
alter table public.d3_employee_feedback
  drop constraint if exists d3_feedback_text_length,
  drop constraint if exists d3_feedback_follow_up_length,
  drop constraint if exists d3_feedback_progress_note_length,
  add constraint d3_feedback_text_length check (char_length(feedback_text) <= 2000) not valid,
  add constraint d3_feedback_follow_up_length check (follow_up_text is null or char_length(follow_up_text) <= 1000) not valid,
  add constraint d3_feedback_progress_note_length check (progress_note is null or char_length(progress_note) <= 1000) not valid;

alter table public.d3_employee_rewards
  drop constraint if exists d3_reward_description_length,
  drop constraint if exists d3_reward_reason_length,
  drop constraint if exists d3_reward_approval_reason_length,
  drop constraint if exists d3_reward_evidence_path_length,
  add constraint d3_reward_description_length check (description is null or char_length(description) <= 2000) not valid,
  add constraint d3_reward_reason_length check (reason is null or char_length(reason) <= 2000) not valid,
  add constraint d3_reward_approval_reason_length check (approval_reason is null or char_length(approval_reason) <= 500) not valid,
  add constraint d3_reward_evidence_path_length check (evidence_path is null or char_length(evidence_path) <= 300) not valid;

alter table public.d3_feedback_reward_audit_log
  drop constraint if exists d3_fr_audit_reason_length,
  add constraint d3_fr_audit_reason_length check (reason is null or char_length(reason) <= 500) not valid;

-- Attendance History & Correction, Attendance Closing
alter table public.d3_attendances
  drop constraint if exists d3_attendance_notes_length,
  add constraint d3_attendance_notes_length check (notes is null or char_length(notes) <= 500) not valid;

alter table public.d3_attendance_corrections
  drop constraint if exists d3_attendance_correction_reason_length,
  drop constraint if exists d3_attendance_correction_review_note_length,
  add constraint d3_attendance_correction_reason_length check (reason is null or char_length(btrim(reason)) between 10 and 1000) not valid,
  add constraint d3_attendance_correction_review_note_length check (review_note is null or char_length(review_note) <= 500) not valid;

alter table public.d3_attendance_closings
  drop constraint if exists d3_attendance_closing_reason_length,
  add constraint d3_attendance_closing_reason_length check (reason is null or char_length(reason) <= 500) not valid;

-- Employee Report & Ticket: tighten to the web limits (existing rows fit).
alter table public.d3_tickets
  drop constraint if exists d3_tickets_title_check,
  drop constraint if exists d3_tickets_description_check,
  add constraint d3_tickets_title_check check (char_length(btrim(title)) between 3 and 120) not valid,
  add constraint d3_tickets_description_check check (char_length(btrim(description)) between 10 and 2000) not valid;

alter table public.d3_ticket_followups
  drop constraint if exists d3_ticket_followups_note_check,
  add constraint d3_ticket_followups_note_check check (char_length(btrim(note)) between 3 and 1000) not valid;

alter table public.d3_ticket_history
  drop constraint if exists d3_ticket_history_note_length,
  add constraint d3_ticket_history_note_length check (note is null or char_length(note) <= 1000) not valid;

-- Employee Profile
alter table public.d3_employee
  drop constraint if exists d3_employee_identity_number_length,
  add constraint d3_employee_identity_number_length check (identity_number is null or char_length(identity_number) <= 30) not valid;

alter table public.d3_employee_skills
  drop constraint if exists d3_employee_skill_evidence_length,
  add constraint d3_employee_skill_evidence_length check (evidence_notes is null or char_length(evidence_notes) <= 500) not valid;

alter table public.d3_employee_directory_hidden
  drop constraint if exists d3_directory_hidden_reason_length,
  add constraint d3_directory_hidden_reason_length check (char_length(reason) <= 300) not valid;

create or replace function private.d3_reject_premature_attendance_closing()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'CLOSED'
     and new.period_end >= (now() at time zone 'Asia/Jakarta')::date then
    raise exception 'Attendance period can only be closed up to yesterday'
      using errcode = '22023';
  end if;
  return new;
end;
$$;

revoke all on function private.d3_reject_premature_attendance_closing() from public;

drop trigger if exists d3_reject_premature_attendance_closing on public.d3_attendance_closings;
create trigger d3_reject_premature_attendance_closing
  before insert or update of period_start, period_end, status
  on public.d3_attendance_closings
  for each row
  execute function private.d3_reject_premature_attendance_closing();

create or replace function private.d3_protect_ticket_update()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  steps_back integer;
  is_step_back boolean;
begin
  if new.ticket_code is distinct from old.ticket_code
     or new.employee_id is distinct from old.employee_id
     or new.title is distinct from old.title
     or new.category is distinct from old.category
     or new.description is distinct from old.description
     or new.occurred_at is distinct from old.occurred_at
     or new.created_at is distinct from old.created_at then
    raise exception 'Only ticket workflow fields may be updated after creation';
  end if;

  if new.status is not distinct from old.status
     and new.priority is not distinct from old.priority
     and new.due_at is not distinct from old.due_at then
    raise exception 'At least one ticket workflow field must change when updating a ticket';
  end if;

  if new.status is distinct from old.status then
    is_step_back := (old.status::text = 'IN_PROGRESS' and new.status::text = 'TODO')
      or (old.status::text = 'RESOLVED' and new.status::text = 'IN_PROGRESS');

    if not (
      (old.status::text = 'PENDING' and new.status::text in ('TODO', 'IN_PROGRESS', 'REJECTED'))
      or (old.status::text = 'TODO' and new.status::text in ('IN_PROGRESS', 'REJECTED'))
      or (old.status::text = 'IN_PROGRESS' and new.status::text in ('RESOLVED', 'REJECTED'))
      or is_step_back
    ) then
      raise exception 'Ticket status cannot change from % to %', old.status, new.status
        using errcode = '22023';
    end if;

    if is_step_back then
      select count(*) into steps_back
      from public.d3_ticket_history history
      where history.ticket_id = old.id
        and history.event_type = 'STATUS_CHANGED'
        and ((history.from_status::text = 'IN_PROGRESS' and history.to_status::text = 'TODO')
          or (history.from_status::text = 'RESOLVED' and history.to_status::text = 'IN_PROGRESS'));
      if steps_back >= 2 then
        raise exception 'This ticket has already gone back two steps'
          using errcode = '22023';
      end if;
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.d3_write_ticket_history()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  current_actor uuid;
begin
  if tg_table_name = 'd3_tickets' and tg_op = 'INSERT' then
    insert into public.d3_ticket_history (
      ticket_id, actor_employee_id, event_type, to_status
    ) values (
      new.id, new.employee_id, 'CREATED', new.status
    );
    return new;
  end if;

  if tg_table_name = 'd3_tickets' and tg_op = 'UPDATE' then
    select coalesce(source.employee_id, legacy.id) into current_actor
    from public.b2_register registration
    left join public.d3_b2_employee_sources source on source.b2_register_id = registration.id
    left join lateral (
      select employee.id from public.d3_employee employee
      where lower(employee.email) = lower(registration.email)
      limit 1
    ) legacy on true
    where registration.auth_user_id = nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      and registration.is_active is true
    limit 1;

    if current_actor is null then
      raise exception 'Authenticated D3 user mapping is required for an audit entry';
    end if;

    if new.status is distinct from old.status then
      insert into public.d3_ticket_history (
        ticket_id, actor_employee_id, event_type, from_status, to_status
      ) values (
        new.id, current_actor, 'STATUS_CHANGED', old.status, new.status
      );
    end if;

    if new.priority is distinct from old.priority then
      insert into public.d3_ticket_history (
        ticket_id, actor_employee_id, event_type, note
      ) values (
        new.id, current_actor, 'PRIORITY_CHANGED', 'Priority changed to ' || new.priority::text
      );
    end if;

    if new.due_at is distinct from old.due_at then
      insert into public.d3_ticket_history (
        ticket_id, actor_employee_id, event_type, note
      ) values (
        new.id, current_actor, 'DUE_DATE_CHANGED',
        case when new.due_at is null then 'Due date cleared' else 'Due date updated' end
      );
    end if;

    return new;
  end if;

  if tg_table_name = 'd3_ticket_followups' and tg_op = 'INSERT' then
    insert into public.d3_ticket_history (
      ticket_id, actor_employee_id, event_type, note
    ) values (
      new.ticket_id, new.actor_employee_id, 'FOLLOW_UP_ADDED', new.note
    );
    return new;
  end if;

  return new;
end;
$function$;
DROP TRIGGER IF EXISTS d3_tickets_audit ON public.d3_tickets;
CREATE TRIGGER d3_tickets_audit
  AFTER INSERT OR UPDATE OF status, priority, due_at ON public.d3_tickets
  FOR EACH ROW EXECUTE FUNCTION private.d3_write_ticket_history();

DROP TRIGGER IF EXISTS d3_ticket_followups_audit ON public.d3_ticket_followups;
CREATE TRIGGER d3_ticket_followups_audit
  AFTER INSERT ON public.d3_ticket_followups
  FOR EACH ROW EXECUTE FUNCTION private.d3_write_ticket_history();

commit;
