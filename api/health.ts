// /api/health para el monitor externo (UptimeRobot, Better Stack…): 200 si la web y la base responden, 503 si no.
// Pide la RPC pública más liviana (get_site_flags) con la clave anónima; no lee ni devuelve datos de nadie.
// Sin caché: cada chequeo llega de verdad a la base. Devuelve también la versión publicada (release).
//
// ?deep=1 (sólo para el panel del equipo, "Estado del sistema"): además prueba, desde el servidor, lo que el
// navegador no puede pedir por su cuenta — la vista previa al compartir (con el agente de WhatsApp), la imagen de la
// vista previa, el sitemap y cada parte (hasta 10), "Último video", las portadas automáticas, el calendario, las
// páginas principales, las cabeceras de seguridad de "/", los archivos públicos chicos (robots, security.txt,
// manifest, favicon), el perfil desde la CDN y Supabase Auth (salud y ajustes públicos). Todo en paralelo y con tope
// de tiempo. Devuelve lo medido (cabeceras, códigos, tiempos); los umbrales están en super-admin/lib/systemStatus.ts.
// Exige la sesión de un super-admin (se comprueba con una RPC del panel); así nadie lo usa para multiplicar pedidos.

export const config = { runtime: 'edge' }

const TIMEOUT_MS = 5000
const DEEP_TIMEOUT_MS = 8000
/** Cada parte del sitemap y el segundo pedido del perfil (después de uno que ya esperó): más corto */
const SHORT_TIMEOUT_MS = 5000
/** Partes del sitemap que se piden como mucho (igual a SITEMAP_PARTS_CAP de super-admin/lib/systemStatus.ts) */
export const SITEMAP_PARTS_CAP = 10
/** Páginas que tienen que abrir siempre (la app de una sola página: Vercel devuelve index.html) */
export const KEY_PAGES = ['/', '/login', '/register', '/terminos', '/privacidad']
// Canal y video públicos y estables para probar "Último video" y las portadas (no se guarda nada)
const PROBE_CHANNEL = 'UCBR8-60-B28hp2BmDPdntcQ'
const PROBE_VIDEO = 'https://www.youtube.com/watch?v=jNQXAC9IVRw'
const PREVIEW_UA = 'WhatsApp/2.23.20.0 A'
const USERNAME_RE = /^[a-z0-9][a-z0-9_.-]{1,29}(\/[a-z0-9][a-z0-9-]{0,39})?$/

export type DeepCheckId =
  | 'og' | 'og_image' | 'sitemap' | 'youtube_latest' | 'media_cover' | 'calendar'
  | 'pages' | 'headers' | 'files' | 'sitemap_parts' | 'profile_cdn' | 'auth'
export interface DeepItem { path: string; ok: boolean; status: number; ms: number; empty?: boolean }
/** Igual a DeepCheck de super-admin/lib/systemStatus.ts */
export interface DeepCheck {
  id: DeepCheckId; ok: boolean; status: number; ms: number; count?: number
  items?: DeepItem[]
  total?: number
  headers?: { hsts: string | null; csp: string | null; nosniff: string | null }
  expires?: string | null
  cdn?: { cache: string | null; vercel: string | null; json: boolean }
  auth?: { health: boolean; autoconfirm: boolean | null; disable_signup: boolean | null; google: boolean | null }
}
type Verdict = Omit<DeepCheck, 'id' | 'status' | 'ms'>

type Env = Record<string, string | undefined>

async function probe(
  id: DeepCheckId, url: string, init: RequestInit,
  judge: (res: Response) => Promise<Verdict>,
): Promise<DeepCheck> {
  const started = Date.now()
  try {
    const res = await fetch(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(DEEP_TIMEOUT_MS) })
    const verdict = await judge(res)
    return { id, status: res.status, ms: Date.now() - started, ...verdict }
  } catch {
    return { id, ok: false, status: 0, ms: Date.now() - started }
  }
}

const isImage = (res: Response) => (res.headers.get('content-type') ?? '').startsWith('image/')
const drain = async (res: Response) => { try { await res.body?.cancel() } catch { /* ya leído */ } }

/** Pide una dirección dentro de un chequeo de varias (páginas, archivos, partes del sitemap) */
async function item(
  path: string, url: string, judge: (res: Response) => Promise<{ ok: boolean; empty?: boolean }>, timeout = DEEP_TIMEOUT_MS,
): Promise<DeepItem> {
  const started = Date.now()
  try {
    const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(timeout) })
    const verdict = await judge(res)
    return { path, status: res.status, ms: Date.now() - started, ...verdict }
  } catch {
    return { path, ok: false, status: 0, ms: Date.now() - started }
  }
}

