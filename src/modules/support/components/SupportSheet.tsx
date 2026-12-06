import { useId, useState } from 'react'
import { Sheet, Field, PrimaryAction } from '@/design'
import { useSupportT, type SupportKind } from '@/i18n/app/support'
import { BODY_MAX, BODY_MIN, createTicket, supportContext } from '../lib/supportApi'

// Hoja "Escribir al equipo" (y "Pedir revisión" de un Space suspendido, con kind 'appeal'). La respuesta llega por
// mail al email de la cuenta y en "Tus consultas".

const USER_KINDS: SupportKind[] = ['question', 'account', 'bug', 'data_access', 'data_erasure', 'legal']

export interface SupportSheetProps {
  open: boolean
  onClose: () => void
  area: 'studio' | 'life'
  email?: string | null
  /** Revisión de una suspensión: el Space suspendido */
  appealProfileId?: string | null
  /** Suspendido por derechos de autor: la revisión es una contranotificación (nombre legal + declaración) */
  counterNotice?: boolean
  onSent?: () => void
}

export function SupportSheet({ open, onClose, area, email, appealProfileId, counterNotice, onSent }: SupportSheetProps) {
  const t = useSupportT()
  const selectId = useId()
  const appeal = !!appealProfileId
  const [kind, setKind] = useState<SupportKind>('question')
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState<number | null>(null)
  const counter = appeal && !!counterNotice
  const [legalName, setLegalName] = useState('')
  const [declared, setDeclared] = useState(false)

  function close() {
    onClose()
    // Al volver a abrir, empieza de cero
    setTimeout(() => { setBody(''); setError(null); setSent(null); setKind('question'); setLegalName(''); setDeclared(false) }, 0)
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const text = body.trim()
    if (text.length < BODY_MIN) { setError(t.sheet.errors.invalid); return }
    if (counter && (!legalName.trim() || !declared)) { setError(t.dsa.counterRequired); return }
    setBusy(true); setError(null)
    const context = counter ? { ...supportContext(area), counter_notice: 'yes', legal_name: legalName.trim().slice(0, 120) } : supportContext(area)
    const r = await createTicket(appeal ? 'appeal' : kind, text, context, appealProfileId)
    setBusy(false)
    if (r.status === 'ok') { setSent(r.number); onSent?.(); return }
    setError(t.sheet.errors[r.status])
  }

  return (
    <Sheet open={open} onClose={close} title={appeal ? t.sheet.appealTitle : t.sheet.title} closeLabel={t.sheet.close}>
      {sent !== null ? (
        <div style={{ display: 'grid', gap: 16 }} data-testid="support-sent">
          <p role="status" style={{ margin: 0 }}>{t.sheet.sent(sent)}</p>
          <PrimaryAction onClick={close}>{t.sheet.done}</PrimaryAction>
        </div>
      ) : (
        <form onSubmit={e => { void submit(e) }} style={{ display: 'grid', gap: 14 }} noValidate>
          {!appeal && (
            <div className="my-field">
              <label className="my-field-label" htmlFor={selectId}>{t.sheet.kindLabel}</label>
              <select id={selectId} className="my-field-input" value={kind} onChange={e => setKind(e.target.value as SupportKind)}>
                {USER_KINDS.map(k => <option key={k} value={k}>{t.kinds[k]}</option>)}
              </select>
            </div>
          )}
          <Field multiline label={t.sheet.bodyLabel} hint={appeal ? t.sheet.appealHint : t.sheet.bodyHint}
            rows={6} maxLength={BODY_MAX} value={body}
            onChange={e => setBody(e.target.value)} />
          {counter && (
            <>
              <p style={{ margin: 0, fontSize: 13.5, color: 'var(--my-muted)' }}>{t.dsa.counterHint}</p>
              <Field label={t.dsa.legalName} maxLength={120} autoComplete="name" value={legalName} onChange={e => setLegalName(e.target.value)} />
              <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 13.5, lineHeight: 1.45, cursor: 'pointer' }}>
                <input type="checkbox" checked={declared} onChange={e => setDeclared(e.target.checked)}
                  style={{ width: 20, height: 20, marginTop: 1, flex: 'none', accentColor: 'var(--my-accent)' }} />
                <span>{t.dsa.counterDeclaration}</span>
              </label>
            </>
          )}
          {email && <p style={{ margin: 0, fontSize: 13.5, color: 'var(--my-muted)', overflowWrap: 'anywhere' }}>{t.sheet.replyTo(email)}</p>}
          {error && <p role="alert" style={{ margin: 0, fontSize: 14, color: 'var(--my-danger)' }}>{error}</p>}
          <PrimaryAction type="submit" disabled={busy}>{busy ? t.sheet.sending : t.sheet.send}</PrimaryAction>
        </form>
      )}
    </Sheet>
  )
}
