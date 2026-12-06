-- =============================================================================
-- Auditoría del panel: P1-5, P1-6, P1-3 y P1-10
--
-- 1. Denuncias "notice and action" (DSA art. 16) y derechos de autor (DMCA):
--    · profile_reports suma los motivos 'copyright' y 'privacy', el email y nombre opcionales de quien denuncia, la
--      declaración de buena fe y el idioma. report_profile los acepta (firma vieja de 4 argumentos borrada).
--      Derechos de autor exige nombre, email, declaración y detalle (≥ 20 caracteres: obra y link).
--    · Al resolver, admin_report_outcomes(perfil) da las denuncias resueltas con email sin avisar; la Edge Function
--      admin-support manda el resultado (art. 16.5) y marca con admin_mark_report_notified.
--    · Contranotificación: el pedido de revisión de un Space suspendido por derechos de autor lleva en el contexto
--      `counter_notice = 'yes'` y `legal_name` (mycen_support_context sólo guarda la marca con nombre).
-- 2. Pedidos de autoridades (P1-6): legal_requests (nadie la lee directo) + admin_save_legal_request /
--    admin_list_legal_requests; retención "por pedido legal" (admin_set_legal_hold) y número de denuncia externa
--    (NCMEC/UFECI…) en mycen_legal_holds.external_ref (admin_set_hold_reference). Cerrados hace 3 años se borran.
-- 3. Exportar los datos de quien no puede entrar (P1-3): acción 'export_account' de soporte (consulta comprobada, sin
--    retención por abuso infantil); mycen_support_account_export(cuenta) arma el JSON (sólo service_role) y la Edge
--    Function lo deja en el bucket privado mycen-exports con link de 7 días al email de la cuenta.
-- 4. Cambiar o liberar un username (P1-10): admin_rename_username(perfil, nuevo, liberar_anterior).
-- Todo queda en la bitácora del equipo. Idempotente. Se aplica en Supabase → SQL Editor después de 20261216000001.
-- Tests: tests/db/notice_legal_export.test.sql.
-- =============================================================================

begin;

-- ─── 1. Denuncias ────────────────────────────────────────────────────────────

alter table public.profile_reports drop constraint if exists profile_reports_reason_check;
alter table public.profile_reports add constraint profile_reports_reason_check check (reason in
  ('spam', 'scam', 'impersonation', 'hate', 'violence', 'sexual', 'illegal', 'copyright', 'privacy', 'other'));
