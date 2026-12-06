-- Denuncias con contacto y derechos de autor, aviso del resultado, contranotificación, pedidos legales con retención,
-- exportar datos de quien no puede entrar y cambiar/liberar un username (20261217000001).
\ir ../../supabase/migrations/20261217000001_notice_legal_export_rename.sql
begin;

insert into auth.users (id, email) values
  ('aaaaaaaa-7600-0000-0000-000000000001', 'ana@x.com'),
  ('bbbbbbbb-7600-0000-0000-000000000002', 'beto@x.com'),
  ('cccccccc-7600-0000-0000-000000000003', 'equipo@x.com');
insert into public.super_admins (user_id) values ('cccccccc-7600-0000-0000-000000000003');
insert into identities (id, user_id) values ('dddddddd-7600-0000-0000-000000000001', 'aaaaaaaa-7600-0000-0000-000000000001');
insert into profiles (id, user_id, identity_id, username, display_name, status, is_primary) values
  ('11111111-7600-0000-0000-000000000001', 'aaaaaaaa-7600-0000-0000-000000000001', 'dddddddd-7600-0000-0000-000000000001', 'anadsa', 'Ana', 'published', true),
  ('22222222-7600-0000-0000-000000000002', 'bbbbbbbb-7600-0000-0000-000000000002', null, 'betodsa', 'Beto', 'published', true);

do $$ begin
  assert to_regprocedure('public.report_profile(text, text, text, text)') is null, 'la firma vieja no queda';
  assert has_function_privilege('anon', 'public.report_profile(text, text, text, text, text, text, boolean, text)', 'execute'), 'anon denuncia';
  assert not has_function_privilege('anon', 'public.admin_report_outcomes(uuid)', 'execute'), 'anon: resultados';
  assert not has_function_privilege('authenticated', 'public.mycen_support_account_export(uuid)', 'execute'), 'export sólo service_role';
  assert not has_function_privilege('anon', 'public.admin_rename_username(uuid, text, boolean)', 'execute'), 'anon: renombrar';
  assert (select not public from storage.buckets where id = 'mycen-exports'), 'bucket privado';
end $$;

-- ─── Denuncias ───────────────────────────────────────────────────────────────
set local role anon;
select set_config('request.headers', '{"user-agent":"Mozilla/5.0","x-forwarded-for":"10.0.0.1"}', true);
do $$ begin
  -- Derechos de autor sin nombre, email o declaración: no entra
  assert report_profile('anadsa', 'copyright', 'Usa mis fotos de https://mi.web/obra sin permiso', null, 'yo@x.com', 'Carla', false) = 'invalid', 'sin declaración';
  assert report_profile('anadsa', 'copyright', 'corto', null, 'yo@x.com', 'Carla', true) = 'invalid', 'sin detalle de la obra';
  assert report_profile('anadsa', 'copyright', 'Usa mis fotos de https://mi.web/obra sin permiso', null, null, 'Carla', true) = 'invalid', 'sin email';
  assert report_profile('anadsa', 'spam', null, null, 'no-es-email') = 'invalid', 'email mal escrito';
  assert report_profile('anadsa', 'copyright', 'Usa mis fotos de https://mi.web/obra sin permiso', null, 'Yo@X.com', 'Carla', true, 'pt') = 'ok', 'DMCA completa';
end $$;
select set_config('request.headers', '{"user-agent":"Mozilla/5.0","x-forwarded-for":"10.0.0.2"}', true);
do $$ begin
  assert report_profile('anadsa', 'privacy', 'Publica mi dirección') = 'ok', 'datos privados, sin contacto';
  assert report_profile('anadsa', 'scam') = 'duplicate', 'mismo visitante';
end $$;
reset role;
do $$ begin
  assert (select contact_email from profile_reports where reason = 'copyright') = 'yo@x.com', 'email en minúsculas';
  assert (select good_faith and report_locale = 'pt' from profile_reports where reason = 'copyright'), 'declaración e idioma';
end $$;

-- El equipo resuelve: sólo la denuncia con email entra en los avisos, y una vez
select set_config('test.report', (select id::text from profile_reports where reason = 'copyright'), true);
set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-7600-0000-0000-000000000003', true);
do $$
declare l jsonb; v uuid;
begin
  l := admin_list_reports('open');
  assert jsonb_array_length(l) = 2 and l::text like '%yo@x.com%', 'el panel ve el contacto';
  assert jsonb_array_length(admin_report_outcomes('11111111-7600-0000-0000-000000000001')) = 0, 'abiertas: nada que avisar';
  v := current_setting('test.report')::uuid;
  perform admin_resolve_report(v, 'suspend', 'Fotos ajenas');
  l := admin_report_outcomes('11111111-7600-0000-0000-000000000001');
  assert jsonb_array_length(l) = 1 and l -> 0 ->> 'outcome' = 'actioned' and l -> 0 ->> 'locale' = 'pt'
         and l -> 0 ->> 'email' = 'yo@x.com' and l -> 0 ->> 'handle' = 'anadsa', 'aviso de la medida';
  assert admin_mark_report_notified(array[v]) = 1, 'marca';
  assert admin_mark_report_notified(array[v]) = 0, 'no se marca dos veces';
  assert jsonb_array_length(admin_report_outcomes('11111111-7600-0000-0000-000000000001')) = 0, 'ya avisada';
