import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAdminT } from '@/i18n/app/admin'
import { useAdminFormat } from '../lib/adminFormat'
import { LoadMore } from '../components/LoadMore'
import { useSupportT } from '@/i18n/app/support'
import { sendReportOutcomes, sendSuspensionNotice } from '../lib/adminRpc'

// Moderación (Identity Fase 8): denuncias de perfiles y proyectos. Todo pasa por RPC que exigen
// ser super-admin (super_admins); la tabla de denuncias no se lee directo.

type Rpc = { rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }> }
const rpc = (fn: string, args?: Record<string, unknown>) => (supabase as unknown as Rpc).rpc(fn, args)

interface Report {
  id: string
  reason: string
  details: string | null
  status: 'open' | 'dismissed' | 'actioned'
  created_at: string
  resolution_note: string | null
  resolved_at: string | null
  /** Notice and action (20261217000001): datos que dejó quien denunció, para avisarle el resultado */
  contact_email?: string | null
  contact_name?: string | null
  good_faith?: boolean
  outcome_notified_at?: string | null
  project: { slug: string; title: string } | null
  profile: {
    /** handle: "ana" o "ana/estudio" (Space secundario) */
    id: string; username: string; handle?: string; display_name: string; status: string
    suspended_at: string | null; suspension_reason: string | null; open_reports: number
  }
}

interface Suspended { id: string; username: string; handle?: string; display_name: string; suspended_at: string; suspension_reason: string | null }


const TEXT = '#F5F7FA'
const MUTED = '#98A2B3'
const ACCENT = '#FF6B7A'
const CARD: React.CSSProperties = {
  background: '#0A0D12', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 16, padding: '18px 20px', marginBottom: 14,
}
const BTN: React.CSSProperties = {
  padding: '9px 16px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)',
  color: TEXT, fontSize: 13.5, fontWeight: 600, cursor: 'pointer', minHeight: 40,
}
const DANGER: React.CSSProperties = { ...BTN, background: ACCENT, border: 'none', color: '#fff' }
const INPUT: React.CSSProperties = {
  width: '100%', padding: '9px 12px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.1)',
  background: 'rgba(255,255,255,0.04)', color: TEXT, fontSize: 14, fontFamily: 'inherit', boxSizing: 'border-box',
}