alter table public.profile_reports add column if not exists contact_email text;
alter table public.profile_reports add column if not exists contact_name text;
alter table public.profile_reports add column if not exists good_faith boolean not null default false;
alter table public.profile_reports add column if not exists report_locale text;
alter table public.profile_reports add column if not exists outcome_notified_at timestamptz;
alter table public.profile_reports drop constraint if exists profile_reports_contact_email_check;
alter table public.profile_reports add constraint profile_reports_contact_email_check check (contact_email is null or (
  char_length(contact_email) between 3 and 254 and contact_email = lower(contact_email)
  and contact_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'));
alter table public.profile_reports drop constraint if exists profile_reports_contact_name_check;
alter table public.profile_reports add constraint profile_reports_contact_name_check check (char_length(coalesce(contact_name, '')) <= 120);
alter table public.profile_reports drop constraint if exists profile_reports_locale_check;
alter table public.profile_reports add constraint profile_reports_locale_check check (report_locale is null or report_locale in
  ('es','en','pt','fr','de','it','zh','ja','ko','hi','ar','ru'));

drop function if exists public.report_profile(text, text, text, text);
create or replace function public.report_profile(
  p_username      text,
  p_reason        text,
  p_details       text    default null,
  p_project_slug  text    default null,
  p_contact_email text    default null,
  p_contact_name  text    default null,
  p_good_faith    boolean default false,
  p_locale        text    default null
) returns text language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
declare
  v          public.profiles;
  v_id       uuid;
  v_project  uuid;
  v_headers  json;
  v_ua       text;
  v_ip       text;
  v_salt     text;
  v_hash     text;
  v_details  text := left(nullif(btrim(coalesce(p_details, '')), ''), 1000);
  v_email    text := lower(nullif(btrim(coalesce(p_contact_email, '')), ''));
  v_name     text := left(nullif(btrim(coalesce(p_contact_name, '')), ''), 120);
begin
  if p_reason is null or p_reason not in
     ('spam', 'scam', 'impersonation', 'hate', 'violence', 'sexual', 'illegal', 'copyright', 'privacy', 'other') then
    return 'invalid';
  end if;
  if v_email is not null and (char_length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') then
    return 'invalid';
  end if;
  -- Derechos de autor (DMCA / DSA art. 16.2): quién reclama, cómo responderle, qué obra y la declaración de buena fe
  if p_reason = 'copyright' and (v_email is null or v_name is null or not coalesce(p_good_faith, false)
                                 or char_length(coalesce(v_details, '')) < 20) then
    return 'invalid';
  end if;

  select o_id into v_id from mycen_find_space(p_username);
  select * into v from profiles where id = v_id;
  if not found or v.status <> 'published' or v.visibility = 'private' or mycen_space_suspended(v.id) then
    return 'not_found';
  end if;
  if auth.uid() is not distinct from v.user_id then return 'own_profile'; end if;

  if nullif(btrim(coalesce(p_project_slug, '')), '') is not null then
    select id into v_project from content_objects
    where identity_id = v.identity_id and type = 'project' and slug = lower(btrim(p_project_slug)) and status = 'published';
  end if;

  begin
    v_headers := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    v_headers := null;
  end;
  v_ua := coalesce(v_headers ->> 'user-agent', '');
  v_ip := coalesce(btrim(split_part(v_headers ->> 'x-forwarded-for', ',', 1)), v_headers ->> 'x-real-ip', '');
  if v_ua ~* '(bot|crawl|spider|slurp|headless|lighthouse|curl|wget|python-requests)' then
    return 'ok';   -- no se guarda, pero no se le avisa al bot
  end if;

  select value into v_salt from mycen_private.secrets where key = 'visitor_salt';
  v_hash := left(encode(sha256(convert_to(
              v_ip || '|' || v_ua || '|' || coalesce(auth.uid()::text, '') || '|' || current_date::text || '|' || coalesce(v_salt, ''),
              'UTF8')), 'hex'), 32);

  if exists (select 1 from profile_reports r
             where r.reporter_hash = v_hash and r.profile_id = v.id and r.created_at > now() - interval '1 day') then
    return 'duplicate';
  end if;
  if (select count(*) from profile_reports r
      where r.reporter_hash = v_hash and r.created_at > now() - interval '1 day') >= 10 then
    return 'rate_limited';
  end if;

  insert into profile_reports (profile_id, content_object_id, reason, details, reporter_hash, reporter_user_id,
                               contact_email, contact_name, good_faith, report_locale)
  values (v.id, v_project, p_reason, v_details, v_hash, auth.uid(), v_email, v_name, coalesce(p_good_faith, false),
          case when p_locale in ('es','en','pt','fr','de','it','zh','ja','ko','hi','ar','ru') then p_locale end);
  return 'ok';
end $$;
revoke all on function public.report_profile(text, text, text, text, text, text, boolean, text) from public;
grant execute on function public.report_profile(text, text, text, text, text, text, boolean, text) to anon, authenticated;

-- La lista del panel suma quién denunció (si dejó datos) y si ya se le avisó (20261215000001 + contacto)
create or replace function public.admin_list_reports(p_status text default 'open', p_before timestamptz default null, p_limit integer default 100)
returns jsonb language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
begin
  perform mycen_assert_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', r.id, 'reason', r.reason, 'details', r.details, 'status', r.status, 'created_at', r.created_at,
             'resolution_note', r.resolution_note, 'resolved_at', r.resolved_at,
             'contact_email', r.contact_email, 'contact_name', r.contact_name, 'good_faith', r.good_faith,
             'outcome_notified_at', r.outcome_notified_at,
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

-- Aviso del resultado a quien denunció (DSA art. 16.5): las resueltas con email todavía sin avisar
create or replace function public.admin_report_outcomes(p_profile_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
begin
  perform mycen_assert_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', r.id, 'email', r.contact_email, 'locale', coalesce(r.report_locale, 'es'), 'reason', r.reason,
             'outcome', case when r.status = 'actioned' then 'actioned' else 'dismissed' end,
             'handle', mycen_space_handle(r.profile_id)) order by r.created_at)
    from profile_reports r
    where r.profile_id = p_profile_id and r.status <> 'open' and r.contact_email is not null and r.outcome_notified_at is null
  ), '[]'::jsonb);
