-- =============================================================================
-- Soporte, parte 1: bandeja de consultas (auditoría del panel, docs/lanzamiento/auditoria-superadmin.md, P0-1)
--
-- · support_tickets / support_messages: RLS prendido y sin políticas; nadie de la app las lee ni escribe directo.
-- · La persona (con sesión): support_create_ticket (Studio/Life OS → Ajustes → Ayuda y "Pedir revisión" de un Space
--   suspendido), support_my_tickets ("Tus consultas") y support_reply. Usa el email de la cuenta: queda "comprobada".
-- · Sin sesión: submit_support_request (formulario de /soporte, para quien no puede entrar). Responde siempre igual
--   (no dice si el email tiene cuenta), trampa para bots, 3 por visitante y día, 500 por día en total y tope por IP en
--   el gancho de PostgREST. Llega "sin comprobar": el equipo no toca la cuenta sin comprobar que es la persona.
-- · El plazo (due_at) lo pone la base: primera respuesta en 24 h; copia de los datos en 10 días corridos y borrar en
--   5 días hábiles (lo que promete la privacidad).
-- · El equipo (super-admin con aal2): admin_list_tickets (paginada), admin_ticket_detail (anota la lectura una vez por
--   hora), admin_update_ticket, admin_add_ticket_note, admin_reply_ticket, admin_support_team; el mail lo manda la Edge
--   Function support-mail con la sesión del super-admin (admin_support_mail / admin_mark_support_mail). Todo queda en
--   admin_audit_log. admin_pending_counts suma consultas y mensajes denunciados; cron_alert_digest avisa las nuevas.
-- · Retención: lo resuelto o cerrado se borra a los 24 meses; lo que espera a la persona 14 días se da por resuelto.
-- Idempotente. Se aplica en Supabase → SQL Editor. Tests: tests/db/support_inbox.test.sql.
-- Vuelta atrás: drop table public.support_messages, public.support_tickets cascade; drop sequence
--   public.support_ticket_number_seq; drop function de cada RPC nueva; volver a aplicar 20261212000001 (digest) y
--   20261105000001 (admin_pending_counts).
-- =============================================================================

begin;

create sequence if not exists public.support_ticket_number_seq start 1001;
revoke all on sequence public.support_ticket_number_seq from public, anon, authenticated;

