-- Autochequeo de seguridad (Super-admin → Estado): la regla (d) marcaba mycen_pre_request() como "función con
-- permisos de dueño que se llama sin sesión". Es a propósito: es el gancho previo de PostgREST
-- (pgrst.db_pre_request, 20261123000001), que corre con el rol de cada pedido, también anon; sin EXECUTE para anon
-- la API dejaría de responder a los visitantes. Misma función que 20261115000001 con esa excepción.
-- Idempotente. Se aplica en Supabase → SQL Editor. Tests: tests/db/selfcheck_pre_request.test.sql.

create or replace function public.admin_security_selfcheck()
returns jsonb language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  v jsonb;
  pattern constant text := '(?<!SELECT )auth\.(uid|jwt|role)\(\)';
begin
  perform mycen_assert_admin();

  with own_rel as (
    select c.oid, c.relname, c.relkind, c.relrowsecurity, c.reloptions
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and not exists (select 1 from pg_depend d where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e')
  ),
  own_fn as (
    select p.oid, p.proname, p.oid::regprocedure::text as sig, p.prosecdef, p.prorettype, p.proconfig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind in ('f', 'p')
      and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
  ),
  findings as (
    -- (a) Tabla sin RLS: con los permisos por defecto de Supabase, cualquiera la lee y la escribe por la API
    select 'a' as rule, 'red' as level, relname::text as object from own_rel
    where relkind in ('r', 'p') and not relrowsecurity
    union all
    -- (b) RLS sin políticas pero con permisos para la API: no se puede leer (bien), pero conviene sacar el permiso
    select 'b', 'info', r.relname::text from own_rel r
    where r.relkind in ('r', 'p') and r.relrowsecurity
      and not exists (select 1 from pg_policy pol where pol.polrelid = r.oid)
      and (has_table_privilege('anon', r.oid, 'select') or has_table_privilege('authenticated', r.oid, 'select'))
    union all
    -- (c) Función sin search_path fijo
    select 'c', 'red', sig from own_fn
    where not exists (select 1 from unnest(coalesce(proconfig, '{}')) c where c like 'search_path=%')
    union all
    -- (d) Función del panel (admin_*) o ayudante con permisos de dueño (mycen_* security definer) que se llama sin sesión
    select 'd', 'red', sig from own_fn
    where (proname like 'admin\_%' or (proname like 'mycen\_%' and prosecdef))
      and has_function_privilege('anon', oid, 'execute')
      -- El gancho previo de PostgREST corre con el rol de cada pedido (también anon): tiene que poder ejecutarse
      and proname <> 'mycen_pre_request'
    union all
    -- (e) Función de trigger que se puede llamar por la API
    select 'e', 'red', sig from own_fn
    where prorettype = 'trigger'::regtype
      and (has_function_privilege('anon', oid, 'execute') or has_function_privilege('authenticated', oid, 'execute'))
    union all
    -- (f) Vista que lee con los permisos de quien la creó (se saltea la RLS)
    select 'f', 'red', relname::text from own_rel
    where relkind = 'v'
      and not coalesce(reloptions && array['security_invoker=true', 'security_invoker=on', 'security_invoker=1'], false)
      and (has_table_privilege('anon', oid, 'select') or has_table_privilege('authenticated', oid, 'select'))
    union all
    -- (g) Bucket público con una política de lectura que deja listar todos sus archivos
    select 'g', 'yellow', b.id || ' · ' || pol.policyname
    from storage.buckets b
    join pg_policies pol on pol.schemaname = 'storage' and pol.tablename = 'objects'
      and pol.cmd in ('SELECT', 'ALL') and (pol.roles && array['anon', 'public']::name[])
      and pol.qual like '%''' || b.id || '''%' and pol.qual !~* '(auth\.uid|owner|foldername)'
    where b.public
    union all
    -- (h) auth.uid() que se recalcula por cada fila
    select 'h', 'yellow', tablename || ' · ' || policyname from pg_policies
    where schemaname = 'public' and (qual ~ pattern or with_check ~ pattern)
    union all
    -- (i) Extensión instalada en public (va en extensions)
    select 'i', 'yellow', e.extname::text from pg_extension e join pg_namespace n on n.oid = e.extnamespace
    where n.nspname = 'public'
    union all
    -- (j) Tabla que cualquiera lee entera (política de lectura "true" para el visitante): revisar que sea a propósito
    select 'j', 'info', tablename || ' · ' || policyname from pg_policies
    where schemaname = 'public' and cmd in ('SELECT', 'ALL') and (roles && array['anon', 'public']::name[])
      and btrim(qual) in ('true', '(true)')
  )
  select coalesce(jsonb_agg(jsonb_build_object('rule', rule, 'level', level, 'object', object) order by rule, object), '[]'::jsonb)
  into v from findings;

  return jsonb_build_object('checked_at', now(), 'findings', v);
end $$;

revoke all on function public.admin_security_selfcheck() from public, anon;
grant execute on function public.admin_security_selfcheck() to authenticated;
