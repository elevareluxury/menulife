import { describe, expect, it } from 'vitest'
import {
  daysUntil, evaluate, GROUPS, headerProblems, isPanelQuery, median, overall, parseHsts, ROW_GROUP, selfcheckLevel,
  splitSlowQueries, type DeepCheck, type HealthResult, type Inputs, type Row, type SystemStatus,
} from '@/modules/super-admin/lib/systemStatus'

// "Estado del sistema": umbrales de cada fila (verde / amarillo / rojo / sin datos).
const NOW = Date.parse('2026-10-31T12:00:00Z')

function status(over: Partial<SystemStatus> = {}): SystemStatus {
  return {
    checked_at: '2026-10-31T12:00:00Z',
    settings: { backup_checked_at: '2026-10-20T12:00:00Z' },
    probe_username: 'ana',
    db: { bytes: 100 * 1024 * 1024, connections: 10, max_connections: 60 },
    tables: [],
    storage: [{ bucket: 'media', files: 3, bytes: 5 * 1024 * 1024 }],
    cron: [
      { name: 'life-reminders', schedule: '* * * * *', active: true, last_start: '2026-10-31T11:59:20Z', last_status: 'succeeded', failed_24h: 0 },
      { name: 'mycen-purge-expired', schedule: '17 4 * * *', active: true, last_start: '2026-10-31T04:17:00Z', last_status: 'succeeded', failed_24h: 0 },
      { name: 'mycen-rate-hits-purge', schedule: '23 * * * *', active: true, last_start: '2026-10-31T11:23:00Z', last_status: 'succeeded', failed_24h: 0 },
      { name: 'mycen-admin-snapshots', schedule: '7 * * * *', active: true, last_start: '2026-10-31T11:07:00Z', last_status: 'succeeded', failed_24h: 0 },
    ],
    net: { ok: 60, client: 0, server: 0, failed: 0 },
    slow_queries: [{ query: 'select 1', calls: 10, mean_ms: 20, total_ms: 200 }],
    errors_by_day: Array.from({ length: 14 }, (_, i) => ({ day: `2026-10-${18 + i}`, people: 2 })),
    new_errors: [],
    signups: { started_1h: 2, completed_1h: 1, started_24h: 30, completed_24h: 20 },
    push_shown_1h: 4,
    sitemap_paths: 10,
    cron_runs: { alert_digest: '2026-10-31T11:40:00Z', link_scan: '2026-10-31T10:30:00Z' },
    moderation: { open: 2, open_24h: 0 },
    ...over,
  }
}

const HEALTH: HealthResult = {
  ok: true, db: 'ok', release: 'abc1234', ms: 240,
  checks: [
    { id: 'og', ok: true, status: 200, ms: 300 }, { id: 'og_image', ok: true, status: 200, ms: 500 },
    { id: 'sitemap', ok: true, status: 200, ms: 100, count: 34 }, { id: 'youtube_latest', ok: true, status: 200, ms: 400 },
    { id: 'media_cover', ok: true, status: 200, ms: 600 }, { id: 'calendar', ok: true, status: 404, ms: 90 },
    { id: 'pages', ok: true, status: 200, ms: 700, items: ['/', '/login', '/register', '/terminos', '/privacidad'].map(path => ({ path, ok: true, status: 200, ms: 300 })) },
    {
      id: 'headers', ok: true, status: 200, ms: 200,
      headers: { hsts: 'max-age=63072000; includeSubDomains; preload', csp: "default-src 'self'; script-src 'self' 'sha256-abc'; style-src 'self' 'unsafe-inline'", nosniff: 'nosniff' },
    },
    {
      id: 'files', ok: true, status: 200, ms: 150, expires: '2027-10-31T00:00:00.000Z',
      items: ['/robots.txt', '/.well-known/security.txt', '/manifest.webmanifest', '/favicon.ico'].map(path => ({ path, ok: true, status: 200, ms: 100 })),
    },
    {
      id: 'sitemap_parts', ok: true, status: 200, ms: 400, total: 3,
      items: ['/sitemap-static.xml', '/sitemap-p-1.xml', '/sitemap-j-1.xml'].map(path => ({ path, ok: true, status: 200, ms: 90 })),
    },
    { id: 'profile_cdn', ok: true, status: 200, ms: 120, cdn: { cache: 'public, s-maxage=30, stale-while-revalidate=600', vercel: 'HIT', json: true } },
    { id: 'auth', ok: true, status: 200, ms: 300, auth: { health: true, autoconfirm: false, disable_signup: false, google: true } },
  ],
}