create table if not exists public.support_tickets (
  id                uuid        primary key default gen_random_uuid(),
  number            bigint      not null unique default nextval('public.support_ticket_number_seq'),
  user_id           uuid        references auth.users(id) on delete set null,
  email             text        not null check (char_length(email) between 3 and 254 and email = lower(email)
                                                and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  kind              text        not null check (kind in
                                  ('question', 'account', 'bug', 'appeal', 'data_access', 'data_erasure', 'legal')),
  locale            text        not null default 'es'
                                  check (locale in ('es','en','pt','fr','de','it','zh','ja','ko','hi','ar','ru')),
  status            text        not null default 'new' check (status in ('new', 'open', 'waiting_user', 'resolved', 'closed')),
  priority          text        not null default 'normal' check (priority in ('normal', 'urgent')),
  assignee          uuid        references auth.users(id) on delete set null,
  profile_id        uuid        references public.profiles(id) on delete set null,
  -- true = llegó con la sesión de la cuenta (el email es el de la cuenta); false = formulario público, sin comprobar
  verified          boolean     not null default false,
  sender_hash       text        check (char_length(coalesce(sender_hash, '')) <= 64),
  context           jsonb       not null default '{}'::jsonb
                                  check (jsonb_typeof(context) = 'object' and pg_column_size(context) <= 2048),
  due_at            timestamptz not null,
  first_response_at timestamptz,
  last_user_at      timestamptz not null default now(),
  last_team_at      timestamptz,
  resolved_at       timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists support_tickets_status_idx   on public.support_tickets (status, created_at);
create index if not exists support_tickets_assignee_idx on public.support_tickets (assignee, status);
create index if not exists support_tickets_user_idx     on public.support_tickets (user_id, created_at desc);
create index if not exists support_tickets_email_idx    on public.support_tickets (email);
create index if not exists support_tickets_hash_idx     on public.support_tickets (sender_hash, created_at) where sender_hash is not null;
create index if not exists support_tickets_queue_idx    on public.support_tickets (due_at) where status in ('new', 'open');

create table if not exists public.support_messages (
  id           uuid        primary key default gen_random_uuid(),
  ticket_id    uuid        not null references public.support_tickets(id) on delete cascade,
  -- user = la persona, team = respuesta del equipo (va por mail), note = nota interna (nunca sale)
  author       text        not null check (author in ('user', 'team', 'note')),
  author_id    uuid        references auth.users(id) on delete set null,
  body         text        not null check (char_length(body) between 1 and 8000),
  email_status text        check (email_status in ('pending', 'sent', 'failed')),
  email_error  text        check (char_length(coalesce(email_error, '')) <= 200),
  created_at   timestamptz not null default clock_timestamp()
);
create index if not exists support_messages_ticket_idx on public.support_messages (ticket_id, created_at);
create index if not exists support_messages_author_idx on public.support_messages (author_id, created_at) where author = 'user';

alter table public.support_tickets  enable row level security;
alter table public.support_messages enable row level security;
revoke all on public.support_tickets, public.support_messages from public, anon, authenticated;

-- ─── Plazos ──────────────────────────────────────────────────────────────────
-- 5 días hábiles (lunes a viernes, UTC) desde un momento
create or replace function public.mycen_add_business_days(p_from timestamptz, p_days integer)
returns timestamptz language plpgsql immutable set search_path = public, pg_temp as $$
declare
  v timestamptz := p_from;
  n integer := 0;
begin
  while n < greatest(coalesce(p_days, 0), 0) loop
    v := v + interval '1 day';
    if extract(isodow from v at time zone 'UTC') < 6 then n := n + 1; end if;
  end loop;
  return v;
end $$;
revoke all on function public.mycen_add_business_days(timestamptz, integer) from public, anon, authenticated;

-- Cuándo vence: pedidos de datos con el plazo de la privacidad; lo demás, responder en 24 h
create or replace function public.mycen_support_due(p_kind text, p_from timestamptz)
returns timestamptz language sql immutable set search_path = public, pg_temp as $$
  select case p_kind
    when 'data_access'  then p_from + interval '10 days'
    when 'data_erasure' then public.mycen_add_business_days(p_from, 5)
    else p_from + interval '24 hours'
  end;
$$;
revoke all on function public.mycen_support_due(text, timestamptz) from public, anon, authenticated;

-- Texto de la persona: sin espacios de más en los bordes, sin caracteres de control (salvo saltos y tabulaciones)
create or replace function public.mycen_support_clean(p_text text)
returns text language sql immutable set search_path = public, pg_temp as $$
  select btrim(regexp_replace(coalesce(p_text, ''), '[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]', '', 'g'));
$$;
revoke all on function public.mycen_support_clean(text) from public, anon, authenticated;

-- Contexto que manda la app: sólo claves conocidas y textos cortos
create or replace function public.mycen_support_context(p jsonb)
returns jsonb language sql immutable set search_path = public, pg_temp as $$
  select coalesce(jsonb_object_agg(k, left(v, 120)), '{}'::jsonb)
  from (
    select e.key as k, e.value #>> '{}' as v
    from jsonb_each(case when jsonb_typeof(p) = 'object' then p else '{}'::jsonb end) e
    where e.key in ('area', 'path', 'platform', 'release', 'tz') and jsonb_typeof(e.value) = 'string'
  ) x;
$$;
revoke all on function public.mycen_support_context(jsonb) from public, anon, authenticated;

-- ─── La persona, con sesión ──────────────────────────────────────────────────
create or replace function public.support_create_ticket(
  p_kind       text,
  p_body       text,
  p_context    jsonb default '{}'::jsonb,
  p_profile_id uuid  default null
) returns jsonb language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
declare
  v_uid    uuid := auth.uid();
  v_email  text;
  v_locale text;
  v_body   text := mycen_support_clean(p_body);
  v_id     uuid;
  v_number bigint;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  if p_kind is null or p_kind not in ('question', 'account', 'bug', 'appeal', 'data_access', 'data_erasure', 'legal')
     or char_length(v_body) not between 10 and 4000 then
    return jsonb_build_object('status', 'invalid');
  end if;
  -- Revisión de una suspensión: sólo de un Space propio que esté suspendido
  if p_kind = 'appeal' and not exists (
    select 1 from profiles where id = p_profile_id and user_id = v_uid and suspended_at is not null
  ) then
    return jsonb_build_object('status', 'invalid');
  end if;
  if p_kind <> 'appeal' then p_profile_id := null; end if;

  if (select count(*) from support_tickets where user_id = v_uid and created_at > now() - interval '1 day') >= 5 then
    return jsonb_build_object('status', 'rate_limited');
  end if;

  select lower(email) into v_email from auth.users where id = v_uid;
  if v_email is null or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    return jsonb_build_object('status', 'no_email');
  end if;
  select language into v_locale from user_settings where user_id = v_uid;

  insert into support_tickets (user_id, email, kind, locale, profile_id, verified, context, due_at)
  values (v_uid, v_email, p_kind, coalesce(v_locale, 'es'), p_profile_id, true, mycen_support_context(p_context),
          mycen_support_due(p_kind, now()))
  returning id, number into v_id, v_number;
  insert into support_messages (ticket_id, author, author_id, body) values (v_id, 'user', v_uid, v_body);
  return jsonb_build_object('status', 'ok', 'id', v_id, 'number', v_number);
end $$;
revoke all on function public.support_create_ticket(text, text, jsonb, uuid) from public, anon;
grant execute on function public.support_create_ticket(text, text, jsonb, uuid) to authenticated;

-- "Tus consultas": las últimas 50, con la conversación (sin notas internas ni quién del equipo respondió)
create or replace function public.support_my_tickets()
returns jsonb language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', t.id, 'number', t.number, 'kind', t.kind, 'status', t.status, 'created_at', t.created_at,
      'updated_at', t.updated_at,
      'messages', coalesce((
        select jsonb_agg(jsonb_build_object('author', m.author, 'body', m.body, 'created_at', m.created_at)
                         order by m.created_at)
        from support_messages m where m.ticket_id = t.id and m.author <> 'note'), '[]'::jsonb)
    ) order by t.created_at desc)
    from (select * from support_tickets where user_id = v_uid order by created_at desc limit 50) t
  ), '[]'::jsonb);
