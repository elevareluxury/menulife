-- =============================================================================
-- Soporte, parte 3: orden del panel (auditoría del panel P0-6, P1-4, P1-7, P1-8)
--
-- · Notas internas en la ficha de una cuenta (support_account_notes: nadie las lee directo; admin_add_account_note,
--   admin_list_account_notes, admin_delete_account_note; bitácora). Se borran con la cuenta.
-- · Listas del panel con "ver más": admin_list_reports, admin_list_message_reports, admin_list_errors,
--   admin_list_verifications y admin_list_suspended aceptan p_before (fecha de la última fila) y p_limit (≤ 200).
--   Devuelven lo mismo de siempre (un arreglo); la suspendidas ya no crece sin tope.
-- · Bitácora que faltaba: resolver un mensaje denunciado, cambios en testimonios y en la configuración de la landing.
-- · Retención (mycen_purge_expired): denuncias y mensajes denunciados resueltos hace más de 2 años y pedidos de
--   verificación resueltos hace más de 2 años se borran, salvo los de una cuenta con retención legal.
-- Idempotente. Se aplica en Supabase → SQL Editor después de 20261214000001. Tests: tests/db/support_order.test.sql.
-- =============================================================================

begin;

-- ─── Notas de la cuenta ──────────────────────────────────────────────────────
create table if not exists public.support_account_notes (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        not null references auth.users(id) on delete cascade,
  author_id  uuid        references auth.users(id) on delete set null,
  body       text        not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists support_account_notes_user_idx on public.support_account_notes (user_id, created_at desc);
alter table public.support_account_notes enable row level security;
revoke all on public.support_account_notes from public, anon, authenticated;

create or replace function public.admin_add_account_note(p_user_id uuid, p_body text)
returns uuid language plpgsql volatile security definer set search_path = public, auth, extensions, pg_temp as $$
declare
  v_body text := btrim(coalesce(p_body, ''));
  v_id   uuid;
begin
  perform mycen_assert_admin();
  if not exists (select 1 from auth.users where id = p_user_id) then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if char_length(v_body) not between 1 and 2000 then raise exception 'INVALID' using errcode = '22023'; end if;
  insert into support_account_notes (user_id, author_id, body) values (p_user_id, auth.uid(), v_body) returning id into v_id;
  insert into admin_audit_log (admin_id, action, target_type, target_id, details)
  values (auth.uid(), 'account_note_added', 'account', p_user_id::text, '{}'::jsonb);
  return v_id;
end $$;
revoke all on function public.admin_add_account_note(uuid, text) from public, anon;
grant execute on function public.admin_add_account_note(uuid, text) to authenticated;

create or replace function public.admin_list_account_notes(p_user_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public, auth, extensions, pg_temp as $$
begin
  perform mycen_assert_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', n.id, 'body', n.body, 'created_at', n.created_at,
                                        'author_email', (select email from auth.users where id = n.author_id))
                     order by n.created_at desc)
    from (select * from support_account_notes where user_id = p_user_id order by created_at desc limit 100) n
  ), '[]'::jsonb);
end $$;
revoke all on function public.admin_list_account_notes(uuid) from public, anon;
grant execute on function public.admin_list_account_notes(uuid) to authenticated;

create or replace function public.admin_delete_account_note(p_note_id uuid)
returns void language plpgsql volatile security definer set search_path = public, auth, extensions, pg_temp as $$
declare v_user uuid;
begin
  perform mycen_assert_admin();
  delete from support_account_notes where id = p_note_id returning user_id into v_user;
  if v_user is not null then
    insert into admin_audit_log (admin_id, action, target_type, target_id, details)
    values (auth.uid(), 'account_note_deleted', 'account', v_user::text, '{}'::jsonb);
  end if;
end $$;
revoke all on function public.admin_delete_account_note(uuid) from public, anon;
grant execute on function public.admin_delete_account_note(uuid) to authenticated;

