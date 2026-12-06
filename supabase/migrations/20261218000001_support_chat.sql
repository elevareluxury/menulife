-- =============================================================================
-- Chat de soporte en la app (V1.1, FEATURES.supportChat): la misma bandeja de Soporte, pero en vivo.
--
-- · support_signals: una fila por consulta con quién escribió último y cuándo, SIN contenido. La persona ve sólo las
--   suyas y el equipo (aal2) todas; está en la publicación de Supabase Realtime, así la app y el panel se enteran al
--   instante y después leen los mensajes por las RPC de siempre (nadie lee support_messages directo).
-- · Leído: support_tickets.user_read_at / team_read_at. support_chat_state() da los no leídos (contador) y si el
--   equipo está en línea (admin_support_heartbeat, cada minuto con Soporte abierto; "en línea" = < 3 min).
-- · support_chat_thread() / support_chat_send(): la conversación activa (o la última resuelta hace < 7 días) y mandar
--   un mensaje (sigue la consulta abierta o crea una con kind 'question' y context.channel = 'chat'). Topes: 60
--   mensajes por hora y 300 por día; consultas nuevas, las 5 por día de siempre.
-- · El equipo: admin_support_unread() (consultas con mensajes sin leer), admin_mark_ticket_read(). El mail de una
--   respuesta no sale si la persona tenía el chat abierto (user_read_at < 2 min): queda 'skipped' y support-mail le
--   manda un push a sus dispositivos (si tiene).
-- Idempotente. Se aplica en Supabase → SQL Editor después de 20261217000001. Tests: tests/db/support_chat.test.sql.
-- =============================================================================

begin;

alter table public.support_tickets add column if not exists user_read_at timestamptz;
alter table public.support_tickets add column if not exists team_read_at timestamptz;

alter table public.support_messages drop constraint if exists support_messages_email_status_check;
alter table public.support_messages add constraint support_messages_email_status_check
  check (email_status in ('pending', 'sent', 'failed', 'skipped'));

-- ─── Señales en vivo (sin contenido) ─────────────────────────────────────────
create table if not exists public.support_signals (
  ticket_id   uuid        primary key references public.support_tickets(id) on delete cascade,
  user_id     uuid        references auth.users(id) on delete cascade,
  last_author text        not null check (last_author in ('user', 'team')),
  updated_at  timestamptz not null default now()
);
create index if not exists support_signals_user_idx on public.support_signals (user_id);
alter table public.support_signals enable row level security;
revoke all on table public.support_signals from public, anon, authenticated;
grant select on table public.support_signals to authenticated;
drop policy if exists support_signals_read on public.support_signals;
create policy support_signals_read on public.support_signals for select to authenticated
  using (user_id = (select auth.uid()) or (select public.mycen_is_admin()));

create or replace function public.mycen_support_signal()
returns trigger language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if new.author in ('user', 'team') then
    insert into support_signals (ticket_id, user_id, last_author, updated_at)
    select new.ticket_id, t.user_id, new.author, now() from support_tickets t where t.id = new.ticket_id
    on conflict (ticket_id) do update
      set user_id = excluded.user_id, last_author = excluded.last_author, updated_at = excluded.updated_at;
  end if;
  return new;
end $$;
revoke all on function public.mycen_support_signal() from public, anon, authenticated;
drop trigger if exists support_messages_signal on public.support_messages;
create trigger support_messages_signal after insert on public.support_messages
  for each row execute function public.mycen_support_signal();

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'support_signals') then
    alter publication supabase_realtime add table public.support_signals;
  end if;
end $$;

-- ─── El equipo en línea ──────────────────────────────────────────────────────
create table if not exists public.support_team_presence (
  admin_id uuid        primary key,
  seen_at  timestamptz not null default now()
);
alter table public.support_team_presence enable row level security;
revoke all on table public.support_team_presence from public, anon, authenticated;

create or replace function public.admin_support_heartbeat()
returns void language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
begin
  perform mycen_assert_admin();
  insert into support_team_presence (admin_id, seen_at) values (auth.uid(), now())
  on conflict (admin_id) do update set seen_at = excluded.seen_at;
end $$;
revoke all on function public.admin_support_heartbeat() from public, anon;
grant execute on function public.admin_support_heartbeat() to authenticated;

create or replace function public.mycen_support_team_online()
returns boolean language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select exists (select 1 from support_team_presence where seen_at > now() - interval '3 minutes');
$$;
revoke all on function public.mycen_support_team_online() from public, anon, authenticated;