end $$;
revoke all on function public.support_my_tickets() from public, anon;
grant execute on function public.support_my_tickets() to authenticated;

create or replace function public.support_reply(p_ticket_id uuid, p_body text)
returns text language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
declare
  v_uid  uuid := auth.uid();
  v_body text := mycen_support_clean(p_body);
  t      support_tickets;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  select * into t from support_tickets where id = p_ticket_id and user_id = v_uid for update;
  if not found then return 'not_found'; end if;
  if t.status = 'closed' then return 'closed'; end if;
  if char_length(v_body) not between 1 and 4000 then return 'invalid'; end if;
  if (select count(*) from support_messages m join support_tickets s on s.id = m.ticket_id
      where s.user_id = v_uid and m.author = 'user' and m.created_at > now() - interval '1 day') >= 30 then
    return 'rate_limited';
  end if;
  insert into support_messages (ticket_id, author, author_id, body) values (t.id, 'user', v_uid, v_body);
  -- Vuelve a la cola; un pedido de datos conserva su plazo legal
  update support_tickets set
    status = case when status in ('new') then 'new' else 'open' end,
    resolved_at = null,
    last_user_at = now(),
    due_at = case when kind in ('data_access', 'data_erasure') then due_at
                  when status in ('new', 'open') then due_at
                  else now() + interval '24 hours' end,
    updated_at = now()
  where id = t.id;
  return 'ok';
end $$;
revoke all on function public.support_reply(uuid, text) from public, anon;
grant execute on function public.support_reply(uuid, text) to authenticated;

-- ─── Sin sesión: formulario de /soporte ──────────────────────────────────────
create or replace function public.submit_support_request(
  p_email      text,
  p_kind       text,
  p_body       text,
  p_locale     text    default 'es',
  p_trap       text    default null,
  p_elapsed_ms integer default null
) returns text language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
declare
  v_email   text := lower(btrim(coalesce(p_email, '')));
  v_body    text := mycen_support_clean(p_body);
  v_locale  text := case when p_locale in ('es','en','pt','fr','de','it','zh','ja','ko','hi','ar','ru') then p_locale else 'es' end;
  v_headers json;
  v_ua      text;
  v_ip      text;
  v_salt    text;
  v_hash    text;
  v_id      uuid;
