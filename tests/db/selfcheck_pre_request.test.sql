-- El autochequeo no marca el gancho previo de PostgREST (20261211000001) y sigue marcando lo demás.
\ir ../../supabase/migrations/20261211000001_selfcheck_pre_request.sql
begin;

insert into auth.users (id, email) values ('dddddddd-6200-0000-0000-000000000004', 'equipo@x');
insert into public.super_admins (user_id) values ('dddddddd-6200-0000-0000-000000000004');

-- Una función con permisos de dueño abierta a anon que sí está mal
create or replace function public.mycen_zz_abierta() returns int language sql security definer
  set search_path = public as $$ select 1 $$;
grant execute on function public.mycen_zz_abierta() to anon;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'dddddddd-6200-0000-0000-000000000004', true);
do $$
declare f jsonb;
begin
  assert has_function_privilege('anon', 'public.mycen_pre_request()', 'execute'), 'el gancho sigue abierto para anon';
  f := admin_security_selfcheck() -> 'findings';
  assert not f @> '[{"rule": "d", "object": "mycen_pre_request()"}]', 'el gancho previo no es un hallazgo';
  assert f @> '[{"rule": "d", "level": "red", "object": "mycen_zz_abierta()"}]', 'lo demás sigue marcado';
end $$;

rollback;
