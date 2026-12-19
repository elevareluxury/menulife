-- Avisos más livianos (20261221000001): la zona se valida con life_valid_tz (sin leer pg_timezone_names) y el reparto
-- usa la zona de la cuenta, la del dispositivo o UTC, como antes.
begin;

do $$ begin
  assert public.life_valid_tz('America/Argentina/Buenos_Aires') = 'America/Argentina/Buenos_Aires', 'zona IANA válida';
  assert public.life_valid_tz('Asia/Tokyo') = 'Asia/Tokyo', 'otra zona válida';
  assert public.life_valid_tz('UTC') = 'UTC', 'UTC vale';
  assert public.life_valid_tz('Etc/GMT+3') = 'Etc/GMT+3', 'Etc con signo vale (es IANA)';
  assert public.life_valid_tz(null) is null, 'null';
  assert public.life_valid_tz('') is null, 'vacía';
  assert public.life_valid_tz('Marte/Olympus') is null, 'zona que no existe';
  assert public.life_valid_tz('+03') is null, 'offset suelto no (POSIX al revés)';
  assert public.life_valid_tz('UTC+3') is null, 'POSIX no';
  assert public.life_valid_tz('America/Buenos Aires') is null, 'con espacio no';
  assert public.life_valid_tz(repeat('A/b', 30)) is null, 'demasiado larga';
end $$;

-- Ninguna función de avisos lee pg_timezone_names
do $$ begin
  assert not exists (
    select 1 from pg_proc where proname in ('life_claim_reminders_core', 'life_snooze_my_reminder')
      and prosrc like '%pg_timezone_names%'), 'sin pg_timezone_names';
  assert not has_function_privilege('anon', 'public.life_valid_tz(text)', 'execute'), 'anon no la llama';
  assert not has_function_privilege('authenticated', 'public.life_valid_tz(text)', 'execute'), 'authenticated no la llama';
end $$;

-- El reparto usa la zona de la cuenta: tarea a las 10:00 de Buenos Aires (13:00 UTC), aviso en el momento
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000a2101', 'tz-fast@test.local');
insert into public.user_settings (user_id, timezone, reminder_nag) values ('00000000-0000-0000-0000-0000000a2101', 'America/Argentina/Buenos_Aires', 'off');
insert into public.life_push_subscriptions (user_id, endpoint, p256dh, auth, timezone)
values ('00000000-0000-0000-0000-0000000a2101', 'https://push.example/tz-fast', 'k', 'a', 'Asia/Tokyo');
insert into public.life_brain_items (id, user_id, type, title, due_date, due_time, remind_minutes)
values ('00000000-0000-0000-0000-0000000a2102', '00000000-0000-0000-0000-0000000a2101', 'task', 'Tarea BA', '2026-12-21', '10:00', 0);

do $$ begin
  assert not exists (select 1 from public.life_claim_due_reminders('2026-12-21 12:59:00+00') r
                     where r.item_id = '00000000-0000-0000-0000-0000000a2102'), 'todavía no (12:59 UTC = 09:59 en BA)';
  assert exists (select 1 from public.life_claim_due_reminders('2026-12-21 13:00:30+00') r
                 where r.item_id = '00000000-0000-0000-0000-0000000a2102'), 'a las 10:00 de BA';
end $$;

-- Zona de la cuenta inválida → la del dispositivo (Tokio, 10:00 = 01:00 UTC)
update public.user_settings set timezone = 'Marte/Olympus' where user_id = '00000000-0000-0000-0000-0000000a2101';
insert into public.life_brain_items (id, user_id, type, title, due_date, due_time, remind_minutes)
values ('00000000-0000-0000-0000-0000000a2103', '00000000-0000-0000-0000-0000000a2101', 'task', 'Tarea Tokio', '2026-12-22', '10:00', 0);
do $$ begin
  assert exists (select 1 from public.life_claim_due_reminders('2026-12-22 01:00:30+00') r
                 where r.item_id = '00000000-0000-0000-0000-0000000a2103'), 'cae en la zona del dispositivo';
end $$;

rollback;
