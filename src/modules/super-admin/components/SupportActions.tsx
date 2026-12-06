import { useEffect, useId, useState } from 'react'
import { useSupportT } from '@/i18n/app/support'
import { useAdminFormat } from '../lib/adminFormat'
import { adminFunction, adminRpc, BTN, CARD, INPUT, MUTED, OK_COLOR, TEXT, WARN_COLOR } from '../lib/adminRpc'

// Soporte, parte 2: acciones sobre la cuenta de una consulta. La base decide qué se puede (admin_ticket_support_state /
// admin_support_can) y la Edge Function admin-support lo hace. Sacar los dos pasos y borrar piden escribir el email de
// la cuenta; bloquear pide confirmar. Todo queda en la Actividad del equipo con el número de la consulta.

type Action = 'identity_check' | 'login_link' | 'recovery' | 'reset_mfa' | 'ban' | 'unban' | 'delete_account' | 'export_account'
interface SupportState {
  identity_verified_at: string | null
  identity_check_pending: boolean
  account: { user_id: string; email_confirmed: boolean; banned: boolean; mfa_factors: number; is_admin: boolean; legal_hold: boolean; has_business: boolean } | null
  can: Record<Action, string>
}

const DANGER: React.CSSProperties = { ...BTN, borderColor: `${WARN_COLOR}88`, color: WARN_COLOR }

/** Lee el cuerpo de una respuesta de error de la Edge Function (supabase-js lo deja en error.context) */
async function errorBody(error: unknown): Promise<Record<string, unknown> | null> {
  const ctx = (error as { context?: { json?: () => Promise<unknown> } } | null)?.context
  try { return ctx?.json ? (await ctx.json()) as Record<string, unknown> : null } catch { return null }
}

