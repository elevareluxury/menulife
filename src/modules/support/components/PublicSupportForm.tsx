import { useEffect, useId, useRef, useState } from 'react'
import { useSupportT, type SupportKind } from '@/i18n/app/support'
import { useAppLang } from '@/i18n/app/store'
import { publicRpc } from '@/lib/publicRpc'

// Formulario de /soporte para quien no puede entrar (perdió el celular de los dos pasos, no recibe el mail…). Sin
// Supabase (publicRpc). La base responde lo mismo exista o no la cuenta y descarta bots (trampa y < 3 s).

const KINDS: SupportKind[] = ['account', 'question', 'bug', 'data_access', 'data_erasure', 'legal']
const BODY_MIN = 10
const BODY_MAX = 4000

const label: React.CSSProperties = { display: 'block', fontWeight: 600, margin: '0 0 6px' }
const input: React.CSSProperties = {
  width: '100%', boxSizing: 'border-box', minHeight: 46, padding: '10px 12px', borderRadius: 10, fontSize: 16,
  fontFamily: 'inherit', color: '#F1F0E9', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(241,240,233,0.45)',
}
const hint: React.CSSProperties = { margin: '4px 0 0', fontSize: 13.5, color: '#C9C9BF' }

export default function PublicSupportForm() {
  const t = useSupportT()
  const lang = useAppLang(s => s.lang)
  const ids = { email: useId(), kind: useId(), body: useId(), trap: useId() }
  // Cuándo se abrió el formulario (la base descarta lo que llega en menos de 3 s)
  const started = useRef(0)
  useEffect(() => { started.current = Date.now() }, [])
  const [email, setEmail] = useState('')
  const [kind, setKind] = useState<SupportKind>('account')
  const [body, setBody] = useState('')
  const [trap, setTrap] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim()) || body.trim().length < BODY_MIN) { setError(t.form.errors.invalid); return }
    setBusy(true); setError(null)
    const { data, error: err } = await publicRpc<string>('submit_support_request', {
      p_email: email.trim(), p_kind: kind, p_body: body.trim(), p_locale: lang,
      p_trap: trap || null, p_elapsed_ms: Date.now() - started.current,
    })
    setBusy(false)
    if (!err && data === 'ok') { setSent(true); return }
    setError(data === 'invalid' ? t.form.errors.invalid : data === 'rate_limited' ? t.form.errors.rate_limited : t.form.errors.failed)
  }

  return (
    <section aria-labelledby="support-form-title" style={{ margin: '36px 0 0', padding: '18px 18px 20px', borderRadius: 14, background: 'rgba(255,255,255,0.04)' }}>
      <h2 id="support-form-title" style={{ fontSize: 18, margin: '0 0 6px' }}>{t.form.title}</h2>
      <p style={{ margin: '0 0 14px', color: '#C9C9BF' }}>{t.form.intro}</p>
      {sent ? (
        <p role="status" data-testid="support-form-sent" style={{ margin: 0, fontWeight: 600 }}>{t.form.sent}</p>
      ) : (
        <form onSubmit={e => { void submit(e) }} noValidate style={{ display: 'grid', gap: 14 }}>
          <div>
            <label htmlFor={ids.email} style={label}>{t.form.emailLabel}</label>
            <input id={ids.email} type="email" autoComplete="email" inputMode="email" maxLength={254} style={input}
              value={email} onChange={e => setEmail(e.target.value)} aria-describedby={`${ids.email}-hint`} />
            <p id={`${ids.email}-hint`} style={hint}>{t.form.emailHint}</p>
          </div>
          <div>
            <label htmlFor={ids.kind} style={label}>{t.sheet.kindLabel}</label>
            <select id={ids.kind} style={input} value={kind} onChange={e => setKind(e.target.value as SupportKind)}>
              {KINDS.map(k => <option key={k} value={k} style={{ color: '#111311' }}>{t.kinds[k]}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor={ids.body} style={label}>{t.sheet.bodyLabel}</label>
            <textarea id={ids.body} rows={6} maxLength={BODY_MAX} style={{ ...input, resize: 'vertical' }}
              value={body} onChange={e => setBody(e.target.value)} aria-describedby={`${ids.body}-hint`} />
            <p id={`${ids.body}-hint`} style={hint}>{t.sheet.bodyHint}</p>
          </div>
          {/* Trampa para bots: fuera de la vista y del teclado */}
          <div aria-hidden="true" style={{ position: 'absolute', insetInlineStart: -10000, width: 1, height: 1, overflow: 'hidden' }}>
            <label htmlFor={ids.trap}>{t.form.trap}</label>
            <input id={ids.trap} tabIndex={-1} autoComplete="off" value={trap} onChange={e => setTrap(e.target.value)} />
          </div>
          {error && <p role="alert" style={{ margin: 0, color: '#FCA5A5' }}>{error}</p>}
          <button type="submit" disabled={busy} style={{
            minHeight: 48, borderRadius: 12, border: 0, background: '#F1F0E9', color: '#111311', fontWeight: 700, fontSize: 16,
            fontFamily: 'inherit', cursor: 'pointer',
          }}>{busy ? t.sheet.sending : t.sheet.send}</button>
        </form>
      )}
    </section>
  )
}
