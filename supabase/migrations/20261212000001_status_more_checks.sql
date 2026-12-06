-- Estado del sistema con más chequeos (antes de abrir a todo el mundo). Super-admin → Estado:
--   1. Tareas de GitHub Actions: `mycen_cron_runs` anota cuándo llamó por última vez cada una (avisos al equipo =
--      cron_alert_digest, revisión de links = cron_recent_links). Las dos funciones quedan iguales a
--      20261125000001 / 20261201000001 salvo esa anotación (por eso pasan a volatile: escriben una fila).
--   2. admin_system_status() (igual a 20261207000001) suma:
--      · slow_queries = sólo lo que dispara la gente; slow_panel = las funciones del panel (admin_*, mycen_compute_*,
--        fotos de cada hora), pesadas a propósito y que no cuentan para el semáforo.
--      · cron_runs = { alert_digest, link_scan } (última llamada de cada tarea de GitHub).
--      · moderation = { open, open_24h } (denuncias abiertas y cuántas esperan hace más de 24 h; sólo cantidades).
-- Idempotente. Se aplica en Supabase → SQL Editor. Tests: tests/db/status_more_checks.test.sql.
begin;

-- ─── 1. Última llamada de cada tarea de GitHub Actions ───────────────────────
create table if not exists public.mycen_cron_runs (
  job            text        primary key check (job in ('alert_digest', 'link_scan')),
  last_called_at timestamptz not null default now()
);
alter table public.mycen_cron_runs enable row level security;
revoke all on table public.mycen_cron_runs from public, anon, authenticated;

create or replace function public.mycen_cron_mark(p_job text)
returns void language sql volatile security definer set search_path = public, extensions, pg_temp as $$
  insert into mycen_cron_runs (job, last_called_at) values (p_job, now())
  on conflict (job) do update set last_called_at = excluded.last_called_at;
$$;
revoke all on function public.mycen_cron_mark(text) from public, anon, authenticated;

-- Igual a 20261125000001 + la anotación (sólo con la llave correcta)
create or replace function public.cron_alert_digest(p_key text, p_since timestamptz)
returns jsonb language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
declare
  v_since timestamptz := greatest(coalesce(p_since, now() - interval '15 minutes'), now() - interval '1 day');
begin
  if not mycen_cron_key_ok(p_key) then raise exception 'BAD_KEY' using errcode = '42501'; end if;
  perform mycen_cron_mark('alert_digest');
  return jsonb_build_object(
    'since', v_since,
    'new_errors', coalesce((
      select jsonb_agg(jsonb_build_object('area', area, 'message', left(message, 160), 'count', count) order by first_seen desc)
      from (select * from app_errors where first_seen >= v_since and status = 'open' order by first_seen desc limit 10) e), '[]'::jsonb),
    'reopened_errors', (select count(*) from app_errors where status = 'open' and last_seen >= v_since and first_seen < v_since and count >= 20),
    'reports', (select count(*) from profile_reports where created_at >= v_since),
    'reports_open', (select count(*) from profile_reports where status = 'open'),
    'message_reports', case when to_regclass('public.profile_message_reports') is null then 0
      else (select count(*) from profile_message_reports where created_at >= v_since) end,
    'signups_hour', (select count(*) from auth.users where created_at >= now() - interval '1 hour'),
    'signups_week_hourly', round((select count(*) from auth.users where created_at >= now() - interval '7 days') / 168.0, 1),
    'link_flags', (select count(*) from mycen_link_flags where created_at >= v_since),
    'flags', get_site_flags()
  );
end $$;
revoke all on function public.cron_alert_digest(text, timestamptz) from public;
grant execute on function public.cron_alert_digest(text, timestamptz) to anon, authenticated;

-- Igual a 20261201000001 + la anotación
create or replace function public.cron_recent_links(p_key text, p_since timestamptz)
returns table (profile_id uuid, handle text, url text)
language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
begin
  if not mycen_cron_key_ok(p_key) then raise exception 'BAD_KEY' using errcode = '42501'; end if;
  perform mycen_cron_mark('link_scan');
  return query
    select x.profile_id, x.handle, x.url from (
      -- Spaces publicados (la versión que se ve)
      select p.id as profile_id, mycen_space_handle(p.id) as handle, l.u as url, v.created_at as at
      from profiles p
      join profile_versions v on v.id = p.published_version_id
      cross join lateral mycen_snapshot_link_candidates(v.snapshot) as l(u)
      where v.created_at >= now() - interval '8 days' and p.suspended_at is null
        and not exists (select 1 from mycen_link_scans s where s.url = l.u and s.scanned_at >= v.created_at)
      union all
      -- Proyectos publicados (a nombre del principal)
      select pr.id, mycen_space_handle(pr.id), l.u, o.published_at
      from content_objects o
      join profiles pr on pr.identity_id = o.identity_id and pr.is_primary
      cross join lateral mycen_snapshot_link_candidates(o.published_snapshot) as l(u)
      where o.status = 'published' and o.published_at >= now() - interval '8 days' and pr.suspended_at is null
        and not exists (select 1 from mycen_link_scans s where s.url = l.u and s.scanned_at >= o.published_at)
    ) x
    order by x.at, x.profile_id, x.url
    limit 20000;
