import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAdminT } from '@/i18n/app/admin'
import { useSupportT, type SupportKind, type SupportStatus } from '@/i18n/app/support'
import { useAdminFormat } from '../lib/adminFormat'
import { adminFunction, adminRpc, BTN, CARD, INPUT, MUTED, OK_COLOR, TEXT, WARN_COLOR } from '../lib/adminRpc'
import { SupportActions } from '../components/SupportActions'
import { MacroPicker } from '../components/MacroPicker'
import { watchSignals } from '@/modules/support/lib/supportChat'
import { FEATURES } from '@/lib/features'

// Soporte (auditoría del panel, PR 1): bandeja de consultas que llegan desde la app (Ajustes → Ayuda), desde /soporte
// y los pedidos de revisión de una suspensión. La respuesta se guarda (admin_reply_ticket) y la manda por mail la Edge
// Function support-mail; la persona también la ve en la app. Las notas internas nunca salen. Todo queda en la bitácora.

type Filter = 'open' | 'mine' | 'overdue' | 'waiting' | 'resolved' | 'all'
const FILTERS: Filter[] = ['open', 'mine', 'overdue', 'waiting', 'resolved', 'all']
const STATUSES: SupportStatus[] = ['new', 'open', 'waiting_user', 'resolved', 'closed']

interface ListItem {
  id: string; number: number; kind: SupportKind; status: SupportStatus; priority: 'normal' | 'urgent'; locale: string
  email: string; verified: boolean; has_account: boolean; assignee_email: string | null
  created_at: string; due_at: string; overdue: boolean; messages: number; preview: string | null
}
interface Message {
  id: string; author: 'user' | 'team' | 'note'; body: string; created_at: string
  email_status: 'pending' | 'sent' | 'failed' | 'skipped' | null; email_error: string | null; author_email: string | null
}
interface Detail {
  id: string; number: number; kind: SupportKind; status: SupportStatus; priority: 'normal' | 'urgent'; locale: string
  email: string; verified: boolean; context: Record<string, string>; due_at: string; overdue: boolean
  created_at: string; assignee: string | null; assignee_email: string | null
  profile: { id: string; handle: string | null; display_name: string; suspended_at: string | null; suspension_reason: string | null } | null
  account: {
    user_id: string; email: string; created_at: string; email_confirmed: boolean; last_sign_in_at: string | null
    username: string | null; display_name: string | null; suspended: boolean; tickets: number
  } | null
  account_matched_by_email: boolean
  messages: Message[]
}

const pill = (color: string): React.CSSProperties => ({
  display: 'inline-block', padding: '2px 8px', borderRadius: 999, fontSize: 12, fontWeight: 700, border: `1px solid ${color}`, color,
})
const ACTIVE: React.CSSProperties = { background: TEXT, color: '#0A0D12' }

function useLangName() {
  const { locale } = useAdminFormat()
  return useMemo(() => {
    let names: Intl.DisplayNames | null = null
    try { names = new Intl.DisplayNames([locale], { type: 'language' }) } catch { names = null }
    return (code: string) => names?.of(code) ?? code
  }, [locale])
}

