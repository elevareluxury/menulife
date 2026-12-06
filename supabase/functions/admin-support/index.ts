// Soporte, parte 2: acciones sobre la cuenta desde una consulta de Super-admin → Soporte. La llama el panel con la sesión
// del super-admin; antes de hacer nada, la base decide y lo anota (admin_support_authorize / admin_reset_mfa /
// admin_support_can + admin_delete_account, todas con mycen_assert_admin y aal2). Lo que necesita permisos del servidor
// (mandar links de acceso, bloquear, borrar archivos, guardar el token de comprobar identidad) lo hace con service role.
// Acciones: identity_check, login_link, recovery, reset_mfa, ban, unban, delete_account y suspension_notice (aviso de
// suspensión con la regla, sin consulta: admin_suspension_notice decide y nunca avisa con retención por abuso infantil),
// report_outcomes (resultado de las denuncias resueltas a quien dejó su email, DSA art. 16.5) y export_account (copia de
// los datos de quien no puede entrar: JSON en el bucket privado mycen-exports, link firmado de 7 días al email de la
// cuenta; las copias de más de 7 días se borran en cada llamada).
// Secretos de Supabase: RESEND_API_KEY, SUPPORT_FROM (opcional), SITE_URL (opcional, https://mycen.id).
// SUPABASE_URL, SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY los pone Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { buildActionMail, buildExportMail, buildReportOutcomeMail, buildSuspensionMail, type SupportMailKind } from './mail.ts'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ACTIONS = ['identity_check', 'login_link', 'recovery', 'reset_mfa', 'ban', 'unban', 'delete_account', 'export_account'] as const
type Action = (typeof ACTIONS)[number]
const BUCKETS = ['profile-media', 'profile-files'] as const

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  try {
    return await run(req)
  } catch (e) {
    console.error('[admin-support]', e instanceof Error ? e.message : String(e))
    return json({ error: 'internal' }, 500)
  }
})

const site = () => (Deno.env.get('SITE_URL') || 'https://mycen.id').replace(/\/+$/, '')

async function sendMail(to: string, kind: SupportMailKind, locale: unknown, link?: string, number?: number): Promise<string | null> {
  const key = Deno.env.get('RESEND_API_KEY')
  if (!key) return 'no_resend_key'
  const mail = buildActionMail(kind, { locale, link, number })
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: Deno.env.get('SUPPORT_FROM') || 'Mycen <team@mycen.id>', to: [to], reply_to: 'team@mycen.id',
      subject: mail.subject, text: mail.text, html: mail.html,
    }),
  }).catch(() => null)
  return res && res.ok ? null : res ? `resend_${res.status}` : 'resend_unreachable'
}

async function sendRaw(to: string, mail: { subject: string; text: string; html: string }): Promise<string | null> {
  const key = Deno.env.get('RESEND_API_KEY')
  if (!key) return 'no_resend_key'
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: Deno.env.get('SUPPORT_FROM') || 'Mycen <team@mycen.id>', to: [to], reply_to: 'team@mycen.id',
      subject: mail.subject, text: mail.text, html: mail.html }),
  }).catch(() => null)
  return res && res.ok ? null : res ? `resend_${res.status}` : 'resend_unreachable'
}

const EXPORT_BUCKET = 'mycen-exports'
const EXPORT_DAYS = 7
// Las copias van en carpetas por día (AAAA-MM-DD): se borran las de más de 7 días sin recorrer cuenta por cuenta
async function purgeOldExports(storage: Storage) {
  const { data } = await storage.from(EXPORT_BUCKET).list('', { limit: 100, sortBy: { column: 'name', order: 'asc' } })
  const limit = new Date(Date.now() - EXPORT_DAYS * 86_400_000).toISOString().slice(0, 10)
  for (const dir of data ?? []) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dir.name) || dir.name >= limit) continue
    const paths: string[] = []
    await listFiles(storage, EXPORT_BUCKET, dir.name, paths, 1000)
    for (let i = 0; i < paths.length; i += 100) await storage.from(EXPORT_BUCKET).remove(paths.slice(i, i + 100))
  }
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('')
}

type Storage = ReturnType<typeof createClient>['storage']
async function listFiles(storage: Storage, bucket: string, prefix: string, out: string[], limit: number) {
  for (let offset = 0; out.length < limit; offset += 100) {
    const { data, error } = await storage.from(bucket).list(prefix, { limit: 100, offset, sortBy: { column: 'name', order: 'asc' } })
    if (error) throw new Error(`list ${bucket}: ${error.message}`)
    if (!data?.length) return
    for (const entry of data) {
      const path = `${prefix}/${entry.name}`
      if (entry.id === null) await listFiles(storage, bucket, path, out, limit)
      else out.push(path)
      if (out.length >= limit) return
    }
    if (data.length < 100) return
  }
}