const SNAPS = [{ name: 'overview', days: 30, computed_at: '2026-10-31T11:07:00Z' }, { name: 'status_heavy', days: 0, computed_at: '2026-10-31T11:07:30Z' }]
/** El chequeo profundo con un cambio en uno */
const withCheck = (id: DeepCheck['id'], over: Partial<DeepCheck>): HealthResult =>
  ({ ...HEALTH, checks: HEALTH.checks!.map(c => (c.id === id ? { ...c, ...over } : c)) })

const input = (over: Partial<Inputs> = {}): Inputs =>
  ({ status: status(), health: HEALTH, profile: { ok: true, ms: 200 }, panelRelease: 'abc1234', snapshots: SNAPS, now: NOW, ...over })
const row = (rows: Row[], id: Row['id']) => rows.find(r => r.id === id)!

describe('Estado del sistema', () => {
  it('todo en verde cuando todo responde', () => {
    const rows = evaluate(input())
    expect(rows.filter(r => r.level !== 'ok').map(r => r.id)).toEqual([])
    expect(overall(rows, 'ok')).toBe('ok')
  })

  it('base: lenta en amarillo, caída en rojo', () => {
    expect(row(evaluate(input({ health: { ...HEALTH, ms: 1200 } })), 'database').level).toBe('warn')
    expect(row(evaluate(input({ health: { ...HEALTH, ms: 3500 } })), 'database').level).toBe('bad')
    expect(row(evaluate(input({ health: null })), 'database').level).toBe('bad')
    expect(row(evaluate(input({ health: { ...HEALTH, ok: false, db: 'down' } })), 'database').level).toBe('bad')
  })

  it('versión distinta = panel viejo (recargar)', () => {
    expect(row(evaluate(input({ panelRelease: 'zzz9999' })), 'release').level).toBe('warn')
    expect(row(evaluate(input({ panelRelease: null })), 'release').level).toBe('unknown')
  })

  it('perfil público: error en rojo; sin perfil publicado, sin datos', () => {
    expect(row(evaluate(input({ profile: { ok: false, ms: 100 } })), 'profile').level).toBe('bad')
    expect(row(evaluate(input({ profile: { ok: true, ms: 1500 } })), 'profile').level).toBe('warn')
    expect(row(evaluate(input({ status: status({ probe_username: null }) })), 'profile').level).toBe('unknown')
  })

  it('sin el chequeo profundo, sus filas quedan sin datos (no en rojo)', () => {
    const rows = evaluate(input({ health: { ...HEALTH, checks: undefined } }))
    for (const id of ['preview', 'sitemap', 'media', 'calendar', 'pages', 'headers', 'files', 'security_txt', 'sitemap_parts', 'profile_cdn', 'auth'] as const) {
      expect(row(rows, id).level).toBe('unknown')
    }
  })

  it('vista previa o imagen caída = rojo; sitemap con menos direcciones que las públicas = amarillo', () => {
    const broken = { ...HEALTH, checks: HEALTH.checks!.map(c => (c.id === 'og_image' ? { ...c, ok: false, status: 500 } : c)) }
    expect(row(evaluate(input({ health: broken })), 'preview')).toMatchObject({ level: 'bad', facts: { status: 500 } })
    expect(row(evaluate(input({ status: status({ sitemap_paths: 50 }) })), 'sitemap').level).toBe('warn')
  })

  it('recordatorios: atrasados, fallidos, pausados o sin programar', () => {
    const job = status().cron![0]
    const at = (minAgo: number) => new Date(NOW - minAgo * 60_000).toISOString()
    expect(row(evaluate(input({ status: status({ cron: [{ ...job, last_start: at(5) }] }) })), 'reminders').level).toBe('warn')
    expect(row(evaluate(input({ status: status({ cron: [{ ...job, last_start: at(20) }] }) })), 'reminders').level).toBe('bad')
    expect(row(evaluate(input({ status: status({ cron: [{ ...job, last_status: 'failed' }] }) })), 'reminders').level).toBe('bad')
    expect(row(evaluate(input({ status: status({ cron: [{ ...job, active: false }] }) })), 'reminders').level).toBe('warn')
    expect(row(evaluate(input({ status: status({ cron: [] }) })), 'reminders')).toMatchObject({ level: 'unknown', facts: { state: 'notScheduled' } })
    expect(row(evaluate(input({ status: status({ cron: null }) })), 'reminders')).toMatchObject({ level: 'unknown', facts: { state: 'noCron' } })
  })

  it('errores: hoy contra la mediana de la semana y errores nuevos con muchas personas', () => {
    const days = (today: number) => Array.from({ length: 14 }, (_, i) => ({ day: `d${i}`, people: i === 13 ? today : 4 }))
    expect(row(evaluate(input({ status: status({ errors_by_day: days(9) }) })), 'errors').level).toBe('warn')
    expect(row(evaluate(input({ status: status({ errors_by_day: days(21) }) })), 'errors').level).toBe('bad')
    const fresh = (people: number) => [{ id: 'e', message: 'x', area: 'profile', release: 'abc', first_seen: '', people }]
    expect(row(evaluate(input({ status: status({ new_errors: fresh(12) }) })), 'errors').level).toBe('warn')
    expect(row(evaluate(input({ status: status({ new_errors: fresh(60) }) })), 'errors').level).toBe('bad')
  })

  it('registros: empezados sin terminar = algo roto', () => {
    const s = (g: SystemStatus['signups']) => row(evaluate(input({ status: status({ signups: g }) })), 'signups').level
    expect(s({ started_1h: 12, completed_1h: 0, started_24h: 12, completed_24h: 3 })).toBe('bad')
    expect(s({ started_1h: 0, completed_1h: 0, started_24h: 25, completed_24h: 0 })).toBe('bad')
    expect(s({ started_1h: 0, completed_1h: 0, started_24h: 30, completed_24h: 4 })).toBe('warn')
    expect(s({ started_1h: 3, completed_1h: 0, started_24h: 5, completed_24h: 0 })).toBe('ok')
  })

  it('tamaño de la base, conexiones y archivos contra el plan (y el límite elegido)', () => {
    const big = status({ db: { bytes: 7.5 * 1024 ** 3, connections: 10, max_connections: 60 } })
    expect(row(evaluate(input({ status: big })), 'size').level).toBe('bad')
    expect(row(evaluate(input({ status: { ...big, settings: { ...big.settings, db_limit_mb: String(16 * 1024) } } })), 'size').level).toBe('ok')
    expect(row(evaluate(input({ status: status({ db: { bytes: 1, connections: 50, max_connections: 60 } }) })), 'size').level).toBe('warn')
    expect(row(evaluate(input({ status: status({ storage: [{ bucket: 'm', files: 1, bytes: 95 * 1024 ** 3 }] }) })), 'storage').level).toBe('bad')
    expect(row(evaluate(input({ status: status({ storage: null }) })), 'storage').level).toBe('unknown')
  })

  it('vista previa: la primera visita en frío (3 s) es amarillo; rojo recién desde 8 s', () => {
    expect(row(evaluate(input({ health: withCheck('og', { ms: 2900 }) })), 'preview').level).toBe('ok')
    expect(row(evaluate(input({ health: withCheck('og', { ms: 3200 }) })), 'preview').level).toBe('warn')
    expect(row(evaluate(input({ health: withCheck('og', { ms: 8500 }) })), 'preview').level).toBe('bad')
  })

  it('páginas principales: una que no abre = rojo; lentas = amarillo', () => {
    const items = HEALTH.checks!.find(c => c.id === 'pages')!.items!
    const down = row(evaluate(input({ health: withCheck('pages', { items: items.map(i => (i.path === '/login' ? { ...i, ok: false, status: 500 } : i)) }) })), 'pages')
    expect(down).toMatchObject({ level: 'bad', facts: { failed: '/login (500)' } })
    expect(row(evaluate(input({ health: withCheck('pages', { items: items.map(i => ({ ...i, ms: 3500 })) }) })), 'pages').level).toBe('warn')
  })

  it('cabeceras: HSTS con preload, includeSubDomains y un año; CSP sin unsafe-inline en scripts; nosniff', () => {
    const ok = HEALTH.checks!.find(c => c.id === 'headers')!.headers!
    expect(headerProblems(ok)).toEqual([])
    expect(headerProblems({ ...ok, hsts: null })).toEqual(['hsts_missing'])
    expect(headerProblems({ ...ok, hsts: 'max-age=63072000; includeSubDomains' })).toEqual(['hsts_preload'])
    expect(headerProblems({ ...ok, hsts: 'max-age=86400; preload' })).toEqual(['hsts_short', 'hsts_subdomains'])
    expect(headerProblems({ ...ok, csp: "default-src 'self'; script-src 'self' 'unsafe-inline'" })).toEqual(['csp_inline'])
    expect(headerProblems({ ...ok, csp: "default-src 'self'" })).toEqual(['csp_self'])
    expect(headerProblems({ ...ok, csp: null, nosniff: null })).toEqual(['csp_missing', 'nosniff'])
    // 'unsafe-inline' en estilos no es problema (sólo en scripts)
    expect(headerProblems({ ...ok, csp: "script-src 'self'; style-src 'self' 'unsafe-inline'" })).toEqual([])
    expect(parseHsts('max-age="31536000"; includeSubDomains; preload')).toEqual({ maxAge: 31536000, includeSubDomains: true, preload: true })
    expect(parseHsts(null)).toBeNull()
    // Perder el preload saca al dominio de la lista: rojo. Sólo nosniff: amarillo
    expect(row(evaluate(input({ health: withCheck('headers', { headers: { ...ok, hsts: 'max-age=63072000' } }) })), 'headers'))
      .toMatchObject({ level: 'bad', codes: ['hsts_subdomains', 'hsts_preload'] })
    expect(row(evaluate(input({ health: withCheck('headers', { headers: { ...ok, nosniff: null } }) })), 'headers').level).toBe('warn')
    expect(row(evaluate(input({ health: withCheck('headers', { headers: undefined, status: 0 }) })), 'headers'))
      .toMatchObject({ level: 'bad', codes: ['unreachable'] })
  })

  it('archivos públicos: robots.txt con error = rojo (Google deja de rastrear); manifest o favicon = amarillo', () => {
    const items = HEALTH.checks!.find(c => c.id === 'files')!.items!
    const broken = (path: string) => withCheck('files', { items: items.map(i => (i.path === path ? { ...i, ok: false, status: 503 } : i)) })
    expect(row(evaluate(input({ health: broken('/robots.txt') })), 'files').level).toBe('bad')
    expect(row(evaluate(input({ health: broken('/favicon.ico') })), 'files')).toMatchObject({ level: 'warn', facts: { failed: '/favicon.ico (503)' } })
    // security.txt tiene su fila (Seguridad), no cuenta acá
    expect(row(evaluate(input({ health: broken('/.well-known/security.txt') })), 'files').level).toBe('ok')
    expect(row(evaluate(input({ health: broken('/.well-known/security.txt') })), 'security_txt')).toMatchObject({ level: 'warn', facts: { state: 'missing' } })
  })

  it('security.txt: aviso 30 días antes de vencer, vencido o sin fecha', () => {
    const at = (iso: string | null) => row(evaluate(input({ health: withCheck('files', { expires: iso }) })), 'security_txt')
    expect(at('2027-10-31T00:00:00Z')).toMatchObject({ level: 'ok', facts: { state: 'ok' } })
    expect(at('2026-11-20T00:00:00Z')).toMatchObject({ level: 'warn', facts: { state: 'soon', days: 19 } })
    expect(at('2026-10-01T00:00:00Z')).toMatchObject({ level: 'warn', facts: { state: 'expired' } })
    expect(at(null)).toMatchObject({ level: 'warn', facts: { state: 'noDate' } })
    expect(daysUntil('no es fecha', NOW)).toBeNull()
  })

  it('partes del sitemap: una caída = rojo, una vacía = amarillo', () => {
    const items = HEALTH.checks!.find(c => c.id === 'sitemap_parts')!.items!
    const down = row(evaluate(input({ health: withCheck('sitemap_parts', { ok: false, items: [{ ...items[0], ok: false, status: 500 }, items[1]] }) })), 'sitemap_parts')
    expect(down).toMatchObject({ level: 'bad', codes: ['/sitemap-static.xml|500'] })
    const empty = row(evaluate(input({ health: withCheck('sitemap_parts', { ok: false, items: [items[0], { ...items[1], ok: false, empty: true }] }) })), 'sitemap_parts')
    expect(empty).toMatchObject({ level: 'warn', codes: ['/sitemap-p-1.xml|empty'] })
    expect(row(evaluate(input({ health: withCheck('sitemap_parts', { ok: false, status: 503, items: [] }) })), 'sitemap_parts').level).toBe('bad')
  })

  it('perfil desde la CDN: sin caché = amarillo; sin responder = rojo', () => {
    expect(row(evaluate(input({ health: withCheck('profile_cdn', { cdn: { cache: null, vercel: 'MISS', json: true } }) })), 'profile_cdn'))
      .toMatchObject({ level: 'warn', facts: { cached: 'no' } })
    // Vercel puede no reenviar CDN-Cache-Control: alcanza con un HIT
    expect(row(evaluate(input({ health: withCheck('profile_cdn', { cdn: { cache: null, vercel: 'HIT', json: true } }) })), 'profile_cdn').level).toBe('ok')
    expect(row(evaluate(input({ health: withCheck('profile_cdn', { ok: false, status: 502, cdn: { cache: 'no-store', vercel: null, json: true } }) })), 'profile_cdn').level).toBe('bad')
  })

  it('Supabase Auth: caído = rojo; ajustes distintos a producción = amarillo con el motivo', () => {
    const auth = (a: NonNullable<DeepCheck['auth']>) => row(evaluate(input({ health: withCheck('auth', { auth: a }) })), 'auth')
    expect(auth({ health: false, autoconfirm: null, disable_signup: null, google: null }).level).toBe('bad')
    expect(auth({ health: true, autoconfirm: true, disable_signup: true, google: false }))
      .toMatchObject({ level: 'warn', codes: ['autoconfirm', 'signups_off', 'google_off'] })
    expect(auth({ health: true, autoconfirm: null, disable_signup: null, google: null })).toMatchObject({ level: 'warn', codes: ['settings'] })
  })

  it('tareas de pg_cron: faltan, en pausa, fallaron o atrasadas = amarillo (nunca rojo)', () => {
    const base = status().cron!
    const withJob = (name: string, over: Record<string, unknown> | null) =>
      status({ cron: over === null ? base.filter(j => j.name !== name) : base.map(j => (j.name === name ? { ...j, ...over } : j)) })
    const job = (st: SystemStatus, id: Row['id']) => row(evaluate(input({ status: st })), id)
    expect(job(withJob('mycen-purge-expired', null), 'job_purge')).toMatchObject({ level: 'warn', facts: { state: 'missing' } })
    expect(job(withJob('mycen-rate-hits-purge', { active: false }), 'job_rate')).toMatchObject({ level: 'warn', facts: { state: 'paused' } })
    expect(job(withJob('mycen-admin-snapshots', { last_status: 'failed' }), 'job_snapshots')).toMatchObject({ level: 'warn', facts: { state: 'failed' } })
    expect(job(withJob('mycen-admin-snapshots', { last_start: '2026-10-31T09:07:00Z' }), 'job_snapshots')).toMatchObject({ level: 'warn', facts: { state: 'late', minutes: 173 } })
    expect(job(withJob('mycen-purge-expired', { last_start: null }), 'job_purge')).toMatchObject({ level: 'warn', facts: { state: 'never' } })
    // Diaria: 20 h desde la última está bien
    expect(job(withJob('mycen-purge-expired', { last_start: '2026-10-30T16:00:00Z' }), 'job_purge').level).toBe('ok')
    expect(job(status({ cron: null }), 'job_purge').level).toBe('unknown')
    expect(overall(evaluate(input({ status: withJob('mycen-purge-expired', { last_status: 'failed' }) })), 'ok')).toBe('warn')
  })

  it('fotos del panel: alguna con más de 2 h o sin calcular = amarillo', () => {
    expect(row(evaluate(input()), 'snapshots')).toMatchObject({ level: 'ok', facts: { oldest: 53 } })
    expect(row(evaluate(input({ snapshots: [...SNAPS, { name: 'growth_overview', days: 7, computed_at: '2026-10-31T08:00:00Z' }] })), 'snapshots'))
      .toMatchObject({ level: 'warn', facts: { stale: 1, oldest: 240 } })
    expect(row(evaluate(input({ snapshots: [...SNAPS, { name: 'x', days: 0, computed_at: null }] })), 'snapshots')).toMatchObject({ level: 'warn', facts: { never: 1 } })
    expect(row(evaluate(input({ snapshots: null })), 'snapshots').level).toBe('unknown')
  })

  it('tareas de GitHub: sin llamar a la base hace más de 6 h o nunca = amarillo', () => {
    expect(row(evaluate(input()), 'monitor_alerts')).toMatchObject({ level: 'ok', facts: { minutes: 20 } })
    expect(row(evaluate(input({ status: status({ cron_runs: { alert_digest: '2026-10-31T05:00:00Z', link_scan: null } }) })), 'monitor_alerts').level).toBe('warn')
    expect(row(evaluate(input({ status: status({ cron_runs: { alert_digest: null, link_scan: null } }) })), 'monitor_links'))
      .toMatchObject({ level: 'warn', facts: { minutes: null } })
    // Sin la migración 20261212000001: sin datos
    expect(row(evaluate(input({ status: status({ cron_runs: undefined }) })), 'monitor_links').level).toBe('unknown')
  })

  it('denuncias: alguna abierta hace más de 24 h = amarillo', () => {
    expect(row(evaluate(input({ status: status({ moderation: { open: 3, open_24h: 1 } }) })), 'moderation')).toMatchObject({ level: 'warn', facts: { open: 3, late: 1 } })
    expect(row(evaluate(input({ status: status({ moderation: undefined }) })), 'moderation').level).toBe('unknown')
  })

  it('consultas lentas: las del panel van aparte y no cuentan', () => {
    const panel = { query: 'WITH pgrst_source AS (SELECT "public"."admin_growth_overview"($1))', calls: 12, mean_ms: 803, total_ms: 9636 }
    const user = { query: 'SELECT "public"."get_public_profile"($1)', calls: 900, mean_ms: 42, total_ms: 37800 }
    // Sin la migración (todo junto): igual se separan en el navegador
    const mixed = row(evaluate(input({ status: status({ slow_queries: [panel, user] }) })), 'slow')
    expect(mixed).toMatchObject({ level: 'ok', facts: { ms: 42, panel: 1, panelMs: 803, query: null } })
    const slowUser = { ...user, mean_ms: 950 }
    expect(row(evaluate(input({ status: status({ slow_queries: [slowUser], slow_panel: [panel] }) })), 'slow'))
      .toMatchObject({ level: 'warn', facts: { ms: 950, query: user.query, panel: 1 } })
    expect(isPanelQuery('select public.mycen_compute_overview($1)')).toBe(true)
    expect(isPanelQuery('select sb_admin_x($1)')).toBe(false)
    expect(splitSlowQueries({ slow_queries: null, slow_panel: null })).toEqual({ user: null, panel: [] })
  })

  it('cada fila tiene su grupo y ningún grupo queda vacío', () => {
    const rows = evaluate(input())
    for (const r of rows) expect(GROUPS).toContain(ROW_GROUP[r.id])
    for (const g of GROUPS) expect(rows.some(r => ROW_GROUP[r.id] === g)).toBe(true)
  })

  it('consultas lentas y copias de seguridad', () => {
    const q = (ms: number) => status({ slow_queries: [{ query: 'q', calls: 9, mean_ms: ms, total_ms: ms * 9 }] })
    expect(row(evaluate(input({ status: q(800) })), 'slow').level).toBe('warn')
    expect(row(evaluate(input({ status: q(2500) })), 'slow').level).toBe('bad')
    expect(row(evaluate(input({ status: status({ slow_queries: [] }) })), 'slow').level).toBe('ok')
    expect(row(evaluate(input({ status: status({ slow_queries: null }) })), 'slow').level).toBe('unknown')
    expect(row(evaluate(input({ status: status({ settings: {} }) })), 'backup').level).toBe('warn')
    expect(row(evaluate(input({ status: status({ settings: { backup_checked_at: '2026-06-01T00:00:00Z' } }) })), 'backup').level).toBe('bad')
  })

  it('autochequeo: rojo si algo quedó expuesto; la información no cambia el color', () => {
    expect(selfcheckLevel([{ rule: 'a', level: 'red', object: 't' }])).toBe('bad')
    expect(selfcheckLevel([{ rule: 'h', level: 'yellow', object: 't' }, { rule: 'b', level: 'info', object: 'x' }])).toBe('warn')
    expect(selfcheckLevel([{ rule: 'b', level: 'info', object: 'x' }])).toBe('ok')
    expect(selfcheckLevel(null)).toBe('unknown')
    expect(overall(evaluate(input()), 'bad')).toBe('bad')
  })

  it('mediana', () => {
    expect(median([])).toBe(0)
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 2, 3])).toBe(2.5)
  })
})