-- La consulta del chat: la abierta más reciente o la última resuelta hace menos de 7 días
create or replace function public.mycen_support_chat_ticket(p_user uuid)
returns uuid language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select id from support_tickets
  where user_id = p_user
    and (status in ('new', 'open', 'waiting_user')
         or (status = 'resolved' and coalesce(resolved_at, updated_at) > now() - interval '7 days'))
  order by updated_at desc
  limit 1;
$$;
revoke all on function public.mycen_support_chat_ticket(uuid) from public, anon, authenticated;

-- Contexto: suma channel ('chat') a lo de 20261217000001
create or replace function public.mycen_support_context(p jsonb)
returns jsonb language sql immutable set search_path = public, pg_temp as $$
  with base as (
    select e.key as k, btrim(e.value #>> '{}') as v
    from jsonb_each(case when jsonb_typeof(p) = 'object' then p else '{}'::jsonb end) e
    where e.key in ('area', 'path', 'platform', 'release', 'tz', 'legal_name', 'counter_notice', 'channel')
      and jsonb_typeof(e.value) = 'string' and btrim(e.value #>> '{}') <> ''
  )
  select coalesce(jsonb_object_agg(k, left(v, 120)), '{}'::jsonb)
  from base
  where (k <> 'counter_notice' or (v = 'yes' and exists (select 1 from base b where b.k = 'legal_name')))
    and (k <> 'channel' or v = 'chat');
$$;
revoke all on function public.mycen_support_context(jsonb) from public, anon, authenticated;

-- ─── La persona ──────────────────────────────────────────────────────────────
-- Para el contador: no leídos (respuestas después de la última vez que abrió el chat) y si tiene algo activo
create or replace function public.support_chat_state()
returns jsonb language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  return jsonb_build_object(
    'unread', (select count(*) from support_messages m join support_tickets t on t.id = m.ticket_id
               where t.user_id = v_uid and m.author = 'team' and t.created_at > now() - interval '90 days'
                 and m.created_at > coalesce(t.user_read_at, '-infinity'::timestamptz)),
    'active', mycen_support_chat_ticket(v_uid) is not null,
    'online', mycen_support_team_online());
end $$;
revoke all on function public.support_chat_state() from public, anon;
grant execute on function public.support_chat_state() to authenticated;

-- La conversación del chat (sin notas internas ni quién del equipo respondió); al leerla, queda leída
create or replace function public.support_chat_thread()
returns jsonb language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  t     support_tickets;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  select * into t from support_tickets where id = mycen_support_chat_ticket(v_uid);
  if not found then
    return jsonb_build_object('ticket', null, 'messages', '[]'::jsonb, 'online', mycen_support_team_online());
  end if;
  update support_tickets set user_read_at = clock_timestamp() where id = t.id;
  return jsonb_build_object(
    'ticket', jsonb_build_object('id', t.id, 'number', t.number, 'status', t.status, 'kind', t.kind),
    'team_read_at', t.team_read_at,
    'online', mycen_support_team_online(),
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'author', m.author, 'body', m.body, 'created_at', m.created_at)
                       order by m.created_at)
      from (select * from support_messages where ticket_id = t.id and author <> 'note' order by created_at desc limit 200) m
    ), '[]'::jsonb));
end $$;
revoke all on function public.support_chat_thread() from public, anon;
grant execute on function public.support_chat_thread() to authenticated;