end $$;
revoke all on function public.admin_report_outcomes(uuid) from public, anon;
grant execute on function public.admin_report_outcomes(uuid) to authenticated;

create or replace function public.admin_mark_report_notified(p_ids uuid[])
returns integer language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
declare
  v_n integer;
begin
  perform mycen_assert_admin();
  update profile_reports set outcome_notified_at = now()
  where id = any(coalesce(p_ids, '{}')) and status <> 'open' and contact_email is not null and outcome_notified_at is null;
  get diagnostics v_n = row_count;
  if v_n > 0 then
    insert into admin_audit_log (admin_id, action, target_type, target_id, details)
    values (auth.uid(), 'report_outcome_notified', 'profile_reports', (p_ids)[1]::text, jsonb_build_object('count', v_n));
  end if;
  return v_n;
end $$;
revoke all on function public.admin_mark_report_notified(uuid[]) from public, anon;
grant execute on function public.admin_mark_report_notified(uuid[]) to authenticated;

-- Contexto de una consulta: suma la contranotificación (sólo con el nombre legal de quien la firma)
create or replace function public.mycen_support_context(p jsonb)
returns jsonb language sql immutable set search_path = public, pg_temp as $$
  with base as (
    select e.key as k, btrim(e.value #>> '{}') as v
    from jsonb_each(case when jsonb_typeof(p) = 'object' then p else '{}'::jsonb end) e
    where e.key in ('area', 'path', 'platform', 'release', 'tz', 'legal_name', 'counter_notice')
      and jsonb_typeof(e.value) = 'string' and btrim(e.value #>> '{}') <> ''
  )
  select coalesce(jsonb_object_agg(k, left(v, 120)), '{}'::jsonb)
  from base
  where k <> 'counter_notice' or (v = 'yes' and exists (select 1 from base b where b.k = 'legal_name'));
$$;
revoke all on function public.mycen_support_context(jsonb) from public, anon, authenticated;

-- ─── 2. Pedidos de autoridades ───────────────────────────────────────────────

create sequence if not exists public.legal_request_number_seq start 1;
create table if not exists public.legal_requests (
  id          uuid        primary key default gen_random_uuid(),
  number      bigint      not null unique default nextval('public.legal_request_number_seq'),
  authority   text        not null check (char_length(authority) between 2 and 200),
  country     text        check (char_length(coalesce(country, '')) <= 60),
  kind        text        not null check (kind in ('preservation', 'data', 'removal', 'emergency', 'other')),
  reference   text        check (char_length(coalesce(reference, '')) <= 200),
  received_at date        not null default current_date,
  due_at      date,
  status      text        not null default 'open' check (status in ('open', 'answered', 'refused', 'closed')),
  user_ids    uuid[]      not null default '{}',
  delivered   text        check (char_length(coalesce(delivered, '')) <= 4000),
  notes       text        check (char_length(coalesce(notes, '')) <= 4000),
  created_by  uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  closed_at   timestamptz
);
create index if not exists legal_requests_status_idx on public.legal_requests (status, created_at desc);
alter table public.legal_requests enable row level security;
revoke all on table public.legal_requests from public, anon, authenticated;
revoke all on sequence public.legal_request_number_seq from public, anon, authenticated;

alter table public.mycen_legal_holds add column if not exists request_id uuid references public.legal_requests(id) on delete set null;
alter table public.mycen_legal_holds add column if not exists external_ref text;
alter table public.mycen_legal_holds drop constraint if exists mycen_legal_holds_external_ref_check;
alter table public.mycen_legal_holds add constraint mycen_legal_holds_external_ref_check check (char_length(coalesce(external_ref, '')) <= 200);

create or replace function public.mycen_legal_text(p text, p_max integer)
returns text language sql immutable set search_path = public, pg_temp as $$
  select left(nullif(btrim(coalesce(p, '')), ''), p_max);
$$;
revoke all on function public.mycen_legal_text(text, integer) from public, anon, authenticated;

-- Alta o cambio (p_id null = nuevo). Devuelve { id, number }
create or replace function public.admin_save_legal_request(p_id uuid, p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
declare
  v_row     legal_requests;
  v_status  text := coalesce(p ->> 'status', 'open');
  v_users   uuid[];
begin
  perform mycen_assert_admin();
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'INVALID' using errcode = '22023'; end if;
  if mycen_legal_text(p ->> 'authority', 200) is null or char_length(btrim(p ->> 'authority')) < 2
     or coalesce(p ->> 'kind', '') not in ('preservation', 'data', 'removal', 'emergency', 'other')
     or v_status not in ('open', 'answered', 'refused', 'closed') then
    raise exception 'INVALID' using errcode = '22023';
  end if;
  -- Sólo cuentas que existen (las demás se descartan)
  select coalesce(array_agg(distinct u.id), '{}') into v_users
  from auth.users u
  where u.id::text in (select jsonb_array_elements_text(case when jsonb_typeof(p -> 'user_ids') = 'array' then p -> 'user_ids' else '[]'::jsonb end));

  if p_id is null then
    insert into legal_requests (authority, country, kind, reference, received_at, due_at, status, user_ids, delivered, notes,
                                created_by, closed_at)
    values (mycen_legal_text(p ->> 'authority', 200), mycen_legal_text(p ->> 'country', 60), p ->> 'kind',
            mycen_legal_text(p ->> 'reference', 200), coalesce((p ->> 'received_at')::date, current_date),
            (nullif(p ->> 'due_at', ''))::date, v_status, v_users, mycen_legal_text(p ->> 'delivered', 4000),
            mycen_legal_text(p ->> 'notes', 4000), auth.uid(), case when v_status <> 'open' then now() end)
    returning * into v_row;
  else
    update legal_requests set
      authority = mycen_legal_text(p ->> 'authority', 200), country = mycen_legal_text(p ->> 'country', 60),
      kind = p ->> 'kind', reference = mycen_legal_text(p ->> 'reference', 200),
      received_at = coalesce((p ->> 'received_at')::date, received_at), due_at = (nullif(p ->> 'due_at', ''))::date,
      status = v_status, user_ids = v_users, delivered = mycen_legal_text(p ->> 'delivered', 4000),
      notes = mycen_legal_text(p ->> 'notes', 4000), updated_at = now(),
      closed_at = case when v_status = 'open' then null else coalesce(closed_at, now()) end
    where id = p_id
    returning * into v_row;
    if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  end if;

  insert into admin_audit_log (admin_id, action, target_type, target_id, details)
  values (auth.uid(), case when p_id is null then 'legal_request_created' else 'legal_request_updated' end,
          'legal_requests', v_row.id::text,
          jsonb_build_object('number', v_row.number, 'kind', v_row.kind, 'status', v_row.status, 'accounts', cardinality(v_row.user_ids)));
  return jsonb_build_object('id', v_row.id, 'number', v_row.number);
exception when invalid_datetime_format or datetime_field_overflow then
  raise exception 'INVALID' using errcode = '22023';
end $$;
revoke all on function public.admin_save_legal_request(uuid, jsonb) from public, anon;
grant execute on function public.admin_save_legal_request(uuid, jsonb) to authenticated;

create or replace function public.admin_list_legal_requests(p_status text default 'open', p_before bigint default null, p_limit integer default 100)
returns jsonb language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
begin
  perform mycen_assert_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', r.id, 'number', r.number, 'authority', r.authority, 'country', r.country, 'kind', r.kind,
             'reference', r.reference, 'received_at', r.received_at, 'due_at', r.due_at, 'status', r.status,
             'delivered', r.delivered, 'notes', r.notes, 'created_at', r.created_at, 'closed_at', r.closed_at,
             'accounts', coalesce((
               select jsonb_agg(jsonb_build_object('user_id', u.id, 'email', lower(u.email),
                        'held', exists (select 1 from mycen_legal_holds h where h.user_id = u.id),
                        'handle', (select mycen_space_handle(p.id) from profiles p where p.user_id = u.id and p.is_primary limit 1)))
               from auth.users u where u.id = any(r.user_ids)), '[]'::jsonb))
           order by r.number desc)
    from (
      select * from legal_requests
      where case coalesce(p_status, 'open') when 'open' then status = 'open' when 'closed' then status <> 'open' else true end
        and (p_before is null or number < p_before)
      order by number desc
      limit least(greatest(coalesce(p_limit, 100), 1), 200)
    ) r
  ), '[]'::jsonb);