begin
  if char_length(v_email) not between 3 and 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
     or p_kind is null or p_kind not in ('question', 'account', 'bug', 'data_access', 'data_erasure', 'legal')
     or char_length(v_body) not between 10 and 4000 then
    return 'invalid';
  end if;
  if (select count(*) from regexp_matches(v_body, '(https?://|www\.)', 'gi')) > 5 then
    return 'invalid';
  end if;

  begin
    v_headers := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    v_headers := null;
  end;
  v_ua := coalesce(v_headers ->> 'user-agent', '');
  v_ip := coalesce(btrim(split_part(v_headers ->> 'x-forwarded-for', ',', 1)), v_headers ->> 'x-real-ip', '');

  -- Bots: campo trampa, menos de 3 segundos o agente conocido → "ok" sin guardar
  if nullif(btrim(coalesce(p_trap, '')), '') is not null
     or coalesce(p_elapsed_ms, 0) < 3000
     or v_ua ~* '(bot|crawl|spider|slurp|headless|lighthouse|curl|wget|python-requests)' then
    return 'ok';
  end if;

  select value into v_salt from mycen_private.secrets where key = 'visitor_salt';
  v_hash := left(encode(sha256(convert_to(
              v_ip || '|' || v_ua || '|' || current_date::text || '|support|' || coalesce(v_salt, ''), 'UTF8')), 'hex'), 32);

  if (select count(*) from support_tickets where sender_hash = v_hash and created_at > now() - interval '1 day') >= 3
     or (select count(*) from support_tickets where email = v_email and not verified
                                     and created_at > now() - interval '1 day') >= 3 then
    return 'rate_limited';
  end if;
  -- Tope general: si llega una ola, se responde igual y no se guarda (no tapa la bandeja)
  if (select count(*) from support_tickets where not verified and created_at > now() - interval '1 day') >= 500 then
    return 'ok';
  end if;

  insert into support_tickets (email, kind, locale, verified, sender_hash, due_at)
  values (v_email, p_kind, v_locale, false, v_hash, mycen_support_due(p_kind, now()))
  returning id into v_id;
  insert into support_messages (ticket_id, author, body) values (v_id, 'user', v_body);
  return 'ok';
end $$;
revoke all on function public.submit_support_request(text, text, text, text, text, integer) from public;
grant execute on function public.submit_support_request(text, text, text, text, text, integer) to anon, authenticated;

-- Tope por IP y día del gancho de PostgREST (20261123000001) + el formulario de soporte
create or replace function public.mycen_rate_limit_for(p_rpc text)
returns integer language sql immutable set search_path = public, pg_temp as $$
  select case p_rpc
    when 'track_profile_event'    then 3000
    when 'submit_profile_message' then 60
    when 'submit_profile_collab'  then 60
    when 'subscribe_profile'      then 60
    when 'vote_profile_poll'      then 300
    when 'report_profile'         then 30
    when 'report_client_error'    then 300
    when 'track_product_event'    then 600
    when 'submit_support_request' then 20
  end;
$$;
revoke all on function public.mycen_rate_limit_for(text) from public, anon, authenticated;

-- Con el segundo paso pendiente (perdió el celular) igual puede escribir desde /soporte (20261206000001 + soporte)
create or replace function public.mycen_mfa_pending_rpc_allowed(p_rpc text)
returns boolean language sql immutable set search_path = public, extensions, pg_temp as $$
  select coalesce(p_rpc, '') = any (array[
    'get_public_profile', 'get_public_project', 'get_profile_contact_card', 'track_profile_event', 'check_username',
    'report_profile', 'public_sitemap', 'report_client_error', 'submit_profile_message', 'submit_profile_collab',
    'track_product_event', 'subscribe_profile', 'get_site_flags', 'get_poll_results', 'vote_profile_poll',
    'life_calendar_feed', 'public_sitemap_index', 'public_sitemap_page', 'submit_support_request'
  ]);
$$;
revoke all on function public.mycen_mfa_pending_rpc_allowed(text) from public, anon, authenticated;

-- ─── El equipo ───────────────────────────────────────────────────────────────
create or replace function public.mycen_support_audit(p_action text, p_ticket uuid, p_details jsonb default '{}'::jsonb)
returns void language sql volatile security definer set search_path = public, pg_temp as $$
  insert into admin_audit_log (admin_id, action, target_type, target_id, details)
  values (auth.uid(), p_action, 'support_tickets', p_ticket::text, coalesce(p_details, '{}'::jsonb));
$$;
revoke all on function public.mycen_support_audit(text, uuid, jsonb) from public, anon, authenticated;

