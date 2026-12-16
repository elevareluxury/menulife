/// <reference lib="webworker" />

// Service worker de Mycen (lo registran Life OS instalado en el inicio o con avisos permitidos, y los mozos de Business)
// Junta el precache que inyecta VitePWA con:
//   - Caché de imágenes y fuentes propias
//   - /offline.html sin conexión
//   - Avisos: los que muestra la app (showSystemNotification) y los push (Web Push); al tocarlos abre su pantalla

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>
}

const PRECACHE   = 'menulife-precache-v1'

// Lo que este deploy precachea (rutas absolutas): lo demás de PRECACHE es de deploys viejos y se borra al activar
const MANIFEST_URLS = (self.__WB_MANIFEST ?? []).map((e) => e.url)
const PRECACHED = new Set([...MANIFEST_URLS, '/offline.html'].map((u) => new URL(u, self.location.origin).pathname))
const IMG_CACHE  = 'menulife-images'
const FONT_CACHE = 'menulife-fonts'

// ── Install: precache all static assets ──────────────────────────────────────
self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(
    caches.open(PRECACHE).then((cache) => {
      const urls = MANIFEST_URLS
      return cache.addAll([...urls, '/offline.html']).catch(() => {
        // Individual failures shouldn't abort install
        return Promise.all(
          [...urls, '/offline.html'].map((url) =>
            cache.add(url).catch(() => null)
          )
        )
      })
    })
  )
})

// ── Activate: clean stale caches ─────────────────────────────────────────────
self.addEventListener('activate', (event) => {
  // Se borra también la caché vieja de respuestas de Supabase ('menulife-api')
  const CURRENT = new Set([PRECACHE, IMG_CACHE, FONT_CACHE])
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => !CURRENT.has(k)).map((k) => caches.delete(k)))
      )
      // Archivos de deploys anteriores (y respuestas de /api/ que guardaban versiones viejas): fuera
      .then(() => caches.open(PRECACHE))
      .then((cache) => cache.keys().then((reqs) => Promise.all(
        reqs.filter((r) => !PRECACHED.has(new URL(r.url).pathname)).map((r) => cache.delete(r))
      )))
      .then(() => self.clients.claim())
  )
})

// ── Fetch: caching strategies ─────────────────────────────────────────────────
self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)

  // Supabase: directo a la red, sin guardar. Las respuestas son datos privados de la cuenta y la caché las guardaría por
  // URL, sin la sesión: en un celular compartido, otra persona podría verlas sin conexión.
  if (url.hostname.endsWith('.supabase.co')) return

  // Otros orígenes (portadas de YouTube/Spotify, imágenes de terceros…): los pide el navegador directo. Desde acá
  // serían un fetch() del service worker, que la CSP limita con connect-src (sólo Mycen y Supabase) y fallaría.
  if (url.origin !== self.location.origin) return

  // Funciones del servidor (/api, calendario, sitemap): siempre a la red. Guardarlas dejaba "Último video", el estado
  // del sistema y las portadas congelados en la primera respuesta.
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/cal/') || /^\/sitemap[a-z0-9-]*\.xml$/.test(url.pathname)) return

  // Fuentes (servidas por Mycen) — Cache First
  if (request.destination === 'font') {
    event.respondWith(cacheFirst(request, FONT_CACHE))
    return
  }

  // Images — Cache First (7 days)
  if (request.destination === 'image') {
    event.respondWith(cacheFirst(request, IMG_CACHE))
    return
  }

  // Navigation — SPA fallback → serve index.html, then offline.html
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() =>
        caches
          .match(request)
          .then((r) => r ?? caches.match('/index.html'))
          .then((r) => r ?? caches.match('/offline.html'))
          .then((r) => r ?? new Response('Offline', { status: 503 }))
      )
    )
    return
  }

  // Archivos del build (con hash en el nombre): Cache First. Lo demás: la red primero y, sin conexión, lo guardado.
  if (url.pathname.startsWith('/assets/') || PRECACHED.has(url.pathname)) {
    event.respondWith(cacheFirst(request, PRECACHE))
    return
  }
  event.respondWith(fetch(request).catch(() => caches.match(request).then((r) => r ?? new Response('', { status: 503 }))))
})

