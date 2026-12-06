-- Soporte, parte 3 (20261215000001): notas de la cuenta, listas con "ver más", bitácora de mensajes denunciados,
-- testimonios y configuración de la landing, y retención de lo resuelto hace más de 2 años.
\ir ../../supabase/migrations/20261215000001_support_order.sql
begin;

insert into auth.users (id, email) values
  ('aaaaaaaa-7400-0000-0000-000000000001', 'ana@x.com'),
  ('bbbbbbbb-7400-0000-0000-000000000002', 'reten@x.com'),
  ('cccccccc-7400-0000-0000-000000000003', 'equipo@x.com');
insert into public.super_admins (user_id) values ('cccccccc-7400-0000-0000-000000000003');
insert into profiles (id, user_id, username, display_name, status, is_primary) values
  ('11111111-7400-0000-0000-000000000001', 'aaaaaaaa-7400-0000-0000-000000000001', 'anaord', 'Ana', 'published', true),
  ('22222222-7400-0000-0000-000000000002', 'bbbbbbbb-7400-0000-0000-000000000002', 'retord', 'Reten', 'published', true);
insert into mycen_legal_holds (user_id, reason) values ('bbbbbbbb-7400-0000-0000-000000000002', 'legal_request');
-- 5 denuncias abiertas en momentos distintos
insert into profile_reports (profile_id, reason, status, created_at)
select '11111111-7400-0000-0000-000000000001', 'spam', 'open', now() - make_interval(hours => g) from generate_series(1, 5) g;

do $$ begin
  assert not has_table_privilege('authenticated', 'public.support_account_notes', 'select'), 'nadie lee las notas';
  assert not has_function_privilege('anon', 'public.admin_add_account_note(uuid, text)', 'execute'), 'anon: notas';
  assert not has_function_privilege('anon', 'public.admin_list_reports(text, timestamptz, integer)', 'execute'), 'anon: denuncias';
  assert to_regprocedure('public.admin_list_reports(text)') is null, 'la firma vieja no queda (evita ambigüedad)';
  assert to_regprocedure('public.admin_list_suspended()') is null, 'tampoco la de suspendidas';
end $$;

-- Una cuenta común no
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-7400-0000-0000-000000000001', true);
do $$ begin
  perform admin_add_account_note('aaaaaaaa-7400-0000-0000-000000000001', 'hola'); assert false, 'no es del equipo';
exception when insufficient_privilege then null;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-7400-0000-0000-000000000003', true);
do $$
declare
  page jsonb;
  more jsonb;
  n    uuid;
begin
  -- Ver más: de a 2, sin repetir ni saltear
  page := admin_list_reports('open', null, 2);
  assert jsonb_array_length(page) = 2, 'primera página';
  more := admin_list_reports('open', (page -> 1 ->> 'created_at')::timestamptz, 2);
  assert jsonb_array_length(more) = 2 and (more -> 0 ->> 'id') <> (page -> 1 ->> 'id'), 'segunda página';
  more := admin_list_reports('open', (more -> 1 ->> 'created_at')::timestamptz, 2);
  assert jsonb_array_length(more) = 1, 'la última';
  assert jsonb_array_length(admin_list_reports()) = 5, 'sin parámetros, como siempre';
  assert jsonb_array_length(admin_list_reports('open', null, 9999)) = 5, 'tope de 200';
  assert jsonb_array_length(admin_list_suspended()) = 0, 'suspendidas';
  perform admin_list_errors();
  perform admin_list_verifications();
  perform admin_list_message_reports();

  -- Notas
  n := admin_add_account_note('aaaaaaaa-7400-0000-0000-000000000001', '  Pidió borrar la cuenta; confirmó desde su email  ');
  assert jsonb_array_length(admin_list_account_notes('aaaaaaaa-7400-0000-0000-000000000001')) = 1, 'una nota';
  assert admin_list_account_notes('aaaaaaaa-7400-0000-0000-000000000001') -> 0 ->> 'body' = 'Pidió borrar la cuenta; confirmó desde su email', 'sin espacios de más';
  assert admin_list_account_notes('aaaaaaaa-7400-0000-0000-000000000001') -> 0 ->> 'author_email' = 'equipo@x.com', 'quién la dejó';
  begin
    perform admin_add_account_note('aaaaaaaa-7400-0000-0000-000000000001', '   ');
    assert false, 'vacía no';
  exception when invalid_parameter_value then null;
  end;
  perform admin_delete_account_note(n);
  assert jsonb_array_length(admin_list_account_notes('aaaaaaaa-7400-0000-0000-000000000001')) = 0, 'borrada';

  -- Bitácora de testimonios y configuración de la landing (el panel escribe la tabla directo)
  insert into testimonials (name, content) values ('Laura', 'Muy bueno');
  update testimonials set content = 'Excelente' where name = 'Laura';
  delete from testimonials where name = 'Laura';
  update site_config set contact_link = 'mailto:team@mycen.id';
end $$;
reset role;
do $$ begin
  assert exists (select 1 from admin_audit_log where action = 'account_note_added'), 'nota anotada';
  assert exists (select 1 from admin_audit_log where action = 'account_note_deleted'), 'borrado de nota anotado';
  assert (select count(*) from admin_audit_log where action like 'testimonial_%') = 3, 'testimonios: alta, cambio y baja';
  assert exists (select 1 from admin_audit_log where action = 'testimonial_delete' and details ->> 'name' = 'Laura'), 'con el nombre';
  assert exists (select 1 from admin_audit_log where action = 'site_config_update'), 'configuración';
end $$;

-- Mensaje denunciado resuelto por el equipo
insert into profile_message_reports (id, profile_id, reason, sender_name, sender_contact, message)
values ('33333333-7400-0000-0000-000000000003', '11111111-7400-0000-0000-000000000001', 'spam', 'X', 'x@x.com', 'compra ya');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-7400-0000-0000-000000000003', true);
do $$ begin perform admin_resolve_message_report('33333333-7400-0000-0000-000000000003', 'dismiss', null); end $$;
reset role;
do $$ begin
  assert exists (select 1 from admin_audit_log where action = 'message_report_dismissed'), 'mensaje denunciado anotado';
end $$;

-- ── Retención ────────────────────────────────────────────────────────────────
insert into profile_reports (profile_id, reason, status, created_at, resolved_at) values
  ('11111111-7400-0000-0000-000000000001', 'spam', 'dismissed', now() - interval '3 years', now() - interval '3 years'),
  ('11111111-7400-0000-0000-000000000001', 'spam', 'dismissed', now() - interval '1 year', now() - interval '1 year'),
  ('22222222-7400-0000-0000-000000000002', 'illegal', 'actioned', now() - interval '3 years', now() - interval '3 years');
update profile_message_reports set resolved_at = now() - interval '3 years' where id = '33333333-7400-0000-0000-000000000003';
do $$
declare r jsonb := mycen_purge_expired();
begin
  assert (r ->> 'profile_reports')::int = 1, 'una denuncia vieja borrada';
  assert (r ->> 'profile_message_reports')::int = 1, 'el mensaje denunciado viejo';
  assert exists (select 1 from profile_reports where profile_id = '22222222-7400-0000-0000-000000000002'), 'con retención legal queda';
  assert (select count(*) from profile_reports where status <> 'open') = 2, 'lo de hace un año queda';
  assert (select count(*) from profile_reports where status = 'open') = 5, 'lo abierto nunca se borra';
end $$;

rollback;
