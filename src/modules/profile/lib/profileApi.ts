import { hasDeviceSession, publicRpc } from '@/lib/publicRpc'
import { apiUrl } from '@/lib/platform'
import { takePrefetchedProfile } from './profilePrefetch'
import type { ProfileEventType, ProfileLookup, PublicProfile } from './profileTypes'
import type { ProjectLookup, PublicProject } from './projectTypes'

// Sólo RPC públicas: van con `publicRpc` (un fetch), sin el cliente de Supabase, para que la página pública pese menos
const rpc = (fn: string, args: Record<string, unknown>) => publicRpc(fn, args)

/** La respuesta del pedido que salió desde index.html (si es de este handle) o, si no hay o falló, un pedido nuevo */
async function publicProfileData(handle: string): Promise<unknown> {
  const early = takePrefetchedProfile(handle)
  if (early) {
    try { return await early } catch { /* se repite abajo con el pedido de siempre */ }
  }
  // Sin sesión, la copia de la CDN (api/profile.ts): no llega a la base en cada visita. Con sesión (el dueño ve su
  // borrador) o si la CDN no responde, la RPC directa.
  if (!hasDeviceSession()) {
    const cached = await cachedProfile(handle)
    if (cached.ok) return cached.data
  }
  const { data, error } = await rpc('get_public_profile', { p_username: handle })
  if (error) throw new Error(error.message)
  return data
}

/** El perfil desde la CDN; `ok: false` si no está disponible (desarrollo, sin red, error) para seguir con la RPC */
export async function cachedProfile(handle: string): Promise<{ ok: true; data: unknown } | { ok: false }> {
  try {
    const res = await fetch(apiUrl(`/api/profile?h=${encodeURIComponent(handle)}`))
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('application/json')) return { ok: false }
    return { ok: true, data: await res.json() }
  } catch {
    return { ok: false }
  }
}

/** `handle`: "ana" o "ana/estudio" (Space secundario, Fase 10) */
export async function fetchPublicProfile(handle: string): Promise<ProfileLookup> {
  const data = await publicProfileData(handle)
  if (!data) return { kind: 'not_found' }

  const result = data as Record<string, unknown>
  if (typeof result.redirect === 'string') return { kind: 'redirect', username: result.redirect }
  if (result.status === 'unavailable') return { kind: 'unavailable' }
  return { kind: 'found', profile: result as unknown as PublicProfile }
}

/** Fuente de la visita: ?src=qr|ig|wa… (se guarda acotada en la base) */
export function visitSource(): string | null {
  if (typeof window === 'undefined') return null
  // ?src= (lo pone Mycen en sus links) o, si no, el utm_source de las campañas (V1 · etapa 08). Sólo el canal: nada personal.
  const q = new URLSearchParams(window.location.search)
  return q.get('src') || q.get('utm_source')?.toLowerCase() || null
}

/** Registro anónimo de eventos. Nunca bloquea ni rompe la UI. `itemKey`: qué botón del módulo (lib/clickKeys). */
export function trackProfileEvent(profileId: string, eventType: ProfileEventType, moduleId?: string | null, itemKey?: string) {
  rpc('track_profile_event', {
    p_profile_id: profileId,
    p_event_type: eventType,
    p_module_id: moduleId ?? null,
    p_referrer: typeof document !== 'undefined' ? document.referrer || null : null,
    p_source: visitSource(),
    ...(itemKey ? { p_item_key: itemKey } : {}),
  }).then(() => undefined, () => undefined)
}

export interface ContactCard {
  username: string
  /** "ana" o "ana/estudio" (Fase 10) */
  handle?: string
  name?: string
  title?: string
  organization?: string
  email?: string
  phone?: string
  whatsapp?: string
  website?: string
}

export async function fetchContactCard(profileId: string): Promise<ContactCard | null> {
  const { data, error } = await rpc('get_profile_contact_card', { p_profile_id: profileId })
  if (error || !data) return null
  return data as ContactCard
}

export async function fetchPublicProject(username: string, slug: string): Promise<ProjectLookup> {
  const { data, error } = await rpc('get_public_project', { p_username: username, p_slug: slug })
  if (error) throw new Error(error.message)
  if (!data) return { kind: 'not_found' }

  const result = data as Record<string, unknown>
  if (typeof result.redirect === 'string') return { kind: 'redirect', username: result.redirect }
  if (result.status === 'unavailable') return { kind: 'unavailable' }
  return { kind: 'found', project: result as unknown as PublicProject }
}

export type ReportResult = 'ok' | 'duplicate' | 'rate_limited' | 'own_profile' | 'not_found' | 'invalid'

/** Denuncia anónima (Fase 8). La base aplica los límites y descarta bots. */
/** Datos de quien denuncia (DSA art. 16): opcionales, salvo en derechos de autor (nombre, email y declaración) */
export interface ReportContact { email?: string; name?: string; goodFaith?: boolean; locale?: string }