-- ─── Listas con "ver más" (misma forma de respuesta; p_before = fecha de la última fila recibida) ─────
drop function if exists public.admin_list_reports(text);
create or replace function public.admin_list_reports(p_status text default 'open', p_before timestamptz default null, p_limit integer default 100)
returns jsonb language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
begin
  perform mycen_assert_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', r.id, 'reason', r.reason, 'details', r.details, 'status', r.status, 'created_at', r.created_at,
             'resolution_note', r.resolution_note, 'resolved_at', r.resolved_at,
             'project', (select jsonb_build_object('slug', o.slug, 'title', o.title) from content_objects o where o.id = r.content_object_id),
             'profile', jsonb_build_object(
               'id', p.id, 'username', split_part(mycen_space_handle(p.id), '/', 1), 'handle', mycen_space_handle(p.id),
               'display_name', p.display_name, 'status', p.status,
               'suspended_at', p.suspended_at, 'suspension_reason', p.suspension_reason,
               'open_reports', (select count(*) from profile_reports x where x.profile_id = p.id and x.status = 'open')))
           order by r.created_at desc)
    from (
      select * from profile_reports
      where case coalesce(p_status, 'open')
              when 'open' then status = 'open'
              when 'resolved' then status <> 'open'
              else true end
        and (p_before is null or created_at < p_before)
      order by created_at desc
      limit least(greatest(coalesce(p_limit, 100), 1), 200)
    ) r
    join profiles p on p.id = r.profile_id
  ), '[]'::jsonb);
end $$;
revoke all on function public.admin_list_reports(text, timestamptz, integer) from public, anon;
grant execute on function public.admin_list_reports(text, timestamptz, integer) to authenticated;

drop function if exists public.admin_list_suspended();
create or replace function public.admin_list_suspended(p_before timestamptz default null, p_limit integer default 100)
returns jsonb language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
begin
  perform mycen_assert_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'username', split_part(mycen_space_handle(p.id), '/', 1),
                                        'handle', mycen_space_handle(p.id), 'display_name', p.display_name,
                                        'suspended_at', p.suspended_at, 'suspension_reason', p.suspension_reason)
                     order by p.suspended_at desc)
    from (
      select * from profiles
      where suspended_at is not null and (p_before is null or suspended_at < p_before)
      order by suspended_at desc
      limit least(greatest(coalesce(p_limit, 100), 1), 200)
    ) p
  ), '[]'::jsonb);
end $$;
revoke all on function public.admin_list_suspended(timestamptz, integer) from public, anon;
grant execute on function public.admin_list_suspended(timestamptz, integer) to authenticated;

drop function if exists public.admin_list_message_reports(text);
create or replace function public.admin_list_message_reports(p_status text default 'open', p_before timestamptz default null, p_limit integer default 100)
returns jsonb language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
begin
  perform mycen_assert_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', r.id, 'reason', r.reason, 'status', r.status, 'created_at', r.created_at,
             'sender_name', r.sender_name, 'sender_contact', r.sender_contact, 'message', r.message, 'details', r.details,
             'message_created_at', r.message_created_at, 'resolution_note', r.resolution_note, 'resolved_at', r.resolved_at,
             'profile', jsonb_build_object('id', p.id, 'handle', mycen_space_handle(p.id), 'display_name', p.display_name))
           order by r.created_at desc)
    from (
      select * from profile_message_reports
      where case coalesce(p_status, 'open')
              when 'open' then status = 'open'
              when 'resolved' then status <> 'open'
              else true end
        and (p_before is null or created_at < p_before)
      order by created_at desc
      limit least(greatest(coalesce(p_limit, 100), 1), 200)
    ) r
    join profiles p on p.id = r.profile_id
  ), '[]'::jsonb);
end $$;
revoke all on function public.admin_list_message_reports(text, timestamptz, integer) from public, anon;
grant execute on function public.admin_list_message_reports(text, timestamptz, integer) to authenticated;

drop function if exists public.admin_list_errors(text);
create or replace function public.admin_list_errors(p_status text default 'open', p_before timestamptz default null, p_limit integer default 100)
returns jsonb language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
begin
  perform mycen_assert_admin();
  delete from app_error_hits where day < current_date - 90;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', e.id, 'area', e.area, 'message', e.message, 'stack', e.stack, 'path', e.path,
             'release', e.release, 'browser', e.browser, 'count', e.count, 'first_seen', e.first_seen,
             'last_seen', e.last_seen, 'status', e.status, 'note', e.note, 'resolved_at', e.resolved_at,
             'reopened', e.reopened,
             'affected', (select count(*) from app_error_hits h where h.error_id = e.id),
             'affected_today', (select count(*) from app_error_hits h where h.error_id = e.id and h.day = current_date))
           order by e.last_seen desc)
    from (
      select * from app_errors
      where (coalesce(p_status, 'open') = 'all' or status = coalesce(p_status, 'open'))
        and (p_before is null or last_seen < p_before)
      order by last_seen desc
      limit least(greatest(coalesce(p_limit, 100), 1), 200)
    ) e
  ), '[]'::jsonb);
