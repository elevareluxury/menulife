# Auditoría del panel del equipo (super-admin) para la salida mundial

Fecha: 06/12/2026. Revisión de sólo lectura del código (`src/modules/super-admin/`, `src/app/routes/super-admin.tsx`,
RPC `admin_*` en `supabase/migrations/`, textos en `src/i18n/app/admin/`, `docs/lanzamiento/soporte.md`,
`docs/seguridad/csam.md`, términos y privacidad en `src/i18n/app/legal/`). No se tocó la app, ni producción, ni Supabase.

La pregunta: **qué le falta al panel para abrir Mycen a todo el mundo** (con Business apagado) y, sobre todo,
**cómo atender a la gente (soporte) desde el panel**.

---

## 1. Resumen para el dueño (en criollo)

**Lo que ya está bien.** El panel es sólido para *moderar* y *mirar la salud del sistema*: buscar personas, ver la ficha
de una cuenta (sin ver su contenido privado), suspender y reactivar perfiles, denuncias de perfiles y de mensajes,
abuso sexual infantil con retención de evidencia, verificaciones, nombres reservados, errores, estado del sistema,
interruptores de emergencia, crecimiento y métricas. Todo pasa por funciones de la base que exigen ser del equipo **y**
haber puesto el código de dos pasos. Casi todo lo que hace el equipo queda anotado en una bitácora que nadie puede
borrar ni cambiar. Está preparado para millones de cuentas en lo pesado (fotos por hora, búsqueda con índices).

**Lo que falta: soporte.** Confirmado: **no hay bandeja de soporte en el panel.** Hoy todo llega a
`team@mycen.id` y se resuelve a mano, muchas veces entrando a Supabase (la consola técnica). Eso tiene tres problemas
para una salida mundial:

1. **No queda registro** de quién pidió qué, quién lo atendió, qué se hizo y en qué plazo. La ley (GDPR en Europa,
   LGPD en Brasil, la ley argentina 25.326, las leyes de EE. UU.) da plazos para contestar pedidos de datos o de
   borrado; los términos de Mycen prometen *5 días hábiles* para borrar y *10 días corridos* para acceder a los datos.
   Sin registro no se puede demostrar que se cumplió.
2. **Hay cosas que sólo se pueden hacer en Supabase**, con acceso total a la base: borrar una cuenta que no puede
   entrar, sacarle la verificación en dos pasos a alguien que perdió el celular (hoy esa persona queda **trabada del
   todo**: la base le bloquea todo hasta poner el código), ver si confirmó el email o con qué entra (Google, Apple,
   contraseña). Cada vez que alguien del equipo entra a Supabase para eso, corre más riesgo que con un botón del panel
   que hace una sola cosa y la anota.
3. **Los términos prometen cosas que el panel todavía no hace**: "cuando ocultamos o suspendemos algo te decimos qué,
   por qué y qué regla incumple, y podés pedir que lo revisemos de nuevo". Hoy el motivo de una suspensión es un texto
   libre que escribe el equipo (en su idioma, no en el de la persona), no hay botón para pedir la revisión y no se le
   manda ningún mail. Eso además es obligatorio en Europa (Reglamento de Servicios Digitales, DSA, art. 17).

**Lo que proponemos** (detalle en la sección 5): un área **"Soporte"** en el panel, en 3 entregas:

- **Entrega 1 — Bandeja de soporte.** Un formulario "Ayuda / Escribinos" dentro de la app (y uno público en
  `/soporte` para quien no puede entrar). Cada mensaje es una **consulta** con número, estado (nueva, en curso,
  esperando a la persona, resuelta), quién la atiende, notas internas y respuesta por mail desde el panel (Resend, el
  mismo proveedor de mails que ya usamos). Contadores de "sin contestar hace más de 24 h". Pedido de revisión de una
  suspensión desde Studio, que entra a la misma bandeja.
- **Entrega 2 — Acciones de soporte sobre la cuenta.** Ficha más completa (email confirmado, cómo entra, último
  ingreso, dos pasos, idioma y zona, retención legal, Spaces archivados), y botones con confirmación y bitácora para:
  reenviar el mail de confirmación, mandar el mail para cambiar la contraseña, **sacar la verificación en dos pasos**
  (con prueba de identidad), **borrar la cuenta a pedido** y **registro de pedidos de datos** con su fecha límite.
- **Entrega 3 — Roles y ordenamiento.** Separar "soporte" de "administrador" (quien atiende consultas no necesita poder
  apagar el registro de cuentas ni levantar una retención legal), respuestas preparadas en los 12 idiomas, notas sobre
  una cuenta, motivos de suspensión por regla (traducidos a la persona) y retención de lo viejo.

**Prioridades** (sección 4): **P0** = antes o el día de abrir; **P1** = primeras semanas; **P2** = más adelante.

| P0 (antes de abrir) | P1 (primeras semanas) | P2 (después) |
|---|---|---|
| Bandeja de soporte mínima con número, estado y respuesta por mail | Roles: soporte vs. administrador | Informe de transparencia (números de moderación) |
| Sacar los dos pasos a quien perdió el celular, desde el panel | Reenviar confirmación / mandar cambio de contraseña desde el panel | "Ver como" la persona (no recomendado; alternativa segura) |
| Motivo de suspensión por regla + aviso por mail + "Pedir revisión" | Exportar los datos de quien no puede entrar | Mails entrantes directo a la bandeja |
| Registro de pedidos de datos con fecha límite + borrar cuenta desde el panel con bitácora | Respuestas preparadas en 12 idiomas, notas en la cuenta | Paneles de Business (legado) ordenados o escondidos |
| Ficha de cuenta completa y registro de "quién miró esta cuenta" | Denuncias con email opcional del denunciante, derechos de autor y privacidad | Colores del panel con el sistema de diseño |
| Arreglos chicos: confirmar antes de suspender, bitácora que falta, contadores | Registro de pedidos de autoridades y retención "por pedido legal" | Doble aprobación para borrar cuentas |
| | Listas con "cargar más" (hoy cortan en 200) y retención de denuncias viejas | |

---

