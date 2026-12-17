# App de Mycen para iOS y Android (Capacitor)

La app es la misma web de Mycen adentro de una app nativa (Capacitor 8). Todo el código vive en este repo:

| Qué | Dónde |
|---|---|
| Configuración (id `id.mycen.app`, nombre, pantalla de carga) | `capacitor.config.ts` |
| Proyecto de iPhone (Xcode; sólo iPhone, `TARGETED_DEVICE_FAMILY = 1`: en iPad se instala y se ve en tamaño iPhone) | `ios/` |
| Proyecto de Android (Android Studio) | `android/` |
| ¿Web o app? (`isNativeApp`, `webOrigin`, `apiUrl`, `authCallbackUrl`) | `src/lib/platform.ts` |
| Links que abren la app, botón atrás, barra de estado, tocar un recordatorio, tamaño de letra del celular | `src/app/native/NativeBridge.tsx`, `src/lib/appLinks.ts`, `src/lib/textZoom.ts` |
| Deslizar desde el borde para volver (iPhone) | `ios/App/App/SceneDelegate.swift` (`MycenBridgeViewController`) |
| Vibraciones nativas (tildar, copiar, enviar, publicar) | `src/lib/haptics.ts` (`@capacitor/haptics`) |
| Guardar o compartir archivos (vCard, CSV, QR, tarjeta, .ics, exportar) | `src/lib/nativeFiles.ts` |
| Recordatorios con la app cerrada (notificaciones locales) | `src/modules/life/lib/nativeReminders.ts` |
| Íconos y pantalla de carga (desde el ícono maestro de la marca) | `node scripts/build-app-assets.mjs` |
| Links verificados (Universal Links / App Links) | `api/well-known.ts` (`/.well-known/apple-app-site-association` y `/.well-known/assetlinks.json`, con variables de Vercel) |

Qué cambia en la app respecto de la web:
- Abre en el acceso (sin landing ni precios: Apple no deja cobrar por fuera de su sistema) y no ofrece "Agregar a inicio".
- Los links que se comparten (perfil, QR, calendario) y las funciones de Mycen (`/api/…`) usan `https://mycen.id`.
- Google (y Apple) se abren en el navegador del sistema y vuelven a la app con un link de mycen.id (flujo PKCE).
- Las descargas abren el menú nativo de compartir (Guardar en Archivos, AirDrop, WhatsApp…).
- Los recordatorios de tareas y hábitos se programan en el teléfono: llegan aunque la app esté cerrada.
- Sin service worker (la app ya está instalada).
- El texto sigue el tamaño de letra elegido en el celular (`@capacitor/text-zoom`), hasta 135 % (el más grande "normal"
  de iPhone; lo prueba `text-zoom.spec.ts`), y se vuelve a leer al volver a la app.
- En iPhone se vuelve atrás deslizando desde el borde izquierdo; en Android, con el botón atrás.
- Vibración nativa al confirmar (en iPhone, el "toquecito" del sistema; la web sólo vibra en Android).
- Mantener apretado un botón o una imagen no selecciona texto ni abre el menú de copiar (`html[data-native]` en
  `index.css`); los campos y los textos se siguen pudiendo copiar.
- "Dictar" no se ofrece en la app, ni en iPhone ni en Android (`speechSupported()` en `useSpeech.ts`): no pide micrófono ni voz. El Diario se
  desbloquea con el PIN (la huella o cara del navegador no existe en la app). Quedan para una versión nativa (V1.1).

## Lo que tenés que hacer vos (una sola vez)

### 1. Cuentas
- **Apple Developer Program** (USD 99 por año): https://developer.apple.com/programs/ — anotá tu **Team ID**
  (Membership → Team ID, 10 letras y números).
- **Google Play Console** (USD 25, una sola vez): https://play.google.com/console

### 2. Links que abren la app
Sin tocar código: se cargan dos variables en **Vercel → Settings → Environment Variables** (entorno Production) y se
vuelve a publicar (Deployments → ⋯ → Redeploy).
- `APPLE_TEAM_ID` = tu Team ID (10 letras y números).
- `ANDROID_CERT_SHA256` = la huella SHA-256 del certificado con el que Google Play firma la app (Play Console → tu app
  → Configuración → Integridad de la app → "Certificado de firma de apps"), con los dos puntos (`AB:CD:…`). Para probar
  antes con tu llave de subida, agregá también esa huella separada por una coma.
- Comprobá que `https://mycen.id/.well-known/apple-app-site-association` muestra tu Team ID y
  `https://mycen.id/.well-known/assetlinks.json` tu huella.
- **Supabase → Authentication → URL Configuration → Redirect URLs:** que esté `https://mycen.id/auth/callback`
  (ya se usa en la web).

### 3. Entrar con Apple (la App Store lo exige si la app ofrece Google)
1. Apple Developer → Certificates, IDs & Profiles → Identifiers: en el App ID `id.mycen.app` prendé
   **Sign in with Apple** y **Associated Domains**.
2. Creá un **Services ID** (por ejemplo `id.mycen.web`), prendé Sign in with Apple y configurá:
   dominio `<tu-proyecto>.supabase.co` y Return URL `https://<tu-proyecto>.supabase.co/auth/v1/callback`.
3. Creá una **Key** con Sign in with Apple y bajá el archivo `.p8`.
4. Supabase → Authentication → Providers → **Apple**: prendelo y cargá el Services ID, el Team ID, el Key ID y el
   contenido del `.p8` (Supabase genera el secreto). Ojo: el secreto vence cada 6 meses; anotalo en el calendario.