end $$;
revoke all on function public.admin_list_errors(text, timestamptz, integer) from public, anon;
grant execute on function public.admin_list_errors(text, timestamptz, integer) to authenticated;

drop function if exists public.admin_list_verifications(text);
create or replace function public.admin_list_verifications(p_status text default 'pending', p_before timestamptz default null, p_limit integer default 100)
returns jsonb language plpgsql stable security definer set search_path = public, auth, extensions, pg_temp as $$
begin
  perform mycen_assert_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', r.id, 'message', r.message, 'link', r.link, 'status', r.status, 'admin_note', r.admin_note,
             'created_at', r.created_at, 'reviewed_at', r.reviewed_at, 'user_id', r.user_id,
             'email', (select u.email from auth.users u where u.id = r.user_id),
             'verified', i.verified_at is not null,
             'profile', (select jsonb_build_object('username', p.username, 'display_name', p.display_name, 'status', p.status)
                         from profiles p where p.id = i.primary_space_id))
           order by r.created_at desc)
    from (
      select * from verification_requests
      where case coalesce(p_status, 'pending') when 'pending' then status = 'pending'
                                               when 'resolved' then status <> 'pending' else true end
        and (p_before is null or created_at < p_before)
      order by created_at desc
      limit least(greatest(coalesce(p_limit, 100), 1), 200)
    ) r
    join identities i on i.id = r.identity_id
  ), '[]'::jsonb);
end $$;
revoke all on function public.admin_list_verifications(text, timestamptz, integer) from public, anon;
grant execute on function public.admin_list_verifications(text, timestamptz, integer) to authenticated;

-- ─── Bitácora (20261105000001 + mensajes denunciados, testimonios y configuración de la landing) ─────
create or replace function public.mycen_audit_change()
returns trigger language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v_uid     uuid := auth.uid();
  v_action  text;
  v_target  text;
  v_details jsonb := '{}'::jsonb;
  v_row     record;
begin
  if tg_op = 'DELETE' then v_row := old; else v_row := new; end if;
  if v_uid is null or not public.mycen_is_admin() then return v_row; end if;

  if tg_table_name = 'profiles' then
    if new.suspended_at is not distinct from old.suspended_at then return new; end if;
    v_action := case when new.suspended_at is null then 'space_unsuspended' else 'space_suspended' end;
    v_target := new.id::text;
    v_details := jsonb_build_object('handle', public.mycen_space_handle(new.id), 'reason', new.suspension_reason);
  elsif tg_table_name = 'identities' then
    if new.verified_at is not distinct from old.verified_at then return new; end if;
    v_action := case when new.verified_at is null then 'verification_removed' else 'verified' end;
    v_target := new.user_id::text;
  elsif tg_table_name = 'profile_reports' then
    if new.status is not distinct from old.status then return new; end if;
    v_action := 'report_' || new.status;
    v_target := new.id::text;
    v_details := jsonb_build_object('profile_id', new.profile_id, 'reason', new.reason);
  elsif tg_table_name = 'profile_message_reports' then
    if new.status is not distinct from old.status then return new; end if;
    v_action := 'message_report_' || new.status;
    v_target := new.id::text;
    v_details := jsonb_build_object('profile_id', new.profile_id, 'reason', new.reason);
  elsif tg_table_name = 'verification_requests' then
    if new.status is not distinct from old.status then return new; end if;
    v_action := 'verification_' || new.status;
    v_target := new.user_id::text;
  elsif tg_table_name = 'app_errors' then
    if new.status is not distinct from old.status then return new; end if;
    v_action := 'error_' || new.status;
    v_target := new.id::text;
    v_details := jsonb_build_object('message', left(new.message, 120));
  elsif tg_table_name = 'mycen_site_flags' then
    if tg_op = 'UPDATE' and new.enabled is not distinct from old.enabled then return new; end if;
    v_action := case when new.enabled then 'flag_on' else 'flag_off' end;
    v_target := new.key;
  elsif tg_table_name = 'testimonials' then
    v_action := 'testimonial_' || lower(tg_op);
    v_target := (to_jsonb(v_row) ->> 'id');
    v_details := jsonb_build_object('name', left(to_jsonb(v_row) ->> 'name', 80));
  elsif tg_table_name = 'site_config' then
    v_action := 'site_config_' || lower(tg_op);
    v_target := (to_jsonb(v_row) ->> 'id');
  else
    return v_row;
  end if;

  insert into admin_audit_log (admin_id, action, target_type, target_id, details)
  values (v_uid, v_action, tg_table_name, v_target, v_details);
  return v_row;