end $$;
reset role;
do $$ begin
  assert (select suspension_rule from profiles where id = '11111111-7600-0000-0000-000000000001') = 'copyright', 'regla de la denuncia';
  assert (select count(*) from admin_audit_log where action = 'report_outcome_notified') = 1, 'bitácora';
end $$;

-- Contranotificación: la marca sólo con nombre legal
do $$ begin
  assert mycen_support_context('{"counter_notice":"yes","legal_name":"Ana Pérez","area":"studio"}') ->> 'counter_notice' = 'yes', 'con nombre';
  assert mycen_support_context('{"counter_notice":"yes","legal_name":"  "}') ? 'counter_notice' = false, 'sin nombre no';
  assert mycen_support_context('{"counter_notice":"yes"}') = '{}'::jsonb, 'nada';
  assert mycen_support_context('{"otra":"x","area":"life"}') = '{"area":"life"}'::jsonb, 'claves conocidas';
end $$;

-- ─── Pedidos de autoridades ──────────────────────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-7600-0000-0000-000000000001', true);
do $$ begin
  begin perform admin_list_legal_requests(); assert false, 'no admin'; exception when insufficient_privilege then null; end;
  begin perform 1 from legal_requests; assert false, 'nadie lee la tabla'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', 'cccccccc-7600-0000-0000-000000000003', true);
do $$
declare r jsonb; l jsonb; h jsonb;
begin
  begin
    perform admin_save_legal_request(null, '{"authority":"x","kind":"data"}');
    assert false, 'autoridad muy corta';
  exception when invalid_parameter_value then null; end;
  begin
    perform admin_save_legal_request(null, '{"authority":"Juzgado 3","kind":"data","due_at":"no-fecha"}');
    assert false, 'fecha inválida';
  exception when invalid_parameter_value then null; end;
  r := admin_save_legal_request(null, jsonb_build_object('authority', 'Juzgado Federal 3', 'country', 'AR', 'kind', 'preservation',
         'reference', 'Causa 123/2026', 'due_at', '2026-12-31',
         'user_ids', jsonb_build_array('bbbbbbbb-7600-0000-0000-000000000002', '99999999-0000-0000-0000-000000000000')));
  assert (r ->> 'number')::int >= 1, 'numerado';
  l := admin_list_legal_requests('open');
  assert jsonb_array_length(l -> 0 -> 'accounts') = 1 and l -> 0 -> 'accounts' -> 0 ->> 'email' = 'beto@x.com', 'sólo cuentas que existen';

  perform admin_set_legal_hold('bbbbbbbb-7600-0000-0000-000000000002', (r ->> 'id')::uuid);
  perform admin_set_hold_reference('bbbbbbbb-7600-0000-0000-000000000002', 'UFECI 4455');
  h := admin_get_legal_hold('bbbbbbbb-7600-0000-0000-000000000002');
  assert h ->> 'reason' = 'legal_request' and h ->> 'external_ref' = 'UFECI 4455'
         and (h ->> 'request_number')::bigint = (r ->> 'number')::bigint, 'retención con pedido y referencia';

  perform admin_save_legal_request((r ->> 'id')::uuid, jsonb_build_object('authority', 'Juzgado Federal 3', 'kind', 'preservation',
            'status', 'answered', 'delivered', 'Conservado', 'user_ids', jsonb_build_array('bbbbbbbb-7600-0000-0000-000000000002')));
  assert jsonb_array_length(admin_list_legal_requests('open')) = 0 and jsonb_array_length(admin_list_legal_requests('closed')) = 1, 'cerrado';
