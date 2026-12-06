import { useEffect, useId, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { reportProfile, type ReportResult } from '../lib/profileApi'
import { REPORT_REASONS, ui, type ReportReason } from '../lib/profileI18n'
import { NOTICE_REASONS, reportNotice, type NoticeReason } from '../lib/reportNoticeI18n'
import type { ProfileLang } from '../lib/profileTypes'

/** Diálogo de "Denunciar" (chunk propio: baja recién al tocar el botón) */
export default function ReportDialog({ username, projectSlug, lang, onClose }: {
  username: string; projectSlug?: string; lang: ProfileLang; onClose: () => void
}) {
  const t = ui(lang)
  const n = reportNotice(lang)
  const titleId = useId()
  const hintId = useId()
  const [reason, setReason] = useState<ReportReason | NoticeReason | null>(null)
  const [details, setDetails] = useState('')
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [goodFaith, setGoodFaith] = useState(false)
  const [missing, setMissing] = useState<string | null>(null)
  const copyright = reason === 'copyright'
  const reasons: (ReportReason | NoticeReason)[] = [...REPORT_REASONS.filter(r => r !== 'other'), ...NOTICE_REASONS, 'other']
  const label = (r: ReportReason | NoticeReason) => (r === 'copyright' || r === 'privacy' ? n[r] : t.reportReasons[r])
  const [state, setState] = useState<'idle' | 'sending' | ReportResult | 'error'>('idle')
  const first = useRef<HTMLInputElement>(null)

  useEffect(() => {
    first.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  async function send() {
    if (!reason) return
    const mail = email.trim()
    const mailOk = !mail || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)
    if (copyright && (!mail || !mailOk || !name.trim() || !goodFaith || details.trim().length < 20)) { setMissing(n.copyrightMissing); return }
    if (!mailOk) { setMissing(n.invalidEmail); return }
    setMissing(null)
    setState('sending')
    try {
      setState(await reportProfile(username, reason, details.trim(), projectSlug,
        { email: mail, name: copyright ? name : undefined, goodFaith: copyright && goodFaith, locale: lang }))
    } catch {
      setState('error')
    }
  }

  const done = state === 'ok' || state === 'duplicate' || state === 'own_profile' || state === 'not_found'
  const message = state === 'ok' || state === 'own_profile' || state === 'not_found' ? t.reportThanks
    : state === 'duplicate' ? t.reportDuplicate
      : state === 'rate_limited' ? t.reportLimit
        : state === 'error' || state === 'invalid' ? t.reportError : null

  return (
    <div className="mp-dialog-wrap" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="mp-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="mp-dialog-head">
          <h2 id={titleId}>{projectSlug ? t.reportProjectTitle : t.reportTitle}</h2>
          <button type="button" className="mp-icon-btn" onClick={onClose} aria-label={t.close}><X size={18} /></button>
        </div>
        {done ? (
          <>
            <p role="status">{message}</p>
            <button type="button" className="mp-primary" onClick={onClose}>{t.close}</button>
          </>
        ) : (
          <>
            <p className="mp-dialog-intro">
              {t.reportIntro}{' '}
              <a href="/terminos#reglas" target="_blank" rel="noopener noreferrer">{t.rules}</a>
            </p>
            <fieldset className="mp-report-reasons">
              <legend>{t.reportReason}</legend>
              {reasons.map((r, i) => (
                <label key={r}>
                  <input ref={i === 0 ? first : undefined} type="radio" name="report-reason" value={r}
                    checked={reason === r} onChange={() => setReason(r)} />
                  {label(r)}
                </label>
              ))}
            </fieldset>
            {copyright && <p className="mp-dialog-intro">{n.copyrightIntro}</p>}
            <label className="mp-report-details">
              {copyright ? n.detailsCopyright : t.reportDetails}
              <textarea rows={3} maxLength={1000} value={details} onChange={e => setDetails(e.target.value)} />
            </label>
            {copyright && (
              <label className="mp-report-details">
                {n.nameLabel}
                <input type="text" maxLength={120} autoComplete="name" value={name} onChange={e => setName(e.target.value)} />
              </label>
            )}
            <label className="mp-report-details">
              {copyright ? n.emailRequired : n.emailLabel}
              <input type="email" maxLength={254} autoComplete="email" inputMode="email" value={email} aria-describedby={hintId}
                onChange={e => setEmail(e.target.value)} />
            </label>
            <p id={hintId} className="mp-report-hint">{n.emailHint}</p>
            {copyright && (
              <label className="mp-report-check">
                <input type="checkbox" checked={goodFaith} onChange={e => setGoodFaith(e.target.checked)} />
                <span>{n.goodFaith}</span>
              </label>
            )}
            {(missing ?? message) && <p className="mp-report-error" role="alert">{missing ?? message}</p>}
            <div className="mp-dialog-actions">
              <button type="button" className="mp-btn-ghost" onClick={onClose}>{t.cancel}</button>
              <button type="button" className="mp-primary" disabled={!reason || state === 'sending'} onClick={send}>
                {state === 'sending' ? t.reportSending : t.reportSend}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
