import type { BrowserContext, Route } from '@playwright/test'
import { isModuleLive } from '../../../src/modules/profile/lib/moduleSchedule'
import { PUBLIC_RESTAURANT_COLUMNS } from '../../../src/modules/public/lib/publicRestaurant'
import { isReservedUsername } from '../../../src/lib/reservedUsernames'
import { testPng } from './testImages'
import { habitReminderDue, isReminderNag, taskReminderDue } from '../../../src/modules/life/lib/reminderPlan'
import { todayKey, zonedTimeToDate } from '../../../src/modules/life/lib/zonedTime'

// Supabase simulado para los E2E: PostgREST en memoria (filtros básicos) + las RPC públicas de
// Identity con la misma lógica que la base (supabase/migrations/20261001000001… a 20261012000001…).
// Si cambia una RPC en la base, este archivo tiene que acompañarla.

type Row = Record<string, unknown>

export const OWNER_ID = '11111111-1111-4111-8111-111111111111'

export interface MockState {
  tables: Record<string, Row[]>
  /** old_username → profile_id (profile_username_history) */
  usernameHistory: Record<string, string>
  /** Llamadas a RPC, en orden */
  rpcCalls: { fn: string; args: Row }[]
  /** Respuesta de profile_traffic_sources (Fase 7) */
  trafficSources?: { source: string | null; referrer_host: string | null; visits: number; visitors: number }[]
  /** Fotos del panel (admin_snapshot_info) y si "Actualizar ahora" no llega a tiempo */
  snapshots?: { name: string; days: number; computed_at: string | null; duration_ms: number | null; error: string | null; error_at: string | null }[]
  snapshotRefreshFails?: boolean
  /** Chat de soporte: si el equipo figura en línea y cuántos latidos mandó el panel */
  supportTeamOnline?: boolean
  supportHeartbeats?: number
  /** Interruptores del sitio (get_site_flags / admin_set_site_flag) */
  siteFlags?: { business: boolean; signups?: boolean; messages?: boolean; subscriptions?: boolean; polls?: boolean }
  /** Estado del sistema: lo que cambia sobre la respuesta de admin_system_status y los hallazgos del autochequeo */
  systemStatus?: Row
  selfcheck?: { rule: string; level: 'red' | 'yellow' | 'info'; object: string }[]
  /** Avisos push (admin_push_status): lo que cambia sobre una respuesta con todo andando; null = la RPC falla */
  pushStatus?: Row | null
  /** Crecimiento: respuestas de admin_growth_* (si no, unas de ejemplo calculadas sobre el estado) */
  growth?: { overview?: Row; retention?: Row[]; funnel?: Row; adoption?: Row }
  /** Soporte, parte 2: estado de acceso simulado por cuenta (dos pasos, bloqueo, email sin confirmar) */
  authFlags?: Record<string, { mfa?: number; banned?: boolean; unconfirmed?: boolean }>
  /** Ajustes del Estado del sistema (admin_set_status_setting) */
  statusSettings?: Record<string, string>
  /**
   * Onboarding de Life OS (user_settings.life_onboarding_at): las cuentas de las pruebas ya lo vieron, salvo con
   * 'pending' (la cuenta nunca lo vio y, sin metas, hábitos ni tareas, se muestra al entrar a Life).
   */
  lifeOnboarding?: 'pending'
  /** Escrituras por PostgREST, en orden */
  writes: { method: 'POST' | 'PATCH' | 'DELETE'; table: string; body: unknown }[]
}

export function profileRow(overrides: Row = {}): Row {
  const now = new Date().toISOString()
  return {
    id: 'p-ana', user_id: OWNER_ID, identity_id: 'id-ana', restaurant_id: null, username: 'ana', space_slug: null,
    display_name: 'Ana Pérez', descriptor: 'Diseñadora', bio: 'Hago marcas.',
    avatar_url: null, cover_url: null, purpose: 'professional', status: 'published', is_primary: true,
    theme: {}, primary_action: null, contact_card: { enabled: false }, default_locale: 'es', translations: {},
    tags: [], onboarding_step: 5, username_changed_at: null, published_at: now, created_at: now, updated_at: now,
    visibility: 'public', revision: 0, published_version_id: null, suspended_at: null, suspension_reason: null,
    huella_salt: null, status_text: null, available: false,
    ...overrides,
  }
}

/** Space secundario de Ana: /ana/{slug} (Fase 10) */
export function spaceRow(slug: string, overrides: Row = {}): Row {
  return profileRow({ id: `p-${slug}`, username: null, space_slug: slug, is_primary: false, display_name: `Ana ${slug}`, ...overrides })
}

export function moduleRow(overrides: Row = {}): Row {
  const now = new Date().toISOString()
  return {
    id: `m-${Math.random().toString(36).slice(2, 8)}`, profile_id: 'p-ana', type: 'link', title: 'Mi portfolio',
    content: { url: 'https://ana.design', link_type: 'website' }, config: {}, translations: {},
    position: 0, visibility: 'active', deleted_at: null, created_at: now, updated_at: now,
    ...overrides,
  }
}

export function projectRow(overrides: Row = {}): Row {
  const now = new Date().toISOString()
  return {
    id: `pr-${Math.random().toString(36).slice(2, 8)}`, identity_id: 'id-ana', type: 'project', title: 'Café Luna',
    slug: 'cafe-luna', summary: 'Identidad 2025', cover_url: null, data: {}, translations: {}, status: 'draft',
    visibility: 'public', published_snapshot: null, published_at: null, created_at: now, updated_at: now,
    ...overrides,
  }
}

/** Como publish_project: congela el proyecto (con sus bloques) en published_snapshot. */
export function publishProjectRow(state: MockState, project: Row): Row {
  project.published_snapshot = projectSnapshot(state, project)
  project.published_at = new Date().toISOString()
  project.status = 'published'
  return project
}

export function createState(seed: Partial<MockState['tables']> = {}, usernameHistory: Record<string, string> = {}): MockState {
  const state: MockState = {
    tables: {
      profiles: [], profile_modules: [], profile_stats_daily: [], profile_versions: [], content_objects: [], content_blocks: [],
      profile_reports: [], super_admins: [], profile_messages: [], profile_subscribers: [],
      ...seed,
    },
    usernameHistory,
    rpcCalls: [],
    writes: [],
  }
  // Como la migración de la Fase 2: cada perfil publicado arranca con su versión 1
  for (const p of state.tables.profiles) {
    if (p.status === 'published' && !p.published_version_id) insertVersion(state, p, null)
  }
  return state
}

// ── Versiones (misma lógica que supabase/migrations/20261008000001…) ─────────

/** = mycen_space_snapshot: la composición pública de la versión de trabajo. */
function snapshotOf(state: MockState, p: Row): Row {
  const modules = state.tables.profile_modules
    .filter(m => m.profile_id === p.id && m.visibility === 'active' && m.deleted_at == null)
    .sort((a, b) => Number(a.position) - Number(b.position))
    .map(m => ({ id: m.id, type: m.type, title: m.title, content: m.content, config: m.config, translations: m.translations }))
  const card = p.contact_card as Row | null
  return JSON.parse(JSON.stringify({
    id: p.id, username: p.username, display_name: p.display_name, descriptor: p.descriptor, bio: p.bio,
    avatar_url: p.avatar_url, cover_url: p.cover_url, purpose: p.purpose, tags: p.tags,
    theme: p.theme, huella_salt: p.huella_salt ?? null,
    primary_action: p.primary_action, default_locale: p.default_locale, translations: p.translations,
    has_contact_card: !!card?.enabled, contact_card: card, modules,
  }))
}

