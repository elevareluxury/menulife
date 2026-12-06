-- =============================================================================
-- Soporte, parte 2: acciones sobre la cuenta desde una consulta (auditoría del panel P0-2, P0-4, P0-5, P1-2, P1-9)
--
-- · Comprobar identidad: una consulta "sin comprobar" (formulario de /soporte) recibe un link de un solo uso en el email
--   de la consulta (Edge Function admin-support con service role guarda sólo el hash: el equipo nunca ve el link). Al
--   tocarlo (support_confirm_identity, pública), la consulta queda comprobada y vinculada a la cuenta de ese email.
-- · admin_support_authorize: la base decide si una acción se puede hacer sobre esa cuenta y esa consulta y la anota en
--   la bitácora antes de que la Edge Function la haga (link para entrar, cambiar contraseña, comprobar, bloquear).
--   Mandar un link al email de la propia cuenta no necesita consulta comprobada (llega a su dueño); sacar los dos
--   pasos, bloquear o borrar, sí. Nada de eso sobre cuentas del equipo.
-- · admin_reset_mfa (sacar la verificación en dos pasos) y admin_delete_account (borrar la cuenta: sin retención legal ni
--   negocio, escribiendo el email de la cuenta) con constancia en mycen_erasure_log (sólo hashes, 3 años).
-- · admin_account_detail suma confirmación del email, con qué entra, dos pasos, bloqueo, idioma, zona, retención y
--   consultas, y anota quién miró la ficha (una vez por persona del equipo, cuenta y hora).
-- Idempotente. Se aplica en Supabase → SQL Editor después de 20261213000001. Tests: tests/db/support_account_actions.test.sql.
-- =============================================================================

begin;

alter table public.support_tickets add column if not exists identity_verified_at timestamptz;

