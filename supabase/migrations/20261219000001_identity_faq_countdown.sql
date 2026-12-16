-- =============================================================================
-- Identity · módulos "Preguntas frecuentes" y "Contador" (V1.1). Idempotente.
--
--   `faq`: preguntas plegables (`content.items`: id, pregunta, respuesta y, si el dueño quiere, inglés).
--   `countdown`: "Faltan N días…" hasta una fecha y hora (`content.date`, `time`, `timezone`, texto y botón opcional);
--   cuando llega deja de mostrarse. Todo vive en `content`, se publica con el Space y la página lo vuelve a validar al
--   dibujarlo. No agrega tablas ni funciones.
-- =============================================================================

begin;

alter table public.profile_modules drop constraint if exists profile_modules_type_check;
alter table public.profile_modules add constraint profile_modules_type_check check (type in (
  'link','social','contact','location','image','text','featured_action','contact_card',
  'gallery','product','testimonials','hours','cards','project','portfolio','link_group','media','contact_form',
  'support','subscribe','latest_video','listen_on','collab',
  'poll','downloads','coupon','video_gallery','podcast',
  'events',
  'measurements','audience','brands','press','credits','representation',
  'faq','countdown'
));

commit;

notify pgrst, 'reload schema';
