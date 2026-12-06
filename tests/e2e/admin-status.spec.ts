import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { settledAxe } from './support/settle'
import { createState, installSupabaseMock, OWNER_ID, profileRow, type MockState } from './support/mockSupabase'

// Panel del equipo → Estado del sistema (auditoría del panel, PR 1): semáforo general, una fila por chequeo, el
// autochequeo de seguridad, ajustes que quedan en la actividad del equipo y accesibilidad en el celular y la compu.

function adminState(): MockState {
  return createState({ super_admins: [{ id: 'sa-1', user_id: OWNER_ID }], profiles: [profileRow()] })
}

const SECURE_HEADERS = {
  hsts: 'max-age=63072000; includeSubDomains; preload', csp: "default-src 'self'; script-src 'self' 'sha256-x'", nosniff: 'nosniff',
}
const item = (path: string) => ({ path, ok: true, status: 200, ms: 120 })
const ALL_OK: Record<string, unknown>[] = [
  { id: 'og', ok: true, status: 200, ms: 320 }, { id: 'og_image', ok: true, status: 200, ms: 410 },
  { id: 'sitemap', ok: true, status: 200, ms: 90, count: 40 }, { id: 'youtube_latest', ok: true, status: 200, ms: 300 },
  { id: 'media_cover', ok: true, status: 200, ms: 500 }, { id: 'calendar', ok: true, status: 404, ms: 80 },
  { id: 'pages', ok: true, status: 200, ms: 400, items: ['/', '/login', '/register', '/terminos', '/privacidad'].map(item) },
  { id: 'headers', ok: true, status: 200, ms: 100, headers: SECURE_HEADERS },
  { id: 'files', ok: true, status: 200, ms: 100, expires: '2099-01-01T00:00:00.000Z', items: ['/robots.txt', '/.well-known/security.txt', '/manifest.webmanifest', '/favicon.ico'].map(item) },
  { id: 'sitemap_parts', ok: true, status: 200, ms: 200, total: 14, items: ['/sitemap-static.xml', '/sitemap-p-1.xml', '/sitemap-j-1.xml'].map(item) },
  { id: 'profile_cdn', ok: true, status: 200, ms: 90, cdn: { cache: 'public, s-maxage=30, stale-while-revalidate=600', vercel: 'HIT', json: true } },
  { id: 'auth', ok: true, status: 200, ms: 150, auth: { health: true, autoconfirm: false, disable_signup: false, google: true } },
]
const withCheck = (id: string, over: Record<string, unknown>) => ALL_OK.map(c => (c.id === id ? { ...c, ...over } : c))
const recentSnapshots = () => [{ name: 'status_heavy', days: 0, computed_at: new Date(Date.now() - 15 * 60_000).toISOString(), duration_ms: 50, error: null, error_at: null }]

/** El servidor de Vite no corre api/: /api/health se responde acá. Devuelve las consultas que llegaron. */
async function mockHealth(context: BrowserContext, opts: { db?: 'ok' | 'down'; checks?: typeof ALL_OK | null } = {}) {
  const seen: { deep: boolean; auth: string | null; u: string | null }[] = []
  await context.route('**/api/health**', route => {
    const url = new URL(route.request().url())
    const deep = url.searchParams.get('deep') === '1'
    seen.push({ deep, auth: route.request().headers().authorization ?? null, u: url.searchParams.get('u') })
    const db = opts.db ?? 'ok'
    const body: Record<string, unknown> = { ok: db === 'ok', db, ms: 40, release: null }
    if (deep) {
      if (opts.checks === null) return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ ...body, deep: 'forbidden' }) })
      body.checks = opts.checks ?? ALL_OK
    }
    return route.fulfill({ status: db === 'ok' ? 200 : 503, contentType: 'application/json', body: JSON.stringify(body) })
  })
  return seen
}

const row = (page: Page, id: string) => page.getByTestId(`status-row-${id}`)

