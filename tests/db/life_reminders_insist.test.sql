-- Avisos que insisten (20261220000001): una tarea o un hábito sin hacer vuelve a avisar según reminder_nag, nunca de
-- noche, "Posponer" corre el próximo y cada aviso sale una sola vez aunque haya push y app abierta.
-- Zona de la cuenta: UTC (las horas del test se leen tal cual).
begin;

-- ── Plan puro ───────────────────────────────────────────────────────────────
do $$
declare t timestamptz := '2026-12-10 14:00+00';
begin
  -- soft: al momento, +15 min, +1 h, +3 h y a las 9 del día siguiente
  assert life_task_reminder_due(t, null, null, 'soft', 'UTC', t) = t, 'el primero, a la hora';
  assert life_task_reminder_due(t, t, null, 'soft', 'UTC', t + interval '10 minutes') is null, 'nada entre medio';
  assert life_task_reminder_due(t, t, null, 'soft', 'UTC', t + interval '15 minutes') = t + interval '15 minutes', '+15 min';
  assert life_task_reminder_due(t, t + interval '15 minutes', null, 'soft', 'UTC', t + interval '1 hour') = t + interval '1 hour', '+1 h';
  assert life_task_reminder_due(t, t + interval '1 hour', null, 'soft', 'UTC', t + interval '3 hours') = t + interval '3 hours', '+3 h';
  assert life_task_reminder_due(t, t + interval '3 hours', null, 'soft', 'UTC', '2026-12-11 08:59+00') is null, 'de noche no';
  assert life_task_reminder_due(t, t + interval '3 hours', null, 'soft', 'UTC', '2026-12-11 09:00+00') = '2026-12-11 09:00+00', 'a la mañana';
  assert life_task_reminder_due(t, '2026-12-11 09:00+00', null, 'soft', 'UTC', '2026-12-11 12:00+00') is null, 'y ahí termina';
  -- Si se perdieron varios (sin red), sale uno solo: el último
  assert life_task_reminder_due(t, t, null, 'soft', 'UTC', t + interval '2 hours') = t + interval '1 hour', 'uno solo, el último';
  -- off: una sola vez
  assert life_task_reminder_due(t, t, null, 'off', 'UTC', t + interval '1 hour') is null, 'off no repite';
  -- strong: cada 30 min de día; de noche nada; a las 8 de nuevo
  assert life_task_reminder_due(t, t, null, 'strong', 'UTC', t + interval '31 minutes') = t + interval '30 minutes', 'cada 30 min';
  assert life_task_reminder_due(t, t + interval '30 minutes', null, 'strong', 'UTC', t + interval '50 minutes') is null, 'no antes';
  assert life_task_reminder_due(t, '2026-12-10 21:30+00', null, 'strong', 'UTC', '2026-12-10 23:10+00') is null, 'de noche no';
  assert life_task_reminder_due(t, '2026-12-10 21:30+00', null, 'strong', 'UTC', '2026-12-11 08:05+00') = '2026-12-11 08:00+00', 'a las 8';
  assert life_task_reminder_due(t, '2026-12-17 13:30+00', null, 'strong', 'UTC', '2026-12-17 15:00+00') is null, 'después de 7 días, no';
  -- El primer aviso sí sale de noche (lo eligió la persona); sus repeticiones no
  assert life_task_reminder_due('2026-12-10 23:00+00', null, null, 'soft', 'UTC', '2026-12-10 23:00+00') = '2026-12-10 23:00+00', 'primero de noche';
  assert life_task_reminder_due('2026-12-10 23:00+00', '2026-12-10 23:00+00', null, 'soft', 'UTC', '2026-12-11 02:30+00') is null, 'repetición de noche no';
  -- Pospuesto 1 h: no sale el +15 ni el +1 h del plan; sale a la hora pospuesta y sigue el +3 h
  assert life_task_reminder_due(t, t, t + interval '1 hour 5 minutes', 'soft', 'UTC', t + interval '1 hour') is null, 'pospuesto: espera';
  assert life_task_reminder_due(t, t, t + interval '1 hour 5 minutes', 'soft', 'UTC', t + interval '1 hour 5 minutes') = t + interval '1 hour 5 minutes', 'pospuesto: sale';
  assert life_task_reminder_due(t, t + interval '1 hour 5 minutes', t + interval '1 hour 5 minutes', 'soft', 'UTC', t + interval '3 hours') = t + interval '3 hours', 'y sigue el plan';
  -- Algo de más de 12 h no se avisa
  assert life_task_reminder_due(t, null, null, 'off', 'UTC', t + interval '13 hours') is null, 'viejo no';

  -- Hábitos: a su hora, +2 h y a las 20 h; off sólo a su hora
  assert life_habit_reminder_due('2026-12-10', '09:00', null, null, 'soft', 'UTC', '2026-12-10 09:00+00') = '2026-12-10 09:00+00', 'hábito a su hora';
  assert life_habit_reminder_due('2026-12-10', '09:00', '2026-12-10 09:00+00', null, 'soft', 'UTC', '2026-12-10 11:00+00') = '2026-12-10 11:00+00', 'hábito +2 h';
  assert life_habit_reminder_due('2026-12-10', '09:00', '2026-12-10 11:00+00', null, 'soft', 'UTC', '2026-12-10 20:00+00') = '2026-12-10 20:00+00', 'hábito a las 20';
  assert life_habit_reminder_due('2026-12-10', '09:00', '2026-12-10 09:00+00', null, 'off', 'UTC', '2026-12-10 11:00+00') is null, 'hábito off';
  -- A las 21: +2 h serían las 23 (de noche) y las 20 ya pasaron: sólo una vez
  assert life_habit_reminder_due('2026-12-10', '21:00', '2026-12-10 21:00+00', null, 'soft', 'UTC', '2026-12-10 23:30+00') is null, 'hábito nocturno';
