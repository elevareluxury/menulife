-- =============================================================================
-- Life OS · avisos que insisten (tareas y hábitos)
--
-- Antes cada recordatorio salía una sola vez. Ahora, si la tarea o el hábito sigue sin hacerse, vuelve a avisar según
-- lo que eligió cada persona (`user_settings.reminder_nag`):
--   off    → una sola vez (como antes).
--   soft   → (por defecto) tareas: al momento, +15 min, +1 h, +3 h y una última a las 9 del día siguiente;
--            hábitos: a su hora, +2 h y a las 20 h.
--   strong → tareas: cada 30 min (y a las 8 si pasó la noche) hasta 7 días; hábitos como soft.
-- Las repeticiones nunca salen entre las 22 y las 8 (hora de la cuenta); el primer aviso sí, porque lo eligió la persona.
-- "Posponer" (botón del aviso) corre el próximo aviso 1 h (o lo pedido) y saltea los del plan anteriores a esa hora.
--
-- Un solo reparto para el push (life-reminders, life_claim_due_reminders) y la app abierta (life_claim_my_reminders):
-- cada aviso lo entrega quien lo marca primero (reminded_at / life_habit_push_sent.last_at), así no sale dos veces.
-- La app abierta no reparte si la cuenta recibe push y el push anduvo en los últimos 5 min (lo manda el servidor a
-- todos sus dispositivos). "Posponer" desde el aviso con la app cerrada usa un token de un solo aviso
-- (life_reminder_snooze, vía /api/reminder-snooze): no hace falta la sesión.
--
-- Plan puro en life_task_reminder_due / life_habit_reminder_due = el mismo de src/modules/life/lib/reminderPlan.ts
-- (lo usa la app nativa para programar las repeticiones en el teléfono). Tests: tests/db/life_reminders_insist.test.sql
-- y tests/unit/reminderPlan.test.ts.
--
-- Idempotente. Se aplica en Supabase → SQL Editor. Deshacer: volver a aplicar 20261203000001_scale_reminders.sql y
-- borrar las funciones nuevas y las columnas reminder_nag, reminder_snooze_until, reminder_token, last_at,
-- snooze_until y token.
-- =============================================================================
begin;

alter table public.user_settings add column if not exists reminder_nag text not null default 'soft';
alter table public.user_settings drop constraint if exists user_settings_reminder_nag_check;
alter table public.user_settings add constraint user_settings_reminder_nag_check
  check (reminder_nag in ('off', 'soft', 'strong'));

alter table public.life_brain_items add column if not exists reminder_snooze_until timestamptz;
alter table public.life_brain_items add column if not exists reminder_token uuid;

alter table public.life_habit_push_sent add column if not exists last_at timestamptz;
alter table public.life_habit_push_sent add column if not exists snooze_until timestamptz;
alter table public.life_habit_push_sent add column if not exists token uuid;

-- ── Plan (puro) ─────────────────────────────────────────────────────────────

-- Noche (22 a 8, hora de la cuenta): no salen repeticiones
create or replace function public.life_reminder_quiet(p_at timestamptz, p_tz text)
returns boolean language sql stable set search_path = public, extensions, pg_temp as $$
  select extract(hour from (p_at at time zone p_tz)) >= 22 or extract(hour from (p_at at time zone p_tz)) < 8;
$$;

-- El aviso de una tarea que toca ahora: el último del plan que ya llegó (≤ p_now), posterior al último enviado y de
-- las últimas 12 h; null si no toca ninguno. p_first = vencimiento − anticipación.
create or replace function public.life_task_reminder_due(p_first timestamptz, p_last timestamptz, p_snooze timestamptz,
  p_nag text, p_tz text, p_now timestamptz)
returns timestamptz language plpgsql stable set search_path = public, extensions, pg_temp as $$
declare
  c timestamptz[] := array[p_first];
  v_slot timestamptz;
  v_morning timestamptz;
  v_best timestamptz;
  x timestamptz;
