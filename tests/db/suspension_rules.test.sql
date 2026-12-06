-- Suspensión con regla y aviso (20261216000001): la regla la ponen sólo las RPC de moderación, no sube la revisión,
-- resolver una denuncia usa su motivo y el aviso por mail nunca sale con una retención por abuso sexual infantil.
\ir ../../supabase/migrations/20261216000001_suspension_rules.sql
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-7500-0000-0000-000000000001', 'Ana@x.com', '{"locale":"it"}'),
  ('bbbbbbbb-7500-0000-0000-000000000002', 'csam@x.com', '{}'),
  ('cccccccc-7500-0000-0000-000000000003', 'equipo@x.com', '{}');
insert into public.super_admins (user_id) values ('cccccccc-7500-0000-0000-000000000003');
insert into profiles (id, user_id, username, display_name, status, is_primary) values
  ('11111111-7500-0000-0000-000000000001', 'aaaaaaaa-7500-0000-0000-000000000001', 'anarule', 'Ana', 'published', true),
  ('22222222-7500-0000-0000-000000000002', 'bbbbbbbb-7500-0000-0000-000000000002', 'csamrule', 'X', 'published', true);
insert into profile_reports (id, profile_id, reason, status) values
  ('33333333-7500-0000-0000-000000000003', '22222222-7500-0000-0000-000000000002', 'impersonation', 'open');

do $$ begin
  assert to_regprocedure('public.admin_set_suspension(uuid, boolean, text)') is null, 'la firma vieja no queda';
  assert not has_function_privilege('anon', 'public.admin_suspension_notice(uuid)', 'execute'), 'anon: aviso';
end $$;

-- La dueña no se pone ni se saca la regla
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-7500-0000-0000-000000000001', true);
do $$ begin
  update profiles set suspension_rule = 'spam' where id = '11111111-7500-0000-0000-000000000001';
  assert false, 'la regla está bloqueada';
exception when insufficient_privilege then null;
end $$;
reset role;

do $$ begin perform set_config('test.rev', (select revision::text from profiles where id = '11111111-7500-0000-0000-000000000001'), true); end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-7500-0000-0000-000000000003', true);
do $$
declare n jsonb;
begin
  perform admin_set_suspension('11111111-7500-0000-0000-000000000001', true, 'Vende seguidores', 'scam');
  n := admin_suspension_notice('11111111-7500-0000-0000-000000000001');
  assert (n ->> 'ok')::boolean and n ->> 'email' = 'ana@x.com' and n ->> 'locale' = 'it' and n ->> 'rule' = 'scam', 'datos del aviso';
  assert n ->> 'detail' = 'Vende seguidores', 'detalle en el aviso';
end $$;
reset role;
do $$ begin
  assert (select suspension_rule from profiles where id = '11111111-7500-0000-0000-000000000001') = 'scam', 'regla';
  assert (select revision::text from profiles where id = '11111111-7500-0000-0000-000000000001') = current_setting('test.rev'), 'no sube la revisión';
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-7500-0000-0000-000000000003', true);
do $$ begin
  -- Sin regla conocida = 'other'; las llamadas de 3 argumentos siguen andando
  perform admin_set_suspension('11111111-7500-0000-0000-000000000001', true, 'x', 'inventada');
end $$;
reset role;
do $$ begin assert (select suspension_rule from profiles where id = '11111111-7500-0000-0000-000000000001') = 'other', 'regla desconocida'; end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-7500-0000-0000-000000000003', true);
do $$ begin
  perform admin_set_suspension('11111111-7500-0000-0000-000000000001', false);
  assert (admin_suspension_notice('11111111-7500-0000-0000-000000000001') ->> 'reason') = 'not_suspended', 'sin suspensión no hay aviso';
  -- Resolver una denuncia suspendiendo usa su motivo como regla
  perform admin_resolve_report('33333333-7500-0000-0000-000000000003', 'suspend', null);
end $$;
reset role;
do $$ begin
  assert (select suspension_rule from profiles where id = '11111111-7500-0000-0000-000000000001') is null, 'levantar la borra';
  assert (select suspension_rule from profiles where id = '22222222-7500-0000-0000-000000000002') = 'impersonation', 'regla de la denuncia';
end $$;

-- Con retención por abuso sexual infantil no se avisa
insert into mycen_legal_holds (user_id, reason) values ('bbbbbbbb-7500-0000-0000-000000000002', 'csam');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-7500-0000-0000-000000000003', true);
do $$ begin
  assert (admin_suspension_notice('22222222-7500-0000-0000-000000000002') ->> 'reason') = 'csam', 'nunca se avisa';
end $$;
reset role;
do $$ begin
  assert (select count(*) from admin_audit_log where action = 'suspension_notice') = 1, 'sólo el aviso que salió';
end $$;

rollback;