## 2. Inventario del panel (pantalla por pantalla)

Acceso: `/super-admin/*` → `SuperAdminPage` (exige sesión con rol `super_admin`) → `AdminMfaGate` (dos pasos) →
`SuperAdminLayout`. En la base, `mycen_assert_admin()` / `mycen_is_admin()` exige estar en `super_admins` **y** una
sesión `aal2` (salvo el escape `mycen_security_settings.admin_mfa = 'off'`, sólo por SQL). Todas las `admin_*` revisadas
tienen `revoke … from public, anon` y `grant … to authenticated`. Hay **un solo rol** (super-admin): no hay "soporte"
ni "moderador".

### Mycen

| Pantalla | Qué hace | RPC | Observaciones |
|---|---|---|---|
| Resumen `/super-admin` (`HomeTab`) | Cuentas, publicados, Life OS activo, verificadas, suspendidas, "Para revisar", barras de 30 días. Debajo, el resumen viejo de Business si está prendido | `admin_overview` (foto horaria) | El bloque de Business (`SuperDashboard`) lee tablas directo y tiene textos fijos; sólo con Business prendido. OK. |
| Estado `/estado` (`EstadoTab`) | Semáforo de base, web, seguridad, tareas, uso; interruptores de emergencia; ajustes | `admin_system_status`, `admin_security_selfcheck`, `admin_push_status`, `admin_set_status_setting`, `admin_set_site_flag` | Ajustes e interruptores quedan en bitácora. El interruptor pide confirmación sólo al apagar (bien). |
| Crecimiento `/crecimiento` | DAU/WAU/MAU, retención, embudo, adopción, CSV | `admin_growth_*` (fotos) | OK. Sólo lectura. |
| Personas `/personas` (`PeopleTab`) | Buscar por email, usuario, nombre o id; ficha con Spaces, denuncias, mensajes, suscriptores, cantidades de Life OS; verificar, suspender, borrar fotos de una cuenta suspendida, retención legal | `admin_search_accounts` (≤ 100), `admin_account_detail`, `admin_get_legal_hold`, `admin_set_verified`, `admin_set_suspension`, `admin_log_media_purge`, `admin_release_legal_hold`, Edge `quarantine-held-files` | **Suspender y verificar/quitar verificación no piden confirmación**; el motivo es opcional y libre. La ficha **no muestra**: email confirmado, proveedores (Google/Apple/contraseña), dos pasos, idioma, zona, si la cuenta está bloqueada. **Mirar una ficha no queda registrado** (es lectura de datos personales). Sin acciones de soporte (ver §3). `life.last_activity` sólo mira Brain y Dinero. |
| Denuncias `/denuncias` (`ReportsTab`) | Perfiles y proyectos denunciados (abiertas/resueltas), descartar, suspender, abuso sexual infantil; mensajes reportados por dueños; lista de suspendidos | `admin_list_reports` (≤ 200), `admin_list_suspended` (**sin tope**), `admin_resolve_report`, `admin_csam_action`, `admin_list_message_reports` (≤ 200), `admin_resolve_message_report` | **Resolver una denuncia de mensaje no queda en la bitácora** (la tabla `profile_message_reports` no tiene el disparador `mycen_audit`). Suspender sin confirmación. La nota del equipo pasa a ser el "Motivo" que ve la persona en Studio (texto libre, idioma del equipo). Denuncias anónimas: no hay forma de avisarle al denunciante qué se decidió. Sin motivos "derechos de autor" ni "datos personales/privacidad". |
| Verificaciones `/verificaciones` | Aprobar/rechazar pedidos | `admin_list_verifications` (≤ 200), `admin_resolve_verification`, `admin_set_verified` | En bitácora. Sin aviso por mail a la persona (lo ve en Studio). |
| Nombres reservados `/reservas` | Reservar usuarios para talentos/marcas | `admin_list/save/delete_talent_reservation` (≤ 1000) | En bitácora; borrar pide confirmación. OK. |
| Errores `/errores` | Errores agrupados, estado | `admin_list_errors` (≤ 200), `admin_error_summary`, `admin_set_error_status` | En bitácora. OK. |
| Producto `/producto` | Métricas de producto y origen de registros | `admin_product_metrics`, `admin_signup_sources` | Sólo lectura. OK. |
| Actividad `/actividad` | Bitácora del equipo, de a 50 con "cargar más" | `admin_list_audit` | Bien paginada. No muestra lecturas (no se anotan). |
| Landing `/landing` | Links de demo/contacto, interruptor de Business | tabla `site_config` directo, `admin_set_site_flag` | **Textos sólo en español** (no usa `useAdminT`). Cambios de `site_config` **no quedan en bitácora**. |
| Testimonios `/testimonios` | Alta/edición/baja de testimonios de la landing | tabla `testimonials` directo, bucket `restaurant-assets` | **Sólo en español**, **borrar sin confirmación**, **sin bitácora** (lo que se publica en la landing lo cambia cualquiera del equipo sin rastro). |

### Business (plegado; Business está apagado)

Negocios, Solicitudes, Métricas, Planes, Sistema, Feature flags, Tester: leen y escriben tablas de Business directo,
textos en español, y la acción "Ver como negocio" (`RestaurantDetailModal.impersonate` + `ImpersonationBanner`) anota en
la tabla vieja `admin_logs` **desde el navegador** (se puede falsear y no está en ninguna migración del repo), no en
`admin_audit_log`. Con Business cerrado en la base (`20261123000001`) estas pantallas no deberían usarse; ver P2.

### Lo que el panel no tiene (confirmado)

- Ninguna tabla ni pantalla de soporte (`grep` de `support_`, `ticket`, `contact_support` en `src/` y migraciones: nada
  relacionado). La ayuda pública `/soporte` sólo dice "escribinos a team@mycen.id".
- Ninguna acción sobre la cuenta de Supabase Auth desde el panel (confirmación, contraseña, dos pasos, bloquear, borrar).
  `docs/lanzamiento/soporte.md` manda a "Supabase → Authentication → Users" y a "Storage" para esto.
