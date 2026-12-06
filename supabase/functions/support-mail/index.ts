// Soporte (docs/lanzamiento/auditoria-superadmin.md, PR 1): manda por Resend la respuesta del equipo a una consulta.
// La llama Super-admin → Soporte con la sesión del super-admin; la base decide (admin_support_mail exige super-admin
// con aal2 y que el mensaje sea una respuesta sin mandar) y después se anota sent/failed (admin_mark_support_mail).
// No usa la service role. Secretos de Supabase: RESEND_API_KEY (obligatorio) y SUPPORT_FROM (opcional, por defecto
// "Mycen <team@mycen.id>"). SUPABASE_URL y SUPABASE_ANON_KEY los pone Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { buildSupportMail } from './mail.ts'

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
  const data = info.data as { to: string; number: number; locale: string; body: string } | null
  if (!data) return json({ status: 'already_sent' })

  const key = Deno.env.get('RESEND_API_KEY')
  if (!key) {
    await caller.rpc('admin_mark_support_mail', { p_message_id: messageId, p_ok: false, p_error: 'no_resend_key' })
    return json({ status: 'failed', error: 'no_resend_key' })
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
    return json({ status: 'failed', error })
  }
  await caller.rpc('admin_mark_support_mail', { p_message_id: messageId, p_ok: true })
  return json({ status: 'sent' })
}
