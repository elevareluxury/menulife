// "Estado del sistema" (panel del equipo): reglas puras que convierten lo medido en un semáforo por fila.
// La pantalla (EstadoTab) pone los textos; acá sólo hay números y umbrales (tests en tests/unit/systemStatus.test.ts).

export type Level = 'ok' | 'warn' | 'bad' | 'unknown'

export type DeepCheckId =
  | 'og' | 'og_image' | 'sitemap' | 'youtube_latest' | 'media_cover' | 'calendar'
  | 'pages' | 'headers' | 'files' | 'sitemap_parts' | 'profile_cdn' | 'auth'
/** Una dirección probada dentro de un chequeo (páginas, archivos públicos, partes del sitemap) */
export interface DeepItem { path: string; ok: boolean; status: number; ms: number; empty?: boolean }
/** Igual a DeepCheck de api/health.ts (lo que devuelve el servidor, sin juicio salvo `ok`) */
export interface DeepCheck {
  id: DeepCheckId; ok: boolean; status: number; ms: number; count?: number
  items?: DeepItem[]
  /** sitemap_parts: cuántas partes lista el índice (se revisan hasta SITEMAP_PARTS_CAP) */
  total?: number
  /** headers: las cabeceras de "/" tal cual llegaron */
  headers?: { hsts: string | null; csp: string | null; nosniff: string | null }
  /** files: el campo Expires de /.well-known/security.txt */
  expires?: string | null
  /** profile_cdn: cabeceras de caché de /api/profile */
  cdn?: { cache: string | null; vercel: string | null; json: boolean }
  /** auth: /auth/v1/health y lo que dice /auth/v1/settings (null = no se pudo leer) */
  auth?: { health: boolean; autoconfirm: boolean | null; disable_signup: boolean | null; google: boolean | null }
}

/** Lo que devuelve /api/health (con ?deep=1, `checks`); `ms` = ida y vuelta medida en el navegador */
export interface HealthResult { ok: boolean; db: string; release: string | null; ms: number; checks?: DeepCheck[] }

/** Prueba del perfil público (get_public_profile sin sesión) */
export interface ProfileProbe { ok: boolean; ms: number }

export interface CronJob { name: string; schedule: string; active: boolean; last_start: string | null; last_status: string | null; failed_24h: number }

/** Una consulta de pg_stat_statements (texto normalizado: sin valores) */
export interface SlowQuery { query: string; calls: number; mean_ms: number; total_ms: number }

export interface SystemStatus {
  checked_at: string
  settings: Partial<Record<'probe_username' | 'backup_checked_at' | 'db_limit_mb' | 'storage_limit_mb', string>>
  probe_username: string | null
  db: { bytes: number; connections: number; max_connections: number }
  tables: { name: string; bytes: number; rows: number }[]
  storage: { bucket: string; files: number; bytes: number }[] | null
  cron: CronJob[] | null
  net: { ok: number; client: number; server: number; failed: number } | null
  /** Desde 20261212000001: sólo lo que dispara la gente; las del panel van en slow_panel */
  slow_queries: SlowQuery[] | null
  slow_panel?: SlowQuery[] | null
  errors_by_day: { day: string; people: number }[]
  new_errors: { id: string; message: string; area: string; release: string | null; first_seen: string; people: number }[]
  signups: { started_1h: number; completed_1h: number; started_24h: number; completed_24h: number }
  push_shown_1h: number
  sitemap_paths: number
  /** Desde 20261212000001: última llamada de las tareas de GitHub Actions (cron_alert_digest, cron_recent_links) */
  cron_runs?: { alert_digest: string | null; link_scan: string | null } | null
  /** Desde 20261212000001: denuncias abiertas y cuántas esperan hace más de 24 h */
  moderation?: { open: number; open_24h: number } | null
}

export type FindingRule = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h' | 'i' | 'j'
export interface Finding { rule: FindingRule; level: 'red' | 'yellow' | 'info'; object: string }

export type RowId =
  | 'database' | 'release' | 'profile' | 'profile_cdn' | 'pages' | 'preview' | 'sitemap' | 'sitemap_parts' | 'files'
  | 'media' | 'calendar'
  | 'headers' | 'security_txt' | 'auth'
  | 'reminders' | 'job_purge' | 'job_rate' | 'job_snapshots' | 'snapshots' | 'monitor_alerts' | 'monitor_links'
  | 'errors' | 'signups' | 'moderation'
  | 'size' | 'slow' | 'storage' | 'backup'