end $$;
revoke all on function public.mycen_audit_change() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['profile_message_reports', 'testimonials', 'site_config'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists mycen_audit on public.%I', t);
      execute format('create trigger mycen_audit after %s on public.%I for each row execute function public.mycen_audit_change()',
                     case when t = 'profile_message_reports' then 'update' else 'insert or update or delete' end, t);
    end if;
  end loop;
end $$;

-- ─── Retención (20261125000001 + denuncias, mensajes denunciados y verificaciones resueltos hace 2 años) ─────
create or replace function public.mycen_purge_expired()
returns jsonb language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
declare
  n_events   bigint := 0;
  n_activity bigint := 0;
  n_hits     bigint := 0;
  n_audit    bigint := 0;
  n_visits   bigint := 0;
  n_reports  bigint := 0;
  n_msgrep   bigint := 0;
  n_verif    bigint := 0;
begin
  if to_regclass('public.product_events') is not null then
    delete from product_events where created_at < now() - interval '25 months';
    get diagnostics n_events = row_count;
  end if;
  if to_regclass('public.user_activity_days') is not null then
    delete from user_activity_days where day < (current_date - interval '25 months')::date;
    get diagnostics n_activity = row_count;
  end if;
  if to_regclass('public.app_error_hits') is not null then
    delete from app_error_hits where day < current_date - 90;
    get diagnostics n_hits = row_count;
  end if;
  if to_regclass('public.admin_audit_log') is not null then
    perform set_config('mycen.retention_purge', 'on', true);
    delete from admin_audit_log where created_at < now() - interval '3 years';
    get diagnostics n_audit = row_count;
    perform set_config('mycen.retention_purge', '', true);
  end if;
  delete from profile_events where id in (
    select id from profile_events where created_at < now() - interval '13 months' limit 200000);
  get diagnostics n_visits = row_count;
  delete from mycen_link_flags where created_at < now() - interval '13 months';

  -- Lo resuelto hace más de 2 años, salvo lo de una cuenta con retención legal (la evidencia queda)
  delete from profile_reports r
  where r.status <> 'open' and coalesce(r.resolved_at, r.created_at) < now() - interval '2 years'
    and not exists (select 1 from profiles p join mycen_legal_holds h on h.user_id = p.user_id where p.id = r.profile_id);
  get diagnostics n_reports = row_count;
  if to_regclass('public.profile_message_reports') is not null then
    delete from profile_message_reports r
    where r.status <> 'open' and coalesce(r.resolved_at, r.created_at) < now() - interval '2 years'
      and not exists (select 1 from profiles p join mycen_legal_holds h on h.user_id = p.user_id where p.id = r.profile_id);
    get diagnostics n_msgrep = row_count;
  end if;
  delete from verification_requests v
  where v.status <> 'pending' and coalesce(v.reviewed_at, v.created_at) < now() - interval '2 years'
    and not exists (select 1 from mycen_legal_holds h where h.user_id = v.user_id);
  get diagnostics n_verif = row_count;

  return jsonb_build_object('product_events', n_events, 'user_activity_days', n_activity,
    'app_error_hits', n_hits, 'admin_audit_log', n_audit, 'profile_events', n_visits,
    'profile_reports', n_reports, 'profile_message_reports', n_msgrep, 'verification_requests', n_verif, 'at', now());
end $$;
revoke all on function public.mycen_purge_expired() from public, anon, authenticated;

commit;

notify pgrst, 'reload schema';