end $$;
revoke all on function public.admin_list_legal_requests(text, bigint, integer) from public, anon;
grant execute on function public.admin_list_legal_requests(text, bigint, integer) to authenticated;

-- Retención por pedido legal: la cuenta y sus archivos no se borran hasta levantarla (como abuso infantil)
create or replace function public.admin_set_legal_hold(p_user_id uuid, p_request_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
begin
  perform mycen_assert_admin();
  if not exists (select 1 from auth.users where id = p_user_id) then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if not exists (select 1 from legal_requests where id = p_request_id) then raise exception 'NO_REQUEST' using errcode = 'P0002'; end if;
  insert into mycen_legal_holds (user_id, reason, request_id, created_by)
  values (p_user_id, 'legal_request', p_request_id, auth.uid())
  on conflict (user_id) do update set request_id = coalesce(mycen_legal_holds.request_id, excluded.request_id);
  update legal_requests set user_ids = array(select distinct unnest(user_ids || p_user_id)), updated_at = now()
  where id = p_request_id;
  insert into admin_audit_log (admin_id, action, target_type, target_id, details)
  values (auth.uid(), 'legal_hold_set', 'auth.users', p_user_id::text,
          jsonb_build_object('request', (select number from legal_requests where id = p_request_id)));
  return jsonb_build_object('held', true);
end $$;
revoke all on function public.admin_set_legal_hold(uuid, uuid) from public, anon;
grant execute on function public.admin_set_legal_hold(uuid, uuid) to authenticated;

-- Número de la denuncia hecha afuera (NCMEC, UFECI, policía…): antes quedaba en un registro fuera del repo
create or replace function public.admin_set_hold_reference(p_user_id uuid, p_ref text)
returns void language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
begin
  perform mycen_assert_admin();
  update mycen_legal_holds set external_ref = mycen_legal_text(p_ref, 200) where user_id = p_user_id;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  insert into admin_audit_log (admin_id, action, target_type, target_id, details)
  values (auth.uid(), 'legal_hold_reference', 'auth.users', p_user_id::text, '{}'::jsonb);
end $$;
revoke all on function public.admin_set_hold_reference(uuid, text) from public, anon;
grant execute on function public.admin_set_hold_reference(uuid, text) to authenticated;

create or replace function public.admin_get_legal_hold(p_user_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
begin
  perform mycen_assert_admin();
  return (select jsonb_build_object('reason', h.reason, 'created_at', h.created_at, 'report_id', h.report_id,
                                    'request_id', h.request_id, 'external_ref', h.external_ref,
                                    'request_number', (select r.number from legal_requests r where r.id = h.request_id))
          from mycen_legal_holds h where h.user_id = p_user_id);
end $$;
revoke all on function public.admin_get_legal_hold(uuid) from public, anon;
grant execute on function public.admin_get_legal_hold(uuid) to authenticated;

-- Retención de la bandeja (20261214000001) + pedidos legales cerrados hace 3 años sin retención vigente
create or replace function public.mycen_support_housekeeping()
returns void language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
begin
  update support_tickets set status = 'resolved', resolved_at = now(), updated_at = now()
  where status = 'waiting_user' and coalesce(last_team_at, updated_at) < now() - interval '14 days';
  delete from support_tickets where status in ('resolved', 'closed') and coalesce(resolved_at, updated_at) < now() - interval '24 months';
  delete from support_identity_tokens where expires_at < now() - interval '7 days';
  delete from mycen_erasure_log where created_at < now() - interval '3 years';
  delete from legal_requests r
  where r.status <> 'open' and coalesce(r.closed_at, r.updated_at) < now() - interval '3 years'
    and not exists (select 1 from mycen_legal_holds h where h.request_id = r.id);
end $$;
revoke all on function public.mycen_support_housekeeping() from public, anon, authenticated;

-- ─── 3. Exportar los datos de quien no puede entrar ──────────────────────────

create or replace function public.admin_support_can(p_action text, p_user_id uuid, p_ticket_id uuid)
returns text language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  t         support_tickets;
  v_account uuid;
begin
  perform mycen_assert_admin();
  if p_action is null or p_action not in
     ('identity_check', 'login_link', 'recovery', 'reset_mfa', 'ban', 'unban', 'delete_account', 'export_account') then
    return 'invalid_action';
  end if;
  select * into t from support_tickets where id = p_ticket_id;
  if not found then return 'no_ticket'; end if;
  v_account := mycen_support_ticket_account(t.id);
  if p_action = 'identity_check' then
    if t.verified then return 'already_verified'; end if;
    return case when v_account is null then 'no_account' else 'ok' end;
  end if;
  if v_account is null then return 'no_account'; end if;
  if p_user_id is distinct from v_account then return 'account_mismatch'; end if;
  if p_action in ('login_link', 'recovery') then return 'ok'; end if;
  if not t.verified then return 'not_verified'; end if;
  if exists (select 1 from super_admins where user_id = v_account) then return 'is_admin'; end if;
  if p_action = 'delete_account' then
    if exists (select 1 from mycen_legal_holds where user_id = v_account) then return 'legal_hold'; end if;
    if exists (select 1 from restaurants where owner_id = v_account) then return 'has_business'; end if;
  end if;
  -- Con una retención por abuso sexual infantil no se le entrega nada (docs/seguridad/csam.md)
  if p_action = 'export_account' and exists (select 1 from mycen_legal_holds where user_id = v_account and reason = 'csam') then
    return 'legal_hold';
  end if;
  return 'ok';
end $$;
revoke all on function public.admin_support_can(text, uuid, uuid) from public, anon;
grant execute on function public.admin_support_can(text, uuid, uuid) to authenticated;

create or replace function public.admin_support_authorize(p_action text, p_user_id uuid, p_ticket_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
declare
  v_can     text;
  t         support_tickets;
  v_account uuid;
  v_email   text;
  v_locale  text;
begin
  perform mycen_assert_admin();
  if p_action not in ('identity_check', 'login_link', 'recovery', 'ban', 'unban', 'export_account') then
    return jsonb_build_object('ok', false, 'reason', 'invalid_action');
  end if;
  v_can := admin_support_can(p_action, p_user_id, p_ticket_id);
  if v_can <> 'ok' then return jsonb_build_object('ok', false, 'reason', v_can); end if;
  select * into t from support_tickets where id = p_ticket_id;
  v_account := mycen_support_ticket_account(t.id);
  if p_action = 'identity_check' then
    v_email := t.email;
  else
    select lower(email), coalesce(raw_user_meta_data ->> 'locale', null) into v_email, v_locale from auth.users where id = v_account;
  end if;
  v_locale := coalesce(
    case when v_locale in ('es','en','pt','fr','de','it','zh','ja','ko','hi','ar','ru') then v_locale end,
    (select language from user_settings where user_id = v_account), t.locale, 'es');
  insert into admin_audit_log (admin_id, action, target_type, target_id, details)
  values (auth.uid(), 'support_' || p_action, 'account', coalesce(v_account::text, t.id::text),
          jsonb_build_object('ticket', t.number));
  return jsonb_build_object('ok', true, 'email', v_email, 'locale', v_locale, 'number', t.number,
                            'user_id', v_account, 'ticket_id', t.id);
end $$;
revoke all on function public.admin_support_authorize(text, uuid, uuid) from public, anon;
grant execute on function public.admin_support_authorize(text, uuid, uuid) to authenticated;

-- La ficha de la consulta suma si se puede exportar (20261214000001 + export_account)
create or replace function public.admin_ticket_support_state(p_ticket_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public, auth, extensions, pg_temp as $$
declare
  v_account uuid;
  t         support_tickets;
begin
  perform mycen_assert_admin();
  select * into t from support_tickets where id = p_ticket_id;
  if not found then return null; end if;
  v_account := mycen_support_ticket_account(t.id);
  return jsonb_build_object(
    'identity_verified_at', t.identity_verified_at,
    'identity_check_pending', exists (select 1 from support_identity_tokens k where k.ticket_id = t.id and k.used_at is null and k.expires_at > now()),
    'account', case when v_account is null then null else (
      select jsonb_build_object(
        'user_id', u.id, 'email_confirmed', u.email_confirmed_at is not null,
        'banned', coalesce(u.banned_until > now(), false),
        'mfa_factors', (select count(*) from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified'),
        'is_admin', exists (select 1 from super_admins s where s.user_id = u.id),
        'legal_hold', exists (select 1 from mycen_legal_holds h where h.user_id = u.id),
        'has_business', exists (select 1 from restaurants r where r.owner_id = u.id))
      from auth.users u where u.id = v_account) end,
    'can', jsonb_build_object(
      'identity_check', admin_support_can('identity_check', v_account, t.id),
      'login_link',     admin_support_can('login_link', v_account, t.id),
      'recovery',       admin_support_can('recovery', v_account, t.id),
      'reset_mfa',      admin_support_can('reset_mfa', v_account, t.id),
      'ban',            admin_support_can('ban', v_account, t.id),
      'unban',          admin_support_can('unban', v_account, t.id),
      'delete_account', admin_support_can('delete_account', v_account, t.id),
      'export_account', admin_support_can('export_account', v_account, t.id))
  );
end $$;
revoke all on function public.admin_ticket_support_state(uuid) from public, anon;
grant execute on function public.admin_ticket_support_state(uuid) to authenticated;

-- El mismo contenido que "Descargar mis datos" (Studio → Ajustes), armado en la base. Sólo la Edge Function (service
-- role) lo llama, después de admin_support_authorize('export_account'): el equipo nunca ve el archivo.
create or replace function public.mycen_support_account_export(p_user_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  v_life     jsonb := '{}'::jsonb;
  v_identity jsonb := '{}'::jsonb;
  v_rows     jsonb;
  v_table    text;
  v_profiles uuid[];
  v_idents   uuid[];
  v_objects  uuid[];
begin
  select coalesce(array_agg(id), '{}') into v_profiles from profiles where user_id = p_user_id;
  select coalesce(array_agg(id), '{}') into v_idents from identities where user_id = p_user_id;

  foreach v_table in array array['life_goals', 'life_goal_milestones', 'life_goal_checkins', 'life_tasks', 'life_habits',
    'life_habit_logs', 'life_transactions', 'life_recurring_transactions', 'life_installment_plans', 'life_budgets',
    'life_categories', 'life_splits', 'life_brain_items', 'life_achievements', 'life_score', 'life_snapshots',
    'life_journal_entries', 'life_daily_reviews', 'life_weekly_reviews'] loop
    if to_regclass('public.' || v_table) is not null then
      execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from public.%I t where t.user_id = $1', v_table)
        into v_rows using p_user_id;
      v_life := v_life || jsonb_build_object(v_table, v_rows);
    end if;
  end loop;

  v_identity := jsonb_build_object(
    'identities', (select coalesce(jsonb_agg(to_jsonb(i)), '[]') from identities i where i.user_id = p_user_id),
    'profile_versions', (select coalesce(jsonb_agg(to_jsonb(v)), '[]') from profile_versions v where v.profile_id = any(v_profiles)),
    'profile_messages', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'profile_id', m.profile_id, 'kind', m.kind,
                           'name', m.name, 'contact', m.contact, 'message', m.message, 'details', m.details,
                           'created_at', m.created_at, 'read_at', m.read_at)), '[]')
                         from profile_messages m where m.profile_id = any(v_profiles)));
  if to_regclass('public.profile_subscribers') is not null then
    execute 'select coalesce(jsonb_agg(jsonb_build_object(''id'', s.id, ''profile_id'', s.profile_id, ''email'', s.email,
               ''name'', s.name, ''consent_at'', s.consent_at, ''locale'', s.locale, ''created_at'', s.created_at)), ''[]''::jsonb)
             from public.profile_subscribers s where s.profile_id = any($1)'
      into v_rows using v_profiles;
    v_identity := v_identity || jsonb_build_object('profile_subscribers', v_rows);
  end if;
  select coalesce(array_agg(id), '{}') into v_objects from content_objects where identity_id = any(v_idents);
  v_identity := v_identity || jsonb_build_object(
    'content_objects', (select coalesce(jsonb_agg(to_jsonb(o)), '[]') from content_objects o where o.id = any(v_objects)),
    'content_blocks', (select coalesce(jsonb_agg(to_jsonb(b)), '[]') from content_blocks b where b.content_object_id = any(v_objects)));

  return jsonb_build_object(
    'exported_at', now(),
    'account', jsonb_build_object('id', p_user_id, 'email', (select lower(email) from auth.users where id = p_user_id)),
    'profiles', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from profiles p where p.id = any(v_profiles)),
    'profile_modules', (select coalesce(jsonb_agg(to_jsonb(m)), '[]') from profile_modules m
                        where m.profile_id = any(v_profiles) and m.deleted_at is null),
    'identity', v_identity,
    'life_os', v_life);