begin
  if p_first is null or p_now is null then return null; end if;
  if p_nag = 'soft' then
    foreach x in array array[p_first + interval '15 minutes', p_first + interval '1 hour', p_first + interval '3 hours'] loop
      if not life_reminder_quiet(x, p_tz) then c := c || x; end if;
    end loop;
    c := c || ((((p_first at time zone p_tz)::date + 1) + time '09:00') at time zone p_tz);
  elsif p_nag = 'strong' and p_now > p_first and p_now - p_first <= interval '7 days' then
    v_slot := p_first + floor(extract(epoch from p_now - p_first) / 1800) * interval '30 minutes';
    if v_slot > p_first and not life_reminder_quiet(v_slot, p_tz) then c := c || v_slot; end if;
    v_morning := (((p_now at time zone p_tz)::date) + time '08:00') at time zone p_tz;
    if v_morning > p_first and v_morning <= p_now then c := c || v_morning; end if;
  end if;
  -- Pospuesto: sólo cuenta el aviso pospuesto y lo que el plan tenía después
  if p_snooze is not null then
    c := array(select y from unnest(c) y where y >= p_snooze) || p_snooze;
  end if;
  select max(y) into v_best from unnest(c) y
  where y <= p_now and (p_last is null or y > p_last) and y >= p_now - interval '12 hours';
  return v_best;
end $$;

-- El aviso de un hábito que toca ahora (día p_day): a su hora y, si insiste, +2 h y a las 20 h (antes de las 22);
-- hasta 2 h tarde. null si no toca.
create or replace function public.life_habit_reminder_due(p_day date, p_time time, p_last timestamptz,
  p_snooze timestamptz, p_nag text, p_tz text, p_now timestamptz)
returns timestamptz language plpgsql stable set search_path = public, extensions, pg_temp as $$
declare
  a timestamptz;
  c timestamptz[];
  x timestamptz;
  v_best timestamptz;
begin
  if p_day is null or p_time is null or p_now is null then return null; end if;
  a := (p_day + p_time) at time zone p_tz;
  c := array[a];
  if p_nag in ('soft', 'strong') then
    foreach x in array array[a + interval '2 hours', (p_day + time '20:00') at time zone p_tz] loop
      if x > a and (x at time zone p_tz)::date = p_day and not life_reminder_quiet(x, p_tz) then c := c || x; end if;
    end loop;
  end if;
  if p_snooze is not null then
    c := array(select y from unnest(c) y where y >= p_snooze) || p_snooze;
  end if;
  select max(y) into v_best from unnest(c) y
  where y <= p_now and (p_last is null or y > p_last) and y >= p_now - interval '2 hours';
  return v_best;
end $$;

-- ── Reparto (marca y devuelve lo que toca) ──────────────────────────────────

