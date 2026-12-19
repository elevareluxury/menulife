-- Avisos más livianos: pg_timezone_names lee del disco todas las zonas horarias (cientos) cada vez que se consulta, y
-- life_claim_reminders_core la consultaba 4 veces por llamada (cada minuto, desde el push y desde la app abierta). En
-- Supabase → Estado era la consulta más lenta (~1,5 s). Ahora se valida la zona con life_valid_tz: forma de nombre IANA
-- y que PostgreSQL la conozca (sin leer la lista). Mismas reglas de siempre: zona inválida o vacía → la siguiente / UTC.
-- Idempotente. Tests en tests/db/life_reminders_tz_fast.test.sql.

-- Devuelve la zona si es un nombre de zona válido ("America/Argentina/Buenos_Aires", "UTC"), si no null. Sólo nombres
-- con forma IANA: un texto como "+03" o "UTC+3" lo acepta "at time zone" pero con el signo al revés (POSIX).
create or replace function public.life_valid_tz(p_tz text)
returns text language plpgsql stable set search_path = public, extensions, pg_temp as $$
begin
  if p_tz is null or length(p_tz) > 64
     or not (p_tz ~ '^[A-Za-z]+(/[A-Za-z0-9_+-]+)+$' or p_tz in ('UTC', 'GMT')) then
    return null;
  end if;
  perform now() at time zone p_tz;
  return p_tz;
exception when others then
  return null;
end $$;
revoke all on function public.life_valid_tz(text) from public, anon, authenticated;