end $$;
revoke all on function public.cron_recent_links(text, timestamptz) from public;
grant execute on function public.cron_recent_links(text, timestamptz) to anon, authenticated;

-- ─── 2. Estado del sistema ───────────────────────────────────────────────────
create or replace function public.admin_system_status()
returns jsonb language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
declare
  v_settings jsonb;
  v_probe    text;
  v_heavy    jsonb;
  v_cron     jsonb;
  v_net      jsonb;
  v_slow     jsonb;
  v_panel    jsonb;
  v_stmts    text;
  -- Funciones del panel (y las fotos de cada hora): recorren todo a propósito; igual a isPanelQuery de systemStatus.ts
  panel_re constant text := '(^|[^a-z0-9_])(admin_[a-z0-9_]+|mycen_compute_[a-z0-9_]+|mycen_refresh_admin_snapshots|mycen_admin_snapshot[a-z0-9_]*)"?\s*\(';
begin
  perform mycen_assert_admin();
  v_heavy := mycen_admin_snapshot('status_heavy', 0);

  v_settings := coalesce((select jsonb_object_agg(key, value) from mycen_admin_settings), '{}'::jsonb);

  -- Perfil de prueba: el elegido en los ajustes o, si no, el primero publicado y público
  v_probe := v_settings->>'probe_username';
  if v_probe is null then
    select p.username into v_probe from profiles p
    where p.status = 'published' and p.visibility = 'public' and p.is_primary and p.username is not null
      and p.suspended_at is null
    order by p.published_at nulls last, p.created_at
    limit 1;
  end if;

  -- Tareas programadas (pg_cron): estado de la última corrida de cada una, sin el comando
  if to_regclass('cron.job') is not null and to_regclass('cron.job_run_details') is not null then
    begin
      execute $q$
        select coalesce(jsonb_agg(jsonb_build_object(
          'name', j.jobname, 'schedule', j.schedule, 'active', j.active,
          'last_start', r.start_time, 'last_status', r.status,
          'failed_24h', (select count(*) from cron.job_run_details f
                         where f.jobid = j.jobid and f.status = 'failed' and f.start_time > now() - interval '24 hours')
        ) order by j.jobname), '[]'::jsonb)
        from cron.job j
        left join lateral (select start_time, status from cron.job_run_details d
                           where d.jobid = j.jobid order by start_time desc limit 1) r on true
      $q$ into v_cron;
    exception when others then
      v_cron := null;
    end;
  end if;

  -- Llamadas salientes de la base (pg_net) en la última hora, por resultado
  if to_regclass('net._http_response') is not null then
    begin
      execute $q$
        select jsonb_build_object(
          'ok',     count(*) filter (where status_code between 200 and 299),
          'client', count(*) filter (where status_code between 400 and 499),
          'server', count(*) filter (where status_code >= 500),
          'failed', count(*) filter (where status_code is null or timed_out))
        from net._http_response where created > now() - interval '1 hour'
      $q$ into v_net;
    exception when others then
      v_net := null;
    end;
  end if;

  -- Consultas lentas: sólo el texto normalizado (pg_stat_statements no guarda los valores). Las de la gente y las del
  -- panel, por separado: el semáforo mira sólo las primeras.
  v_stmts := coalesce(to_regclass('extensions.pg_stat_statements')::text, to_regclass('public.pg_stat_statements')::text);
  if v_stmts is not null then
    begin
      execute format($q$
        with app as (
          select left(regexp_replace(query, '\s+', ' ', 'g'), 240) as query, calls,
                 round(mean_exec_time::numeric, 1) as mean_ms, round(total_exec_time::numeric) as total_ms,
                 query ~* %L as panel
          from %s
          where calls >= 5 and query !~* '^\s*(begin|commit|rollback|set |show |deallocate|discard)'
            -- Sólo lo que pide la app (visitantes, cuentas y funciones del servidor): las consultas del panel de
            -- Supabase, backups o migraciones corren como postgres/supabase_admin y no son de Mycen
            and userid in (select oid from pg_roles where rolname in ('anon', 'authenticated', 'authenticator', 'service_role'))
        )
        select
          (select coalesce(jsonb_agg(jsonb_build_object('query', query, 'calls', calls, 'mean_ms', mean_ms, 'total_ms', total_ms)
                   order by mean_ms desc), '[]'::jsonb)
           from (select * from app where not panel order by mean_ms desc limit 10) u),
          (select coalesce(jsonb_agg(jsonb_build_object('query', query, 'calls', calls, 'mean_ms', mean_ms, 'total_ms', total_ms)
                   order by mean_ms desc), '[]'::jsonb)
           from (select * from app where panel order by mean_ms desc limit 5) p)
      $q$, panel_re, v_stmts) into v_slow, v_panel;
    exception when others then
      v_slow := null;
      v_panel := null;
    end;
  end if;

  return jsonb_build_object(
    'checked_at', now(),
    'settings', v_settings,
    'probe_username', v_probe,
    'db', jsonb_build_object(
      'bytes', pg_database_size(current_database()),
      'connections', (select count(*) from pg_stat_activity),
      'max_connections', current_setting('max_connections')::integer
    ),
    'tables', (
      select coalesce(jsonb_agg(jsonb_build_object('name', relname, 'bytes', bytes, 'rows', rows) order by bytes desc), '[]'::jsonb)
      from (select c.relname, pg_total_relation_size(c.oid) as bytes, greatest(c.reltuples, 0)::bigint as rows
            from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind in ('r', 'p')
            order by pg_total_relation_size(c.oid) desc limit 10) t
    ),
    'storage', v_heavy->'storage',
    'cron', v_cron,
    'net', v_net,
    'slow_queries', v_slow,
    'slow_panel', v_panel,
    -- Personas distintas con algún error, por día (14 días; app_error_hits guarda el día, no la hora)
    'errors_by_day', (
      select coalesce(jsonb_agg(jsonb_build_object('day', d::date, 'people', coalesce(h.people, 0)) order by d), '[]'::jsonb)
      from generate_series(current_date - 13, current_date, interval '1 day') d
      left join (select day, count(distinct hash) as people from app_error_hits
                 where day >= current_date - 13 group by day) h on h.day = d::date
    ),
    -- Errores que aparecieron por primera vez en las últimas 24 h, con cuántas personas les pasó
    'new_errors', (
      select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'message', left(e.message, 160), 'area', e.area,
               'release', e.release, 'first_seen', e.first_seen,
               'people', (select count(distinct hash) from app_error_hits h where h.error_id = e.id)) order by e.first_seen desc), '[]'::jsonb)
      from (select * from app_errors where first_seen > now() - interval '24 hours' and status <> 'ignored'
            order by first_seen desc limit 20) e
    ),
    'signups', jsonb_build_object(
      'started_1h',    (select count(*) from product_events where event = 'signup_started'   and created_at > now() - interval '1 hour'),
      'completed_1h',  (select count(*) from product_events where event = 'signup_completed' and created_at > now() - interval '1 hour'),
      'started_24h',   (select count(*) from product_events where event = 'signup_started'   and created_at > now() - interval '24 hours'),
      'completed_24h', (select count(*) from product_events where event = 'signup_completed' and created_at > now() - interval '24 hours')
    ),
    'push_shown_1h', (select count(*) from product_events
                      where event = 'reminder_shown' and props->>'channel' = 'push' and created_at > now() - interval '1 hour'),
    -- Lo que recorre todo (cada archivo, cada dirección del sitemap) sale de la foto de cada hora
    'sitemap_paths', (v_heavy->>'sitemap_paths')::bigint,
    'heavy_computed_at', (select computed_at from mycen_admin_snapshots where name = 'status_heavy' and days = 0),
    -- Tareas de GitHub Actions: cuándo llamaron a la base por última vez (null = nunca)
    'cron_runs', jsonb_build_object(
      'alert_digest', (select last_called_at from mycen_cron_runs where job = 'alert_digest'),
      'link_scan',    (select last_called_at from mycen_cron_runs where job = 'link_scan')
    ),
    -- Denuncias abiertas: sólo cantidades
    'moderation', jsonb_build_object(
      'open',     (select count(*) from profile_reports where status = 'open'),
      'open_24h', (select count(*) from profile_reports where status = 'open' and created_at < now() - interval '24 hours')
    )
  );
end $$;
revoke all on function public.admin_system_status() from public, anon;
grant execute on function public.admin_system_status() to authenticated;

commit;