/** Grupos de la pantalla (en este orden) */
export type GroupId = 'web' | 'security' | 'jobs' | 'usage' | 'data'
export const GROUPS: GroupId[] = ['web', 'security', 'jobs', 'usage', 'data']
export const ROW_GROUP: Record<RowId, GroupId> = {
  database: 'web', release: 'web', profile: 'web', profile_cdn: 'web', pages: 'web', preview: 'web', sitemap: 'web',
  sitemap_parts: 'web', files: 'web', media: 'web', calendar: 'web',
  headers: 'security', security_txt: 'security', auth: 'security',
  reminders: 'jobs', job_purge: 'jobs', job_rate: 'jobs', job_snapshots: 'jobs', snapshots: 'jobs',
  monitor_alerts: 'jobs', monitor_links: 'jobs',
  errors: 'usage', signups: 'usage', moderation: 'usage',
  size: 'data', slow: 'data', storage: 'data', backup: 'data',
}

/** `codes`: qué falla en filas con varias causas (cabeceras, Auth, partes del sitemap); la pantalla los traduce */
export interface Row { id: RowId; level: Level; facts: Record<string, number | string | null>; codes?: string[] }

/** Una fila por cada tarea de pg_cron que tiene que existir (life-reminders tiene su fila propia) */
export const EXPECTED_JOBS = [
  { row: 'job_purge', name: 'mycen-purge-expired', maxMinutes: 26 * 60 },
  { row: 'job_rate', name: 'mycen-rate-hits-purge', maxMinutes: 90 },
  { row: 'job_snapshots', name: 'mycen-admin-snapshots', maxMinutes: 90 },
] as const satisfies readonly { row: RowId; name: string; maxMinutes: number }[]

/** Partes del sitemap que se piden como mucho en cada revisión (igual a SITEMAP_PARTS_CAP de api/health.ts) */
export const SITEMAP_PARTS_CAP = 10
/** Las tareas de GitHub Actions corren cada 15 min y cada hora, pero GitHub las atrasa: aviso recién a las 6 h */
export const MONITOR_LATE_MINUTES = 6 * 60
/** Una foto del panel se recalcula cada hora: con más de 2 h, la tarea de cada hora no está andando */
export const SNAPSHOT_STALE_MINUTES = 120
const YEAR_SECONDS = 365 * 86_400

/** Funciones del panel: pesadas a propósito (recorren todo); no cuentan para el semáforo de consultas lentas */
const PANEL_QUERY_RE = /\b(admin_[a-z0-9_]+|mycen_compute_[a-z0-9_]+|mycen_refresh_admin_snapshots|mycen_admin_snapshot[a-z0-9_]*)"?\s*\(/i
export const isPanelQuery = (query: string) => PANEL_QUERY_RE.test(query)

/** Las consultas de la gente y las del panel, por separado (con o sin la migración 20261212000001) */
export function splitSlowQueries(s: Pick<SystemStatus, 'slow_queries' | 'slow_panel'>): { user: SlowQuery[] | null; panel: SlowQuery[] } {
  const all = s.slow_queries
  const panel = [...(s.slow_panel ?? []), ...(all ?? []).filter(q => isPanelQuery(q.query))].sort((a, b) => b.mean_ms - a.mean_ms)
  return { user: all ? all.filter(q => !isPanelQuery(q.query)).sort((a, b) => b.mean_ms - a.mean_ms) : null, panel }
}

/** Strict-Transport-Security: max-age (segundos) y sus dos marcas; null si no vino */
export function parseHsts(value: string | null): { maxAge: number; includeSubDomains: boolean; preload: boolean } | null {
  if (!value) return null
  const parts = value.split(';').map(p => p.trim().toLowerCase())
  const age = parts.map(p => /^max-age\s*=\s*"?(\d+)"?$/.exec(p)?.[1]).find(Boolean)
  return { maxAge: age ? Number(age) : 0, includeSubDomains: parts.includes('includesubdomains'), preload: parts.includes('preload') }
}

