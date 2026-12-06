-- Estado del sistema con más chequeos (20261212000001): las tareas de GitHub anotan su última llamada (sólo con la
-- llave, y siguen devolviendo lo mismo), admin_system_status suma cron_runs, moderation y las consultas del panel aparte.
\ir ../../supabase/migrations/20261212000001_status_more_checks.sql
begin;

insert into auth.users (id, email) values
  ('aaaaaaaa-7100-0000-0000-000000000001', 'ana@x'),
  ('cccccccc-7100-0000-0000-000000000003', 'equipo@x');
insert into public.super_admins (user_id) values ('cccccccc-7100-0000-0000-000000000003');
insert into profiles (id, user_id, username, display_name, status, is_primary)
values ('11111111-7100-0000-0000-000000000001', 'aaaaaaaa-7100-0000-0000-000000000001', 'anamc', 'Ana', 'published', true);
-- Dos denuncias abiertas (una de hace dos días) y una resuelta vieja
insert into profile_reports (profile_id, reason, status, created_at) values
  ('11111111-7100-0000-0000-000000000001', 'spam', 'open', now() - interval '2 days'),
  ('11111111-7100-0000-0000-000000000001', 'scam', 'open', now() - interval '1 hour'),
  ('11111111-7100-0000-0000-000000000001', 'other', 'dismissed', now() - interval '5 days');

-- ── Nadie de la API lee la tabla ni llama a la anotación ─────────────────────
do $$
declare k text;
begin
  assert not has_table_privilege('anon', 'public.mycen_cron_runs', 'select'), 'anon no lee';
  assert not has_table_privilege('authenticated', 'public.mycen_cron_runs', 'select'), 'una cuenta tampoco';
  assert not has_function_privilege('anon', 'public.mycen_cron_mark(text)', 'execute'), 'anon no anota';
  assert not has_function_privilege('authenticated', 'public.mycen_cron_mark(text)', 'execute'), 'una cuenta tampoco';
  assert has_function_privilege('anon', 'public.cron_alert_digest(text, timestamptz)', 'execute'), 'la tarea sigue entrando';
  assert has_function_privilege('anon', 'public.cron_recent_links(text, timestamptz)', 'execute'), 'la tarea sigue entrando';
  assert not has_function_privilege('anon', 'public.admin_system_status()', 'execute'), 'anon: estado';
  delete from mycen_cron_runs;
  k := mycen_set_cron_key();
  perform set_config('test.key', k, true);
end $$;

set local role anon;
-- Con una llave equivocada no anota nada
do $$ begin
  perform cron_alert_digest('una-llave-cualquiera-que-no-es-la-correcta-0000', now());
  assert false, 'sin la llave correcta, nada';
exception when insufficient_privilege then null;
end $$;
do $$ begin
  perform * from cron_recent_links('una-llave-cualquiera-que-no-es-la-correcta-0000', now());
  assert false, 'sin la llave correcta, nada';
exception when insufficient_privilege then null;
end $$;
reset role;
do $$ begin assert (select count(*) from mycen_cron_runs) = 0, 'sin llave no queda anotado'; end $$;

-- Con la llave: devuelve lo de siempre y anota cada tarea
set local role anon;
do $$
declare d jsonb := cron_alert_digest(current_setting('test.key'), now() - interval '1 hour');
begin
  assert d ? 'new_errors' and d ? 'signups_hour' and d ? 'flags', 'el resumen no cambia';
  assert (d ->> 'reports_open')::int = 2, 'denuncias abiertas';
  perform * from cron_recent_links(current_setting('test.key'), now() - interval '1 hour');
end $$;
reset role;
do $$ begin
  assert (select count(*) from mycen_cron_runs) = 2, 'una fila por tarea';
  assert (select last_called_at from mycen_cron_runs where job = 'alert_digest') > now() - interval '1 minute', 'avisos anotados';
  -- Una segunda llamada actualiza la misma fila
  update mycen_cron_runs set last_called_at = now() - interval '9 hours' where job = 'link_scan';
end $$;

-- Un pg_stat_statements de mentira (en las pruebas no está la extensión): una consulta de la gente y una del panel
create table public.pg_stat_statements (userid oid, query text, calls bigint, mean_exec_time float8, total_exec_time float8);
insert into public.pg_stat_statements values
  ((select oid from pg_roles where rolname = 'anon'), 'SELECT "public"."get_public_profile"($1)', 900, 42.5, 38250),
  ((select oid from pg_roles where rolname = 'authenticated'), 'WITH pgrst_source AS (SELECT "public"."admin_growth_overview"($1))', 12, 803, 9636),
  ((select oid from pg_roles where rolname = 'postgres'), 'select pg_sleep($1)', 50, 5000, 250000);

-- ── Estado del sistema: sólo el equipo ───────────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-7100-0000-0000-000000000001', true);
do $$ begin
  perform admin_system_status(); assert false, 'no es admin';
exception when insufficient_privilege then null;
end $$;

select set_config('request.jwt.claim.sub', 'cccccccc-7100-0000-0000-000000000003', true);
do $$
declare s jsonb := admin_system_status();
begin
  assert (s -> 'cron_runs' ->> 'alert_digest')::timestamptz > now() - interval '1 minute', 'última llamada de los avisos';
  assert (s -> 'cron_runs' ->> 'link_scan')::timestamptz < now() - interval '8 hours', 'última llamada de los links';
  assert (s -> 'moderation' ->> 'open')::int = 2, 'denuncias abiertas';
  assert (s -> 'moderation' ->> 'open_24h')::int = 1, 'una espera hace más de 24 h';
  assert jsonb_array_length(s -> 'slow_queries') = 1 and s -> 'slow_queries' -> 0 ->> 'query' like '%get_public_profile%', 'de la gente';
  assert jsonb_array_length(s -> 'slow_panel') = 1 and (s -> 'slow_panel' -> 0 ->> 'mean_ms')::numeric = 803, 'del panel, aparte';
  assert not (s::text like '%pg_sleep%'), 'lo que corre como postgres no es de Mycen';
  -- Lo de antes sigue
  assert (s -> 'db' ->> 'bytes')::bigint > 0 and s ? 'errors_by_day' and s ? 'signups' and s ? 'sitemap_paths', 'lo de siempre';
end $$;
reset role;

-- La regla que separa las consultas del panel (igual a isPanelQuery de systemStatus.ts)
do $$
declare re constant text := '(^|[^a-z0-9_])(admin_[a-z0-9_]+|mycen_compute_[a-z0-9_]+|mycen_refresh_admin_snapshots|mycen_admin_snapshot[a-z0-9_]*)"?\s*\(';
begin
  assert 'WITH pgrst_source AS (SELECT "public"."admin_growth_overview"($1) )' ~* re, 'RPC del panel';
  assert 'select public.mycen_compute_overview($1)' ~* re, 'cálculo de las fotos';
  assert not ('SELECT "public"."get_public_profile"($1)' ~* re), 'perfil público: de la gente';
  assert not ('select * from profiles where username = $1' ~* re), 'consulta común';
  assert not ('select sb_admin_x($1)' ~* re), 'admin_ dentro de otra palabra no cuenta';
end $$;

rollback;
