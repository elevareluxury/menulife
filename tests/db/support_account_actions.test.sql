-- Soporte, parte 2 (20261214000001): comprobar identidad con un link de un solo uso, qué se puede hacer sobre una cuenta
-- desde una consulta (comprobada o no), sacar los dos pasos, borrar la cuenta con constancia sin datos personales, la
-- ficha completa que anota quién la miró y los topes.
\ir ../../supabase/migrations/20261214000001_support_account_actions.sql
begin;

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('aaaaaaaa-7300-0000-0000-000000000001', 'ana@x.com', now(), '{"locale":"fr"}'),
  ('bbbbbbbb-7300-0000-0000-000000000002', 'beto@x.com', null, '{}'),
  ('cccccccc-7300-0000-0000-000000000003', 'equipo@x.com', now(), '{}'),
  ('dddddddd-7300-0000-0000-000000000004', 'reten@x.com', now(), '{}');
insert into auth.identities (user_id, provider) values
  ('aaaaaaaa-7300-0000-0000-000000000001', 'email'), ('aaaaaaaa-7300-0000-0000-000000000001', 'google');
insert into auth.mfa_factors (user_id, status) values
  ('aaaaaaaa-7300-0000-0000-000000000001', 'verified'), ('aaaaaaaa-7300-0000-0000-000000000001', 'unverified');
insert into public.super_admins (user_id) values ('cccccccc-7300-0000-0000-000000000003');
insert into mycen_legal_holds (user_id, reason) values ('dddddddd-7300-0000-0000-000000000004', 'legal_request');
insert into profiles (id, user_id, username, display_name, status, is_primary) values
  ('11111111-7300-0000-0000-000000000001', 'aaaaaaaa-7300-0000-0000-000000000001', 'anaact', 'Ana', 'published', true);

-- Consultas: una de Ana sin comprobar (formulario), una de Beto sin comprobar, una comprobada de la retenida y otra del equipo
insert into support_tickets (id, email, kind, verified, due_at) values
  ('a1000000-7300-0000-0000-000000000001', 'ana@x.com', 'account', false, now() + interval '1 day'),
  ('a2000000-7300-0000-0000-000000000002', 'beto@x.com', 'account', false, now() + interval '1 day'),
  ('a4000000-7300-0000-0000-000000000004', 'nadie@x.com', 'question', false, now() + interval '1 day');
insert into support_tickets (id, user_id, email, kind, verified, due_at) values
  ('a3000000-7300-0000-0000-000000000003', 'dddddddd-7300-0000-0000-000000000004', 'reten@x.com', 'data_erasure', true, now() + interval '5 days'),
  ('a5000000-7300-0000-0000-000000000005', 'cccccccc-7300-0000-0000-000000000003', 'equipo@x.com', 'account', true, now() + interval '1 day');

-- ── Nadie de la app toca las tablas ni guarda tokens ─────────────────────────
do $$ begin
  assert not has_table_privilege('anon', 'public.support_identity_tokens', 'select'), 'anon no lee tokens';
  assert not has_table_privilege('authenticated', 'public.mycen_erasure_log', 'select'), 'nadie lee la constancia';
  assert not has_function_privilege('authenticated', 'public.mycen_support_store_identity_token(uuid, text)', 'execute'), 'sólo el servidor guarda tokens';
  assert not has_function_privilege('anon', 'public.admin_reset_mfa(uuid, uuid, text)', 'execute'), 'anon: dos pasos';
  assert not has_function_privilege('anon', 'public.admin_delete_account(uuid, uuid, text)', 'execute'), 'anon: borrar';
  assert has_function_privilege('anon', 'public.support_confirm_identity(text)', 'execute'), 'confirmar es público';
  assert mycen_rate_limit_for('support_confirm_identity') = 30 and mycen_rate_limit_for('submit_support_request') = 20, 'topes por IP';
  assert mycen_mfa_pending_rpc_allowed('support_confirm_identity'), 'se confirma sin el segundo paso';
  assert mycen_account_rate_limit_for('admin_delete_account') = 10 and mycen_account_rate_limit_for('publish_space') = 60, 'topes por cuenta';
end $$;

-- ── Una cuenta común no hace nada ────────────────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-7300-0000-0000-000000000001', true);
do $$ begin
  perform admin_support_can('reset_mfa', 'aaaaaaaa-7300-0000-0000-000000000001', 'a1000000-7300-0000-0000-000000000001');
  assert false, 'no es del equipo';