// ── Cache helpers ─────────────────────────────────────────────────────────────
async function cacheFirst(request: Request, cacheName: string): Promise<Response> {
  const cached = await caches.match(request)
  if (cached) return cached
  try {
    const response = await fetch(request.clone())
    if (response.ok) {
      const cache = await caches.open(cacheName)
      cache.put(request, response.clone())
    }
    return response
  } catch {
    return new Response('', { status: 503 })
  }
}

// ── Avisos ────────────────────────────────────────────────────────────────────
// Push (Web Push): { title, body, tag, url } y, en los recordatorios de Life OS, { kind, id, token, actions, renotify }
// para los botones "Hecho" y "Posponer" (iPhone no muestra botones: tocar el aviso abre la pantalla). Sin datos, un
// aviso genérico de Mycen.
interface PushData {
  title: string; body?: string; tag?: string; url?: string
  kind?: 'task' | 'habit'; id?: string; token?: string
  actions?: { action: string; title: string }[]; renotify?: boolean
}
self.addEventListener('push', (event) => {
  let data: PushData = { title: 'Mycen' }
  if (event.data) {
    try {
      data = { ...data, ...(event.data.json() as PushData) }
    } catch {
      data.body = event.data.text()
    }
  }
  const actions = (data.actions ?? []).filter(a => a.action === 'done' || a.action === 'snooze').slice(0, 2)
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      tag: data.tag ?? 'mycen',
      icon: '/web-app-manifest-192x192.png',
      badge: '/web-app-manifest-192x192.png',
      data: { url: data.url, kind: data.kind, id: data.id, token: data.token },
      ...(actions.length ? { actions } : {}),
      ...(data.renotify && data.tag ? { renotify: true } : {}),
    } as NotificationOptions)
  )
})

/** "Hecho" abre su pantalla con ?hecho=<id> (la app la tilda, con "Deshacer") */
function withParam(url: string, key: string, value: string): string {
  const u = new URL(url, self.location.origin)
  u.searchParams.set(key, value)
  return u.pathname + u.search + u.hash
}

// Al tocar un aviso: su pantalla (data.url, siempre de Mycen) en la ventana abierta, o una nueva. Sin url, los mozos
// vuelven a su pantalla y el resto a Life OS.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const data = (event.notification.data ?? null) as { url?: string; kind?: string; id?: string; token?: string } | null
  const raw = data?.url
  let target = raw && raw.startsWith('/') && !raw.startsWith('//') ? raw : null
  const kind = data?.kind === 'task' || data?.kind === 'habit' ? data.kind : null
  const id = typeof data?.id === 'string' && /^[0-9a-f-]{36}$/i.test(data.id) ? data.id : null
  // "Posponer": con el token del aviso se pospone sin abrir nada; si no se puede, abre la app y lo hace ella
  if (event.action === 'snooze' && kind && id) {
    const token = typeof data?.token === 'string' ? data.token : ''
    event.waitUntil(
      fetch('/api/reminder-snooze', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, id, token }),
      }).then(r => (r.ok ? r.json() : { ok: false })).catch(() => ({ ok: false })).then((res: { ok?: boolean }) => {
        if (res.ok) return undefined
        const url = new URL(withParam(target ?? '/life', 'posponer', `${kind}.${id}`), self.location.origin).href
        return self.clients.openWindow(url).then(() => undefined)
      })
    )
    return
  }
  if (event.action === 'done' && kind && id) target = withParam(target ?? '/life', 'hecho', `${kind}.${id}`)
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(async (clientList) => {
        if (!target) {
          const waiter = clientList.find((c) => c.url.includes('/waiter/'))
          if (waiter) return waiter.focus()
        }
        const url = new URL(target ?? '/life', self.location.origin).href
        const open = clientList.find((c) => new URL(c.url).origin === self.location.origin)
        if (open) {
          await open.focus()
          return open.navigate(url).catch(() => self.clients.openWindow(url))
        }
        return self.clients.openWindow(url)
      })
  )
})