/** Qué falta en las cabeceras de seguridad de "/" (vacío = todo bien) */
export function headerProblems(h: { hsts: string | null; csp: string | null; nosniff: string | null }): string[] {
  const out: string[] = []
  const hsts = parseHsts(h.hsts)
  if (!hsts) out.push('hsts_missing')
  else {
    if (hsts.maxAge < YEAR_SECONDS) out.push('hsts_short')
    if (!hsts.includeSubDomains) out.push('hsts_subdomains')
    if (!hsts.preload) out.push('hsts_preload')
  }
  if (!h.csp) out.push('csp_missing')
  else {
    const scriptSrc = h.csp.split(';').map(d => d.trim()).find(d => /^script-src\s/i.test(d)) ?? ''
    if (!/'self'/i.test(scriptSrc)) out.push('csp_self')
    if (/'unsafe-inline'/i.test(scriptSrc)) out.push('csp_inline')
  }
  if ((h.nosniff ?? '').trim().toLowerCase() !== 'nosniff') out.push('nosniff')
  return out
}

/** Días hasta una fecha (negativo = ya pasó); null si no hay fecha válida */
export function daysUntil(iso: string | null | undefined, now: number): number | null {
  const t = iso ? Date.parse(iso) : NaN
  return Number.isFinite(t) ? Math.floor((t - now) / DAY) : null
}

/** Minutos desde una fecha (null si no hay) */
const minutesSince = (iso: string | null | undefined, now: number) =>
  iso && Number.isFinite(Date.parse(iso)) ? Math.max(0, Math.round((now - Date.parse(iso)) / 60_000)) : null

export interface SnapshotAge { name: string; days: number; computed_at: string | null }

/** Supabase Pro (docs/lanzamiento/salida-web.md): 8 GB de base y 100 GB de archivos; se cambian en los ajustes */
export const DEFAULT_DB_LIMIT_MB = 8 * 1024
export const DEFAULT_STORAGE_LIMIT_MB = 100 * 1024
const MB = 1024 * 1024
const DAY = 86_400_000

const byLatency = (ms: number, warnAt: number, badAt = Infinity): Level => (ms >= badAt ? 'bad' : ms >= warnAt ? 'warn' : 'ok')
const byShare = (share: number): Level => (share > 0.9 ? 'bad' : share > 0.7 ? 'warn' : 'ok')
export const worstOf = (levels: Level[]): Level =>
  levels.includes('bad') ? 'bad' : levels.includes('warn') ? 'warn' : levels.every(l => l === 'unknown') ? 'unknown' : 'ok'