exception when insufficient_privilege then null;
end $$;
reset role;

-- ── El equipo: qué se puede sin comprobar ────────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-7300-0000-0000-000000000003', true);
do $$
declare r jsonb;
begin
  assert admin_support_can('login_link', 'aaaaaaaa-7300-0000-0000-000000000001', 'a1000000-7300-0000-0000-000000000001') = 'ok', 'link al email de la cuenta: sí';
  assert admin_support_can('reset_mfa', 'aaaaaaaa-7300-0000-0000-000000000001', 'a1000000-7300-0000-0000-000000000001') = 'not_verified', 'dos pasos: sin comprobar no';
  assert admin_support_can('login_link', 'bbbbbbbb-7300-0000-0000-000000000002', 'a1000000-7300-0000-0000-000000000001') = 'account_mismatch', 'otra cuenta';
  assert admin_support_can('identity_check', null, 'a4000000-7300-0000-0000-000000000004') = 'no_account', 'sin cuenta con ese email';
  assert admin_support_can('borrar_todo', null, 'a1000000-7300-0000-0000-000000000001') = 'invalid_action', 'acción desconocida';
  begin
    perform admin_reset_mfa('aaaaaaaa-7300-0000-0000-000000000001', 'a1000000-7300-0000-0000-000000000001', 'ana@x.com');
    assert false, 'sin comprobar no saca los dos pasos';
  exception when insufficient_privilege then null;
  end;
  r := admin_support_authorize('identity_check', null, 'a1000000-7300-0000-0000-000000000001');
  assert (r ->> 'ok')::boolean and r ->> 'email' = 'ana@x.com', 'comprobar va al email de la consulta';
  r := admin_support_authorize('login_link', 'bbbbbbbb-7300-0000-0000-000000000002', 'a2000000-7300-0000-0000-000000000002');
  assert (r ->> 'ok')::boolean and r ->> 'email' = 'beto@x.com', 'link para entrar (cuenta sin confirmar)';
  r := admin_support_authorize('ban', 'bbbbbbbb-7300-0000-0000-000000000002', 'a2000000-7300-0000-0000-000000000002');
  assert not (r ->> 'ok')::boolean and r ->> 'reason' = 'not_verified', 'bloquear pide comprobar';
end $$;
reset role;

-- El servidor guarda el hash del link; la persona lo toca
do $$ begin
  perform mycen_support_store_identity_token('a1000000-7300-0000-0000-000000000001',
    encode(sha256(convert_to('token-de-prueba-ana-0123456789abcdef', 'UTF8')), 'hex'));
  assert (select count(*) from support_identity_tokens) = 1, 'uno guardado';
end $$;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
do $$ begin
  assert support_confirm_identity('corto') = 'invalid', 'formato';
  assert support_confirm_identity('token-equivocado-0123456789abcdefgh') = 'invalid', 'no existe';
  assert support_confirm_identity('token-de-prueba-ana-0123456789abcdef') = 'ok', 'confirmado';
  assert support_confirm_identity('token-de-prueba-ana-0123456789abcdef') = 'used', 'un solo uso';
end $$;
reset role;
do $$
declare t support_tickets;
begin
  select * into t from support_tickets where id = 'a1000000-7300-0000-0000-000000000001';
  assert t.verified and t.identity_verified_at is not null, 'consulta comprobada';
  assert t.user_id = 'aaaaaaaa-7300-0000-0000-000000000001', 'vinculada a la cuenta del email';
  -- Un link vencido
  perform mycen_support_store_identity_token('a2000000-7300-0000-0000-000000000002',
    encode(sha256(convert_to('token-vencido-beto-0123456789abcdefgh', 'UTF8')), 'hex'));
  update support_identity_tokens set expires_at = now() - interval '1 minute' where ticket_id = 'a2000000-7300-0000-0000-000000000002';
end $$;
set local role anon;
do $$ begin assert support_confirm_identity('token-vencido-beto-0123456789abcdefgh') = 'expired', 'vencido'; end $$;
reset role;

-- ── Comprobada: dos pasos, ficha y borrar ────────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-7300-0000-0000-000000000003', true);
do $$
declare
  r jsonb;
  d jsonb;
  s jsonb;