end $$;
reset role;
do $$ begin
  -- Con retención la cuenta no se borra; el pedido cerrado viejo con retención vigente no se borra
  begin delete from auth.users where id = 'bbbbbbbb-7600-0000-0000-000000000002'; assert false, 'retenida';
  exception when insufficient_privilege then null; end;
  update legal_requests set closed_at = now() - interval '4 years';
  perform mycen_support_housekeeping();
  assert (select count(*) from legal_requests) = 1, 'con retención vigente queda';
  delete from mycen_legal_holds where user_id = 'bbbbbbbb-7600-0000-0000-000000000002';
  perform mycen_support_housekeeping();
  assert (select count(*) from legal_requests) = 0, 'cerrado hace 3 años se borra';
  -- La limpieza de antes sigue (20261214000001): constancias de borrado de más de 3 años
  insert into mycen_erasure_log (user_hash, email_hash, admin_id, created_at)
  values (repeat('a', 64), repeat('b', 64), 'cccccccc-7600-0000-0000-000000000003', now() - interval '4 years');
  perform mycen_support_housekeeping();
  assert (select count(*) from mycen_erasure_log where user_hash = repeat('a', 64)) = 0, 'constancias viejas se borran';
  assert (select count(*) from admin_audit_log where action in ('legal_request_created', 'legal_request_updated', 'legal_hold_set', 'legal_hold_reference')) = 4, 'bitácora';
end $$;

-- ─── Exportar ────────────────────────────────────────────────────────────────
insert into support_tickets (id, email, kind, verified, due_at) values
  ('eeeeeeee-7600-0000-0000-000000000001', 'ana@x.com', 'account', false, now() + interval '1 day');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-7600-0000-0000-000000000003', true);
do $$ begin
  assert admin_support_can('export_account', 'aaaaaaaa-7600-0000-0000-000000000001', 'eeeeeeee-7600-0000-0000-000000000001') = 'not_verified', 'sin comprobar';
end $$;
reset role;
update support_tickets set verified = true, user_id = 'aaaaaaaa-7600-0000-0000-000000000001' where id = 'eeeeeeee-7600-0000-0000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-7600-0000-0000-000000000003', true);
do $$
declare a jsonb;
begin
  a := admin_support_authorize('export_account', 'aaaaaaaa-7600-0000-0000-000000000001', 'eeeeeeee-7600-0000-0000-000000000001');
  assert (a ->> 'ok')::boolean and a ->> 'email' = 'ana@x.com', 'autorizado al email de la cuenta';
end $$;
reset role;
do $$
declare e jsonb;
begin
  e := mycen_support_account_export('aaaaaaaa-7600-0000-0000-000000000001');
  assert e -> 'account' ->> 'email' = 'ana@x.com', 'cuenta';
  assert jsonb_array_length(e -> 'profiles') = 1 and jsonb_array_length(e -> 'identity' -> 'identities') = 1, 'perfiles e identidad';
  assert e ? 'life_os' and e -> 'identity' ? 'profile_messages', 'misma forma que Descargar mis datos';
  assert e::text not like '%beto@x.com%', 'nada de otra cuenta';
  assert (select count(*) from admin_audit_log where action = 'support_export_account') = 1, 'bitácora';
end $$;
-- Con retención por abuso infantil no se exporta
insert into mycen_legal_holds (user_id, reason) values ('aaaaaaaa-7600-0000-0000-000000000001', 'csam');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-7600-0000-0000-000000000003', true);
do $$ begin
  assert admin_support_can('export_account', 'aaaaaaaa-7600-0000-0000-000000000001', 'eeeeeeee-7600-0000-0000-000000000001') = 'legal_hold', 'csam';
end $$;
reset role;
delete from mycen_legal_holds where user_id = 'aaaaaaaa-7600-0000-0000-000000000001';

-- ─── Cambiar o liberar un username ───────────────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-7600-0000-0000-000000000003', true);
do $$ begin
  assert admin_rename_username('11111111-7600-0000-0000-000000000001', 'Betodsa') ->> 'reason' = 'taken', 'ocupado';
  assert admin_rename_username('11111111-7600-0000-0000-000000000001', 'a') ->> 'reason' = 'invalid', 'inválido';
  assert admin_rename_username('11111111-7600-0000-0000-000000000001', 'admin') ->> 'reason' = 'reserved', 'reservado';
  -- Aunque esté suspendido (el equipo sí puede)
  assert (admin_rename_username('11111111-7600-0000-0000-000000000001', 'ana-nueva') ->> 'ok')::boolean, 'cambiado';
  assert check_username('anadsa') <> 'available', 'el anterior redirige: no está libre';
  assert (admin_rename_username('11111111-7600-0000-0000-000000000001', 'ana-otra', true) ->> 'ok')::boolean, 'cambiado y liberado';
  assert check_username('ana-nueva') = 'available', 'liberado';
end $$;
reset role;
do $$ begin
  assert (select username from profiles where id = '11111111-7600-0000-0000-000000000001') = 'ana-otra', 'username';
  assert (select count(*) from admin_audit_log where action = 'username_changed') = 2, 'bitácora';
end $$;

rollback;
