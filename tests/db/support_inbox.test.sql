-- Soporte, parte 1 (20261213000001): bandeja de consultas. Nadie lee las tablas, la persona escribe con su sesión o
-- desde /soporte (siempre la misma respuesta, bots sin guardar, topes), la base pone el plazo y sólo el equipo lista,
-- responde y deja notas, todo anotado en la bitácora.
\ir ../../supabase/migrations/20261213000001_support_inbox.sql
begin;

insert into auth.users (id, email, email_confirmed_at) values
  ('aaaaaaaa-7200-0000-0000-000000000001', 'Ana@X.com', now()),
  ('bbbbbbbb-7200-0000-0000-000000000002', 'beto@x.com', now()),
  ('cccccccc-7200-0000-0000-000000000003', 'equipo@x.com', now());
insert into public.super_admins (user_id) values ('cccccccc-7200-0000-0000-000000000003');
insert into user_settings (user_id, language) values ('aaaaaaaa-7200-0000-0000-000000000001', 'pt')
  on conflict (user_id) do update set language = excluded.language;
insert into profiles (id, user_id, username, display_name, status, is_primary, suspended_at, suspension_reason) values
  ('11111111-7200-0000-0000-000000000001', 'aaaaaaaa-7200-0000-0000-000000000001', 'anasup', 'Ana', 'published', true, now(), 'spam'),
  ('22222222-7200-0000-0000-000000000002', 'bbbbbbbb-7200-0000-0000-000000000002', 'betosup', 'Beto', 'published', true, null, null);

-- ── Nadie de la API toca las tablas ni las funciones internas ────────────────
do $$ begin
  assert not has_table_privilege('anon', 'public.support_tickets', 'select'), 'anon no lee consultas';
  assert not has_table_privilege('authenticated', 'public.support_tickets', 'select'), 'una cuenta no lee consultas';
  assert not has_table_privilege('authenticated', 'public.support_messages', 'insert'), 'una cuenta no escribe mensajes';
  assert not has_function_privilege('anon', 'public.support_create_ticket(text, text, jsonb, uuid)', 'execute'), 'anon no crea con sesión';
  assert not has_function_privilege('anon', 'public.admin_list_tickets(text, text, bigint, integer)', 'execute'), 'anon: lista';
  assert not has_function_privilege('anon', 'public.admin_reply_ticket(uuid, text, text)', 'execute'), 'anon: responder';
  assert not has_function_privilege('authenticated', 'public.mycen_support_audit(text, uuid, jsonb)', 'execute'), 'bitácora interna';
  assert has_function_privilege('anon', 'public.submit_support_request(text, text, text, text, text, integer)', 'execute'), 'el formulario es público';
  assert mycen_rate_limit_for('submit_support_request') = 20, 'tope por IP';
  assert mycen_mfa_pending_rpc_allowed('submit_support_request'), 'con el segundo paso pendiente se puede escribir';
  assert mycen_rate_limit_for('report_profile') = 30, 'los topes de antes siguen';
end $$;

-- ── Plazos ───────────────────────────────────────────────────────────────────
do $$ begin
  assert mycen_support_due('question', '2026-12-07 10:00+00') = '2026-12-08 10:00+00', '24 h';
  assert mycen_support_due('data_access', '2026-12-07 10:00+00') = '2026-12-17 10:00+00', '10 días corridos';
  -- Viernes + 5 hábiles = viernes siguiente
  assert mycen_support_due('data_erasure', '2026-12-11 10:00+00') = '2026-12-18 10:00+00', '5 días hábiles';
end $$;

