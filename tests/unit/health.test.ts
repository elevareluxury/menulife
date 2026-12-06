import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import handler, { countSitemapUrls, KEY_PAGES, pickSitemapParts, SITEMAP_PARTS_CAP, type DeepCheck } from '../../api/health'

// /api/health: lo que mira el monitor externo para avisar si la web o la base se caen.
beforeEach(() => {
  process.env.VITE_SUPABASE_URL = 'https://test.supabase.co'
  process.env.VITE_SUPABASE_ANON_KEY = 'test'
})
afterEach(() => vi.unstubAllGlobals())

describe('api/health', () => {
  it('200 cuando la base responde, sin caché', async () => {
    const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const res = await handler()
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await res.json()).toMatchObject({ ok: true, db: 'ok' })
    expect(String((fetchMock.mock.calls[0] as unknown as [string])[0])).toContain('/rpc/get_site_flags')
  })

  it('503 cuando la base falla o no contesta', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('err', { status: 500 })))
    expect((await handler()).status).toBe(503)
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('timeout') }))
    const res = await handler()
    expect(res.status).toBe(503)
    expect(await res.json()).toMatchObject({ ok: false, db: 'down' })
  })
})

describe('api/health?deep=1 (Estado del sistema)', () => {
  const JWT = 'Bearer aaa.bbb.ccc'
  const req = (q: string, auth?: string) =>
    new Request(`https://mycen.id/api/health${q}`, { headers: auth ? { authorization: auth } : {} })

  it('devuelve la versión publicada', async () => {
    process.env.VERCEL_GIT_COMMIT_SHA = 'abcdef1234567'
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })))
    expect(await (await handler(req(''))).json()).toMatchObject({ release: 'abcdef1' })
    delete process.env.VERCEL_GIT_COMMIT_SHA
  })

  it('sin sesión de super-admin no prueba nada (403)', async () => {
    const fetchMock = vi.fn(async (url: string) => new Response('{}', { status: String(url).includes('admin_pending_counts') ? 401 : 200 }))
    vi.stubGlobal('fetch', fetchMock)
    expect((await handler(req('?deep=1'))).status).toBe(403)
    const res = await handler(req('?deep=1', JWT))
    expect(res.status).toBe(403)
    expect(fetchMock.mock.calls.some(c => String(c[0]).includes('sitemap'))).toBe(false)
  })

  it('con super-admin prueba vista previa, imagen, sitemap, video, portadas y calendario', async () => {
    const seen: { url: string; ua: string | null }[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const u = String(url)
      seen.push({ url: u, ua: new Headers(init?.headers).get('user-agent') })
      if (u.includes('/api/og/')) return new Response('png', { status: 200, headers: { 'content-type': 'image/png' } })
      if (u.endsWith('/ana')) return new Response('<meta property="og:title" content="Ana">', { status: 200 })
      if (u.endsWith('/sitemap.xml')) return new Response('<urlset><url><loc>a</loc></url><url><loc>b</loc></url></urlset>', { status: 200 })
      if (u.includes('/api/media-cover')) return new Response('img', { status: 200, headers: { 'content-type': 'image/webp' } })
      if (u.includes('/cal/')) return new Response('Not found', { status: 404 })
      if (u.includes('youtube-latest')) return new Response('{}', { status: 502 })
      return new Response('{}', { status: 200 })
    }))
    const res = await handler(req('?deep=1&u=Ana', JWT))
    expect(res.status).toBe(200)
    const body = await res.json() as { checks: { id: string; ok: boolean; count?: number }[] }
    const by = Object.fromEntries(body.checks.map(c => [c.id, c]))
    expect(by.og.ok).toBe(true)
    expect(by.og_image.ok).toBe(true)
    expect(by.sitemap).toMatchObject({ ok: true, count: 2 })
    expect(by.media_cover.ok).toBe(true)
    expect(by.calendar.ok).toBe(true)
    expect(by.youtube_latest.ok).toBe(false)
    expect(seen.find(s => s.url === 'https://mycen.id/ana')?.ua).toMatch(/WhatsApp/)
  })

  it('un usuario inválido no se usa para armar direcciones', async () => {
    const urls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string) => { urls.push(String(url)); return new Response('{}', { status: 200 }) }))
    const body = await (await handler(req('?deep=1&u=../../etc', JWT))).json() as { checks: { id: string }[] }
    expect(body.checks.map(c => c.id)).not.toContain('og')
    expect(urls.some(u => u.includes('etc'))).toBe(false)
  })
})

