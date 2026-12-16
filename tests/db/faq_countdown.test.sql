-- Preguntas frecuentes y Contador: los tipos se aceptan, se publican con el Space y la página pública los recibe.
begin;

insert into auth.users values ('aaaaaaaa-0000-0000-0000-0000000000f1', 'faq@x');
insert into public.profiles (id, user_id, username, display_name, status)
values ('11111111-0000-0000-0000-0000000000f1', 'aaaaaaaa-0000-0000-0000-0000000000f1', 'preguntas', 'Preguntas', 'draft');

insert into public.profile_modules (id, profile_id, type, title, content, config, position) values
  ('a0000000-0000-0000-0000-0000000000f1', '11111111-0000-0000-0000-0000000000f1', 'faq', 'Preguntas frecuentes',
   '{"items": [{"id": "envios1", "q": "¿Hacen envíos?", "a": "Sí, a todo el país."}]}', '{}', 10),
  ('a0000000-0000-0000-0000-0000000000f2', '11111111-0000-0000-0000-0000000000f1', 'countdown', 'Sale el disco',
   '{"date": "2099-03-01", "time": "20:00", "timezone": "America/Argentina/Buenos_Aires"}', '{}', 20);

set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-0000000000f1', true);
do $$ begin perform publish_space('11111111-0000-0000-0000-0000000000f1'); end $$;
reset role;

set local role anon;
select set_config('request.jwt.claim.sub', '', true);
do $$
declare v jsonb;
begin
  v := get_public_profile('preguntas');
  if not exists (select 1 from jsonb_array_elements(v -> 'modules') m
                 where m ->> 'type' = 'faq' and m -> 'content' -> 'items' -> 0 ->> 'id' = 'envios1') then
    raise exception 'las preguntas frecuentes no llegaron a la página pública: %', v -> 'modules';
  end if;
  if not exists (select 1 from jsonb_array_elements(v -> 'modules') m
                 where m ->> 'type' = 'countdown' and m -> 'content' ->> 'date' = '2099-03-01') then
    raise exception 'el contador no llegó a la página pública: %', v -> 'modules';
  end if;
end $$;
reset role;

rollback;