-- p_user null = todas las cuentas con push (life-reminders); con p_user, sólo esa cuenta (la app abierta), con su zona
-- o la del dispositivo (p_tz).
create or replace function public.life_claim_reminders_core(p_now timestamptz, p_user uuid, p_tz text)
returns table (user_id uuid, kind text, item_id uuid, title text, body text, url text, tag text,
               lang text, token uuid, repeat boolean)
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
#variable_conflict use_column
begin
  return query
  with zones as (
    select z.user_id,
      coalesce((select n.name from pg_timezone_names n where n.name = us.timezone),
               (select n.name from pg_timezone_names n where n.name = z.dev_tz), 'UTC') as tz,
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
      coalesce((select n.name from pg_timezone_names n where n.name = us.timezone),
               (select n.name from pg_timezone_names n where n.name = z.dev_tz), 'UTC') as tz,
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

-- Push (life-reminders, service role): todas las cuentas con dispositivos suscriptos. Cambia lo que devuelve: se borra
-- antes de volver a crearla (PostgreSQL no deja cambiar las columnas de salida con "create or replace").
drop function if exists public.life_claim_due_reminders(timestamptz);
create function public.life_claim_due_reminders(p_now timestamptz default now())
returns table (user_id uuid, kind text, item_id uuid, title text, body text, url text, tag text,
               lang text, token uuid, repeat boolean)
language sql security definer set search_path = public, extensions, pg_temp as $$
  select * from public.life_claim_reminders_core(p_now, null, null);
$$;
revoke all on function public.life_claim_due_reminders(timestamptz) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.life_claim_due_reminders(timestamptz) to service_role;
  end if;
end $$;

-- App abierta (cada minuto, la pestaña que avisa): lo de esta cuenta. No reparte si el push se encarga (la cuenta tiene
-- dispositivos suscriptos y el push anduvo hace menos de 5 min): así no sale dos veces.
create or replace function public.life_claim_my_reminders(p_tz text default null)
returns table (user_id uuid, kind text, item_id uuid, title text, body text, url text, tag text,
               lang text, token uuid, repeat boolean)
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if auth.uid() is null then
    raise exception 'Sin sesión' using errcode = '42501';
  end if;
  if exists (select 1 from public.life_push_subscriptions s where s.user_id = auth.uid())
     and exists (select 1 from public.life_push_runs r where r.last_ok_at > now() - interval '5 minutes') then
    return;
  end if;
  return query select * from public.life_claim_reminders_core(now(), auth.uid(), left(nullif(p_tz, ''), 64));
end $$;
revoke all on function public.life_claim_my_reminders(text) from public, anon;
grant execute on function public.life_claim_my_reminders(text) to authenticated;

-- ── Posponer ────────────────────────────────────────────────────────────────

-- Con sesión (la app abierta o la nativa): la tarea o el hábito de hoy vuelven a avisar en p_minutes (10 min a 1 día)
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
    select coalesce((select n.name from pg_timezone_names n where n.name = us.timezone), 'UTC') into v_tz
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

-- Sin sesión, desde el botón del aviso con la app cerrada (sw.ts → /api/reminder-snooze): el token del último aviso
-- (aleatorio, de 122 bits) autoriza sólo a posponer ese recordatorio. Respuesta siempre booleana.
create or replace function public.life_reminder_snooze(p_kind text, p_id uuid, p_token uuid, p_minutes integer default 60)
returns boolean language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v_until timestamptz := now() + make_interval(mins => least(greatest(coalesce(p_minutes, 60), 10), 1440));
  n integer;
begin
  if p_id is null or p_token is null then return false; end if;
  if p_kind = 'task' then
    update public.life_brain_items set reminder_snooze_until = v_until
    where id = p_id and reminder_token = p_token and type = 'task' and not is_completed;
  elsif p_kind = 'habit' then
    update public.life_habit_push_sent set snooze_until = v_until
    where habit_id = p_id and token = p_token and day >= (now() at time zone 'UTC')::date - 1;
  else
    return false;
  end if;
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke all on function public.life_reminder_snooze(text, uuid, uuid, integer) from public;
grant execute on function public.life_reminder_snooze(text, uuid, uuid, integer) to anon, authenticated;

-- App nativa: el último aviso y el pospuesto de los hábitos de hoy (para programar en el teléfono sólo lo que falta)
create or replace function public.life_my_habit_reminder_state()
returns table (habit_id uuid, day date, last_at timestamptz, snooze_until timestamptz)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select ps.habit_id, ps.day, coalesce(ps.last_at, ps.sent_at), ps.snooze_until
  from public.life_habit_push_sent ps
  join public.life_habits h on h.id = ps.habit_id
  where h.user_id = auth.uid() and ps.day >= (now() at time zone 'UTC')::date - 1;
$$;
revoke all on function public.life_my_habit_reminder_state() from public, anon;
grant execute on function public.life_my_habit_reminder_state() to authenticated;

commit;

notify pgrst, 'reload schema';
