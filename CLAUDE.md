# Mycen — guía para Claude Code

Referencia de producto: "MYCEN — Etapa 2" (UX/UI, arquitectura y criterios de aceptación).
Rumbo de Identity: `docs/identity/` (auditoría Fase 0, 13 decisiones aprobadas y plan por fases). Ante dudas, manda
`docs/identity/00-decisiones.md`; no implementar una fase sin aprobar la anterior.

## Nombres (decididos)
- **Mycen Identity** — identidad pública en `/{username}` (decisión P4; antes "Mycen Profile" y, antes, "Hub digital").
  Para la persona es "tu Mycen" / "tu identidad". En el código sigue el módulo `src/modules/profile/`.
- **Mycen Studio** — panel privado donde el dueño edita, personaliza, comparte y mide su identidad (Mycen Identity).
- **Mycen Business** — el sistema de negocios existente (menú, pedidos, POS, inventario, servicios). Queda tal cual.
- **Life OS** — espacio personal (`/life`). No es parte del MVP de Profile.
- No usar "Hub" para nada nuevo: hay un solo sistema de identidad.

## Modelo de datos
- Identity (Fase 1–2): `identities` (1 por cuenta) → `profiles` (= Space; `identity_id`, `visibility`, `archived`)
  → `profile_versions` (snapshots inmutables) · `content_objects`/`content_blocks` (proyectos, Fase 5). Ver `docs/identity/05`.
- Mis Spaces (Fase 10): hasta 5 Spaces sin archivar por cuenta (trigger `mycen_space_rules`; el alta de negocios no se frena).
  El principal (`is_primary`) tiene la URL raíz `/{username}`; los demás no tienen username y viven en `/{username}/{space_slug}`
  (slugs reservados: `mycen_reserved_space_slug` = `RESERVED_SPACE_SLUGS` en `studio/lib/spaces.ts`). Las RPC públicas aceptan
  "ana" o "ana/estudio" (`mycen_find_space`) y devuelven `handle`; un principal suspendido oculta sus Spaces. Archivar = `status
  'archived'` (el principal no se archiva); `duplicate_space` copia un Space como borrador. Cada Space tiene su analítica.
- La identidad vive en `profiles` + `profile_modules`, **no** en `restaurants`.
  Un negocio *tiene* un perfil (`profiles.restaurant_id`, opcional).
- Username = slug histórico del negocio (las URLs y QRs impresos no cambian).
  Cambios de username quedan en `profile_username_history` (redirección).
- Usernames reservados: tabla `reserved_usernames` y `src/lib/reservedUsernames.ts` (mantener sincronizados).
- El visitante anónimo **nunca** lee tablas: usa las RPC `get_public_profile`, `get_public_project`, `get_profile_contact_card`,
  `track_profile_event`, `check_username`, `report_profile`, `public_sitemap`, `report_client_error`, `submit_profile_message`,
  `track_product_event` (sin sesión, sólo `signup_started`), `subscribe_profile`, `get_site_flags`, `get_poll_results`,
  `vote_profile_poll`, `submit_support_request` (formulario de `/soporte`), `support_confirm_identity` (link del mail de
  soporte, `/soporte/confirmar`) y `life_reminder_snooze` ("Posponer" de un recordatorio con la app cerrada, con el
  token de ese aviso, vía `/api/reminder-snooze`).
- Proyectos (Fase 5): `content_objects` (type='project') + `content_blocks`. Son de la identidad y se publican por su cuenta
  (`publish_project` → `published_snapshot`; Studio no puede escribir el snapshot ni pasar a "publicado" directo).
  Los módulos `project`/`portfolio` guardan sólo ids en `content`; `get_public_profile` les agrega `projects` (tarjetas de lo
  publicado) al responder, así que publicar un proyecto actualiza el portfolio sin volver a publicar el Space.
- Analítica: `profile_events` con hash diario anónimo; no guardar IP ni user-agent. Fuentes de tráfico (Fase 7):
  `profile_traffic_sources` (sólo el dueño) agrupa visitas por `?src=` y sitio de origen; Studio las nombra en `lib/trafficSources.ts`.