-- ─── Comprobar identidad por mail ────────────────────────────────────────────
create table if not exists public.support_identity_tokens (
  token_hash text        primary key check (char_length(token_hash) = 64),
  ticket_id  uuid        not null references public.support_tickets(id) on delete cascade,
  expires_at timestamptz not null,
  used_at    timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists support_identity_tokens_ticket_idx on public.support_identity_tokens (ticket_id);
alter table public.support_identity_tokens enable row level security;
revoke all on public.support_identity_tokens from public, anon, authenticated;

-- La cuenta de una consulta: la vinculada o, si no hay, la que tiene ese email
create or replace function public.mycen_support_ticket_account(p_ticket_id uuid)
returns uuid language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select coalesce(t.user_id, (select a.user_id from mycen_private.account_emails a where a.email_lc = t.email limit 1))
  from support_tickets t where t.id = p_ticket_id;
$$;
revoke all on function public.mycen_support_ticket_account(uuid) from public, anon, authenticated;

-- La guarda la Edge Function con service role (el token sale por mail y nadie del equipo lo ve)
create or replace function public.mycen_support_store_identity_token(p_ticket_id uuid, p_token_hash text)
returns void language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
begin
  if p_token_hash !~ '^[0-9a-f]{64}$' then raise exception 'INVALID_TOKEN' using errcode = '22023'; end if;
  -- Uno vigente por consulta: el nuevo reemplaza al anterior
  delete from support_identity_tokens where ticket_id = p_ticket_id and used_at is null;
  insert into support_identity_tokens (token_hash, ticket_id, expires_at) values (p_token_hash, p_ticket_id, now() + interval '24 hours');
end $$;
revoke all on function public.mycen_support_store_identity_token(uuid, text) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.mycen_support_store_identity_token(uuid, text) to service_role';
  end if;
end $$;

-- Pública: la persona toca el link del mail
create or replace function public.support_confirm_identity(p_token text)
returns text language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
declare
  v_hash text;
  k      support_identity_tokens;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{32,128}$' then return 'invalid'; end if;
  v_hash := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  select * into k from support_identity_tokens where token_hash = v_hash for update;
  if not found then return 'invalid'; end if;
  if k.used_at is not null then return 'used'; end if;
  if k.expires_at < now() then return 'expired'; end if;
  update support_identity_tokens set used_at = now() where token_hash = v_hash;
  update support_tickets set
    verified = true,
    identity_verified_at = now(),
    user_id = coalesce(user_id, mycen_support_ticket_account(id)),
    status = case when status in ('waiting_user', 'resolved') then 'open' else status end,
    updated_at = now()
  where id = k.ticket_id;
  return 'ok';
end $$;
revoke all on function public.support_confirm_identity(text) from public;
grant execute on function public.support_confirm_identity(text) to anon, authenticated;

-- ─── Qué se puede hacer ──────────────────────────────────────────────────────
-- 'ok' o el motivo: no_ticket, no_account, account_mismatch, not_verified, already_verified, is_admin, legal_hold,
-- has_business, invalid_action
create or replace function public.admin_support_can(p_action text, p_user_id uuid, p_ticket_id uuid)
returns text language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  t         support_tickets;
  v_account uuid;
begin
  perform mycen_assert_admin();
  if p_action is null or p_action not in
     ('identity_check', 'login_link', 'recovery', 'reset_mfa', 'ban', 'unban', 'delete_account') then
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
  -- Un link al email de la propia cuenta llega a su dueño: no hace falta haber comprobado la consulta
  if p_action in ('login_link', 'recovery') then return 'ok'; end if;
  if not t.verified then return 'not_verified'; end if;
  if exists (select 1 from super_admins where user_id = v_account) then return 'is_admin'; end if;
  if p_action = 'delete_account' then
    if exists (select 1 from mycen_legal_holds where user_id = v_account) then return 'legal_hold'; end if;
    if exists (select 1 from restaurants where owner_id = v_account) then return 'has_business'; end if;
  end if;
  return 'ok';
end $$;
revoke all on function public.admin_support_can(text, uuid, uuid) from public, anon;
grant execute on function public.admin_support_can(text, uuid, uuid) to authenticated;

-- Para la Edge Function: autoriza, anota en la bitácora y devuelve a qué email y en qué idioma escribir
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
  if p_action not in ('identity_check', 'login_link', 'recovery', 'ban', 'unban') then
    return jsonb_build_object('ok', false, 'reason', 'invalid_action');
  end if;
  v_can := admin_support_can(p_action, p_user_id, p_ticket_id);
  if v_can <> 'ok' then return jsonb_build_object('ok', false, 'reason', v_can); end if;
  select * into t from support_tickets where id = p_ticket_id;
  v_account := mycen_support_ticket_account(t.id);
  if p_action = 'identity_check' then
    v_email := t.email;   -- el link va al email de la consulta, que es el de la cuenta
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

-- ─── Sacar la verificación en dos pasos ──────────────────────────────────────
create or replace function public.admin_reset_mfa(p_user_id uuid, p_ticket_id uuid, p_confirm_email text)
returns jsonb language plpgsql volatile security definer set search_path = public, auth, extensions, pg_temp as $$
declare
  v_can   text;
  v_email text;
  v_n     integer;
  v_num   bigint;
  v_lang  text;
begin
  perform mycen_assert_admin();
  v_can := admin_support_can('reset_mfa', p_user_id, p_ticket_id);
  if v_can <> 'ok' then raise exception '%', upper(v_can) using errcode = '42501'; end if;
  select lower(email), raw_user_meta_data ->> 'locale' into v_email, v_lang from auth.users where id = p_user_id;
  if v_email is null or lower(btrim(coalesce(p_confirm_email, ''))) <> v_email then
    raise exception 'EMAIL_MISMATCH' using errcode = '22023';
  end if;
  delete from auth.mfa_factors where user_id = p_user_id;
  get diagnostics v_n = row_count;
  select number into v_num from support_tickets where id = p_ticket_id;
  insert into admin_audit_log (admin_id, action, target_type, target_id, details)
  values (auth.uid(), 'mfa_reset', 'account', p_user_id::text, jsonb_build_object('ticket', v_num, 'factors', v_n));
  return jsonb_build_object('factors', v_n, 'email', v_email,
    'locale', coalesce(case when v_lang in ('es','en','pt','fr','de','it','zh','ja','ko','hi','ar','ru') then v_lang end,
                       (select language from user_settings where user_id = p_user_id), 'es'),
    'number', v_num);
end $$;
revoke all on function public.admin_reset_mfa(uuid, uuid, text) from public, anon;
grant execute on function public.admin_reset_mfa(uuid, uuid, text) to authenticated;

-- ─── Borrar la cuenta a pedido ───────────────────────────────────────────────
-- Constancia de cada borrado hecho por el equipo, sin datos personales: hashes con sal del id y del email
create table if not exists public.mycen_erasure_log (
  id         uuid        primary key default gen_random_uuid(),
  user_hash  text        not null check (char_length(user_hash) = 64),
  email_hash text        not null check (char_length(email_hash) = 64),
  ticket     bigint,
  admin_id   uuid        not null,
  created_at timestamptz not null default now()
);
alter table public.mycen_erasure_log enable row level security;
revoke all on public.mycen_erasure_log from public, anon, authenticated;

create or replace function public.mycen_erasure_hash(p_value text)
returns text language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select encode(sha256(convert_to(lower(coalesce(p_value, '')) || '|mycen-erasure|' ||
    coalesce((select value from mycen_private.secrets where key = 'visitor_salt'), current_database()), 'UTF8')), 'hex');
$$;
revoke all on function public.mycen_erasure_hash(text) from public, anon, authenticated;

-- Los archivos (fotos y PDF) los borra antes la Edge Function admin-support con service role
create or replace function public.admin_delete_account(p_user_id uuid, p_ticket_id uuid, p_confirm_email text)
returns void language plpgsql volatile security definer set search_path = public, auth, extensions, pg_temp as $$
declare
  v_can   text;
  v_email text;
  v_num   bigint;
begin
  perform mycen_assert_admin();
  v_can := admin_support_can('delete_account', p_user_id, p_ticket_id);
  if v_can <> 'ok' then raise exception '%', upper(v_can) using errcode = '42501'; end if;
  select lower(email) into v_email from auth.users where id = p_user_id;
  if v_email is null or lower(btrim(coalesce(p_confirm_email, ''))) <> v_email then
    raise exception 'EMAIL_MISMATCH' using errcode = '22023';
  end if;
  select number into v_num from support_tickets where id = p_ticket_id;
  insert into mycen_erasure_log (user_hash, email_hash, ticket, admin_id)
  values (mycen_erasure_hash(p_user_id::text), mycen_erasure_hash(v_email), v_num, auth.uid());
  insert into admin_audit_log (admin_id, action, target_type, target_id, details)
  values (auth.uid(), 'account_deleted', 'account', p_user_id::text, jsonb_build_object('ticket', v_num));
  perform set_config('mycen.deleting_account', 'on', true);
  delete from auth.users where id = p_user_id;
  perform set_config('mycen.deleting_account', '', true);
end $$;
revoke all on function public.admin_delete_account(uuid, uuid, text) from public, anon;
grant execute on function public.admin_delete_account(uuid, uuid, text) to authenticated;

-- ─── Ficha de una cuenta (20261105000001) + lo que hace falta para atender, y quién la miró ─────────
create or replace function public.admin_account_detail(p_user_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = public, auth, extensions, pg_temp as $$
declare
  v_user record;
begin
  perform mycen_assert_admin();
  select id, email, created_at, last_sign_in_at, email_confirmed_at, banned_until, raw_user_meta_data
    into v_user from auth.users where id = p_user_id;
  if not found then return null; end if;

  if not exists (select 1 from admin_audit_log where admin_id = auth.uid() and action = 'account_viewed'
                 and target_id = p_user_id::text and created_at > now() - interval '1 hour') then
    insert into admin_audit_log (admin_id, action, target_type, target_id, details)
    values (auth.uid(), 'account_viewed', 'account', p_user_id::text, '{}'::jsonb);
  end if;

  return jsonb_build_object(
    'user_id', v_user.id, 'email', v_user.email, 'created_at', v_user.created_at, 'last_sign_in_at', v_user.last_sign_in_at,
    'email_confirmed_at', v_user.email_confirmed_at,
    'banned_until', case when v_user.banned_until > now() then v_user.banned_until end,
    'providers', coalesce((select jsonb_agg(distinct i.provider order by i.provider) from auth.identities i where i.user_id = v_user.id), '[]'::jsonb),
    'mfa_factors', (select count(*) from auth.mfa_factors f where f.user_id = v_user.id and f.status = 'verified'),
    'locale', coalesce((select language from user_settings where user_id = v_user.id), v_user.raw_user_meta_data ->> 'locale'),
    'timezone', (select timezone from user_settings where user_id = v_user.id),
    'legal_hold', (select jsonb_build_object('reason', h.reason, 'created_at', h.created_at) from mycen_legal_holds h where h.user_id = v_user.id),
    'tickets', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'number', t.number, 'kind', t.kind, 'status', t.status, 'created_at', t.created_at)
                       order by t.created_at desc)
      from (select * from support_tickets where user_id = v_user.id order by created_at desc limit 20) t), '[]'::jsonb),
    'is_admin', exists (select 1 from super_admins where user_id = v_user.id),
    'verified_at', (select verified_at from identities where user_id = v_user.id),
    'has_business', exists (select 1 from restaurants where owner_id = v_user.id),
    'spaces', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'handle', public.mycen_space_handle(s.id), 'display_name', s.display_name, 'status', s.status,
        'is_primary', s.is_primary, 'visibility', s.visibility, 'published_at', s.published_at,
        'suspended_at', s.suspended_at, 'suspension_reason', s.suspension_reason,
        'open_reports', (select count(*) from profile_reports r where r.profile_id = s.id and r.status = 'open'),
        'messages', (select count(*) from profile_messages m where m.profile_id = s.id),
        'subscribers', (select count(*) from profile_subscribers b where b.profile_id = s.id)
      ) order by s.is_primary desc, s.created_at)
      from profiles s where s.user_id = v_user.id
    ), '[]'::jsonb),
    -- Life OS: sólo cuántas cosas tiene y cuándo usó algo por última vez (nunca el contenido)
    'life', jsonb_build_object(
      'tasks',        (select count(*) from life_brain_items where user_id = v_user.id and type = 'task'),
      'captures',     (select count(*) from life_brain_items where user_id = v_user.id and type <> 'task'),
      'habits',       (select count(*) from life_habits where user_id = v_user.id),
      'transactions', (select count(*) from life_transactions where user_id = v_user.id),
      'last_activity', greatest(
        (select max(created_at) from life_brain_items where user_id = v_user.id),
        (select max(created_at) from life_transactions where user_id = v_user.id))
    ),
    'verification_pending', exists (select 1 from verification_requests where user_id = v_user.id and status = 'pending')
  );