-- Lista: open (nuevas y abiertas), mine (mías sin resolver), overdue (vencidas), waiting (esperando a la persona),
-- resolved (resueltas y cerradas), all. Las colas van de la más vieja a la más nueva; resueltas y todas, al revés.
-- p_cursor = número de la última fila recibida (único y creciente: sirve de orden y de cursor).
create or replace function public.admin_list_tickets(
  p_filter text default 'open',
  p_q      text default null,
  p_cursor bigint  default null,
  p_limit  integer default 50
) returns jsonb language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  v_filter text := coalesce(p_filter, 'open');
  v_limit  integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_q      text := lower(btrim(coalesce(p_q, '')));
  v_num    bigint;
  v_like   text;
  v_desc   boolean;
  v_items  jsonb;
begin
  perform mycen_assert_admin();
  if v_filter not in ('open', 'mine', 'overdue', 'waiting', 'resolved', 'all') then v_filter := 'open'; end if;
  v_desc := v_filter in ('resolved', 'all');
  if v_q ~ '^(#|m-)?[0-9]{1,15}$' then v_num := regexp_replace(v_q, '[^0-9]', '', 'g')::bigint; end if;
  if char_length(v_q) >= 2 then
    v_like := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  with base as (
    select t.* from support_tickets t
    where case v_filter
            when 'open'     then t.status in ('new', 'open')
            when 'mine'     then t.assignee = auth.uid() and t.status in ('new', 'open', 'waiting_user')
            when 'overdue'  then t.status in ('new', 'open') and t.due_at < now()
            when 'waiting'  then t.status = 'waiting_user'
            when 'resolved' then t.status in ('resolved', 'closed')
            else true end
      and (p_cursor is null or (v_desc and t.number < p_cursor) or (not v_desc and t.number > p_cursor))
      and (v_like is null
           or t.number = v_num
           or t.email like v_like
           or exists (select 1 from profiles p where p.user_id = t.user_id
                      and (lower(coalesce(p.username, '')) like v_like or lower(p.display_name) like v_like)))
    order by case when v_desc then null else t.number end asc,
             case when v_desc then t.number end desc
    limit v_limit
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id, 'number', b.number, 'kind', b.kind, 'status', b.status, 'priority', b.priority, 'locale', b.locale,
    'email', b.email, 'verified', b.verified, 'has_account', b.user_id is not null,
    'assignee', b.assignee, 'assignee_email', (select email from auth.users where id = b.assignee),
    'created_at', b.created_at, 'updated_at', b.updated_at, 'due_at', b.due_at,
    'overdue', b.status in ('new', 'open') and b.due_at < now(),
    'messages', (select count(*) from support_messages m where m.ticket_id = b.id and m.author <> 'note'),
    'preview', (select left(m.body, 140) from support_messages m where m.ticket_id = b.id and m.author = 'user'
                order by m.created_at desc limit 1)
  ) order by case when v_desc then null else b.number end asc, case when v_desc then b.number end desc), '[]'::jsonb)
  into v_items from base b;

  return jsonb_build_object(
    'items', v_items,
    'next_cursor', case when jsonb_array_length(v_items) = v_limit then (v_items -> (v_limit - 1) ->> 'number')::bigint end
  );
end $$;
revoke all on function public.admin_list_tickets(text, text, bigint, integer) from public, anon;
grant execute on function public.admin_list_tickets(text, text, bigint, integer) to authenticated;