-- Mandar un mensaje: sigue la consulta del chat o abre una nueva
create or replace function public.support_chat_send(p_body text, p_context jsonb default '{}'::jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
declare
  v_uid    uuid := auth.uid();
  v_body   text := mycen_support_clean(p_body);
  v_email  text;
  v_locale text;
  t        support_tickets;
  v_id     uuid;
  v_number bigint;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  if char_length(v_body) not between 1 and 4000 then return jsonb_build_object('status', 'invalid'); end if;
  if (select count(*) from support_messages where author = 'user' and author_id = v_uid
      and created_at > now() - interval '1 hour') >= 60
     or (select count(*) from support_messages where author = 'user' and author_id = v_uid
         and created_at > now() - interval '1 day') >= 300 then
    return jsonb_build_object('status', 'rate_limited');
  end if;

  select * into t from support_tickets where id = mycen_support_chat_ticket(v_uid) for update;
  if found then
    insert into support_messages (ticket_id, author, author_id, body) values (t.id, 'user', v_uid, v_body);
    update support_tickets set
      status = case when status = 'new' then 'new' else 'open' end,
      resolved_at = null,
      last_user_at = now(),
      user_read_at = clock_timestamp(),
      due_at = case when kind in ('data_access', 'data_erasure') then due_at
                    when status in ('new', 'open') then due_at
                    else now() + interval '24 hours' end,
      updated_at = now()
    where id = t.id;
    return jsonb_build_object('status', 'ok', 'id', t.id, 'number', t.number);
  end if;

  if (select count(*) from support_tickets where user_id = v_uid and created_at > now() - interval '1 day') >= 5 then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  select lower(email) into v_email from auth.users where id = v_uid;
  if v_email is null or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    return jsonb_build_object('status', 'no_email');
  end if;
  select language into v_locale from user_settings where user_id = v_uid;
  insert into support_tickets (user_id, email, kind, locale, verified, context, due_at, user_read_at)
  values (v_uid, v_email, 'question', coalesce(v_locale, 'es'), true,
          mycen_support_context(coalesce(p_context, '{}'::jsonb) || '{"channel":"chat"}'::jsonb),
          mycen_support_due('question', now()), now())
  returning id, number into v_id, v_number;
  insert into support_messages (ticket_id, author, author_id, body) values (v_id, 'user', v_uid, v_body);
  return jsonb_build_object('status', 'ok', 'id', v_id, 'number', v_number);
end $$;
revoke all on function public.support_chat_send(text, jsonb) from public, anon;
grant execute on function public.support_chat_send(text, jsonb) to authenticated;

-- ─── El equipo ───────────────────────────────────────────────────────────────
create or replace function public.admin_support_unread()
returns jsonb language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
begin
  perform mycen_assert_admin();
  return coalesce((
    select jsonb_agg(t.id)
    from (
      select t.id from support_tickets t
      where t.status <> 'closed'
        and exists (select 1 from support_messages m where m.ticket_id = t.id and m.author = 'user'
                    and m.created_at > coalesce(t.team_read_at, '-infinity'::timestamptz))
      order by t.updated_at desc
      limit 500
    ) t
  ), '[]'::jsonb);
end $$;
revoke all on function public.admin_support_unread() from public, anon;
grant execute on function public.admin_support_unread() to authenticated;

create or replace function public.admin_mark_ticket_read(p_ticket_id uuid)
returns void language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
begin
  perform mycen_assert_admin();
  update support_tickets set team_read_at = clock_timestamp() where id = p_ticket_id;
end $$;
revoke all on function public.admin_mark_ticket_read(uuid) from public, anon;
grant execute on function public.admin_mark_ticket_read(uuid) to authenticated;

-- Para support-mail (20261213000001 + si la persona tiene el chat abierto, su cuenta y desde dónde escribió)
create or replace function public.admin_support_mail(p_message_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
begin
  perform mycen_assert_admin();
  return (
    select jsonb_build_object('message_id', m.id, 'to', t.email, 'number', t.number, 'locale', t.locale,
                              'kind', t.kind, 'body', m.body, 'email_status', m.email_status,
                              'user_id', t.user_id, 'area', coalesce(t.context ->> 'area', 'studio'),
                              'user_active', coalesce(t.user_read_at > now() - interval '2 minutes', false))
    from support_messages m join support_tickets t on t.id = m.ticket_id
    where m.id = p_message_id and m.author = 'team' and m.email_status in ('pending', 'failed'));
end $$;
revoke all on function public.admin_support_mail(uuid) from public, anon;
grant execute on function public.admin_support_mail(uuid) to authenticated;

-- La persona lo vio en el chat: no hace falta el mail
create or replace function public.admin_skip_support_mail(p_message_id uuid)
returns void language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
declare
  v_ticket uuid;
begin
  perform mycen_assert_admin();
  update support_messages set email_status = 'skipped', email_error = null
  where id = p_message_id and author = 'team' and email_status in ('pending', 'failed')
  returning ticket_id into v_ticket;
  if v_ticket is not null then
    perform mycen_support_audit('ticket_mail_skipped', v_ticket, jsonb_build_object('message_id', p_message_id));
  end if;
end $$;
revoke all on function public.admin_skip_support_mail(uuid) from public, anon;
grant execute on function public.admin_skip_support_mail(uuid) to authenticated;

commit;

notify pgrst, 'reload schema';