export async function reportProfile(username: string, reason: string, details: string, projectSlug?: string, contact: ReportContact = {}): Promise<ReportResult> {
  const { data, error } = await rpc('report_profile', {
    p_username: username, p_reason: reason, p_details: details || null, p_project_slug: projectSlug ?? null,
    p_contact_email: contact.email?.trim() || null, p_contact_name: contact.name?.trim() || null,
    p_good_faith: !!contact.goodFaith, p_locale: contact.locale ?? null,
  })
  if (error) throw new Error(error.message)
  return data as ReportResult
}

/**
 * Lo que la base frena antes de llegar a la función (gancho previo de PostgREST): un interruptor de emergencia
 * apagado (503 FEATURE_PAUSED) o el tope diario por IP (429 RATE_LIMITED). Lo demás sigue siendo un error.
 */
export function blockedWrite(error: { message: string; code?: string }): 'paused' | 'rate_limited' | null {
  if (error.code === 'PT503' || /FEATURE_PAUSED/.test(error.message)) return 'paused'
  if (error.code === 'PT429' || /RATE_LIMITED/.test(error.message)) return 'rate_limited'
  return null
}

/** Respuesta de submit_profile_message (V1 · etapa 05); 'paused' = interruptor de emergencia apagado */
export type MessageResult = 'ok' | 'invalid' | 'too_many_links' | 'rate_limited' | 'not_found' | 'paused'

/** Formulario de contacto: el mensaje queda en la bandeja de Studio del dueño (no se manda ningún email). */
export async function submitProfileMessage(handle: string, input: {
  name: string; contact: string; message: string; trap: string; elapsedMs: number
}): Promise<MessageResult> {
  const { data, error } = await rpc('submit_profile_message', {
    p_handle: handle, p_name: input.name, p_contact: input.contact, p_message: input.message,
    p_trap: input.trap || null, p_elapsed_ms: Math.round(input.elapsedMs),
  })
  if (error) return blockedWrite(error) ?? Promise.reject(new Error(error.message))
  return data as MessageResult
}

/** Colaboraciones (módulo 'collab', V1.1): la propuesta llega a Studio → Mensajes, separada de los mensajes. */
export async function submitProfileCollab(handle: string, input: {
  name: string; email: string; company: string; website: string; deliverable: string; budget: string; deadline: string
  message: string; trap: string; elapsedMs: number
}): Promise<MessageResult> {
  const { data, error } = await rpc('submit_profile_collab', {
    p_handle: handle, p_name: input.name, p_email: input.email, p_company: input.company,
    p_website: input.website || null, p_deliverable: input.deliverable, p_budget: input.budget || null,
    p_deadline: input.deadline || null, p_message: input.message,
    p_trap: input.trap || null, p_elapsed_ms: Math.round(input.elapsedMs),
  })
  if (error) return blockedWrite(error) ?? Promise.reject(new Error(error.message))
  return data as MessageResult
}

export type SubscribeResult = 'ok' | 'invalid' | 'consent_required' | 'rate_limited' | 'full' | 'not_found' | 'paused'

/** Módulo "Suscribirse": el email queda en Studio → Suscriptores del dueño (Mycen no le manda nada a la lista). */
export async function subscribeProfile(handle: string, input: {
  moduleId: string; email: string; name: string; consent: boolean; trap: string; elapsedMs: number; locale: string
}): Promise<SubscribeResult> {
  const { data, error } = await rpc('subscribe_profile', {
    p_handle: handle, p_module_id: input.moduleId, p_email: input.email, p_name: input.name || null,
    p_consent: input.consent, p_hp: input.trap || null, p_elapsed_ms: Math.round(input.elapsedMs), p_locale: input.locale,
  })
  if (error) return blockedWrite(error) ?? Promise.reject(new Error(error.message))
  return data as SubscribeResult
}

export interface PollResults { counts: Record<string, number>; total: number }

function sanitizePoll(raw: unknown): PollResults | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as { counts?: unknown; total?: unknown }
  const counts: Record<string, number> = {}
  if (r.counts && typeof r.counts === 'object') {
    for (const [k, v] of Object.entries(r.counts as Record<string, unknown>)) {
      if (/^[a-z0-9]{1,16}$/.test(k) && typeof v === 'number' && v >= 0) counts[k] = Math.floor(v)
    }
  }
  return { counts, total: typeof r.total === 'number' ? Math.max(0, Math.floor(r.total)) : 0 }
}

/** Encuesta (entrega 2): resultados de una encuesta publicada (sólo cantidades) */
export async function fetchPollResults(handle: string, moduleId: string): Promise<PollResults | null> {
  const { data, error } = await rpc('get_poll_results', { p_handle: handle, p_module_id: moduleId })
  return error ? null : sanitizePoll(data)
}

/**
 * Votar (anónimo; el mismo visitante puede cambiar su voto ese día). Devuelve los resultados, 'paused' si el equipo
 * apagó las votaciones o null si no se pudo.
 */
export async function votePoll(handle: string, moduleId: string, option: string): Promise<PollResults | 'paused' | null> {
  const { data, error } = await rpc('vote_profile_poll', { p_handle: handle, p_module_id: moduleId, p_option: option })
  if (error && blockedWrite(error) === 'paused') return 'paused'
  if (error || !data || (data as { status?: string }).status !== 'ok') return null
  return sanitizePoll((data as { results?: unknown }).results)
}