async function run(req: Request): Promise<Response> {
  const auth = req.headers.get('Authorization')
  if (!auth?.startsWith('Bearer ')) return json({ error: 'unauthorized' }, 401)
  const body = await req.json().catch(() => null) as Record<string, unknown> | null
  const action = String(body?.action ?? '') as Action
  const ticketId = typeof body?.ticket_id === 'string' ? body.ticket_id : ''
  const userId = typeof body?.user_id === 'string' && UUID.test(body.user_id) ? body.user_id : null
  const confirmEmail = typeof body?.confirm_email === 'string' ? body.confirm_email : ''
  const url = Deno.env.get('SUPABASE_URL')!
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false }, global: { headers: { Authorization: auth } },
  })

  // Aviso de suspensión: sin consulta, la base decide (y lo anota) con la sesión del super-admin
  if (body?.action === 'suspension_notice') {
    const profileId = typeof body?.profile_id === 'string' ? body.profile_id : ''
    if (!UUID.test(profileId)) return json({ error: 'invalid_request' }, 400)
    const info = await caller.rpc('admin_suspension_notice', { p_profile_id: profileId })
    if (info.error) return json({ error: 'forbidden' }, 403)
    const d = info.data as { ok: boolean; reason?: string; email?: string; locale?: string; handle?: string; rule?: string; detail?: string | null }
    if (!d.ok) return json({ status: 'refused', reason: d.reason }, 409)
    const key = Deno.env.get('RESEND_API_KEY')
    if (!key) return json({ status: 'failed', reason: 'no_resend_key' }, 502)
    const mail = buildSuspensionMail({ locale: d.locale, handle: d.handle ?? '', rule: d.rule, detail: d.detail })
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: Deno.env.get('SUPPORT_FROM') || 'Mycen <team@mycen.id>', to: [d.email], reply_to: 'team@mycen.id',
        subject: mail.subject, text: mail.text, html: mail.html }),
    }).catch(() => null)
    return res && res.ok ? json({ status: 'done', mail: 'sent' }) : json({ status: 'failed', reason: res ? `resend_${res.status}` : 'resend_unreachable' }, 502)
  }

  // Resultado de las denuncias de un perfil: la base da las resueltas con email sin avisar; se marcan las que salieron
  if (body?.action === 'report_outcomes') {
    const profileId = typeof body?.profile_id === 'string' ? body.profile_id : ''
    if (!UUID.test(profileId)) return json({ error: 'invalid_request' }, 400)
    const list = await caller.rpc('admin_report_outcomes', { p_profile_id: profileId })
    if (list.error) return json({ error: 'forbidden' }, 403)
    const items = (list.data ?? []) as { id: string; email: string; locale: string; outcome: string; handle: string }[]
    const sent: string[] = []
    let failed: string | null = null
    for (const it of items.slice(0, 50)) {
      const err = await sendRaw(it.email, buildReportOutcomeMail({ locale: it.locale, handle: it.handle, outcome: it.outcome }))
      if (err) { failed = err; if (err === 'no_resend_key') break } else sent.push(it.id)
    }
    if (sent.length) await caller.rpc('admin_mark_report_notified', { p_ids: sent })
    return json({ status: failed && !sent.length ? 'failed' : 'done', sent: sent.length, pending: items.length - sent.length, reason: failed })
  }

  if (!ACTIONS.includes(action) || !UUID.test(ticketId)) return json({ error: 'invalid_request' }, 400)
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

  // Sacar los dos pasos: lo hace la base; acá sólo el aviso a la cuenta
  if (action === 'reset_mfa') {
    const r = await caller.rpc('admin_reset_mfa', { p_user_id: userId, p_ticket_id: ticketId, p_confirm_email: confirmEmail })
    if (r.error) return json({ status: 'refused', reason: r.error.message.toLowerCase() }, 403)
    const d = r.data as { email: string; locale: string; number: number }
    const mail = await sendMail(d.email, 'mfa_removed', d.locale, undefined, d.number)
    return json({ status: 'done', mail: mail ?? 'sent' })
  }

  // Borrar la cuenta: la base revisa (retención, negocio, consulta comprobada), después los archivos y la cuenta
  if (action === 'delete_account') {
    const can = await caller.rpc('admin_support_can', { p_action: 'delete_account', p_user_id: userId, p_ticket_id: ticketId })
    if (can.error) return json({ error: 'forbidden' }, 403)
    if (can.data !== 'ok') return json({ status: 'refused', reason: can.data }, 409)
    const { data: u } = await admin.auth.admin.getUserById(userId!)
    if (!u?.user?.email || u.user.email.toLowerCase() !== confirmEmail.trim().toLowerCase()) {
      return json({ status: 'refused', reason: 'email_mismatch' }, 409)
    }
    let removed = 0
    for (const bucket of BUCKETS) {
      for (let round = 0; round < 40; round++) {
        const paths: string[] = []
        await listFiles(admin.storage, bucket, userId!, paths, 500)
        if (!paths.length) break
        for (let i = 0; i < paths.length; i += 100) {
          const { error } = await admin.storage.from(bucket).remove(paths.slice(i, i + 100))
          if (error) throw new Error(`remove ${bucket}: ${error.message}`)
        }
        removed += paths.length
      }
    }
    const del = await caller.rpc('admin_delete_account', { p_user_id: userId, p_ticket_id: ticketId, p_confirm_email: confirmEmail })
    if (del.error) return json({ status: 'refused', reason: del.error.message.toLowerCase(), files_removed: removed }, 409)
    return json({ status: 'done', files_removed: removed })
  }

  // El resto: la base autoriza y anota; acá se hace
  const auz = await caller.rpc('admin_support_authorize', { p_action: action, p_user_id: userId, p_ticket_id: ticketId })
  if (auz.error) return json({ error: 'forbidden' }, 403)
  const a = auz.data as { ok: boolean; reason?: string; email?: string; locale?: string; number?: number; user_id?: string }
  if (!a.ok) return json({ status: 'refused', reason: a.reason }, 409)

  if (action === 'identity_check') {
    const token = randomToken()
    const stored = await admin.rpc('mycen_support_store_identity_token', { p_ticket_id: ticketId, p_token_hash: await sha256Hex(token) })
    if (stored.error) throw new Error(`store token: ${stored.error.message}`)
    const mail = await sendMail(a.email!, 'identity', a.locale, `${site()}/soporte/confirmar?t=${token}`, a.number)
    return json({ status: mail ? 'failed' : 'done', mail: mail ?? 'sent' })
  }

  // Copia de los datos: la arma la base (service role), queda privada y el link firmado va al email de la cuenta
  if (action === 'export_account') {
    await purgeOldExports(admin.storage).catch(() => undefined)
    const data = await admin.rpc('mycen_support_account_export', { p_user_id: a.user_id })
    if (data.error) throw new Error(`export: ${data.error.message}`)
    const path = `${new Date().toISOString().slice(0, 10)}/${a.user_id}-${randomToken().slice(0, 16)}.json`
    const file = new Blob([JSON.stringify(data.data, null, 2)], { type: 'application/json' })
    const up = await admin.storage.from(EXPORT_BUCKET).upload(path, file, { contentType: 'application/json', upsert: false })
    if (up.error) throw new Error(`upload export: ${up.error.message}`)
    const signed = await admin.storage.from(EXPORT_BUCKET).createSignedUrl(path, EXPORT_DAYS * 86_400, { download: 'mycen-datos.json' })
    if (signed.error || !signed.data?.signedUrl) return json({ status: 'failed', reason: 'link_failed' }, 502)
    const mail = await sendRaw(a.email!, buildExportMail({ locale: a.locale, link: signed.data.signedUrl, number: a.number }))
    if (mail) await admin.storage.from(EXPORT_BUCKET).remove([path])
    return json({ status: mail ? 'failed' : 'done', mail: mail ?? 'sent', reason: mail ?? undefined })
  }

  if (action === 'login_link' || action === 'recovery') {
    const type = action === 'recovery' ? 'recovery' : 'magiclink'
    const { data, error } = await admin.auth.admin.generateLink({ type, email: a.email! })
    const hashed = data?.properties?.hashed_token
    if (error || !hashed) return json({ status: 'failed', reason: 'link_failed' }, 502)
    const link = `${site()}/auth/callback?token_hash=${encodeURIComponent(hashed)}&type=${type}`
    const mail = await sendMail(a.email!, action === 'recovery' ? 'recovery' : 'login', a.locale, link, a.number)
    return json({ status: mail ? 'failed' : 'done', mail: mail ?? 'sent' })
  }

  // ban / unban: el acceso queda cortado (o vuelve) sin tocar los datos
  const { error } = await admin.auth.admin.updateUserById(a.user_id!, { ban_duration: action === 'ban' ? '876000h' : 'none' })
  if (error) return json({ status: 'failed', reason: 'ban_failed' }, 502)
  return json({ status: 'done' })
}