create or replace function public.admin_ticket_detail(p_ticket_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
declare
  t       support_tickets;
  v_match uuid;
begin
  perform mycen_assert_admin();
  select * into t from support_tickets where id = p_ticket_id;
  if not found then return null; end if;

  -- Lectura anotada (una por persona del equipo, consulta y hora)
  if not exists (select 1 from admin_audit_log where admin_id = auth.uid() and action = 'ticket_viewed'
                 and target_id = t.id::text and created_at > now() - interval '1 hour') then
    perform mycen_support_audit('ticket_viewed', t.id, jsonb_build_object('number', t.number));
  end if;

  -- Sin comprobar: si hay una cuenta con ese email, se muestra (el equipo igual tiene que comprobar que es la persona)
  if t.user_id is null then
    select user_id into v_match from mycen_private.account_emails where email_lc = t.email limit 1;
  end if;

  return jsonb_build_object(
    'id', t.id, 'number', t.number, 'kind', t.kind, 'status', t.status, 'priority', t.priority, 'locale', t.locale,
    'email', t.email, 'verified', t.verified, 'context', t.context, 'due_at', t.due_at,
    'overdue', t.status in ('new', 'open') and t.due_at < now(),
    'first_response_at', t.first_response_at, 'resolved_at', t.resolved_at,
    'created_at', t.created_at, 'updated_at', t.updated_at,
    'assignee', t.assignee, 'assignee_email', (select email from auth.users where id = t.assignee),
    'profile', case when t.profile_id is null then null else (
      select jsonb_build_object('id', p.id, 'handle', mycen_space_handle(p.id), 'display_name', p.display_name,
                                'suspended_at', p.suspended_at, 'suspension_reason', p.suspension_reason)
      from profiles p where p.id = t.profile_id) end,
    'account', (
      select jsonb_build_object('user_id', u.id, 'email', u.email, 'created_at', u.created_at,
        'email_confirmed', u.email_confirmed_at is not null, 'last_sign_in_at', u.last_sign_in_at,
        'username', (select username from profiles where user_id = u.id and is_primary limit 1),
        'display_name', (select display_name from profiles where user_id = u.id and is_primary limit 1),
        'suspended', exists (select 1 from profiles where user_id = u.id and suspended_at is not null),
        'tickets', (select count(*) from support_tickets s where s.user_id = u.id))
      from auth.users u where u.id = coalesce(t.user_id, v_match)),
    'account_matched_by_email', t.user_id is null and v_match is not null,
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id, 'author', m.author, 'body', m.body, 'created_at', m.created_at,
        'email_status', m.email_status, 'email_error', m.email_error,
        'author_email', case when m.author <> 'user' then (select email from auth.users where id = m.author_id) end
      ) order by m.created_at)
      from support_messages m where m.ticket_id = t.id), '[]'::jsonb)
  );
end $$;
revoke all on function public.admin_ticket_detail(uuid) from public, anon;
grant execute on function public.admin_ticket_detail(uuid) to authenticated;

-- Quién del equipo puede tomar una consulta
create or replace function public.admin_support_team()
returns jsonb language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
begin
  perform mycen_assert_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object('user_id', u.id, 'email', u.email) order by u.email)
    from super_admins s join auth.users u on u.id = s.user_id), '[]'::jsonb);
end $$;
revoke all on function public.admin_support_team() from public, anon;
grant execute on function public.admin_support_team() to authenticated;

-- Estado, prioridad y a quién está asignada (null = no cambia; p_unassign saca la asignación)
create or replace function public.admin_update_ticket(
  p_ticket_id uuid,
  p_status    text    default null,
  p_assignee  uuid    default null,
  p_priority  text    default null,
  p_unassign  boolean default false
) returns void language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
declare
  t support_tickets;
begin
  perform mycen_assert_admin();
  select * into t from support_tickets where id = p_ticket_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if p_status is not null and p_status not in ('new', 'open', 'waiting_user', 'resolved', 'closed') then
    raise exception 'INVALID_STATUS' using errcode = '22023';
  end if;
  if p_priority is not null and p_priority not in ('normal', 'urgent') then
    raise exception 'INVALID_PRIORITY' using errcode = '22023';
  end if;
  if p_assignee is not null and not exists (select 1 from super_admins where user_id = p_assignee) then
    raise exception 'INVALID_ASSIGNEE' using errcode = '22023';
  end if;

  update support_tickets set
    status      = coalesce(p_status, status),
    resolved_at = case when coalesce(p_status, status) in ('resolved', 'closed')
                       then coalesce(resolved_at, now()) else null end,
    priority    = coalesce(p_priority, priority),
    assignee    = case when coalesce(p_unassign, false) then null else coalesce(p_assignee, assignee) end,
    updated_at  = now()
  where id = t.id;

  if p_status is not null and p_status <> t.status then
    perform mycen_support_audit('ticket_status', t.id, jsonb_build_object('number', t.number, 'from', t.status, 'to', p_status));
  end if;
  if (coalesce(p_unassign, false) and t.assignee is not null)
     or (p_assignee is not null and p_assignee is distinct from t.assignee) then
    perform mycen_support_audit('ticket_assigned', t.id, jsonb_build_object('number', t.number,
      'to', case when coalesce(p_unassign, false) then null else p_assignee end));
  end if;
  if p_priority is not null and p_priority <> t.priority then
    perform mycen_support_audit('ticket_priority', t.id, jsonb_build_object('number', t.number, 'to', p_priority));
  end if;