/** Un chequeo hecho de varias direcciones: ok si todas lo están; `status` = el código de la primera que falló */
async function multi(id: DeepCheckId, run: () => Promise<{ items: DeepItem[] } & Partial<Verdict>>): Promise<DeepCheck> {
  const started = Date.now()
  try {
    const r = await run()
    const bad = r.items.find(i => !i.ok)
    return { ...r, id, ok: r.items.length > 0 && !bad, status: bad ? bad.status : 200, ms: Date.now() - started }
  } catch {
    return { id, ok: false, status: 0, ms: Date.now() - started, items: [] }
  }
}

const isHtml = async (res: Response) => {
  await drain(res)
  return { ok: res.status === 200 && (res.headers.get('content-type') ?? '').includes('text/html') }
}

/** Partes del sitemap a revisar: la fija, la última de cada tipo y después las demás en orden, hasta `cap` */
export function pickSitemapParts(locs: string[], cap = SITEMAP_PARTS_CAP): string[] {
  const fixed = locs.filter(l => l.endsWith('/sitemap-static.xml'))
  const kinds = new Map<string, string[]>()
  for (const l of locs) {
    const k = /\/sitemap-([a-z])-[^/]+\.xml$/.exec(l)?.[1]
    if (k) kinds.set(k, [...(kinds.get(k) ?? []), l])
  }
  const lasts = [...kinds.values()].map(list => list[list.length - 1])
  return [...new Set([...fixed, ...lasts, ...locs])].slice(0, cap)
}

const pathOf = (u: string) => { try { return new URL(u).pathname } catch { return u } }

/** Cada parte del índice del sitemap responde 200 y tiene al menos un <url> (hasta SITEMAP_PARTS_CAP) */
async function sitemapParts(origin: string): Promise<DeepCheck> {
  const started = Date.now()
  let res: Response
  try {
    res = await fetch(`${origin}/sitemap.xml`, { redirect: 'manual', signal: AbortSignal.timeout(DEEP_TIMEOUT_MS) })
  } catch {
    return { id: 'sitemap_parts', ok: false, status: 0, ms: Date.now() - started, items: [] }
  }
  if (res.status !== 200) {
    await drain(res)
    return { id: 'sitemap_parts', ok: false, status: res.status, ms: Date.now() - started, items: [] }
  }
  const xml = await res.text()
  if (!xml.includes('<sitemapindex')) {
    const empty = !xml.includes('<url>')
    return { id: 'sitemap_parts', ok: !empty, status: 200, ms: Date.now() - started, total: 1, items: [{ path: '/sitemap.xml', ok: !empty, status: 200, ms: Date.now() - started, empty }] }
  }
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].replace(/&amp;/g, '&'))
  const check = await multi('sitemap_parts', async () => ({
    total: locs.length,
    items: await Promise.all(pickSitemapParts(locs).map(loc => item(pathOf(loc), loc, async r => {
      if (r.status !== 200) { await drain(r); return { ok: false } }
      const empty = !(await r.text()).includes('<url>')
      return { ok: !empty, empty }
    }, SHORT_TIMEOUT_MS))),
  }))
  return { ...check, ms: Date.now() - started }
}

/** robots.txt, security.txt (con su Expires), manifest y favicon: responden con lo que tienen que tener (no el HTML de la app) */
async function publicFiles(origin: string): Promise<DeepCheck> {
  let expires: string | null = null
  const text = async (r: Response) => (r.status === 200 ? r.text() : (await drain(r), ''))
  return multi('files', async () => {
    const items = await Promise.all([
      item('/robots.txt', `${origin}/robots.txt`, async r => ({ ok: /user-agent\s*:/i.test(await text(r)) })),
      item('/.well-known/security.txt', `${origin}/.well-known/security.txt`, async r => {
        const body = await text(r)
        expires = /^expires:\s*(\S+)\s*$/im.exec(body)?.[1] ?? null
        return { ok: /^contact:/im.test(body) }
      }),
      item('/manifest.webmanifest', `${origin}/manifest.webmanifest`, async r => {
        try { const m = JSON.parse(await text(r)) as { name?: unknown; short_name?: unknown }; return { ok: !!(m.name || m.short_name) } } catch { return { ok: false } }
      }),
      item('/favicon.ico', `${origin}/favicon.ico`, async r => {
        await drain(r)
        return { ok: r.status === 200 && !(r.headers.get('content-type') ?? '').includes('text/html') }
      }),
    ])
    return { items, expires }
  })
}