end $$;
revoke all on function public.admin_account_detail(uuid) from public, anon;
grant execute on function public.admin_account_detail(uuid) to authenticated;

-- La ficha de la consulta suma si se comprobó por mail y qué tiene la cuenta (dos pasos, bloqueo, retención)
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
      'delete_account', admin_support_can('delete_account', v_account, t.id))
  );
end $$;
revoke all on function public.admin_ticket_support_state(uuid) from public, anon;
grant execute on function public.admin_ticket_support_state(uuid) to authenticated;

-- ─── Topes ───────────────────────────────────────────────────────────────────
-- Por IP y día (20261213000001 + confirmar identidad)
create or replace function public.mycen_rate_limit_for(p_rpc text)
returns integer language sql immutable set search_path = public, pg_temp as $$
  select case p_rpc
    when 'track_profile_event'      then 3000
    when 'submit_profile_message'   then 60
    when 'submit_profile_collab'    then 60
    when 'subscribe_profile'        then 60
    when 'vote_profile_poll'        then 300
    when 'report_profile'           then 30
    when 'report_client_error'      then 300
    when 'track_product_event'      then 600
    when 'submit_support_request'   then 20
    when 'support_confirm_identity' then 30
  end;
$$;
revoke all on function public.mycen_rate_limit_for(text) from public, anon, authenticated;