end $$;
revoke all on function public.admin_update_ticket(uuid, text, uuid, text, boolean) from public, anon;
grant execute on function public.admin_update_ticket(uuid, text, uuid, text, boolean) to authenticated;

create or replace function public.admin_add_ticket_note(p_ticket_id uuid, p_body text)
returns uuid language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
declare
  v_body text := mycen_support_clean(p_body);
  v_id   uuid;
  v_num  bigint;
begin
  perform mycen_assert_admin();
  select number into v_num from support_tickets where id = p_ticket_id;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if char_length(v_body) not between 1 and 4000 then raise exception 'INVALID' using errcode = '22023'; end if;
  insert into support_messages (ticket_id, author, author_id, body) values (p_ticket_id, 'note', auth.uid(), v_body)
  returning id into v_id;
  update support_tickets set updated_at = now() where id = p_ticket_id;
  perform mycen_support_audit('ticket_note_added', p_ticket_id, jsonb_build_object('number', v_num));
  return v_id;
end $$;
revoke all on function public.admin_add_ticket_note(uuid, text) from public, anon;
grant execute on function public.admin_add_ticket_note(uuid, text) to authenticated;

-- Respuesta a la persona: queda "pending" hasta que support-mail la manda. Por defecto, la consulta pasa a "esperando
-- a la persona"; quien responde la toma si nadie la tenía.
create or replace function public.admin_reply_ticket(p_ticket_id uuid, p_body text, p_status text default 'waiting_user')
returns uuid language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
declare
  v_body   text := mycen_support_clean(p_body);
  v_status text := coalesce(p_status, 'waiting_user');
  t        support_tickets;
  v_id     uuid;
begin
  perform mycen_assert_admin();
  select * into t from support_tickets where id = p_ticket_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if v_status not in ('open', 'waiting_user', 'resolved') then raise exception 'INVALID_STATUS' using errcode = '22023'; end if;
  if char_length(v_body) not between 1 and 8000 then raise exception 'INVALID' using errcode = '22023'; end if;
  if (select count(*) from support_messages where author_id = auth.uid() and author = 'team'
      and created_at > now() - interval '1 hour') >= 200 then
    raise exception 'RATE_LIMITED' using errcode = '22023';
  end if;

  insert into support_messages (ticket_id, author, author_id, body, email_status)
  values (t.id, 'team', auth.uid(), v_body, 'pending')
  returning id into v_id;
  update support_tickets set
    status            = v_status,
    resolved_at       = case when v_status = 'resolved' then now() else null end,
    first_response_at = coalesce(first_response_at, now()),
    last_team_at      = now(),
    assignee          = coalesce(assignee, auth.uid()),
    updated_at        = now()
  where id = t.id;
  perform mycen_support_audit('ticket_reply', t.id, jsonb_build_object('number', t.number, 'status', v_status));
  return v_id;
end $$;
revoke all on function public.admin_reply_ticket(uuid, text, text) from public, anon;
grant execute on function public.admin_reply_ticket(uuid, text, text) to authenticated;