describe('api/health?deep=1: web, seguridad y Auth (más chequeos)', () => {
  const JWT = 'Bearer aaa.bbb.ccc'
  const req = (q: string) => new Request(`https://mycen.id/api/health${q}`, { headers: { authorization: JWT } })
  const HTML = { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } }
  const SECURITY = {
    'strict-transport-security': 'max-age=63072000; includeSubDomains; preload',
    'content-security-policy': "default-src 'self'; script-src 'self' 'sha256-x'",
    'x-content-type-options': 'nosniff',
  }
  const part = (k: string, n: number) => `https://mycen.id/sitemap-${k}-${String(n).padStart(8, '0')}-0000-4000-8000-000000000000.xml`
  const urls = (n: number) => `<urlset>${'<url><loc>x</loc></url>'.repeat(n)}</urlset>`

  /** Una web sana; `over` cambia la respuesta de una dirección (por sufijo) */
  function site(over: Record<string, () => Response> = {}, parts = [part('p', 1), part('j', 1)]) {
    const asked: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
      const u = String(input)
      asked.push(u)
      for (const [suffix, make] of Object.entries(over)) if (u.endsWith(suffix)) return make()
      if (u.includes('admin_pending_counts') || u.includes('get_site_flags')) return new Response('{}', { status: 200 })
      if (u.endsWith('/auth/v1/health')) return new Response('{"name":"GoTrue"}', { status: 200 })
      if (u.endsWith('/auth/v1/settings')) {
        return new Response(JSON.stringify({ external: { google: true, email: true }, disable_signup: false, mailer_autoconfirm: false }), { status: 200 })
      }
      if (u === 'https://mycen.id/') return new Response('<!doctype html>', { ...HTML, headers: { ...HTML.headers, ...SECURITY } })
      if (/\/(login|register|terminos|privacidad)$/.test(u)) return new Response('<!doctype html>', HTML)
      if (u.endsWith('/robots.txt')) return new Response('User-agent: *\nAllow: /', { status: 200 })
      if (u.endsWith('/security.txt')) return new Response('Contact: mailto:team@mycen.id\nExpires: 2027-10-31T00:00:00.000Z\n', { status: 200 })
      if (u.endsWith('/manifest.webmanifest')) return new Response('{"name":"Mycen"}', { status: 200, headers: { 'content-type': 'application/manifest+json' } })
      if (u.endsWith('/favicon.ico')) return new Response('ico', { status: 200, headers: { 'content-type': 'image/x-icon' } })
      if (u.endsWith('/sitemap.xml')) {
        return new Response(`<sitemapindex><sitemap><loc>https://mycen.id/sitemap-static.xml</loc></sitemap>${
          parts.map(l => `<sitemap><loc>${l}</loc></sitemap>`).join('')}</sitemapindex>`, { status: 200 })
      }
      if (u.endsWith('.xml')) return new Response(urls(3), { status: 200 })
      if (u.includes('/api/profile?h=')) {
        return new Response('{"profile":{}}', { status: 200, headers: { 'content-type': 'application/json', 'cdn-cache-control': 'public, s-maxage=30, stale-while-revalidate=600' } })
      }
      return new Response('{}', { status: 200 })
    }))
    return asked
  }
  async function checks(q = '?deep=1&u=ana') {
    const body = await (await handler(req(q))).json() as { checks: DeepCheck[] }
    return Object.fromEntries(body.checks.map(c => [c.id, c])) as Record<string, DeepCheck>
  }

  it('todo sano: páginas, cabeceras, archivos, partes del sitemap, perfil desde la CDN y Auth', async () => {
    const asked = site()
    const by = await checks()
    expect(by.pages).toMatchObject({ ok: true })
    expect(by.pages.items!.map(i => i.path)).toEqual(KEY_PAGES)
    expect(by.headers.headers).toEqual({ hsts: SECURITY['strict-transport-security'], csp: SECURITY['content-security-policy'], nosniff: 'nosniff' })
    expect(by.files).toMatchObject({ ok: true, expires: '2027-10-31T00:00:00.000Z' })
    expect(by.sitemap_parts).toMatchObject({ ok: true, total: 3 })
    expect(by.profile_cdn).toMatchObject({ ok: true, cdn: { json: true } })
    expect(by.auth).toMatchObject({ ok: true, auth: { health: true, autoconfirm: false, disable_signup: false, google: true } })
    // Auth se pide a Supabase con la clave anónima; el perfil de prueba con su usuario
    expect(asked).toContain('https://test.supabase.co/auth/v1/settings')
    expect(asked).toContain('https://mycen.id/api/profile?h=ana')
  })

  it('una página caída, un archivo que devuelve el HTML de la app y una parte vacía', async () => {
    site({
      '/terminos': () => new Response('err', { status: 500 }),
      '/manifest.webmanifest': () => new Response('<!doctype html>', HTML),
      [part('j', 1).slice(-30)]: () => new Response(urls(0), { status: 200 }),
    })
    const by = await checks()
    expect(by.pages).toMatchObject({ ok: false, status: 500 })
    expect(by.pages.items!.find(i => i.path === '/terminos')).toMatchObject({ ok: false, status: 500 })
    expect(by.files.items!.find(i => i.path === '/manifest.webmanifest')!.ok).toBe(false)
    expect(by.sitemap_parts.items!.find(i => i.empty)).toMatchObject({ status: 200, ok: false })
  })

  it('partes del sitemap: pide como mucho 10 (la fija y la última de cada tipo primero)', async () => {
    const many = [...Array.from({ length: 14 }, (_, i) => part('p', i + 1)), part('j', 1), part('j', 2)]
    const asked = site({}, many)
    const by = await checks()
    expect(by.sitemap_parts.total).toBe(17)
    expect(by.sitemap_parts.items).toHaveLength(SITEMAP_PARTS_CAP)
    const paths = by.sitemap_parts.items!.map(i => i.path)
    expect(paths.slice(0, 3)).toEqual(['/sitemap-static.xml', new URL(part('p', 14)).pathname, new URL(part('j', 2)).pathname])
    expect(asked.filter(u => /sitemap-[pj]-/.test(u)).length).toBeLessThanOrEqual(SITEMAP_PARTS_CAP + 2)
    expect(pickSitemapParts(['a/sitemap-static.xml'], 10)).toEqual(['a/sitemap-static.xml'])
  })

  it('perfil desde la CDN: sin CDN-Cache-Control, el segundo pedido tiene que salir de la caché', async () => {
    let n = 0
    site({
      '/api/profile?h=ana': () => new Response('{"a":1}', {
        status: 200, headers: { 'content-type': 'application/json', 'x-vercel-cache': ++n === 1 ? 'MISS' : 'HIT' },
      }),
    })
    const by = await checks()
    expect(n).toBe(2)
    expect(by.profile_cdn.cdn).toMatchObject({ cache: null, vercel: 'HIT', json: true })
  })

  it('Auth caído o con ajustes distintos a producción', async () => {
    site({
      '/auth/v1/health': () => new Response('down', { status: 503 }),
      '/auth/v1/settings': () => new Response(JSON.stringify({ external: { google: false }, disable_signup: true, mailer_autoconfirm: true }), { status: 200 }),
    })
    const by = await checks()
    expect(by.auth).toMatchObject({ ok: false, auth: { health: false, autoconfirm: true, disable_signup: true, google: false } })
  })

  it('una dirección que no contesta no frena las demás (cada una con su tope)', async () => {
    site({ '/': () => { throw new Error('timeout') } })
    const by = await checks()
    expect(by.headers).toMatchObject({ ok: false, status: 0 })
    expect(by.headers.headers).toBeUndefined()
    expect(by.pages.items!.find(i => i.path === '/')).toMatchObject({ ok: false, status: 0 })
    expect(by.auth.ok).toBe(true)
  })

  it('sin perfil de prueba no pide /api/profile', async () => {
    const asked = site()
    const by = await checks('?deep=1')
    expect(by.profile_cdn).toBeUndefined()
    expect(asked.some(u => u.includes('/api/profile'))).toBe(false)
  })
})