5. Listo: "Continuar con Apple" aparece solo en cuanto Apple queda prendido en Supabase (la app pregunta a Supabase
   qué accesos están configurados; mientras no lo esté, no se muestra y en el iPhone tampoco Google). Para probarlo
   antes en un solo dispositivo: `https://mycen.id/login?beta=1` (`?beta=0` lo saca).

### 4. Armar la app
Necesitás una Mac con **Xcode 16+** para iPhone y **Android Studio** para Android (o un servicio de compilación en la
nube, por ejemplo Codemagic o Ionic Appflow, si no tenés Mac).

```bash
git checkout release/v1          # la app se construye siempre desde la versión congelada
npm install
# Variables de producción (las mismas de Vercel): VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY y VITE_APP_URL=https://mycen.id
npm run app:ios                  # build + copia a ios/ + abre Xcode
npm run app:android              # build + copia a android/ + abre Android Studio
```

- **Xcode:** proyecto `App` → Signing & Capabilities → elegí tu equipo (Team). Ya están cargados el id, los dominios
  asociados (`App.entitlements`), los permisos de cámara y fotos en 12 idiomas y el esquema `id.mycen.app`.
  Product → Archive → Distribute App → App Store Connect.
- **Android Studio:** Build → Generate Signed App Bundle (`.aab`) con una llave nueva (guardala bien: sin ella no
  podés actualizar la app) y subilo a Play Console. Prendé "Firma de apps de Google Play".
- Cada versión nueva: `npm run app:version -- patch` (o `minor`, `major`, `1.2.0`) sube a la vez `versionName`/
  `versionCode` de Android y `MARKETING_VERSION`/`CURRENT_PROJECT_VERSION` de iPhone (la compilación siempre +1, como
  piden las tiendas). Sin argumento muestra la actual. Test en `tests/unit/appVersion.test.ts`.

#### Sin Mac ni Android Studio: armado en GitHub
`.github/workflows/app-build.yml` compila en GitHub (en cada PR que toca `android/`, `ios/` o Capacitor arma el APK
de prueba para comprobar que compila). A mano: Actions → **"App (Android e iPhone)"** → Run workflow.
1. Variables del repositorio (Settings → Secrets and variables → Actions → **Variables**, no son secretas):
   `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (las mismas de Vercel). Sin ellas la app abre pero no entra a
   ninguna cuenta.
2. **APK de prueba** (siempre): queda en "Artifacts" de la ejecución (`mycen-debug-apk`); se instala en un Android
   con "Instalar apps desconocidas".
3. **AAB firmado para Google Play**: creá la llave de subida una sola vez en tu compu
   (`keytool -genkeypair -v -keystore mycen-upload.jks -alias mycen -keyalg RSA -keysize 2048 -validity 10000`),
   guardala en un lugar seguro y cargá en **Secrets** (se pegan en el panel de GitHub, nunca en el chat ni en el
   repo): `ANDROID_KEYSTORE_BASE64` (el archivo en base64: `base64 -w0 mycen-upload.jks`; en Mac `base64 -i`),
   `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` y `ANDROID_KEY_PASSWORD`. Con eso cada ejecución a mano deja
   `mycen-release-aab` para subir a Play Console (con "Firma de apps de Google Play" prendida, Google guarda la llave
   final; si perdés la de subida, se pide otra). `android/app/build.gradle` sólo firma con esas variables de entorno.
4. **iPhone**: tildá "También compilar para iPhone" → compila para el simulador sin firmar (comprueba que el proyecto
   está sano). Para la App Store hace falta firmar con tu cuenta de Apple: desde una Mac (arriba) o un servicio como
   Codemagic con los certificados de tu cuenta.

### 5. Fichas de las tiendas
Textos en 12 idiomas, categorías y respuestas de privacidad: `docs/app/STORE.md`. Capturas: 6,7" (iPhone) y
teléfono Android; se pueden sacar del simulador o con `visual.spec.ts` como base.

## Pruebas
- `tests/e2e/native-app.spec.ts` simula la app (el puente de iOS) y verifica: abre en el acceso, links con mycen.id,
  sin "Agregar a inicio".
- `tests/unit/appLinks.test.ts` (links que abren la app) y `tests/unit/nativeReminders.test.ts` (ids de los avisos).
- Lo nativo de verdad (Xcode/Android Studio, notificaciones, compartir) se prueba en un teléfono: lista en
  `docs/v1/prompts/16-pruebas-manuales.md` + "Probar la app" abajo.

### Probar la app en el teléfono
1. Registrarte y entrar con email (el mail de confirmación tiene que abrir la app).
2. Entrar con Google (se abre el navegador y vuelve a la app).
3. Life OS → Ajustes → "Avisos en este celular": permitir los avisos y, en Android 12 o más, "Alarmas y
   recordatorios" (si no, el aviso puede llegar unos minutos tarde). Crear una tarea para dentro de 2 minutos, cerrar
   la app y esperar el aviso; "Hecho" la tilda, "Posponer 1 h" la corre y si no hacés nada vuelve a sonar según
   Ajustes → Avisos.
4. Compartir tu perfil, bajar el QR y la tarjeta (se abre el menú de compartir).
5. Subir una foto de perfil con la cámara y desde la galería.
6. Recuperar la contraseña desde el mail.
7. Botón atrás de Android.