export function median(values: number[]): number {
  if (!values.length) return 0
  const s = [...values].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

export interface Inputs {
  status: SystemStatus | null
  health: HealthResult | null
  profile: ProfileProbe | null
  /** Versión con la que se armó este panel (VITE_VERCEL_GIT_COMMIT_SHA, 7 caracteres) */
  panelRelease: string | null
  /** admin_snapshot_info (null = no se pudo leer) */
  snapshots?: SnapshotAge[] | null
  now: number
}

export function evaluate({ status: s, health: h, profile, panelRelease, snapshots = null, now }: Inputs): Row[] {
  const check = (id: DeepCheckId) => h?.checks?.find(c => c.id === id) ?? null
  const rows: Row[] = []

  // E1 — Base de datos (de punta a punta, desde el navegador)
  rows.push({
    id: 'database',
    level: !h || h.db !== 'ok' ? 'bad' : byLatency(h.ms, 800, 3000),
    facts: { ms: h ? Math.round(h.ms) : null, up: h?.db === 'ok' ? 'yes' : 'no' },
  })

  // E2 — Versión publicada contra la de este panel
  rows.push({
    id: 'release',
    level: !h?.release || !panelRelease ? 'unknown' : h.release === panelRelease ? 'ok' : 'warn',
    facts: { live: h?.release ?? null, panel: panelRelease },
  })

  // E3 — Un perfil público, como lo pide un visitante
  rows.push({
    id: 'profile',
    level: !s?.probe_username || !profile ? 'unknown' : !profile.ok ? 'bad' : byLatency(profile.ms, 1000),
    facts: { username: s?.probe_username ?? null, ms: profile ? Math.round(profile.ms) : null },
  })

  // W1 — El perfil desde la CDN (/api/profile): responde y la CDN lo guarda
  const cdn = check('profile_cdn')
  {
    const cached = !!cdn?.cdn && (/s-maxage/i.test(cdn.cdn.cache ?? '') || /^(HIT|STALE|REVALIDATED)$/i.test(cdn.cdn.vercel ?? ''))
    rows.push({
      id: 'profile_cdn',
      level: !cdn ? 'unknown' : cdn.status !== 200 || !cdn.cdn?.json ? 'bad' : !cached ? 'warn' : byLatency(cdn.ms, 3000),
      facts: { ms: cdn ? Math.round(cdn.ms) : null, status: cdn?.status ?? null, cached: cached ? 'yes' : 'no' },
    })
  }

  // W2 — Páginas principales (landing, acceso, legales): 200 con HTML
  const pages = check('pages')
  {
    const items = pages?.items ?? []
    const failed = items.filter(i => !i.ok)
    const slowest = Math.max(0, ...items.map(i => i.ms))
    rows.push({
      id: 'pages',
      level: !items.length ? 'unknown' : failed.length ? 'bad' : byLatency(slowest, 3000),
      facts: { count: items.length || null, ms: Math.round(slowest), failed: failed.map(i => `${i.path} (${i.status})`).join(', ') || null },
    })
  }

  // E4 — Vista previa al compartir (HTML para WhatsApp y su imagen)
  const og = check('og'), ogImg = check('og_image')
  rows.push({
    id: 'preview',
    // La función Edge arranca en frío en la primera visita del día (unos 3 s): amarillo desde 3 s, rojo desde 8
    level: !og || !ogImg ? 'unknown' : !og.ok || !ogImg.ok ? 'bad' : byLatency(Math.max(og.ms, ogImg.ms), 3000, 8000),
    facts: { ms: og && ogImg ? Math.max(og.ms, ogImg.ms) : null, status: og && !og.ok ? og.status : ogImg && !ogImg.ok ? ogImg.status : null },
  })

  // E5 — Sitemap: responde y tiene al menos lo que la base dice que es público
  const sm = check('sitemap')
  rows.push({
    id: 'sitemap',
    level: !sm ? 'unknown' : !sm.ok ? 'bad' : s && (sm.count ?? 0) < s.sitemap_paths ? 'warn' : 'ok',
    facts: { urls: sm?.count ?? null, expected: s?.sitemap_paths ?? null },
  })

  // W3 — Cada parte del sitemap (hasta SITEMAP_PARTS_CAP): responde y tiene direcciones
  const parts = check('sitemap_parts')
  {
    const items = parts?.items ?? []
    const down = items.filter(i => i.status !== 200)
    const empty = items.filter(i => i.status === 200 && i.empty)
    rows.push({
      id: 'sitemap_parts',
      level: !parts ? 'unknown' : (!parts.ok && !items.length) || down.length ? 'bad' : empty.length ? 'warn' : 'ok',
      facts: { checked: items.length, total: parts?.total ?? null, status: parts?.status ?? null },
      codes: [...down.map(i => `${i.path}|${i.status}`), ...empty.map(i => `${i.path}|empty`)],
    })
  }

  // W4 — Archivos públicos chicos: robots.txt (si da error, Google deja de rastrear), manifest y favicon
  const files = check('files')
  {
    const items = (files?.items ?? []).filter(i => !i.path.includes('security.txt'))
    const failed = items.filter(i => !i.ok)
    rows.push({
      id: 'files',
      level: !items.length ? 'unknown' : failed.some(i => i.path.includes('robots')) ? 'bad' : failed.length ? 'warn' : 'ok',
      facts: { failed: failed.map(i => `${i.path} (${i.status})`).join(', ') || null },
    })
  }

  // E6 — "Último video" y portadas automáticas (dependen de YouTube y compañía)
  const yt = check('youtube_latest'), cover = check('media_cover')
  rows.push({
    id: 'media',
    level: !yt || !cover ? 'unknown' : !yt.ok || !cover.ok ? 'bad' : byLatency(Math.max(yt.ms, cover.ms), 4000),
    facts: { latest: yt ? (yt.ok ? 'ok' : yt.status) : null, cover: cover ? (cover.ok ? 'ok' : cover.status) : null },
  })

  // E7 — Calendario de tareas (.ics)
  const cal = check('calendar')
  rows.push({ id: 'calendar', level: !cal ? 'unknown' : cal.ok ? 'ok' : 'bad', facts: { status: cal?.status ?? null } })

  // S1 — Cabeceras de seguridad de "/": perder HSTS con preload saca al dominio de la lista de los navegadores
  const hdr = check('headers')
  {
    const problems = hdr?.headers ? headerProblems(hdr.headers) : []
    rows.push({
      id: 'headers',
      level: !hdr ? 'unknown' : !hdr.headers || problems.some(p => p !== 'nosniff') ? 'bad' : problems.length ? 'warn' : 'ok',
      facts: { status: hdr?.status ?? null },
      codes: hdr && !hdr.headers ? ['unreachable'] : problems,
    })
  }

  // S2 — security.txt: aviso 30 días antes de que venza (o si ya venció)
  const sec = files?.items?.find(i => i.path.includes('security.txt')) ?? null
  {
    const days = daysUntil(files?.expires, now)
    const state = !sec ? null : !sec.ok ? 'missing' : days === null ? 'noDate' : days < 0 ? 'expired' : days <= 30 ? 'soon' : 'ok'
    rows.push({ id: 'security_txt', level: state === null ? 'unknown' : state === 'ok' ? 'ok' : 'warn', facts: { days, state } })
  }

  // S3 — Supabase Auth: responde y está configurado como en producción (confirmar el mail, registros, Google)
  const auth = check('auth')
  {
    const a = auth?.auth
    const codes: string[] = []
    if (a?.health) {
      if (a.autoconfirm === null) codes.push('settings')
      else {
        if (a.autoconfirm) codes.push('autoconfirm')
        if (a.disable_signup) codes.push('signups_off')
        if (!a.google) codes.push('google_off')
      }
    }
    rows.push({ id: 'auth', level: !a ? 'unknown' : !a.health ? 'bad' : codes.length ? 'warn' : 'ok', facts: { ms: auth ? Math.round(auth.ms) : null }, codes })
  }

  // E8 — Recordatorios push: la tarea programada que corre cada minuto
  const job = s?.cron?.find(j => /remind/i.test(j.name)) ?? null
  const minutesAgo = job?.last_start ? Math.round((now - Date.parse(job.last_start)) / 60_000) : null
  let reminders: Level = 'unknown'
  if (job) {
    if (!job.active) reminders = 'warn'
    else if (job.last_status === 'failed' || minutesAgo === null || minutesAgo > 15) reminders = 'bad'
    else if (minutesAgo > 3 || (s?.net?.server ?? 0) > 0 || job.failed_24h > 0) reminders = 'warn'
    else reminders = 'ok'
  }
  rows.push({
    id: 'reminders',
    level: reminders,
    facts: {
      state: !s?.cron ? 'noCron' : !job ? 'notScheduled' : !job.active ? 'paused' : 'scheduled',
      minutes: minutesAgo, failed: job?.failed_24h ?? null, push: s?.push_shown_1h ?? null, serverErrors: s?.net?.server ?? null,
    },
  })

  // J1 — Las otras tareas de pg_cron: existen, están prendidas y su última corrida salió bien y es reciente.
  // Nunca pasan de amarillo: si fallan, la web sigue andando (se acumulan datos viejos o el panel calcula en vivo).
  for (const exp of EXPECTED_JOBS) {
    const j = s?.cron?.find(c => c.name === exp.name) ?? null
    const ago = minutesSince(j?.last_start, now)
    const state = !s?.cron ? null : !j ? 'missing' : !j.active ? 'paused' : !j.last_start ? 'never'
      : j.last_status === 'failed' ? 'failed' : (ago ?? 0) > exp.maxMinutes ? 'late' : 'ok'
    rows.push({
      id: exp.row,
      level: state === null ? 'unknown' : state === 'ok' ? 'ok' : 'warn',
      facts: { state, minutes: ago, failed: j?.failed_24h ?? null, name: exp.name },
    })
  }

  // J2 — Fotos del panel (admin_snapshot_info): ninguna con más de 2 h
  if (snapshots?.length) {
    const never = snapshots.filter(x => !x.computed_at).length
    const ages = snapshots.map(x => minutesSince(x.computed_at, now)).filter((m): m is number => m !== null)
    const stale = ages.filter(m => m > SNAPSHOT_STALE_MINUTES).length
    rows.push({
      id: 'snapshots',
      level: never || stale ? 'warn' : 'ok',
      facts: { never, stale, oldest: ages.length ? Math.max(...ages) : null, total: snapshots.length },
    })
  } else rows.push({ id: 'snapshots', level: 'unknown', facts: {} })

  // J3 — Tareas de GitHub Actions (avisos al equipo y revisión de links): cuándo llamaron a la base por última vez
  for (const [id, key] of [['monitor_alerts', 'alert_digest'], ['monitor_links', 'link_scan']] as const) {
    const runs = s?.cron_runs
    const ago = minutesSince(runs?.[key], now)
    rows.push({ id, level: !runs ? 'unknown' : ago === null || ago > MONITOR_LATE_MINUTES ? 'warn' : 'ok', facts: { minutes: ago } })
  }

  // E9 — Errores de la app: hoy contra la mediana de los 7 días anteriores; errores nuevos con muchas personas
  if (s) {
    const days = s.errors_by_day
    const today = days[days.length - 1]?.people ?? 0
    const base = Math.max(1, median(days.slice(-8, -1).map(d => d.people)))
    const topNew = Math.max(0, ...s.new_errors.map(e => e.people))
    const level: Level = today > 5 * base || topNew >= 50 ? 'bad' : today > 2 * base || topNew >= 10 ? 'warn' : 'ok'
    rows.push({ id: 'errors', level, facts: { today, base, fresh: s.new_errors.length, topNew } })
  } else rows.push({ id: 'errors', level: 'unknown', facts: {} })

  // E11 — Registros: si se empiezan y no se terminan, algo se rompió (CAPTCHA, Auth, mails)
  if (s) {
    const g = s.signups
    const level: Level =
      (g.started_1h >= 10 && g.completed_1h === 0) || (g.started_24h >= 20 && g.completed_24h === 0) ? 'bad'
        : g.started_24h >= 20 && g.completed_24h / g.started_24h < 0.2 ? 'warn' : 'ok'
    rows.push({ id: 'signups', level, facts: { ...g } })
  } else rows.push({ id: 'signups', level: 'unknown', facts: {} })

  // U1 — Denuncias: alguna abierta hace más de 24 h (sólo cantidades)
  const mod = s?.moderation
  rows.push({
    id: 'moderation',
    level: !mod ? 'unknown' : mod.open_24h > 0 ? 'warn' : 'ok',
    facts: { open: mod?.open ?? null, late: mod?.open_24h ?? null },
  })

  // E12 — Tamaño de la base y conexiones
  if (s) {
    const limit = Number(s.settings.db_limit_mb) || DEFAULT_DB_LIMIT_MB
    const share = s.db.bytes / (limit * MB)
    const conn = s.db.max_connections ? s.db.connections / s.db.max_connections : 0
    rows.push({
      id: 'size', level: worstOf([byShare(share), byShare(conn)]),
      facts: { mb: Math.round(s.db.bytes / MB), limitMb: limit, pct: Math.round(share * 100), connections: s.db.connections, max: s.db.max_connections },
    })
  } else rows.push({ id: 'size', level: 'unknown', facts: {} })

  // E13 — Consultas lentas (promedio): sólo las que dispara la gente; las del panel son pesadas a propósito
  const slow = s ? splitSlowQueries(s) : { user: null, panel: [] }
  const top = slow.user?.[0] ?? null
  const slowest = slow.user ? top?.mean_ms ?? 0 : null
  rows.push({
    id: 'slow',
    level: slowest === null ? 'unknown' : byLatency(slowest, 500, 2000),
    facts: {
      ms: slowest === null ? null : Math.round(slowest),
      query: top && top.mean_ms >= 500 ? top.query : null,
      panel: slow.panel.length, panelMs: slow.panel.length ? Math.round(slow.panel[0].mean_ms) : null,
    },
  })

  // E14 — Archivos (Storage)
  if (s?.storage) {
    const limit = Number(s.settings.storage_limit_mb) || DEFAULT_STORAGE_LIMIT_MB
    const bytes = s.storage.reduce((n, b) => n + b.bytes, 0)
    const share = bytes / (limit * MB)
    rows.push({ id: 'storage', level: byShare(share), facts: { mb: Math.round(bytes / MB), limitMb: limit, pct: Math.round(share * 100) } })
  } else rows.push({ id: 'storage', level: 'unknown', facts: {} })

  // E16 — Copias de seguridad: cuándo se revisó por última vez (no se puede consultar por SQL)
  const checkedAt = s?.settings.backup_checked_at ?? null
  const backupDays = checkedAt ? Math.floor((now - Date.parse(checkedAt)) / DAY) : null
  rows.push({
    id: 'backup',
    level: !s ? 'unknown' : backupDays === null ? 'warn' : backupDays > 90 ? 'bad' : backupDays > 30 ? 'warn' : 'ok',
    facts: { days: backupDays, at: checkedAt },
  })

  return rows
}

/** Semáforo de las reglas del autochequeo: rojo = algo expuesto; amarillo = a mejorar; info no cambia el color */
export function selfcheckLevel(findings: Finding[] | null): Level {
  if (!findings) return 'unknown'
  if (findings.some(f => f.level === 'red')) return 'bad'
  if (findings.some(f => f.level === 'yellow')) return 'warn'
  return 'ok'
}

export function overall(rows: Row[], security: Level): Level {
  return worstOf([...rows.map(r => r.level), security])
}
