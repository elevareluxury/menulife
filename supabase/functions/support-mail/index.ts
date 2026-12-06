// Soporte (docs/lanzamiento/auditoria-superadmin.md, PR 1): manda por Resend la respuesta del equipo a una consulta.
// La llama Super-admin → Soporte con la sesión del super-admin; la base decide (admin_support_mail exige super-admin
// con aal2 y que el mensaje sea una respuesta sin mandar) y después se anota sent/failed (admin_mark_support_mail).
// Chat de soporte (20261218000001): si la persona tenía el chat abierto (lo ve en vivo), el mail no sale ('skipped');
// si no, además del mail le llega un push a sus dispositivos (los de Life OS, con la service role sólo para leerlos).
// Secretos de Supabase: RESEND_API_KEY, SUPPORT_FROM (opcional, "Mycen <team@mycen.id>") y, para el push,
// VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY (los mismos de life-reminders; sin ellos no hay push). SUPABASE_URL,
// SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY los pone Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'
import { buildSupportMail, supportPush } from './mail.ts'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  try {
    return await run(req)
  } catch (e) {
    console.error('[support-mail]', e instanceof Error ? e.message : String(e))
    return json({ error: 'internal' }, 500)
  }
})

async function run(req: Request): Promise<Response> {
  const auth = req.headers.get('Authorization')
  if (!auth?.startsWith('Bearer ')) return json({ error: 'unauthorized' }, 401)
  const body = await req.json().catch(() => null) as { message_id?: unknown } | null
  const messageId = typeof body?.message_id === 'string' ? body.message_id : ''
  if (!UUID.test(messageId)) return json({ error: 'invalid_message' }, 400)

  const caller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false }, global: { headers: { Authorization: auth } },
  })
  const info = await caller.rpc('admin_support_mail', { p_message_id: messageId })
  if (info.error) return json({ error: 'forbidden' }, 403)
  const data = info.data as { to: string; number: number; locale: string; body: string; user_id?: string | null; area?: string; user_active?: boolean } | null
  if (!data) return json({ status: 'already_sent' })

  // Lo está viendo en el chat: ni mail ni push
  if (data.user_active) {
    await caller.rpc('admin_skip_support_mail', { p_message_id: messageId })
    return json({ status: 'skipped' })
  }
  const push = data.user_id ? await sendPush(data.user_id, supportPush({ locale: data.locale, body: data.body, area: data.area, number: data.number })) : 0

  const key = Deno.env.get('RESEND_API_KEY')
  if (!key) {
    await caller.rpc('admin_mark_support_mail', { p_message_id: messageId, p_ok: false, p_error: 'no_resend_key' })
    return json({ status: 'failed', error: 'no_resend_key', push })
  }

  const mail = buildSupportMail({ number: data.number, locale: data.locale, body: data.body })
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': `support-${messageId}` },
    body: JSON.stringify({
      from: Deno.env.get('SUPPORT_FROM') || 'Mycen <team@mycen.id>',
      to: [data.to],
      reply_to: 'team@mycen.id',
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
    }),
  }).catch(() => null)

  if (!res || !res.ok) {
    const error = res ? `resend_${res.status}` : 'resend_unreachable'
    await caller.rpc('admin_mark_support_mail', { p_message_id: messageId, p_ok: false, p_error: error })
    return json({ status: 'failed', error, push })
  }
  await caller.rpc('admin_mark_support_mail', { p_message_id: messageId, p_ok: true })
  return json({ status: 'sent', push })
}

/** Push a los dispositivos de la cuenta (como life-reminders). Sin claves VAPID o sin dispositivos, 0. */
async function sendPush(userId: string, payload: { title: string; body: string; url: string; tag: string }): Promise<number> {
  const pub = Deno.env.get('VAPID_PUBLIC_KEY')?.trim().replace(/=+$/, '')
  const priv = Deno.env.get('VAPID_PRIVATE_KEY')?.trim().replace(/=+$/, '')
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!pub || !priv || !service) return 0
  try {
    webpush.setVapidDetails('mailto:team@mycen.id', pub, priv)
    const db = createClient(Deno.env.get('SUPABASE_URL')!, service, { auth: { persistSession: false } })
    const { data } = await db.from('life_push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', userId).limit(10)
    let sent = 0
    const gone: string[] = []
    await Promise.all((data ?? []).map(async (s: { id: string; endpoint: string; p256dh: string; auth: string }) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify(payload), { TTL: 86_400, urgency: 'high' })
        sent++
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode
        if (status === 404 || status === 410) gone.push(s.id)
      }
    }))
    if (gone.length) await db.from('life_push_subscriptions').delete().in('id', gone)
    return sent
  } catch {
    return 0
  }
}
