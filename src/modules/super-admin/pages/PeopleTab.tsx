import { useEffect, useId, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAdminT } from '@/i18n/app/admin'
import { useSupportT, type SupportKind, type SupportStatus } from '@/i18n/app/support'
import { useAdminFormat } from '../lib/adminFormat'
import { adminFunction, adminRpc, BTN, CARD, INPUT, MUTED, OK_COLOR, sendSuspensionNotice, TEXT, WARN_COLOR } from '../lib/adminRpc'
import { removeAccountFiles } from '@/lib/accountFiles'

// Reglas por las que se suspende (= profiles_suspension_rule_check, 20261216000001)
const RULES = ['spam', 'scam', 'impersonation', 'hate', 'violence', 'sexual', 'illegal', 'copyright', 'privacy', 'other'] as const

// Personas (auditoría del panel): buscar una cuenta por email, usuario o nombre y ver su ficha — Spaces, verificación,
// suspensión, denuncias, mensajes, suscriptores y cuántas cosas tiene en Life OS (nunca su contenido). Desde la ficha
// se suspende un Space o se verifica la cuenta con las RPC de siempre (quedan en "Actividad del equipo").
// La búsqueda y la cuenta abierta van en la URL (?q=, ?id=) para volver atrás sin perderlas.

interface AccountRow {
  user_id: string; email: string | null; created_at: string; last_sign_in_at: string | null
  display_name: string | null; username: string | null; suspended: boolean; verified: boolean
  spaces: number; has_business: boolean
}

interface SpaceRow {
  id: string; handle: string | null; display_name: string; status: string; is_primary: boolean
  published_at: string | null; suspended_at: string | null; suspension_reason: string | null
  open_reports: number; messages: number; subscribers: number
}

interface AccountDetail {
  user_id: string; email: string | null; created_at: string; last_sign_in_at: string | null
  is_admin: boolean; verified_at: string | null; has_business: boolean; verification_pending: boolean
  // Soporte, parte 2 (20261214000001): para atender sin entrar a Supabase
  email_confirmed_at?: string | null; banned_until?: string | null; providers?: string[]; mfa_factors?: number
  locale?: string | null; timezone?: string | null
  tickets?: { id: string; number: number; kind: SupportKind; status: SupportStatus; created_at: string }[]
  spaces: SpaceRow[]
  life: { tasks: number; captures: number; habits: number; transactions: number; last_activity: string | null }
}