test('todo en verde: semáforo, filas y chequeo profundo con la sesión del equipo', async ({ page, context }) => {
  const state = adminState()
  state.statusSettings = { backup_checked_at: new Date().toISOString() }
  state.snapshots = recentSnapshots()
  await installSupabaseMock(context, state, { signedIn: true })
  const seen = await mockHealth(context)
  await page.goto('/super-admin/estado')
  await expect(page.getByRole('heading', { level: 1, name: 'Estado del sistema' })).toBeVisible()
  await expect(page.getByTestId('status-overall')).toHaveAttribute('data-level', 'ok')
  await expect(page.getByTestId('status-overall')).toContainText('Todo funciona')
  for (const id of ['database', 'profile', 'preview', 'sitemap', 'media', 'calendar', 'reminders', 'errors', 'signups', 'size', 'slow', 'storage', 'backup',
    'profile_cdn', 'pages', 'sitemap_parts', 'files', 'headers', 'security_txt', 'auth', 'job_purge', 'job_rate', 'job_snapshots',
    'snapshots', 'monitor_alerts', 'monitor_links', 'moderation']) {
    await expect(row(page, id), id).toHaveAttribute('data-level', 'ok')
  }
  // Agrupadas: cada grupo con su semáforo
  for (const g of ['web', 'security', 'jobs', 'usage', 'data']) await expect(page.getByTestId(`status-group-${g}`), g).toHaveAttribute('data-level', 'ok')
  await expect(page.getByTestId('status-group-security').getByRole('heading', { level: 2 })).toHaveText('Seguridad de la web')
  await expect(row(page, 'pages')).toContainText('Las 5 páginas abren')
  await expect(row(page, 'sitemap_parts')).toContainText('Revisadas 3 de 14')
  await expect(row(page, 'sitemap_parts')).toContainText('hasta 10 partes')
  await expect(row(page, 'headers')).toContainText('HSTS con preload')
  await expect(row(page, 'job_snapshots')).toContainText('Corrió bien hace 20 min')
  await expect(row(page, 'monitor_links')).toContainText('Última pasada hace 70 min')
  // Las consultas del panel van aparte y no cuentan para el semáforo
  await expect(row(page, 'slow')).toContainText('1 consultas del panel (normal, no cuentan): la más lenta tarda 803 ms')
  // En verde no se muestra "Qué hacer"
  await expect(page.getByTestId('status-fix-headers')).toHaveCount(0)
  await expect(row(page, 'profile')).toContainText('mycen.id/ana')
  await expect(row(page, 'sitemap')).toContainText('40 direcciones')
  // Sin dato de versión en local: no se marca como problema
  await expect(row(page, 'release')).toHaveAttribute('data-level', 'unknown')
  await expect(page.getByTestId('status-security')).toContainText('Todo cumple las reglas.')
  // El chequeo profundo va con la sesión del super-admin y el perfil de prueba
  const deep = seen.find(s => s.deep)
  expect(deep?.auth).toMatch(/^Bearer /)
  expect(deep?.u).toBe('ana')
})

test('problemas: base caída, vista previa rota, recordatorios atrasados y una tabla sin RLS', async ({ page, context }) => {
  const state = adminState()
  state.systemStatus = {
    cron: [{ name: 'life-reminders', schedule: '* * * * *', active: true, last_start: new Date(Date.now() - 30 * 60_000).toISOString(), last_status: 'succeeded', failed_24h: 0 }],
  }
  state.selfcheck = [
    { rule: 'a', level: 'red', object: 'tabla_nueva' },
    { rule: 'b', level: 'info', object: 'reserved_usernames' },
  ]
  await installSupabaseMock(context, state, { signedIn: true })
  await mockHealth(context, { db: 'down', checks: ALL_OK.map(c => (c.id === 'og_image' ? { ...c, ok: false, status: 500 } : c)) })
  await page.goto('/super-admin/estado')
  await expect(page.getByTestId('status-overall')).toHaveAttribute('data-level', 'bad')
  await expect(page.getByTestId('status-overall')).toContainText('Hay un problema')
  await expect(row(page, 'database')).toHaveAttribute('data-level', 'bad')
  await expect(row(page, 'database')).toContainText('No responde')
  await expect(row(page, 'preview')).toContainText('código 500')
  await expect(row(page, 'reminders')).toHaveAttribute('data-level', 'bad')
  await expect(row(page, 'reminders')).toContainText('hace 30 min')
  // Nunca marcadas como revisadas: amarillo
  await expect(row(page, 'backup')).toHaveAttribute('data-level', 'warn')
  const sec = page.getByTestId('status-security')
  await expect(sec).toHaveAttribute('data-level', 'bad')
  await expect(page.getByTestId('finding-a')).toContainText('Tabla sin RLS')
  await expect(page.getByTestId('finding-a')).toContainText('tabla_nueva')
  // Lo informativo va aparte y plegado
  await expect(sec.getByText('reserved_usernames')).toBeHidden()
  await sec.getByText(/Para saber/).click()
  await expect(sec.getByText('reserved_usernames')).toBeVisible()
})