end $$;

-- ── Reparto ─────────────────────────────────────────────────────────────────
insert into auth.users (id, email) values
  ('aaaaaaaa-6000-0000-0000-000000000001', 'push@x'),
  ('aaaaaaaa-6000-0000-0000-000000000002', 'app@x');
insert into user_settings (user_id, timezone, reminder_nag) values
  ('aaaaaaaa-6000-0000-0000-000000000001', 'UTC', 'soft'),
  ('aaaaaaaa-6000-0000-0000-000000000002', 'UTC', 'off');
insert into life_push_subscriptions (user_id, endpoint, p256dh, auth)
values ('aaaaaaaa-6000-0000-0000-000000000001', 'https://push.example/x', 'k', 'a');

insert into life_brain_items (id, user_id, type, title, due_date, due_time, remind_minutes) values
  ('bbbbbbbb-6000-0000-0000-000000000001', 'aaaaaaaa-6000-0000-0000-000000000001', 'task', 'Pagar luz', '2026-12-10', '14:00', 0);

do $$
declare r record; n integer;
begin
  select * into r from life_claim_due_reminders('2026-12-10 14:00+00');
  assert r.title = 'Pagar luz' and not r.repeat and r.token is not null and r.lang = 'es', 'el primero, con token';
  select count(*) into n from life_claim_due_reminders('2026-12-10 14:05+00');
  assert n = 0, 'no se repite enseguida';
  select * into r from life_claim_due_reminders('2026-12-10 14:15+00');
  assert r.repeat, 'a los 15 min insiste';
  -- Hecha: no avisa más
  update life_brain_items set is_completed = true where id = 'bbbbbbbb-6000-0000-0000-000000000001';
  select count(*) into n from life_claim_due_reminders('2026-12-10 15:00+00');
  assert n = 0, 'hecha, no avisa';
end $$;