/** /api/profile: responde el JSON y la CDN lo guarda (s-maxage en CDN-Cache-Control, o un HIT en el segundo pedido) */
async function profileCdn(origin: string, username: string): Promise<DeepCheck> {
  const url = `${origin}/api/profile?h=${encodeURIComponent(username)}`
  const first = await probe('profile_cdn', url, {}, async res => {
    const body = res.status === 200 ? await res.text() : (await drain(res), '')
    const json = (res.headers.get('content-type') ?? '').includes('json') && body.trim().startsWith('{')
    const cdn = { cache: res.headers.get('cdn-cache-control'), vercel: res.headers.get('x-vercel-cache'), json }
    return { ok: res.status === 200 && json, cdn }
  })
  if (!first.ok || !first.cdn || /s-maxage/i.test(first.cdn.cache ?? '') || /^(HIT|STALE|REVALIDATED)$/i.test(first.cdn.vercel ?? '')) return first
  // Vercel puede no reenviar CDN-Cache-Control: el segundo pedido tiene que salir de la caché
  try {
    const again = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(SHORT_TIMEOUT_MS) })
    await drain(again)
    return { ...first, cdn: { ...first.cdn, vercel: again.headers.get('x-vercel-cache') ?? first.cdn.vercel } }
  } catch {
    return first
  }
}

/** Supabase Auth: /auth/v1/health y los ajustes públicos de /auth/v1/settings (confirmar el mail, registros, Google) */
async function authCheck(supabaseUrl: string, anonKey: string): Promise<DeepCheck> {
  const started = Date.now()
  const get = (path: string) => fetch(`${supabaseUrl}/auth/v1/${path}`, { headers: { apikey: anonKey }, signal: AbortSignal.timeout(DEEP_TIMEOUT_MS) })
  const [health, settings] = await Promise.all([
    get('health').then(async r => { await drain(r); return r.ok }, () => false),
    get('settings').then(async r => (r.ok ? await r.json() as Record<string, unknown> : (await drain(r), null)), () => null),
  ])
  const flag = (v: unknown) => (typeof v === 'boolean' ? v : null)
  const ext = settings?.external as Record<string, unknown> | undefined
  const auth = {
    health,
    autoconfirm: settings ? flag(settings.mailer_autoconfirm) : null,
    disable_signup: settings ? flag(settings.disable_signup) : null,
    google: ext ? ext.google === true : null,
  }
  const ok = health && auth.autoconfirm === false && auth.disable_signup === false && auth.google === true
  return { id: 'auth', ok, status: health ? 200 : 0, ms: Date.now() - started, auth }
}

/** Direcciones por parte del sitemap: igual a SITEMAP_CHUNK de api/sitemap.ts y mycen_sitemap_chunk() en la base */
const SITEMAP_CHUNK = 5000

/**
 * Cuántas direcciones tiene el sitemap a partir de su índice (/sitemap.xml) sin bajar todas las partes: pide la parte
 * fija y la última de Spaces y de proyectos; las anteriores tienen SITEMAP_CHUNK cada una. Un sitemap viejo (sin
 * índice) se cuenta tal cual. null si alguna parte no responde.
 */
export async function countSitemapUrls(indexXml: string): Promise<number | null> {
  const locs = [...indexXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].replace(/&amp;/g, '&'))
  if (!indexXml.includes('<sitemapindex')) return locs.length
  const byKind = new Map<string, string[]>()
  const fetchCount = async (u: string) => {
    const r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(DEEP_TIMEOUT_MS) })
    if (r.status !== 200) throw new Error(String(r.status))
    return ((await r.text()).match(/<url>/g) ?? []).length
  }
  let fixed: string | null = null
  for (const loc of locs) {
    const kind = /\/sitemap-([pj])-[0-9a-f-]{36}\.xml$/.exec(loc)?.[1]
    if (kind) byKind.set(kind, [...(byKind.get(kind) ?? []), loc])
    else if (loc.endsWith('/sitemap-static.xml')) fixed = loc
  }
  try {
    const parts = [...byKind.values()]
    const counts = await Promise.all([fixed ? fetchCount(fixed) : 0, ...parts.map(list => fetchCount(list[list.length - 1]))])
    return counts[0] + parts.reduce((sum, list, i) => sum + (list.length - 1) * SITEMAP_CHUNK + counts[i + 1], 0)
  } catch {
    return null
  }
}

