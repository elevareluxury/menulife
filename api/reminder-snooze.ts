// POST /api/reminder-snooze { kind, id, token }: el botón "Posponer" de un recordatorio de Life OS con la app cerrada
// (sw.ts → notificationclick). El service worker no tiene la sesión: el token de ese aviso (aleatorio, lo genera la
// base al entregarlo) autoriza sólo a posponer ese recordatorio 1 h (life_reminder_snooze, 20261220000001).
// Respuesta: { ok: true|false }. Sin caché.

export const config = { runtime: 'edge' }

type Env = Record<string, string | undefined>

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TIMEOUT_MS = 6000

const reply = (ok: boolean, status = 200) => new Response(JSON.stringify({ ok }), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
})

/** Lo que manda el service worker, validado (null = pedido inválido) */
export function snoozeRequest(body: unknown): { p_kind: 'task' | 'habit'; p_id: string; p_token: string; p_minutes: number } | null {
  if (!body || typeof body !== 'object') return null
  const b = body as Record<string, unknown>
  if ((b.kind !== 'task' && b.kind !== 'habit') || typeof b.id !== 'string' || typeof b.token !== 'string') return null
  if (!UUID_RE.test(b.id) || !UUID_RE.test(b.token)) return null
  return { p_kind: b.kind, p_id: b.id, p_token: b.token, p_minutes: 60 }
}

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') return reply(false, 405)
  let parsed: ReturnType<typeof snoozeRequest>
  try {
    const text = await req.text()
    if (text.length > 500) return reply(false, 413)
    parsed = snoozeRequest(JSON.parse(text))
  } catch {
    parsed = null
  }
  if (!parsed) return reply(false, 400)

  const env: Env = (globalThis as { process?: { env?: Env } }).process?.env ?? {}
  const supabaseUrl = env.VITE_SUPABASE_URL ?? env.SUPABASE_URL
  const anonKey = env.VITE_SUPABASE_ANON_KEY ?? env.SUPABASE_ANON_KEY
  if (!supabaseUrl || !anonKey) return reply(false, 503)
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/life_reminder_snooze`, {
      method: 'POST',
      headers: { apikey: anonKey, authorization: `Bearer ${anonKey}`, 'content-type': 'application/json' },
      body: JSON.stringify(parsed),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!res.ok) return reply(false, 502)
    return reply((await res.json()) === true)
  } catch {
    return reply(false, 502)
  }
}