-- Posponer con el token del último aviso (sin sesión) y con un token equivocado
update life_brain_items set is_completed = false where id = 'bbbbbbbb-6000-0000-0000-000000000001';
set local role anon;
do $$ begin
  assert not life_reminder_snooze('task', 'bbbbbbbb-6000-0000-0000-000000000001', gen_random_uuid(), 60), 'token ajeno: no';
end $$;
reset role;
do $$
declare tok uuid; ok boolean;
begin
  select reminder_token into tok from life_brain_items where id = 'bbbbbbbb-6000-0000-0000-000000000001';
  set local role anon;
  ok := life_reminder_snooze('task', 'bbbbbbbb-6000-0000-0000-000000000001', tok, 60);
  reset role;
  assert ok, 'con el token, pospone';
  assert (select reminder_snooze_until from life_brain_items where id = 'bbbbbbbb-6000-0000-0000-000000000001') > now(), 'queda pospuesta';
end $$;

-- App abierta, cuenta sin push y "off": avisa una vez y no repite
insert into life_brain_items (user_id, type, title, due_date, due_time, remind_minutes)
values ('aaaaaaaa-6000-0000-0000-000000000002', 'task', 'Llamar', (now() at time zone 'UTC')::date,
        ((now() at time zone 'UTC') - interval '1 minute')::time, 0);
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-6000-0000-0000-000000000002', true);
do $$
declare n integer;
begin
  select count(*) into n from life_claim_my_reminders('UTC');
  assert n = 1, format('la app abierta avisa (%s)', n);
  select count(*) into n from life_claim_my_reminders('UTC');
  assert n = 0, 'una sola vez';
  -- Sólo lo propio
  assert not exists (select 1 from life_claim_my_reminders('UTC') where user_id <> 'aaaaaaaa-6000-0000-0000-000000000002'), 'sólo lo suyo';
end $$;
reset role;

-- Con push que anda, la app abierta no reparte (lo manda el servidor a todos los dispositivos)
insert into life_push_runs (id, last_run_at, last_result, last_ok_at) values (1, now(), 'ok', now())
on conflict (id) do update set last_ok_at = now();
insert into life_brain_items (user_id, type, title, due_date, due_time, remind_minutes)
values ('aaaaaaaa-6000-0000-0000-000000000001', 'task', 'Otra', (now() at time zone 'UTC')::date,
        ((now() at time zone 'UTC') - interval '1 minute')::time, 0);
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-6000-0000-0000-000000000001', true);
do $$ begin
  assert not exists (select 1 from life_claim_my_reminders('UTC')), 'con push activo, la app no avisa';
end $$;
reset role;

-- Hábito: a su hora, +2 h, y nada si ya se hizo
insert into life_habits (id, user_id, name, reminder_enabled, reminder_time, frequency)
values ('cccccccc-6000-0000-0000-000000000001', 'aaaaaaaa-6000-0000-0000-000000000001', 'Leer', true, '09:00', '{"type":"daily"}');
do $$
declare n integer; r record;
begin
  select * into r from life_claim_due_reminders('2026-12-10 09:00+00') where kind = 'habit';
  assert r.title = 'Leer' and not r.repeat, 'hábito a su hora';
  select * into r from life_claim_due_reminders('2026-12-10 11:00+00') where kind = 'habit';
  assert r.repeat, 'hábito insiste a las 2 h';
  insert into life_habit_logs (habit_id, user_id, completed_date) values
    ('cccccccc-6000-0000-0000-000000000001', 'aaaaaaaa-6000-0000-0000-000000000001', '2026-12-10');
  select count(*) into n from life_claim_due_reminders('2026-12-10 20:00+00') where kind = 'habit';
  assert n = 0, 'hecho, no insiste';
end $$;

-- Sin sesión no se reparte ni se pospone con sesión
set local role anon;
do $$ begin
  begin
    perform life_claim_my_reminders('UTC');
    raise exception 'sin sesión no debería repartir';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

rollback;