create or replace function public.mycen_mfa_pending_rpc_allowed(p_rpc text)
returns boolean language sql immutable set search_path = public, extensions, pg_temp as $$
  select coalesce(p_rpc, '') = any (array[
    'get_public_profile', 'get_public_project', 'get_profile_contact_card', 'track_profile_event', 'check_username',
    'report_profile', 'public_sitemap', 'report_client_error', 'submit_profile_message', 'submit_profile_collab',
    'track_product_event', 'subscribe_profile', 'get_site_flags', 'get_poll_results', 'vote_profile_poll',
    'life_calendar_feed', 'public_sitemap_index', 'public_sitemap_page', 'submit_support_request', 'support_confirm_identity'
  ]);
$$;
revoke all on function public.mycen_mfa_pending_rpc_allowed(text) from public, anon, authenticated;

-- Por cuenta y hora (20261210000001 + acciones de soporte)
create or replace function public.mycen_account_rate_limit_for(p_rpc text)
returns integer language sql immutable set search_path = public, extensions, pg_temp as $$
  select case p_rpc
    when 'publish_space'           then 60
    when 'restore_space_version'   then 30
    when 'duplicate_space'         then 20
    when 'publish_project'         then 60
    when 'record_referral'         then 10
    when 'admin_refresh_snapshot'  then 60
    when 'admin_reset_mfa'         then 10
    when 'admin_delete_account'    then 10
    when 'admin_support_authorize' then 120
  end;
$$;
revoke all on function public.mycen_account_rate_limit_for(text) from public, anon, authenticated;

-- ─── Retención (20261213000001 + links vencidos y constancias de borrado de más de 3 años) ─────────
create or replace function public.mycen_support_housekeeping()
returns void language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
begin
  update support_tickets set status = 'resolved', resolved_at = now(), updated_at = now()
  where status = 'waiting_user' and coalesce(last_team_at, updated_at) < now() - interval '14 days';
  delete from support_tickets where status in ('resolved', 'closed') and coalesce(resolved_at, updated_at) < now() - interval '24 months';
  delete from support_identity_tokens where expires_at < now() - interval '7 days';
  delete from mycen_erasure_log where created_at < now() - interval '3 years';
end $$;
revoke all on function public.mycen_support_housekeeping() from public, anon, authenticated;

commit;

notify pgrst, 'reload schema';