function insertVersion(state: MockState, p: Row, restoredFrom: string | null): Row {
  const versions = state.tables.profile_versions.filter(v => v.profile_id === p.id)
  const v = {
    id: `v-${Math.random().toString(36).slice(2, 8)}`, profile_id: p.id,
    version_number: versions.reduce((n, x) => Math.max(n, Number(x.version_number)), 0) + 1,
    snapshot: snapshotOf(state, p), restored_from: restoredFrom, note: null, created_at: new Date().toISOString(),
  }
  state.tables.profile_versions.push(v)
  p.published_version_id = v.id
  p.status = 'published'
  return v
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

// ── Proyectos (misma lógica que supabase/migrations/20261009000001…) ─────────

/** = mycen_project_snapshot */
function projectSnapshot(state: MockState, o: Row): Row {
  const blocks = state.tables.content_blocks
    .filter(b => b.content_object_id === o.id)
    .sort((a, b) => Number(a.position) - Number(b.position))
    .map(b => ({ id: b.id, type: b.type, data: b.data, translations: b.translations ?? {} }))
  return JSON.parse(JSON.stringify({
    id: o.id, type: o.type, title: o.title, summary: o.summary, cover_url: o.cover_url,
    data: o.data ?? {}, translations: o.translations ?? {}, blocks,
  }))
}

/** = mycen_project_cards */
function projectCards(state: MockState, identityId: unknown, username: string, ids: unknown[] | null): Row[] {
  const live = state.tables.content_objects.filter(o =>
    o.identity_id === identityId && o.type === 'project' && o.status === 'published' && o.published_snapshot)
  const chosen = ids
    ? [...new Set(ids.filter((x): x is string => typeof x === 'string'))]
      .map(id => live.find(o => o.id === id && o.visibility !== 'private')).filter((o): o is Row => !!o)
    : live.filter(o => o.visibility === 'public').sort((a, b) => String(b.published_at).localeCompare(String(a.published_at)))
  return chosen.map(o => {
    const snap = o.published_snapshot as Row
    return {
      id: o.id, slug: o.slug, path: `/${username}/projects/${o.slug}`,
      title: snap.title, summary: snap.summary ?? null, cover_url: snap.cover_url ?? null, translations: snap.translations ?? {},
    }
  })
}

/** = mycen_resolve_modules (Fase 7: sin los módulos que no están en su horario) */
function resolveModules(state: MockState, p: Row, modules: Row[]): Row[] {
  return modules.filter(m => isModuleLive(m.config as Row)).map(m => {
    const c = (m.content ?? {}) as Row
    if (m.type === 'project') return { ...m, projects: projectCards(state, p.identity_id, String(p.username), [c.project_id]) }
    if (m.type === 'portfolio') {
      const ids = Array.isArray(c.project_ids) && c.project_ids.length ? c.project_ids : null
      return { ...m, projects: projectCards(state, p.identity_id, String(p.username), ids) }
    }
    return m
  })
}

function publicProject(state: MockState, username: string, slug: string, isOwner: boolean): unknown {
  const u = username.trim().toLowerCase()
  const p = state.tables.profiles.find(x => x.username === u)
  if (!p) {
    const id = state.usernameHistory[u]
    const target = state.tables.profiles.find(x => x.id === id && x.status === 'published' && x.visibility !== 'private' && !x.suspended_at)
    return target ? { redirect: target.username } : null
  }
  if (p.suspended_at) return { status: 'unavailable' }
  if ((p.status !== 'published' || p.visibility === 'private') && !isOwner) return { status: 'unavailable' }
  const o = state.tables.content_objects.find(x => x.identity_id === p.identity_id && x.type === 'project' && x.slug === slug.trim().toLowerCase())
  if (!o) return null
  let project: Row
  if (o.status === 'published' && o.visibility !== 'private') project = o.published_snapshot as Row
  else if (isOwner && o.status !== 'archived') project = projectSnapshot(state, o)
  else return { status: 'unavailable' }
  const space = publishedSnapshot(state, p) ?? snapshotOf(state, p)
  return {
    ...project, slug: o.slug, status: o.status, visibility: o.visibility, is_owner: isOwner,
    space: {
      id: p.id, username: p.username, display_name: space.display_name, avatar_url: space.avatar_url,
      theme: space.theme ?? {}, default_locale: space.default_locale, translations: space.translations ?? {}, visibility: p.visibility,
    },
  }
}

// ── PostgREST mínimo ─────────────────────────────────────────────────────────

function matches(row: Row, key: string, raw: string): boolean {
  const [op, ...rest] = raw.split('.')
  const value = rest.join('.')
  const cell = row[key]
  const str = cell == null ? null : String(cell)
  switch (op) {
    case 'eq': return str === value
    case 'neq': return str !== value
    case 'gt': return str != null && str > value
    case 'gte': return str != null && str >= value
    case 'lt': return str != null && str < value
    case 'lte': return str != null && str <= value
    case 'is': return value === 'null' ? cell == null : String(cell) === value
    case 'in': return value.replace(/^\(|\)$/g, '').split(',').map(v => v.replace(/^"|"$/g, '')).includes(str ?? '')
    default: return true
  }
}

/** Valores por defecto de las columnas (como en la base) al insertar */
const DEFAULTS: Record<string, Row> = {
  profiles: {
    restaurant_id: null, username: null, space_slug: null, descriptor: null, bio: null, avatar_url: null, cover_url: null,
    purpose: null, status: 'draft', is_primary: true, theme: {}, primary_action: null, contact_card: { enabled: false },
    default_locale: 'es', translations: {}, tags: [], onboarding_step: 0, published_at: null, visibility: 'public',
    revision: 0, published_version_id: null, suspended_at: null, suspension_reason: null,
  },
  profile_modules: { config: {}, translations: {}, visibility: 'active', deleted_at: null },
  content_objects: { status: 'draft', visibility: 'public', summary: null, cover_url: null, data: {}, translations: {}, published_snapshot: null, published_at: null },
  content_blocks: { data: {}, translations: {}, position: 0 },
  // Life OS (V1 · etapas 09–10)
  life_habits: {
    is_active: true, goal_id: null, target_value: null, unit: null, anchor: null, reminder_time: null, reminder_enabled: false,
    frequency: { type: 'daily', days: [0, 1, 2, 3, 4, 5, 6] },
  },
  life_habit_logs: { value: 1 },
  // Dinero: categorías propias (20261029000001)
  life_categories: { icon: null, archived_at: null },
}

/** Índices únicos parciales (sólo valores no nulos), como en la base: el segundo insert da 23505 */
const UNIQUE: Record<string, string[]> = {
  // 20261103000002_life_task_next_once: una sola siguiente ocurrencia por tarea
  life_brain_items: ['occurrence_of'],
}

/** "Max rows" de la API de Supabase (Settings → API) */
const MAX_ROWS = 1000
const NON_FILTERS = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns', 'or'])
const PUBLIC_COLUMNS = new Set<string>(PUBLIC_RESTAURANT_COLUMNS)

function filterRows(rows: Row[], params: URLSearchParams): Row[] {
  let out = rows.filter(r => [...params.entries()].every(([k, v]) => NON_FILTERS.has(k) || matches(r, k, v)))
  const order = params.get('order')
  if (order) {
    const keys = order.split(',').map(s => { const [col, dir] = s.split('.'); return { col, desc: dir === 'desc' } })
    out = [...out].sort((a, b) => {
      for (const { col, desc } of keys) {
        const x = String(a[col] ?? ''), y = String(b[col] ?? '')
        if (x !== y) return (x < y ? -1 : 1) * (desc ? -1 : 1)
      }
      return 0
    })
  }
  // Paginado como PostgREST (range() de supabase-js manda offset y limit) y con el tope "Max rows" de Supabase (1000
  // por defecto): una lectura sin paginar que pasa ese número sale cortada, como en producción
  const offset = Number(params.get('offset') ?? 0) || 0
  const limit = Math.min(Number(params.get('limit') ?? MAX_ROWS) || MAX_ROWS, MAX_ROWS)
  return out.slice(offset, offset + limit)
}

// ── RPC (misma lógica que la base) ───────────────────────────────────────────

function publishedSnapshot(state: MockState, p: Row): Row | null {
  if (p.status !== 'published' || !p.published_version_id) return null
  return (state.tables.profile_versions.find(v => v.id === p.published_version_id)?.snapshot as Row) ?? null
}

// ── Spaces (misma lógica que supabase/migrations/20261012000001…) ───────────

const primaryOf = (state: MockState, p: Row) => state.tables.profiles.find(x => x.identity_id === p.identity_id && x.is_primary && x.username)

/** = mycen_space_handle: "ana" o "ana/estudio" */
function handleOf(state: MockState, p: Row): string {
  return p.username ? String(p.username) : `${primaryOf(state, p)?.username ?? ''}/${p.space_slug}`
}

/** = mycen_space_suspended: él o el principal que lo contiene */
const spaceSuspended = (state: MockState, p: Row) => !!p.suspended_at || (!!p.space_slug && !!primaryOf(state, p)?.suspended_at)

/** = mycen_find_space */
function findSpace(state: MockState, raw: string): { p?: Row; redirect?: string } {
  const handle = raw.trim().toLowerCase()
  if (!/^[a-z0-9][a-z0-9_-]{0,62}(\/[a-z0-9][a-z0-9-]{0,39})?$/.test(handle)) return {}
  const [user, slug] = handle.split('/')
  const root = state.tables.profiles.find(x => x.username === user)
  if (!root) {
    const r = state.tables.profiles.find(x => x.id === state.usernameHistory[user])
    if (!r || r.suspended_at) return {}
    if (!slug) return r.status === 'published' && r.visibility !== 'private' ? { redirect: String(r.username) } : {}
    const n = r.is_primary && state.tables.profiles.find(x => x.identity_id === r.identity_id && x.space_slug === slug
      && x.status === 'published' && x.visibility !== 'private' && !x.suspended_at)
    return n ? { redirect: `${r.username}/${slug}` } : {}
  }
  if (!slug) return { p: root }
  if (!root.is_primary) return {}
  return { p: state.tables.profiles.find(x => x.identity_id === root.identity_id && x.space_slug === slug) }
}

/** = mycen_space_rules (al insertar o cambiar un Space por PostgREST). Devuelve el error, si hay. */
function spaceRules(state: MockState, row: Row, old: Row | null): string | null {
  if (old && (old.space_slug == null) !== (row.space_slug == null)) return 'SPACE_ADDRESS_LOCKED'
  if (row.space_slug != null) {
    row.space_slug = String(row.space_slug).trim().toLowerCase()
    if (!old) row.is_primary = false
    const slug = String(row.space_slug)
    if (!/^[a-z0-9][a-z0-9-]{0,38}[a-z0-9]$/.test(slug) || slug.includes('--')) return 'SPACE_SLUG_INVALID'
    if (['projects', 'project', 'proyectos', 'proyecto', 'spaces', 'space', 'edit', 'editar', 'settings', 'studio', 'admin',
      'api', 'og', 'vcard', 'qr', 'p', 'about', 'contact', 'links'].includes(slug)) return 'SPACE_SLUG_RESERVED'
    if (state.tables.profiles.some(x => x !== old && x.identity_id === row.identity_id && x.space_slug === slug)) return 'SPACE_SLUG_TAKEN'
  }
  if (row.status === 'archived' && row.is_primary) return 'PRIMARY_NOT_ARCHIVABLE'
  if (!row.restaurant_id && row.status !== 'archived' && (!old || old.status === 'archived')
    && state.tables.profiles.filter(x => x !== old && x.user_id === row.user_id && x.status !== 'archived').length >= 5) {
    return 'SPACE_LIMIT_REACHED'
  }
  return null
}

function publicProfile(state: MockState, handle: string, isOwner: boolean): unknown {
  const { p, redirect } = findSpace(state, handle)
  if (redirect) return { redirect }
  if (!p) return null
  // Fase 8: suspendido (él o su principal) = no lo ve nadie
  if (spaceSuspended(state, p)) return { status: 'unavailable' }
  if ((p.status !== 'published' || p.visibility === 'private') && !isOwner) return { status: 'unavailable' }
  // El visitante ve la versión publicada; el dueño, si no publicó, su borrador
  const base = { ...(publishedSnapshot(state, p) ?? snapshotOf(state, p)) }
  delete base.contact_card
  const h = handleOf(state, p)
  const username = h.split('/')[0]
  return {
    ...base, id: p.id, username, handle: h, space_slug: p.space_slug ?? null, status: p.status, visibility: p.visibility,
    is_owner: isOwner, business: null,
    // V1: perfil vivo (de la fila, sin volver a publicar)
    status_text: p.status_text ?? null, available: !!p.available,
    // Verificación de cuenta: en el mock se marca en la fila del perfil (en la base, identities.verified_at)
    verified: !!p.verified,
    modules: resolveModules(state, { ...p, username }, base.modules as Row[]),
  }
}

// Cuentas del panel: una por dueña de perfil (la de la sesión es ana@example.com)
function mockAccounts(state: MockState) {
  const users = [...new Set(state.tables.profiles.map(p => String(p.user_id)))]
  return users.map(uid => {
    const primary = state.tables.profiles.find(p => p.user_id === uid && p.is_primary) ?? state.tables.profiles.find(p => p.user_id === uid)!
    return {
      user_id: uid, email: uid === OWNER_ID ? 'ana@example.com' : `${primary.username ?? 'persona'}@example.com`,
      created_at: String(primary.created_at), last_sign_in_at: String(primary.updated_at),
      display_name: primary.display_name, username: primary.username, status: primary.status,
      suspended: state.tables.profiles.some(p => p.user_id === uid && p.suspended_at), verified: false,
      spaces: state.tables.profiles.filter(p => p.user_id === uid && p.status !== 'archived').length, has_business: false,
    }
  })
}

// La base anota sola cada acción del equipo (admin_audit_log); el mock hace lo mismo con las que simula
function audit(state: MockState, action: string, targetType: string, targetId: string, details: Row) {
  ;(state.tables.admin_audit_log ??= []).push({
    id: `aud-${(state.tables.admin_audit_log?.length ?? 0) + 1}`, action, target_type: targetType, target_id: targetId,
    details, created_at: new Date(Date.now() + (state.tables.admin_audit_log?.length ?? 0)).toISOString(), admin_email: 'ana@example.com',
  })
}

/** = mycen_contact_key: email en minúsculas; un teléfono, sólo sus dígitos */
function contactKey(contact: string): string {
  if (contact.includes('@')) return contact.trim().toLowerCase()
  const digits = contact.replace(/\D/g, '')
  return digits.length >= 6 ? digits : contact.trim().toLowerCase()
}

function senderBlocked(state: MockState, profileId: string, contact: string): boolean {
  return (state.tables.profile_blocked_senders ?? []).some(b => b.profile_id === profileId && b.contact_key === contactKey(contact))
}

// Reglas de suspensión (= profiles_suspension_rule_check, 20261216000001)
const SUSPENSION_RULES = ['spam', 'scam', 'impersonation', 'hate', 'violence', 'sexual', 'illegal', 'copyright', 'privacy', 'other']

// Soporte (20261213000001): consultas y mensajes del mock
const SUPPORT_KINDS = ['question', 'account', 'bug', 'appeal', 'data_access', 'data_erasure', 'legal']
const supportTickets = (state: MockState) => (state.tables.support_tickets ??= [])
const supportMessages = (state: MockState) => (state.tables.support_messages ??= [])
function newTicket(state: MockState, fields: Row, body: string): Row {
  const list = supportTickets(state)
  const now = new Date().toISOString()
  const kind = String(fields.kind)
  const due = new Date(Date.now() + (kind === 'data_access' ? 10 * 86_400_000 : kind === 'data_erasure' ? 7 * 86_400_000 : 86_400_000)).toISOString()
  const t: Row = { id: `tk-${list.length + 1}`, number: 1001 + list.length, status: 'new', priority: 'normal', locale: 'es', assignee: null,
    profile_id: null, context: {}, created_at: now, updated_at: now, due_at: due, ...fields }
  list.push(t)
  supportMessages(state).push({ id: `sm-${supportMessages(state).length + 1}`, ticket_id: t.id, author: 'user', body, created_at: now,
    email_status: null, email_error: null, author_id: fields.user_id ?? null })
  return t
}

const RPC_FLAG: Record<string, 'messages' | 'subscriptions' | 'polls'> = {
  submit_profile_message: 'messages', submit_profile_collab: 'messages', subscribe_profile: 'subscriptions', vote_profile_poll: 'polls',
}

function rpc(state: MockState, fn: string, args: Row, isOwner: boolean): unknown {
  // Interruptores de emergencia: como el gancho previo de la base (mycen_pre_request → 503 FEATURE_PAUSED)
  const flag = RPC_FLAG[fn]
  if (flag && state.siteFlags?.[flag] === false) throw new Error('FEATURE_PAUSED')
  state.rpcCalls.push({ fn, args })
  switch (fn) {
    case 'get_public_profile': return publicProfile(state, String(args.p_username ?? ''), isOwner)
    case 'get_profile_contact_card': {
      const p = state.tables.profiles.find(x => x.id === args.p_profile_id)
      if (!p || spaceSuspended(state, p)) return null
      const published = publishedSnapshot(state, p)
      const card = (isOwner && !published ? p.contact_card : published?.contact_card) as Row | undefined
      if (!card?.enabled) return null
      const rest = { ...card }
      delete rest.enabled
      const h = handleOf(state, p)
      return { ...rest, username: h.split('/')[0], handle: h }
    }
    case 'publish_space': {
      const p = state.tables.profiles.find(x => x.id === args.p_profile_id)
      if (!p || !isOwner) throw new Error('NOT_OWNER')
      const current = publishedSnapshot(state, p)
      if (current && same(current, snapshotOf(state, p))) {
        const v = state.tables.profile_versions.find(x => x.id === p.published_version_id)!
        return { version_id: v.id, version_number: v.version_number }
      }
      const v = insertVersion(state, p, null)
      return { version_id: v.id, version_number: v.version_number }
    }
    case 'restore_space_version': {
      const old = state.tables.profile_versions.find(x => x.id === args.p_version_id)
      const p = old && state.tables.profiles.find(x => x.id === old.profile_id)
      if (!old || !p || !isOwner) throw new Error('NOT_OWNER')
      const snap = old.snapshot as Row
      for (const k of ['display_name', 'descriptor', 'bio', 'avatar_url', 'cover_url', 'purpose', 'tags', 'theme',
        'primary_action', 'default_locale', 'translations', 'contact_card']) p[k] = snap[k]
      p.revision = Number(p.revision) + 1
      const ids = (snap.modules as Row[]).map(m => m.id)
      for (const m of state.tables.profile_modules.filter(x => x.profile_id === p.id && x.deleted_at == null)) {
        if (!ids.includes(m.id)) m.visibility = 'hidden'
      }
      ;(snap.modules as Row[]).forEach((sm, i) => {
        const m = state.tables.profile_modules.find(x => x.id === sm.id)
        if (m) Object.assign(m, { title: sm.title, content: sm.content, translations: sm.translations, position: (i + 1) * 10, visibility: 'active', deleted_at: null })
      })
      const v = insertVersion(state, p, String(old.id))
      return { version_id: v.id, version_number: v.version_number }
    }
    case 'space_publish_state': {
      const p = state.tables.profiles.find(x => x.id === args.p_profile_id)
      if (!p || !isOwner) throw new Error('NOT_OWNER')
      const v = state.tables.profile_versions.find(x => x.id === p.published_version_id)
      return {
        status: p.status, visibility: p.visibility, revision: p.revision,
        version_id: v?.id ?? null, version_number: v?.version_number ?? null, published_at: v?.created_at ?? null,
        dirty: !v || !same(v.snapshot, snapshotOf(state, p)),
      }
    }
    case 'get_public_project': return publicProject(state, String(args.p_username ?? ''), String(args.p_slug ?? ''), isOwner)
    case 'publish_project': {
      const o = state.tables.content_objects.find(x => x.id === args.p_id)
      if (!o || !isOwner) throw new Error('NOT_OWNER')
      publishProjectRow(state, o)
      return { status: o.status, published_at: o.published_at }
    }
    case 'project_publish_state': {
      const o = state.tables.content_objects.find(x => x.id === args.p_id)
      if (!o || !isOwner) throw new Error('NOT_OWNER')
      return { status: o.status, published_at: o.published_at, dirty: !o.published_snapshot || !same(o.published_snapshot, projectSnapshot(state, o)) }
    }
    // = track_profile_event: sin el dueño, sólo perfiles publicados, módulo del perfil y clave del botón con el
    // formato de la base. En el mock todos los visitantes son "la misma persona": deduplica por evento + módulo + botón.
    case 'track_profile_event': {
      if (isOwner) return null
      const p = state.tables.profiles.find(x => x.id === args.p_profile_id)
      if (!p || p.status !== 'published') return null
      const type = String(args.p_event_type ?? '')
      if (!['view', 'module_click', 'primary_action_click', 'share', 'copy_link', 'qr_download', 'vcard_download'].includes(type)) return null
      const moduleId = state.tables.profile_modules.some(m => m.id === args.p_module_id && m.profile_id === p.id) ? args.p_module_id : null
      const raw = args.p_item_key
      const itemKey = type !== 'view' && typeof raw === 'string' && /^[A-Za-z0-9:_.-]{1,64}$/.test(raw) ? raw : null
      const events = (state.tables.profile_events ??= [])
      if (events.some(e => e.profile_id === p.id && e.event_type === type && e.module_id === moduleId && e.item_key === itemKey)) return null
      events.push({ profile_id: p.id, event_type: type, module_id: moduleId, item_key: itemKey })
      // y la vista diaria que lee Analítica
      const day = new Date().toISOString().slice(0, 10)
      const daily = state.tables.profile_stats_daily
      const row = daily.find(r => r.profile_id === p.id && r.day === day && r.event_type === type && r.module_id === moduleId)
      if (row) row.events = Number(row.events) + 1
      else daily.push({ profile_id: p.id, day, event_type: type, module_id: moduleId, events: 1, visitors: 1 })
      return null
    }
    // = profile_click_stats: sólo el dueño; visitas y toques por evento + módulo + botón
    case 'profile_click_stats': {
      const p = state.tables.profiles.find(x => x.id === args.p_profile_id)
      if (!p || !isOwner) throw new Error('NOT_OWNER')
      const events = (state.tables.profile_events ?? []).filter(e => e.profile_id === p.id)
      const groups = new Map<string, Row>()
      for (const e of events) {
        if (!['module_click', 'primary_action_click', 'vcard_download'].includes(String(e.event_type))) continue
        const k = `${e.event_type}|${e.module_id}|${e.item_key}`
        const g = groups.get(k) ?? { event_type: e.event_type, module_id: e.module_id, item_key: e.item_key, taps: 0, visitors: 1 }
        g.taps = Number(g.taps) + 1
        groups.set(k, g)
      }
      return {
        visits: events.filter(e => e.event_type === 'view').length,
        items: [...groups.values()].sort((a, b) => Number(b.taps) - Number(a.taps)),
      }
    }
    case 'profile_traffic_sources': {
      const p = state.tables.profiles.find(x => x.id === args.p_profile_id)
      if (!p || !isOwner) throw new Error('NOT_OWNER')
      return state.trafficSources ?? []
    }
    // = delete_my_account: con un negocio no se borra (HAS_BUSINESS); si no, cae todo lo de la cuenta en cascada
    case 'delete_my_account': {
      if (!isOwner) throw new Error('NOT_AUTHENTICATED')
      if ((state.tables.restaurants ?? []).some(r => r.owner_id === OWNER_ID)) throw new Error('HAS_BUSINESS')
      for (const name of Object.keys(state.tables)) state.tables[name] = state.tables[name].filter(r => r.user_id !== OWNER_ID)
      return null
    }
    // = block_message_sender / report_profile_message (tiendas, App Store 1.2): sólo la dueña; bloquea y borra sus mensajes
    case 'block_message_sender':
    case 'report_profile_message': {
      const reasons = ['spam', 'scam', 'impersonation', 'hate', 'violence', 'sexual', 'illegal', 'other']
      if (fn === 'report_profile_message' && !reasons.includes(String(args.p_reason))) return 'invalid'
      const m = state.tables.profile_messages.find(x => x.id === args.p_message_id)
      const owner = m && state.tables.profiles.find(x => x.id === m.profile_id && x.user_id === OWNER_ID)
      if (!m || !owner || !isOwner) throw new Error('NOT_OWNER')
      const key = contactKey(String(m.contact))
      if (fn === 'report_profile_message') {
        (state.tables.profile_message_reports ??= []).push({
          id: `mr-${Math.random().toString(36).slice(2, 8)}`, profile_id: m.profile_id, reason: args.p_reason, sender_name: m.name,
          sender_contact: m.contact, message: m.message, details: m.details ?? null, status: 'open', created_at: new Date().toISOString(),
        })
      }
      const blocked = (state.tables.profile_blocked_senders ??= [])
      if (!blocked.some(b => b.profile_id === m.profile_id && b.contact_key === key)) blocked.push({ profile_id: m.profile_id, contact_key: key })
      state.tables.profile_messages = state.tables.profile_messages.filter(x => !(x.profile_id === m.profile_id && contactKey(String(x.contact)) === key))
      return 'ok'
    }
    case 'admin_list_message_reports': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const status = String(args.p_status ?? 'open')
      return (state.tables.profile_message_reports ?? [])
        .filter(r => status === 'open' ? r.status === 'open' : status === 'resolved' ? r.status !== 'open' : true)
        .map(r => {
          const pr = state.tables.profiles.find(x => x.id === r.profile_id)
          return { ...r, profile: { id: r.profile_id, handle: pr ? handleOf(state, pr) : null, display_name: pr?.display_name ?? '' } }
        })
    }
    case 'admin_resolve_message_report': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const r = (state.tables.profile_message_reports ?? []).find(x => x.id === args.p_report_id && x.status === 'open')
      if (!r) throw new Error('NOT_FOUND')
      r.status = args.p_action === 'dismiss' ? 'dismissed' : 'actioned'
      r.resolution_note = args.p_note ?? null
      return null
    }
    // = record_referral (V1 · etapa 08): una por cuenta, sólo a perfiles publicados de otra persona
    case 'record_referral': {
      if (!isOwner) throw new Error('NOT_SIGNED_IN')
      const referrals = (state.tables.referrals ??= [])
      if (referrals.length) return 'already'
      const { p } = findSpace(state, String(args.p_ref ?? ''))
      if (!p || p.status !== 'published' || p.visibility === 'private' || spaceSuspended(state, p)) return 'not_found'
      if (p.user_id === OWNER_ID) return 'self'
      referrals.push({ user_id: OWNER_ID, referred_by: p.id, purpose: args.p_purpose ?? null })
      return 'ok'
    }
    // ── Moderación (Fase 8) ──
    // = submit_profile_message (V1 · etapa 05): mismas validaciones; en el mock todos los visitantes son "la misma persona"
    case 'submit_profile_message': {
      const { p } = findSpace(state, String(args.p_handle ?? ''))
      if (!p || p.status !== 'published' || p.visibility === 'private' || spaceSuspended(state, p)) return 'not_found'
      const snap = publishedSnapshot(state, p)
      if (!((snap?.modules as Row[] | undefined) ?? []).some(m => m.type === 'contact_form')) return 'not_found'
      const name = String(args.p_name ?? '').trim(), contact = String(args.p_contact ?? '').trim(), message = String(args.p_message ?? '').trim()
      if (name.length < 1 || name.length > 80 || contact.length < 3 || contact.length > 120 || message.length < 1 || message.length > 2000) return 'invalid'
      if ((message.match(/(https?:\/\/|www\.)/gi) ?? []).length > 3) return 'too_many_links'
      if (String(args.p_trap ?? '').trim() || Number(args.p_elapsed_ms ?? 0) < 3000) return 'ok'
      if (state.tables.profile_messages.filter(m => m.profile_id === p.id && m.sender_hash === 'mock-visitor').length >= 5) return 'rate_limited'
      if (senderBlocked(state, String(p.id), contact)) return 'ok'
      state.tables.profile_messages.push({
        id: `msg-${Math.random().toString(36).slice(2, 8)}`, profile_id: p.id, kind: 'message', name, contact, message, details: null,
        sender_hash: 'mock-visitor', created_at: new Date().toISOString(), read_at: null,
      })
      return 'ok'
    }
    // = submit_profile_collab (V1.1, Colaboraciones): sólo con un módulo 'collab' publicado; el límite cuenta con los mensajes
    case 'submit_profile_collab': {
      const { p } = findSpace(state, String(args.p_handle ?? ''))
      if (!p || p.status !== 'published' || p.visibility === 'private' || spaceSuspended(state, p)) return 'not_found'
      const snap = publishedSnapshot(state, p)
      if (!((snap?.modules as Row[] | undefined) ?? []).some(m => m.type === 'collab')) return 'not_found'
      const s = (k: string) => String(args[k] ?? '').trim()
      const name = s('p_name'), email = s('p_email'), company = s('p_company'), message = s('p_message')
      const website = s('p_website'), budget = s('p_budget'), deadline = s('p_deadline'), deliverable = s('p_deliverable')
      if (name.length < 1 || name.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120
        || company.length < 1 || company.length > 120 || message.length < 1 || message.length > 2000
        || !['post', 'video', 'story', 'event', 'ugc', 'other'].includes(deliverable)
        || (website && !/^https:\/\/[^\s/?#]+\.[^\s/?#]+([/?#]\S*)?$/i.test(website)) || website.length > 300
        || budget.length > 60 || (deadline && !/^\d{4}-\d{2}-\d{2}$/.test(deadline))) return 'invalid'
      if ((message.match(/(https?:\/\/|www\.)/gi) ?? []).length > 3) return 'too_many_links'
      if (s('p_trap') || Number(args.p_elapsed_ms ?? 0) < 3000) return 'ok'
      if (state.tables.profile_messages.filter(m => m.profile_id === p.id && m.sender_hash === 'mock-visitor').length >= 5) return 'rate_limited'
      if (senderBlocked(state, String(p.id), email)) return 'ok'
      const details: Row = { company, deliverable }
      if (website) details.website = website
      if (budget) details.budget = budget
      if (deadline) details.deadline = deadline
      state.tables.profile_messages.push({
        id: `msg-${Math.random().toString(36).slice(2, 8)}`, profile_id: p.id, kind: 'collab', name, contact: email, message,
        details, sender_hash: 'mock-visitor', created_at: new Date().toISOString(), read_at: null,
      })
      return 'ok'
    }
    // = subscribe_profile (módulos de bio, "Suscribirse"): mismas validaciones; todos los visitantes son "la misma persona"
    case 'subscribe_profile': {
      const { p } = findSpace(state, String(args.p_handle ?? ''))
      if (!p || p.status !== 'published' || p.visibility === 'private' || spaceSuspended(state, p)) return 'not_found'
      const snap = publishedSnapshot(state, p)
      const mod = ((snap?.modules as Row[] | undefined) ?? []).find(m => m.type === 'subscribe' && m.id === args.p_module_id)
      if (!mod || !isModuleLive(mod.config as Row)) return 'not_found'
      if (args.p_consent !== true) return 'consent_required'
      const email = String(args.p_email ?? '').trim().toLowerCase()
      let name: string | null = String(args.p_name ?? '').trim() || null
      if ((mod.content as Row | undefined)?.ask_name !== true) name = null
      if (email.length < 3 || email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || (name && name.length > 80)) return 'invalid'
      if (String(args.p_hp ?? '').trim() || Number(args.p_elapsed_ms ?? 0) < 3000) return 'ok'
      const subs = (state.tables.profile_subscribers ??= [])
      if (subs.filter(s => s.profile_id === p.id && s.sender_hash === 'mock-visitor').length >= 5) return 'rate_limited'
      if (subs.some(s => s.profile_id === p.id && s.email === email)) return 'ok'
      const langs = ['es', 'en', 'pt', 'fr', 'de', 'it', 'zh', 'ja', 'ko', 'hi', 'ar', 'ru']
      const now = new Date().toISOString()
      subs.push({
        id: `sub-${Math.random().toString(36).slice(2, 8)}`, profile_id: p.id, email, name, consent_at: now,
        locale: langs.includes(String(args.p_locale)) ? args.p_locale : null, module_id: mod.id, sender_hash: 'mock-visitor', created_at: now,
      })
      return 'ok'
    }
    // = get_poll_results / vote_profile_poll (entrega 2): sólo encuestas publicadas; el visitante de las pruebas es
    //   siempre el mismo ("mock-visitor") y puede cambiar su voto
    case 'get_poll_results':
    case 'vote_profile_poll': {
      const { p } = findSpace(state, String(args.p_handle ?? ''))
      const snap = p && p.status === 'published' && p.visibility !== 'private' && !spaceSuspended(state, p) ? publishedSnapshot(state, p) : null
      const mod = ((snap?.modules as Row[] | undefined) ?? []).find(m => m.type === 'poll' && m.id === args.p_module_id)
      if (!mod || !isModuleLive(mod.config as Row)) return fn === 'get_poll_results' ? null : { status: 'not_found' }
      const ids = (((mod.content as Row).options as Row[] | undefined) ?? []).map(o => String(o.id))
      const votes = (state.tables.profile_poll_votes ??= [])
      const results = () => {
        const counts: Record<string, number> = {}
        for (const v of votes) if (v.module_id === mod.id && ids.includes(String(v.option_id))) counts[String(v.option_id)] = (counts[String(v.option_id)] ?? 0) + 1
        return { counts, total: Object.values(counts).reduce((a, b) => a + b, 0) }
      }
      if (fn === 'get_poll_results') return results()
      if (!ids.includes(String(args.p_option))) return { status: 'invalid' }
      const mine = votes.find(v => v.module_id === mod.id && v.voter_hash === 'mock-visitor')
      if (mine) mine.option_id = args.p_option
      else votes.push({ module_id: mod.id, voter_hash: 'mock-visitor', option_id: args.p_option })
      return { status: 'ok', results: results() }
    }
    case 'report_profile': {
      // Como la base (20261217000001): derechos de autor exige nombre, email, declaración y detalle
      const reasons = ['spam', 'scam', 'impersonation', 'hate', 'violence', 'sexual', 'illegal', 'copyright', 'privacy', 'other']
      if (!reasons.includes(String(args.p_reason))) return 'invalid'
      const email = args.p_contact_email ? String(args.p_contact_email).trim().toLowerCase() : null
      if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return 'invalid'
      if (args.p_reason === 'copyright' && (!email || !args.p_contact_name || !args.p_good_faith || String(args.p_details ?? '').trim().length < 20)) return 'invalid'
      const { p } = findSpace(state, String(args.p_username ?? ''))
      if (!p || p.status !== 'published' || p.visibility === 'private' || spaceSuspended(state, p)) return 'not_found'
      if (isOwner) return 'own_profile'
      // En el mock todos los visitantes son "la misma persona" (mismo hash del día)
      if (state.tables.profile_reports.some(r => r.profile_id === p.id && r.reporter_hash === 'mock-visitor')) return 'duplicate'
      state.tables.profile_reports.push({
        id: `rep-${Math.random().toString(36).slice(2, 8)}`, profile_id: p.id, content_object_id: null,
        reason: args.p_reason, details: args.p_details ?? null, reporter_hash: 'mock-visitor', status: 'open',
        resolution_note: null, resolved_at: null, created_at: new Date().toISOString(),
        contact_email: email, contact_name: args.p_contact_name ?? null, good_faith: !!args.p_good_faith,
        report_locale: args.p_locale ?? null, outcome_notified_at: null,
      })
      return 'ok'
    }
    case 'admin_list_reports': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const open = args.p_status !== 'resolved'
      // Como la base (20261215000001): más nuevas primero, desde p_before, de a p_limit (100 por defecto)
      const before = args.p_before ? String(args.p_before) : null
      const limit = Math.min(Math.max(Number(args.p_limit ?? 100), 1), 200)
      return state.tables.profile_reports.filter(r => (r.status === 'open') === open && (!before || String(r.created_at) < before))
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, limit).map(r => {
        const p = state.tables.profiles.find(x => x.id === r.profile_id)!
        return {
          ...r, project: null,
          profile: {
            id: p.id, username: handleOf(state, p).split('/')[0], handle: handleOf(state, p), display_name: p.display_name, status: p.status,
            suspended_at: p.suspended_at, suspension_reason: p.suspension_reason,
            open_reports: state.tables.profile_reports.filter(x => x.profile_id === p.id && x.status === 'open').length,
          },
        }
      })
    }
    case 'admin_list_suspended': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      return state.tables.profiles.filter(p => p.suspended_at)
        .map(p => ({ id: p.id, username: handleOf(state, p).split('/')[0], handle: handleOf(state, p), display_name: p.display_name, suspended_at: p.suspended_at, suspension_reason: p.suspension_reason }))
    }
    case 'admin_set_suspension': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const p = state.tables.profiles.find(x => x.id === args.p_profile_id)
      if (!p) throw new Error('NOT_FOUND')
      p.suspended_at = args.p_suspended ? (p.suspended_at ?? new Date().toISOString()) : null
      p.suspension_reason = args.p_suspended ? (args.p_reason ?? null) : null
      // = 20261216000001: la regla (desconocida o sin regla = 'other'); levantar la borra
      p.suspension_rule = args.p_suspended ? (SUSPENSION_RULES.includes(String(args.p_rule)) ? args.p_rule : 'other') : null
      audit(state, args.p_suspended ? 'space_suspended' : 'space_unsuspended', 'profiles', String(p.id), { handle: handleOf(state, p), reason: p.suspension_reason })
      return null
    }
    case 'admin_resolve_report': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const r = state.tables.profile_reports.find(x => x.id === args.p_report_id)
      if (!r) throw new Error('NOT_FOUND')
      const now = new Date().toISOString()
      if (args.p_action === 'dismiss') Object.assign(r, { status: 'dismissed', resolution_note: args.p_note ?? null, resolved_at: now })
      else {
        const p = state.tables.profiles.find(x => x.id === r.profile_id)!
        p.suspended_at = p.suspended_at ?? now
        p.suspension_reason = args.p_note ?? null
        p.suspension_rule = SUSPENSION_RULES.includes(String(r.reason)) ? r.reason : 'other'
        state.tables.profile_reports.filter(x => x.profile_id === r.profile_id && x.status === 'open')
          .forEach(x => Object.assign(x, { status: 'actioned', resolution_note: args.p_note ?? null, resolved_at: now }))
      }
      return null
    }
    // Abuso sexual infantil (20261124000001): suspende la cuenta, cierra sus denuncias y retiene la evidencia
    case 'admin_csam_action': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const p = state.tables.profiles.find(x => x.id === args.p_profile_id)
      if (!p) throw new Error('NOT_FOUND')
      const now = new Date().toISOString()
      for (const sp of state.tables.profiles.filter(x => x.user_id === p.user_id && (x.is_primary || x.id === p.id))) {
        sp.suspended_at = sp.suspended_at ?? now
        sp.suspension_reason = 'Incumplimiento grave de las reglas de contenido'
      }
      const spaces = new Set(state.tables.profiles.filter(x => x.user_id === p.user_id).map(x => x.id))
      state.tables.profile_reports.filter(x => spaces.has(String(x.profile_id)) && x.status === 'open')
        .forEach(x => Object.assign(x, { status: 'actioned', resolution_note: 'csam', resolved_at: now }))
      const holds = (state.tables.mycen_legal_holds ??= [])
      if (!holds.some(h => h.user_id === p.user_id)) holds.push({ user_id: p.user_id, reason: 'csam', report_id: args.p_report_id ?? null, created_at: now })
      audit(state, 'csam_hold', 'profiles', String(p.id), { user_id: p.user_id })
      return { user_id: p.user_id, held: true }
    }
    case 'admin_get_legal_hold': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const h = (state.tables.mycen_legal_holds ?? []).find(x => x.user_id === args.p_user_id)
      const req = (state.tables.legal_requests ?? []).find(x => x.id === h?.request_id)
      return h ? { reason: h.reason, created_at: h.created_at, report_id: h.report_id, request_id: h.request_id ?? null,
        external_ref: h.external_ref ?? null, request_number: req?.number ?? null } : null
    }
    // ── Pedidos legales, retención por pedido, avisos a quien denunció y cambiar username (20261217000001) ──
    case 'admin_save_legal_request': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const d = (args.p ?? {}) as Record<string, unknown>
      const authority = String(d.authority ?? '').trim()
      const kinds = ['preservation', 'data', 'removal', 'emergency', 'other']
      if (authority.length < 2 || !kinds.includes(String(d.kind))) throw Object.assign(new Error('INVALID'), { code: '22023' })
      const list = (state.tables.legal_requests ??= [])
      const status = String(d.status ?? 'open')
      const now = new Date().toISOString()
      const fields = { authority, country: d.country || null, kind: d.kind, reference: d.reference || null,
        received_at: d.received_at || now.slice(0, 10), due_at: d.due_at || null, status,
        user_ids: Array.isArray(d.user_ids) ? d.user_ids : [], delivered: d.delivered || null, notes: d.notes || null,
        updated_at: now, closed_at: status === 'open' ? null : now }
      let row = args.p_id ? list.find(x => x.id === args.p_id) : undefined
      if (row) Object.assign(row, fields)
      else { row = { id: `lr-${list.length + 1}`, number: list.length + 1, created_at: now, ...fields }; list.push(row) }
      audit(state, args.p_id ? 'legal_request_updated' : 'legal_request_created', 'legal_requests', String(row.id), { number: row.number })
      return { id: row.id, number: row.number }
    }
    case 'admin_list_legal_requests': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const f = String(args.p_status ?? 'open')
      return (state.tables.legal_requests ?? []).filter(r => f === 'all' || (f === 'open') === (r.status === 'open'))
        .sort((a, b) => Number(b.number) - Number(a.number)).map(r => ({
          ...r, accounts: (r.user_ids as string[]).map(id => ({ user_id: id, email: id === OWNER_ID ? 'ana@example.com' : null,
            handle: null, held: (state.tables.mycen_legal_holds ?? []).some(h => h.user_id === id) })),
        }))
    }
    case 'admin_set_legal_hold': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const holds = (state.tables.mycen_legal_holds ??= [])
      if (!holds.some(h => h.user_id === args.p_user_id)) {
        holds.push({ user_id: args.p_user_id, reason: 'legal_request', request_id: args.p_request_id, created_at: new Date().toISOString() })
      }
      audit(state, 'legal_hold_set', 'auth.users', String(args.p_user_id), {})
      return { held: true }
    }
    case 'admin_set_hold_reference': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const h = (state.tables.mycen_legal_holds ?? []).find(x => x.user_id === args.p_user_id)
      if (!h) throw new Error('NOT_FOUND')
      h.external_ref = String(args.p_ref ?? '').trim() || null
      audit(state, 'legal_hold_reference', 'auth.users', String(args.p_user_id), {})
      return null
    }
    case 'admin_rename_username': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const p = state.tables.profiles.find(x => x.id === args.p_profile_id)
      if (!p) return { ok: false, reason: 'not_found' }
      const next = String(args.p_new ?? '').trim().toLowerCase()
      if (!p.username) return { ok: false, reason: 'no_username' }
      if (next === p.username) return { ok: false, reason: 'same' }
      if (!/^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/.test(next) || next.includes('--')) return { ok: false, reason: 'invalid' }
      if (state.tables.profiles.some(x => x.username === next)) return { ok: false, reason: 'taken' }
      const old = p.username
      p.username = next
      audit(state, 'username_changed', 'profiles', String(p.id), { old, new: next, released: !!args.p_release_old })
      return { ok: true, old, new: next }
    }
    case 'admin_release_legal_hold': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      state.tables.mycen_legal_holds = (state.tables.mycen_legal_holds ?? []).filter(x => x.user_id !== args.p_user_id)
      audit(state, 'legal_hold_released', 'auth.users', String(args.p_user_id), {})
      return null
    }
    // ── Errores (Lanzamiento L5): agrupa por zona + mensaje (la huella real también usa el stack) ──
    case 'report_client_error': {
      const errors = (state.tables.app_errors ??= [])
      const message = String(args.p_message ?? '').trim().slice(0, 500)
      if (!message) return 'invalid'
      const now = new Date().toISOString()
      const area = String(args.p_area ?? 'other')
      const e = errors.find(x => x.area === area && x.message === message)
      if (e) {
        Object.assign(e, { count: Number(e.count) + 1, last_seen: now, affected: Number(e.affected) + 1 })
        if (e.status === 'resolved') Object.assign(e, { status: 'open', reopened: true, resolved_at: null })
      } else {
        errors.push({
          id: `err-${Math.random().toString(36).slice(2, 8)}`, area, message, stack: args.p_stack ?? null, path: args.p_path ?? null,
          release: args.p_release ?? null, browser: args.p_browser ?? null, count: 1, first_seen: now, last_seen: now,
          status: 'open', note: null, resolved_at: null, reopened: false, affected: 1, affected_today: 1,
        })
      }
      return 'ok'
    }
    case 'admin_list_errors': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const status = args.p_status ?? 'open'
      return (state.tables.app_errors ?? []).filter(e => status === 'all' || e.status === status)
    }
    case 'admin_set_error_status': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const e = (state.tables.app_errors ?? []).find(x => x.id === args.p_error_id)
      if (!e) throw new Error('NOT_FOUND')
      Object.assign(e, {
        status: args.p_status, note: (args.p_note as string | null)?.trim() || e.note,
        resolved_at: args.p_status === 'open' ? null : new Date().toISOString(), reopened: args.p_status === 'open' ? e.reopened : false,
      })
      return null
    }
    case 'admin_error_summary': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const errors = state.tables.app_errors ?? []
      return { open: errors.filter(e => e.status === 'open').length, new_today: errors.length, affected_today: errors.reduce((n, e) => n + Number(e.affected_today ?? 0), 0) }
    }
    // ── Verificación de cuenta ──
    case 'request_verification': {
      if (!isOwner) throw new Error('NOT_AUTHENTICATED')
      const list = state.tables.verification_requests ?? (state.tables.verification_requests = [])
      const message = String(args.p_message ?? '').trim()
      const link = args.p_link == null ? null : String(args.p_link)
      if (message.length < 10 || message.length > 1000 || (link && !/^https:\/\//.test(link))) return 'invalid'
      if ((state.tables.identities ?? []).some(i => i.user_id === OWNER_ID && i.verified_at)) return 'verified'
      if (list.some(r => r.user_id === OWNER_ID && r.status === 'pending')) return 'pending'
      list.push({ id: `v${list.length + 1}`, user_id: OWNER_ID, message, link, status: 'pending', admin_note: null, created_at: new Date().toISOString() })
      return 'ok'
    }
    // ── Métricas de producto (V1 · etapa 14) ──
    case 'track_product_event': {
      const events = state.tables.product_events ?? (state.tables.product_events = [])
      if (!isOwner && args.p_event !== 'signup_started') return 'invalid'
      events.push({ user_id: isOwner ? OWNER_ID : null, event: args.p_event, props: args.p_props ?? {}, created_at: new Date().toISOString() })
      return 'ok'
    }
    case 'admin_signup_sources': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      // Como 20261113000001_signup_sources: registros abiertos y cuentas creadas por lugar del campo "Elegí tu nombre"
      const events = state.tables.product_events ?? []
      const placeOf = (e: Row) => {
        const c = (e.props as Row | undefined)?.channel
        return typeof c === 'string' && ['hero', 'cierre', 'perfil', 'pie'].includes(c) ? c : 'otro'
      }
      return ['hero', 'cierre', 'perfil', 'pie', 'otro'].map(place => ({
        place,
        started: events.filter(e => e.event === 'signup_started' && placeOf(e) === place).length,
        completed: new Set(events.filter(e => e.event === 'signup_completed' && e.user_id && placeOf(e) === place).map(e => e.user_id)).size,
      }))
    }
    case 'admin_product_metrics': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      // Un resumen armado en el test (state.tables.product_metrics[0]) o uno mínimo con los eventos guardados
      if (state.tables.product_metrics?.[0]) return state.tables.product_metrics[0]
      const events = state.tables.product_events ?? []
      const users = (e: string) => new Set(events.filter(x => x.event === e).map(x => x.user_id)).size
      return {
        days: args.p_days, events_total: events.length, signups: users('signup_completed'), published: users('profile_published'),
        publish_median_seconds: null, retention: [], week_life_users: 0, habit4_users: 0, period_life_users: 0,
        returned_users: users('life_returned'), return_median_days: null, referral_signups: 0, referrals: [],
      }
    }
    // ── Spaces (Fase 10) ──
    case 'duplicate_space': {
      const src = state.tables.profiles.find(x => x.id === args.p_profile_id)
      if (!src || !isOwner) throw new Error('NOT_OWNER')
      const now = new Date().toISOString()
      const row: Row = {
        ...JSON.parse(JSON.stringify(src)), id: `p-${Math.random().toString(36).slice(2, 8)}`, username: null,
        space_slug: args.p_slug, is_primary: false, restaurant_id: null, status: 'draft', published_version_id: null,
        published_at: null, revision: 0, onboarding_step: 5, suspended_at: null, suspension_reason: null,
        display_name: String(args.p_display_name ?? '').trim() || src.display_name, created_at: now, updated_at: now,
      }
      const err = spaceRules(state, row, null)
      if (err) throw new Error(err)
      state.tables.profiles.push(row)
      for (const m of state.tables.profile_modules.filter(x => x.profile_id === src.id && x.deleted_at == null)) {
        state.tables.profile_modules.push({ ...JSON.parse(JSON.stringify(m)), id: `m-${Math.random().toString(36).slice(2, 8)}`, profile_id: row.id })
      }
      return row.id
    }
    case 'life_claim_my_reminders': {
      // = 20261220000001 (life_claim_reminders_core): lo que toca ahora de la cuenta, marcado en el mismo paso
      if (!isOwner) return []
      const settings = (state.tables.user_settings ?? []).find(r => r.user_id === OWNER_ID)
      const tz = String(settings?.timezone || args.p_tz || 'UTC')
      const nag = isReminderNag(settings?.reminder_nag) ? settings.reminder_nag : 'soft'
      const lang = String(settings?.language ?? 'es')
      const now = Date.now()
      const token = () => crypto.randomUUID()
      const out: Row[] = []
      for (const t of state.tables.life_brain_items ?? []) {
        if (t.user_id !== OWNER_ID || t.type !== 'task' || t.is_completed || t.is_archived || t.remind_minutes == null || !t.due_date) continue
        const first = zonedTimeToDate(String(t.due_date), t.due_time ? String(t.due_time).slice(0, 5) : '09:00', tz).getTime() - Number(t.remind_minutes) * 60_000
        const due = taskReminderDue(first, t.reminded_at ? Date.parse(String(t.reminded_at)) : null,
          t.reminder_snooze_until ? Date.parse(String(t.reminder_snooze_until)) : null, nag, tz, now)
        if (due == null) continue
        t.reminded_at = new Date(now).toISOString()
        t.reminder_token = token()
        out.push({ user_id: OWNER_ID, kind: 'task', item_id: t.id, title: t.title, body: t.due_time ? String(t.due_time).slice(0, 5) : null,
          url: '/life/brain?vista=tareas', tag: `life-task-${t.id}`, lang, token: t.reminder_token, repeat: due > first })
      }
      const day = todayKey(tz, new Date(now))
      const dow = new Date(`${day}T12:00:00Z`).getUTCDay()
      state.tables.life_habit_push_sent ??= []
      for (const h of state.tables.life_habits ?? []) {
        if (h.user_id !== OWNER_ID || !h.is_active || !h.reminder_enabled || !h.reminder_time) continue
        const f = (h.frequency ?? {}) as { type?: string; days?: number[] }
        if (f.type !== 'times_per_week' && Array.isArray(f.days) && f.days.length && !f.days.includes(dow)) continue
        const log = (state.tables.life_habit_logs ?? []).find(l => l.habit_id === h.id && l.completed_date === day)
        const target = Number(h.target_value) || 0
        if (log && (target > 0 ? Number(log.value ?? 1) >= target : Number(log.value ?? 1) > 0)) continue
        let sent = state.tables.life_habit_push_sent.find(r => r.habit_id === h.id && r.day === day)
        const time = String(h.reminder_time).slice(0, 5)
        const due = habitReminderDue(day, time, sent?.last_at ? Date.parse(String(sent.last_at)) : null,
          sent?.snooze_until ? Date.parse(String(sent.snooze_until)) : null, nag, tz, now)
        if (due == null) continue
        if (!sent) { sent = { habit_id: h.id, day }; state.tables.life_habit_push_sent.push(sent) }
        sent.last_at = new Date(now).toISOString()
        sent.token = token()
        out.push({ user_id: OWNER_ID, kind: 'habit', item_id: h.id, title: h.name, body: h.anchor ?? null, url: '/life/habits',
          tag: `life-habit-${h.id}-${day}`, lang, token: sent.token, repeat: due > zonedTimeToDate(day, time, tz).getTime() })
      }
      return out
    }
    case 'life_snooze_my_reminder': {
      if (!isOwner) return false
      const until = new Date(Date.now() + Math.min(Math.max(Number(args.p_minutes) || 60, 10), 1440) * 60_000).toISOString()
      if (args.p_kind === 'task') {
        const t = (state.tables.life_brain_items ?? []).find(r => r.id === args.p_id && r.user_id === OWNER_ID)
        if (!t) return false
        t.reminder_snooze_until = until
        return true
      }
      const h = (state.tables.life_habits ?? []).find(r => r.id === args.p_id && r.user_id === OWNER_ID)
      if (!h) return false
      state.tables.life_habit_push_sent ??= []
      const day = todayKey('UTC')
      const row = state.tables.life_habit_push_sent.find(r => r.habit_id === h.id && r.day === day)
      if (row) row.snooze_until = until
      else state.tables.life_habit_push_sent.push({ habit_id: h.id, day, last_at: new Date().toISOString(), snooze_until: until })
      return true
    }
    case 'life_my_habit_reminder_state': return []
    case 'life_materialize_recurring': {
      // = supabase/migrations/20261027000001: carga lo vencido de cada fijo activo, sin duplicar ni volver atrás
      if (!isOwner) return 0
      const today = String(args.p_today)
      const nextMonth = (ym: string) => { const [y, m] = ym.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}` }
      state.tables.life_transactions ??= []
      let n = 0
      for (const r of (state.tables.life_recurring_transactions ?? []).filter(x => x.active !== false)) {
        let month = r.last_period ? nextMonth(String(r.last_period)) : String(r.starts_on).slice(0, 7)
        let last: string | null = null
        while (month <= today.slice(0, 7)) {
          const [y, m] = month.split('-').map(Number)
          const due = `${month}-${String(Math.min(Number(r.day_of_month), new Date(Date.UTC(y, m, 0)).getUTCDate())).padStart(2, '0')}`
          if (due > today) break
          if (due >= String(r.starts_on) && !state.tables.life_transactions.some(t => t.recurring_id === r.id && t.recurring_period === month)) {
            state.tables.life_transactions.push({
              id: `tx-${Math.random().toString(36).slice(2, 10)}`, user_id: r.user_id ?? OWNER_ID, type: r.type, amount: r.amount,
              category: r.category ?? null, description: r.description ?? null, currency: r.currency, goal_id: r.goal_id ?? null,
              occurred_at: `${due}T12:00:00.000Z`, recurring_id: r.id, recurring_period: month, created_at: new Date().toISOString(),
            })
            n++
          }
          last = month
          month = nextMonth(month)
        }
        if (last) r.last_period = last
      }
      return n
    }
    case 'life_materialize_installments': {
      // = supabase/migrations/20261029000002: cuotas vencidas hasta hoy (y no después de cancelar), el mismo día del mes
      // que la primera (o el último día), total / cuotas redondeado y la última ajusta; sin duplicar ni volver atrás
      if (!isOwner) return 0
      const today = String(args.p_today)
      state.tables.life_transactions ??= []
      let n = 0
      for (const p of (state.tables.life_installment_plans ?? []).filter(x => Number(x.last_no ?? 0) < Number(x.installments))) {
        const count = Number(p.installments)
        const cents = Math.round(Number(p.total_amount) * 100)
        const base = Math.round(cents / count)
        const limit = p.cancelled_at ? [today, String(p.cancelled_at).slice(0, 10)].sort()[0] : today
        const [fy, fm, fd] = String(p.first_date).split('-').map(Number)
        let no = Number(p.last_no ?? 0) + 1
        let last = Number(p.last_no ?? 0)
        while (no <= count) {
          const month = new Date(Date.UTC(fy, fm - 1 + (no - 1), 1))
          const y = month.getUTCFullYear(), m = month.getUTCMonth() + 1
          const day = Math.min(fd, new Date(Date.UTC(y, m, 0)).getUTCDate())
          const due = `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`
          if (due > limit) break
          if (!state.tables.life_transactions.some(t => t.installment_plan_id === p.id && Number(t.installment_no) === no)) {
            state.tables.life_transactions.push({
              id: `tx-${Math.random().toString(36).slice(2, 10)}`, user_id: p.user_id ?? OWNER_ID, type: 'expense',
              amount: (no === count ? cents - base * (count - 1) : base) / 100, category: p.category ?? 'Otros',
              description: p.description ?? null, currency: p.currency, goal_id: p.goal_id ?? null,
              occurred_at: `${due}T12:00:00.000Z`, installment_plan_id: p.id, installment_no: no, created_at: new Date().toISOString(),
            })
            n++
          }
          last = no
          no++
        }
        p.last_no = last
      }
      return n
    }
    case 'life_calendar_token': {
      if (!isOwner) throw new Error('not_authenticated')
      const fresh = () => Array.from({ length: 64 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('')
      state.tables.life_calendar_feeds ??= []
      const row = state.tables.life_calendar_feeds[0]
      if (!row || args.p_rotate) state.tables.life_calendar_feeds = [{ user_id: OWNER_ID, token: fresh() }]
      return state.tables.life_calendar_feeds[0].token
    }
    case 'life_calendar_disable': {
      state.tables.life_calendar_feeds = []
      return null
    }
    // ── Soporte (20261213000001): la persona escribe con su sesión o desde /soporte; el equipo responde ──
    case 'support_create_ticket': {
      if (!isOwner) throw new Error('NOT_AUTHENTICATED')
      const kind = String(args.p_kind ?? ''), body = String(args.p_body ?? '').trim()
      if (!SUPPORT_KINDS.includes(kind) || body.length < 10 || body.length > 4000) return { status: 'invalid' }
      if (kind === 'appeal' && !state.tables.profiles.some(p => p.id === args.p_profile_id && p.user_id === OWNER_ID && p.suspended_at)) return { status: 'invalid' }
      const mine = supportTickets(state).filter(t => t.user_id === OWNER_ID)
      if (mine.length >= 5) return { status: 'rate_limited' }
      const t = newTicket(state, { user_id: OWNER_ID, email: 'ana@example.com', kind, verified: true,
        profile_id: kind === 'appeal' ? args.p_profile_id : null, context: args.p_context ?? {} }, body)
      return { status: 'ok', id: t.id, number: t.number }
    }
    case 'support_my_tickets': {
      if (!isOwner) throw new Error('NOT_AUTHENTICATED')
      return supportTickets(state).filter(t => t.user_id === OWNER_ID).sort((a, b) => Number(b.number) - Number(a.number)).map(t => ({
        id: t.id, number: t.number, kind: t.kind, status: t.status, created_at: t.created_at, updated_at: t.updated_at,
        messages: supportMessages(state).filter(m => m.ticket_id === t.id && m.author !== 'note')
          .map(m => ({ author: m.author, body: m.body, created_at: m.created_at })),
      }))
    }
    case 'support_reply': {
      if (!isOwner) throw new Error('NOT_AUTHENTICATED')
      const t = supportTickets(state).find(x => x.id === args.p_ticket_id && x.user_id === OWNER_ID)
      if (!t) return 'not_found'
      if (t.status === 'closed') return 'closed'
      const body = String(args.p_body ?? '').trim()
      if (!body || body.length > 4000) return 'invalid'
      supportMessages(state).push({ id: `sm-${supportMessages(state).length + 1}`, ticket_id: t.id, author: 'user', body, created_at: new Date().toISOString(), email_status: null, email_error: null, author_id: OWNER_ID })
      if (t.status !== 'new') t.status = 'open'
      return 'ok'
    }
    // ── Chat de soporte (20261218000001): la consulta activa, no leídos y presencia del equipo ──
    case 'support_chat_state':
    case 'support_chat_thread': {
      if (!isOwner) throw new Error('NOT_AUTHENTICATED')
      const week = Date.now() - 7 * 86_400_000
      const t = supportTickets(state).filter(x => x.user_id === OWNER_ID && (['new', 'open', 'waiting_user'].includes(String(x.status))
        || (x.status === 'resolved' && Date.parse(String(x.resolved_at ?? x.updated_at)) > week)))
        .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))[0]
      const online = !!state.supportTeamOnline
      if (fn === 'support_chat_state') {
        const unread = supportMessages(state).filter(m => m.author === 'team' && supportTickets(state).some(x => x.id === m.ticket_id
          && x.user_id === OWNER_ID && String(m.created_at) > String(x.user_read_at ?? ''))).length
        return { unread, active: !!t, online }
      }
      if (!t) return { ticket: null, messages: [], online }
      t.user_read_at = new Date().toISOString()
      return {
        ticket: { id: t.id, number: t.number, status: t.status, kind: t.kind }, team_read_at: t.team_read_at ?? null, online,
        messages: supportMessages(state).filter(m => m.ticket_id === t.id && m.author !== 'note')
          .map(m => ({ id: m.id, author: m.author, body: m.body, created_at: m.created_at })),
      }
    }
    case 'support_chat_send': {
      if (!isOwner) throw new Error('NOT_AUTHENTICATED')
      const body = String(args.p_body ?? '').trim()
      if (!body || body.length > 4000) return { status: 'invalid' }
      const now = new Date().toISOString()
      let t = supportTickets(state).find(x => x.user_id === OWNER_ID && ['new', 'open', 'waiting_user'].includes(String(x.status)))
      if (!t) {
        t = newTicket(state, { user_id: OWNER_ID, email: 'ana@example.com', kind: 'question', verified: true,
          context: { ...(args.p_context as Row ?? {}), channel: 'chat' } }, body)
      } else {
        supportMessages(state).push({ id: `sm-${supportMessages(state).length + 1}`, ticket_id: t.id, author: 'user', body, created_at: now, email_status: null, email_error: null, author_id: OWNER_ID })
        if (t.status !== 'new') t.status = 'open'
      }
      t.user_read_at = now
      t.updated_at = now
      return { status: 'ok', id: t.id, number: t.number }
    }
    case 'admin_support_unread': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      return supportTickets(state).filter(t => t.status !== 'closed' && supportMessages(state).some(m => m.ticket_id === t.id
        && m.author === 'user' && String(m.created_at) > String(t.team_read_at ?? ''))).map(t => t.id)
    }
    case 'admin_mark_ticket_read': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const t = supportTickets(state).find(x => x.id === args.p_ticket_id)
      if (t) t.team_read_at = new Date().toISOString()
      return null
    }
    case 'admin_support_heartbeat': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      state.supportHeartbeats = (state.supportHeartbeats ?? 0) + 1
      return null
    }
    case 'submit_support_request': {
      const email = String(args.p_email ?? '').trim().toLowerCase(), kind = String(args.p_kind ?? ''), body = String(args.p_body ?? '').trim()
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !SUPPORT_KINDS.includes(kind) || kind === 'appeal' || body.length < 10 || body.length > 4000) return 'invalid'
      if (String(args.p_trap ?? '').trim() || Number(args.p_elapsed_ms ?? 0) < 3000) return 'ok'
      if (supportTickets(state).filter(t => !t.verified).length >= 3) return 'rate_limited'
      const lang = String(args.p_locale ?? 'es')
      newTicket(state, { user_id: null, email, kind, verified: false, locale: lang }, body)
      return 'ok'
    }
    case 'admin_list_tickets': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const f = String(args.p_filter ?? 'open'), q = String(args.p_q ?? '').trim().toLowerCase()
      const now = Date.now()
      const live = (t: Row) => t.status === 'new' || t.status === 'open'
      let list = supportTickets(state).filter(t =>
        f === 'open' ? live(t) : f === 'mine' ? t.assignee === OWNER_ID && t.status !== 'resolved' && t.status !== 'closed'
          : f === 'overdue' ? live(t) && Date.parse(String(t.due_at)) < now : f === 'waiting' ? t.status === 'waiting_user'
            : f === 'resolved' ? t.status === 'resolved' || t.status === 'closed' : true)
      if (q) list = list.filter(t => String(t.number) === q.replace(/^#/, '') || String(t.email).includes(q))
      const desc = f === 'resolved' || f === 'all'
      list.sort((a, b) => (desc ? -1 : 1) * (Number(a.number) - Number(b.number)))
      return {
        items: list.map(t => ({
          id: t.id, number: t.number, kind: t.kind, status: t.status, priority: t.priority, locale: t.locale, email: t.email,
          verified: t.verified, has_account: !!t.user_id, assignee: t.assignee, assignee_email: t.assignee ? 'ana@example.com' : null,
          created_at: t.created_at, updated_at: t.updated_at, due_at: t.due_at, overdue: live(t) && Date.parse(String(t.due_at)) < now,
          messages: supportMessages(state).filter(m => m.ticket_id === t.id && m.author !== 'note').length,
          preview: [...supportMessages(state)].reverse().find(m => m.ticket_id === t.id && m.author === 'user')?.body ?? null,
        })),
        next_cursor: null,
      }
    }
    case 'admin_ticket_detail': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const t = supportTickets(state).find(x => x.id === args.p_ticket_id)
      if (!t) return null
      const acc = mockAccounts(state).find(a => a.user_id === t.user_id || (!t.user_id && a.email === t.email))
      const prof = t.profile_id ? state.tables.profiles.find(p => p.id === t.profile_id) : null
      return {
        ...t, overdue: (t.status === 'new' || t.status === 'open') && Date.parse(String(t.due_at)) < Date.now(),
        assignee_email: t.assignee ? 'ana@example.com' : null,
        profile: prof ? { id: prof.id, handle: handleOf(state, prof), display_name: prof.display_name, suspended_at: prof.suspended_at, suspension_reason: prof.suspension_reason } : null,
        account: acc ? { user_id: acc.user_id, email: acc.email, created_at: acc.created_at, email_confirmed: true, last_sign_in_at: acc.last_sign_in_at,
          username: acc.username, display_name: acc.display_name, suspended: acc.suspended,
          tickets: supportTickets(state).filter(x => x.user_id === acc.user_id).length } : null,
        account_matched_by_email: !t.user_id && !!acc,
        messages: supportMessages(state).filter(m => m.ticket_id === t.id).map(m => ({
          id: m.id, author: m.author, body: m.body, created_at: m.created_at, email_status: m.email_status, email_error: m.email_error,
          author_email: m.author === 'user' ? null : 'ana@example.com',
        })),
      }
    }
    // ── Soporte, parte 2 (20261214000001) ──
    case 'support_confirm_identity': {
      const tok = String(args.p_token ?? '')
      if (!/^[A-Za-z0-9_-]{32,128}$/.test(tok)) return 'invalid'
      const k = (state.tables.support_identity_tokens ?? []).find(x => x.token === tok)
      if (!k) return 'invalid'
      if (k.used_at) return 'used'
      if (Date.parse(String(k.expires_at)) < Date.now()) return 'expired'
      k.used_at = new Date().toISOString()
      const t = supportTickets(state).find(x => x.id === k.ticket_id)
      if (t) { t.verified = true; t.identity_verified_at = k.used_at; t.user_id ??= mockAccounts(state).find(a => a.email === t.email)?.user_id ?? null }
      return 'ok'
    }
    case 'admin_ticket_support_state': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const t = supportTickets(state).find(x => x.id === args.p_ticket_id)
      if (!t) return null
      const acc = mockAccounts(state).find(a => a.user_id === t.user_id || (!t.user_id && a.email === t.email))
      const flags = (state.authFlags ??= {})[acc?.user_id ?? ''] ?? {}
      const isAdmin = !!acc && state.tables.super_admins.some(x => x.user_id === acc.user_id)
      const strong = !acc ? 'no_account' : !t.verified ? 'not_verified' : isAdmin ? 'is_admin' : 'ok'
      return {
        identity_verified_at: t.identity_verified_at ?? null,
        identity_check_pending: (state.tables.support_identity_tokens ?? []).some(k => k.ticket_id === t.id && !k.used_at),
        account: acc ? { user_id: acc.user_id, email_confirmed: flags.unconfirmed ? false : true, banned: !!flags.banned,
          mfa_factors: flags.mfa ?? 0, is_admin: isAdmin, legal_hold: false, has_business: false } : null,
        can: {
          identity_check: t.verified ? 'already_verified' : acc ? 'ok' : 'no_account',
          login_link: acc ? 'ok' : 'no_account', recovery: acc ? 'ok' : 'no_account',
          reset_mfa: strong, ban: strong, unban: strong, delete_account: strong, export_account: strong,
        },
      }
    }
    // ── Soporte, parte 3 (20261215000001): notas de la cuenta ──
    case 'admin_add_account_note': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const body = String(args.p_body ?? '').trim()
      if (!body || body.length > 2000) throw new Error('INVALID')
      const notes = (state.tables.support_account_notes ??= [])
      const id = `note-${notes.length + 1}`
      notes.push({ id, user_id: args.p_user_id, body, created_at: new Date(Date.now() + notes.length).toISOString(), author_email: 'ana@example.com' })
      audit(state, 'account_note_added', 'account', String(args.p_user_id), {})
      return id
    }
    case 'admin_list_account_notes': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      return (state.tables.support_account_notes ?? []).filter(n => n.user_id === args.p_user_id)
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    }
    case 'admin_delete_account_note': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      state.tables.support_account_notes = (state.tables.support_account_notes ?? []).filter(n => n.id !== args.p_note_id)
      return null
    }
    case 'admin_support_team': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      return [{ user_id: OWNER_ID, email: 'ana@example.com' }]
    }
    case 'admin_update_ticket': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const t = supportTickets(state).find(x => x.id === args.p_ticket_id)
      if (!t) throw new Error('NOT_FOUND')
      if (args.p_status) { audit(state, 'ticket_status', 'support_tickets', String(t.id), { from: t.status, to: args.p_status }); t.status = args.p_status }
      if (args.p_priority) t.priority = args.p_priority
      if (args.p_assignee) t.assignee = args.p_assignee
      if (args.p_unassign) t.assignee = null
      return null
    }
    case 'admin_add_ticket_note':
    case 'admin_reply_ticket': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const t = supportTickets(state).find(x => x.id === args.p_ticket_id)
      if (!t) throw new Error('NOT_FOUND')
      const reply = fn === 'admin_reply_ticket'
      const id = `sm-${supportMessages(state).length + 1}`
      supportMessages(state).push({ id, ticket_id: t.id, author: reply ? 'team' : 'note', body: String(args.p_body ?? '').trim(),
        created_at: new Date().toISOString(), email_status: reply ? 'pending' : null, email_error: null, author_id: OWNER_ID })
      if (reply) { t.status = String(args.p_status ?? 'waiting_user'); t.assignee ??= OWNER_ID }
      audit(state, reply ? 'ticket_reply' : 'ticket_note_added', 'support_tickets', String(t.id), { number: t.number })
      return id
    }
    // Panel del equipo (auditoría del panel)
    case 'admin_pending_counts': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      return {
        reports: state.tables.profile_reports.filter(r => r.status === 'open').length,
        verifications: (state.tables.verification_requests ?? []).filter(r => r.status === 'pending').length,
        errors: (state.tables.app_errors ?? []).filter(e => e.status === 'open').length,
        tickets: supportTickets(state).filter(t => t.status === 'new' || t.status === 'open').length,
        message_reports: (state.tables.profile_message_reports ?? []).filter(r => r.status === 'open').length,
      }
    }
    // Fotos del panel (20261207000001): de cuándo es cada una y recalcular (en el mock, siempre recién)
    case 'admin_snapshot_info': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      return (state.snapshots ?? []).map(x => ({ ...x }))
    }
    case 'admin_refresh_snapshot': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      if (state.snapshotRefreshFails) throw new Error('canceling statement due to statement timeout')
      const at = new Date().toISOString()
      const list = (state.snapshots ??= [])
      const row = list.find(x => x.name === args.p_name && x.days === Number(args.p_days ?? 0))
      if (row) { row.computed_at = at; row.error = null; row.error_at = null }
      else list.push({ name: String(args.p_name), days: Number(args.p_days ?? 0), computed_at: at, duration_ms: 10, error: null, error_at: null })
      return { computed_at: at, duration_ms: 10 }
    }
    case 'admin_overview': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const accounts = mockAccounts(state)
      const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10)
      const published = state.tables.profiles.filter(p => p.status === 'published' && !p.suspended_at)
      return {
        days: 30, accounts: accounts.length, accounts_7d: accounts.length, accounts_30d: accounts.length,
        published: published.length, published_7d: published.length,
        suspended: state.tables.profiles.filter(p => p.suspended_at).length, verified: 0, life_active_7d: 0,
        pending_reports: state.tables.profile_reports.filter(r => r.status === 'open').length,
        pending_verifications: (state.tables.verification_requests ?? []).filter(r => r.status === 'pending').length,
        open_errors: (state.tables.app_errors ?? []).filter(e => e.status === 'open').length,
        series: Array.from({ length: 30 }, (_, i) => ({ day: day(29 - i), signups: i === 29 ? accounts.length : 0, published: i === 29 ? published.length : 0 })),
      }
    }
    case 'admin_search_accounts': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const q = String(args.p_query ?? '').trim().toLowerCase()
      if (q.length < 2) return []
      return mockAccounts(state).filter(a => [a.email, a.username, a.display_name].some(v => String(v ?? '').toLowerCase().includes(q)))
    }
    case 'admin_account_detail': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const a = mockAccounts(state).find(x => x.user_id === args.p_user_id)
      if (!a) return null
      return {
        user_id: a.user_id, email: a.email, created_at: a.created_at, last_sign_in_at: a.last_sign_in_at,
        is_admin: state.tables.super_admins.some(s => s.user_id === a.user_id), verified_at: null, has_business: false,
        verification_pending: false,
        spaces: state.tables.profiles.filter(p => p.user_id === a.user_id).map(p => ({
          id: p.id, handle: handleOf(state, p), display_name: p.display_name, status: p.status, is_primary: p.is_primary,
          published_at: p.published_at, suspended_at: p.suspended_at, suspension_reason: p.suspension_reason,
          open_reports: state.tables.profile_reports.filter(r => r.profile_id === p.id && r.status === 'open').length,
          messages: state.tables.profile_messages.filter(m => m.profile_id === p.id).length,
          subscribers: state.tables.profile_subscribers.filter(m => m.profile_id === p.id).length,
        })),
        life: { tasks: 3, captures: 2, habits: 1, transactions: 4, last_activity: a.created_at },
        email_confirmed_at: (state.authFlags?.[a.user_id]?.unconfirmed) ? null : a.created_at,
        banned_until: state.authFlags?.[a.user_id]?.banned ? '2126-01-01T00:00:00Z' : null,
        providers: ['email'], mfa_factors: state.authFlags?.[a.user_id]?.mfa ?? 0, locale: 'es', timezone: 'America/Argentina/Buenos_Aires',
        tickets: supportTickets(state).filter(t => t.user_id === a.user_id).map(t => ({ id: t.id, number: t.number, kind: t.kind, status: t.status, created_at: t.created_at })),
      }
    }
    case 'admin_list_audit': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const rows = [...(state.tables.admin_audit_log ?? [])].reverse()
      const before = args.p_before ? String(args.p_before) : null
      return rows.filter(r => !before || String(r.created_at) < before).slice(0, Number(args.p_limit ?? 100))
    }
    case 'get_site_flags': return {
      business: state.siteFlags?.business === true, signups: state.siteFlags?.signups !== false,
      messages: state.siteFlags?.messages !== false, subscriptions: state.siteFlags?.subscriptions !== false,
      polls: state.siteFlags?.polls !== false,
    }
    case 'mycen_mark_active': {
      if (!isOwner) return 'invalid'
      if (!['life', 'studio'].includes(String(args.p_area))) return 'invalid'
      ;(state.tables.user_activity_days ??= []).push({ area: args.p_area, platform: args.p_platform, lang: args.p_lang, tz: args.p_tz })
      return 'ok'
    }
    case 'admin_growth_overview': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      if (state.growth?.overview) return state.growth.overview
      const days = Number(args.p_days ?? 90)
      const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10)
      const month = (n: number) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - n); return d.toISOString().slice(0, 7) }
      return {
        today: day(0), days, accounts: 40, dau: 12, wau: 25, mau: 34, stickiness: 35.3,
        growth: { signups_7d: 9, signups_prev_7d: 6, signups_30d: 30, signups_prev_30d: 20, wau_prev: 20, mau_prev: 25,
          published_7d: 5, published_prev_7d: 4, published_total: 18 },
        daily: Array.from({ length: days }, (_, i) => ({ day: day(days - 1 - i), dau: 5 + (i % 7), wau: 20, mau: 30, signups: i % 3, published: i % 4 === 0 ? 1 : 0 })),
        monthly: Array.from({ length: 12 }, (_, i) => ({ month: month(11 - i), signups: i * 2, active: i * 3, published: i, accounts: i * 4 })),
        lifecycle: { new: 4, retained: 15, resurrected: 3, churned: 5 },
        platforms: [{ key: 'web', users: 18 }, { key: 'ios', users: 9 }, { key: 'pwa', users: 5 }, { key: 'android', users: 2 }],
        languages: [{ key: 'es', users: 20 }, { key: 'en', users: 10 }, { key: 'pt', users: 4 }],
        regions: [{ key: 'America', users: 25 }, { key: 'Europe', users: 9 }],
        timezones: [{ key: 'America/Argentina/Buenos_Aires', users: 15 }, { key: 'Europe/Madrid', users: 6 }],
        areas: { life: 22, studio: 19 },
        visits: Array.from({ length: days }, (_, i) => ({ day: day(days - 1 - i), views: 30 + i, visitors: 20 + (i % 5) })),
      }
    }
    case 'admin_growth_retention': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      if (state.growth?.retention) return state.growth.retention
      const monday = (n: number) => { const d = new Date(); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) - 7 * n); return d.toISOString().slice(0, 10) }
      return Array.from({ length: 4 }, (_, c) => ({
        week: monday(c), size: 10 - c,
        weeks: Array.from({ length: 12 }, (_, k) => (k > c ? null : k === 0 ? 100 : Math.round(60 / k))),
      }))
    }
    case 'admin_growth_funnel': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      if (state.growth?.funnel) return state.growth.funnel
      return {
        days: Number(args.p_days ?? 30),
        steps: [
          { key: 'signup_started', users: 50 }, { key: 'signed_up', users: 30 }, { key: 'onboarding', users: 26 },
          { key: 'published', users: 18 }, { key: 'shared', users: 12 }, { key: 'first_visit', users: 10 },
          { key: 'first_message', users: 3 }, { key: 'came_back', users: 15 },
        ],
        referrals: { signups: 6, referrers: 4, publishers_at_start: 12, k: 0.5, share_of_signups: 20 },
        sources: [{ key: 'qr', visits: 40 }, { key: 'instagram.com', visits: 25 }, { key: 'direct', visits: 18 }],
        signup_channels: [{ key: 'hero', users: 12 }, { key: 'direct', users: 10 }, { key: 'perfil', users: 8 }],
      }
    }
    case 'admin_growth_adoption': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      if (state.growth?.adoption) return state.growth.adoption
      return {
        days: Number(args.p_days ?? 30), published_profiles: 18, active_users: 34,
        modules: [{ key: 'link', profiles: 16, pct: 88.9 }, { key: 'social', profiles: 12, pct: 66.7 }, { key: 'media', profiles: 5, pct: 27.8 }],
        layouts: [{ key: 'credencial', profiles: 8, pct: 44.4 }, { key: 'portada', profiles: 6, pct: 33.3 }, { key: 'bento', profiles: 4, pct: 22.2 }],
        modes: [{ key: 'universo', profiles: 11 }, { key: 'amanecer', profiles: 7 }],
        life: [{ key: 'tasks', users: 14 }, { key: 'captures', users: 9 }, { key: 'habits', users: 11 }, { key: 'money', users: 7 },
          { key: 'goals', users: 5 }, { key: 'journal', users: 3 }, { key: 'reviews', users: 6 }],
        top_profiles: [{ handle: 'ana', views: 120, visitors: 80 }, { handle: 'beto', views: 60, visitors: 41 }],
      }
    }
    case 'admin_system_status': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const now = Date.now()
      const day = (n: number) => new Date(now - n * 86_400_000).toISOString().slice(0, 10)
      const probe = state.tables.profiles.find(p => p.status === 'published' && p.is_primary && !p.suspended_at)
      return {
        checked_at: new Date(now).toISOString(),
        settings: { ...(state.statusSettings ?? {}) },
        probe_username: state.statusSettings?.probe_username ?? probe?.username ?? null,
        db: { bytes: 120 * 1024 * 1024, connections: 12, max_connections: 60 },
        tables: [{ name: 'profiles', bytes: 2_000_000, rows: state.tables.profiles.length }],
        storage: [{ bucket: 'profile-media', files: 4, bytes: 3_000_000 }],
        cron: [
          { name: 'life-reminders', schedule: '* * * * *', active: true, last_start: new Date(now - 40_000).toISOString(), last_status: 'succeeded', failed_24h: 0 },
          { name: 'mycen-admin-snapshots', schedule: '7 * * * *', active: true, last_start: new Date(now - 20 * 60_000).toISOString(), last_status: 'succeeded', failed_24h: 0 },
          { name: 'mycen-purge-expired', schedule: '17 4 * * *', active: true, last_start: new Date(now - 5 * 3_600_000).toISOString(), last_status: 'succeeded', failed_24h: 0 },
          { name: 'mycen-rate-hits-purge', schedule: '23 * * * *', active: true, last_start: new Date(now - 30 * 60_000).toISOString(), last_status: 'succeeded', failed_24h: 0 },
        ],
        net: { ok: 60, client: 0, server: 0, failed: 0 },
        slow_queries: [{ query: 'select * from profiles where username = $1', calls: 120, mean_ms: 4.2, total_ms: 504 }],
        errors_by_day: Array.from({ length: 14 }, (_, i) => ({ day: day(13 - i), people: 1 })),
        new_errors: [],
        signups: { started_1h: 1, completed_1h: 1, started_24h: 6, completed_24h: 5 },
        push_shown_1h: 3,
        sitemap_paths: state.tables.profiles.filter(p => p.status === 'published').length,
        // 20261212000001: tareas de GitHub, denuncias y consultas del panel aparte
        slow_panel: [{ query: 'WITH pgrst_source AS (SELECT "public"."admin_growth_overview"($1))', calls: 8, mean_ms: 803, total_ms: 6424 }],
        cron_runs: { alert_digest: new Date(now - 25 * 60_000).toISOString(), link_scan: new Date(now - 70 * 60_000).toISOString() },
        moderation: {
          open: state.tables.profile_reports.filter(r => r.status === 'open').length,
          open_24h: state.tables.profile_reports.filter(r => r.status === 'open' && Date.parse(String(r.created_at ?? new Date(now).toISOString())) < now - 86_400_000).length,
        },
        ...(state.systemStatus ?? {}),
      }
    }
    case 'admin_push_status': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      // Como la base (20261209000001): la función corrió hace un minuto con la clave pública que firma
      if (state.pushStatus === null) throw new Error('function admin_push_status() does not exist')
      const now = Date.now()
      return {
        checked_at: new Date(now).toISOString(),
        subscriptions: 3, people: 2, failing: 0, sent_7d: 2,
        run: { last_run_at: new Date(now - 60_000).toISOString(), last_result: 'ok', last_ok_at: new Date(now - 60_000).toISOString(),
          last_error: null, public_key: null, stats: { reminders: 1, sent: 2, removed: 0, failed: 0, batches: 1 } },
        shown_24h: 5, opened_24h: 2,
        cron: [{ name: 'life-reminders', schedule: '* * * * *', active: true }],
        unauthorized_1h: 0,
        ...(state.pushStatus ?? {}),
      }
    }
    case 'admin_security_selfcheck': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      return { checked_at: new Date().toISOString(), findings: state.selfcheck ?? [] }
    }
    case 'admin_set_status_setting': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const key = String(args.p_key)
      let value = String(args.p_value ?? '').trim()
      if (!['probe_username', 'backup_checked_at', 'db_limit_mb', 'storage_limit_mb'].includes(key)) throw new Error('INVALID_KEY')
      if (key === 'backup_checked_at' && value) value = new Date().toISOString()
      if (key.endsWith('_mb') && value && !/^[0-9]{1,8}$/.test(value)) throw new Error('INVALID_VALUE')
      if (key === 'probe_username' && value && !/^[a-z0-9][a-z0-9_.-]{1,29}(\/[a-z0-9][a-z0-9-]{0,39})?$/.test(value.toLowerCase())) throw new Error('INVALID_VALUE')
      const settings = (state.statusSettings ??= {})
      if (value) settings[key] = key === 'probe_username' ? value.toLowerCase() : value
      else delete settings[key]
      audit(state, 'status_setting', 'mycen_admin_settings', key, { value: value || null })
      return { ...settings }
    }
    case 'admin_set_site_flag': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const key = String(args.p_key)
      if (!['business', 'signups', 'messages', 'subscriptions', 'polls'].includes(key) || typeof args.p_enabled !== 'boolean') {
        throw new Error('INVALID_FLAG')
      }
      state.siteFlags = { ...(state.siteFlags ?? { business: false }), [key]: args.p_enabled }
      audit(state, args.p_enabled ? 'flag_on' : 'flag_off', 'mycen_site_flags', key, {})
      return rpc(state, 'get_site_flags', {}, isOwner)
    }
    // Nombres reservados para talentos (20261126000001)
    case 'admin_list_talent_reservations': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const q = String(args.p_q ?? '').toLowerCase()
      return (state.tables.talent_reservations ?? [])
        .filter(r => !q || [r.username, r.talent_name, r.email].some(v => String(v ?? '').toLowerCase().includes(q)))
        .map(r => ({ claimed_at: null, claimed_username: null, note: null, ...r }))
    }
    case 'admin_save_talent_reservation': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      const u = String(args.p_username ?? '').trim().toLowerCase()
      const name = String(args.p_talent_name ?? '').trim()
      if (!/^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/.test(u) || u.includes('--') || !name) return 'invalid'
      if (isReservedUsername(u)) return 'system'
      if (state.tables.profiles.some(x => x.username === u)) return 'taken'
      const rows = (state.tables.talent_reservations ??= [])
      const row = { username: u, talent_name: name, email: args.p_email ?? null, note: args.p_note ?? null, created_at: new Date().toISOString() }
      const i = rows.findIndex(r => r.username === u)
      if (i >= 0) rows[i] = { ...rows[i], ...row }
      else rows.unshift(row)
      audit(state, 'talent_reserved', 'talent_reservations', u, {})
      return 'saved'
    }
    case 'admin_delete_talent_reservation': {
      if (!isOwner || !state.tables.super_admins.some(a => a.user_id === OWNER_ID)) throw new Error('NOT_ADMIN')
      state.tables.talent_reservations = (state.tables.talent_reservations ?? []).filter(r => r.username !== args.p_username)
      return null
    }
    case 'check_username': {
      const u = String(args.p_username ?? '')
      if (!/^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/.test(u)) return 'invalid'
      if (isReservedUsername(u)) return 'reserved'
      if ((state.tables.talent_reservations ?? []).some(r => r.username === u)) return 'reserved'
      return state.tables.profiles.some(x => x.username === u) ? 'taken' : 'available'
    }
    default: return null
  }
}

// ── Instalación en el contexto del navegador ────────────────────────────────

/**
 * Token de acceso con forma de JWT (sin firma real): supabase-js lee de acá el nivel de la sesión (`aal`). Por defecto
 * aal2, como el equipo con la verificación en dos pasos hecha (el panel la exige); `aal: 'aal1'` = sólo contraseña.
 */
export function mockAccessToken(aal: 'aal1' | 'aal2' = 'aal2', amr: string[] = aal === 'aal2' ? ['password', 'totp'] : ['password']) {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const now = Math.floor(Date.now() / 1000)
  return [b64({ alg: 'HS256', typ: 'JWT' }), b64({
    sub: OWNER_ID, role: 'authenticated', aud: 'authenticated', aal, iat: now, exp: now + 86_400,
    amr: amr.map(method => ({ method, timestamp: now })),
  }), 'mock-signature'].join('.')
}

export async function installSupabaseMock(context: BrowserContext, state: MockState,
  opts: { signedIn?: boolean; userMetadata?: Record<string, unknown>; appMetadata?: Record<string, unknown>; aal?: 'aal1' | 'aal2' } = {}) {
  // Realtime (chat de soporte): la conexión se acepta y no contesta; la app cae a preguntar cada tanto, como sin red
  await context.routeWebSocket(/\/realtime\/v1\//, ws => { ws.onMessage(() => undefined) })
  if (opts.signedIn) {
    const session = {
      access_token: mockAccessToken(opts.aal ?? 'aal2'), refresh_token: 'mock-refresh', token_type: 'bearer', expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 86_400,
      user: { id: OWNER_ID, email: 'ana@example.com', aud: 'authenticated', role: 'authenticated', user_metadata: { name: 'Ana Pérez', ...opts.userMetadata },
        ...(opts.appMetadata ? { app_metadata: opts.appMetadata } : {}) },
    }
    // supabase-js guarda la sesión en sb-<ref>-auth-token (ref = primer segmento del host)
    await context.addInitScript(s => localStorage.setItem('sb-mock-auth-token', s), JSON.stringify(session))
  }

  // Las fotos de ejemplo de los módulos (moduleFixtures) cargan de verdad
  await context.route('https://cdn.example.com/**', route => route.fulfill({ status: 200, contentType: 'image/png', body: testPng(1200, 800) }))

  await context.route('https://mock.supabase.co/**', async (route: Route) => {
    const req = route.request()
    const url = new URL(req.url())
    const method = req.method()
    const headers = req.headers()
    const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
      route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', ...extra }, body: JSON.stringify(body) })

    if (method === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
    }
    if (url.pathname.startsWith('/auth/v1/user')) {
      return opts.signedIn ? json({ id: OWNER_ID, email: 'ana@example.com', aud: 'authenticated', role: 'authenticated' }) : json({}, 401)
    }
    // Fotos subidas: se ven como fotos de verdad (una imagen rota ya no se muestra en el perfil)
    if (method === 'GET' && url.pathname.startsWith('/storage/v1/object/public/')) {
      return route.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: testPng(1200, 800) })
    }
    if (url.pathname.startsWith('/auth/') || url.pathname.startsWith('/storage/')) return json({})

    const isOwner = !!opts.signedIn
    const path = url.pathname.replace(/^\/rest\/v1\//, '')
    if (path.startsWith('rpc/')) {
      const args = (req.postDataJSON() ?? {}) as Row
      try {
        return json(rpc(state, path.slice(4), args, isOwner))
      } catch (e) {
        return json({ code: '42501', message: (e as Error).message }, 403)
      }
    }

    const table = path
    const rows = (state.tables[table] ??= [])
    const single = (headers['accept'] ?? '').includes('vnd.pgrst.object')
    const params = url.searchParams

    if (method === 'HEAD') {
      const n = filterRows(rows, params).length
      return route.fulfill({ status: 200, headers: { 'content-range': `0-${Math.max(n - 1, 0)}/${n}`, 'access-control-expose-headers': 'content-range', 'access-control-allow-origin': '*' }, body: '' })
    }
    if (method === 'GET') {
      // Como 20261108000001: sin sesión, restaurants sólo deja leer (y filtrar por) las columnas públicas
      // (sin sesión = el token del pedido es la clave pública, como decide la base el rol anon)
      const anon = (headers['authorization'] ?? '').replace(/^Bearer\s+/i, '') === (headers['apikey'] ?? '')
      if (table === 'restaurants' && anon) {
        const cols = (params.get('select') ?? '*').split(',').map(c => c.trim())
        const used = [...cols, ...[...params.keys()].filter(k => !NON_FILTERS.has(k))]
        if (used.some(c => !PUBLIC_COLUMNS.has(c))) {
          return json({ code: '42501', message: 'permission denied for table restaurants' }, 401)
        }
        const out = filterRows(rows, params).map(r => Object.fromEntries(cols.map(c => [c, r[c] ?? null])))
        return single ? json(out[0] ?? null) : json(out)
      }
      const out = filterRows(rows, params)
      if (table === 'user_settings' && state.lifeOnboarding !== 'pending') {
        // Ya vieron el onboarding de Life OS (sin tocar las filas: las pruebas de preferencias las comparan)
        const seen = out.length ? out.map(r => ({ life_onboarding_at: '2026-01-01T00:00:00.000Z', ...r }))
          : (params.get('select') ?? '').includes('life_onboarding_at') ? [{ user_id: OWNER_ID, life_onboarding_at: '2026-01-01T00:00:00.000Z' }] : []
        return single ? json(seen[0] ?? null) : json(seen)
      }
      return single ? json(out[0] ?? null) : json(out)
    }
    if (method === 'POST') {
      const body = req.postDataJSON()
      const list = (Array.isArray(body) ? body : [body]) as Row[]
      const now = new Date().toISOString()
      // upsert (Prefer: resolution=merge-duplicates): actualiza la fila con el mismo id en vez de duplicarla
      const merge = (headers['prefer'] ?? '').includes('merge-duplicates')
      const created = list.map(r => {
        // on_conflict=a,b: la fila con las mismas columnas (por ejemplo habit_id + completed_date); si no, el id
        const conflict = params.get('on_conflict')?.split(',')
        const existing = merge
          ? (conflict ? rows.find(x => conflict.every(c => String(x[c]) === String(r[c]))) : r.id != null ? rows.find(x => x.id === r.id) : undefined)
          : undefined
        if (existing) return Object.assign(existing, r, { updated_at: now })
        const row: Row = { id: `${table}-${Math.random().toString(36).slice(2, 8)}`, created_at: now, updated_at: now, ...DEFAULTS[table], ...r }
        if (table === 'profiles') {
          // Como el trigger profiles_identity: la identidad de la cuenta
          row.identity_id ??= rows.find(x => x.user_id === row.user_id)?.identity_id ?? `id-${row.user_id}`
          const err = spaceRules(state, row, null)
          if (err) return err
        }
        const dup = (UNIQUE[table] ?? []).find(c => row[c] != null && rows.some(x => x[c] === row[c]))
        if (dup) return `UNIQUE:${dup}`
        rows.push(row)
        return row
      })
      const failed = created.find((c): c is string => typeof c === 'string')
      if (failed?.startsWith('UNIQUE:')) return json({ code: '23505', message: `duplicate key value (${failed.slice(7)})` }, 409)
      if (failed) return json({ code: '22023', message: failed }, 400)
      state.writes.push({ method: 'POST', table, body })
      return json(single ? created[0] : created, 201)
    }
    if (method === 'PATCH') {
      const body = req.postDataJSON() as Row
      const hit = filterRows(rows, params)
      const now = new Date().toISOString()
      // Como el trigger profiles_revision: sólo los cambios de contenido suben la revisión
      const bumps = table === 'profiles' && Object.keys(body).some(k => !['status', 'onboarding_step', 'published_version_id', 'published_at'].includes(k))
      if (table === 'profiles') {
        for (const r of hit) {
          const err = spaceRules(state, { ...r, ...body }, r)
          if (err) return json({ code: '22023', message: err }, 400)
        }
      }
      hit.forEach(r => Object.assign(r, body, { updated_at: now }, bumps ? { revision: Number(r.revision ?? 0) + 1 } : {}))
      state.writes.push({ method: 'PATCH', table, body })
      return json(single ? hit[0] ?? null : hit)
    }
    if (method === 'DELETE') {
      const hit = new Set(filterRows(rows, params))
      state.tables[table] = rows.filter(r => !hit.has(r))
      state.writes.push({ method: 'DELETE', table, body: null })
      return json([])
    }
    return json(null)
  })
}