-- ── La persona, con sesión ───────────────────────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-7200-0000-0000-000000000001', true);
do $$
declare r jsonb;
begin
  assert (support_create_ticket('question', 'corto') ->> 'status') = 'invalid', 'texto muy corto';
  assert (support_create_ticket('otra', 'Necesito ayuda con algo') ->> 'status') = 'invalid', 'tipo desconocido';
  -- Revisión sólo de un Space propio suspendido
  assert (support_create_ticket('appeal', 'Quiero que revisen mi perfil', '{}', '22222222-7200-0000-0000-000000000002') ->> 'status') = 'invalid', 'Space ajeno';
  r := support_create_ticket('appeal', 'Quiero que revisen mi perfil, no es spam',
                             '{"area":"studio","path":"/studio","secret":"x","platform":"web"}', '11111111-7200-0000-0000-000000000001');
  assert r ->> 'status' = 'ok' and (r ->> 'number')::bigint >= 1001, 'revisión creada';
  perform set_config('test.ticket', r ->> 'id', true);
  r := support_create_ticket('data_erasure', 'Quiero que borren todos mis datos por favor');
  assert r ->> 'status' = 'ok', 'pedido de datos';
end $$;
reset role;
do $$
declare t support_tickets;
begin
  select * into t from support_tickets where id = current_setting('test.ticket')::uuid;
  perform set_config('test.number', t.number::text, true);
  perform set_config('test.public', '', true);
  assert t.email = 'ana@x.com', 'email de la cuenta en minúsculas';
  assert t.locale = 'pt', 'idioma de la cuenta';
  assert t.verified and t.status = 'new', 'comprobada y nueva';
  assert t.context = '{"area":"studio","path":"/studio","platform":"web"}'::jsonb, 'sólo claves conocidas';
  assert t.due_at between now() + interval '23 hours' and now() + interval '25 hours', 'responder en 24 h';
  assert (select due_at from support_tickets where kind = 'data_erasure' and user_id = t.user_id) >= now() + interval '5 days', 'plazo de borrar';
end $$;

-- Tope: 5 por cuenta y día
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-7200-0000-0000-000000000001', true);
do $$ begin
  perform support_create_ticket('bug', 'Algo no anda número uno');
  perform support_create_ticket('bug', 'Algo no anda número dos');
  perform support_create_ticket('bug', 'Algo no anda número tres');
  assert (support_create_ticket('bug', 'Algo no anda número cuatro') ->> 'status') = 'rate_limited', 'sexta del día';
end $$;

-- "Tus consultas": sólo las propias y sin notas internas
do $$
declare mine jsonb := support_my_tickets();
begin
  assert jsonb_array_length(mine) = 5, 'las cinco propias';
end $$;
select set_config('request.jwt.claim.sub', 'bbbbbbbb-7200-0000-0000-000000000002', true);
do $$ begin
  assert jsonb_array_length(support_my_tickets()) = 0, 'Beto no ve las de Ana';
  assert support_reply(current_setting('test.ticket')::uuid, 'hola') = 'not_found', 'no responde ajenas';
end $$;

-- Una cuenta común no usa el panel
do $$ begin
  perform admin_list_tickets(); assert false, 'no es del equipo';
exception when insufficient_privilege then null;
end $$;
do $$ begin
  perform admin_reply_ticket(current_setting('test.ticket')::uuid, 'hola'); assert false, 'no es del equipo';
exception when insufficient_privilege then null;
end $$;
reset role;

-- ── Sin sesión: /soporte ─────────────────────────────────────────────────────
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.headers', '{"user-agent": "Mozilla/5.0 (iPhone)", "x-forwarded-for": "203.0.113.70"}', true);
do $$ begin
  assert submit_support_request('no-es-un-mail', 'account', 'Perdí el celular y no puedo entrar', 'es', null, 5000) = 'invalid', 'email inválido';
  assert submit_support_request('ana@x.com', 'appeal', 'Perdí el celular y no puedo entrar', 'es', null, 5000) = 'invalid', 'revisión sólo con sesión';
  -- Bots: "ok" sin guardar
  assert submit_support_request('bot@x.com', 'account', 'Perdí el celular y no puedo entrar', 'es', 'lleno', 5000) = 'ok', 'trampa';
  assert submit_support_request('bot@x.com', 'account', 'Perdí el celular y no puedo entrar', 'es', null, 500) = 'ok', 'muy rápido';
  -- Una de verdad (el email tiene cuenta, pero queda sin comprobar)
  assert submit_support_request(' ANA@x.com ', 'account', 'Perdí el celular y no puedo entrar', 'en', null, 5000) = 'ok', 'guardada';
  assert submit_support_request('otra@x.com', 'question', 'Una pregunta cualquiera para el equipo', 'xx', null, 5000) = 'ok', 'segunda';
  assert submit_support_request('otra2@x.com', 'question', 'Una pregunta cualquiera para el equipo', 'es', null, 5000) = 'ok', 'tercera';
  assert submit_support_request('otra3@x.com', 'question', 'Una pregunta cualquiera para el equipo', 'es', null, 5000) = 'rate_limited', 'cuarta del mismo visitante';