begin
  s := admin_ticket_support_state('a1000000-7300-0000-0000-000000000001');
  assert s -> 'can' ->> 'reset_mfa' = 'ok' and (s -> 'account' ->> 'mfa_factors')::int = 1, 'estado de la consulta';
  begin
    perform admin_reset_mfa('aaaaaaaa-7300-0000-0000-000000000001', 'a1000000-7300-0000-0000-000000000001', 'otra@x.com');
    assert false, 'hay que escribir el email de la cuenta';
  exception when invalid_parameter_value then null;
  end;
  r := admin_reset_mfa('aaaaaaaa-7300-0000-0000-000000000001', 'a1000000-7300-0000-0000-000000000001', ' ANA@x.com ');
  assert (r ->> 'factors')::int = 2 and r ->> 'locale' = 'fr', 'dos pasos sacados, idioma de la cuenta';

  d := admin_account_detail('aaaaaaaa-7300-0000-0000-000000000001');
  assert d -> 'providers' = '["email", "google"]'::jsonb, 'con qué entra';
  assert (d ->> 'mfa_factors')::int = 0 and d ->> 'email_confirmed_at' is not null, 'dos pasos y email';
  assert jsonb_array_length(d -> 'tickets') = 1 and d -> 'spaces' -> 0 ->> 'handle' = 'anaact', 'consultas y Spaces de siempre';
  perform admin_account_detail('aaaaaaaa-7300-0000-0000-000000000001');

  -- Nada sobre cuentas del equipo ni con retención legal
  assert admin_support_can('reset_mfa', 'cccccccc-7300-0000-0000-000000000003', 'a5000000-7300-0000-0000-000000000005') = 'is_admin', 'cuenta del equipo';
  assert admin_support_can('delete_account', 'dddddddd-7300-0000-0000-000000000004', 'a3000000-7300-0000-0000-000000000003') = 'legal_hold', 'retención legal';
  begin
    perform admin_delete_account('dddddddd-7300-0000-0000-000000000004', 'a3000000-7300-0000-0000-000000000003', 'reten@x.com');
    assert false, 'con retención no se borra';
  exception when insufficient_privilege then null;
  end;

  perform admin_delete_account('aaaaaaaa-7300-0000-0000-000000000001', 'a1000000-7300-0000-0000-000000000001', 'ana@x.com');
end $$;
reset role;
do $$ begin
  assert not exists (select 1 from auth.users where id = 'aaaaaaaa-7300-0000-0000-000000000001'), 'cuenta borrada';
  assert not exists (select 1 from profiles where user_id = 'aaaaaaaa-7300-0000-0000-000000000001'), 'perfil en cascada';
  assert (select user_id from support_tickets where id = 'a1000000-7300-0000-0000-000000000001') is null, 'la consulta queda sin cuenta';
  assert (select count(*) from mycen_erasure_log) = 1, 'una constancia';
  assert (select email_hash from mycen_erasure_log) = mycen_erasure_hash('ana@x.com'), 'el email sólo como hash';
  assert not exists (select 1 from mycen_erasure_log where email_hash like '%ana%' or user_hash like '%aaaa%'), 'sin datos en claro';
  assert (select count(*) from admin_audit_log where action = 'account_viewed' and target_id = 'aaaaaaaa-7300-0000-0000-000000000001') = 1, 'ficha anotada una vez por hora';
  assert exists (select 1 from admin_audit_log where action = 'mfa_reset' and (details ->> 'ticket')::bigint = (select number from support_tickets where id = 'a1000000-7300-0000-0000-000000000001')), 'dos pasos con la consulta';
  assert exists (select 1 from admin_audit_log where action = 'account_deleted'), 'borrado anotado';
  assert exists (select 1 from admin_audit_log where action = 'support_identity_check'), 'comprobar anotado';
  assert exists (select 1 from admin_audit_log where action = 'support_login_link'), 'link anotado';
  assert not exists (select 1 from admin_audit_log where action = 'support_ban'), 'lo que no se autorizó no queda como hecho';
end $$;

-- Retención
do $$ begin
  update mycen_erasure_log set created_at = now() - interval '3 years 1 day';
  perform mycen_support_housekeeping();
  assert (select count(*) from mycen_erasure_log) = 0, 'constancias de más de 3 años';
  assert not exists (select 1 from support_identity_tokens where expires_at < now() - interval '7 days'), 'links vencidos';
end $$;

rollback;