export async function deepChecks(
  origin: string, username: string | null, supabase?: { url: string; anonKey: string },
): Promise<DeepCheck[]> {
  const jobs: Promise<DeepCheck>[] = []
  if (username) {
    jobs.push(probe('og', `${origin}/${username}`, { headers: { 'user-agent': PREVIEW_UA } }, async res => {
      const html = res.ok ? await res.text() : ''
      return { ok: res.status === 200 && html.includes('og:title') }
    }))
    jobs.push(probe('og_image', `${origin}/api/og/${encodeURIComponent(username.split('/')[0])}`, {}, async res => {
      await res.body?.cancel()
      return { ok: res.status === 200 && isImage(res) }
    }))
  }
  jobs.push(probe('sitemap', `${origin}/sitemap.xml`, {}, async res => {
    const xml = res.ok ? await res.text() : ''
    const count = res.status === 200 ? await countSitemapUrls(xml) : null
    return { ok: count != null && count > 0, count: count ?? undefined }
  }))
  jobs.push(probe('youtube_latest', `${origin}/api/youtube-latest?channel=${PROBE_CHANNEL}`, {}, async res => {
    await res.body?.cancel()
    return { ok: res.status === 200 }
  }))
  jobs.push(probe('media_cover', `${origin}/api/media-cover?url=${encodeURIComponent(PROBE_VIDEO)}`, {}, async res => {
    await res.body?.cancel()
    return { ok: res.status === 200 && isImage(res) }
  }))
  // Un token que no existe: el calendario tiene que contestar (vacío o "no existe"), nunca 503
  jobs.push(probe('calendar', `${origin}/cal/${'0'.repeat(64)}.ics`, {}, async res => {
    const body = res.status === 200 ? await res.text() : ''
    if (res.status !== 200) await res.body?.cancel()
    return { ok: res.status === 404 || (res.status === 200 && body.includes('BEGIN:VCALENDAR')) }
  }))
  jobs.push(multi('pages', async () => ({
    items: await Promise.all(KEY_PAGES.map(path => item(path, `${origin}${path}`, isHtml))),
  })))
  jobs.push(probe('headers', `${origin}/`, {}, async res => {
    await drain(res)
    const h = (name: string) => res.headers.get(name)?.slice(0, 4000) ?? null
    return { ok: res.status === 200, headers: { hsts: h('strict-transport-security'), csp: h('content-security-policy'), nosniff: h('x-content-type-options') } }
  }))
  jobs.push(publicFiles(origin))
  jobs.push(sitemapParts(origin))
  if (username) jobs.push(profileCdn(origin, username))
  if (supabase) jobs.push(authCheck(supabase.url, supabase.anonKey))
  return Promise.all(jobs)
}

async function isAdmin(supabaseUrl: string, anonKey: string, auth: string | null): Promise<boolean> {
  if (!auth || !/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(auth)) return false
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/admin_pending_counts`, {
      method: 'POST',
      headers: { apikey: anonKey, authorization: auth, 'content-type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    await res.body?.cancel()
    return res.ok
  } catch {
    return false
  }
}

export default async function handler(req?: Request): Promise<Response> {
  const env: Env = (globalThis as { process?: { env?: Env } }).process?.env ?? {}
  const supabaseUrl = env.VITE_SUPABASE_URL ?? env.SUPABASE_URL
  const anonKey = env.VITE_SUPABASE_ANON_KEY ?? env.SUPABASE_ANON_KEY
  const release = env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null
  const started = Date.now()
  let db: 'ok' | 'down' | 'unconfigured' = 'unconfigured'
  if (supabaseUrl && anonKey) {
    try {
      const res = await fetch(`${supabaseUrl}/rest/v1/rpc/get_site_flags`, {
        method: 'POST',
        headers: { apikey: anonKey, authorization: `Bearer ${anonKey}`, 'content-type': 'application/json' },
        body: '{}',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      db = res.ok ? 'ok' : 'down'
    } catch {
      db = 'down'
    }
  }
  const ok = db === 'ok'
  const body: Record<string, unknown> = { ok, db, ms: Date.now() - started, release }
  const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }

  const url = req ? new URL(req.url) : null
  if (url?.searchParams.get('deep') === '1') {
    if (!supabaseUrl || !anonKey || !(await isAdmin(supabaseUrl, anonKey, req!.headers.get('authorization')))) {
      return new Response(JSON.stringify({ ...body, deep: 'forbidden' }), { status: 403, headers })
    }
    const u = (url.searchParams.get('u') ?? '').toLowerCase()
    body.checks = await deepChecks(url.origin, USERNAME_RE.test(u) ? u : null, { url: supabaseUrl, anonKey })
  }

  return new Response(JSON.stringify(body), { status: ok ? 200 : 503, headers })
}