describe('countSitemapUrls (sitemap en partes)', () => {
  const P = (n: number) => `https://mycen.id/sitemap-p-${String(n).padStart(8, '0')}-0000-4000-8000-000000000000.xml`
  const J = 'https://mycen.id/sitemap-j-66666666-0000-4000-8000-000000000006.xml'
  const index = `<sitemapindex><sitemap><loc>https://mycen.id/sitemap-static.xml</loc></sitemap>${
    [P(1), P(2), P(3), J].map(l => `<sitemap><loc>${l}</loc></sitemap>`).join('')}</sitemapindex>`
  const urls = (n: number) => `<urlset>${'<url><loc>x</loc></url>'.repeat(n)}</urlset>`

  it('suma la parte fija, las completas sin bajarlas y la última de cada tipo', async () => {
    const asked: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (u: string) => {
      asked.push(String(u))
      if (u.endsWith('sitemap-static.xml')) return new Response(urls(16), { status: 200 })
      if (u === P(3)) return new Response(urls(7), { status: 200 })
      if (u === J) return new Response(urls(2), { status: 200 })
      return new Response('', { status: 500 })
    }))
    expect(await countSitemapUrls(index)).toBe(16 + 2 * 5000 + 7 + 2)
    expect(asked).toHaveLength(3)
  })

  it('si una parte no responde, no inventa un número', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })))
    expect(await countSitemapUrls(index)).toBeNull()
  })

  it('un sitemap sin índice se cuenta tal cual', async () => {
    expect(await countSitemapUrls('<urlset><url><loc>a</loc></url><url><loc>b</loc></url></urlset>')).toBe(2)
  })
})
