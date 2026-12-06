-- Chat de soporte (20261218000001): señales sin contenido (cada cuenta las suyas, el equipo todas), no leídos,
-- equipo en línea, mandar sigue la consulta abierta o crea una, topes, y el mail no sale si la persona lo vio.
do $$ begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end $$;
\ir ../../supabase/migrations/20261218000001_support_chat.sql
begin;

insert into auth.users (id, email) values
  ('aaaaaaaa-7700-0000-0000-000000000001', 'ana@x.com'),
  ('bbbbbbbb-7700-0000-0000-000000000002', 'beto@x.com'),
  ('cccccccc-7700-0000-0000-000000000003', 'equipo@x.com');
insert into public.super_admins (user_id) values ('cccccccc-7700-0000-0000-000000000003');

do $$ begin
  assert exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'support_signals'), 'en vivo';
  assert not has_function_privilege('anon', 'public.support_chat_send(text, jsonb)', 'execute'), 'anon no manda';
  assert not has_function_privilege('anon', 'public.admin_support_heartbeat()', 'execute'), 'anon: presencia';
  assert not has_function_privilege('authenticated', 'public.mycen_support_team_online()', 'execute'), 'interna';
end $$;

-- Ana abre el chat sin consultas: vacío; manda "hola" (corto vale) y se crea la consulta del chat
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-7700-0000-0000-000000000001', true);
do $$
declare r jsonb; th jsonb;
begin
  th := support_chat_thread();
  assert th -> 'ticket' = 'null'::jsonb and not (th ->> 'online')::boolean, 'sin consulta y nadie en línea';
  assert support_chat_send('   ') ->> 'status' = 'invalid', 'vacío';
  r := support_chat_send('hola', '{"area":"life","path":"/life"}');
  assert r ->> 'status' = 'ok', 'mensaje corto entra';
  assert (support_chat_send('no me deja publicar') ->> 'id') = r ->> 'id', 'sigue la misma consulta';
  assert jsonb_array_length(support_chat_thread() -> 'messages') = 2, 'dos mensajes';
  assert (support_chat_state() ->> 'unread')::int = 0 and (support_chat_state() ->> 'active')::boolean, 'activa, nada sin leer';
  -- Lee sólo sus señales
  assert (select count(*) from support_signals) = 1, 'su señal';
  begin perform 1 from support_messages; assert false, 'mensajes: sin lectura directa';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  assert (select context ->> 'channel' from support_tickets where user_id = 'aaaaaaaa-7700-0000-0000-000000000001') = 'chat', 'canal chat';
  assert (select context ->> 'area' from support_tickets where user_id = 'aaaaaaaa-7700-0000-0000-000000000001') = 'life', 'contexto';
  assert (select kind from support_tickets where user_id = 'aaaaaaaa-7700-0000-0000-000000000001') = 'question', 'tipo';
  assert (select last_author from support_signals) = 'user', 'señal de la persona';
end $$;

-- Beto no ve la señal de Ana
set local role authenticated;
select set_config('request.jwt.claim.sub', 'bbbbbbbb-7700-0000-0000-000000000002', true);
do $$ begin
  assert (select count(*) from support_signals) = 0, 'nada ajeno';
  assert support_chat_thread() -> 'ticket' = 'null'::jsonb, 'su chat vacío';
end $$;

-- El equipo: en línea, ve todas las señales, sin leer, marca leído y responde
select set_config('request.jwt.claim.sub', 'cccccccc-7700-0000-0000-000000000003', true);
do $$
declare v uuid; m uuid; info jsonb;
begin
  perform admin_support_heartbeat();
  assert (select count(*) from support_signals) = 1, 'el equipo ve las señales';
  v := (admin_support_unread() ->> 0)::uuid;
  assert v is not null, 'sin leer';
  perform admin_mark_ticket_read(v);
  assert jsonb_array_length(admin_support_unread()) = 0, 'leída';
  m := admin_reply_ticket(v, 'Hola Ana, ¿qué error te aparece?');
  info := admin_support_mail(m);
  -- Ana tenía el chat abierto hace segundos: no hace falta el mail
  assert (info ->> 'user_active')::boolean and info ->> 'area' = 'life'
         and info ->> 'user_id' = 'aaaaaaaa-7700-0000-0000-000000000001', 'datos para el push';
  perform admin_skip_support_mail(m);
  assert admin_support_mail(m) is null, 'ya no está pendiente';
end $$;
reset role;
do $$ begin
  assert (select email_status from support_messages where author = 'team') = 'skipped', 'omitido';
  assert (select last_author from support_signals) = 'team', 'señal del equipo';
  assert (select count(*) from admin_audit_log where action = 'ticket_mail_skipped') = 1, 'bitácora';
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-7700-0000-0000-000000000001', true);
do $$
declare s jsonb;
begin
  s := support_chat_state();
  assert (s ->> 'unread')::int = 1 and (s ->> 'online')::boolean, 'una respuesta sin leer y el equipo en línea';
  assert support_chat_thread() -> 'messages' -> 2 ->> 'author' = 'team', 'la respuesta';
  assert (support_chat_state() ->> 'unread')::int = 0, 'al abrir queda leída';
end $$;
reset role;

-- Una resuelta hace más de 7 días ya no es la del chat: el próximo mensaje abre otra
update support_tickets set status = 'resolved', resolved_at = now() - interval '8 days', updated_at = now() - interval '8 days';
update support_team_presence set seen_at = now() - interval '10 minutes';
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-7700-0000-0000-000000000001', true);
do $$
declare r jsonb;
begin
  assert not (support_chat_state() ->> 'online')::boolean, 'el equipo ya no está en línea';
  assert support_chat_thread() -> 'ticket' = 'null'::jsonb, 'vieja: fuera del chat';
  r := support_chat_send('otra consulta');
  assert (r ->> 'number')::bigint > 1001 or r ->> 'status' = 'ok', 'nueva consulta';
end $$;
reset role;
do $$ begin assert (select count(*) from support_tickets where user_id = 'aaaaaaaa-7700-0000-0000-000000000001') = 2, 'dos consultas'; end $$;

-- Tope: 60 mensajes por hora
insert into support_messages (ticket_id, author, author_id, body)
select (select id from support_tickets where user_id = 'aaaaaaaa-7700-0000-0000-000000000001' and status <> 'resolved'),
       'user', 'aaaaaaaa-7700-0000-0000-000000000001', 'x' from generate_series(1, 60);
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-7700-0000-0000-000000000001', true);
do $$ begin assert support_chat_send('uno más') ->> 'status' = 'rate_limited', 'tope por hora'; end $$;
reset role;

-- Contexto: channel sólo 'chat'
do $$ begin
  assert mycen_support_context('{"channel":"otro"}') = '{}'::jsonb, 'canal desconocido';
  assert mycen_support_context('{"channel":"chat","area":"studio"}') = '{"channel":"chat","area":"studio"}'::jsonb, 'canal chat';
end $$;

rollback;
