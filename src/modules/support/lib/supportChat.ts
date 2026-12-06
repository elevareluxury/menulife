import { supabase } from '@/lib/supabase'
import { supportContext } from './supportApi'

// Chat de soporte (20261218000001): la conversación activa por RPC y un aviso en vivo cuando hay algo nuevo
// (support_signals por Supabase Realtime: sin contenido, la base sólo deja ver las señales propias o, al equipo, todas).
// Si Realtime no conecta, se pregunta cada tanto mientras la pestaña está visible.

type Rpc = { rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }> }
const rpc = (fn: string, args?: Record<string, unknown>) => (supabase as unknown as Rpc).rpc(fn, args)

export interface ChatMessage { id: string; author: 'user' | 'team'; body: string; created_at: string }
export interface ChatThread {
  ticket: { id: string; number: number; status: string; kind: string } | null
  messages: ChatMessage[]
  online: boolean
  team_read_at?: string | null
}
export interface ChatState { unread: number; active: boolean; online: boolean }
export type SendResult = 'ok' | 'invalid' | 'rate_limited' | 'no_email' | 'failed'

export const CHAT_MAX = 4000

export async function loadChatState(): Promise<ChatState | null> {
  const { data, error } = await rpc('support_chat_state')
  if (error || !data) return null
  const d = data as Partial<ChatState>
  return { unread: Number(d.unread ?? 0), active: !!d.active, online: !!d.online }
}

export async function loadChatThread(): Promise<ChatThread | null> {
  const { data, error } = await rpc('support_chat_thread')
  if (error || !data) return null
  const d = data as ChatThread
  return { ticket: d.ticket ?? null, messages: Array.isArray(d.messages) ? d.messages : [], online: !!d.online, team_read_at: d.team_read_at ?? null }
}

export async function sendChatMessage(body: string, area: 'studio' | 'life'): Promise<SendResult> {
  const { data, error } = await rpc('support_chat_send', { p_body: body, p_context: supportContext(area) })
  if (error || !data) return 'failed'
  const s = (data as { status?: string }).status
  return s === 'ok' || s === 'invalid' || s === 'rate_limited' || s === 'no_email' ? s : 'failed'
}

/**
 * Llama a `onChange` cuando cambia una señal (filtro de Realtime, p. ej. `user_id=eq.<id>`; null = todas, el equipo).
 * Mientras Realtime no está conectado, pregunta cada `fallbackMs` con la pestaña visible. Devuelve cómo dejar de mirar.
 */
export function watchSignals(filter: string | null, onChange: () => void, fallbackMs = 20_000): () => void {
  let timer: ReturnType<typeof setInterval> | null = null
  const poll = () => {
    if (timer) return
    timer = setInterval(() => { if (document.visibilityState === 'visible') onChange() }, fallbackMs)
  }
  const stopPoll = () => { if (timer) { clearInterval(timer); timer = null } }
  poll()
  let channel: ReturnType<typeof supabase.channel> | null = null
  try {
    channel = supabase.channel(`support-signals-${Math.random().toString(36).slice(2, 10)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'support_signals', ...(filter ? { filter } : {}) }, () => onChange())
      .subscribe(status => {
        if (status === 'SUBSCRIBED') stopPoll()
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') poll()
      })
  } catch {
    poll()
  }
  // Al volver a la pestaña, ponerse al día (Realtime pudo haberse cortado)
  const onVisible = () => { if (document.visibilityState === 'visible') onChange() }
  document.addEventListener('visibilitychange', onVisible)
  return () => {
    stopPoll()
    document.removeEventListener('visibilitychange', onVisible)
    if (channel) void supabase.removeChannel(channel)
  }
}