test('más chequeos: HSTS sin preload en rojo con "qué hacer"; tareas, fotos, GitHub y denuncias sólo en amarillo', async ({ page, context }) => {
  const state = adminState()
  state.statusSettings = { backup_checked_at: new Date().toISOString() }
  const old = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString()
  state.snapshots = [{ name: 'status_heavy', days: 0, computed_at: old(5), duration_ms: 50, error: null, error_at: null }]
  state.tables.profile_reports = [{ id: 'r1', profile_id: 'p1', reason: 'scam', status: 'open', created_at: old(30) }]
  state.systemStatus = {
    cron_runs: { alert_digest: old(9), link_scan: null },
    slow_queries: [{ query: 'select * from life_brain_items where user_id = $1 order by created_at', calls: 400, mean_ms: 950, total_ms: 380000 }],
  }
  await installSupabaseMock(context, state, { signedIn: true })
  await mockHealth(context, {
    checks: withCheck('headers', { headers: { ...SECURE_HEADERS, hsts: 'max-age=63072000; includeSubDomains' } })
      .map(c => (c.id === 'auth' ? { ...c, auth: { health: true, autoconfirm: true, disable_signup: false, google: true } } : c))
      .map(c => (c.id === 'files' ? { ...c, expires: new Date(Date.now() + 10 * 86_400_000).toISOString() } : c)),
  })
  await page.goto('/super-admin/estado')
  await expect(row(page, 'headers')).toHaveAttribute('data-level', 'bad')
  await expect(row(page, 'headers')).toContainText('HSTS sin preload')
  await expect(page.getByTestId('status-fix-headers')).toContainText('vercel.json')
  await expect(page.getByTestId('status-group-security')).toHaveAttribute('data-level', 'bad')
  await expect(row(page, 'auth')).toHaveAttribute('data-level', 'warn')
  await expect(row(page, 'auth')).toContainText('sin confirmar el mail')
  await expect(row(page, 'security_txt')).toHaveAttribute('data-level', 'warn')
  await expect(row(page, 'security_txt')).toContainText(/Vence en (9|10) días/)
  await expect(row(page, 'snapshots')).toHaveAttribute('data-level', 'warn')
  await expect(row(page, 'snapshots')).toContainText('con más de 2 h')
  await expect(row(page, 'monitor_alerts')).toContainText('hace 9 h: GitHub no la está corriendo')
  await expect(row(page, 'monitor_links')).toContainText('Nunca llamó a la base')
  await expect(row(page, 'moderation')).toHaveAttribute('data-level', 'warn')
  await expect(row(page, 'moderation')).toContainText('1 de 1 denuncias abiertas')
  await expect(row(page, 'slow')).toHaveAttribute('data-level', 'warn')
  await expect(row(page, 'slow')).toContainText('La más lenta: select * from life_brain_items')
  // Lo de tareas y moderación no pasa de amarillo; el grupo de Seguridad sí está en rojo por las cabeceras
  await expect(page.getByTestId('status-group-jobs')).toHaveAttribute('data-level', 'warn')
  await expect(page.getByTestId('status-group-usage')).toHaveAttribute('data-level', 'warn')
  await expect(page.getByTestId('status-overall')).toHaveAttribute('data-level', 'bad')
})

test('sólo cosas informativas (tareas, denuncias, security.txt) no ponen la pantalla en rojo', async ({ page, context }) => {
  const state = adminState()
  state.statusSettings = { backup_checked_at: new Date().toISOString() }
  state.snapshots = recentSnapshots()
  state.tables.profile_reports = [{ id: 'r1', profile_id: 'p1', reason: 'spam', status: 'open', created_at: new Date(Date.now() - 50 * 3_600_000).toISOString() }]
  state.systemStatus = { cron_runs: { alert_digest: null, link_scan: null } }
  await installSupabaseMock(context, state, { signedIn: true })
  await mockHealth(context, { checks: withCheck('files', { expires: '2020-01-01T00:00:00.000Z' }) })
  await page.goto('/super-admin/estado')
  await expect(row(page, 'security_txt')).toContainText('Ya venció')
  await expect(page.getByTestId('status-overall')).toHaveAttribute('data-level', 'warn')
})

test('sin chequeo profundo, esas filas quedan "sin datos"; ajustes y backup quedan en la actividad', async ({ page, context }) => {
  const state = adminState()
  await installSupabaseMock(context, state, { signedIn: true })
  await mockHealth(context, { checks: null })
  await page.goto('/super-admin/estado')
  await expect(page.getByText(/no respondieron/)).toBeVisible()
  for (const id of ['preview', 'sitemap', 'media', 'calendar', 'pages', 'headers', 'files', 'security_txt', 'sitemap_parts', 'profile_cdn', 'auth']) {
    await expect(row(page, id)).toHaveAttribute('data-level', 'unknown')
  }

  await row(page, 'backup').getByRole('button', { name: 'Las revisé hoy' }).click()
  await expect(row(page, 'backup')).toHaveAttribute('data-level', 'ok')

  await page.getByLabel('Límite de la base (MB)').fill('abc')
  await page.getByRole('button', { name: 'Guardar' }).click()
  await expect(page.getByText('Revisá el valor.')).toBeVisible()
  await page.getByLabel('Límite de la base (MB)').fill('16384')
  await page.getByRole('button', { name: 'Guardar' }).click()
  await expect(page.getByText('Guardado', { exact: true })).toBeVisible()
  await expect(row(page, 'size')).toContainText('16.384 MB')

  await page.goto('/super-admin/actividad')
  await expect(page.getByText('Cambió un ajuste del Estado del sistema').first()).toBeVisible()
})