create or replace function public.life_claim_reminders_core(p_now timestamptz, p_user uuid, p_tz text)
returns table (user_id uuid, kind text, item_id uuid, title text, body text, url text, tag text,
               lang text, token uuid, repeat boolean)
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
#variable_conflict use_column
begin
  return query
  with zones as (
    select z.user_id,
      coalesce(public.life_valid_tz(us.timezone), public.life_valid_tz(z.dev_tz), 'UTC') as tz,
      coalesce(us.reminder_nag, 'soft') as nag,
      coalesce(us.language, 'es') as lang
    from (
      select s.user_id, max(s.timezone) as dev_tz from public.life_push_subscriptions s
      where p_user is null group by s.user_id
      union all
      select p_user, p_tz where p_user is not null
    ) z
    left join public.user_settings us on us.user_id = z.user_id
  ), cand as (
    select t.id, t.user_id, z.lang, t.due_date, t.due_time,
      life_task_reminder_due(
        ((t.due_date + coalesce(t.due_time, time '09:00')) at time zone z.tz) - make_interval(mins => t.remind_minutes),
        t.reminded_at, t.reminder_snooze_until, z.nag, z.tz, p_now) as due_at,
      ((t.due_date + coalesce(t.due_time, time '09:00')) at time zone z.tz) - make_interval(mins => t.remind_minutes) as first_at
    from public.life_brain_items t
    join zones z on z.user_id = t.user_id
    where t.type = 'task' and not t.is_completed and not t.is_archived
      and t.remind_minutes is not null and t.due_date is not null
      and t.due_date between (p_now at time zone z.tz)::date - 8 and (p_now at time zone z.tz)::date + 8
  ), picked as (
    select c.* from (
      select c.*, row_number() over (partition by c.user_id order by c.due_date, c.due_time nulls first, c.id) as n
      from cand c where c.due_at is not null
    ) c where c.n <= 20
    order by c.due_date, c.due_time nulls first, c.id
    limit 300
  ), locked as (
    select t.id from public.life_brain_items t
    where t.id in (select id from picked) for update of t skip locked
  ), claimed as (
    update public.life_brain_items t set
      reminded_at = p_now,
      reminder_token = gen_random_uuid(),
      reminder_snooze_until = case when t.reminder_snooze_until <= p_now then null else t.reminder_snooze_until end
    from picked p
    where t.id = p.id and t.id in (select id from locked)
      -- Otro reparto pudo marcarla entre la lectura y el bloqueo
      and (t.reminded_at is null or t.reminded_at < p.due_at)
    returning t.user_id, t.id, t.title, t.due_time, t.reminder_token, p.lang, p.due_at > p.first_at as is_repeat
  )
  select c.user_id, 'task'::text, c.id, c.title,
    case when c.due_time is null then null else to_char(c.due_time, 'HH24:MI') end,
    '/life/brain?vista=tareas'::text, 'life-task-' || c.id::text, c.lang, c.reminder_token, c.is_repeat
  from claimed c;

  return query
  with zones as (
    select z.user_id,
      coalesce(public.life_valid_tz(us.timezone), public.life_valid_tz(z.dev_tz), 'UTC') as tz,
      coalesce(us.reminder_nag, 'soft') as nag,
      coalesce(us.language, 'es') as lang
    from (
      select s.user_id, max(s.timezone) as dev_tz from public.life_push_subscriptions s
      where p_user is null group by s.user_id
      union all
      select p_user, p_tz where p_user is not null
    ) z
    left join public.user_settings us on us.user_id = z.user_id
  ), today as (
    select z.user_id, z.tz, z.nag, z.lang, (p_now at time zone z.tz)::date as d from zones z
  ), all_due as (
    select h.id, h.user_id, h.name, h.anchor, td.d, td.lang,
      life_habit_reminder_due(td.d, h.reminder_time, coalesce(ps.last_at, ps.sent_at), ps.snooze_until, td.nag, td.tz, p_now) as due_at,
      (td.d + h.reminder_time) at time zone td.tz as first_at
    from public.life_habits h
    join today td on td.user_id = h.user_id
    left join public.life_habit_push_sent ps on ps.habit_id = h.id and ps.day = td.d
    where h.is_active and h.reminder_enabled and h.reminder_time is not null
      and (h.frequency->>'type' = 'times_per_week'
           or jsonb_typeof(h.frequency->'days') is distinct from 'array'
           or jsonb_array_length(h.frequency->'days') = 0
           or (h.frequency->'days') @> to_jsonb(extract(dow from td.d)::int))
      and not exists (
        select 1 from public.life_habit_logs l
        where l.habit_id = h.id and l.completed_date = td.d
          and (case when h.target_value > 0 then coalesce(l.value, 1) >= h.target_value else coalesce(l.value, 1) > 0 end))
  ), due as (
    select a.* from (
      select a.*, row_number() over (partition by a.user_id order by a.due_at, a.id) as n from all_due a where a.due_at is not null
    ) a where a.n <= 20 order by a.d, a.id limit 300
  ), sent as (
    insert into public.life_habit_push_sent as ps (habit_id, day, sent_at, last_at, token)
    select due.id, due.d, p_now, p_now, gen_random_uuid() from due
    on conflict (habit_id, day) do update set
      last_at = excluded.last_at, token = excluded.token,
      snooze_until = case when ps.snooze_until <= p_now then null else ps.snooze_until end
    -- Otro reparto pudo marcarlo antes: sólo si el último sigue siendo anterior a este aviso
    where coalesce(ps.last_at, ps.sent_at) < (select d2.due_at from due d2 where d2.id = ps.habit_id)
    returning habit_id, day, token
  )
  select due.user_id, 'habit'::text, due.id, due.name, due.anchor, '/life/habits'::text,
    'life-habit-' || due.id::text || '-' || to_char(due.d, 'YYYY-MM-DD'), due.lang, sent.token, due.due_at > due.first_at
  from due join sent on sent.habit_id = due.id and sent.day = due.d;

  if p_user is null then
    -- Lo de hace más de una semana ya no hace falta
    delete from public.life_habit_push_sent where day < (p_now at time zone 'UTC')::date - 7;
  end if;
end $$;
revoke all on function public.life_claim_reminders_core(timestamptz, uuid, text) from public, anon, authenticated;

create or replace function public.life_snooze_my_reminder(p_kind text, p_id uuid, p_minutes integer default 60)
returns boolean language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v_until timestamptz := now() + make_interval(mins => least(greatest(coalesce(p_minutes, 60), 10), 1440));
  v_tz text;
  n integer;
begin
  if auth.uid() is null then
    raise exception 'Sin sesión' using errcode = '42501';
  end if;
  if p_kind = 'task' then
    update public.life_brain_items set reminder_snooze_until = v_until
    where id = p_id and user_id = auth.uid() and type = 'task' and not is_completed;
  elsif p_kind = 'habit' then
    select coalesce(public.life_valid_tz(us.timezone), 'UTC') into v_tz
    from (select 1) x left join public.user_settings us on us.user_id = auth.uid();
    insert into public.life_habit_push_sent as ps (habit_id, day, sent_at, snooze_until)
    select h.id, (now() at time zone v_tz)::date, now(), v_until
    from public.life_habits h where h.id = p_id and h.user_id = auth.uid()
    on conflict (habit_id, day) do update set snooze_until = excluded.snooze_until;
  else
    raise exception 'Tipo inválido' using errcode = '22023';
  end if;
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke all on function public.life_snooze_my_reminder(text, uuid, integer) from public, anon;
grant execute on function public.life_snooze_my_reminder(text, uuid, integer) to authenticated;