export function PeopleTab() {
  const t = useAdminT()
  const p = t.people
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const openId = params.get('id')
  const [draft, setDraft] = useState(q)
  const [result, setResult] = useState<{ q: string; rows: AccountRow[]; failed: boolean } | null>(null)
  const inputId = useId()

  useEffect(() => {
    if (q.trim().length < 2) return
    let cancelled = false
    void Promise.resolve(adminRpc('admin_search_accounts', { p_query: q, p_limit: 50 })).then(({ data, error }) => {
      if (!cancelled) setResult({ q, rows: error ? [] : (data as AccountRow[] | null) ?? [], failed: !!error })
    })
    return () => { cancelled = true }
  }, [q])

  const search = (e: React.FormEvent) => {
    e.preventDefault()
    setParams(draft.trim() ? { q: draft.trim() } : {})
  }
  const open = (id: string | null) => setParams(prev => {
    const next = new URLSearchParams(prev)
    if (id) next.set('id', id); else next.delete('id')
    return next
  })

  if (openId) return <AccountView userId={openId} onBack={() => open(null)} />

  const tooShort = q.trim().length < 2
  const loading = !tooShort && (!result || result.q !== q)

  return (
    <div style={{ maxWidth: 900 }}>
      <h1 style={{ margin: '0 0 4px', fontSize: 24, fontWeight: 800, color: TEXT }}>{p.title}</h1>
      <p style={{ margin: '0 0 16px', fontSize: 13.5, color: MUTED }}>{p.intro}</p>
      <form role="search" onSubmit={search} style={{ display: 'flex', gap: 8, marginBottom: 18 }}>
        <label htmlFor={inputId} style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{p.search}</label>
        <input id={inputId} type="search" value={draft} onChange={e => setDraft(e.target.value)} placeholder={p.placeholder}
          style={INPUT} autoComplete="off" />
        <button type="submit" style={{ ...BTN, background: TEXT, color: '#0A0D12', border: 'none' }}>{p.search}</button>
      </form>

      {q && tooShort ? <p style={{ color: MUTED }}>{p.minChars}</p>
        : loading ? <p role="status" style={{ color: MUTED }}>{t.common.loading}</p>
          : result?.failed ? <p role="alert" style={{ color: WARN_COLOR }}>{p.loadFailed}</p>
            : result && result.rows.length === 0 ? <p style={{ color: MUTED }}>{p.noResults}</p>
              : result && (
                <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
                  {result.rows.map(r => (
                    <li key={r.user_id}>
                      <button type="button" onClick={() => open(r.user_id)}
                        style={{ ...CARD, width: '100%', textAlign: 'start', cursor: 'pointer', color: TEXT, display: 'block' }}>
                        <span style={{ display: 'block', fontWeight: 700, fontSize: 15 }}>
                          {r.display_name || r.email || r.user_id}
                          {r.username && <span style={{ color: MUTED, fontWeight: 500 }}> · /{r.username}</span>}
                        </span>
                        <span style={{ display: 'block', marginTop: 4, fontSize: 13, color: MUTED, overflowWrap: 'anywhere' }}>
                          {r.email} · {p.spaces(r.spaces)}
                        </span>
                        <Badges verified={r.verified} suspended={r.suspended} business={r.has_business} hasProfile={!!r.username} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
    </div>
  )
}

function Badges({ verified, suspended, business, hasProfile, admin }: { verified: boolean; suspended: boolean; business: boolean; hasProfile: boolean; admin?: boolean }) {
  const p = useAdminT().people
  const items = [
    verified && { text: p.verified, color: OK_COLOR },
    suspended && { text: p.suspended, color: WARN_COLOR },
    business && { text: p.business, color: MUTED },
    admin && { text: p.admin, color: '#93C5FD' },
    !hasProfile && { text: p.noProfile, color: MUTED },
  ].filter(Boolean) as { text: string; color: string }[]
  if (!items.length) return null
  return (
    <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
      {items.map(i => (
        <span key={i.text} style={{ fontSize: 12, fontWeight: 700, color: i.color, border: `1px solid ${i.color}55`, borderRadius: 999, padding: '2px 9px' }}>{i.text}</span>
      ))}
    </span>
  )
}

function AccountView({ userId, onBack }: { userId: string; onBack: () => void }) {
  const t = useAdminT()
  const p = t.people
  const so = useSupportT().order
  const { dateTime, number } = useAdminFormat()
  const [reload, setReload] = useState(0)
  const key = `${userId}#${reload}`
  const [state, setState] = useState<{ key: string; data: AccountDetail | null; failed: boolean; held: boolean } | null>(null)
  const [reasons, setReasons] = useState<Record<string, string>>({})
  const [rules, setRules] = useState<Record<string, string>>({})
  const [notice, setNotice] = useState<string | null>(null)
  const tsr = useSupportT().rules
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [purgeStep, setPurgeStep] = useState<'idle' | 'confirm' | 'done'>('idle')
  const [purged, setPurged] = useState(0)
  const [evidence, setEvidence] = useState<{ moved: number; failed: number; more: boolean } | null>(null)

  // Retención: los archivos pasan del link público al bucket privado de evidencia (no se borran)
  async function quarantineFiles(target: string) {
    setBusy(true); setError(null)
    try {
      const { data, error: e } = await adminFunction<{ moved: number; failed: number; more: boolean }>('quarantine-held-files', { user_id: target })
      if (e || !data) throw e ?? new Error('empty')
      setEvidence(prev => ({ moved: (prev?.moved ?? 0) + data.moved, failed: data.failed, more: data.more }))
    } catch {
      setError(t.common.actionFailed)
    } finally { setBusy(false) }
  }

  // Contenido denunciado: suspender oculta la página, pero las fotos y los PDF siguen en sus links públicos
  async function purgeFiles(target: string) {
    setBusy(true); setError(null)
    try {
      const n = await removeAccountFiles(target)
      await adminRpc('admin_log_media_purge', { p_user_id: target, p_files: n })
      setPurged(n); setPurgeStep('done')
    } catch {
      setError(t.common.actionFailed)
    } finally { setBusy(false) }
  }

  useEffect(() => {
    let cancelled = false
    // Retención legal (abuso infantil): sus archivos no se borran; sin la migración, se toma como sin retención
    void Promise.all([
      Promise.resolve(adminRpc('admin_account_detail', { p_user_id: userId })),
      Promise.resolve(adminRpc('admin_get_legal_hold', { p_user_id: userId })),
    ]).then(([{ data, error: e }, hold]) => {
      if (!cancelled) setState({ key, data: e ? null : data as AccountDetail | null, failed: !!e, held: !hold.error && !!hold.data })
    })
    return () => { cancelled = true }
  }, [userId, key])

  async function act(fn: string, args: Record<string, unknown>) {
    setBusy(true); setError(null)
    const { error: e } = await adminRpc(fn, args)
    setBusy(false)
    if (e) { setError(t.common.actionFailed); return false }
    setReload(n => n + 1)
    return true
  }

  // Suspender con la regla (obligatoria) y avisarle por mail a la persona (DSA art. 17)
  async function suspend(spaceId: string, label: string) {
    const rule = rules[spaceId]
    if (!rule || !window.confirm(so.confirmSuspend(label))) return
    const ok = await act('admin_set_suspension', { p_profile_id: spaceId, p_suspended: true, p_reason: reasons[spaceId]?.trim() || null, p_rule: rule })
    if (!ok) return
    const r = await sendSuspensionNotice(spaceId)
    setNotice(r === 'sent' ? tsr.noticeSent : r === 'csam' ? tsr.noticeCsam : tsr.noticeFailed)
  }

  const d = state?.key === key ? state.data : null
  const statusLabel = (s: string) => ({ published: p.statusPublished, draft: p.statusDraft, unpublished: p.statusUnpublished, archived: p.statusArchived } as Record<string, string>)[s] ?? s

  return (
    <div style={{ maxWidth: 900 }}>
      <button type="button" onClick={onBack} style={{ ...BTN, marginBottom: 16 }}>← {p.back}</button>
      {!state || state.key !== key ? <p role="status" style={{ color: MUTED }}>{t.common.loading}</p>
        : !d ? <p role="alert" style={{ color: WARN_COLOR }}>{p.loadFailed}</p>
          : (
            <>
              <h1 style={{ margin: '0 0 4px', fontSize: 22, fontWeight: 800, color: TEXT, overflowWrap: 'anywhere' }}>{d.spaces[0]?.display_name || d.email}</h1>
              <p style={{ margin: 0, color: MUTED, fontSize: 13.5, overflowWrap: 'anywhere' }}>
                {d.email} · {p.joined(dateTime(d.created_at))} · {d.last_sign_in_at ? p.lastSeen(dateTime(d.last_sign_in_at)) : p.never}
              </p>
              <Badges verified={!!d.verified_at} suspended={d.spaces.some(s => s.suspended_at)} business={d.has_business}
                hasProfile={d.spaces.length > 0} admin={d.is_admin} />
              {d.verification_pending && <p style={{ margin: '8px 0 0', color: '#FCD34D', fontSize: 13 }}>{p.verificationPending}</p>}
              <AccessInfo d={d} />
              <AccountNotes userId={d.user_id} />

              {error && <p role="alert" style={{ color: WARN_COLOR }}>{error}</p>}
              {notice && <p role="status" style={{ color: MUTED, fontSize: 13.5 }}>{notice}</p>}

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '14px 0 18px' }}>
                <button type="button" style={BTN} disabled={busy || d.spaces.length === 0}
                  onClick={() => { if (window.confirm(d.verified_at ? so.confirmUnverify : so.confirmVerify)) void act('admin_set_verified', { p_user_id: d.user_id, p_verified: !d.verified_at }) }}>
                  {d.verified_at ? p.unverify : p.verify}
                </button>
              </div>

              <h2 style={{ margin: '0 0 10px', fontSize: 16, color: TEXT }}>{p.spacesTitle}</h2>
              {d.spaces.length === 0 && <p style={{ color: MUTED }}>{p.noProfile}</p>}
              {d.spaces.map(s => (
                <section key={s.id} style={CARD} aria-label={s.handle ?? s.display_name}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                    <div>
                      <p style={{ margin: 0, fontWeight: 700, color: TEXT }}>{s.display_name || '—'}</p>
                      <p style={{ margin: '2px 0 0', fontSize: 13, color: MUTED }}>
                        {s.handle ? `/${s.handle}` : '—'} · {statusLabel(s.status)}
                      </p>
                    </div>
                    {s.handle && s.status === 'published' && (
                      <a href={`/${s.handle}`} target="_blank" rel="noopener noreferrer"
                        style={{ ...BTN, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>{p.openProfile}</a>
                    )}
                  </div>
                  <p style={{ margin: '10px 0 0', fontSize: 13, color: MUTED }}>
                    {p.reportsOpen(s.open_reports)} · {p.messages(s.messages)} · {p.subscribers(s.subscribers)}
                  </p>
                  {s.suspended_at ? (
                    <div style={{ marginTop: 10 }}>
                      <p style={{ margin: '0 0 8px', color: WARN_COLOR, fontSize: 13 }}>
                        {p.suspended} · {dateTime(s.suspended_at)}{s.suspension_reason ? ` · ${s.suspension_reason}` : ''}
                      </p>
                      <button type="button" style={BTN} disabled={busy}
                        onClick={() => { if (window.confirm(so.confirmUnsuspend(s.handle ? `/${s.handle}` : s.display_name))) void act('admin_set_suspension', { p_profile_id: s.id, p_suspended: false, p_reason: null }) }}>
                        {p.unsuspend}
                      </button>
                    </div>
                  ) : (
                    <div style={{ marginTop: 10, display: 'grid', gap: 8 }}>
                      <select style={INPUT} aria-label={tsr.label} value={rules[s.id] ?? ''}
                        onChange={e => setRules(r => ({ ...r, [s.id]: e.target.value }))}>
                        <option value="">{tsr.pick}</option>
                        {RULES.map(code => <option key={code} value={code}>{tsr.names[code]}</option>)}
                      </select>
                      <input style={INPUT} maxLength={300} aria-label={p.reasonLabel} placeholder={p.reasonLabel}
                        value={reasons[s.id] ?? ''} onChange={e => setReasons(r => ({ ...r, [s.id]: e.target.value }))} />
                      <div>
                        <button type="button" style={{ ...BTN, borderColor: `${WARN_COLOR}66`, color: WARN_COLOR }} disabled={busy || !rules[s.id]}
                          onClick={() => { void suspend(s.id, s.handle ? `/${s.handle}` : s.display_name) }}>
                          {p.suspend}
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              ))}

              {state.held ? (
                <section style={{ ...CARD, borderColor: `${WARN_COLOR}66` }} aria-labelledby="acc-hold" data-testid="legal-hold">
                  <h2 id="acc-hold" style={{ margin: '0 0 10px', fontSize: 16, color: TEXT }}>{p.legalHold}</h2>
                  <p style={{ margin: '0 0 12px', fontSize: 12.5, color: MUTED }}>{p.quarantineHelp}</p>
                  {evidence && (
                    <p role="status" style={{ margin: '0 0 12px', color: evidence.failed ? WARN_COLOR : OK_COLOR }}>
                      {p.quarantineDone(evidence.moved)}{evidence.failed ? ` · ${p.quarantineFailed(evidence.failed)}` : ''}
                    </p>
                  )}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {(!evidence || evidence.more || evidence.failed > 0) && (
                      <button type="button" style={{ ...BTN, borderColor: `${WARN_COLOR}66`, color: WARN_COLOR }} disabled={busy}
                        data-testid="quarantine-files" onClick={() => { void quarantineFiles(d.user_id) }}>
                        {evidence?.more ? p.quarantineMore : p.quarantine}
                      </button>
                    )}
                    <button type="button" style={BTN} disabled={busy}
                      onClick={() => { if (window.confirm(p.releaseConfirm)) void act('admin_release_legal_hold', { p_user_id: d.user_id }) }}>
                      {p.releaseHold}
                    </button>
                  </div>
                </section>
              ) : d.spaces.some(s => s.suspended_at) && (
                <section style={CARD} aria-labelledby="acc-purge">
                  <h2 id="acc-purge" style={{ margin: '0 0 4px', fontSize: 16, color: TEXT }}>{p.purgeFiles}</h2>
                  <p style={{ margin: '0 0 12px', fontSize: 12.5, color: MUTED }}>{p.purgeHelp}</p>
                  {purgeStep === 'done' ? <p role="status" style={{ margin: 0, color: OK_COLOR }}>{p.purgeDone(purged)}</p>
                    : purgeStep === 'confirm' ? (
                      <button type="button" style={{ ...BTN, borderColor: `${WARN_COLOR}66`, color: WARN_COLOR }} disabled={busy}
                        onClick={() => { void purgeFiles(d.user_id) }}>{p.purgeConfirm}</button>
                    ) : (
                      <button type="button" style={BTN} disabled={busy} onClick={() => setPurgeStep('confirm')}>{p.purgeFiles}</button>
                    )}
                </section>
              )}

              <section style={CARD} aria-labelledby="acc-life">
                <h2 id="acc-life" style={{ margin: '0 0 4px', fontSize: 16, color: TEXT }}>{p.lifeTitle}</h2>
                <p style={{ margin: '0 0 12px', fontSize: 12.5, color: MUTED }}>{p.privacyNote}</p>
                <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10 }}>
                  {([[p.tasks, d.life.tasks], [p.captures, d.life.captures], [p.habits, d.life.habits], [p.transactions, d.life.transactions]] as const).map(([label, n]) => (
                    <div key={label}>
                      <dt style={{ fontSize: 12.5, color: MUTED }}>{label}</dt>
                      <dd style={{ margin: 0, fontSize: 20, fontWeight: 800, color: TEXT }}>{number(n)}</dd>
                    </div>
                  ))}
                  <div>
                    <dt style={{ fontSize: 12.5, color: MUTED }}>{p.lastActivity}</dt>
                    <dd style={{ margin: 0, fontSize: 14, fontWeight: 700, color: TEXT }}>{d.life.last_activity ? dateTime(d.life.last_activity) : p.none}</dd>
                  </div>
                </dl>
              </section>
            </>
          )}
    </div>
  )
}

// Acceso y consultas de la cuenta (Soporte, parte 2): sólo lo necesario para atender, nunca secretos
function AccessInfo({ d }: { d: AccountDetail }) {
  const ts = useSupportT()
  const x = ts.access
  const { dateTime } = useAdminFormat()
  if (d.providers === undefined) return null
  const rows: [string, string][] = [
    [x.email, d.email_confirmed_at ? `${x.emailConfirmed} · ${dateTime(d.email_confirmed_at)}` : x.emailNotConfirmed],
    [x.providers, d.providers.length ? d.providers.join(', ') : '—'],
    [x.mfa, (d.mfa_factors ?? 0) > 0 ? x.on : x.off],
    [x.language, d.locale ?? '—'],
    [x.timezone, d.timezone ?? '—'],
  ]
  return (
    <section style={{ ...CARD, marginTop: 14 }} aria-labelledby="acc-access" data-testid="account-access">
      <h2 id="acc-access" style={{ margin: '0 0 8px', fontSize: 16, color: TEXT }}>{x.title}</h2>
      {d.banned_until && <p style={{ margin: '0 0 8px', color: WARN_COLOR, fontSize: 13.5, fontWeight: 700 }}>{x.banned}</p>}
      <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 10 }}>
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt style={{ fontSize: 12, color: MUTED }}>{label}</dt>
            <dd style={{ margin: 0, fontSize: 14, color: TEXT, overflowWrap: 'anywhere' }}>{value}</dd>
          </div>
        ))}
      </dl>
      <h3 style={{ margin: '12px 0 6px', fontSize: 14, color: TEXT }}>{x.tickets}</h3>
      {!d.tickets?.length ? <p style={{ margin: 0, color: MUTED, fontSize: 13.5 }}>{x.none}</p> : (
        <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 4 }}>
          {d.tickets.map(tk => (
            <li key={tk.id}>
              <Link to={`/super-admin/soporte?t=${tk.id}`} style={{ color: '#93C5FD', display: 'inline-block', minHeight: 44, padding: '10px 0' }}>
                #{tk.number} · {ts.kinds[tk.kind]} · {ts.status[tk.status]} · {dateTime(tk.created_at)}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

// Notas internas de la cuenta (Soporte, parte 3): sólo el equipo; cada nota queda en la Actividad
function AccountNotes({ userId }: { userId: string }) {
  const so = useSupportT().order
  const { dateTime } = useAdminFormat()
  const noteId = useId()
  const [notes, setNotes] = useState<{ key: string; list: { id: string; body: string; created_at: string; author_email: string | null }[] } | null>(null)
  const [reload, setReload] = useState(0)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const key = `${userId}#${reload}`

  useEffect(() => {
    let alive = true
    void Promise.resolve(adminRpc('admin_list_account_notes', { p_user_id: userId })).then(({ data }) => {
      if (alive) setNotes({ key, list: Array.isArray(data) ? data as never[] : [] })
    })
    return () => { alive = false }
  }, [userId, key])

  async function run(fn: string, args: Record<string, unknown>) {
    setBusy(true)
    const { error } = await adminRpc(fn, args)
    setBusy(false)
    if (!error) { setDraft(''); setReload(n => n + 1) }
  }

  const list = notes && notes.key === key ? notes.list : notes?.list ?? []
  return (
    <section style={{ ...CARD, marginTop: 14 }} aria-labelledby="acc-notes" data-testid="account-notes">
      <h2 id="acc-notes" style={{ margin: '0 0 4px', fontSize: 16, color: TEXT }}>{so.notesTitle}</h2>
      <p style={{ margin: '0 0 10px', color: MUTED, fontSize: 13 }}>{so.notesHint}</p>
      {list.length === 0 ? <p style={{ margin: '0 0 10px', color: MUTED, fontSize: 13.5 }}>{so.notesEmpty}</p> : (
        <ul style={{ listStyle: 'none', margin: '0 0 10px', padding: 0, display: 'grid', gap: 8 }}>
          {list.map(n => (
            <li key={n.id} style={{ padding: '10px 12px', borderRadius: 10, background: 'rgba(252,211,77,0.06)', border: '1px solid rgba(252,211,77,0.35)' }}>
              <p style={{ margin: 0, color: MUTED, fontSize: 12.5 }}>{n.author_email ?? '—'} · {dateTime(n.created_at)}</p>
              <p style={{ margin: '4px 0 0', color: TEXT, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{n.body}</p>
              <button type="button" style={{ ...BTN, marginTop: 6 }} disabled={busy}
                onClick={() => { void run('admin_delete_account_note', { p_note_id: n.id }) }}>{so.noteDelete}</button>
            </li>
          ))}
        </ul>
      )}
      <label htmlFor={noteId} style={{ display: 'block', color: MUTED, fontSize: 13, marginBottom: 4 }}>{so.noteLabel}</label>
      <textarea id={noteId} style={{ ...INPUT, minHeight: 70, resize: 'vertical' }} maxLength={2000} value={draft} onChange={e => setDraft(e.target.value)} />
      <button type="button" style={{ ...BTN, marginTop: 8 }} disabled={busy || !draft.trim()}
        onClick={() => { void run('admin_add_account_note', { p_user_id: userId, p_body: draft.trim() }) }}>{so.noteAdd}</button>
    </section>
  )
}