export function ReportsTab() {
  const t = useAdminT()
  const { dateTime: fmt } = useAdminFormat()
  const tr = t.reports
  const ts = useSupportT()
  const reasonOf = (reason: string) => (tr.reasons as Record<string, string>)[reason] ?? ts.rules.names[reason] ?? reason
  const so = ts.order
  const dsa = ts.dsa
  const [filter, setFilter] = useState<'open' | 'resolved'>('open')
  const [reload, setReload] = useState(0)
  const key = `${filter}#${reload}`
  const [result, setResult] = useState<{ key: string; reports: Report[]; suspended: Suspended[]; failed: boolean } | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [notes, setNotes] = useState<Record<string, string>>({})
  // Después de "Abuso sexual infantil": los pasos que siguen (denunciar a la autoridad, no tocar el material)
  const [csamDone, setCsamDone] = useState(false)

  useEffect(() => {
    let cancelled = false
    Promise.all([rpc('admin_list_reports', { p_status: filter }), rpc('admin_list_suspended')]).then(([r, s]) => {
      if (cancelled) return
      const failed = !!(r.error || s.error)
      setResult({ key, failed, reports: failed ? [] : r.data as Report[], suspended: failed ? [] : s.data as Suspended[] })
    })
    return () => { cancelled = true }
  }, [filter, key])

  const current = result?.key === key ? result : null
  const reports = current ? current.reports : null
  const suspended = current?.suspended ?? []
  const error = current?.failed ? tr.loadFailed : actionError

  const act = useCallback(async (id: string, fn: string, args: Record<string, unknown>) => {
    setBusy(id); setActionError(null)
    const { error: e } = await rpc(fn, args)
    setBusy(null)
    if (e) { setActionError(t.common.actionFailed); return false }
    setReload(n => n + 1)
    return true
  }, [t])
  const tsr = ts.rules
  const [notice, setNotice] = useState<string | null>(null)
  const [outcome, setOutcome] = useState<string | null>(null)
  // Después de resolver: avisarle el resultado a quien denunció y dejó su email (DSA art. 16.5)
  const notifyReporters = useCallback(async (profileId: string) => {
    const r = await sendReportOutcomes(profileId)
    setOutcome(r === 'failed' ? dsa.outcomeFailed : r > 0 ? dsa.outcomeSent(r) : null)
    if (r !== 0) setReload(n => n + 1)
  }, [dsa])
  const dismiss = useCallback(async (r: Report) => {
    const ok = await act(r.id, 'admin_resolve_report', { p_report_id: r.id, p_action: 'dismiss', p_note: notes[r.id] ?? null })
    if (ok && r.contact_email) await notifyReporters(r.profile.id)
  }, [act, notes, notifyReporters])
  // Suspender desde una denuncia: la regla es su motivo; después se le avisa por mail a la persona
  const suspendFromReport = useCallback(async (r: Report) => {
    if (!window.confirm(so.confirmSuspend(`@${r.profile.handle ?? r.profile.username}`))) return
    const ok = await act(r.id, 'admin_resolve_report', { p_report_id: r.id, p_action: 'suspend', p_note: notes[r.id]?.trim() || null })
    if (!ok) return
    const sent = await sendSuspensionNotice(r.profile.id)
    setNotice(sent === 'sent' ? tsr.noticeSent : sent === 'csam' ? tsr.noticeCsam : tsr.noticeFailed)
    await notifyReporters(r.profile.id)
  }, [act, notes, so, tsr, notifyReporters])

  // Abuso sexual infantil: suspende la cuenta entera, cierra sus denuncias y retiene la evidencia (admin_csam_action)
  const csam = useCallback(async (r: Report) => {
    if (!window.confirm(tr.csamConfirm)) return
    setBusy(r.id); setActionError(null)
    const { error: e } = await rpc('admin_csam_action', { p_profile_id: r.profile.id, p_report_id: r.id })
    setBusy(null)
    if (e) { setActionError(tr.csamFailed); return }
    setCsamDone(true)
    setReload(n => n + 1)
  }, [tr])

  return (
    <div style={{ color: TEXT, maxWidth: 860 }}>
      <h1 style={{ fontSize: 24, fontWeight: 700, margin: '0 0 6px' }}>{tr.title}</h1>
      <p style={{ color: MUTED, margin: '0 0 18px', fontSize: 14 }}>
        {tr.intro}
      </p>

      <div role="group" aria-label={t.common.filter} style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        {(['open', 'resolved'] as const).map(f => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}
            style={{ ...BTN, ...(filter === f ? { background: `${ACCENT}22`, color: ACCENT, borderColor: `${ACCENT}55` } : {}) }}>
            {f === 'open' ? tr.open : tr.resolved}
          </button>
        ))}
      </div>

      {csamDone && (
        <section role="status" data-testid="csam-steps" style={{ ...CARD, borderColor: `${ACCENT}66` }}>
          <p style={{ margin: '0 0 8px', fontWeight: 700 }}>{tr.csamDone}</p>
          <h2 style={{ fontSize: 15, margin: '0 0 6px' }}>{tr.csamStepsTitle}</h2>
          <ol style={{ margin: 0, paddingInlineStart: 20, color: '#D0D5DD', fontSize: 14, display: 'grid', gap: 4 }}>
            {tr.csamSteps.map(step => <li key={step}>{step}</li>)}
          </ol>
        </section>
      )}
      {error && <p role="alert" style={{ color: ACCENT }}>{error}</p>}
      {notice && <p role="status" style={{ color: MUTED, fontSize: 13.5 }}>{notice}</p>}
      {outcome && <p role="status" data-testid="report-outcome" style={{ color: MUTED, fontSize: 13.5 }}>{outcome}</p>}
      {reports === null && <p role="status" style={{ color: MUTED }}>{t.common.loading}</p>}
      {reports?.length === 0 && !error && (
        <div style={CARD}><p style={{ margin: 0, color: MUTED }}>{filter === 'open' ? tr.noneOpen : tr.noneResolved}</p></div>
      )}

      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }} aria-label={tr.list}>
        {reports?.map(r => (
          <li key={r.id} style={CARD} aria-label={tr.reportOf(r.profile.display_name)}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <strong style={{ fontSize: 16 }}>{r.profile.display_name}</strong>{' '}
                <a href={`/${r.profile.handle ?? r.profile.username}`} target="_blank" rel="noopener noreferrer" style={{ color: MUTED }}>@{r.profile.handle ?? r.profile.username}</a>
                {r.project && (
                  <> · <a href={`/${r.profile.username}/projects/${r.project.slug}`} target="_blank" rel="noopener noreferrer" style={{ color: MUTED }}>
                    {tr.project(r.project.title)}</a></>
                )}
                {r.profile.suspended_at && <span style={{ marginInlineStart: 8, color: ACCENT, fontSize: 12, fontWeight: 700 }}>{tr.suspendedTag}</span>}
              </div>
              <span style={{ color: MUTED, fontSize: 13 }}>{fmt(r.created_at)}</span>
            </div>
            <p style={{ margin: '10px 0 4px', fontWeight: 600 }}>{reasonOf(r.reason)}</p>
            {r.details && <p style={{ margin: '0 0 6px', color: '#D0D5DD', whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{r.details}</p>}
            {r.contact_email && (
              <div style={{ margin: '0 0 8px', fontSize: 13, color: MUTED, overflowWrap: 'anywhere' }} data-testid="report-contact">
                <span>{dsa.reporter}: {r.contact_name ? `${r.contact_name} · ` : ''}<span dir="ltr">{r.contact_email}</span></span>
                {r.good_faith && <span> · {dsa.goodFaith}</span>}
                {r.status !== 'open' && (
                  <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 4 }}>
                    {r.outcome_notified_at ? dsa.notified(fmt(r.outcome_notified_at)) : dsa.notifyPending}
                    {!r.outcome_notified_at && (
                      <button type="button" style={BTN} disabled={busy !== null} onClick={() => { void notifyReporters(r.profile.id) }}>{dsa.sendOutcome}</button>
                    )}
                  </span>
                )}
              </div>
            )}
            <p style={{ margin: 0, color: MUTED, fontSize: 13 }}>
              {r.status === 'open'
                ? tr.openCount(r.profile.open_reports)
                : `${tr.status[r.status]}${r.resolved_at ? ` · ${fmt(r.resolved_at)}` : ''}${r.resolution_note ? ` · ${r.resolution_note}` : ''}`}
            </p>

            {r.status === 'open' && (
              <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <label style={{ fontSize: 13, color: MUTED }}>
                  {tr.noteLabel}
                  <input style={{ ...INPUT, marginTop: 6 }} value={notes[r.id] ?? ''} maxLength={300}
                    onChange={e => setNotes(n => ({ ...n, [r.id]: e.target.value }))} />
                </label>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" style={BTN} disabled={busy !== null}
                    onClick={() => { void dismiss(r) }}>
                    {tr.dismiss}
                  </button>
                  <button type="button" style={DANGER} disabled={busy !== null}
                    onClick={() => { void suspendFromReport(r) }}>
                    {tr.suspend}
                  </button>
                  <button type="button" style={{ ...BTN, borderColor: `${ACCENT}88`, color: ACCENT }} disabled={busy !== null}
                    onClick={() => { void csam(r) }}>
                    {tr.csamButton}
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      {reports && <LoadMore key={key} fn="admin_list_reports" args={{ p_status: filter }} items={reports} cursor={(x: Report) => x.created_at}
        onMore={more => setResult(prev => prev && prev.key === key ? { ...prev, reports: [...prev.reports, ...more] } : prev)} />}

      <MessageReports filter={filter} />

      <h2 style={{ fontSize: 18, margin: '28px 0 10px' }}>{tr.suspendedTitle}</h2>
      {suspended.length === 0
        ? <div style={CARD}><p style={{ margin: 0, color: MUTED }}>{tr.noneSuspended}</p></div>
        : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }} aria-label={tr.suspendedTitle}>
            {suspended.map(p => (
              <li key={p.id} style={{ ...CARD, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <div>
                  <strong>{p.display_name}</strong> <span style={{ color: MUTED }}>@{p.handle ?? p.username}</span>
                  <p style={{ margin: '4px 0 0', color: MUTED, fontSize: 13 }}>
                    {tr.since(fmt(p.suspended_at))}{p.suspension_reason ? ` · ${p.suspension_reason}` : ''}
                  </p>
                </div>
                <button type="button" style={BTN} disabled={busy !== null}
                  onClick={() => { if (window.confirm(so.confirmUnsuspend(`@${p.handle ?? p.username}`))) void act(p.id, 'admin_set_suspension', { p_profile_id: p.id, p_suspended: false }) }}>
                  {tr.lift}
                </button>
              </li>
            ))}
          </ul>
        )}
      <LoadMore key={`s:${key}`} fn="admin_list_suspended" args={{}} items={suspended} cursor={(x: Suspended) => x.suspended_at}
        onMore={more => setResult(prev => prev && prev.key === key ? { ...prev, suspended: [...prev.suspended, ...more] } : prev)} />
    </div>
  )
}

interface MessageReport {
  id: string
  reason: string
  status: 'open' | 'dismissed' | 'actioned'
  created_at: string
  sender_name: string
  sender_contact: string
  message: string
  resolution_note: string | null
  resolved_at: string | null
  profile: { id: string; handle: string | null; display_name: string }
}

/** Mensajes que la persona dueña reportó desde Studio → Mensajes (tiendas, App Store 1.2). Quien escribió ya quedó
 *  bloqueado en ese perfil; acá se marca como revisado o se descarta. */
function MessageReports({ filter }: { filter: 'open' | 'resolved' }) {
  const t = useAdminT()
  const { dateTime: fmt } = useAdminFormat()
  const tr = t.reports
  const reasonOf = (reason: string) => (tr.reasons as Record<string, string>)[reason] ?? reason
  const [reload, setReload] = useState(0)
  const key = `${filter}#${reload}`
  const [result, setResult] = useState<{ key: string; items: MessageReport[]; failed: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    rpc('admin_list_message_reports', { p_status: filter }).then(r => {
      if (!cancelled) setResult({ key, failed: !!r.error, items: r.error ? [] : r.data as MessageReport[] })
    })
    return () => { cancelled = true }
  }, [filter, key])

  const current = result?.key === key ? result : null
  const resolve = async (id: string, action: 'dismiss' | 'action') => {
    setBusy(true); setFailed(false)
    const { error } = await rpc('admin_resolve_message_report', { p_report_id: id, p_action: action })
    setBusy(false)
    if (error) { setFailed(true); return }
    setReload(n => n + 1)
  }

  return (
    <section aria-labelledby="message-reports-title">
      <h2 id="message-reports-title" style={{ fontSize: 18, margin: '28px 0 6px' }}>{tr.msgTitle}</h2>
      <p style={{ color: MUTED, margin: '0 0 12px', fontSize: 14 }}>{tr.msgIntro}</p>
      {(current?.failed || failed) && <p role="alert" style={{ color: ACCENT }}>{current?.failed ? tr.loadFailed : t.common.actionFailed}</p>}
      {!current && <p role="status" style={{ color: MUTED }}>{t.common.loading}</p>}
      {current && current.items.length === 0 && !current.failed && (
        <div style={CARD}><p style={{ margin: 0, color: MUTED }}>{tr.msgNone}</p></div>
      )}
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }} aria-label={tr.msgTitle}>
        {current?.items.map(r => (
          <li key={r.id} style={CARD}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <strong dir="auto">{tr.msgFrom}: {r.sender_name}</strong>{' '}
                <span style={{ color: MUTED }} dir="ltr">{r.sender_contact}</span>
                <div style={{ color: MUTED, fontSize: 13 }}>
                  {tr.msgTo}: {r.profile.handle
                    ? <a href={`/${r.profile.handle}`} target="_blank" rel="noopener noreferrer" style={{ color: MUTED }}>@{r.profile.handle}</a>
                    : r.profile.display_name}
                </div>
              </div>
              <span style={{ color: MUTED, fontSize: 13 }}>{fmt(r.created_at)}</span>
            </div>
            <p style={{ margin: '10px 0 4px', fontWeight: 600 }}>{reasonOf(r.reason)}</p>
            <p style={{ margin: '0 0 6px', color: '#D0D5DD', whiteSpace: 'pre-line', overflowWrap: 'anywhere' }} dir="auto">{r.message}</p>
            {r.status === 'open' ? (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                <button type="button" style={BTN} disabled={busy} onClick={() => { void resolve(r.id, 'dismiss') }}>{tr.dismiss}</button>
                <button type="button" style={BTN} disabled={busy} onClick={() => { void resolve(r.id, 'action') }}>{tr.msgReviewed}</button>
              </div>
            ) : (
              <p style={{ margin: 0, color: MUTED, fontSize: 13 }}>
                {`${tr.status[r.status]}${r.resolved_at ? ` · ${fmt(r.resolved_at)}` : ''}${r.resolution_note ? ` · ${r.resolution_note}` : ''}`}
              </p>
            )}
          </li>
        ))}
      </ul>
      {current && <LoadMore key={key} fn="admin_list_message_reports" args={{ p_status: filter }} items={current.items}
        cursor={(x: MessageReport) => x.created_at}
        onMore={more => setResult(prev => prev && prev.key === key ? { ...prev, items: [...prev.items, ...more] } : prev)} />}
    </section>
  )
}