end $$;
revoke all on function public.mycen_support_account_export(uuid) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.mycen_support_account_export(uuid) to service_role;
  end if;
end $$;

-- Bucket privado para las copias (sin políticas: sólo el service role de la Edge Function)
insert into storage.buckets (id, name, public)
values ('mycen-exports', 'mycen-exports', false)
on conflict (id) do update set public = false;

-- ─── 4. Cambiar o liberar un username ────────────────────────────────────────
-- Sólo el principal tiene username. Con p_release_old el nombre anterior queda libre (sin redirección); si no, el
-- anterior redirige al nuevo como siempre. Las reglas de formato y reservados son las de mycen_validate_username.
create or replace function public.admin_rename_username(p_profile_id uuid, p_new text, p_release_old boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
declare
  v_old text;
  v_new text := lower(btrim(coalesce(p_new, '')));
begin
  perform mycen_assert_admin();
  select username into v_old from profiles where id = p_profile_id;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  if v_old is null then return jsonb_build_object('ok', false, 'reason', 'no_username'); end if;
  if v_new = v_old then return jsonb_build_object('ok', false, 'reason', 'same'); end if;
  if v_new !~ '^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$' or v_new like '%--%' then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;
  if exists (select 1 from profiles where username = v_new) then return jsonb_build_object('ok', false, 'reason', 'taken'); end if;
  begin
    update profiles set username = v_new where id = p_profile_id;
  exception
    when unique_violation then return jsonb_build_object('ok', false, 'reason', 'taken');
    when others then
      if sqlerrm in ('USERNAME_RESERVED', 'USERNAME_INVALID', 'USERNAME_TAKEN') then
        return jsonb_build_object('ok', false, 'reason', lower(replace(sqlerrm, 'USERNAME_', '')));
      end if;
      raise;
  end;
  if coalesce(p_release_old, false) then
    delete from profile_username_history where old_username = v_old;
  end if;
  insert into admin_audit_log (admin_id, action, target_type, target_id, details)
  values (auth.uid(), 'username_changed', 'profiles', p_profile_id::text,
          jsonb_build_object('old', v_old, 'new', v_new, 'released', coalesce(p_release_old, false)));
  return jsonb_build_object('ok', true, 'old', v_old, 'new', v_new);
end $$;
revoke all on function public.admin_rename_username(uuid, text, boolean) from public, anon;
grant execute on function public.admin_rename_username(uuid, text, boolean) to authenticated;

commit;

notify pgrst, 'reload schema';
