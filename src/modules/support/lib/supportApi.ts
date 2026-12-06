import { supabase } from '@/lib/supabase'
import { isNativeApp, nativePlatform } from '@/lib/platform'
import type { SupportKind, SupportStatus } from '@/i18n/app/support'

// Soporte con sesión (Studio y Life OS → Ajustes → Ayuda, "Pedir revisión"). Todo por RPC: las tablas no se leen
// desde la app (20261213000001_support_inbox.sql).

type Rpc = { rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }> }
const rpc = (fn: string, args?: Record<string, unknown>) => (supabase as unknown as Rpc).rpc(fn, args)

export interface SupportMessage { author: 'user' | 'team'; body: string; created_at: string }
export interface MyTicket {
  id: string
  number: number
  kind: SupportKind
  status: SupportStatus
  created_at: string
  updated_at: string
  messages: SupportMessage[]
}

export type CreateResult = { status: 'ok'; number: number } | { status: 'invalid' | 'rate_limited' | 'no_email' | 'failed' }

export const BODY_MIN = 10
export const BODY_MAX = 4000

/** Dónde estaba la persona al escribir (claves fijas; la base descarta el resto) */
export function supportContext(area: 'studio' | 'life'): Record<string, string> {
  const standalone = typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)').matches
  let tz = ''
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '' } catch { /* sin Intl */ }
  return {
    area,
    path: typeof location !== 'undefined' ? location.pathname.slice(0, 120) : '',
    platform: isNativeApp() ? nativePlatform() : standalone ? 'pwa' : 'web',
    release: (import.meta.env.VITE_VERCEL_GIT_COMMIT_SHA as string | undefined)?.slice(0, 7) ?? 'dev',
    tz,
  }
}

export async function createTicket(kind: SupportKind, body: string, context: Record<string, string>, profileId?: string | null): Promise<CreateResult> {
  const { data, error } = await rpc('support_create_ticket', {
    p_kind: kind, p_body: body, p_context: context, p_profile_id: profileId ?? null,
  })
  if (error || !data) return { status: 'failed' }
  const r = data as { status?: string; number?: number }
  if (r.status === 'ok' && typeof r.number === 'number') return { status: 'ok', number: r.number }
  if (r.status === 'invalid' || r.status === 'rate_limited' || r.status === 'no_email') return { status: r.status }
  return { status: 'failed' }
}

export async function loadMyTickets(): Promise<MyTicket[] | null> {
  const { data, error } = await rpc('support_my_tickets')
  if (error) return null
  return Array.isArray(data) ? (data as MyTicket[]) : []
}

export async function replyTicket(id: string, body: string): Promise<'ok' | 'invalid' | 'closed' | 'rate_limited' | 'failed'> {
  const { data, error } = await rpc('support_reply', { p_ticket_id: id, p_body: body })
  if (error) return 'failed'
  return data === 'ok' || data === 'invalid' || data === 'closed' || data === 'rate_limited' ? data : 'failed'
}