end $$;
select set_config('request.headers', '{"user-agent": "Googlebot/2.1"}', true);
do $$ begin
  assert submit_support_request('g@x.com', 'question', 'Una pregunta cualquiera para el equipo', 'es', null, 5000) = 'ok', 'agente de bot';
end $$;
reset role;
do $$ begin
  assert not exists (select 1 from support_tickets where email in ('bot@x.com', 'g@x.com')), 'los bots no guardan';
  assert (select count(*) from support_tickets where not verified) = 3, 'tres públicas';
  assert (select verified from support_tickets where email = 'ana@x.com' and kind = 'account') = false, 'sin comprobar';
  assert (select user_id from support_tickets where email = 'ana@x.com' and kind = 'account') is null, 'sin cuenta vinculada';
  assert (select locale from support_tickets where email = 'otra@x.com') = 'es', 'idioma desconocido = es';
  perform set_config('test.public', (select id::text from support_tickets where email = 'ana@x.com' and kind = 'account'), true);
end $$;

-- ── El equipo ────────────────────────────────────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-7200-0000-0000-000000000003', true);
do $$
declare
  l jsonb;
  d jsonb;
  pub uuid;
  msg uuid;
  tid uuid := current_setting('test.ticket')::uuid;
begin
  l := admin_list_tickets('open');
  assert jsonb_array_length(l -> 'items') = 8, 'todas las abiertas';
  assert (l -> 'items' -> 0 ->> 'number')::bigint < (l -> 'items' -> 7 ->> 'number')::bigint, 'la más vieja primero';
  -- Paginada
  l := admin_list_tickets('open', null, null, 4);
  assert jsonb_array_length(l -> 'items') = 4 and l ->> 'next_cursor' is not null, 'primera página';
  l := admin_list_tickets('open', null, (l ->> 'next_cursor')::bigint, 100);
  assert jsonb_array_length(l -> 'items') = 4, 'el resto';
  -- Búsqueda por número, email y usuario
  assert jsonb_array_length(admin_list_tickets('all', '#' || current_setting('test.number')) -> 'items') = 1, 'por número';
  assert jsonb_array_length(admin_list_tickets('all', 'otra@') -> 'items') = 1, 'por email';
  assert jsonb_array_length(admin_list_tickets('all', 'anasup') -> 'items') = 5, 'por usuario';
  assert jsonb_array_length(admin_list_tickets('all', '100%') -> 'items') = 0, 'comodines como texto';

  -- La pública de Ana: muestra la cuenta que coincide, sin vincularla
  pub := current_setting('test.public')::uuid;
  d := admin_ticket_detail(pub);
  assert (d ->> 'verified')::boolean = false and (d ->> 'account_matched_by_email')::boolean, 'cuenta que coincide';
  assert d -> 'account' ->> 'username' = 'anasup', 'resumen de la cuenta';

  d := admin_ticket_detail(tid);
  assert d -> 'profile' ->> 'handle' = 'anasup', 'el Space de la revisión';
  perform admin_ticket_detail(tid);

  perform admin_add_ticket_note(tid, 'Revisar el perfil antes de contestar');
  msg := admin_reply_ticket(tid, 'Hola Ana, revisamos tu perfil.');
  d := admin_support_mail(msg);
  assert d ->> 'to' = 'ana@x.com' and d ->> 'locale' = 'pt' and d ->> 'email_status' = 'pending', 'datos del mail';
  perform admin_mark_support_mail(msg, true);
  assert admin_support_mail(msg) is null, 'ya se mandó';

  perform admin_update_ticket(tid, null, null, 'urgent');
  begin
    perform admin_update_ticket(tid, null, 'aaaaaaaa-7200-0000-0000-000000000001');
    assert false, 'sólo se asigna a alguien del equipo';
  exception when invalid_parameter_value then null;
  end;
  assert jsonb_array_length(admin_support_team()) = 1, 'el equipo';
  assert (admin_pending_counts() ->> 'tickets')::int = 7, 'contador sin la respondida';
  assert admin_pending_counts() ? 'message_reports', 'mensajes denunciados';