test('en el celular está en la barra de abajo y pasa axe (celular y compu)', async ({ page, context }) => {
  await installSupabaseMock(context, adminState(), { signedIn: true })
  await mockHealth(context)
  for (const vp of [{ width: 390, height: 844 }, { width: 1280, height: 900 }]) {
    await page.setViewportSize(vp)
    await page.goto('/super-admin')
    if (vp.width < 1000) await page.locator('nav.fixed').getByRole('link', { name: 'Estado' }).click()
    else await page.getByRole('navigation', { name: 'Panel interno' }).first().getByRole('link', { name: 'Estado' }).click()
    await expect(page.getByTestId('status-overall')).toHaveAttribute('data-level', /ok|warn/)
    const results = await (await settledAxe(page)).withTags(['wcag2a', 'wcag2aa']).analyze()
    const bad = results.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
    expect(bad.map(v => `${vp.width} · ${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`)).toEqual([])
    // Nada se sale de la pantalla de costado
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  }
})

test('avisos push: qué falta configurar y claves generadas en el navegador sin mandarlas a ningún lado', async ({ page, context }) => {
  const state = adminState()
  // La función corrió, pero sin las claves VAPID cargadas en Supabase
  state.pushStatus = { run: { last_run_at: new Date().toISOString(), last_result: 'no_keys', last_ok_at: null, last_error: null, public_key: null, stats: null } }
  await installSupabaseMock(context, state, { signedIn: true })
  await mockHealth(context)
  const bodies: string[] = []
  page.on('request', r => { bodies.push(`${r.url()} ${r.postData() ?? ''}`) })
  await page.goto('/super-admin/estado')
  const card = page.getByTestId('push-card')
  await expect(card).toHaveAttribute('data-level', 'bad')
  // La web de prueba se arma sin VITE_VAPID_PUBLIC_KEY
  await expect(page.getByTestId('push-check-buildKey')).toContainText('Falta VITE_VAPID_PUBLIC_KEY')
  await expect(page.getByTestId('push-check-keys')).toContainText('Faltan VAPID_PUBLIC_KEY y VAPID_PRIVATE_KEY')
  await expect(page.getByTestId('push-check-cron')).toHaveAttribute('data-level', 'ok')
  await expect(page.getByTestId('push-check-devices')).toContainText('3 dispositivos de 2 personas')

  await page.getByTestId('vapid-generate').click()
  const pub = await page.getByTestId('vapid-public').inputValue()
  const priv = await page.getByTestId('vapid-private').inputValue()
  const cron = await page.getByTestId('cron-secret').inputValue()
  expect(pub).toMatch(/^B[A-Za-z0-9_-]{86}$/)
  expect(priv).toMatch(/^[A-Za-z0-9_-]{43}$/)
  expect(cron).toMatch(/^[A-Za-z0-9]{40}$/)
  await expect(card.getByText(/SECRETA\. Va sólo en Supabase/)).toBeVisible()
  // Se revisa otra vez (sale un pedido nuevo) y ninguna clave viajó ni quedó guardada
  await page.getByRole('button', { name: 'Revisar ahora' }).click()
  await expect(page.getByRole('button', { name: 'Revisar ahora' })).toBeEnabled()
  for (const secret of [priv, cron]) expect(bodies.some(b => b.includes(secret))).toBe(false)
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }))
  expect(stored.includes(priv) || stored.includes(cron)).toBe(false)
  // Otra vez da otras
  await page.getByRole('button', { name: 'Generar otras' }).click()
  await expect(page.getByTestId('vapid-private')).not.toHaveValue(priv)
})

test('avisos push sin la migración: lo dice y el resto del estado sigue', async ({ page, context }) => {
  const state = adminState()
  state.pushStatus = null
  await installSupabaseMock(context, state, { signedIn: true })
  await mockHealth(context)
  await page.goto('/super-admin/estado')
  await expect(page.getByTestId('push-card')).toContainText('20261209000001_web_push_status.sql')
  await expect(row(page, 'database')).toHaveAttribute('data-level', 'ok')
})

test('quien no es del equipo no entra', async ({ page, context }) => {
  await installSupabaseMock(context, createState({ profiles: [profileRow()] }), { signedIn: true })
  await page.goto('/super-admin/estado')
  await expect(page).not.toHaveURL(/super-admin/)
})