export function SupportActions({ ticketId, accountEmail, version, onChanged }: {
  ticketId: string
  accountEmail: string | null
  /** Cambia cuando cambia la consulta: vuelve a leer el estado */
  version: string
  onChanged: () => void
}) {
  const t = useSupportT()
  const a = t.actions
  const { dateTime } = useAdminFormat()
  const emailId = useId()
  const [state, setState] = useState<{ key: string; data: SupportState | null } | null>(null)
  const [confirming, setConfirming] = useState<Action | null>(null)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const key = `${ticketId}#${version}`

  useEffect(() => {
    let alive = true
    void Promise.resolve(adminRpc('admin_ticket_support_state', { p_ticket_id: ticketId })).then(({ data, error }) => {
      if (alive) setState({ key, data: error ? null : (data as SupportState | null) })
    })
    return () => { alive = false }
  }, [ticketId, key])

  const st = state && state.key === key ? state.data : null
  if (!st) return null
  const acc = st.account

  async function run(action: Action) {
    setBusy(true); setMessage(null)
    const { data, error } = await adminFunction<Record<string, unknown>>('admin-support', {
      action, ticket_id: ticketId, user_id: acc?.user_id ?? null, confirm_email: typed.trim(),
    })
    const body = (data ?? await errorBody(error)) as { status?: string; reason?: string; mail?: string; files_removed?: number } | null
    setBusy(false)
    if (body?.status === 'done') {
      const mailFailed = body.mail && body.mail !== 'sent'
      setMessage(mailFailed
        ? { ok: false, text: a.reasons[body.mail!] ?? a.reasons.failed }
        : { ok: true, text: action === 'delete_account' ? a.deleted(body.files_removed ?? 0) : action === 'export_account' ? a.exported : body.mail === 'sent' ? a.sentMail : a.done })
      setConfirming(null); setTyped('')
      onChanged()
      return
    }
    const reason = body?.reason ?? body?.mail ?? 'failed'
    setMessage({ ok: false, text: a.reasons[reason] ?? a.reasons.failed })
  }

  const needsEmail = confirming === 'reset_mfa' || confirming === 'delete_account'
  const warning = confirming === 'delete_account' ? a.deleteWarning : confirming === 'ban' ? a.banWarning : confirming === 'reset_mfa' ? a.mfaWarning
    : confirming === 'export_account' ? a.exportHint : null
  const label: Record<Action, string> = {
    identity_check: a.identityCheck, login_link: a.loginLink, recovery: a.recovery, reset_mfa: a.resetMfa,
    ban: a.ban, unban: a.unban, delete_account: a.deleteAccount, export_account: a.exportAccount,
  }
  const ok = (x: Action) => st.can[x] === 'ok'
  const buttons: { action: Action; danger?: boolean; confirm?: boolean }[] = [
    ...(ok('identity_check') ? [{ action: 'identity_check' as const }] : []),
    ...(ok('login_link') ? [{ action: 'login_link' as const }] : []),
    ...(ok('recovery') ? [{ action: 'recovery' as const }] : []),
    ...(ok('reset_mfa') && (acc?.mfa_factors ?? 0) > 0 ? [{ action: 'reset_mfa' as const, confirm: true }] : []),
    ...(ok('ban') && !acc?.banned ? [{ action: 'ban' as const, danger: true, confirm: true }] : []),
    ...(ok('unban') && acc?.banned ? [{ action: 'unban' as const }] : []),
    ...(ok('export_account') ? [{ action: 'export_account' as const, confirm: true }] : []),
    ...(ok('delete_account') ? [{ action: 'delete_account' as const, danger: true, confirm: true }] : []),
  ]
  // Por qué no aparecen las acciones fuertes (sin comprobar, retención, negocio, cuenta del equipo)
  const blocked = acc && st.can.delete_account !== 'ok' ? a.reasons[st.can.delete_account] : null

  return (
    <section style={CARD} aria-labelledby="support-actions-title" data-testid="support-actions">
      <h2 id="support-actions-title" style={{ margin: '0 0 4px', fontSize: 16, color: TEXT }}>{a.title}</h2>
      <p style={{ margin: '0 0 10px', color: MUTED, fontSize: 13 }}>{a.intro}</p>
      {st.identity_verified_at && <p style={{ margin: '0 0 8px', color: OK_COLOR, fontSize: 13.5 }}>{a.verifiedByMail(dateTime(st.identity_verified_at))}</p>}
      {st.identity_check_pending && <p style={{ margin: '0 0 8px', color: MUTED, fontSize: 13.5 }}>{a.pending}</p>}
      {blocked && <p style={{ margin: '0 0 8px', color: WARN_COLOR, fontSize: 13.5 }}>{blocked}</p>}

      {confirming ? (
        <div style={{ display: 'grid', gap: 8 }} role="group" aria-label={label[confirming]}>
          <p style={{ margin: 0, color: TEXT, fontWeight: 700 }}>{label[confirming]}</p>
          {warning && <p style={{ margin: 0, color: WARN_COLOR, fontSize: 13.5 }}>{warning}</p>}
          {needsEmail && accountEmail && (
            <>
              <label htmlFor={emailId} style={{ color: MUTED, fontSize: 13 }}>{a.typeEmail(accountEmail)}</label>
              <input id={emailId} type="email" style={INPUT} value={typed} autoComplete="off" onChange={e => setTyped(e.target.value)} aria-label={a.emailLabel} />
            </>
          )}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" style={DANGER} onClick={() => { void run(confirming) }}
              disabled={busy || (needsEmail && typed.trim().toLowerCase() !== (accountEmail ?? '').toLowerCase())}>
              {busy ? a.working : a.confirm}
            </button>
            <button type="button" style={BTN} disabled={busy} onClick={() => { setConfirming(null); setTyped('') }}>{a.cancel}</button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {buttons.map(b => (
            <button key={b.action} type="button" style={b.danger ? DANGER : BTN} disabled={busy}
              onClick={() => { setMessage(null); if (b.confirm) { setConfirming(b.action); setTyped('') } else void run(b.action) }}>
              {busy ? a.working : label[b.action]}
            </button>
          ))}
        </div>
      )}
      {ok('login_link') && !confirming && <p style={{ margin: '8px 0 0', color: MUTED, fontSize: 12.5 }}>{a.loginHint}</p>}
      <p role="status" style={{ margin: '8px 0 0', fontSize: 13.5, color: message?.ok ? OK_COLOR : WARN_COLOR }}>{message?.text ?? ''}</p>
    </section>
  )
}