end $$;
reset role;
do $$
declare t support_tickets;
begin
  select * into t from support_tickets where id = current_setting('test.ticket')::uuid;
  assert t.status = 'waiting_user' and t.first_response_at is not null, 'esperando a la persona';
  assert t.assignee = 'cccccccc-7200-0000-0000-000000000003', 'quien responde la toma';
  assert t.priority = 'urgent', 'prioridad';
  assert (select count(*) from admin_audit_log where target_id = t.id::text and action = 'ticket_viewed') = 1, 'una lectura por hora';
  assert exists (select 1 from admin_audit_log where target_id = t.id::text and action = 'ticket_reply'), 'respuesta anotada';
  assert exists (select 1 from admin_audit_log where target_id = t.id::text and action = 'ticket_note_added'), 'nota anotada';
  assert exists (select 1 from admin_audit_log where target_id = t.id::text and action = 'ticket_mail_sent'), 'mail anotado';
  assert exists (select 1 from admin_audit_log where target_id = t.id::text and action = 'ticket_priority'), 'prioridad anotada';
end $$;

-- La persona ve la respuesta (sin la nota) y al contestar vuelve a la cola
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-7200-0000-0000-000000000001', true);
do $$
declare
  mine jsonb := support_my_tickets();
  conv jsonb;
begin
  select x -> 'messages' into conv from jsonb_array_elements(mine) x where x ->> 'id' = current_setting('test.ticket');
  assert jsonb_array_length(conv) = 2, 'su mensaje y la respuesta, sin la nota';
  assert not (conv -> 1 ? 'author_email'), 'no dice quién del equipo';
  assert support_reply(current_setting('test.ticket')::uuid, 'Gracias, ¿cuándo vuelve?') = 'ok', 'responde';
end $$;
reset role;
do $$ begin
  assert (select status from support_tickets where id = current_setting('test.ticket')::uuid) = 'open', 'vuelve a la cola';
end $$;

-- ── Avisos y retención ───────────────────────────────────────────────────────
do $$
declare k text := mycen_set_cron_key();
begin
  assert (cron_alert_digest(k, now() - interval '1 hour') ->> 'support_new')::int = 8, 'consultas nuevas en el aviso';
  update support_tickets set status = 'waiting_user', last_team_at = now() - interval '15 days' where email = 'otra@x.com';
  update support_tickets set status = 'closed', resolved_at = now() - interval '25 months' where email = 'otra2@x.com';
  perform mycen_support_housekeeping();
  assert (select status from support_tickets where email = 'otra@x.com') = 'resolved', 'se da por resuelta';
  assert not exists (select 1 from support_tickets where email = 'otra2@x.com'), 'se borra a los 24 meses';
  assert not exists (select 1 from support_messages m where not exists (select 1 from support_tickets t where t.id = m.ticket_id)), 'con su conversación';
end $$;

-- Borrar la cuenta deja la consulta (con el email) sin cuenta vinculada
delete from auth.users where id = 'bbbbbbbb-7200-0000-0000-000000000002';

rollback;