-- Para la Edge Function support-mail (con la sesión del super-admin): a quién y qué mandar
create or replace function public.admin_support_mail(p_message_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
begin
  perform mycen_assert_admin();
  return (
    select jsonb_build_object('message_id', m.id, 'to', t.email, 'number', t.number, 'locale', t.locale,
                              'kind', t.kind, 'body', m.body, 'email_status', m.email_status)
    from support_messages m join support_tickets t on t.id = m.ticket_id
    where m.id = p_message_id and m.author = 'team' and m.email_status in ('pending', 'failed'));
end $$;
revoke all on function public.admin_support_mail(uuid) from public, anon;
grant execute on function public.admin_support_mail(uuid) to authenticated;

create or replace function public.admin_mark_support_mail(p_message_id uuid, p_ok boolean, p_error text default null)
returns void language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
declare
  v_ticket uuid;
begin
  perform mycen_assert_admin();
  update support_messages set
    email_status = case when p_ok then 'sent' else 'failed' end,
    email_error  = case when p_ok then null else left(coalesce(p_error, 'error'), 200) end
  where id = p_message_id and author = 'team' and email_status in ('pending', 'failed')
  returning ticket_id into v_ticket;
  if v_ticket is not null then
    perform mycen_support_audit(case when p_ok then 'ticket_mail_sent' else 'ticket_mail_failed' end, v_ticket,
      jsonb_build_object('message_id', p_message_id));
  end if;
end $$;
revoke all on function public.admin_mark_support_mail(uuid, boolean, text) from public, anon;
grant execute on function public.admin_mark_support_mail(uuid, boolean, text) to authenticated;

-- Contadores del menú (20261105000001) + consultas sin resolver y mensajes denunciados
create or replace function public.admin_pending_counts()
returns jsonb language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
begin
  perform mycen_assert_admin();
  return jsonb_build_object(
    'reports',         (select count(*) from profile_reports where status = 'open'),
    'verifications',   (select count(*) from verification_requests where status = 'pending'),
    'errors',          (select count(*) from app_errors where status = 'open'),
    'tickets',         (select count(*) from support_tickets where status in ('new', 'open')),
    'tickets_overdue', (select count(*) from support_tickets where status in ('new', 'open') and due_at < now()),
    'message_reports', case when to_regclass('public.profile_message_reports') is null then 0
      else (select count(*) from profile_message_reports where status = 'open') end
  );
end $$;
revoke all on function public.admin_pending_counts() from public, anon;
grant execute on function public.admin_pending_counts() to authenticated;

-- Avisos al equipo (20261212000001) + consultas nuevas y vencidas
create or replace function public.cron_alert_digest(p_key text, p_since timestamptz)
returns jsonb language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
declare
  v_since timestamptz := greatest(coalesce(p_since, now() - interval '15 minutes'), now() - interval '1 day');
begin
  if not mycen_cron_key_ok(p_key) then raise exception 'BAD_KEY' using errcode = '42501'; end if;
  perform mycen_cron_mark('alert_digest');
  return jsonb_build_object(
    'since', v_since,
    'new_errors', coalesce((
      select jsonb_agg(jsonb_build_object('area', area, 'message', left(message, 160), 'count', count) order by first_seen desc)
      from (select * from app_errors where first_seen >= v_since and status = 'open' order by first_seen desc limit 10) e), '[]'::jsonb),
    'reopened_errors', (select count(*) from app_errors where status = 'open' and last_seen >= v_since and first_seen < v_since and count >= 20),
    'reports', (select count(*) from profile_reports where created_at >= v_since),
    'reports_open', (select count(*) from profile_reports where status = 'open'),
    'message_reports', case when to_regclass('public.profile_message_reports') is null then 0
      else (select count(*) from profile_message_reports where created_at >= v_since) end,
    'signups_hour', (select count(*) from auth.users where created_at >= now() - interval '1 hour'),
    'signups_week_hourly', round((select count(*) from auth.users where created_at >= now() - interval '7 days') / 168.0, 1),
    'link_flags', (select count(*) from mycen_link_flags where created_at >= v_since),
    'support_new', (select count(*) from support_tickets where created_at >= v_since),
    'support_overdue', (select count(*) from support_tickets where status in ('new', 'open') and due_at < now()),
    'flags', get_site_flags()
  );
end $$;
revoke all on function public.cron_alert_digest(text, timestamptz) from public;
grant execute on function public.cron_alert_digest(text, timestamptz) to anon, authenticated;

-- ─── Retención ───────────────────────────────────────────────────────────────
create or replace function public.mycen_support_housekeeping()
returns void language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
begin
  -- Esperando a la persona 14 días sin respuesta → resuelta (si vuelve a escribir, se reabre)
  update support_tickets set status = 'resolved', resolved_at = now(), updated_at = now()
  where status = 'waiting_user' and coalesce(last_team_at, updated_at) < now() - interval '14 days';
  -- Resueltas o cerradas hace 24 meses → se borran con su conversación
  delete from support_tickets where status in ('resolved', 'closed') and coalesce(resolved_at, updated_at) < now() - interval '24 months';
end $$;
revoke all on function public.mycen_support_housekeeping() from public, anon, authenticated;

do $$
begin
  if to_regnamespace('cron') is not null and exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'cron' and p.proname = 'schedule'
  ) then
    begin
      perform cron.unschedule('mycen-support-housekeeping');
    exception when others then null;
    end;
    perform cron.schedule('mycen-support-housekeeping', '41 4 * * *', $cron$select public.mycen_support_housekeeping()$cron$);
  end if;
exception when others then
  raise notice 'pg_cron no disponible: correr a mano select public.mycen_support_housekeeping()';
end $$;

commit;

notify pgrst, 'reload schema';