- Ningún caso de "perdí el celular / dos pasos" en `soporte.md`, aunque la app ofrece los dos pasos a todos
  (`MfaSettingsCard`) y el texto de acceso dice "¿Perdiste el celular? Escribinos a team@mycen.id".

---

## 3. Soporte: qué necesita una app de consumo mundial y qué hay hoy

| Capacidad | ¿Existe? | Comentario |
|---|---|---|
| Buscar cuenta por email / usuario / nombre / id | **Sí** | `admin_search_accounts`, con índices. |
| Estado de la cuenta: email confirmado, proveedores, último ingreso, dos pasos, idioma, zona | **Parcial** | Sólo último ingreso y fecha de alta. El resto, en Supabase. |
| Spaces, suspensión, retención legal | **Sí** | Ficha + `admin_get_legal_hold`. Spaces archivados se ven pero no se restauran desde el panel (la persona sí puede, en Studio). |
| Reenviar mail de confirmación | No | La persona puede pedirlo en `/login` ("Reenviar el mail"). Falta para el equipo. |
| Mandar mail para cambiar contraseña | No | La persona puede pedirlo sola. Falta para el equipo. |
| Sacar los dos pasos a quien perdió el celular | **No (sólo SQL)** | Crítico: con un factor verificado y sesión sin código, `mycen_pre_request` responde `MFA_REQUIRED` a todo. Supabase no tiene códigos de recuperación. |
| Cambiar/liberar un username (marca, suplantación) | No | Hoy: tabla `reserved_usernames` + archivo del código, o SQL. |
| Restaurar un Space archivado | No (la persona puede) | Bajo valor para el equipo. |
| Exportar los datos de una persona (acceso GDPR/LGPD) | No (la persona puede, desde Studio/Life OS) | Falta para quien no puede entrar. |
| Borrar cuenta a pedido con rastro | **No (Supabase a mano)** | Sin registro del pedido ni de la ejecución. El procedimiento manual de `soporte.md` todavía dice borrar la carpeta `profile-media` a mano (hoy también hay `profile-files`, PDF). |
| Derechos de autor (DMCA) y contranotificación | No | Los términos lo describen; el panel no tiene motivo ni flujo. |
| Revisión de una suspensión (apelación) | No | Prometido en los términos. |
| Bandeja de soporte (consultas con estado, asignación, notas, respuesta por mail) | **No** | Todo en el mail `team@mycen.id`. |
| Respuestas preparadas en 12 idiomas | Parcial | `soporte.md` tiene 8 casos en español e inglés, fuera del panel. |
| Plazos (consultas sin contestar, pedidos de datos por vencer) | No | Sólo "denuncias abiertas > 24 h" en Estado. |
| Roles (soporte vs. administrador, mínimo privilegio) | No | Un solo rol con todo. |
| "Ver como" la persona | No (sólo Business, legado) | Ver §4, P2: no recomendado. |
| Notas internas sobre una cuenta | No | |
| Registro de pedidos de datos con fecha límite | No | |

---

## 4. Hallazgos priorizados

Formato: **qué** · **por qué** · **diseño mínimo**. Convenciones para todo lo nuevo: tablas con RLS prendido y **sin
políticas** (`revoke all … from public, anon, authenticated`); sólo RPC `security definer` con
`set search_path = public, extensions, pg_temp`, `perform mycen_assert_admin()` (o la versión por rol de P1-1),
`revoke … from public, anon` y `grant … to authenticated`; cada escritura del equipo anota en `admin_audit_log`; textos
en `src/i18n/app/admin/<12 idiomas>.ts`; tests en `tests/db/*.test.sql` y `tests/e2e/*.spec.ts`; RPC pesadas en
`mycen_account_rate_limit_for`; RPC públicas nuevas en `mycen_rate_limit_for`, `mycen_mfa_pending_rpc_allowed`, el mock de
E2E y la lista de CLAUDE.md.

### P0 — antes o el día de abrir

**P0-1. Bandeja de soporte mínima.**
- *Por qué:* lo pide el dueño; con miles de personas por día, un buzón de mail compartido pierde consultas, no muestra
  quién está atendiendo cada una ni cuánto hace que espera. Además los pedidos legales (datos, borrado, revisión) tienen
  plazo y hay que poder demostrar que se cumplió.
- *Diseño:* Entrega 1 de la §5 (tablas `support_tickets`, `support_messages`; formulario en la app y en `/soporte`;
  pantalla Soporte; respuesta por mail con Resend; contadores en `admin_pending_counts`).