- Toques por botón ("Lo que más tocan", Analítica): cada botón público llama `onAction(moduleId, item?)` con una clave corta
  de `profile/lib/clickKeys.ts` (`urlKey` = hash del link, `supportKey`, plataforma de `listen_on`, `whatsapp|phone|email`,
  `p:<proyecto>`, `reserve`) → `track_profile_event(…, p_item_key)` → `profile_events.item_key` (≤ 64, `[A-Za-z0-9:_.-]`,
  la base descarta lo demás; dedup también por clave). `profile_click_stats(p_profile_id, p_days)` (sólo el dueño) da visitas
  y toques por evento/módulo/clave; `studio/lib/clickStats.ts` les pone nombre con el contenido actual ("Link que ya no
  está" si se borró) y `ClickRanking` muestra ranking, % sobre visitas y totales por módulo. Un botón nuevo con varios
  ítems: mandar su clave y nombrarla en `clickItemLabel`. Migración `20261101000001_profile_click_analytics.sql`, tests en
  `click_analytics.test.sql`, `clickStats.test.ts` y `click-analytics.spec.ts`.
- Módulos programados (Fase 7): `config.show_from` / `config.show_until` (ISO). La RPC pública los filtra al responder
  (`mycen_module_live`), sin volver a publicar; la misma regla en el cliente está en `profile/lib/moduleSchedule.ts`.
- Moderación (Fase 8): `report_profile` (anónimo, sin bots, 1 por perfil y día, máx. 10 por día) guarda en `profile_reports`,
  que nadie lee directo: los super-admins (tabla `super_admins`) usan `admin_list_reports` / `admin_resolve_report` /
  `admin_set_suspension` desde `/super-admin/denuncias`. `profiles.suspended_at` lo cambia sólo esa RPC (trigger) y oculta
  página, proyectos, vCard y redirecciones; Studio muestra el aviso con el motivo. Reglas en `/terminos#reglas`.
- Errores (Lanzamiento L5, sin proveedores externos): `app_errors` (agrupados por huella: zona + mensaje + primer frame del
  stack) y `app_error_hits` (personas afectadas con hash diario anónimo, 90 días). La app reporta con `report_client_error`
  (`src/lib/errorReporter.ts`: errores sin atrapar + `ErrorBoundary`; sólo en producción o con `VITE_REPORT_ERRORS=1`,
  sin bots, con topes; una pantalla de la versión anterior que ya no existe tras publicar recarga la página una vez,
  `src/lib/staleChunk.ts`, sin reportarse) y el super-admin los ve y resuelve en `/super-admin/errores` (`admin_list_errors`,
  `admin_set_error_status`, `admin_error_summary`). Un error resuelto que vuelve a pasar se reabre solo.
- Las tablas `hub_*` y `restaurants.hub_*` son legado: se importan con `mycen_import_hub()`. La página pública vieja y su editor ya no
  existen; quedan las tablas, la importación y `src/modules/hub/lib/` (plantillas que usa el onboarding de Business, `/onboarding`).
- `restaurants` (Business) sin sesión: `anon` tiene SELECT sólo de las columnas de `PUBLIC_RESTAURANT_COLUMNS`
  (`src/modules/public/lib/publicRestaurant.ts` = la lista de `20261108000001_restaurants_public_columns.sql`, un test lo
  verifica). Las pantallas públicas (menú `/r/:slug`, reservas, catálogo, seguimiento, presupuesto, logins de mozo/delivery/
  cocina, landing de referidos) piden columnas, nunca `*`; email, teléfono, dirección, dueño, plan y notas no salen.
  Tests en `restaurants_public_columns.test.sql` y `business-public-menu.spec.ts` (el mock aplica la misma regla).
  Con sesión (auditoría C4, `20261130000001`): cada cuenta ve sólo su negocio (política restrictiva
  `mycen_restaurants_own_only`; el equipo con aal2, todos), nadie crea negocios desde la app (sin INSERT para
  `authenticated`) y las tablas de Business no tienen lecturas "para cualquiera" (p. ej. `products` con `is_active`).
- Migraciones en `supabase/migrations/`; se aplican pegándolas en Supabase → SQL Editor.

## Código
- Página pública (Identity): `src/modules/profile/` en `/:slug` (el Hub viejo se retiró: `/{username}?v=1` redirige a `/{username}` sin `v` y con el resto de los parámetros, `PublicSlugRoute` en `App.tsx`; E2E en `hub-retired.spec.ts`). `ProfileView` se reutiliza en la vista previa de Studio y en el onboarding.
- Módulos: la lista de tipos es `MODULE_TYPES` (`profileTypes.ts`, igual al check `profile_modules_type_check`). Cada tipo se define en
  dos registros `Record<ModuleType, …>`: el público (`profile/components/moduleRegistry.ts`, cómo se dibuja; lo usan la página y la
  vista previa) y el de Studio (`studio/lib/moduleCatalog.ts`: campos, validación, valores iniciales, qué se guarda, resumen y editor
  propio en `moduleExtraEditors.tsx`). Nada de `if (type === …)` sueltos: un tipo nuevo se agrega en esos dos lugares.
- Apariencia (Fase 9, reemplazada por el perfil V1 en la etapa 03 y en Studio en la 06; los datos viejos quedan sin uso): `profiles.theme` = modo (`dark`/`light`/`auto`, este sigue al dispositivo con `usePrefersLight`),
  `corners`, `background` (liso/brillo/teñido con el acento), `card_style`, acento y tipografía. `profileTheme.ts` arma la paleta
  (`themePalette`) y garantiza WCAG AA: el acento se usa sólo si llega a 3:1 y deja texto legible encima (si no, color de texto);
  el texto secundario se ajusta si hace falta. `contrastReport` se muestra en Studio → Apariencia. Toda la app permite
  zoom (viewport sin `user-scalable=no`). Tests: barrida de contraste en `tests/unit/profileTheme.test.ts` y axe en `tests/e2e/appearance.spec.ts`.
- Links (Fase 7): estilo "Destacado" (`content.style = 'highlight'`) y módulo `link_group` (varios links bajo un título).
- Connect (decisión 1, sin CRM): Studio → Compartir tiene URL, QR (`?src=qr`), vCard, tarjeta de identidad PNG clara/oscura
  (`lib/identityCard.ts`, canvas en el navegador, QR con `?src=card`) y presentación corta para copiar o mandar por WhatsApp.
- Página de proyecto: `/{username}/projects/{slug}` (`ProjectPublicPage` → `ProjectView`). Bloques: registro `Record<BlockType, …>`
  público en `profile/components/ProjectBlocks.tsx` y de Studio en `studio/lib/blockCatalog.ts`. Video sólo YouTube/Vimeo
  (`profile/lib/video.ts`: el iframe se arma con el id validado, YouTube sin cookies).
- Vista previa al compartir: `api/og.ts` (Vercel Edge) + reglas en `vercel.json` sólo para previsualizadores (WhatsApp, Facebook, X…),
  también para las páginas de proyecto (HTML con el contenido publicado y JSON-LD CreativeWork).
- Studio: `src/modules/studio/` en `/studio/*` (Inicio, Mi identidad, Módulos, Proyectos, Apariencia, Compartir, Analítica, Ajustes).
  Proyectos (`/studio/projects`, `/studio/projects/:id`): se guardan solos (bloques con id generado en el cliente, upsert) y tienen
  su propio "Publicar"/"Despublicar".
  El perfil se guarda solo (autosave con estados Guardando/Guardado/Error); los módulos se guardan al confirmar el panel.
  Editor móvil (Fase 6): módulos y bloques se reordenan con `SortableList` (dnd-kit: manija para mouse/dedo, teclado con
  espacio/flechas/Escape y anuncios para lectores de pantalla en `sortable`); las demás acciones van en el menú `Menu` "⋯"
  (Editar, Subir, Bajar, Duplicar, Eliminar; se usa con flechas y Escape). Vista previa a pantalla completa (`FullscreenPreviewButton`).
  **Guardar ≠ publicar** (Identity Fase 3): Studio edita la versión de trabajo; `publish_space` congela una versión en
  `profile_versions` y la página pública (`get_public_profile`) lee esa versión. Barra `PublishBar` (estado, "Publicar
  cambios", deshacer/rehacer de la sesión), versiones y "Restaurar" en Ajustes. `profiles.revision` = control de
  concurrencia (el autosave manda la revisión que conoce; si otra pestaña guardó antes, se rechaza).
- Studio multi-Space (Fase 10): `StudioShell` carga todos los Spaces y abre el activo (recordado en el dispositivo, si no el
  principal); `switchSpace` remonta el editor. Contexto: `spaces`, `handle`, `primaryUsername` (los proyectos son de la identidad
  y viven en `/{primaryUsername}/projects/…`). Selector `SpaceSwitcher` arriba y pantalla `/studio/spaces` (crear, duplicar,
  archivar, restaurar). En Ajustes, un Space secundario cambia su dirección (el link viejo deja de funcionar; no hay redirección).
- Editor de escritorio (Fase 11): `/studio/editor` (`EditorPage`) con 3 paneles: Capas (identidad, apariencia y módulos con
  `SortableList`), vista previa con selección directa (`ProfileView` con `select`: un clic elige el bloque sin abrir links;
  `IDENTITY_TARGET` = encabezado) y Propiedades (`ModuleEditor inline`, `IdentityPage embedded`, `AppearancePage embedded`).
  Las acciones de módulos son `useModuleActions` (las comparten Módulos y el editor); íconos y badges en `lib/moduleUi.ts`.
- Corte hecho: `/dashboard/hub` y `/life/hub` redirigen a `/studio`. Usuarios sin perfil ven el onboarding de 7 pantallas (`OnboardingWizard`, etapa 07a).
- Tareas: viven en Brain (`life_brain_items` con `type='task'`: fecha, hora, recordatorio, meta, "foco de hoy").
  Brain tiene 3 vistas: Capturas (ideas y notas), Tareas (lista por vencimiento o calendario; `?vista=tareas`) y Archivo.
  Recordatorios con la app abierta + `.ics` para el calendario del celular. `life_tasks` es legado (ya copiada a Brain).
  Goals es sólo metas: cada meta muestra lo vinculado por `goal_id` — tareas, hábitos (constancia 30 días),
  movimientos de dinero (por moneda, sin sumar) y notas/ideas. Se vincula con `GoalSelect` al crear o editar.
- Life OS: borrar con "Deshacer" (`src/modules/life/lib/undo.tsx`), "hoy" que cambia a medianoche (`useToday`),
  rachas según los días programados del hábito, progreso de metas = pasos hechos/total (sin pasos, manual),
  Replay calculado con fechas reales del mes (sin Life Score). Menús "⋯" con `ActionMenu` (táctil).
- Inicio de Life OS (`/life`) = "Mi día" (etapa 11; antes "Tu día"): tareas de hoy (foco + vencen hoy + hechas hoy), hábitos programados para hoy,
  metas en curso y el mes en la moneda principal (las otras monedas aparte). Cada tarjeta usa el hook de su módulo.
  No hay Life Score (la tabla `life_score` es legado; no se escribe más).
- Insights (`/life/insights`, `lib/insights.ts`): reglas sobre datos reales calculadas en el dispositivo; cada una exige
  un mínimo de datos y si no alcanza no se muestra. El inicio destaca uno (no repite las vencidas).
  Insights y "Tu mes" (`/life/replay`) están prendidos desde antes del freeze (`FEATURES` en `src/lib/features.ts`);
  E2E en `insights-replay.spec.ts`. "Tu mes" no muestra un 0 de logros (sin culpa).
- Exportar (Life OS y Studio → Ajustes): cada tabla con `readAll` (`src/lib/readAll.ts`: de a 1000, orden por id; sin
  paginar, "Max rows" cortaba en 1000 filas sin avisar). Tests en `readAll.test.ts`; el mock de E2E pagina con `offset`
  y corta en 1000 como la API (`MAX_ROWS`). También lo usan las lecturas que pueden pasar 1000 filas en el uso diario
  (`readAllResult`, forma `{ data, error }`): registros de 400 días en Hábitos, el mes de Dinero (un mes importado del
  banco), Insights, "Tu mes" y Analítica de Studio (`loadStats`: la vista no tiene id, se pagina con su clave
  `{ key: true, columns: [día, evento, módulo] }`). Una lista nueva que puede crecer: paginar o usar `readAll` (E2E:
  "más de 1000 movimientos" en `money-fixes.spec.ts` y "más de 1000 filas" en `links-connect.spec.ts`).
- Datos de Life OS (Ajustes → Tus datos, `lib/lifeData.ts`): exportar JSON completo y CSV de Dinero; borrar sólo Life OS
  (cuenta, perfil y ajustes quedan). La cuenta entera se exporta/borra desde Studio → Ajustes.
- Sin conexión: el + guarda en una cola local (`lib/outbox.ts`, id generado en el cliente, upsert sin duplicar) y se sube
  al volver la red; el aviso general de "sin conexión" es `src/components/ui/OfflineBanner.tsx`.

## Rendimiento (Lanzamiento L1)
- Plan de lanzamiento mundial: `docs/lanzamiento/00-plan.md` (fases L0–L8).
- Todas las rutas son `lazy` en `App.tsx`: quien abre un perfil no descarga la landing ni Business. GSAP y ScrollTrigger
  vienen de npm y sólo en la landing (`components/landing/landingLibs.ts`); no agregar `<script>` de CDN a `index.html`.
- Movimiento de la landing: `components/landing/motion.ts` (`useLandingMotion`) engancha efectos por atributo — `data-split`
  (títulos palabra por palabra con `SplitText`, que dibuja React), `data-tilt` (+ `.ml-spot`), `data-magnetic`, `data-parallax`,
  `data-rise` — y CSS en `landing-motion.css`. Todo respeta "reducir movimiento" (`reducedMotion()` en cada efecto de GSAP y
  keyframes sólo dentro de `prefers-reduced-motion: no-preference`); lo verifica `landing.spec.ts`.
  Rendimiento del scroll: animar sólo `transform`/`opacity` (nada de `box-shadow`, `left`, `background-position` o `filter`
  en bucle), las secciones fuera de pantalla quedan en pausa (`.ml-paused`), el canvas del hero se detiene cuando no se ve
  y no usar `scroll-behavior: smooth` en `<html>` (las anclas se mueven por JS). El hero es una sola pantalla (sin tarjeta fijada).
  Acentos de títulos: Geist sin cursiva (no hay cursiva cargada) con degradé fijo (`.ml-shine`, `.ch-line2`).
  "Todo conectado" (`SolutionSection` + `solution.css`): la huella de la marca al centro y una órbita por parte
  (Identidad, Organización y, con Business prendido, Negocios) con lo que tiene adentro (`solution.chips`, 12 idiomas).
  Órbitas concéntricas en un plano inclinado y aplastado (`--tilt`, `--k`) que giran juntas, con lo de cada una
  intercalado (`orbitStart`) para que nada se pise; cada cosa se endereza deshaciendo las transformaciones en orden
  inverso. Sólo transform/opacity; quieto con "reducir movimiento"; con mouse, el sistema se inclina en 3D. Decorativo
  (`aria-hidden`): lo dicen las tarjetas de abajo.
  "Hoy tu vida digital está fragmentada" (`FragmentationSection` + `fragmentation.css`) es la entrada a esa sección:
  herramientas que flotan a su ritmo con avisos (puntos, sin números), conexiones que se cortan y la huella apagada con
  interferencia; al bajar (scrub, termina con el dibujo en el medio de la pantalla) se ordenan en un anillo y la huella
  se enciende. Lo que anima CSS y lo que maneja el scroll van en elementos distintos (una animación CSS le gana a GSAP).
  "Tu identidad, en vivo" (`IdentitySection` + `identity.css`, entre "Todo conectado" y las estructuras): 6 pasos y
  un celular fijo (sticky; en el celular arriba, con su columna en `display: contents`) que arma un perfil de ejemplo
  — nombre, huella, las 5 estructuras (las WebP de `public/landing/`), módulos, compartir con QR decorativo y "lo que
  más tocan" con barras sin números —. El paso activo sale de un IntersectionObserver (franja de lectura) y el
  celular cambia con clases `idn-at-N` (lo que queda) / `idn-now-N` (lo de ese paso). Textos en `identity` (12
  idiomas); termina con "Creá tu Mycen" → `/register`.
  Las 5 estructuras van en una fila que se desliza (`.ml-structures`: scroll-snap, flechas `prev`/`next` si no entran,
  enfocable con teclado). Aire entre secciones: `--ml-section-y` (56–80 px) en todas.
- `advancedChunks` sólo agrupa supabase y react (+ el ayudante de precarga de Vite en `vendor`: en el bloque de supabase
  hacía que toda página bajara Supabase): agrupar recharts/framer a mano arrastraba dependencias a todas las páginas.
- La entrada de la app no lleva Supabase ni i18next (antes de la V1: perfil 239 → 166 KB, landing 264 → 191 KB):
  - i18next es sólo de Business: el plugin `scripts/businessI18n.ts` agrega `import '@/i18n'` a cada archivo que usa
    `react-i18next`; el idioma se sincroniza con `syncBusinessLocale` (`src/i18n/businessLocale.ts`).
  - Lo que corre al abrir cualquier página pide el cliente con `loadSupabase()` (`src/lib/supabaseLazy.ts`); un visitante
    sin sesión guardada lo baja recién cuando la página terminó de dibujarse (`useAuth`).
  - Página pública, interruptores, errores y métricas usan `publicRpc` (`src/lib/publicRpc.ts`: POST a /rest/v1/rpc con el
    token de la sesión del dispositivo si hay; si venció, anónimo). No importar `@/lib/supabase` en `profile/` ni en la landing.
- Presupuesto de peso: `npm run check:budget` (después de `npm run build`, también en CI) mide JS+CSS gzip de perfil
  (185 KB), proyecto (175) y landing (215) con `dist/.vite/manifest.json`. Si un cambio lo supera, achicarlo antes de subir el límite.
- Fuentes desde `@fontsource` (`src/lib/fonts.ts`; las de títulos de perfil, a pedido en `ensureProfileFont`): nada de Google Fonts.
- Imágenes: `uploadMedia` las achica (avatar 640 px, resto 1920 px) y las pasa a WebP en el dispositivo (`lib/imageOptimize.ts`).
  También Business (`useImageUpload`: logos 640, fotos 1600; portada y banner 1920) y las fotos de testimonios (640).
- Zoom permitido en toda la app (sin `user-scalable=no`); los campos táctiles usan 16px para que iOS no haga zoom al tocarlos.

## Buscadores (Lanzamiento L2)
- `/sitemap.xml` → `api/sitemap.ts` (regla en `vercel.json`): sólo Spaces publicados con visibilidad "public" (sin
  suspensión propia ni del principal) y proyectos publicados y públicos. En partes para millones de perfiles
  (`20261206000001_sitemap_index.sql`, tests en `sitemap_index.test.sql` y `sitemap.test.ts`): `/sitemap.xml` es un
  índice (`public_sitemap_index()`) que apunta a `/sitemap-static.xml` (landing en 12 idiomas y páginas fijas) y a partes
  de 5000 en la raíz, `/sitemap-p-<id>.xml` (Spaces) y `/sitemap-j-<id>.xml` (proyectos), leídas desde ese id en orden de
  clave (`public_sitemap_page(kind, from)`). Las dos devuelven un jsonb (no filas), así "Max rows" no las corta.
  `mycen_sitemap_chunk()` = `SITEMAP_CHUNK` de `api/sitemap.ts` y de `api/health.ts` (`countSitemapUrls` cuenta sin bajar
  todas las partes). `public_sitemap` queda para el panel. `public/robots.txt`:
  las rutas privadas terminan en `/` o `$` para no bloquear usernames que empiezan igual (lo verifica `tests/unit/sitemap.test.ts`).
- El HTML para buscadores (`api/og.ts`) declara `<html lang>` con el `default_locale` del perfil.

- Salida de la web: guía del dueño en `docs/lanzamiento/salida-web.md` (planes, Auth, Resend, Google, Turnstile, Search
  Console, monitor, DNS, 2FA, prueba final). Lo que falta del dueño, en orden: `docs/lanzamiento/lo-que-falta.md`.
  `/sitemap.xml` lista la landing en los 12 idiomas con `xhtml:link`
  (hreflang) además de las páginas fijas y lo público; la landing agrega JSON-LD (`Organization` + `WebSite`) desde
  `useLandingLocale`. `/api/health` (Edge, sin caché): 200 si responde `get_site_flags`, 503 si no (lo mira el monitor
  externo; tests en `health.test.ts`). `public/.well-known/security.txt` (contacto de seguridad, vence cada año).

## Seguridad
- CSP en `vercel.json` (regla `/(.*)`): `script-src 'self'` + un `'sha256-…'` por cada `<script>` en línea de `index.html`
  (datos del perfil desde el HTML, esqueleto del hero y pantalla de carga). Lo que cambia (textos, Supabase, archivos del
  build) va en un `<script type="application/json">` que no se ejecuta: el script queda fijo y su hash no cambia entre
  builds ni entornos. `npm run build` termina con `scripts/check-csp.mjs`, que falla si falta o sobra un hash (y dice cuál poner) o si
  aparece un `<script src>` de otro origen o un `on…=` en línea. Nunca `'unsafe-inline'` en scripts. Único origen externo
  de scripts: `https://challenges.cloudflare.com` (Turnstile, CAPTCHA del registro; también en `frame-src`). Un iframe o una
  conexión de un tercero nuevo se suma en `frame-src`/`connect-src`. `vite preview` manda la misma CSP y
  `npm run test:e2e:prod` falla con cualquier violación. El service worker no intercepta otros orígenes (salvo Supabase).
- Límite de pedidos en `/api`: reglas del Vercel Firewall (panel), pasos en `docs/lanzamiento/firewall-api.md`.
- SGSI (hardening ISO 27001 / ISO 27701 / SOC 2): `docs/seguridad/sgsi/` (alcance y política, riesgos, controles con
  evidencia, activos/proveedores/tratamientos, retención, operación y calendario) + `SECURITY.md`. Un cambio que toque
  permisos, datos personales, proveedores o plazos actualiza ese documento en el mismo PR. Retención automática
  `mycen_purge_expired()` (pg_cron diario: uso de la app 25 meses, personas con errores 90 días, bitácora 3 años) y
  `admin_audit_log` inalterable (trigger `admin_audit_log_guard`), migración `20261121000001_retention_hardening.sql`,
  tests en `retention_hardening.test.sql`. CI: `npm audit --omit=dev --audit-level=high` (riesgos aceptados en
  `02-riesgos.md`; `overrides.sharp`). Cabeceras: HSTS 2 años con preload, COOP `same-origin-allow-popups`,
  `X-Permitted-Cross-Domain-Policies: none` (`securityWeb.test.ts`).

## Idioma y región
- 12 idiomas: es, en, pt, fr, de, it, zh, ja, ko, hi, ar (RTL), ru — lista en `src/i18n/app/languages.ts`
  (sincronizada con los checks de `user_settings.language` y `profiles.default_locale`).
- Life OS, Studio y Profile usan diccionarios tipados por módulo en `src/i18n/app/{life,studio}/<idioma>.ts`
  (el español es la fuente; `tsc` obliga a que cada idioma tenga todas las claves). Mycen Business sigue con i18next (`src/i18n/*.ts`).
  Sin destello de español (`createNamespace`, `namespace.ts`): el diccionario del idioma guardado empieza a bajar al cargar
  el grupo y, mientras no llegó, el hook suspende (se ve el esqueleto del `Suspense` de las rutas); `setLang` espera los
  grupos ya cargados antes de cambiar. Si la descarga falla, español (no queda en blanco). E2E en `lang-flash.spec.ts`
  (texto visible desde el primer cuadro, diccionarios demorados). Detector de español compartido: `tests/e2e/support/spanish.ts`.
- Panel interno (super-admin): marca Mycen y diccionario `src/i18n/app/admin/<idioma>.ts` (`useAdminT`; fechas y números
  con `super-admin/lib/adminFormat.ts`) para la estructura y las pantallas de Mycen (Resumen, Denuncias, Verificaciones,
  Errores, Producto); las de Business siguen en español. `i18n-coverage.spec.ts` las recorre en inglés.
- Textos de la página pública (botones del sistema) en `src/modules/profile/lib/profileI18n.ts`: el español viaja con la
  página y los otros 11 idiomas están en `profile/lib/ui/<idioma>.ts` (se bajan al usarlos). `ui(lang)` suspende hasta
  tenerlos (se ve el esqueleto de la ruta, nunca el español de golpe) y `setLang` los espera (`registerNamespace`);
  sólo se llama al dibujar. Una clave nueva va en `UiStrings`, en `ES` y en los 11 archivos.
- Landing (Lanzamiento L3a): diccionario `src/i18n/app/landing/<idioma>.ts` (`useLandingT`), selector de los 12 idiomas en
  el Navbar, `?lang=xx` fija el idioma y `useLandingLocale` pone título, descripción, `dir` (RTL en árabe), `hreflang` (12 +
  `x-default`) y canónica. Sin prueba social inventada: testimonios sólo de la tabla `testimonials` (si no hay, no se muestra).
- Acceso (L3b): login, registro, recuperar y cambiar contraseña con `useAuthT` (`src/i18n/app/auth/`), selector
  `components/ui/LanguageSelect.tsx` y `useLangDir` (RTL). Los errores de Supabase pasan por `authErrorMessage(err, t.errors, …)`
  y entre pantallas viajan códigos (`?message=password_updated`, `?error=expired|invalid`), nunca texto.
  CAPTCHA (Turnstile): `useCaptcha`/`CaptchaField` en registro, acceso y recuperar contraseña; apagado sin
  `VITE_TURNSTILE_SITE_KEY`, no se muestra en la app (Capacitor). Orden para prenderlo: `docs/lanzamiento/captcha.md`.
  El registro guarda `user_metadata.locale` (y `savePrefs` lo actualiza al cambiar de idioma): lo usan los mails.
- Mails (L3c): plantillas de Supabase Auth en `supabase/templates/` (12 idiomas por `.Data.locale`, español por defecto),
  generadas con `node scripts/build-email-templates.mjs` (no editar los `.html` a mano; un test lo verifica). SMTP: Resend
  (pasos en `supabase/templates/LEEME.md`).
- Legales (L4): `/terminos` y `/privacidad` salen de `src/i18n/app/legal/<idioma>.ts` (secciones con id; el español es la
  versión de referencia y las traducciones tienen la misma estructura, lo verifica `tests/unit/legal.test.ts`). Responsable:
  Luca Cazzoli (monotributo, CUIT 20-42325961-3) con el nombre de fantasía Resilio (Argentina), contacto `team@mycen.id`. Si se suma un proveedor o un dato nuevo, actualizar privacidad en los 12.
  Revisión mundial del 20/11/2026 (sin abogado; GDPR, DSA, LGPD, CCPA y estados de EE. UU., DMCA, condiciones de Apple,
  edades por país y derechos por región en `privacy` → `segun-pais`): qué cubre y qué falta del dueño (representante UE/RU,
  agente DMCA, consentimiento aparte para Corea y China, sociedad) en `docs/lanzamiento/legal-mundial.md`. Tests en `legal.test.ts`.
- Preferencias de la cuenta en `user_settings` (idioma, moneda principal, monedas extra, zona horaria, inicio de semana):
  `src/lib/prefs.ts` (`usePrefs`, `savePrefs`), se cargan en `PrefsInit`. Ajustes en `/life/settings` y Studio → Ajustes.
- Zona horaria de Life OS: "hoy", meses, horas (Mi día desde las 18 h, recordatorios), claves de fecha, bordes de
  consultas y `p_tz` de fijos/cuotas usan `user_settings.timezone` (`lib/zonedTime.ts`, sólo `Intl`: `lifeToday`,
  `lifeDayOf(instante)`, `lifeNow()` = reloj de pared para cuentas de calendario, `startOfLocalDayISO`,
  `zonedTimeToDate`; `prefs.ts` la anota con `setAccountTimeZone`). Sin zona guardada (o inválida) sigue al celular, y
  la zona sólo se guarda si la persona la elige (`timezoneSaved`). `dayKey(d)`/`localDateKey(d)` con un Date de
  calendario leen campos locales; sin argumento, hoy de la cuenta. `LifeShell` espera las preferencias (máx. 5 s).
  Ajustes avisa si el celular está en otra zona ("Usar la del celular"). Tests en `zonedTime.test.ts` y `timezone.spec.ts`.
- Dinero: nunca sumar monedas distintas; cada movimiento guarda su `currency`.
- Fijos que se repiten cada mes (Dinero): `life_recurring_transactions` (día del mes, desde, `last_period`, pausa) y
  `life_transactions.recurring_id`/`recurring_period` (único por mes). La base carga lo vencido con
  `life_materialize_recurring(p_today, p_tz)` (lo llama `useMoney` una vez por día; sin duplicar, día 31 = último día,
  lo borrado no vuelve, al reanudar no se cargan los meses en pausa). App: `hooks/useRecurring.ts`, "Repetir todos los
  meses" en `TransactionSheet` y tarjeta "Fijos del mes". Migración `20261027000001_life_recurring_transactions.sql`,
  tests en `tests/db/life_recurring.test.sql` y `recurring.spec.ts`.
- Compras en cuotas (Dinero): `life_installment_plans` (total, 2–72 cuotas, primera fecha, `last_no`, `cancelled_at`;
  total ≥ 1 por cuota) y `life_transactions.installment_plan_id`/`installment_no` (único). La base carga las vencidas con
  `life_materialize_installments(p_today, p_tz)` (la llama `useMoney` junto con la de fijos): mismo día que la primera
  (31 = último día), total / cuotas redondeado y la última ajusta, sin duplicar, lo borrado no vuelve, nada después de
  cancelar. App: `hooks/useInstallments.ts`, `lib/installments.ts` (misma regla en el cliente), "En cuotas" en
  `TransactionSheet` (sólo gasto nuevo, excluyente con repetir), fila "3 de 12" y tarjeta `InstallmentsCard` (falta pagar
  por moneda; "Eliminar" borra la compra y sus cuotas). Migración `20261029000002_life_installments.sql`, tests en
  `tests/db/life_installments.test.sql`, `installments.test.ts` e `installments.spec.ts`.
- V1.1 en beta (hoy vacía; importar, calendario y voz ya están prendidas): `featureOn(name)` (`src/lib/features.ts`) prende para todos lo que esté en `FEATURES` y, para probar en
  producción, las funciones de `BETA` en el dispositivo que abrió la app con `?beta=1` (`?beta=0` lo apaga).
- Dinero por mes (después de la V1): `useMoney(month)` ('YYYY-MM') trae ese mes y el anterior; `MonthSwitcher` ‹ mes › (llega
  hasta el mes actual o el último con algo programado, `maxMonth`), "En qué se fue" (`categoryBreakdown`: gastos por categoría en la moneda principal, % y cambio contra el
  mes anterior; tocar una filtra), buscar en todos los movimientos (`useMoneySearch`: la base trae candidatos con `or`
  ilike y el nombre traducido de la categoría, el dispositivo confirma con `matchesSearch`; hasta 300) y filtrar por
  tipo/categoría. Memoria de categorías (`learnCategories` / `suggestCategory` en `lib/moneyInsights.ts`, desde
  `useCategoryMemory`: lo ya ordenado del último año, sin números ni signos; por las primeras palabras sólo si nunca fue
  ambiguo): la usan el importador del banco y el formulario de un movimiento nuevo (hasta que se elige a mano).
  Tests en `moneyInsights.test.ts` y `money-insights.spec.ts`. Ojo: nada posicionado debajo de un menú "⋯" (lo tapa).
- Fecha futura (Dinero, `lib/moneyFuture.ts`): lo programado se ve en la lista ("en N días", tono neutro) y en la
  búsqueda, pero `transactions`, totales, curva, "En qué se fue" y presupuestos cuentan sólo lo que ya llegó; lo del mes
  va en `upcoming` y la tarjeta "Próximos" (por moneda). La carga de fijos y cuotas no cambia. El + de Dinero sin
  conexión usa la misma cola que el + general (`createTransaction` → `lib/outbox.ts`, se ve enseguida); fijos, cuotas y
  compartidos no se pueden activar sin conexión (se explica). Tests en `moneyFuture.test.ts` y `money-fixes.spec.ts`.
- Categorías propias (Dinero): tabla `life_categories` (tipo, nombre 1–40 único por tipo entre las activas, color de
  `LIFE_COLORS`; se archivan, no se borran; tope 50 activas) y el movimiento o fijo guarda `'c:' || id` en `category`
  (trigger: sólo propias de la cuenta). Nombre y color de cualquier categoría (fija o propia; archivada sigue con su
  nombre, borrada = "Otros") sólo con `useCategoryLabels()` (`labelOf`/`colorOf`/`keysFor`, `lib/moneyCategories.ts`):
  nunca `t.categories[...]` suelto. `useCategories()` (lista compartida por la cuenta): "+ Nueva" en `TransactionSheet`
  (`CategoryForm`) y Ajustes → "Tus categorías" (`CategoriesCard`: editar, archivar con "Deshacer", restaurar). El CSV de
  Dinero exporta el nombre. Migración `20261029000001_life_custom_categories.sql`, tests en
  `life_custom_categories.test.sql`, `moneyCategories.test.ts` y `custom-categories.spec.ts`.
- Gastos compartidos (Dinero): el movimiento es lo que salió de tu bolsillo (pagaste vos → el total) o tu parte (pagó otra
  persona); las deudas van en `life_splits` (persona, `owed_to_me`|`i_owe`, monto, moneda, `settled_at`,
  `settlement_transaction_id`; RLS del dueño, movimiento vinculado sólo propio por trigger). "Compartido" en
  `TransactionSheet` (`SharedExpenseFields`: quién pagó, personas con sugerencias, partes iguales o a mano) → reparto en
  centavos en `lib/splits.ts` (`planSplit`, `balances` por persona y moneda). Tarjeta "Cuentas compartidas" + `SettleSheet`
  (`hooks/useSplits.ts`): saldar marca todo lo pendiente con esa persona y moneda y, si te debían, registra el ingreso
  "Juan te devolvió" ('Otros') por lo que te debían; lo que debías no suma otro gasto (tu parte ya estaba). Con
  `doneWithUndo`. Borrar un gasto compartido borra sus deudas pendientes. Editarlo recalcula las pendientes
  (`draftFromSplits` → `planSplit` → `diffSplits`, `useSplits.applyEdit`; misma persona y dirección conserva la fila;
  sacarle "Compartido" las borra con "Deshacer"); si algo ya se saldó, monto, moneda, tipo y reparto quedan bloqueados
  (se explica) y lo demás se edita (`splitsEdit.test.ts`). Migración
  `20261029000003_life_shared_expenses.sql`, tests en `life_shared_expenses.test.sql`, `splits.test.ts` y
  `shared-expenses.spec.ts`.
- Presupuestos amables (Dinero): `life_budgets` (categoría fija o propia `'c:' || id` con `life_check_category_owner`,
  moneda, monto > 0; único por categoría y moneda, hasta 60; vale para todos los meses). `lib/budgets.ts` calcula en el
  dispositivo lo gastado del mes en esa moneda, lo que queda, días que faltan y "por día" (mes en curso; un mes pasado sólo
  el resultado) y el estado (bien / cerca ≥ 85 % / pasado). `hooks/useBudgets.ts`, tarjeta `BudgetsCard` (barra con el
  color de la categoría, "+ Presupuesto", editar monto, borrar con "Deshacer"), `BudgetSheet`, "Poner un presupuesto" en
  "En qué se fue" y una línea en Mi día (`BudgetNudge`, la más relevante). Tono sin culpa: "fue $X más de lo previsto",
  nada de rojo. Migración `20261030000001_life_budgets.sql`, tests en `life_budgets.test.sql`, `budgets.test.ts` y
  `budgets.spec.ts`.
- Importar del banco (V1.1, `FEATURES.bankImport`, prendido para todos): botón en Dinero → `ImportBankSheet`. Todo en el dispositivo:
  `lib/bankImport.ts` (CSV con comillas y separador detectado, UTF-8 o Windows-1252, títulos y columnas adivinados en
  12 idiomas, débito/crédito o importe con signo, coma o punto decimal, fechas d/m, m/d, a-m-d y serie de Excel,
  duplicados contando repeticiones) y `lib/xlsx.ts` (lector de .xlsx sin dependencias con `DecompressionStream`; el
  .xls viejo se rechaza con un aviso). Entran como "Otros", hasta 2000 por vez. Tests en `bankImport.test.ts` y
  `bank-import.spec.ts` (fixture `tests/e2e/fixtures/banco.xlsx`).
- Tareas en el calendario (V1.1, `FEATURES.calendarFeed`, prendido): Life OS → Ajustes → `CalendarFeedCard`. Link privado
  `/cal/<token>.ics` (`vercel.json` → `api/calendar.ts`, Edge): RPC `life_calendar_feed(p_token)` (anónima; sólo tareas
  pendientes con fecha, sin notas), horas flotantes, avisos y `RRULE` (mensual con el último día si falta, como la app).
  Token de 64 en `life_calendar_feeds` (nadie lee la tabla; `life_calendar_token(p_rotate)`, `life_calendar_disable()`).
  "cal" reservado como username. Privacidad: el calendario elegido descarga las tareas (12 idiomas). Migración
  `20261028000001_life_calendar_feed.sql`, tests en `life_calendar.test.sql`, `calendarFeed.test.ts` y
  `calendar-feed.spec.ts`.
- Cargar con la voz (V1.1, `FEATURES.voiceCapture`, prendido): "Dictar" en el + (sólo si el navegador tiene reconocimiento de voz).
  `hooks/useSpeech.ts` (Web Speech API, idioma de la app) → `lib/voiceParse.ts` (reglas por idioma, en el dispositivo:
  tipo por palabras clave, primer número como monto con "mil/thousand…", hoy/mañana/día de la semana y hora) →
  `VoiceCaptureSheet` (se revisa y corrige antes de guardar; gasto/ingreso en "Otros", tarea con fecha y hora, idea).
  Privacidad: el reconocimiento del navegador (Google en Chrome, Apple en Safari), 12 idiomas. Tests en
  `voiceParse.test.ts` y `voice.spec.ts` (reconocimiento simulado).
- Diario privado (V1.1, `FEATURES.journal`, prendido): `/life/journal` (`LifeJournalPage`), se entra desde el
  encabezado de Brain (la barra de abajo sigue con 5). `life_journal_entries` (RLS sólo de la dueña; texto 1–10.000,
  fecha 1900…mañana, ≤ 20 por día y 20.000 por cuenta; `hooks/useJournal.ts`): varias por día, editar en el lugar,
  borrar con "Deshacer", buscar (la base trae candidatos con `ilike`, el dispositivo confirma sin acentos) y lista por
  mes. No entra en la búsqueda general, Insights, "Tu mes", métricas ni el calendario; sí en exportar y en "Borrar
  Life OS". Bloqueo en el dispositivo (Ajustes → `JournalLockCard`, `lib/journalLock.ts`): PIN de 4–8 dígitos
  guardado como hash PBKDF2-SHA-256 (600.000 vueltas, sal de 16 bytes) en `localStorage` (`mycen_journal_lock:<id>`),
  espera 30 s ×2 hasta 15 min desde el 3.er error, huella/cara opcional con WebAuthn de plataforma (sólo presencia,
  sin servidor); se vuelve a bloquear al salir, al pasar a segundo plano y a los 5 min sin uso. Olvidé el PIN =
  borra el bloqueo del dispositivo y cierra la sesión. No es cifrado: la UI y privacidad (12 idiomas) lo dicen.
  Migración `20261030000004_life_journal.sql`, tests en `life_journal.test.sql`, `journalLock.test.ts` y `journal.spec.ts`.
- Vaciar la cabeza: "Vaciar la cabeza" en el + → `BrainDumpSheet` (texto grande y "Dictar" con `useSpeech`).
  `lib/brainDump.ts` separa en cosas (línea, oración; comas sólo si son 3 o más) y cada una pasa por `parseVoice`; se
  revisa (tipo con un toque, monto, quitar) y "Guardar todo": tareas e ideas a Brain, gastos/ingresos a Dinero con
  `suggestCategory` u "Otros"; sin conexión, a `lib/outbox.ts`. Tests en `brainDump.test.ts` y `why-dump.spec.ts`.
- Corea del Sur y China (PIPA art. 28-8, PIPL art. 39): permiso aparte para guardar los datos fuera del país.
  `src/lib/crossBorder.ts` (`crossBorderRegion`: zona horaria del dispositivo y, si no, idioma ko/zh; Hong Kong, Macao
  y Taiwán no) → `CrossBorderField` en el registro (también antes de ir a Google: `PendingSignup.xborder`) y en
  `/auth/terms` (`needsTerms` = Términos de Google o `crossBorderMissing`; pide sólo lo que falta). Se guarda en la
  cuenta: `xborder_consent_at`, `xborder_region`, `xborder_version` (= `XBORDER_VERSION`; subirla si cambian
  proveedores o países vuelve a pedirlo). Textos en `auth.xborder` y Privacidad → segun-pais (12 idiomas). Tests en
  `crossBorder.test.ts` y `cross-border.spec.ts`.
- Entrar con Google (V1.1, `FEATURES.googleSignIn`, prendido): `GoogleButton` (`modules/auth/components/`) debajo del
  login y del registro. Google sólo da nombre, email y foto: la aceptación la pide Mycen, una sola vez. En el registro no
  va a Google sin la casilla del formulario; en el login no se pide y una cuenta nueva de Google sin `terms_accepted_at`
  pasa por `/auth/terms` (`AcceptTerms`, "Un paso más"; `TermsGate` en `App` no la deja usar la app hasta aceptar). `lib/googleSignIn.ts`: antes de salir anota
  idioma y referido (`mycen_oauth_pending`), Supabase vuelve a `/auth/callback` y `applyPendingSignup` completa
  `terms_accepted_at`, `locale` y `ref` sin pisar lo que haya. El nombre y la foto los da Google (`name`, `avatar_url`).
  Configuración en Google Cloud (Google Auth Platform) + Supabase → Providers → Google. E2E en `google-signin.spec.ts`.
- El contenido que escribe el dueño se muestra en su idioma original (`default_locale`) o en la traducción guardada en `translations`;
  la traducción automática con Claude está pendiente (Fase 7).
- Interfaz en español (rioplatense) primero.

## Tests
- `npm test`: tipos de los tests + unitarios (Vitest, `tests/unit/`). `npm run test:e2e`: Playwright (`tests/e2e/`) contra la app
  con Supabase simulado (`tests/e2e/support/mockSupabase.ts`, replica las RPC públicas: si cambia una RPC, actualizar el mock).
- `npm run test:db`: migraciones de Identity + `tests/db/*.test.sql` en un Postgres real (necesita PGHOST/PGUSER).
- CI (`.github/workflows/ci.yml`): lint de Identity/Studio/Life OS/tests, unitarios, build, E2E y base de datos en cada PR.
- Los E2E cubren lo que la migración de Identity no puede romper: URL pública, redirección de usernames viejos, perfil
  no publicado, módulos ocultos, vCard, autosave, QR con `?src=qr`, proyectos (`projects.spec.ts`), editor sin mouse (`editor.spec.ts`), links y Connect (`links-connect.spec.ts`), moderación (`moderation.spec.ts`), registro de errores (`errors.spec.ts`), landing en 12 idiomas con axe (`landing.spec.ts`), legales (`legal.spec.ts`), acceso en otros idiomas con axe (`auth.spec.ts`), Mis Spaces (`spaces.spec.ts`), onboarding (`onboarding.spec.ts`), Studio en los dos temas con axe (`studio-theme.spec.ts`), editor de escritorio (`desktop-editor.spec.ts`), apariencia y accesibilidad con axe (`appearance.spec.ts`), y cómo se ve y se guarda cada tipo de módulo
  (`modules.spec.ts`: si un cambio de módulo es deliberado, regenerar con `--update-snapshots` y revisar el diff).
- Red de seguridad de la V1 (etapa 15): destino después del login por tipo de cuenta (`login-routes.spec.ts`), axe en
  cada pantalla del onboarding en los dos temas (`a11y.spec.ts`, cero violaciones serias o críticas) y capturas de
  referencia (`visual.spec.ts`: 5 estructuras × 2 temas × 390/1280 px, "Mi día", Hábitos e Inicio de Studio en los dos
  temas; fecha, hora y zona fijas, sin animaciones ni avisos flotantes, tolerancia 2 % por el suavizado entre versiones
  de Chromium). Cambio de diseño deliberado → `npx playwright test tests/e2e/visual.spec.ts --update-snapshots` y revisar.

## Reglas
- No simular funcionalidades sin datos reales; no inventar métricas.
- Validar con `npx tsc -b`, `npm test`, `npm run build` (y `npm run test:e2e` si se toca Identity/Studio) antes de commitear; no sumar errores de lint nuevos.
- Sin `console.log` de debug en código público.

## Mycen V1 — reglas de trabajo
Documentos: `docs/design/DESIGN_SYSTEM.md` (sistema visual Universo / Amanecer y huella), `docs/v1/ROADMAP.md` (alcance),
`docs/v1/prompts/00…17` (una etapa por prompt), `docs/v1/PROGRESS.md` (avance del piloto automático).

### Sistema de diseño en el código (etapa 01)
- `src/design/tokens.css` (global, en `main.tsx`): variables `--my-*` sólo dentro de `[data-mycen-theme="universo|amanecer"]`
  y acento con `[data-mycen-accent="plasma|ion|nebulosa|aurora"]` (sin atributo = Plasma); `.my-sky` = cielo + estrellas
  (`public/design/stars-*.svg`, de `scripts/generate-starfield.mjs`). Unbounded en `src/design/fonts.css` (latin y latin-ext).
- `src/design/motion.css`: `.my-float(-1…6)`, `.my-spin`, `.my-pulse`, `.my-draw`, `.my-enter` / `.my-enter-item` (`--my-i`),
  todo dentro de `prefers-reduced-motion: no-preference`.
- `installLowFx()` marca `<html data-mycen-lowfx>` (reducir transparencia o ≤ 4 núcleos): el vidrio pasa a `--my-glass-solid`.
- Componentes en `@/design`: `GlassPanel`, `PrimaryAction`, `IconButton` (exige `label`), `Chip`, `StatusChip`, `Field`, `Sheet`
  (portal que copia tema y acento, foco atrapado, Escape). Sin textos propios: los traduce quien los usa.
- Huella (etapa 02): `src/lib/huella/` (copia exacta de `docs/design/huella.ts`, sin DOM; un test lo verifica) +
  `huellaSeed(profile)` = `id:huella_salt` (nunca el nombre). Componente `<Huella seed variant spin draw />` en `@/design`
  (decorativa, ids únicos por instancia; `draw` anima una máscara para no perder el punteado). Tests en `tests/unit/huella.test.ts`.
- Perfil V1 (etapa 03): `profiles.theme` suma `layout` (credencial|portada|editorial|bento|clasica), `mode` (universo|amanecer),
  `accent` (plasma|ion|nebulosa|aurora; después, 8 más), `huella_variant` y `cover`; columnas `huella_salt` (va con la versión publicada),
  `status_text` (≤ 60) y `available` (perfil vivo: `get_public_profile` los lee de la fila, sin volver a publicar). La base valida
  todo (`mycen_valid_profile_look`) y todavía acepta los valores viejos (dark/light/auto y #RRGGBB) hasta la etapa 06.
  `profileLook()` (`profile/lib/profileLook.ts`) interpreta lo viejo igual que `mycen_upgrade_theme` / `mycen_nearest_accent`
  (acento por tono). `ProfileView` arma las piezas y carga la estructura de `profile/layouts/` (un chunk por estructura);
  los módulos toman el tema por `lookVars` (--p-* → --my-*). Tamaños en `profile/lib/moduleSize.ts` (ver "Tamaños de módulos").
  Los objetos que se tocan no flotan (sólo la credencial); E2E en `profile-layouts.spec.ts`.
- Video y música (etapa 04): módulo `media` (`content.url` + `provider`/`kind` de referencia). `profile/lib/media.ts`
  (`inspectMediaUrl`/`parseMediaUrl`): lista cerrada (YouTube sin cookies, Vimeo, Spotify, SoundCloud, TikTok), links cortos
  rechazados, el iframe se arma con el id validado. Fachada `MediaModule` (chunk propio, huella del perfil por
  `ProfileHuellaContext`): nada de terceros hasta tocar "Reproducir" (lo verifica `media.spec.ts`). Bento: video destacado, música ancho. Los proveedores están en privacidad (12 idiomas).
- Último video (bio, `FEATURES.bioModules`): módulo `latest_video` (`content`: `url`, `channel_id` UC… o `handle` @…,
  `show_title`, `count` 1|3). Reglas puras en `profile/lib/latestVideo.ts` (link del canal, feed y respuesta; imports
  relativos porque también las usa la función Edge). `api/youtube-latest.ts` (`?channel=` o `?handle=`): con un @ lee la
  página del canal para saber el id, después el feed público; caché 30 min en la CDN, errores con códigos fijos. Sin volver
  a publicar. `LatestVideoModule` (chunk propio): fachada con la huella, sin miniaturas de ytimg, YouTube sin cookies al
  tocar; con error o sin videos no se muestra (en la vista previa, un aviso). Studio: `LatestVideoEditor` con "Probar".
  E2E en `latest-video.spec.ts` (mock en `support/mockYoutubeLatest.ts`), unitarios en `latestVideo.test.ts`.
- Formulario de contacto (etapa 05): módulo `contact_form` (`ContactFormModule`, chunk propio con sus textos en
  `profile/lib/contactFormI18n.ts`) → RPC `submit_profile_message` → `profile_messages` (RLS: el dueño lee, marca `read_at` y
  borra; nadie inserta directo). Sin email. Límites en la base: largos, ≤ 3 links, 5 por visitante/perfil/día (hash diario,
  sin IP), 200 por perfil/día; bots (trampa, < 3 s, agente) reciben "ok" sin guardar. Studio → Mensajes (`/studio/messages`)
  y `useUnreadMessages` (contador en la navegación, "Más" en el celular y el Inicio; servirá para el push nativo).
  `ProfileModuleContext` da a los módulos huella, handle y si es vista previa (en la vista previa no se envía).
- Colaboraciones (V1.1, `FEATURES.bioModules`): módulo `collab` (`CollabModule`, chunk propio, textos en
  `profile/lib/collabI18n.ts`; título, invitación, "Tarifas desde…" y texto del botón) → RPC `submit_profile_collab`
  (sólo con un `collab` publicado; mismos controles que el formulario y los límites cuentan juntos) → `profile_messages`
  con `kind 'collab'` y `details` (empresa, web https, formato de `COLLAB_DELIVERABLES` en `profile/lib/collab.ts`,
  presupuesto y fecha límite; la base valida con `mycen_valid_collab_details`). Studio → Mensajes filtra Todos /
  Mensajes / Colaboraciones y muestra los detalles. Migración `20261031000002_profile_collab_messages.sql`, tests en
  `tests/db/collab.test.sql` y `collab.spec.ts`.
- Suscribirse (módulos de bio, V1.1, `FEATURES.bioModules`): módulo `subscribe` (`SubscribeModule`, chunk propio, textos en
  `profile/lib/subscribeI18n.ts`; título, texto, nombre opcional si el dueño lo pide, botón y casilla de consentimiento
  obligatoria con el nombre del dueño — `displayName` en `ProfileModuleContext` — y link a privacidad) → RPC
  `subscribe_profile` → `profile_subscribers` (RLS: el dueño lee sin el hash y borra; nadie inserta directo). Email en
  minúsculas ≤ 254, único por perfil (repetido = "ok" sin revelar nada), 5 por visitante/perfil/día (hash diario, sin IP),
  500 por perfil/día, tope 50.000; bots reciben "ok" sin guardar. Mycen no le manda nada a la lista. Studio →
  Suscriptores (`/studio/subscribers`, en la navegación y en "Más"): buscar, borrar y "Exportar CSV"
  (`lib/subscribersCsv.ts`: escapado y fórmulas neutralizadas). Entra en exportar la cuenta; privacidad (12 idiomas).
  Migración `20261031000003_profile_subscribers.sql`, tests en `subscribers.test.sql`, `subscribersCsv.test.ts` y
  `subscribe.spec.ts`.
- Apoyame y Escuchá en (módulos de bio V1.1, `FEATURES.bioModules`): `support` = hasta 6 medios (Mercado Pago, PayPal,
  Ko-fi, Buy Me a Coffee y "otro link" con dominio validado y https; alias/CVU/CBU ≤ 60 y clave Pix ≤ 80 con "Copiar" y
  aviso `role="status"`), mensaje ≤ 140 y montos sugeridos como texto. Mycen no cobra ni procesa pagos (lo dice la tarjeta).
  `listen_on` = canción o disco, artista, portada (o la huella) y hasta 8 links, uno por plataforma (Spotify, Apple Music,
  YouTube Music, YouTube, Deezer, TIDAL, SoundCloud, Amazon Music; la plataforma se detecta por el dominio). Sólo links:
  ni reproductores ni íconos de terceros. Reglas puras en `profile/lib/support.ts` y `listenOn.ts` (la página vuelve a
  validar lo guardado), chunks propios `SupportModule`/`ListenOnModule` con textos en `supportListenI18n.ts` y CSS en
  `supportListen.css`; editores en `studio/components/supportListenEditors.tsx`. Tests en `support.test.ts`,
  `listenOn.test.ts` y `bio-support-listen.spec.ts` (5 estructuras × 2 temas con axe).
- Plantillas de Identity: `studio/lib/templates.ts` (puro: Músico/a, Creador/a, Profesional, Negocio local, Personal →
  estructura, acento y tipos de módulo en orden; textos en `templates` del diccionario de Studio). Los módulos se crean
  VACÍOS, OCULTOS y con `config.template` ("Completá esto"; `addTemplateModules` en `lib/applyTemplate.ts`): el ojo no los
  muestra vacíos, abre el editor; guardarlos completos en `ModuleEditor` les saca la marca y los pone visibles. Así nada
  inventado entra en la versión publicada. Nunca borra; no repite `SINGLETON_TYPES` ni apila pendientes. Studio → Módulos
  "Usar una plantilla" (`TemplatePicker`, estructura y acento opcionales) + aviso "Completá tus módulos"; el onboarding
  aplica la del propósito en el paso de contacto (sin repetir lo cargado). Tests en `templates.test.ts` y `templates.spec.ts`.
- Apariencia (etapa 06): `AppearancePage` = estructura (miniaturas con la huella real), tema, acento, huella (estilos +
  "Generar otra" → `huella_salt`, con "Volver a la anterior" hasta publicar), portada y perfil vivo
  (`status_text`, `available`). Portada única (`theme.cover`, `coverPhoto` en `profileLook.ts`): una foto para las 5
  estructuras, cada una a su manera — Credencial arriba de la tarjeta fundida con el vidrio, Portada la tapa, Editorial
  foto de revista después de la acción principal, Bento una baldosa grande arriba, Clásica la banda de arriba —; sin foto, la
  huella. La de antes (`profiles.cover_url`, Mi identidad) vale hasta cambiarla (al cambiar o sacar, se borra) y Mi
  identidad ya no la ofrece. Las miniaturas también la muestran. Guarda siempre los valores nuevos del tema; vista previa en vivo al costado (≥ 1280 px) o
  en la misma página. Las opciones viejas (esquinas, fondo, tarjetas, tipografía, contraste) ya no están en la interfaz.
  Miniaturas de las estructuras (`components/LayoutThumb.tsx`, CSS en `appearance.css`, medidas en `cqi`): con la foto,
  el nombre y los primeros módulos visibles (`thumbModules` en `lib/layoutPicker.ts`; sin módulos, un ejemplo) y la
  huella a la manera de cada una — Credencial gafete inclinado con la huella como holograma (brillo al pasar), Portada
  la huella gigante que respira y el nombre encima, Editorial nombre con serif y la huella como sello, Bento baldosas
  con la huella en una, Clásica foto con la huella como aro y botones apilados. Elegida = borde y brillo del acento +
  tilde; "Recomendada para vos" = `recommendedLayout(purpose)` (`PURPOSE_LAYOUT`, el mismo que usa el onboarding). La
  fila se desliza de costado en lo angosto, 3 + 2 desde 440 px y las 5 desde 760 px de ancho (container query). Tests en
  `layoutPicker.test.ts` y `layout-picker.spec.ts`.
- Onboarding (etapa 07a): `OnboardingWizard` en 7 pantallas — nombre, username, para qué (personal→credencial,
  creador→portada, profesional→editorial, negocio→bento; crea el perfil con un `contact_form` y `onboarding_step` 3), foto
  (se puede saltar), WhatsApp/Instagram (red social + acción principal; paso 4), el momento de la huella (Universo) y vista
  previa → "Publicar perfil" (paso 5 + `publishSpace`). Si se corta, sigue donde quedó. E2E en `onboarding.spec.ts`.
- Studio con el sistema de diseño (etapa 07b): `.st-root` (y los portales: barra móvil, pantalla completa) llevan
  `data-mycen-theme` según el celular (`useStudioTheme` / `useStudioSurface` en `studio/lib/useStudioTheme.ts`, fondo con
  `THEME_BG`); las `--st-*` de `studio.css` sólo traducen a `--my-*` (estados nuevos `--my-danger/ok/warn`). Barra móvil:
  Inicio, Editar, Mis Spaces, Compartir, Más (la vista previa pasó a "Más"). Mis Spaces explica qué es un Space con
  ejemplos y el link que tendría; un Space nuevo sigue por Apariencia. axe en los dos temas: `studio-theme.spec.ts`.
- Compartir y crecimiento (etapa 08): `/studio/everywhere` (`EverywherePage`, desde el Inicio, Compartir y "Perfil
  publicado"): copiar el link y pasos generales por plataforma en un solo archivo `src/i18n/app/share/everywhere.ts`
  (12 idiomas; cada plataforma copia su link con `?src=`). QR con huella (`HuellaQr`, sólo en Studio): blanco con
  `QR_COLORS`, corrección H, zona de silencio, usuario debajo; PNG y SVG. Imagen al compartir: `api/og/[slug].tsx`
  (cielo del tema, huella con `huellaToSvg`, nombre; fuentes en `public/fonts/og/`) y `api/og.ts` la pide con `?v=`
  (cambia con el aspecto). `profileLook.ts` usa imports relativos porque también lo usa esa función Edge.
  "Creá tu identidad": `/register?ref=<handle>&tipo=<propósito>` (`signupLink`, `src/lib/referral.ts`) → `user_metadata`
  → el onboarding preselecciona el tipo y llama a `record_referral` (tabla `referrals`: una por cuenta, sólo perfiles
  publicados de otra persona). "Tu semana" (`WeekCard`, `lib/weekly.ts`): visitas, acción principal, contactos y
  mensajes de 7 días y de dónde llegaron; la visita toma `?src=` o `utm_source`.
- Tareas que se repiten (etapa 09): `life_brain_items.recurrence` (`{ freq, interval?, weekdays?, monthday? }`, sólo
  tareas con fecha), `subtasks` (`[{ id, text, done }]`, ≤ 20 y ≤ 200 caracteres) y `next_occurrence_id`; la base valida
  (`life_valid_recurrence` / `life_valid_subtasks`). `lib/recurrence.ts`: `nextOccurrence` (fechas locales; mensual con
  el último día si no existe; atrasada → la primera desde hoy) y el selector (`repeatChoiceOf` / `recurrenceFor`). Al
  completar, `useTasks` crea la siguiente (hora, aviso y subtareas sin hacer) y la anota; al destildar, la borra si no se
  hizo. Ficha: `RepeatField` y `SubtasksField` (`TaskExtras.tsx`); lista con ícono y "3 de 5"; el calendario muestra las
  próximas repeticiones. E2E en `tasks.spec.ts`. Una sola siguiente: `occurrence_of` (en la siguiente, su origen) con
  índice único y trigger de dueña (`20261103000002_life_task_next_once.sql`); si llega 23505, `useTasks` usa la que
  existe. Tildar bloquea la tarea mientras se guarda (`useSavingTasks`, casillero deshabilitado). Tests en
  `life_task_next_once.test.sql` y `life-once.spec.ts`.
- Hábitos (etapa 10): `life_habits` suma `target_value` (null = sí/no), `unit`, `anchor` ("después de…"),
  `reminder_time`/`reminder_enabled`; `frequency` admite `{ type: 'times_per_week', times }`; `life_habit_logs.value`
  (con cantidad, el día se cumple con `value >= target_value`). Rachas que perdonan en `lib/habitStreak.ts` (un día
  programado perdido no corta, dos seguidos sí; por semana igual con semanas; hoy nunca cuenta como perdido).
  `useHabits`: `addToday` ("+1"), `setDayValue`, `weekCount`, `streakUnit`. UI: `QuantityButton` (anillo), `HabitMeta`,
  `HabitValueSheet` (`components/HabitControls.tsx`). Recordatorio por hábito: `useHabitReminders` (con Life OS abierto,
  una vez por día y hábito). E2E en `habits.spec.ts`.
  Recordatorios (hábitos y tareas) con varias pestañas: `lib/reminderLeader.ts` — avisa sólo la pestaña líder
  (`electLeader`: Web Locks o, sin ellos, alquiler en localStorage + `BroadcastChannel`); `reminderLoop` lee la base al
  abrir, al volver a la pestaña, con `remindersChanged()` (lo llaman `useTasks`/`useHabits` al cambiar algo) y cada
  5 min, y compara horas en el dispositivo cada 30 s. Hábitos: marca por hábito y día antes de avisar (`claimMark`),
  marcas de más de 7 días se borran; tareas: avisa quien logra marcar `reminded_at` (sólo si seguía vacío).
  Tests en `reminderLeader.test.ts` y `life-once.spec.ts`.
- "¿Por qué lo hago?": `why` (≤ 200, no en blanco; vacío = null) en `life_habits` y `life_goals` (migración
  `20261030000003_life_why.sql`, tests en `life_why.test.sql`). `components/Why.tsx`: `WhyField` (al crear/editar),
  `WhyQuote` (discreta en la tarjeta del hábito, la de la meta y su ficha, y en "Qué bueno verte de vuelta") y
  `LetGoDialog`: antes de desactivar o borrar un hábito, o borrar una meta, con frase → "Lo empezaste porque: …" con
  "Seguir intentando" / "Soltar igual" (sin frase, como siempre). E2E en `why-dump.spec.ts`.
- "Mi día" (etapa 11): `/life` (`LifePage`) es "Mi día": `MyDaySection` (`components/MyDay.tsx`) arriba con hasta 3
  prioridades (tareas o texto; una cuarta explica por qué son 3) y "Cerrar el día" (resaltado desde las 18 h). El cierre
  (`DayReviewSheet`) muestra primero lo logrado (hábitos, tareas hechas hoy y prioridades, con celebración breve), después lo
  que quedó (pasar a mañana, cambiar fecha o soltar; soltar una tarea que se repite salta a la próxima) y "¿Cómo te fue
  hoy?". Datos: `life_daily_reviews` (una por persona y fecha local; `useDailyReview`). Debajo siguen tareas de hoy,
  hábitos, la meta en foco y el mes. `LifeSheet` va en un portal (si no, quedaba bajo la barra). E2E en `my-day.spec.ts`.
  La tarjeta "Mi identidad" (`HubSection`, → Studio) va arriba de Mi día; se oculta o se muestra en Life OS → Ajustes
  ("Mi día", `useHomePrefs` en `lib/homePrefs.ts`, guardado en el dispositivo).
- Ánimo y revisión semanal (V1.1, `FEATURES.lifeReflection`, prendido): en el cierre del día 5 caritas (`MoodPicker`,
  botones con nombre y `aria-pressed`; un toque guarda, tocar otra vez borra) → `life_daily_reviews.mood` (1–5, null =
  no contestó). `lib/mood.ts`: Insights `moodHabits` (sólo si fue más alto) y `moodSpend` con ≥ 14 días con ánimo, ≥ 5 de
  cada lado y ½ punto de diferencia; textos en condicional, sin causas. "Tu mes" suma "Cómo te sentiste" si hay datos.
  "Tu semana en 5 minutos" (`components/WeeklyReview.tsx`): tarjeta en Mi día el último día de la semana (`week_start`;
  "Ahora no" la guarda en el dispositivo) y en Insights → "Tus semanas" (revisar cuando quieras + semanas anteriores).
  3 pasos: lo que salió bien (tareas, hábitos y ánimo reales + texto), qué soltar (atrasadas: semana que viene, fecha o
  soltar) y hasta 3 focos (texto o tarea con fecha al empezar la semana) → `life_weekly_reviews` (una por semana; `wins`/
  `let_go` ≤ 500, `next_focus` como las prioridades). Migración `20261030000002_life_reflection.sql`, tests en
  `life_reflection.test.sql`, `reflection.test.ts` y `reflection.spec.ts`.
- Life OS con el sistema de diseño y tono sin culpa (etapa 12): `LifeShell` pone `data-mycen-theme` en `<html>` según el
  celular (también lo heredan las hojas en portal) y `MotionConfig reducedMotion="user"`. Los tokens de
  `life/design-system/tokens.ts` apuntan a `--my-*` y a `life.css` (`--life-money|goals|habits|brain` por tema y
  `--life-ink`); `tint(color, %)` para transparencias (sirve con variables) e `ink(color)` para los colores que elige la
  persona (hábito, meta, categoría): se mezclan con el texto del tema para leerse en los dos. Texto con acento:
  `colors.accent.ink`. Nada de hex sueltos en Life OS. Contraste en `tests/unit/lifeTokens.test.ts`, axe en
  `life-theme.spec.ts`. Momentos amables (`lib/kindMoments.ts`, `components/KindMoments.tsx`): "Qué bueno verte de
  vuelta" tras 3 días o más sin entrar (un solo hábito sugerido, sin rachas en Mi día ese día), "nuevos comienzos" el
  primer día de la semana (`week_start`) y el 1 del mes (una vez por fecha), "Este mes…" en Hábitos (sólo se compara con
  uno mismo y sólo si fue mejor). Logros = avisos de progreso real ("Tu progreso"). Al completar: `celebrate()`
  (vibración de 15 ms) + `.life-pop` (sin "reducir movimiento"). Anillos: `MiniProgressRing` (hoy y semana).
- Marca (etapa 13): hero de la landing con el cielo de Universo (la huella grande que giraba detrás se sacó el 02/12/2026);
  `StructuresSection` (las 5 estructuras × 2 temas) y "Mi día" en `LifeOSSection` son imágenes WebP de ejemplo en
  `public/landing/`, generadas con `npx playwright test --config scripts/landing-shots/playwright.config.ts` (la app
  servida como mycen.id; no corre en CI). `brand.spec.ts` (mismo config) genera el SVG maestro del ícono
  (`design/app-icon/mycen-app-icon.svg`), favicon (svg/ico/png), apple-touch, íconos del manifest y
  `public/email/huella.png`. `theme-color` según el tema del celular. Mails en paleta Amanecer con la huella en PNG
  (`scripts/build-email-templates.mjs`). Rendimiento de la landing: esqueleto del hero en `index.html`
  (`scripts/heroShell.ts`, textos de los diccionarios al compilar; `CinematicHero` lo saca al montar), secciones que se
  montan de a una (`LandingPage`, `shown`; los efectos de `useLandingMotion` se enganchan al final), framer-motion sólo
  si hay testimonios, `Geist Fallback` con `size-adjust` para no saltar al cargar la fuente. Lighthouse celular: 74
  (antes 42); llegar a 85 pide pre-render o sacar Supabase del arranque (V1.1).
- Métricas propias (etapa 14): `product_events` (RLS sin políticas) ← `track_product_event(event, props)` (lista cerrada
  de 13 eventos, props planas con claves conocidas y textos ≤ 64, sin contenido; 300 por cuenta y hora, sin sesión sólo
  `signup_started`). En la app: `trackEvent` / `trackOncePerSession` (`src/lib/productEvents.ts`, en segundo plano, si
  falla se ignora). Panel `/super-admin/producto` (`ProductTab`) con `admin_product_metrics(days)`: mediana hasta
  publicar, % publicadas, retención de Life OS por cohorte semanal (día 1, días 7–13, días 30–36), hábito 4+ días por
  semana, tasa de regreso y registros por referido. Privacidad: "Uso de la app" (12 idiomas). E2E en `metrics.spec.ts`.
- Métricas de Life OS (`20261111000001_life_os_metrics`): la lista de eventos vive en la tabla `product_event_types`
  (FK desde `product_events`); para sumar uno: `insert into product_event_types … on conflict do nothing` (no redefinir
  `track_product_event`). Eventos: `goal_created`, `item_linked_to_goal {tipo}` (`trackGoalLink` en las hojas, sólo si la
  meta es nueva para el ítem), `capture_used {tipo: quick|voice|dump, dest, count?}` (`trackCapture` en `CaptureButton`),
  `weekly_review_done` (primera vez que se termina la semana), `reminder_shown`/`reminder_opened {kind, channel: app|push}`.
  Sus props se validan con valores fijos (`mycen_valid_event_shape`). Escala (`20261203000001_scale_reminders.sql`,
  tests en `scale_reminders.test.sql`): `life_claim_due_reminders` entrega de a tandas (≤ 300 tareas y 300 hábitos por
  llamada, ≤ 20 de cada uno por cuenta) y `life-reminders` pide tandas hasta vaciar (40 s), lee los dispositivos de a 1000
  y manda de a 50; hasta 10 dispositivos por cuenta (`life_push_subscribe`). Los push mostrados los registra la Edge Function
  `life-reminders` (service role, uno por recordatorio entregado); al tocar un aviso la URL lleva `?aviso=<kind>.<channel>`
  y `useReminderOpened` (`lib/reminderOpen.ts`, en LifeShell) lo registra y lo saca. El panel suma integración con metas,
  captura por tipo y destino, revisiones, tasa de apertura por canal y mediana hasta el primer valor (del registro al
  primer `life_priorities_set`, `habit_logged` o `task_completed`, calculado en la RPC). E2E en `life-metrics.spec.ts`.
- Constancia de hábitos (Metas, Insights, Replay): `habitConsistency` (`lib/habitStreak.ts`), la misma regla que Hábitos:
  días programados, o "X veces por semana" por semana (hasta X; la semana en curso sólo suma lo hecho), y con cantidad sólo
  los días que llegaron a la meta (`isDone`).
- "Agregar a inicio" (después de la etapa 15): `InstallAppButton` (`src/components/ui/`) en el encabezado de Mi día y del
  Inicio de Studio, textos en `src/i18n/app/install.ts` (12 idiomas). Con la ventana del navegador (Chrome, Edge,
  Android) instala directo; en iPhone/iPad o Android sin esa ventana muestra los pasos; instalada, no aparece
  (`useInstallPWA`, `installMode`). E2E en `install.spec.ts`; `visual.spec.ts` la marca como instalada.
- Inicio de Studio con el perfil arriba (después de la etapa 15): tarjeta `.st-profile-hero` en `OverviewPage` (foto o
  huella, nombre, descriptor y dirección sobre la huella del perfil, con su acento), "Abrir perfil" (si está publicado) y
  "Editar identidad"; debajo siguen estado, link, Tu semana y pendientes.
- Seguridad (auditoría V1, `docs/seguridad/auditoria-v1.md`): `super_admins` y `site_config` sólo para admins (sin
  escritura desde la app), fotos sin listado público (cada cuenta lista su carpeta), CSP mínima en `vercel.json`.
  `access_requests`: el formulario se retiró (`/solicitar-acceso` → `/register`) y nadie inserta desde la app
  (`20261202000001`); leer y resolver las que hay, sólo admins.
  Migraciones `20261023000001_security_hardening.sql` y `20261023000002_access_requests_admin.sql`, tests en
  `tests/db/security.test.sql`.
  Auditoría total (antes del freeze): metas sólo propias en Life OS (trigger `life_check_goal_owner`,
  `20261026000001_life_goal_owner.sql`), aviso de "sin conexión" en 12 idiomas (`src/i18n/app/offline.ts`) y recorrido de
  todas las pantallas en `smoke-routes.spec.ts` (sin errores, sin pantalla de error, sin scroll de costado).
- Landing: las tarjetas de Business dicen "Próximamente" y no llevan a ningún lado (Business no está abierto en la V1).
- Interruptor de Business: `mycen_site_flags` (nadie lee la tabla) ← `get_site_flags()` (anónima) y
  `admin_set_site_flag` (sólo super-admins; Super-admin → Landing, `BusinessSwitch`). `src/lib/siteFlags.ts`
  (`useSiteFlags`, lo último visto queda en el dispositivo; sin respuesta, apagado). Apagado (de entrada): la landing no
  muestra la sección de Business, Precios (sección y links del menú y del pie), el satélite "Negocios" ni la pregunta de
  cancelar el plan; la de "¿Puedo usar Mycen para mi negocio?" responde con `faq.businessSoon` y el cierre usa
  `cta.subtitlePersonal`. La app no cambia (quien ya tiene un negocio lo sigue usando). Migración
  `20261104000001_site_flags.sql`, tests en `site_flags.test.sql` y `business-switch.spec.ts`.
- Acentos (después de la etapa 15): 12 (`MYCEN_ACCENTS` en `design/themes.ts` = `tokens.css`, un test compara): los 4
  originales + sol, rosa, lima y los sobrios luna, mono, grafito, pizarra y arena. La base valida los nombres
  (`20261024000001_v1_more_accents.sql`); la conversión de colores viejos sigue eligiendo entre los 4 originales.
- "Elegí tu nombre" (registro más rápido): `ClaimName` (`src/components/claim/`, textos en `src/i18n/app/claim.ts`, 12
  idiomas) = campo `mycen.id/<nombre>` que consulta `check_username` por `publicRpc` (sin Supabase) y ofrece alternativas
  libres (`claimSuggestions`). Está arriba de la landing (`CinematicHero`), en el cierre (`FinalCTA`), en un perfil que
  no existe si el nombre está libre (`FreeName`, chunk propio; reservado o con dueño = el aviso de siempre) y en el pie
  del perfil ("Creá tu identidad" lo abre; conserva ref y tipo). Lleva a `/register?u=&desde=hero|cierre|perfil|pie`
  (`src/lib/claim.ts`); el registro (email o Google/Apple, `PendingSignup`) guarda `claimed_username`/`claim_from` en la
  cuenta y el onboarding salta el paso de la dirección si sigue libre (si no, lo muestra). `signup_started` y
  `signup_completed` llevan `channel` = el lugar; el panel → Producto lo muestra en "Desde dónde se registran"
  (`admin_signup_sources`, migración `20261113000001_signup_sources.sql`, tests en `signup_sources.test.sql`). Reglas del username sin dependencias en `src/lib/username.ts`.
  No reserva: el nombre es de la persona al crear su perfil. E2E en `claim.spec.ts`.
- Fotos en los módulos (auditoría): una foto suelta (`ImageModule`) muy alta se recorta a 4:5 y una chica (< 320 px) no se
  agranda; una que ya no carga no deja ícono roto (`SafeImage` con `onFail`: la foto suelta y la de un texto se ocultan,
  la galería saca la miniatura, la portada de video/música vuelve a la huella). Texto con foto = `.mp-card-media` (la foto
  llega a los bordes en las 5 estructuras). Visor de la galería con flechas táctiles, contador y página quieta. Studio
  marca la foto guardada que ya no carga (`StudioThumb`, `imageBroken`). Una HEIC que el navegador no convirtió no se
  sube. Pruebas con fotos reales: `tests/e2e/support/testImages.ts` (PNG de cualquier tamaño, transparente o rota),
  `imageStress.ts` y `images.spec.ts`; el mock sirve imágenes de verdad para el almacenamiento y `cdn.example.com`.
- Links en los módulos (auditoría): una sola regla en `profile/lib/safeUrl.ts` valida en Studio y dibuja en la página.
  `cleanLinkInput` saca comillas, `<…>`, el punto o coma final y lo pegado encima del "https://"; arregla "https//".
  `safeHref` acepta un dominio suelto (también con letras de otros idiomas, puerto, `?` o `#`) y un email suelto
  (→ `mailto:`), y rechaza lo que no abriría nada o engaña: dominio sin punto o con espacios, `usuario@sitio`,
  `localhost`, `mailto:`/`tel:` vacíos. `withWebScheme` sirve para video y música (`youtube.com/watch…` sin https,
  también music.youtube.com). WhatsApp necesita el código de país (`whatsappNeedsCountry`: con `+`/`00` o un link
  wa.me alcanza con 8 dígitos; sin eso, 11): Contacto, Red social → WhatsApp y el onboarding lo piden con
  `badWhatsapp`; el teléfono con `badPhone`. Red social: un link pegado en "Usuario" se usa tal cual y un usuario con
  espacios se rechaza (`socialUrl`). Al salir de un campo de link (`urlOnBlur`), un email pasa a `mailto:`. Tests en
  `safeUrl.test.ts`, `urlInput.test.ts` y `modules-create.spec.ts` (cada tipo de módulo creado desde Studio con links
  pegados como vienen, publicado y con cada botón llevando al lugar correcto).
- Supabase → Advisors (auditoría de lanzamiento, `20261114000001_advisor_hardening.sql`, tests en
  `advisor_hardening.test.sql`): las vistas `view_*` de Business pasan a `security_invoker` y sin lectura anónima; toda
  función propia lleva `set search_path = public, extensions, pg_temp`; triggers sin EXECUTE para nadie y `admin_*` sólo
  para `authenticated` (Supabase da EXECUTE a `anon` por defecto: una función del panel nueva necesita
  `revoke … from public, anon`); buckets públicos de Business sin listado (`business_media_owner_select`); las políticas
  usan `(select auth.uid())` (se calcula una vez por consulta). Política nueva: escribirla ya con `(select auth.uid())`.
  Lo que queda en el panel de Supabase: "Leaked password protection" (Auth → Providers → Email) y `pg_trgm` en public.
- Movimiento del perfil: las entradas arrancan con opacidad 0,01 (no 0): Chrome no cuenta como visible (LCP) un
  elemento en 0 hasta que termina la animación (con 0, el LCP real del perfil era 2,3 s; con 0,01, 0,6 s).
- "Poné tu Mycen en todos lados": sólo botones de copiar (general y uno por plataforma con `?src=`), sin pasos por app.
- Verificación de cuenta (antes V1.1, sumada antes del freeze): Studio → Ajustes → "Verificación" (`useVerification`,
  RPC `request_verification`: mensaje 10–1000, link https opcional, uno pendiente por vez, 3 cada 30 días) →
  `verification_requests` (el dueño lee el suyo) → `/super-admin/verificaciones` (`admin_list_verifications`,
  `admin_resolve_verification`, `admin_set_verified`). `identities.verified_at` sólo lo cambian esas RPC (trigger) y
  `get_public_profile` devuelve `verified` para todos los Spaces: tilde `.mp-verified` junto al nombre en las 5
  estructuras (también en la vista previa de Studio). Migración `20261025000001_v1_verification.sql`, tests en
  `tests/db/verification.test.sql` y `verification.spec.ts`. Privacidad actualizada (12 idiomas).
- Errores de contraseña de Supabase (`code: weak_password`, reglas o contraseña filtrada) muestran `weakPassword`.
- Áreas táctiles de 44 px (auditoría v2, #22): `src/design/touch.css` da a cada botón/link/control de Life OS
  (`html[data-mycen-theme]`), Studio (`.st-root` y portales), el perfil (`.mp-root`) y `.my-tap-root` (acceso, legales,
  super-admin) un `::after` transparente de ≥ 44 px (detrás del contenido, `isolation`) sin cambiar el dibujo; los links
  dentro de un párrafo quedan afuera. Si hay vecinos pegados o un contenedor con scroll, agrandar de verdad (filas de
  44 px). `touch-targets.spec.ts` mide a 390 px y prueba el toque en los bordes (excepciones: links en texto,
  deshabilitados y `data-touch-dense`, hoy sólo los 7 puntos de la semana de Hábitos).
- Pantalla de carga: `scripts/bootSplash.ts` (plugin de Vite) pone en `index.html` la huella de la marca (semilla "mycen")
  centrada y girando sobre el fondo del tema del celular (quieta con "reducir movimiento"; en "/" no, la landing tiene su
  esqueleto). `src/lib/bootSplash.ts`: la app la saca al dibujar la primera pantalla (`BootSplashDone` en `App.tsx`) y la
  muestra mientras baja otra ruta (`RouteLoading`); por las dudas se va sola a los 12 s. iPhone instalado: `body` lleva
  `padding-top: env(safe-area-inset-top)` y lo fijo arriba (barras, cajones) usa `top`/`padding` con ese valor.
- Celular (teclado, ancho y gestos): `installViewportVars` (`src/lib/viewportVars.ts`, en `main.tsx`) anota `--kb`
  (alto del teclado) y `--vvh` (alto visible) con `visualViewport`; `LifeSheet`, `.my-sheet-backdrop`, `.st-overlay` y
  `.st-dialog-wrap` se apoyan arriba del teclado y nunca son más altos que lo visible; su contenido sólo se mueve para
  arriba y abajo. Nada de `autoFocus` en hojas: `ref={focusOnMount}` (enfoca sin mover la pantalla). Fechas y horas de Mycen van
  en `PickerWrap` (`components/ui/PickerWrap.tsx`; `TextField` de Studio y `Field` del sistema de diseño lo hacen solos):
  sin dibujo nativo (en iPhone no se achicaban y se pisaban) y con ícono de calendario/reloj (vacías, si no, quedaban en
  blanco); sólo dentro de `.my-picker`, Business sigue nativo. Brain cambia de vista deslizando de costado
  (`hooks/useSwipeNav.ts`: gesto claramente horizontal, no sobre campos ni zonas con scroll de costado; RTL invertido).
  La landing en el celular muestra idioma y cuenta (sin menú hamburguesa). Con una hoja o diálogo abierto lo de atrás
  queda quieto: `useScrollLock` (`src/lib/scrollLock.ts`, cuenta hojas abiertas) bloquea `<body>` y cada
  `[data-scroll-root]` (Life OS y Studio scrollean su marco, no la página); fondos con `touch-action: none`, hojas con
  `pan-y pinch-zoom` y `overscroll-behavior: none` (no se arrastran ni rebotan). Grillas en hojas con `minmax(0, 1fr)`
  o `auto-fill` (nada de `repeat(N, 1fr)` con mínimos que no entran en 320 px). E2E en `swipe-sheets.spec.ts`.
  En Studio `.st-row` y `.st-topbar` bajan a otra línea lo que no entra y `.st-btn` parte su texto antes de salirse.
  Auditoría de diseño permanente: `layout-audit.spec.ts` (detector en `support/layoutAudit.ts`) recorre a 320 px todas
  las pantallas (español y ruso), el perfil con todos los módulos (5 estructuras × 2 temas) y cada editor de módulo:
  nada se sale de la pantalla ni de su recuadro, nada queda cortado y los controles no se pisan.
- Cuenta sin confirmar (02/12/2026): el registro con email lleva a `/login?message=check_email` (el email en
  sessionStorage, `src/lib/pendingConfirm.ts`, nunca en la URL) y `LoginForm` muestra "Confirmá tu cuenta" fijo
  (`ConfirmNotice`, `role="status"`, no un error) con "Reenviar el mail" (`auth.resend` tipo signup, con CAPTCHA si está
  prendido). Entrar antes de confirmar (`isNotConfirmed`) muestra el mismo aviso en vez del error. E2E en `auth.spec.ts`.
  Sin sesión tras `signUp` = cuenta creada y mail enviado aunque `user` venga vacío (GoTrue devuelve el usuario sin
  envolver y supabase-js 2.106 lo descarta; antes salía "No pudimos crear tu cuenta", errores "signup without user").
- Pantallas de acceso (login, registro, recuperar, cambiar contraseña, aceptar términos): `AuthBrand` (huella de la
  marca de `src/lib/brandMark.ts`, la misma de la pantalla de carga, y "mycen.id" debajo); sin link al panel del equipo.
- Panel del equipo (auditoría del panel): menú en dos grupos — Mycen (Resumen, Personas, Denuncias, Verificaciones,
  Errores, Producto, Actividad del equipo, Landing, Testimonios) y Business (plegable; abierto si Business está prendido)
  —, contadores de pendientes (`admin_pending_counts`), huella de la marca y, en el celular, barra de abajo (Resumen,
  Personas, Denuncias, Errores, Más) sin hamburguesa. Resumen (`HomeTab`, `admin_overview`): cuentas, publicados, Life OS
  activo, verificadas/suspendidos, "Para revisar" con links y barras de 30 días; el resumen viejo de Business va debajo
  sólo con Business prendido. Personas (`PeopleTab`, `?q=`/`?id=`): `admin_search_accounts` (email, usuario o nombre;
  comodines como texto) y `admin_account_detail` (Spaces con denuncias/mensajes/suscriptores, verificar, suspender con
  motivo, Life OS sólo en cantidades). Actividad (`ActivityTab`): triggers `mycen_audit` anotan solos en
  `admin_audit_log` (nadie lee la tabla; `admin_list_audit`) cada suspensión, verificación, denuncia o pedido resuelto,
  error y interruptor que cambia un super-admin. Migración `20261105000001_admin_console.sql`, tests en
  `admin_console.test.sql` y `admin-console.spec.ts`; textos en `src/i18n/app/admin/` (12 idiomas).
- Estado del sistema (auditoría del panel, PR 1): `/super-admin/estado` (`EstadoTab`, 2.º del menú de Mycen y en la
  barra del celular en lugar de Personas). Semáforo general y una fila por chequeo con umbrales puros en
  `super-admin/lib/systemStatus.ts` (`evaluate`, tests en `systemStatus.test.ts`): base y versión (`/api/health`, que
  ahora devuelve `release`), perfil público (`get_public_profile` del perfil de prueba), y con `?deep=1` + sesión de
  super-admin (lo comprueba con `admin_pending_counts`) la vista previa con el agente de WhatsApp, su imagen, el sitemap,
  "Último video", las portadas y el calendario, todo desde el servidor. De la base: `admin_system_status()` (tamaño,
  conexiones, tablas, archivos por bucket, `pg_cron` sin el comando, `pg_net`, `pg_stat_statements` normalizado, errores
  por día y nuevos, registros, push, direcciones del sitemap; las consultas lentas sólo de los roles de la app,
  `20261118000001_status_app_queries.sql`) y `admin_security_selfcheck()` (reglas a–j de
  `20261114000001_advisor_hardening` vivas: RLS, search_path, EXECUTE de anon en `admin_*`/`mycen_*` definer y
  triggers, vistas, buckets listables, `auth.uid()` sin select, extensiones en public, lectura "true"). Ajustes
  (perfil de prueba, backup revisado, límites del plan; Pro por defecto) en `mycen_admin_settings` con
  `admin_set_status_setting` (queda en la actividad). Se revisa sola cada minuto con la pestaña visible. Migración
  `20261115000001_admin_system_status.sql` (también la serie de `admin_overview` en una pasada + índices por fecha),
  tests en `admin_status.test.sql`, `health.test.ts` y `admin-status.spec.ts`.
  Más chequeos antes de abrir (`20261212000001_status_more_checks.sql`, tests en `status_more_checks.test.sql`): filas
  en 5 grupos (`GROUPS`/`ROW_GROUP`: Web, Seguridad de la web, Tareas automáticas, Uso y moderación, Base y archivos),
  cada una con "Qué hacer" en amarillo/rojo (`status.more` del diccionario). `?deep=1` suma, en paralelo y con tope:
  páginas principales (`KEY_PAGES`), cabeceras de "/" (HSTS ≥ 1 año con includeSubDomains y preload, CSP con
  `script-src 'self'` sin `'unsafe-inline'`, nosniff: `headerProblems`), robots/security.txt (aviso 30 días antes de
  `Expires`)/manifest/favicon, hasta 10 partes del sitemap (`pickSitemapParts`), `/api/profile` con caché de la CDN y
  Supabase Auth (`/auth/v1/health` y `/settings`: confirmar el mail, registros, Google). El `/api/health` sin `deep` no
  cambió. De la base: cada tarea de pg_cron esperada (`EXPECTED_JOBS`), fotos del panel (`admin_snapshot_info`, > 2 h),
  última llamada de las tareas de GitHub (`mycen_cron_runs`, la anotan `cron_alert_digest`/`cron_recent_links`; > 6 h),
  denuncias abiertas > 24 h y consultas lentas sólo de la gente (`slow_panel` aparte = `isPanelQuery`). Vista previa:
  amarillo desde 3 s (arranque en frío), rojo desde 8. Tareas, fotos, GitHub, denuncias y security.txt no pasan de amarillo.
- Crecimiento (panel del equipo, después del Estado): `/super-admin/crecimiento` (`CrecimientoTab`, 3.º del menú de
  Mycen). "Usé Mycen hoy": `useMarkActive` (`src/lib/activity.ts`, en `LifeShell` y `StudioShell`) llama una vez por
  día UTC y zona a `mycen_mark_active(area, platform, lang, tz)` → `user_activity_days` (una fila por persona y día;
  plataforma web|pwa|ios|android, idioma de la app, zona horaria del dispositivo; nunca IP ni contenido; nadie lee la
  tabla; la migración la llena hacia atrás con fechas reales de eventos, Brain, hábitos, movimientos, diario y cierres).
  RPC: `admin_growth_overview(días)` (DAU/WAU/MAU, stickiness, serie diaria y mensual, crecimiento contra el período
  anterior, ciclo de vida de la semana, plataforma/idioma/región/ciudad, Life OS vs Studio, visitas a perfiles),
  `admin_growth_retention()` (12 cohortes semanales × 12 semanas, las que no pasaron = null),
  `admin_growth_funnel(días)` (registro → onboarding → publicó → compartió → primera visita → primer mensaje, "volvió"
  aparte; referidos y factor K; fuentes de visitas y de registro) y `admin_growth_adoption(días)` (módulos,
  estructuras y tema de los perfiles publicados, partes de Life OS, perfiles más visitados). Cuentas puras en
  `super-admin/lib/growth.ts` (`change`/`pct` sin base = null, `funnelRows` marca la caída más grande, `toCsv`); cada
  tabla se exporta a CSV. Privacidad ("Uso de la app", 12 idiomas). Migración `20261116000001_admin_growth.sql`, tests
  en `admin_growth.test.sql`, `growth.test.ts` y `admin-growth.spec.ts`.
- Blindaje de lanzamiento (auditorías del 31/10/2026, `20261117000001_launch_hardening.sql`, tests en
  `launch_hardening.test.sql`): el portal de clientes de Business no entrega códigos (ingreso cerrado hasta mandarlos
  por mail), archivos de Business sólo los cambia quien los subió y sin listado, `country_configs`/`date_dimension` con
  RLS, el plan/suscripción/prueba de un negocio lo cambia sólo el equipo o el servidor (`restaurants_plan_guard`),
  índice `app_error_hits (hash, day)`. App: `publicRpc` corta a los 12 s y `api/og.ts` a los 3,5 s; `/sitemap.xml`
  responde 503 sin caché si la base falla; `robots.txt` deja pasar `/api/og/` (imagen al compartir en X y LinkedIn);
  más previsualizadores en `vercel.json` (KakaoTalk, Naver, Yandex, Baidu, LINE, Viber, Snapchat, Bluesky, Mastodon…);
  el service worker no toca `/api/`, `/cal/` ni el sitemap y borra lo de deploys viejos (`/sw.js` sin caché); Studio
  espera el guardado en curso antes de publicar y Ajustes actualiza la revisión del autosave; quien dejó el onboarding
  a medias vuelve a Studio al entrar; la cola sin conexión reintenta al volver a la app y cada minuto; exportar pagina
  con orden fijo.
- Salida web mundial (auditoría del 20/11/2026, `20261123000001_web_launch_hardening.sql`, tests en
  `web_launch_hardening.test.sql`): Mycen Business **cerrado también en la base** (tablas de negocio sin acceso anónimo ni
  políticas "para todos", funciones de Business sin EXECUTE para anónimos, carpetas de Business sin subidas salvo el
  equipo; reabrirlo pide una migración nueva). Usernames con marcas o bancos reservados (`mycen_username_impersonates` =
  `IMPERSONATION_FRAGMENTS` de `src/lib/reservedUsernames.ts`, un test compara). El tilde de verificado vuelve a revisión
  si cambia el nombre o el username del principal, o si un Space se llama distinto (`mycen_verification_follows_name`).
  Un perfil suspendido no se borra (salvo con la cuenta: su username queda reservado) y la cuenta no crea perfiles.
  Tope diario por IP en las RPC públicas que escriben con el gancho previo de PostgREST (`mycen_pre_request`,
  `mycen_rate_limit_for`, IP de `cf-connecting-ip` como hash en `mycen_rate_hits`, 2 días; responde 429; si algo falla
  deja pasar). Sitemap sin Spaces de menos de 7 días. Perfil público desde la CDN: `api/profile.ts` (`?h=` y nada más,
  `CDN-Cache-Control` 30 s + 10 min de copia, errores sin caché); `profileApi` y el pedido temprano de index.html la
  usan sin sesión y vuelven a la RPC si falla (tests en `profileCache.test.ts`). Fotos siempre vueltas a dibujar
  (`optimizeImage` con `strict`: sin EXIF/GPS; si no se puede leer, no se sube). Borrar la cuenta borra todas las fotos
  y PDF (`removeAccountFiles`, `src/lib/accountFiles.ts`) y el equipo puede borrarlos de una cuenta suspendida desde
  Personas (`admin_log_media_purge` queda en la actividad). Links de los perfiles con `rel="… nofollow ugc"`. Podcast y
  portadas validan cada redirección antes de seguirla (`src/lib/checkedFetch.ts`). Copia diaria de fotos y PDF a
  Cloudflare R2 (`.github/workflows/storage-backup.yml`, pasos en `docs/lanzamiento/copia-archivos.md`) y prueba de carga
  con k6 (`scripts/load/profile-load.js`, `docs/lanzamiento/prueba-de-carga.md`). Android sin copia de seguridad
  (`allowBackup="false"`).
- Interruptores de emergencia, 2FA y CSAM (PR C, `20261124000001_emergency_switches_mfa_csam.sql`, tests en
  `emergency_mfa_csam.test.sql` y `emergency-mfa.spec.ts`): `mycen_site_flags` suma `signups`, `messages` (contacto y
  colaboraciones), `subscriptions` y `polls`, prendidos salvo que el equipo los pause en Super-admin → Estado
  (`EmergencySwitches`). La base los frena: `mycen_pre_request` responde 503 `FEATURE_PAUSED` (`mycen_rpc_flag`) y un
  trigger en `auth.users` frena las cuentas nuevas; la app lo explica (`blockedWrite` en `profileApi`, `signupsPaused`,
  `/login?error=paused`). `mycen_is_admin()` exige una sesión **aal2** (verificación en dos pasos TOTP;
  `mycen_session_aal`, escape `mycen_security_settings.admin_mfa = 'off'` sólo por SQL): el panel pasa por
  `AdminMfaGate` (activar o escribir el código, `modules/auth/components/Mfa.tsx`); para el resto es opcional
  (`MfaSettingsCard` en Studio → Ajustes y Life OS → Ajustes; `MfaGateLoader` pide el código en las pantallas privadas,
  nunca en las públicas). `tests/db/run.sh` corre con `request.jwt.claims` aal2. Web con PKCE (`flowType: 'pkce'`,
  `detectSessionInUrl: false`): `AuthCallback` canjea `code` (con `redirectType` de recuperar), `token_hash` de los
  mails (`verifyOtp`; las plantillas usan `{{ .SiteURL }}/auth/callback?token_hash=…&type=…`) y los tokens en el # de
  mails viejos. Abuso sexual infantil: Denuncias → "Abuso sexual infantil" (`admin_csam_action`: suspende, cierra
  denuncias y pone `mycen_legal_holds`; con retención nadie borra la cuenta ni sus fotos y PDF, política restrictiva en
  `storage.objects`), Personas muestra la retención y "Levantar la retención"; procedimiento en `docs/seguridad/csam.md`.
  Texto alternativo: galería (`items[].alt`, nombre del botón y del visor) y foto de un texto (`content.image_alt`).
- Auditoría de seguridad, arreglos 1–3 (`20261129000001_security_audit_fixes_1.sql`, tests en
  `security_audit_fixes_1.test.sql` y `emergency-mfa.spec.ts`): las funciones que usan las políticas de Storage viven en
  el esquema `mycen_private` (no expuesto por la API; `public.mycen_has_legal_hold`/`mycen_folder_on_hold` sin EXECUTE
  para nadie de la app). Cuentas con un Space suspendido o con retención no suben ni cambian archivos (políticas
  restrictivas `mycen_blocked_owner_*`). Con retención, Personas → "Pasar archivos a evidencia privada" llama a la Edge
  Function `quarantine-held-files` (verifica con `admin_get_legal_hold` y la sesión del super-admin; copia a
  `mycen-evidence/<bucket>/<ruta>` con service role y borra el original; de a 300, `more`; bitácora
  `evidence_quarantined`). Dos pasos exigido por la base: con un factor verificado (`auth.mfa_factors`) y sesión aal1,
  `mycen_pre_request` responde `MFA_REQUIRED` salvo en las RPC públicas (`mycen_mfa_pending_rpc_allowed`: una RPC
  pública nueva se suma ahí) y las políticas `mycen_mfa_storage_*` frenan los archivos; `MfaGate` recarga al
  verificar.
- Auditoría de seguridad, hallazgos medios restantes (`20261130000001_security_audit_fixes_2.sql`, tests en
  `security_audit_fixes_2.test.sql`, `signOutDevice.test.ts` y `journal.spec.ts`): Business sin lectura cruzada (ver
  `restaurants`); el tilde vuelve a revisión también al borrar o cambiar el principal o sumar un Space con dirección
  propia (`mycen_verification_on_delete`); restaurar lo ya publicado no crea versión y cada Space guarda 50
  (`mycen_prune_versions`); `get_public_profile` arma hasta 24 tarjetas por módulo de proyectos, sólo en los primeros 12 y
  livianas (título y resumen); el tope de 100 módulos vale al recuperar uno (`mycen_limit_modules_update`). Cerrar
  sesión siempre olvida la sesión del dispositivo (`src/lib/signOutDevice.ts`: si el servidor no contesta, borra las
  claves y recarga; todo `signOut` pasa por ahí). Con el bloqueo del diario, "Descargar todo (JSON)" de Life OS pide
  el PIN y la descarga de Studio lo deja afuera y lo explica.
- Tope de espacio por cuenta (escala, auditoría N12, `20261204000001_storage_quota.sql`, tests en
  `storage_quota.test.sql` y `performance.spec.ts`): hasta 1 GB y 3000 archivos entre `profile-media` y `profile-files`
  (`mycen_private.storage_quota()`; política restrictiva `mycen_storage_quota_insert` que cuenta lo que la carpeta ya
  tiene, así que pasa como mucho un archivo de más). `uploadMedia`/`uploadPdf` (`uploadFailure`) preguntan
  `mycen_storage_usage()` al fallar y muestran `errors.storageFull` (12 idiomas). Borrar libera lugar enseguida.
- Topes por cuenta y por hora (escala, `20261205000001_account_rate_limits.sql`, tests en
  `account_rate_limits.test.sql` y `rate-limits.spec.ts`): en `mycen_pre_request`, antes del tope por IP, toda escritura
  con sesión (POST/PATCH/PUT/DELETE) suma en `acct:writes` (6000 por hora) y las acciones pesadas en su balde
  (`mycen_account_rate_limit_for`: publish_space 60, restore_space_version 30, duplicate_space 20, publish_project 60,
  record_referral 10). Misma tabla `mycen_rate_hits` (hash de la cuenta con sal, 2 días) y 429 `RATE_LIMITED`; si algo
  falla adentro, deja pasar. Studio lo muestra con `errors.rateLimited` (12 idiomas). Una RPC pesada nueva se suma ahí.
  En producción faltaba `mycen_account_hit`: `20261210000001_reapply_account_limits.sql` la vuelve a aplicar con la lista
  de 20261207 (`admin_refresh_snapshot`) y cierra `verify_staff_pin` también para `authenticated` (Business cerrado).
  El autochequeo (regla d) ya no marca `mycen_pre_request()`: es el gancho de PostgREST y necesita EXECUTE para anon
  (`20261211000001_selfcheck_pre_request.sql`).
- Panel del equipo con millones de cuentas (`20261207000001_admin_snapshots.sql`, plan y mediciones en
  `docs/lanzamiento/panel-escala.md`, tests en `admin_snapshots.test.sql`, `snapshots.test.ts` y `admin-growth.spec.ts`):
  Resumen, Crecimiento, Producto y lo pesado de Estado (archivos por bucket, direcciones del sitemap) se calculan cada
  hora con pg_cron (`mycen_refresh_admin_snapshots`, minuto 7, sin el tope de 8 s) y se guardan en
  `mycen_admin_snapshots`; las `admin_*` de siempre devuelven la foto con la misma forma (sin foto o con más de 2 h,
  calculan en vivo; si eso falla, la anterior). El cálculo vive en `mycen_compute_*` (para cambiar un número, se cambia
  esa función; el plan de fotos es `mycen_admin_snapshot_plan()` = `SNAPSHOTS` en `super-admin/lib/snapshots.ts`).
  Crecimiento cuenta los activos de 7 y 30 días en una pasada (tramos por persona; mismos números, un test compara con
  el conteo directo) y resume a cada persona de 30 días una vez. `SnapshotFreshness` ("Actualizado hace N min",
  "Actualizar ahora" → `admin_refresh_snapshot`, `admin_snapshot_info`; 12 idiomas). El trabajo de fondo pasa
  `mycen_assert_admin()` sólo con `mycen.snapshot_job` y fuera de la API (`session_user`). Medición local:
  `scripts/load/admin-bench.sh` (nunca contra producción).
  Personas busca con índices (`20261208000001_admin_search_index.sql`, tests en `admin_search_index.test.sql`): trigramas
  (`pg_trgm`) en usuario, nombre y dirección de los Spaces, y la copia interna del email en minúsculas
  (`mycen_private.account_emails`, trigger `mycen_sync_account_email` en `auth.users`, cascada al borrar la cuenta;
  `auth.users` no admite índices propios); `admin_search_accounts` junta hasta 500 candidatos por fuente.
- Auditoría de seguridad, hallazgos bajos (`20261201000001_security_audit_fixes_3.sql`, tests en
  `security_audit_fixes_3.test.sql`, `cronRules.test.ts`, `subscribersCsv.test.ts` y `auth-callback.spec.ts`): un perfil
  suspendido no cambia su dirección y al borrarse reserva también sus usernames anteriores; la app no deja un Space
  "publicado" sin versión (`mycen_published_needs_version`; los viejos recibieron la versión 1). `/auth/callback` ya
  no entra con tokens en el # y, con una sesión abierta, un `token_hash` ajeno no la reemplaza (salvo cambiar el email).
  Avisos al equipo: el texto de afuera pasa por `oneLine` (sin saltos ni "::") y el mail no se repite en la salida de
  GitHub. Revisión de links: `cron_recent_links` mira 8 días en orden y saca lo ya revisado (`mycen_link_scans`,
  `cron_mark_links_scanned`), así lo que no entra en una pasada va en la siguiente; también entrega links sueltos
  (`mycen_snapshot_link_candidates`) que `webLinkOf` (en `scripts/cron/rules.mjs`, misma regla que `safeHref`, un test
  las compara) arma como la página. CSV: fórmulas neutralizadas también después de `;` o tabulación.
  Puntos "a validar" confirmados con la base real (`20261202000001_security_audit_fixes_4.sql`, tests en
  `security_audit_fixes_4.test.sql`): sin altas en `access_requests` y `restaurants.organization_id` no se cambia desde
  la app (`mycen_restaurant_org_locked`; la política `organizations_owner_manage` depende de ese campo).
- Avisos al equipo, links peligrosos y escala (PR D, `20261125000001_alerts_links_events_scale.sql`, tests en
  `alerts_links_scale.test.sql` y `cronRules.test.ts`; pasos en `docs/lanzamiento/alertas.md`): tareas de GitHub
  Actions sin service role — entran con la anon key y `MYCEN_CRON_KEY` (`mycen_cron_keys` guarda el hash;
  `select mycen_set_cron_key()` en el SQL Editor la crea). `team-alerts.yml` (15 min) → `cron_alert_digest` + `/api/health`
  → un mail por Resend si hay errores nuevos, denuncias, pico de registros o links marcados. `link-scan.yml` (1 h) →
  `cron_recent_links` (links de lo publicado, `mycen_snapshot_links`) → Google Web Risk (no Safe Browsing: es para uso
  no comercial) → `cron_flag_link` crea una denuncia `scam` (una vez por perfil y link, `mycen_link_flags`; nada se
  suspende solo). Reglas puras en `scripts/cron/rules.mjs`. GitHub no corre las tareas a horario (pasan horas): cada
  pasada mira desde la anterior exitosa (`sinceFor` + `previousRun.mjs`, con `actions: read`), no una ventana fija. Visitas (`profile_events`) 13 meses e índice parcial de
  vistas por fecha. Propuesta de portfolio (modelos, influencers, cantantes): `docs/identity/portfolio-propuesta.md`.
- Nombres reservados y huella o cara (PR E, `20261126000001_talent_reservations.sql`, tests en
  `talent_reservations.test.sql` y `emergency-mfa.spec.ts`): Super-admin → Nombres reservados (`ReservationsTab`,
  `/super-admin/reservas`; de a uno o varios "usuario, nombre, email" por línea) → `talent_reservations` (nadie la lee;
  `admin_list/save/delete_talent_reservation`, en la bitácora). `check_username` y `mycen_validate_username` dan
  'reserved' salvo a quien tiene el email confirmado de la reserva (`mycen_talent_reserved_for_other`; la toma queda en
  `claimed_by`/`claimed_at`); sin email, nadie la toma. Segundo paso: `PasskeyEnroll`/`PasskeyChallenge`
  (`supabase.auth.mfa.webauthn._register/_authenticate`, experimental; hay que prender WebAuthn en Supabase → Auth →
  MFA) primero y la app de códigos como alternativa (`EnrollChoice`/`ChallengeChoice` en `Mfa.tsx`); en la app nativa,
  sólo códigos. Privacidad (12 idiomas).
- Portfolio profesional (PR F, `FEATURES.portfolioModules`, `20261127000001_identity_portfolio_modules.sql`, tests en
  `portfolio_modules.test.sql`, `portfolio.test.ts` y `portfolio.spec.ts`): 6 tipos de módulo — `measurements` (cm 20–260
  y talles; la página suma pulgadas), `audience` (por red: seguidores/vistas/interacción, con `as_of`: > 90 días avisa,
  > 1 año o sin fecha no se muestra; los carga la persona, Mycen no calcula nada), `brands`, `press`, `credits` y
  `representation` (agencia, booking, management…: email/teléfono/web con `onAction` `email|phone|u:`). Reglas puras en
  `profile/lib/portfolio.ts` (la página vuelve a validar), un solo chunk `PortfolioModules.tsx` + `portfolio.css` con
  textos en `portfolioI18n.ts`; editores en `studio/components/portfolioEditors.tsx`. Galería "book"
  (`content.layout = 'book'`: columnas, fotos enteras sin recortar). Ajustes → "Quién lo puede ver" (`profiles.visibility`:
  público / sólo con el link = noindex y fuera del sitemap / privado; se aplica sin publicar). Plantillas de talento
  (`group: 'talent'`: modelo, actor, influencer, cantante, creativo; `presets` = sólo formato, ej. galería en book) y 5
  tipos de talento en el onboarding (`profiles.purpose`: model, actor, influencer, musician, creative). Privacidad (12 idiomas).
- Portada automática (Video y música, "Escuchá en"): al pegar un link de YouTube, Vimeo, Spotify, SoundCloud o TikTok sin
  portada, Studio (`studio/lib/autoCover.ts`, `useAutoCover`) pide `/api/media-cover?url=` (Edge: reglas puras en
  `profile/lib/mediaCover.ts` — YouTube por i.ytimg, el resto por oEmbed; sólo servidores de imágenes de cada proveedor,
  tope 6 MB) y la sube con `uploadMedia` (WebP) como `content.cover_url`. La página la muestra desde Mycen
  (`.mp-media-cover` en `MediaModule`), así el visitante no se conecta con el proveedor; se puede cambiar o sacar y no
  se vuelve a buscar para el mismo link. Los editores propios reciben `fields`/`setField` (la de "Escuchá en" completa
  su campo `cover_url`). Privacidad (12 idiomas). Tests en `mediaCover.test.ts` y `media.spec.ts`.
- App de iOS y Android (Capacitor 8, `capacitor.config.ts`, `ios/`, `android/`; pasos y lo que hace el usuario en
  `docs/app/README.md`, fichas de las tiendas en `docs/app/STORE.md`). Es la misma web: `src/lib/platform.ts`
  (`isNativeApp` sin importar @capacitor/core, `webOrigin()` = mycen.id en la app, `apiUrl()` para `/api`,
  `authCallbackUrl()`); nada de `window.location.origin` para links públicos. En la app: `/` → `/login` (sin landing ni
  precios), sin "Agregar a inicio" ni service worker, descargas y compartir con `saveFile`/`shareLink`
  (`src/lib/nativeFiles.ts`), acceso con PKCE y navegador del sistema (`googleSignIn.ts`, `startOAuthSignIn`), links de
  mycen.id que abren la app (`NativeBridge`, `lib/appLinks.ts`; `/.well-known/apple-app-site-association` y
  `assetlinks.json` los arma `api/well-known.ts` con `APPLE_TEAM_ID` / `ANDROID_CERT_SHA256` de Vercel), recordatorios programados en el
  teléfono (`life/lib/nativeReminders.ts`, desde `useTaskReminders`/`useHabitReminders`). Los plugins se importan sólo
  en la app (dinámicos). Entrar con Apple: `FEATURES.appleSignIn` prendido, pero el botón sale sólo si Supabase
  tiene Apple configurado (`src/lib/authProviders.ts` lee `/auth/v1/settings`; `?beta=1` lo fuerza para probar); textos y
  privacidad en 12 idiomas; sin Apple, la app de iPhone no muestra Google — regla 4.8, `oauthProviders()`. Íconos:
  `node scripts/build-app-assets.mjs`. E2E `native-app.spec.ts` (simula el puente de iOS). Para las tiendas: `/api`
  público con CORS `*` (la app pide desde `capacitor://localhost`), "Eliminar mi cuenta" también en Life OS → Ajustes
  (E2E en `delete-account.spec.ts`; `oauthProviders()` en `googleSignIn.test.ts`),
  sin dictado en Android ni huella del diario en la app (sólo PIN), permisos de micrófono/voz en `Info.plist` (12
  idiomas en `*.lproj/InfoPlist.strings`) y `PrivacyInfo.xcprivacy` (igual a `docs/app/STORE.md`).
  Sensación nativa (antes de la salida): sólo iPhone (`TARGETED_DEVICE_FAMILY = 1`, sin capturas de iPad); el texto
  sigue el tamaño de letra del celular con tope (`@capacitor/text-zoom` en `NativeBridge`, `textZoomFor` en
  `src/lib/textZoom.ts`, 135 %; `text-zoom.spec.ts` recorre las pantallas con la letra agrandada); deslizar desde el
  borde para volver en iPhone (`MycenBridgeViewController` en `SceneDelegate.swift`); vibración nativa con `haptic()`
  (`src/lib/haptics.ts`, `@capacitor/haptics` sólo en la app; `celebrate()` de Life OS, el perfil y "Publicar" lo usan);
  `<html data-native>` apaga la selección y el menú de copiar en botones e imágenes (`index.css`).
  Armado sin Mac (`.github/workflows/app-build.yml`): APK de prueba en cada PR que toca la app nativa; a mano, AAB
  firmado (secretos `ANDROID_KEYSTORE_BASE64`/`_PASSWORD`, `ANDROID_KEY_ALIAS`/`_PASSWORD`; `build.gradle` firma sólo
  con `MYCEN_KEYSTORE_*` del entorno) y compilación de iPhone para el simulador. Versión de las dos con
  `npm run app:version -- patch|minor|major|x.y.z` (`scripts/app-version.mjs`, `appVersion.test.ts`). Avisos en el
  teléfono: Life OS → Ajustes → "Avisos en este celular" (`DeviceRemindersCard`, sólo nativa: permiso de avisos y, en
  Android 12+, alarmas exactas; `SCHEDULE_EXACT_ALARM` sin tope de versión).
  Páginas públicas para las tiendas: `/soporte` y `/eliminar-cuenta` (el link de Google Play), con `LegalPage` en 12
  idiomas (`support` / `deletion` en `src/i18n/app/legal/*`). En Studio → Mensajes, "Reportar" (copia al equipo en
  `profile_message_reports`, panel → Denuncias) y "Bloquear" (`profile_blocked_senders`; un trigger descarta lo que
  llega de ese contacto y al visitante se le responde "ok"), migración `20261106000001_message_block_report.sql`.
- Pulido de módulos (auditoría visual, `docs/identity/mejoras-clase-mundial.md` bloque A): una sola jerarquía de títulos
  (`.mp-card-title`/`.mp-form-title`/`.mp-support-title` = tamaño lead, letra de la interfaz; la de marca queda para un
  texto, "Escuchá en" y proyectos; Editorial usa su serif). Grupo de links = lista agrupada en una tarjeta. Botón
  destacado y botón de producto = `.mp-featured` (contorno y texto del acento). Producto con `content.currency` (ISO,
  `CURRENCIES` y `formatPrice` en `profile/lib/price.ts`; sin moneda, "$" como antes). Reseñas: siempre 5 estrellas
  (`Stars`, `role="img"` "4.8 / 5", color del texto). "Abierto/Cerrado ahora" arriba sólo con negocio vinculado o
  `theme.show_open_status === true`; Horarios guarda la zona del dispositivo de quien edita (antes, Buenos Aires fija).
  Colaboraciones arranca cerrado (botón `propose` que abre el formulario y enfoca el primer campo). Música/video: la
  fachada de música mide lo mismo que el reproductor (sin salto), sin portada un fondo del acento con la huella y con
  portada un degradé (`.mp-media-scrim`) en vez de la placa. Bento sin `dense` (respeta el orden) y Horarios en M.
  Portfolio sin portada = huella del perfil; con número impar el último va a todo el ancho. "Escuchá en" en una
  columna. Flyer ≤ 56svh. Árabe: flechas espejadas y textos del dueño con `unicode-bidi: plaintext`.
  Buscadores: `api/og.ts` manda `ProfilePage` con la persona o el negocio como `mainEntity` (@usuario, `sameAs`).
- Tamaños de módulos (mejoras-clase-mundial §B): `config.size` (sin migración) = `square` (dos por fila), `wide`,
  `featured` (sólo Bento: toda la fila en la compu), `bar` (Spotify, 80 px, toda la fila) y `vertical` (video 9:16).
  `profile/lib/moduleSize.ts` (puro): `sizeOptions` (cuadrado sólo link, foto, producto, proyecto, ubicación y
  video/música), `moduleSize` (lo elegido si el tipo lo admite; si no, ancho fuera de Bento y el de siempre del tipo en
  Bento, redes y botón destacado a toda la fila) y `packSpans` (orden del dueño; si lo que sigue no entra, el último de
  la fila se estira; la última fila no). `ModuleStack` dibuja todas las estructuras en una grilla que mide su ancho
  (no la pantalla: la vista previa es angosta): 2 columnas, o 4 en Bento con ≥ 680 px; `--mp-sq` = alto mínimo del
  cuadrado; `.mp-tile.mp-s-<forma>` + `data-size`. Bento en la compu (container query `mp-page` ≥ 1000 px): identidad
  fija a la izquierda y módulos a la derecha. Al tocar "Reproducir" en un cuadrado o vertical, pasa a toda la fila
  (`:has(.mp-media-frame)`). Studio: selector "Tamaño" en `ModuleEditor` (12 idiomas, `editor.sizes`). Tests en
  `moduleSize.test.ts` y `module-sizes.spec.ts`.
- Reproductores (`PlayerFacade`, la usan Video y música y "Último video"): botón propio dibujado como reproductor;
  el del proveedor carga recién al tocar. Video = pantalla del tema del perfil (Universo oscura; Amanecer con
  `--my-tile`, antes un bloque negro), título, "Reproducir" grande y barra de controles; música = portada (o la
  huella), título, plataforma, línea de progreso en cero y "Reproducir" (disco/lista y cuadrado: portada a sangre).
  Nombre accesible = título + "Reproducir en …".
- Encabezado y pie del perfil (auditoría de diseño): arriba sólo la huella de Mycen (`BrandMark` en `ProfileView`,
  `brandMarkSvg` con los colores de la marca del tema), la persona primero; en la compu la barra no es fija ni pinta
  una franja (container query `mp-page` en `.mp-root`). Pie: botón `.mp-footer-cta` con la huella y "Creá tu Mycen
  gratis" (`createFree`, 12 idiomas; abre "Elegí tu nombre"). Sólo "Disponible" lleva el punto que late; el estado
  va discreto y las etiquetas como texto con "·". El foco no cambia el radio de los controles.
- Entrega 1 (módulos existentes, antes del freeze): "Compartir" abre una hoja propia (`ShareSheet`, chunk aparte:
  copiar, WhatsApp con `?src=whatsapp`, QR con `?src=qr` y "Guardar contacto"; "Más opciones" = menú del sistema).
  Visor de fotos `Lightbox` (chunk aparte; galería y foto suelta: flechas/Escape, deslizar para pasar o cerrar, dos
  toques acercan). "Volver arriba" con la huella del perfil (`BackToTop`). Links: la red sale del dominio
  (`networkFromUrl` en `lib/networks.ts`; si no, la inicial), miniatura de 56 px, "tarjeta" con el título sobre un
  degradé, destacado con un aro que respira. Grupo de links: ícono por fila, de a dos si los títulos son cortos y
  plegable (`content.collapse = 'folded'`, `<details>`). Redes: "@usuario" debajo (`show_handle`) y filas parejas con
  más de 6 (sin scroll). "Cómo llegar" con Google Maps, Apple Maps (primero en iPhone) y Waze. Texto con formato
  seguro (`lib/richText.tsx`: **negrita**, [link](url), listas con "- "; nunca HTML). Foto con epígrafe sobre la foto
  (`caption_style = 'over'`). Botón destacado con subtítulo. Producto con foto 4:5. Tarjetas con sombra en abanico,
  galería estilo revista (`is-mag-N`), portfolio en mosaico. Música abierta: ecualizador decorativo y la plataforma
  (no dice si está sonando). vCard con foto (256 px JPEG) y los links públicos (`vcardPhoto`, `VCardExtras`). Tapa de
  Portada: la huella sigue apenas al mouse o la inclinación de Android (`useTilt`). Proyectos y portfolio en su chunk.
  Tests en `profileExtras.test.ts`.
- Entrega 2a (módulos nuevos, `FEATURES.modulesV2`): `poll` (opciones con id `[a-z0-9]{1,16}`; RPC `vote_profile_poll`
  → `profile_poll_votes`, un voto por visitante con hash diario, cambiarlo lo actualiza, bots "ok" sin guardar, tope
  5000 por día; `get_poll_results` sólo de un `poll` publicado y vivo; el voto propio queda en `mycen_poll:<id>`),
  `downloads` (PDF ≤ 10 MB en el bucket `profile-files`, carpeta de la cuenta; `uploadPdf`), `coupon` (código con
  "Copiar", vence con `expires` y se oculta), `video_gallery` (carrusel de `PlayerFacade`) y `podcast`
  (`api/podcast-latest.ts` lee el RSS público del dueño, reglas puras en `profile/lib/podcast.ts`, 30 min de caché;
  el audio carga recién al tocar "Escuchar"). Componentes en `profile/components/V2Modules.tsx` (chunks propios),
  editores en `studio/components/v2Editors.tsx`. `theme.avatar_alt` (segunda foto para Amanecer/Universo) ya lo valida
  la base. Migración `20261119000001_identity_modules_v2.sql`, tests en `identity_modules_v2.test.sql` y
  `modules-v2.spec.ts`. Privacidad (podcast) en 12 idiomas.
- Entrega 2b (sin migración): Ubicación con sucursales (`content.branches`, hasta 10; `profile/lib/branches.ts`:
  coordenadas del link largo de Google/Apple Maps, distancia y orden). Con 2+ sucursales con coordenadas, "Ver la más
  cerca" (`Branches`, chunk propio) pide la ubicación al tocar y ordena en el dispositivo (no sale a ningún lado;
  `Permissions-Policy: geolocation=(self)`); links cortos sin coordenadas quedan al final. Links de mapas en
  `lib/mapLinks.ts`. Segunda foto de perfil `theme.avatar_alt` = { url, when: 'amanecer' (5–12 h) | 'noche' (20–5 h) }
  con la hora de quien mira (`lib/avatarAlt.ts`, Studio → Mi identidad). Plantillas por rubro (`group: 'industry'`:
  restaurante, belleza, fotografía, coach, tienda, podcast) además de las 5 por tipo de perfil. "Copiar a otro Space"
  en el menú "⋯" de cada módulo (`copyToSpace` en `useModuleActions`: al final de ese Space, en su versión de trabajo).
  35 íconos de marca más (Simple Icons, CC0) en `lib/brandIcons.ts`, chunk que `SocialIcon` baja sólo si el perfil usa
  alguna (`LAZY_BRANDS`, dominios en `networkFromUrl`); también en el selector de "Red social". Tests en
  `entrega2b.test.ts` y `modules-v2b.spec.ts`. Privacidad (ubicación) en 12 idiomas.
- Eventos (ticketera para productoras, `FEATURES.eventsModule`): módulo `events` (`content.items`, hasta 20: `id`
  `[a-z0-9]{4,16}`, portada, título, fecha, hora, lugar, etiqueta, descripción ≤ 1500, link de entradas, `en`). Reglas
  puras en `profile/lib/events.ts` (`readEvents` vuelve a validar, `upcomingEvents` oculta lo que ya pasó con la fecha
  de quien mira, `posterRatio` 9:16…1:1). `EventsModule` (chunk propio, `events.css`, textos en `eventsI18n.ts`):
  fecha grande del evento al frente, tarjetas casi del alto de la pantalla con la forma del flyer, "Entradas" directo al
  link; tocar la portada abre la ficha (portal a pantalla completa con foco atrapado, Escape y botón atrás) con su link
  `?evento=<id>` (pushState; se puede compartir). Studio: `EventsEditor`, plantilla por rubro "Productora de eventos".
  Migración `20261122000001_identity_events_module.sql` (sólo el tipo), tests en `events_module.test.sql`,
  `events.test.ts` y `events.spec.ts`. El diseño "Flyers" de Tarjetas se retiró (22/11/2026): Studio ya no lo ofrece,
  `20261128000001_cards_flyers_to_events.sql` pasa lo guardado a `events` (`mycen_cards_flyers_to_events()`) y lo ya
  publicado con `layout: 'tickets'` se dibuja con `EventsModule` (`cardsToEvents`) hasta volver a publicar.
- Fase 1 de diseño (lenguaje único de módulos): títulos con la letra de la interfaz (también "Sobre mí"; la de marca
  queda para el nombre, nombres de proyectos/canciones y momentos grandes), colecciones sin tarjeta con
  `SectionTitle` (mismo estilo + cantidad), acción principal rellena (`mp-primary` en Producto y Cupón), producto sin
  foto con la huella (`mp-product-art`), campos con `--my-field-border` (3:1). Letras por idioma en `tokens.css`:
  Unbounded con cirílico (`fonts.css`), pila del sistema propia para zh/ja/ko/ar/hi (`[data-mycen-theme]:lang(..)`),
  alto de línea mayor y sin `letter-spacing` en esos alfabetos (en árabe y devanagari separaba letras unidas).
- Fase 3 de diseño (movimiento de intensidad media, `profile-motion.css`): las filas de las listas de un módulo
  (links de un grupo, redes, encuesta, descargables, Apoyame, "Escuchá en", galería, contacto…) llegan una tras otra
  después de su módulo (`--mp-k` por posición, la demora parte de `--mp-i`/`--mp-r`); tarjetas con foto que se inclinan
  hacia el mouse (`useCardTilt` en `layouts/motion.ts`, sólo `pointerType` mouse); carruseles de Tarjetas y de videos
  con la del frente entera y las de costado más chicas (`animation-timeline: view(inline)`, `scale`/`opacity`); copiar
  sella el cupón y muestra el tilde en Apoyame; formularios enviados dibujan un tilde (`DoneMark`); la encuesta cuenta
  los % (`CountUp`, componente propio); vibración corta al confirmar (`lib/haptics.ts`, sólo Android); punto del acento
  en el día de hoy del horario; la ficha de un evento se abre y cierra con View Transitions (el flyer crece,
  `withPosterTransition`; la clase `mp-ev-vt` en `<html>` sólo mientras dura). Los brillos de "Entradas" animan
  `transform` (antes `left`). Todo quieto con "reducir movimiento" y en la vista previa. E2E en `motion.spec.ts`.
- Fase 2 de diseño (recortada, sin migración): Producto con precio y botón en una barra de compra
  (`.mp-product-foot`; en el cuadrado, uno debajo del otro); Horarios con el estado de ahora arriba (`hoursStatus` en
  `profile/lib/schedule.ts`: abierto y a qué hora cierra, o cerrado y cuándo abre — hoy, mañana o el día con su nombre
  completo por `Intl`; null sin datos o si nunca abre; textos `closesAt`/`opensAt`/`opensTomorrow`/`opensOn` en los 12
  idiomas; tests en `schedule.test.ts`); Reseñas como citas (`figure` con el texto primero, inicial del autor y estrellas;
  el promedio grande); formularios más cortos (nombre y contacto lado a lado con `container: mp-form` ≥ 460 px); Cupón
  con forma de entrada (línea de corte `.mp-coupon-cut` y muescas recortadas con `mask` a la altura que mide
  `CouponModule` en `--mp-cut`; sin medir, quedan afuera).
- Auditoría antes del freeze (Business, `20261120000001_business_quotes_lockdown.sql`, tests en
  `business_quotes_lockdown.test.sql`): los presupuestos por link (`/q/:token`) ya no se leen ni se cambian con
  políticas de `anon` (dejaban ver y aceptar todos); `QuotePublicPage` usa `get_public_quote(p_token)` (sólo ese
  presupuesto, sin datos internos; marca visto/vencido) y `respond_public_quote(p_token, p_accept)`. Al crear un negocio
  una cuenta común no elige plan, suscripción ni fin de prueba (`restaurants_plan_guard` también en INSERT: toma los
  valores por defecto). Pendiente para abrir Business: la app de mozo escribe con `anon` (rehacer con un JWT de mozo).
- Soporte, parte 1 (auditoría del panel, `docs/lanzamiento/auditoria-superadmin.md`; `20261213000001_support_inbox.sql`,
  tests en `support_inbox.test.sql`, `supportMail.test.ts`, `cronRules.test.ts` y `support.spec.ts`): `support_tickets` +
  `support_messages` (RLS sin políticas; número desde 1001). La persona escribe desde Studio/Life OS → Ajustes → Ayuda
  (`SupportCard`/`SupportSheet` en `src/modules/support/`, "Tus consultas" con la conversación y responder) o "Pedir
  revisión" en el aviso de un Space suspendido (`AppealButton`, chunk aparte) → `support_create_ticket` (comprobada, 5 por
  día) / `support_my_tickets` / `support_reply`; sin sesión, `/soporte` (`PublicSupportForm`, chunk aparte, `publicRpc`) →
  `submit_support_request` (siempre la misma respuesta, trampa y < 3 s = bot, 3 por visitante/día, 500 por día, tope por
  IP y permitida con los dos pasos pendientes). Plazo `due_at` en la base (`mycen_support_due`: 24 h; datos 10 días
  corridos o 5 hábiles). Panel: Super-admin → Soporte (`SupportTab`, `/super-admin/soporte`, 2.º del menú y en la barra
  del celular, contador `tickets`): `admin_list_tickets` (cursor = número), `admin_ticket_detail` (anota `ticket_viewed`
  una vez por hora; "sin comprobar" muestra la cuenta del mismo email sin vincularla), `admin_update_ticket`,
  `admin_add_ticket_note`, `admin_reply_ticket` → Edge Function `support-mail` (sesión del super-admin, Resend con
  `RESEND_API_KEY`, mail en el idioma de la consulta armado por `supabase/functions/support-mail/mail.ts`) →
  `admin_mark_support_mail`. Bitácora: `ticket_*`. `cron_alert_digest` suma `support_new` (mail 📩 al equipo).
  Retención: `mycen_support_housekeeping` (pg_cron diario; 14 días esperando = resuelta, 24 meses resuelta = se borra).
  Textos en `src/i18n/app/support/` (12 idiomas); privacidad y SGSI actualizados. Parte 3 (roles, respuestas
  preparadas) en la auditoría.
- Soporte, parte 2 (`20261214000001_support_account_actions.sql`, tests en `support_account_actions.test.sql`,
  `adminSupportMail.test.ts` y `support-actions.spec.ts`): acciones sobre la cuenta en la ficha de la consulta
  (`SupportActions`, `admin_ticket_support_state`). La base decide con `admin_support_can(acción, cuenta, consulta)`:
  links al email de la propia cuenta (`login_link` = magiclink que también confirma, `recovery`) sin comprobar; con la
  consulta comprobada, `reset_mfa`, `ban`/`unban` y `delete_account`; nunca sobre cuentas del equipo; borrar, sin
  retención legal ni negocio. Comprobar identidad: Edge Function `admin-support` (service role) guarda sólo el hash del
  token (`mycen_support_store_identity_token`, sólo `service_role`) y manda `/soporte/confirmar?t=` (`SupportConfirmPage`,
  `support_confirm_identity` pública: 24 h, un uso, saca el token de la barra) → consulta `verified` +
  `identity_verified_at` + vinculada a la cuenta del email. `admin_support_authorize` anota `support_<acción>` antes de
  hacerla; `admin_reset_mfa` y `admin_delete_account` piden escribir el email de la cuenta; borrar deja
  `mycen_erasure_log` (hashes con sal, 3 años) y la función borra antes fotos y PDF. Mails en 12 idiomas
  (`supabase/functions/admin-support/mail.ts`). `admin_account_detail` suma email confirmado, proveedores, dos pasos,
  bloqueo, idioma, zona, retención y consultas (Personas → "Acceso", `AccessInfo`) y anota `account_viewed` una vez
  por hora. Topes por cuenta: `admin_reset_mfa`/`admin_delete_account` 10 por hora.
- Soporte, parte 3 (`20261215000001_support_order.sql`, tests en `support_order.test.sql` y `support-order.spec.ts`):
  respuestas preparadas en 12 idiomas (`src/i18n/app/support/macros/<idioma>.ts`, `MACRO_IDS`, `loadMacros` baja sólo el
  idioma pedido; `MacroPicker` en la respuesta: títulos en el idioma del equipo, texto en el de la persona). Notas
  internas por cuenta (`support_account_notes`, `admin_add/list/delete_account_note`, Personas → `AccountNotes`).
  Listas del panel con "Ver más" (`LoadMore`, `PAGE` = 100): `admin_list_reports`/`_message_reports`/`_errors`/
  `_verifications`/`_suspended` aceptan `p_before` + `p_limit` (≤ 200; las firmas viejas se borraron para que PostgREST
  no dude). Suspender, levantar y verificar piden `window.confirm` (textos en `support.order`). Bitácora nueva:
  `message_report_*`, `testimonial_insert|update|delete`, `site_config_*` (`mycen_audit_change` con `TG_OP`).
  `mycen_purge_expired` borra denuncias, mensajes denunciados y verificaciones resueltos hace más de 2 años (salvo
  retención legal). Roles del equipo (P1-1) quedan para cuando se sume otra persona.
- Suspensión con regla (DSA art. 17, auditoría P0-3; `20261216000001_suspension_rules.sql`, tests en
  `suspension_rules.test.sql`, `adminSupportMail.test.ts`, `admin-console.spec.ts`, `moderation.spec.ts` y `support.spec.ts`):
  `profiles.suspension_rule` (spam, scam, impersonation, hate, violence, sexual, illegal, copyright, privacy, other; la
  protege `mycen_suspension_guard` y no sube la revisión). `admin_set_suspension(perfil, suspendido, detalle, regla)`
  (firma vieja borrada; sin regla = 'other'), `admin_resolve_report` usa el motivo de la denuncia. Personas pide la regla
  (`RULES`) antes de suspender. Después del panel, `sendSuspensionNotice` → `admin-support` acción
  `suspension_notice` → `admin_suspension_notice` (email, idioma, regla, detalle; nunca con retención `csam`) →
  `buildSuspensionMail` (12 idiomas). Studio: `AppealButton` muestra la regla traducida (`support.rules`) y el detalle.
- Denuncias DSA, pedidos legales, copia de datos y cambiar username (auditoría P1-5, P1-6, P1-3, P1-10;
  `20261217000001_notice_legal_export_rename.sql`, tests en `notice_legal_export.test.sql`, `adminSupportMail.test.ts` y
  `notice-legal.spec.ts`): `report_profile` suma `p_contact_email`/`p_contact_name`/`p_good_faith`/`p_locale` (firma de 4
  argumentos borrada) y los motivos `copyright` (exige nombre, email, declaración y detalle ≥ 20) y `privacy`; el diálogo
  los arma con `profile/lib/reportNoticeI18n.ts` (chunk del diálogo, 12 idiomas). Al resolver desde Denuncias,
  `sendReportOutcomes` → `admin-support` acción `report_outcomes` (`admin_report_outcomes` → `buildReportOutcomeMail` →
  `admin_mark_report_notified`). Contranotificación: el "Pedir revisión" de una suspensión por `copyright` pide nombre
  legal y declaración y manda `counter_notice: 'yes'` + `legal_name` en el contexto (`mycen_support_context` sólo guarda la
  marca con nombre); Soporte lo muestra. Pedidos legales: `legal_requests` (nadie la lee) con `admin_save_legal_request`/
  `admin_list_legal_requests` (cursor = número) en `/super-admin/legal` (`LegalTab`); `admin_set_legal_hold` (retención
  `legal_request`) y `admin_set_hold_reference` (número externo NCMEC/UFECI) desde Personas; se borran 3 años después de
  cerrados sin retención (`mycen_support_housekeeping`). Copia de datos: acción de soporte `export_account` (consulta
  comprobada, nunca con retención `csam`) → `mycen_support_account_export` (sólo service_role, misma forma que
  `exportMyData`) → bucket privado `mycen-exports` (carpetas por día) → link firmado de 7 días con `buildExportMail`; las
  carpetas de más de 7 días se borran en cada llamada de `admin-support`. Username: `admin_rename_username(perfil, nuevo,
  liberar)` desde Personas (`RenameUsername`); sin liberar, el anterior redirige. Textos del panel en `support.dsa|legal|
  hold|rename` (12 idiomas); privacidad y SGSI actualizados.
- Chat de soporte en la app (V1.1, `FEATURES.supportChat`; `20261218000001_support_chat.sql`, tests en
  `support_chat.test.sql`, `supportMail.test.ts` y `support-chat.spec.ts`): `SupportChatButton` (contador de no leídos;
  Mi día, Inicio de Studio y Ajustes → Ayuda) abre `SupportChatSheet` (`src/modules/support/components/SupportChat.tsx`)
  → `support_chat_thread` (la consulta activa o resuelta hace < 7 días; marca `user_read_at`) / `support_chat_send`
  (sigue esa consulta o crea una `question` con `context.channel = 'chat'`; mensajes de 1 carácter; 60 por hora y 300
  por día) / `support_chat_state` (no leídos, activa, equipo en línea). En vivo: `support_signals` (una fila por
  consulta, sin contenido; RLS: la propia o el equipo con aal2; en la publicación `supabase_realtime`) con
  `watchSignals` (`lib/supportChat.ts`; sin Realtime pregunta cada 8–60 s y al volver a la pestaña). Panel: Soporte "En
  vivo" (`admin_support_heartbeat` cada minuto = "el equipo está en línea" < 3 min), punto de no leídos
  (`admin_support_unread`), abrir marca `team_read_at` (`admin_mark_ticket_read`; la persona ve "Visto"). `support-mail`:
  si la persona tenía el chat abierto (< 2 min) no manda el mail (`admin_skip_support_mail`, 'skipped' = "Sin mail: lo
  vio en el chat"); si no, además le manda un push a sus dispositivos (`supportPush`, VAPID de life-reminders) que abre
  `/studio?ayuda=1` o `/life?ayuda=1`. Ojo: un `adminRpc(...)` sin `await`/`then` no se ejecuta (usar
  `void Promise.resolve(adminRpc(...))`). El mock acepta el WebSocket de Realtime sin contestar (`routeWebSocket`).
- Diseño del perfil, tanda 1 (07/12/2026): en Universo las tarjetas son casi opacas (`--p-card-bg` en `lookVars`; las
  estrellas se veían encima del texto); Portada en la compu va de borde a borde (`margin-inline: calc(50% - 50cqi)`);
  foto de perfil con aro fino del acento; estado y "Disponible" en una sola pastilla (`.mp-chip-live`); la primera fila
  de redes sale de los módulos y va en el encabezado debajo del nombre (`parts.socials`, `.mp-header-socials`; en el
  editor de escritorio un `Selectable` adentro de otro se elige a sí mismo); Credencial con QR de 64 px, bio dentro de
  la tarjeta y sin la dirección; Editorial con la bio junto al nombre; contacto en botones compactos; reseñas y galería
  sin caja dentro de la caja; botón destacado con texto del color del texto sobre un tinte del acento.
- Diseño del perfil, tanda 2: Credencial en la compu = tarjeta de carnet fija a la izquierda y módulos a la derecha
  (`.mp-cred-layout`, container query ≥ 1000 px, como Bento); nombre más chico en Credencial y Bento; texto sin foto
  sin caja salvo en Bento (`.mp-text-plain`); bordes de tarjetas más suaves en Universo (`--p-card-border`); link sin
  red reconocida con una mini huella del perfil (`LinkGlyph`, `miniHuella` con caché; sin contexto, la inicial);
  botones de la barra de arriba sin borde sobre un vidrio suave.
- Diseño del perfil, tanda 3: video sin portada = degradé del acento con la huella tenue, título y plataforma (sin la
  barra de controles); en Bento, texto corto sin foto (≤ 160) y contacto con 1–2 botones van en cuadrado (`squareFits`
  en `moduleSize.ts`, también se pueden elegir en las demás); Editorial y Clásica en la compu en dos columnas
  (identidad a la izquierda sin fijar, módulos a la derecha; container query ≥ 1000 px).
- Módulos, tanda 1 (14/12/2026): producto sin foto con la huella como imagen ancha arriba y barra de compra liviana
  (botón del tamaño de su texto); reseñas con el promedio en una línea y "Ver en Google" como link; grupo de links con
  títulos de hasta 20 letras = tarjetas de a dos con el ícono grande (`is-grid`); galería de 2 fotos despareja (2fr 1fr)
  y de 1, apaisada; formulario de contacto cerrado con "Escribir un mensaje" (`formOpen`, 12 idiomas; abre y enfoca el
  nombre, el tiempo contra bots cuenta desde que se abre); cupón con "Vence hoy / mañana / en N días" en la última semana
  (`profile/lib/coupon.ts`, textos `expires*` en `UiStrings`, tests en `coupon.test.ts`).
- Módulos, tanda 2 (14/12/2026): link con detalle en hasta 2 líneas y, con mouse, la flecha aparece al pasar o
  enfocar (en el celular queda siempre); Horarios con la barra del día (00–24 h, tramos abiertos de hoy y lo que quedó
  de ayer pasada la medianoche, punto en la hora de ahora; `dayBar` en `profile/lib/schedule.ts`, decorativa); Ubicación
  con un mapa dibujado (`DrawnMap`: calles y pin con los colores del perfil, la forma sale de la dirección; no carga
  ningún mapa ni se conecta con nadie); encuesta con la barra del resultado vacía antes de votar (`.mp-poll-track`).
- Preguntas frecuentes y Contador (V1.1, `FEATURES.faqCountdown`, prendidos; `20261219000001_identity_faq_countdown.sql`,
  sólo los tipos; tests en `faq_countdown.test.sql`, `faqCountdown.test.ts` y `faq-countdown.spec.ts`): `faq` =
  `content.items` (hasta 20: `id` `[a-z0-9]{4,16}`, `q` ≤ 160, `a` ≤ 1000 con formato seguro, `en` opcional; `readFaq`
  en `profile/lib/faq.ts` vuelve a validar), plegables con `<details>` y "Lo que más tocan" cuenta cuál abren
  (`f:<id>`, nombrada en `clickItemLabel`); `countdown` = `content.date`/`time`/`timezone` (la del dispositivo de quien
  lo guarda) + texto y botón opcionales; `countdownTarget`/`countdownLeft` en `profile/lib/countdown.ts` (el mismo
  instante para todos los visitantes); cuando llega, no se muestra. Las unidades ("días", "hours"…) las da `Intl`
  (sin diccionario propio) y el número se achica con muchas cifras (`--mp-cd-len`). Chunk `FaqCountdownModules` +
  `faqCountdown.css`; editor `FaqEditor`; campo `time` y `help` en los campos de Studio.
- Avisos que insisten (15/12/2026, `20261220000001_life_reminders_insist.sql`, tests en
  `life_reminders_insist.test.sql`, `reminderPlan.test.ts`, `reminderActions.test.ts` y `reminders-insist.spec.ts`): si una
  tarea o un hábito sigue sin hacerse, vuelve a avisar según `user_settings.reminder_nag` (Life OS → Ajustes → Avisos):
  `off` una vez; `soft` (por defecto) tareas a los 15 min, 1 h, 3 h y a las 9 del día siguiente, hábitos +2 h y a las
  20; `strong` tareas cada 30 min (y a las 8) hasta 7 días. Las repeticiones nunca entre las 22 y las 8 (el primero
  sí). El plan está en la base (`life_task_reminder_due`/`life_habit_reminder_due`) y en `life/lib/reminderPlan.ts`
  (los mismos casos en los dos tests). Un solo reparto: `life_claim_reminders_core` (marca `reminded_at` /
  `life_habit_push_sent.last_at` y un `token` por aviso) para el push (`life_claim_due_reminders`, devuelve además
  `lang`, `token`, `repeat`) y la app abierta en la web (`useReminderClaims`: la pestaña líder llama a
  `life_claim_my_reminders` cada minuto; si la cuenta tiene push que anduvo hace < 5 min, no reparte). La app nativa
  programa las repeticiones en el teléfono (`useTaskReminders`/`useHabitReminders`, sólo nativa; hábitos con
  `life_my_habit_reminder_state`). Botones "Hecho" y "Posponer 1 h" (`REMINDER_LABELS` en `life-reminders/payload.ts`,
  12 idiomas; una repetición dice "Sigue pendiente" y vuelve a sonar): en la web `sw.ts` pospone con el token por
  `/api/reminder-snooze` sin abrir nada y "Hecho" abre `?hecho=<tipo>.<id>`; en la app nativa los dos abren la app
  (`reminderActionPath`). La pantalla de tareas o de hábitos tilda con `useReminderDone` y LifeShell pospone
  `?posponer=` con `life_snooze_my_reminder` (`hooks/useReminderActions.ts`). Toda tarea nueva con fecha avisa sola
  ("En el momento"; sin hora, a las 9); "Sin recordatorio" la apaga. En iPhone (web) los avisos no muestran botones.
  El mock de E2E reparte con las mismas reglas (`reminderPlan.ts`).
  Zonas horarias en la base: `life_valid_tz(text)` (forma IANA + que PostgreSQL la conozca; null si no), nunca
  `pg_timezone_names` en algo que corre seguido (lee todas las zonas del disco: era la consulta más lenta, ~1,5 s por
  minuto; `20261221000001_life_reminders_tz_fast.sql`, tests en `life_reminders_tz_fast.test.sql`).
- Muestra sólo en desarrollo: `/dev/design`. Contraste medido sobre `tokens.css` en `tests/unit/designTokens.test.ts`.

### Antes de cada tarea
- Leer `docs/design/DESIGN_SYSTEM.md` y `docs/v1/ROADMAP.md`.
- Si la tarea pide algo fuera del alcance del ROADMAP, avisar antes de hacerlo (va a la sección V1.1).

### Flujo
- Nunca pushear a `main`. Cada prompt va en su propia rama, partiendo de `main` actualizada: la que indica el prompt o,
  en Claude Code en la web, la rama asignada a la sesión (un PR por etapa).
- Sin `gh`: pushear la rama y dar el link `https://github.com/elevareluxury/menulife/pull/new/<rama>`.
- No mergear: lo hace el usuario después de probar el preview.
  **Excepción:** en modo piloto automático (`docs/v1/prompts/PILOTO-AUTOMATICO.md`), con acceso a GitHub (`gh` o la
  integración de GitHub de Claude Code), se crea el PR, se espera el CI y se mergea (merge commit) siguiendo ese archivo.
- Una migración se aplica en Supabase (el usuario la pega y confirma) **antes** de mergear.

### Verificación obligatoria antes de pushear (los mismos pasos del CI)
- `npx eslint` con la lista de carpetas de `.github/workflows/ci.yml`
- `npm test`
- `npm run build` (incluye `tsc -b`)
- `node scripts/check-bundle-budget.mjs`
- `npm run test:e2e`
- `npm run test:db` si hay migraciones
Reportar el resultado de cada uno. Si algo falla, arreglarlo antes de pushear.

### Código
- Colores, radios, sombras y tipografías solo desde las variables del sistema de diseño (`src/design`).
- Todo texto visible al usuario va por i18n, en los 12 idiomas (`es` es la fuente).
- Migraciones: nombre `YYYYMMDDHHMMSS_descripcion.sql`, idempotentes, con RLS, y con tests en `tests/db/`.
  Avisar en el resumen que hay que aplicarlas en Supabase.
- Funciones fuera de la V1 van detrás de `src/lib/features.ts`.
- No sumar dependencias sin justificarlo en el resumen (peso, mantenimiento, alternativa).
- Nada de contenedores con scroll interno ni `touch-action: none` en páginas públicas.
- Terceros nuevos (por ejemplo, reproductores embebidos) se suman a la política de privacidad en los 12 idiomas.

### Resumen al terminar
Rama y link del PR, commits, migraciones a aplicar, resultado de cada verificación, y qué probar en el celular.