function TicketList({ onOpen, live }: { onOpen: (id: string) => void; live: number }) {
  const ta = useAdminT()
  const t = useSupportT()
  const s = t.admin
  const { since, dateTime } = useAdminFormat()
  const langName = useLangName()
  const [filter, setFilter] = useState<Filter>('open')
  const [query, setQuery] = useState('')
  const [q, setQ] = useState('')
  const key = `${filter}#${q}`
  const [result, setResult] = useState<{ key: string; items: ListItem[]; cursor: number | null; failed: boolean } | null>(null)
  // Chat en vivo (20261218000001): las consultas con mensajes sin leer llevan un punto; se vuelve a pedir con cada señal
  const [unread, setUnread] = useState<Set<string>>(new Set())
  useEffect(() => {
    if (!FEATURES.supportChat) return
    let alive = true
    void Promise.resolve(adminRpc('admin_support_unread')).then(({ data }) => {
      if (alive && Array.isArray(data)) setUnread(new Set(data as string[]))
    })
    return () => { alive = false }
  }, [live])
  const [loadingMore, setLoadingMore] = useState(false)

  const fetchPage = useCallback(async (after: number | null) => {
    const { data, error } = await adminRpc('admin_list_tickets', { p_filter: filter, p_q: q || null, p_cursor: after, p_limit: 50 })
    if (error || !data) return null
    return data as { items: ListItem[]; next_cursor: number | null }
  }, [filter, q])

  useEffect(() => {
    let alive = true
    void fetchPage(null).then(r => {
      // Una actualización en vivo no borra la lista si falla
      if (alive) setResult(prev => !r && prev && prev.key === key ? prev : { key, items: r?.items ?? [], cursor: r?.next_cursor ?? null, failed: !r })
    })
    return () => { alive = false }
  }, [fetchPage, key, live])

  async function more() {
    if (!result || result.cursor === null) return
    setLoadingMore(true)
    const r = await fetchPage(result.cursor)
    setLoadingMore(false)
    if (r) setResult(prev => prev && prev.key === key ? { ...prev, items: [...prev.items, ...r.items], cursor: r.next_cursor } : prev)
  }

  const state = !result || result.key !== key ? 'loading' : result.failed ? 'failed' : 'ready'
  const items = state === 'ready' && result ? result.items : []
  const cursor = state === 'ready' && result ? result.cursor : null

  return (
    <>
      <div role="radiogroup" aria-label={ta.common.filter} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        {FILTERS.map(f => (
          <button key={f} type="button" role="radio" aria-checked={filter === f} onClick={() => setFilter(f)}
            style={{ ...BTN, ...(filter === f ? ACTIVE : {}) }}>{s.filters[f]}</button>
        ))}
      </div>
      <form role="search" onSubmit={e => { e.preventDefault(); setQ(query.trim()) }} style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <input type="search" style={INPUT} aria-label={s.search} placeholder={s.search} value={query} maxLength={120}
          onChange={e => setQuery(e.target.value)} />
        <button type="submit" style={BTN}>{s.find}</button>
      </form>
      {state === 'loading' ? <p role="status" style={{ color: MUTED }}>{s.loading}</p>
        : state === 'failed' ? <p role="alert" style={{ color: WARN_COLOR }}>{s.loadFailed}</p>
          : items.length === 0 ? <p style={{ color: MUTED }}>{s.empty}</p>
            : (
              <ul style={{ listStyle: 'none', margin: 0, padding: 0 }} data-testid="support-list">
                {items.map(it => (
                  <li key={it.id} style={{ ...CARD, padding: 0 }}>
                    <button type="button" onClick={() => onOpen(it.id)} style={{
                      display: 'block', width: '100%', textAlign: 'start', background: 'none', border: 0, color: TEXT,
                      padding: '14px 16px', cursor: 'pointer', fontFamily: 'inherit', minHeight: 44,
                    }}>
                      <span style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 10px', alignItems: 'center' }}>
                        {unread.has(it.id) && <span role="img" aria-label={t.chat.unreadMark} data-testid="support-unread-dot"
                          style={{ width: 10, height: 10, borderRadius: 999, background: '#60A5FA', flex: 'none' }} />}
                        <strong>#{it.number}</strong>
                        <span>{t.kinds[it.kind]}</span>
                        <span style={{ color: MUTED, fontSize: 13 }}>{t.status[it.status]}</span>
                        {it.priority === 'urgent' && <span style={pill(WARN_COLOR)}>{s.urgent}</span>}
                        {it.overdue && <span style={pill(WARN_COLOR)}>{s.overdue}</span>}
                        {!it.verified && <span style={pill(MUTED)}>?</span>}
                      </span>
                      <span style={{ display: 'block', color: MUTED, fontSize: 13, marginTop: 4, overflowWrap: 'anywhere' }}>
                        {it.email} · {langName(it.locale)} · {since(it.created_at)}
                        {!it.overdue && (it.status === 'new' || it.status === 'open') && <> · {s.due(dateTime(it.due_at))}</>}
                        {' · '}{it.assignee_email ?? s.unassigned} · {s.count(it.messages)}
                      </span>
                      {it.preview && (
                        <span style={{ display: 'block', marginTop: 6, fontSize: 14, overflowWrap: 'anywhere', unicodeBidi: 'plaintext' }}>{it.preview}</span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
      {state === 'ready' && cursor !== null && (
        <button type="button" style={BTN} disabled={loadingMore} onClick={() => { void more() }}>{loadingMore ? s.loading : s.more}</button>
      )}
    </>
  )
}

function TicketDetail({ id, onBack, live }: { id: string; onBack: () => void; live: number }) {
  const t = useSupportT()
  const s = t.admin
  const { dateTime } = useAdminFormat()
  const langName = useLangName()
  const [detail, setDetail] = useState<Detail | null | undefined>(undefined)
  const [team, setTeam] = useState<{ user_id: string; email: string }[]>([])
  const [reply, setReply] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Volver a leer la ficha: cada cambio suma uno y el efecto la pide de nuevo; quien espera, espera la promesa
  const [reload, setReload] = useState(0)
  const waiters = useRef<(() => void)[]>([])
  const load = useCallback(() => new Promise<void>(resolve => { waiters.current.push(resolve); setReload(n => n + 1) }), [])
  useEffect(() => {
    let alive = true
    void Promise.resolve(adminRpc('admin_ticket_detail', { p_ticket_id: id })).then(({ data, error: err }) => {
      if (!alive) return
      setDetail(prev => err && prev ? prev : err ? null : (data as Detail | null))
      const done = waiters.current.splice(0)
      done.forEach(f => f())
      // Abierta = leída por el equipo (la persona ve "Visto")
      if (!err && FEATURES.supportChat) void Promise.resolve(adminRpc('admin_mark_ticket_read', { p_ticket_id: id }))
    })
    return () => { alive = false }
  }, [id, reload, live])
  useEffect(() => {
    void Promise.resolve(adminRpc('admin_support_team')).then(({ data }) => {
      if (Array.isArray(data)) setTeam(data as { user_id: string; email: string }[])
    })
  }, [])

  async function run(fn: () => PromiseLike<{ error: unknown }>) {
    setBusy(true); setError(null)
    const { error: err } = await fn()
    setBusy(false)
    if (err) { setError(s.saveFailed); return false }
    await load()
    return true
  }

  async function mail(messageId: string) {
    await adminFunction('support-mail', { message_id: messageId })
    await load()
  }

  async function sendReply(status: 'waiting_user' | 'resolved') {
    const body = reply.trim()
    if (!body) return
    setBusy(true); setError(null)
    const { data, error: err } = await adminRpc('admin_reply_ticket', { p_ticket_id: id, p_body: body, p_status: status })
    if (err || typeof data !== 'string') { setBusy(false); setError(s.saveFailed); return }
    setReply('')
    await load()
    await mail(data)
    setBusy(false)
  }

  if (detail === undefined) return <p role="status" style={{ color: MUTED }}>{s.loading}</p>
  if (detail === null) return (
    <>
      <button type="button" style={BTN} onClick={onBack}>{s.back}</button>
      <p role="alert" style={{ color: WARN_COLOR }}>{s.loadFailed}</p>
    </>
  )

  const update = (args: Record<string, unknown>) => run(() => adminRpc('admin_update_ticket', { p_ticket_id: id, ...args }))
  const acc = detail.account
  return (
    <div data-testid="support-detail">
      <button type="button" style={{ ...BTN, marginBottom: 14 }} onClick={onBack}>{s.back}</button>
      <section style={CARD} aria-labelledby="ticket-title">
        <h2 id="ticket-title" style={{ margin: 0, fontSize: 20, color: TEXT }}>#{detail.number} · {t.kinds[detail.kind]}</h2>
        <p style={{ margin: '4px 0 0', color: MUTED, fontSize: 13.5, overflowWrap: 'anywhere' }}>
          {detail.email} · {langName(detail.locale)} · {dateTime(detail.created_at)}
          {(detail.status === 'new' || detail.status === 'open') && <> · {detail.overdue ? s.overdue : s.due(dateTime(detail.due_at))}</>}
        </p>
        <p style={{ margin: '10px 0 0', color: detail.verified ? OK_COLOR : WARN_COLOR, fontSize: 14 }}>
          {detail.verified ? s.verified : s.unverified}
        </p>
        {detail.profile && (
          <p style={{ margin: '8px 0 0', color: TEXT, fontSize: 14 }}>
            {detail.profile.handle ? s.appealOf(detail.profile.handle) : detail.profile.display_name}
            {detail.profile.suspension_reason && <><br /><span style={{ color: MUTED }}>{s.reason(detail.profile.suspension_reason)}</span></>}
          </p>
        )}
        {detail.context?.counter_notice === 'yes' && (
          <p style={{ margin: '8px 0 0', color: '#FCD34D', fontSize: 14, fontWeight: 700 }} data-testid="counter-notice">
            {t.dsa.counterNotice} · {t.dsa.signedBy(detail.context.legal_name ?? '')}
          </p>
        )}
        {Object.keys(detail.context ?? {}).length > 0 && (
          <p style={{ margin: '8px 0 0', color: MUTED, fontSize: 12.5, overflowWrap: 'anywhere' }}>
            {s.context}: {Object.entries(detail.context).map(([k, v]) => `${k}=${v}`).join(' · ')}
          </p>
        )}

        <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', marginTop: 14 }}>
          <label style={{ color: MUTED, fontSize: 13 }}>{s.statusLabel}
            <select style={{ ...INPUT, marginTop: 4 }} value={detail.status} disabled={busy}
              onChange={e => { void update({ p_status: e.target.value }) }}>
              {STATUSES.map(st => <option key={st} value={st}>{t.status[st]}</option>)}
            </select>
          </label>
          <label style={{ color: MUTED, fontSize: 13 }}>{s.priorityLabel}
            <select style={{ ...INPUT, marginTop: 4 }} value={detail.priority} disabled={busy}
              onChange={e => { void update({ p_priority: e.target.value }) }}>
              <option value="normal">{s.priority.normal}</option>
              <option value="urgent">{s.priority.urgent}</option>
            </select>
          </label>
          <label style={{ color: MUTED, fontSize: 13 }}>{s.assignee}
            <select style={{ ...INPUT, marginTop: 4 }} value={detail.assignee ?? ''} disabled={busy}
              onChange={e => { void update(e.target.value ? { p_assignee: e.target.value } : { p_unassign: true }) }}>
              <option value="">{s.unassigned}</option>
              {team.map(m => <option key={m.user_id} value={m.user_id}>{m.email}</option>)}
            </select>
          </label>
        </div>
      </section>

      <section style={CARD} aria-label={s.account}>
        {acc ? (
          <>
            <p style={{ margin: 0, color: TEXT, fontWeight: 700 }}>{s.account}: {acc.display_name ?? acc.email}{acc.username && <> · /{acc.username}</>}</p>
            {detail.account_matched_by_email && <p style={{ margin: '6px 0 0', color: WARN_COLOR, fontSize: 13.5 }}>{s.matched}</p>}
            <p style={{ margin: '6px 0 0', color: MUTED, fontSize: 13.5, overflowWrap: 'anywhere' }}>
              {acc.email} · {acc.email_confirmed ? s.emailConfirmed : s.emailNotConfirmed} · {s.tickets(acc.tickets)}
              {acc.suspended && <> · {s.suspended}</>}
            </p>
            <Link to={`/super-admin/personas?id=${acc.user_id}`} style={{ ...BTN, display: 'inline-flex', alignItems: 'center', marginTop: 10, textDecoration: 'none' }}>
              {s.openPerson}
            </Link>
          </>
        ) : <p style={{ margin: 0, color: MUTED }}>{s.noAccount}</p>}
      </section>

      {/* Parte 2: acciones sobre la cuenta (la base decide qué se puede; la Edge Function admin-support lo hace) */}
      <SupportActions ticketId={id} accountEmail={acc?.email ?? null} version={`${reload}:${detail.verified}`}
        onChanged={() => { void load() }} />

      <ol style={{ listStyle: 'none', margin: 0, padding: 0 }} aria-label={t.card.mine}>
        {detail.messages.map(m => (
          <li key={m.id} style={{
            ...CARD,
            ...(m.author === 'note' ? { borderColor: 'rgba(252,211,77,0.45)', background: 'rgba(252,211,77,0.06)' } : {}),
            ...(m.author === 'team' ? { borderColor: 'rgba(147,197,253,0.35)' } : {}),
          }}>
            <p style={{ margin: 0, color: MUTED, fontSize: 12.5 }}>
              {s.authors[m.author]}{m.author_email && <> · {m.author_email}</>} · {dateTime(m.created_at)}
              {m.author === 'team' && m.email_status && <> · <span style={{ color: m.email_status === 'sent' ? OK_COLOR : m.email_status === 'failed' ? WARN_COLOR : MUTED }}>
                {m.email_status === 'skipped' ? t.chat.mailSkipped : s.mail[m.email_status]}{m.email_error && ` (${m.email_error})`}</span></>}
            </p>
            <p style={{ margin: '6px 0 0', color: TEXT, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', unicodeBidi: 'plaintext' }}>{m.body}</p>
            {m.author === 'team' && (m.email_status === 'failed' || m.email_status === 'pending') && (
              <button type="button" style={{ ...BTN, marginTop: 8 }} disabled={busy} onClick={() => { void mail(m.id) }}>{s.retry}</button>
            )}
          </li>
        ))}
      </ol>

      {error && <p role="alert" style={{ color: WARN_COLOR }}>{error}</p>}

      <section style={CARD} aria-labelledby="reply-label">
        <label id="reply-label" htmlFor="support-reply" style={{ color: TEXT, fontWeight: 700 }}>{s.replyLabel}</label>
        <p style={{ margin: '4px 0 8px', color: MUTED, fontSize: 13 }}>{s.replyHint(detail.email, langName(detail.locale))}</p>
        <MacroPicker locale={detail.locale} onPick={setReply} />
        <textarea id="support-reply" style={{ ...INPUT, minHeight: 140, resize: 'vertical' }} maxLength={8000}
          value={reply} onChange={e => setReply(e.target.value)} lang={detail.locale} />
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
          <button type="button" style={{ ...BTN, background: TEXT, color: '#0A0D12' }} disabled={busy || !reply.trim()}
            onClick={() => { void sendReply('waiting_user') }}>{s.sendReply}</button>
          <button type="button" style={BTN} disabled={busy || !reply.trim()}
            onClick={() => { void sendReply('resolved') }}>{s.sendResolve}</button>
        </div>
      </section>

      <section style={CARD} aria-labelledby="note-label">
        <label id="note-label" htmlFor="support-note" style={{ color: TEXT, fontWeight: 700 }}>{s.noteLabel}</label>
        <p style={{ margin: '4px 0 8px', color: MUTED, fontSize: 13 }}>{s.noteHint}</p>
        <textarea id="support-note" style={{ ...INPUT, minHeight: 80, resize: 'vertical' }} maxLength={4000}
          value={note} onChange={e => setNote(e.target.value)} />
        <button type="button" style={{ ...BTN, marginTop: 10 }} disabled={busy || !note.trim()}
          onClick={() => { void run(() => adminRpc('admin_add_ticket_note', { p_ticket_id: id, p_body: note.trim() })).then(ok => { if (ok) setNote('') }) }}>
          {s.addNote}
        </button>
      </section>
    </div>
  )
}

export function SupportTab() {
  const ta = useAdminT()
  const t = useSupportT()
  const [params, setParams] = useSearchParams()
  const open = params.get('t')
  // En vivo (chat de soporte): cada señal nueva vuelve a pedir la lista o la ficha; con Soporte abierto, el equipo
  // figura "en línea" para la persona (admin_support_heartbeat cada minuto)
  const [live, setLive] = useState(0)
  useEffect(() => {
    if (!FEATURES.supportChat) return
    const beat = () => { if (document.visibilityState === 'visible') void Promise.resolve(adminRpc('admin_support_heartbeat')) }
    beat()
    const timer = setInterval(beat, 60_000)
    const stop = watchSignals(null, () => setLive(n => n + 1), 15_000)
    return () => { clearInterval(timer); stop() }
  }, [])
  return (
    <div style={{ maxWidth: 900 }}>
      <h1 style={{ margin: '0 0 4px', fontSize: 24, fontWeight: 800, color: TEXT, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        {ta.nav.support}
        {FEATURES.supportChat && <span style={{ ...pill(OK_COLOR), fontSize: 11.5 }} data-testid="support-live">● {t.chat.live}</span>}
      </h1>
      <p style={{ margin: '0 0 16px', fontSize: 13.5, color: MUTED }}>{t.admin.intro}</p>
      {open
        ? <TicketDetail key={open} id={open} live={live} onBack={() => setParams({})} />
        : <TicketList live={live} onOpen={id => setParams({ t: id })} />}
    </div>
  )
}