**P0-2. Sacar la verificación en dos pasos a quien perdió el celular.**
- *Por qué:* la app ofrece los dos pasos a todos y la base bloquea todo sin el código. Supabase no da códigos de
  recuperación. Hoy se resuelve con `delete from auth.mfa_factors` en el SQL Editor: es acceso total a la base para una
  tarea chica, sin bitácora y sin prueba de identidad. Además es la puerta favorita para robar cuentas ("perdí el
  celular, sacámelo"), así que la prueba de identidad es obligatoria.
- *Diseño:* RPC `admin_reset_mfa(p_user_id uuid, p_ticket_id uuid, p_confirm_email text)`: exige que el ticket esté
  vinculado a esa cuenta y con identidad comprobada (ticket creado con sesión, o "confirmación por mail" de la Entrega 2),
  que `p_confirm_email` coincida con el email de la cuenta, borra `auth.mfa_factors` de esa persona (y sus
  `auth.mfa_challenges` en cascada), anota `mfa_reset` en la bitácora con el ticket, y la Edge Function de soporte manda
  un mail a la cuenta ("Sacamos la verificación en dos pasos de tu cuenta; si no fuiste vos, contestá este mail"). No
  devuelve nada sensible. Caso nuevo en `soporte.md`.

**P0-3. Motivo de suspensión por regla, aviso por mail y "Pedir revisión".**
- *Por qué:* DSA art. 17 (vale para cualquier servicio que aloja contenido, también micro empresas): hay que darle a la
  persona un "statement of reasons" claro: qué se restringió, por qué, qué regla, si fue con herramientas automáticas, y
  cómo reclamar. Los términos de Mycen ya lo prometen ("te decimos qué, por qué y qué regla incumple, y podés pedir que lo
  revisemos"). Hoy: texto libre opcional, en el idioma del equipo, sin aviso y sin botón de revisión. El art. 20
  (sistema interno de reclamos) no es obligatorio para micro y pequeñas empresas (art. 19), pero los términos lo
  prometen igual: hay que cumplirlo.
- *Diseño:* columna `profiles.suspension_rule text` con los mismos códigos que las denuncias (`spam`, `scam`,
  `impersonation`, `hate`, `violence`, `sexual`, `illegal`, `copyright`, `privacy`, `other`) + `suspension_reason` queda
  como detalle opcional. `admin_set_suspension` y `admin_resolve_report` pasan a pedir la regla (obligatoria al
  suspender). Studio muestra el motivo **traducido** (`moderation.rules.<código>` en `src/i18n/app/studio/*`, 12 idiomas)
  + el detalle + botón **"Pedir revisión"** → `support_create_ticket(kind 'appeal', profile_id)`. Mail a la persona en su
  idioma (`user_metadata.locale`) al suspender, **salvo** abuso sexual infantil (`csam.md`: no avisar). Revertir desde
  una apelación anota `space_unsuspended` con `details.appeal_ticket`.

**P0-4. Registro de pedidos de datos con fecha límite + borrar la cuenta desde el panel.**
- *Por qué:* GDPR art. 12, 15 y 17 (un mes), LGPD art. 18–19 (15 días para el acceso completo), ley 25.326 (10 días
  corridos acceso, 5 hábiles borrar; es lo que promete la privacidad de Mycen), CCPA (45 días). Hay que poder probar
  qué se pidió, cuándo y cuándo se cumplió. Hoy el borrado a pedido es manual en Supabase, sin registro, y el
  procedimiento escrito se olvida los PDF (`profile-files`).
- *Diseño:* los pedidos de datos son tickets con `kind in ('data_access','data_erasure','data_rectification')` y
  `due_at` calculado por la base (el plazo más estricto que prometemos: acceso 10 días corridos; borrar/corregir 5 días
  hábiles; contador en rojo al acercarse). Borrar: Edge Function `admin-support` acción `delete_account` (service role)
  que verifica con la sesión del que llama (`admin_support_can('delete_account', user)`), revisa sin retención legal ni
  negocio, borra fotos y PDF de ambos buckets, y llama a `admin_delete_account(p_user_id, p_ticket_id, p_confirm_email)`
  que anota en `mycen_erasure_log` (sólo hashes con sal del id y del email, fecha, ticket, quién; sin datos personales) y
  en la bitácora `account_deleted`, y borra `auth.users` igual que `delete_my_account`. En la pantalla: escribir el email
  de la cuenta para confirmar.

**P0-5. Ficha de cuenta completa y registro de quién la miró.**
- *Por qué:* para atender hace falta ver si confirmó el email, con qué entra, si tiene dos pasos, idioma y zona (para
  contestar en su idioma y entender horarios). Y mirar la ficha de alguien es tratar sus datos personales: ISO 27001 /
  SOC 2 y el principio de responsabilidad del GDPR piden poder decir quién accedió a qué.
- *Diseño:* ampliar `admin_account_detail` con `email_confirmed_at`, `providers` (de `auth.identities.provider`, sin
  tokens), `mfa` (cantidad y tipo de factores verificados, nunca secretos), `banned_until`, `locale` (de
  `user_metadata.locale` y `user_settings.language`), `timezone`, `legal_hold` (motivo y fecha), `open_tickets`. Pasarla
  a `volatile` y anotar `account_viewed` en la bitácora (una vez por persona del equipo, cuenta y hora para no llenarla).

**P0-6. Arreglos chicos que conviene hacer ya.**
- Confirmación antes de suspender (Personas y Denuncias), de quitar la verificación y de borrar un testimonio.
- Bitácora para `admin_resolve_message_report` (sumar `profile_message_reports` al disparador `mycen_audit`), para
  `testimonials` y `site_config` (disparador `mycen_audit` en insert/update/delete).
- `admin_pending_counts` cuenta también mensajes reportados (y, con la Entrega 1, consultas sin contestar).
- `soporte.md`: caso "perdí el celular" y borrado manual incluyendo `profile-files` (hasta que exista el botón).

### P1 — primeras semanas

**P1-1. Roles: soporte, moderación, administración.** *Por qué:* mínimo privilegio (ISO 27001 A.5.15/A.8.2, SOC 2
CC6.3). Quien contesta consultas no tiene que poder apagar el registro de cuentas, levantar una retención legal ni ver
Producto. *Diseño:* `super_admins.role text not null default 'admin' check (role in ('owner','admin','moderator','support'))`;
`mycen_admin_role()` y `mycen_assert_role(variadic text[])` (con aal2, igual que `mycen_is_admin`); cada `admin_*` declara
sus roles (soporte: bandeja, ficha, reenviar mails, dos pasos con ticket; moderación: denuncias, suspensiones,
verificaciones; admin/owner: todo; levantar retención y borrar cuentas: sólo owner/admin). El menú esconde lo que el
rol no puede (la base igual lo frena). Cambiar roles: sólo `owner`, en bitácora.

**P1-2. Reenviar confirmación y mandar "cambiar contraseña" desde el panel.** *Por qué:* casos 1 y 2 de `soporte.md`, los
más comunes. *Diseño:* acciones `resend_confirmation` y `send_recovery` de la Edge Function `admin-support`
(service role; usa la API de administración de Supabase Auth para generar el link y lo manda con las mismas plantillas, o
el endpoint estándar de reenvío; verificar en la implementación que el CAPTCHA no lo bloquee). Bitácora
`auth_email_sent {type}`. Límite: 3 por cuenta y hora.

**P1-3. Exportar los datos de quien no puede entrar.** ✅ *Hecho (20261217000001).* *Por qué:* GDPR art. 15/20 cuando la persona perdió el acceso.
*Diseño:* acción `export_account` en `admin-support` que arma el mismo JSON que "Descargar mis datos" (con `readAll`) y
lo deja en un bucket privado `mycen-exports` con link firmado de 7 días que se manda **al email de la cuenta** (nunca al
que escribió desde otro mail). El diario privado entra (es dato personal de la persona) pero el equipo no lo ve: el
archivo no se abre en el panel. Bitácora `account_exported`; se borra solo a los 7 días.

**P1-4. Respuestas preparadas en 12 idiomas y notas en la cuenta.** *Diseño:* `src/i18n/app/admin/macros/<idioma>.ts`
(tipado, el español manda; los 8 casos de `soporte.md` + dos pasos, apelación, derechos de autor, pedido de datos);
el panel elige el idioma de la persona y deja editar antes de mandar. Notas: `support_account_notes (user_id, body ≤ 2000,
author, created_at)` con `admin_add_account_note` / listado en la ficha (bitácora `account_note_added`).

**P1-5. Denuncias que cumplan "notice and action" (DSA art. 16) y derechos de autor.** ✅ *Hecho (20261217000001).* *Por qué:* el aviso tiene que
poder incluir explicación, link exacto, nombre y email del denunciante (salvo abuso infantil) y una declaración de buena
fe; si deja email hay que avisarle la decisión (art. 16.5). DMCA exige firma y declaración bajo pena de perjurio y
contranotificación. *Diseño:* `report_profile` acepta `p_contact_email` opcional y motivos `copyright` y `privacy`
(check + diccionario del perfil en 12 idiomas). `copyright` lleva al formulario de soporte (kind `copyright`, campos
obligatorios: obra, link, titular, declaración). Al resolver una denuncia con email, la Edge Function manda el
resultado (plantilla en 12 idiomas). Contranotificación = apelación con kind `copyright_counter`.

**P1-6. Pedidos de autoridades y retención "por pedido legal".** ✅ *Hecho (20261217000001).* *Por qué:* `mycen_legal_holds.reason` ya admite
`legal_request` pero no hay RPC ni registro. Policía, juzgados y autoridades de datos piden información o conservación;
hay que registrar qué se pidió, qué se entregó y cuándo. *Diseño:* tabla `legal_requests` (autoridad, país, tipo
preservación|datos|retiro, referencia, recibido, plazo, estado, cuentas afectadas, qué se entregó, notas) +
`admin_save_legal_request` / `admin_list_legal_requests` + `admin_set_legal_hold(p_user_id, 'legal_request', p_request_id)`.
Sólo owner/admin. Bitácora. Contadores para el informe de transparencia.

**P1-7. Listas que cortan en 200 y lista de suspendidos sin tope.** `admin_list_reports`, `admin_list_message_reports`,
`admin_list_errors`, `admin_list_verifications` devuelven las 200 más nuevas sin "cargar más": con más de 200 abiertas,
las más viejas (las más urgentes) no se ven. `admin_list_suspended` no tiene tope (crece para siempre). *Diseño:* parámetro
`p_before timestamptz` + `p_limit` como `admin_list_audit`, orden "más viejas primero" en abiertas, botón "cargar más".

**P1-8. Retención de denuncias, mensajes reportados, verificaciones y consultas.** *Por qué:* `mycen_purge_expired()` no
borra `profile_reports`, `profile_message_reports` (guardan el contacto y el texto del mensaje de un tercero),
`verification_requests` ni (cuando existan) las consultas. GDPR art. 5.1.e (no guardar más de lo necesario). *Diseño:*
sumar a `mycen_purge_expired`: denuncias y mensajes reportados resueltos hace más de 2 años → borrar (o vaciar
`message`, `sender_contact`, `details`); verificaciones resueltas > 2 años; consultas cerradas > 2 años (salvo con
retención legal o pedido de datos, que quedan 3 años como prueba). Actualizar `docs/seguridad/sgsi/05-retencion.md`.

**P1-9. Bloquear el acceso de una cuenta (no sólo esconder el perfil).** *Por qué:* hoy suspender esconde el perfil pero
la persona sigue entrando, mandando denuncias, mensajes y usando la app (bots, spam). *Diseño:* acción `ban` / `unban`
en `admin-support` con la API de administración (`ban_duration`), motivo por regla, bitácora `account_banned`; se ve en
la ficha (`banned_until`).

**P1-10. Cambiar o liberar un username.** ✅ *Hecho (20261217000001).* *Por qué:* marcas y suplantación. *Diseño:* `admin_rename_username(p_profile_id,
p_new, p_ticket_id)` reutilizando `mycen_validate_username` y la historia de usernames; bitácora `username_changed`.

### P2 — más adelante

- **Informe de transparencia** (DSA art. 15; las micro y pequeñas empresas están exentas por el art. 15.2, pero sirve
  para la confianza y para App Store/Play): `admin_moderation_stats(p_from, p_to)` con denuncias por motivo, medidas,
  tiempo medio, apelaciones y cuántas se revirtieron, pedidos de autoridades, denuncias de abuso infantil hechas
  (sólo cantidades). Pantalla con CSV.
- **"Ver como" la persona:** no recomendado. Riesgos: ver contenido privado (diario, dinero, mensajes), hacer cambios
  en su nombre, y que una sesión robada del equipo se convierta en acceso a todas las cuentas. Alternativa segura: la
  ficha + "Abrir perfil" público + una vista previa de sólo lectura del Space armada con `ProfileView` a partir de la
  versión de trabajo (`admin_preview_space(p_profile_id)`, bitácora `space_previewed`), nunca con la sesión de la
  persona y nunca Life OS.
- **Mails entrantes directo a la bandeja:** que una respuesta por mail a una consulta se sume sola (Resend tiene
  recepción de mails con webhook; si no, reenvío desde la casilla de `team@`). Mientras tanto: la persona contesta desde
  "Mis consultas" en la app o el equipo pega la respuesta.
- **Doble aprobación** para borrar cuentas, levantar retenciones y pedidos de autoridades (dos personas del equipo).
- **Business (legado):** con Business apagado, esconder el grupo del menú (hoy plegado), pasar "Ver como negocio" a
  `admin_audit_log` o sacarlo, traducir o borrar `SuperDashboard`, `ImpersonationBanner` (textos fijos).
- **Colores del panel:** las pantallas de Mycen usan hex fijos (`#0A0D12`, `#F5F7FA`…), no las variables `--my-*` del
  sistema de diseño (regla de CLAUDE.md). Migrar al pasar por cada pantalla.
- Landing y Testimonios con textos en 12 idiomas (`useAdminT`).
- `life.last_activity` de la ficha: sumar hábitos, diario (sólo la fecha) y cierres del día.

---

## 5. Propuesta: área "Soporte" en el panel (3 PRs)

### Cómo se ve para la gente

- **Dentro de la app:** Studio → Ajustes y Life OS → Ajustes suman "Ayuda" → hoja con tema (Cuenta y acceso, Mi
  perfil, Life OS, Pagos/otros, Denunciar un problema legal, Mis datos), texto (10–4000), captura opcional (imagen ≤ 5 MB
  en bucket privado `support-files`) y se adjuntan solos: versión de la app, plataforma, idioma, zona, ruta actual. La
  pantalla "Mis consultas" muestra estado y respuestas.
- **Sin poder entrar:** `/soporte` suma un formulario corto (email, tema, texto, CAPTCHA Turnstile) para quien no puede
  entrar o ya no tiene cuenta; también `/eliminar-cuenta` → "Pedir que la borren".
- **Suspendido:** el aviso de Studio suma "Pedir revisión".
- Todas las respuestas llegan por mail desde `team@mycen.id` con el número (`[Mycen #M-1042]`) y en el idioma de la
  persona.

### Cómo se ve para el equipo

- Menú Mycen → **Soporte** (`/super-admin/soporte`, 2.º después de Resumen; en la barra del celular en lugar de
  Errores), con contador de "sin contestar".
- Lista con filtros: Nuevas · Mías · Esperando a la persona · Por vencer · Resueltas; por tipo (consulta, revisión,
  pedido de datos, derechos de autor, autoridad); búsqueda por email, número o usuario. Cada fila: número, tipo, idioma,
  hace cuánto, quién la tiene, y un semáforo de plazo (primera respuesta 24 h; pedidos de datos con su fecha límite).
- Ficha de la consulta: conversación, notas internas (amarillas, nunca salen), "Tomar", "Asignar a…", cambiar estado,
  respuesta con respuestas preparadas en el idioma de la persona, y a la derecha **la cuenta vinculada** (resumen de
  Personas) con las acciones de soporte (Entrega 2), cada una con confirmación y anotada con el número de la consulta.
- Identidad: si la consulta llegó con sesión, la cuenta queda vinculada y comprobada. Si llegó por el formulario público,
  "Sin comprobar": el botón "Comprobar identidad" manda un link de un solo uso **al email de la cuenta**; al tocarlo, la
  consulta pasa a "comprobada". Sin eso, las acciones sensibles (dos pasos, borrar, exportar) no se habilitan.

### PR 1 — Bandeja de soporte (P0-1, parte de P0-3 y P0-6)

- Migración `YYYYMMDDHHMMSS_support_inbox.sql`:
  - `support_tickets` (id uuid, `number bigint` de una secuencia, `user_id uuid null` → `auth.users on delete set null`,
    `email text` (minúsculas ≤ 254), `kind` check (`question`, `appeal`, `data_access`, `data_erasure`,
    `data_rectification`, `copyright`, `copyright_counter`, `legal`, `bug`), `topic`, `locale` (12 idiomas),
    `status` check (`new`, `open`, `waiting_user`, `resolved`, `closed`), `priority` (`normal`, `urgent`),
    `assignee uuid null`, `profile_id uuid null` (apelaciones), `identity_verified_at`, `first_response_at`,
    `due_at`, `context jsonb` (app, plataforma, ruta; claves fijas), `created_at`, `updated_at`, `resolved_at`).
    Índices por `(status, created_at)`, `(assignee, status)`, `(user_id)`, `(lower(email))`.
  - `support_messages` (ticket_id, `author` check (`user`, `team`, `note`), `author_id`, `body` 1–8000,
    `attachments jsonb` (rutas del bucket privado), `email_status` (`pending`, `sent`, `failed`), `created_at`).
  - RLS prendido, sin políticas, `revoke all` para todos.
  - RPC de la persona: `support_create_ticket(p_kind, p_topic, p_body, p_context, p_profile_id)` (con sesión: usa su
    email y su idioma; 5 por cuenta y día; apelación sólo de un Space propio suspendido), `support_my_tickets()`,
    `support_reply(p_ticket_id, p_body)`. Pública: `submit_support_request(p_email, p_kind, p_topic, p_body, p_locale,
    p_captcha_ok)` (3 por IP y día con `mycen_rate_limit_for`, trampa para bots como `submit_profile_message`, responde
    siempre "ok" sin decir si el email tiene cuenta; se suma a `mycen_mfa_pending_rpc_allowed` y al mock de E2E).
    `due_at` lo calcula la base (24 h primera respuesta; pedidos de datos: 10 días corridos acceso, 5 hábiles
    borrar/corregir).
  - RPC del equipo: `admin_list_tickets(p_filter, p_kind, p_q, p_before, p_limit)` (paginada),
    `admin_ticket_detail(p_ticket_id)` (anota `ticket_viewed` una vez por hora), `admin_update_ticket(p_ticket_id,
    p_status, p_assignee, p_priority)`, `admin_add_ticket_note(p_ticket_id, p_body)`, `admin_queue_ticket_reply(p_ticket_id,
    p_body)` (deja el mensaje `pending`; lo manda la Edge Function), `admin_support_counts()`; `admin_pending_counts`
    suma `tickets` y `message_reports`. Todas con `mycen_assert_admin()`, `revoke … from public, anon`.
  - Bitácora: disparador `mycen_audit` en `support_tickets` (cambio de estado, asignación) + inserts explícitos
    `ticket_reply_sent`, `ticket_note_added`.
  - Columna `profiles.suspension_rule` + `admin_set_suspension`/`admin_resolve_report` con regla obligatoria al suspender
    (P0-3).
- Edge Function `support-mail` (patrón de `quarantine-held-files`): con la sesión del que llama verifica en la base,
  manda por Resend (`RESEND_API_KEY` como secreto de Supabase; `From: Mycen <team@mycen.id>`, `Reply-To:
  team@mycen.id`, asunto con el número, texto plano + HTML simple en paleta Amanecer), marca `sent`/`failed`. También
  la usa el aviso de suspensión.
- App: hoja "Ayuda" + "Mis consultas" (Studio y Life OS), formulario en `/soporte`, "Pedir revisión" en Studio;
  pantalla `SupportTab` (`/super-admin/soporte`) con lista, ficha y respuesta. Textos en `admin`, `studio`, `life` y
  `legal` (12 idiomas). Privacidad: "Consultas de soporte" (qué se guarda, Resend, plazo) en 12 idiomas; SGSI
  (tratamiento nuevo, retención).
- Tests: `tests/db/support_inbox.test.sql` (sin acceso directo a las tablas, topes, "ok" a bots, plazo calculado, sólo el
  equipo con aal2 lista, apelación sólo de Space propio suspendido, bitácora), `tests/e2e/support.spec.ts` (crear desde
  la app y desde `/soporte`, responder desde el panel con el mail simulado, axe en los dos temas, 320 px).

### PR 2 — Acciones de soporte sobre la cuenta (P0-2, P0-4, P0-5, P1-2, P1-3, P1-9)

- Migración `YYYYMMDDHHMMSS_support_account_actions.sql`: `admin_account_detail` ampliada y `volatile` con
  `account_viewed`; `admin_reset_mfa`; `admin_delete_account` + `mycen_erasure_log` (hashes con sal, sin datos
  personales; 3 años en `mycen_purge_expired`); `support_identity_tokens` (hash del token, ticket, vence en 24 h, un
  uso) + `support_confirm_identity(p_token)` (pública, en `mycen_rate_limit_for`); `admin_support_can(p_action, p_user_id,
  p_ticket_id)` que usa la Edge Function. Topes en `mycen_account_rate_limit_for` (p. ej. `admin_reset_mfa` 10/h,
  `admin_delete_account` 10/h).
- Edge Function `admin-support` (service role, verificación con la sesión del que llama como `quarantine-held-files`):
  `resend_confirmation`, `send_recovery`, `send_identity_check`, `export_account`, `delete_account` (borra fotos y PDF de
  los dos buckets primero, respeta retención y negocio), `ban`/`unban`. Cada una anota en la bitácora con el ticket.
- App: panel derecho de la ficha de consulta y botones en Personas, con confirmación (escribir el email de la cuenta para
  borrar o sacar los dos pasos). `soporte.md` actualizado (los casos dicen qué botón usar).
- Tests: `tests/db/support_account_actions.test.sql` (sin ticket comprobado no se puede, retención legal frena el
  borrado, el log no guarda email en claro, bitácora con el ticket), `tests/e2e/support-actions.spec.ts`.

### PR 3 — Roles, respuestas preparadas y orden (P1-1, P1-4, P1-7, P1-8, P0-6)

- `super_admins.role` + `mycen_assert_role`, cada `admin_*` con sus roles, menú según el rol, `owner` cambia roles.
- `src/i18n/app/admin/macros/<idioma>.ts` (12), notas de la cuenta, `p_before` en las listas que cortan en 200, tope a
  `admin_list_suspended`, retención nueva en `mycen_purge_expired`, disparadores de bitácora en `testimonials`,
  `site_config` y `profile_message_reports`, confirmaciones que faltan.
- Tests: `tests/db/admin_roles.test.sql` (soporte no puede apagar interruptores ni levantar retenciones; moderación no
  ve la bandeja de datos), `tests/e2e/admin-roles.spec.ts`.

---

## 6. Cumplimiento y operación (para abrir en todo el mundo)

| Tema | Estado | Qué falta |
|---|---|---|
| DSA art. 16 (avisos de contenido ilegal) | Parcial: "Denunciar" anónimo con motivos | Email opcional del denunciante, explicación y declaración de buena fe, aviso de la decisión (P1-5). |
| DSA art. 17 (motivo de cada medida a la persona afectada) | Parcial: Studio muestra un texto libre | Regla traducida, si hubo herramienta automática (hoy nunca suspende sola), cómo reclamar, mail (P0-3). |
| DSA art. 20 (reclamo interno) | No | Exento para micro/pequeñas (art. 19) pero prometido en los términos → "Pedir revisión" (P0-3). |
| DSA art. 15/24 (transparencia) | No | Exento para micro/pequeñas; recomendado igual (P2). Confirmar con abogado el tamaño de la empresa. |
| DSA art. 18 (aviso a autoridades si hay riesgo para la vida) | Procedimiento en `soporte.md` | Registro de pedidos/avisos a autoridades (P1-6). |
| GDPR/LGPD/25.326/CCPA (acceso, borrado, plazos) | La persona puede exportar y borrar sola | Registro con plazos, borrar y exportar a pedido con rastro (P0-4, P1-3). |
| DMCA | Términos con el procedimiento | Motivo, formulario y contranotificación (P1-5); agente DMCA registrado (`legal-mundial.md`). |
| Abuso sexual infantil | Bien: suspende todo, cierra denuncias, retención, evidencia privada, pasos a seguir, bitácora | Guardar el número de denuncia a NCMEC/UFECI en la base (hoy "registro interno fuera del repo"): columna `external_ref` en `mycen_legal_holds` o en `legal_requests` (P1-6). Revisar que el mail de suspensión **no** salga en este caso (P0-3). |
| Bitácora del equipo | Buena: inalterable, 3 años | Faltan lecturas de fichas, mensajes reportados, testimonios, `site_config`, acciones de soporte (P0-5, P0-6). La de Business va a `admin_logs` desde el navegador (P2). |
| Retención | Uso 25 meses, errores 90 días, bitácora 3 años, visitas 13 meses | Denuncias, mensajes reportados, verificaciones, consultas (P1-8). |
| Dos pasos del equipo | Exigido por la base (aal2) | Sumar roles (P1-1). |

---

## Apéndice técnico

### A. Firmas propuestas (todas `security definer`, `set search_path = public, extensions, pg_temp`)

```sql
-- Persona (authenticated)
support_create_ticket(p_kind text, p_topic text, p_body text, p_context jsonb default '{}', p_profile_id uuid default null) returns uuid
support_my_tickets() returns jsonb
support_reply(p_ticket_id uuid, p_body text) returns void
-- Pública (anon + authenticated; en mycen_rate_limit_for, mycen_mfa_pending_rpc_allowed y el mock de E2E)
submit_support_request(p_email text, p_kind text, p_topic text, p_body text, p_locale text, p_trap text default null, p_elapsed_ms int default null) returns text  -- siempre 'ok'
support_confirm_identity(p_token text) returns text
-- Equipo (authenticated; mycen_assert_admin() o mycen_assert_role(...))
admin_list_tickets(p_filter text default 'new', p_kind text default null, p_q text default null, p_before timestamptz default null, p_limit int default 50) returns jsonb
admin_ticket_detail(p_ticket_id uuid) returns jsonb                -- volatile: anota ticket_viewed
admin_update_ticket(p_ticket_id uuid, p_status text, p_assignee uuid, p_priority text) returns void
admin_add_ticket_note(p_ticket_id uuid, p_body text) returns void
admin_queue_ticket_reply(p_ticket_id uuid, p_body text) returns uuid -- mensaje pending para support-mail
admin_support_counts() returns jsonb
admin_account_detail(p_user_id uuid) returns jsonb                 -- ampliada, volatile, account_viewed
admin_reset_mfa(p_user_id uuid, p_ticket_id uuid, p_confirm_email text) returns void
admin_delete_account(p_user_id uuid, p_ticket_id uuid, p_confirm_email text) returns void
admin_support_can(p_action text, p_user_id uuid, p_ticket_id uuid) returns boolean
admin_add_account_note(p_user_id uuid, p_body text) returns uuid
admin_save_legal_request(p jsonb) returns uuid
admin_set_legal_hold(p_user_id uuid, p_reason text, p_request_id uuid) returns void
admin_moderation_stats(p_from date, p_to date) returns jsonb       -- P2
-- Cierre de cada una:
revoke all on function public.<f>(...) from public, anon;
grant execute on function public.<f>(...) to authenticated;   -- (las públicas: también anon)
```

### B. Acciones nuevas en `admin_audit_log`

`account_viewed`, `ticket_viewed`, `ticket_status`, `ticket_assigned`, `ticket_reply_sent`, `ticket_note_added`,
`identity_check_sent`, `mfa_reset`, `auth_email_sent`, `account_exported`, `account_deleted`, `account_banned`,
`account_unbanned`, `username_changed`, `account_note_added`, `legal_request_saved`, `legal_hold_set`,
`message_report_dismissed|actioned`, `testimonial_*`, `site_config_changed`, `admin_role_changed`. Las de lectura con
"una por persona del equipo, objetivo y hora" para no inflar la tabla (índice `(admin_id, action, target_id, created_at)`).

### C. Detalles encontrados en el código

- `admin_resolve_message_report` (`20261106000001_message_block_report.sql`) no anota en la bitácora:
  `profile_message_reports` no está en la lista del disparador `mycen_audit` (`20261105000001_admin_console.sql`).
- `admin_pending_counts` cuenta denuncias, verificaciones y errores; no mensajes reportados.
- `admin_list_suspended()` (`20261012000001_identity_spaces.sql`) sin `limit`; `admin_list_reports`,
  `admin_list_message_reports`, `admin_list_errors`, `admin_list_verifications` con `limit 200` y sin cursor.
- `admin_account_detail` es `stable` (no puede anotar lecturas) y no lee `auth.users.email_confirmed_at`,
  `banned_until`, `auth.identities`, `auth.mfa_factors`, `user_settings`.
- `PeopleTab`: suspender (`admin_set_suspension`) y verificar/quitar (`admin_set_verified`) sin confirmación; motivo
  opcional (`p_reason … || null`). `ReportsTab`: "Suspender" usa la nota o el nombre del motivo en el idioma del equipo
  como `suspension_reason`, que Studio muestra tal cual (`moderation.suspendedReason`).
- `TestimonialsTab` y `LandingConfigTab`: escriben tablas directo, textos y `toast` en español fijo, borrar testimonio
  sin confirmación, sin bitácora.
- `RestaurantDetailModal.impersonate` → `logAdminAction` inserta en `admin_logs` desde el cliente (tabla sin migración
  en el repo); `ImpersonationBanner` con textos fijos. Business apagado: P2.
- `mycen_legal_holds.reason` admite `legal_request` pero ninguna RPC lo usa.
- `mycen_purge_expired()` (`20261125000001`) no limpia `profile_reports`, `profile_message_reports`,
  `verification_requests`.
- `report_profile` sin email del denunciante ni motivos `copyright`/`privacy`.
- Pantallas de Mycen con colores hex fijos en `adminRpc.ts` (`CARD`, `BTN`, `TEXT`…), no `--my-*`.
- `docs/lanzamiento/soporte.md`: sin caso de dos pasos; el borrado manual omite el bucket `profile-files`.

### D. Riesgos de la propuesta y cómo se cubren

- **Robo de cuenta por soporte** (ingeniería social): acciones sensibles sólo con identidad comprobada (sesión o link al
  email de la cuenta), escribir el email para confirmar, mail de aviso a la cuenta después de cada acción, bitácora con
  el ticket, topes por hora.
- **El equipo ve datos que no necesita**: la ficha sigue sin contenido de Life OS ni del diario; exportar no se abre en
  el panel; roles (P1-1); lecturas anotadas.
- **Mails que no llegan**: `email_status` por mensaje y reintento; la persona también ve la respuesta en "Mis consultas".
- **Spam en el formulario público**: CAPTCHA, trampa, tope por IP, interruptor de emergencia nuevo `support` en
  `mycen_site_flags` (mismo patrón que `messages`).
- **Escala**: listas paginadas con cursor, índices por estado y fecha, contadores con `count` sobre índices parciales
  (`where status in ('new','open')`).
