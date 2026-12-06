import { useEffect, useState, type CSSProperties } from 'react'
import { useSupportT } from '@/i18n/app/support'
import { useAppLang } from '@/i18n/app/store'
import { langLocale } from '@/i18n/app/languages'
import { useAuthStore } from '@/store/authStore'
import { SupportSheet } from './SupportSheet'
import { SupportChatButton } from './SupportChat'
import { BODY_MAX, loadMyTickets, replyTicket, type MyTicket } from '../lib/supportApi'

// "Ayuda" en Studio → Ajustes y Life OS → Ajustes: escribir al equipo y ver las consultas con sus respuestas.

function TicketItem({ ticket, onChanged }: { ticket: MyTicket; onChanged: () => void }) {
  const t = useSupportT()
  const locale = langLocale(useAppLang(s => s.lang))
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const date = (iso: string) => new Date(iso).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })

  async function send(e: React.FormEvent) {
    e.preventDefault()
    if (!reply.trim()) return
    setBusy(true); setNote(null)
    const r = await replyTicket(ticket.id, reply.trim())
    setBusy(false)
    if (r === 'ok') { setReply(''); setNote({ ok: true, text: t.card.replied }); onChanged(); return }
    setNote({ ok: false, text: r === 'closed' ? t.card.closed : t.card.replyFailed })
  }

  const answered = ticket.status === 'waiting_user'
  return (
    <details className="support-ticket" style={{ borderTop: '1px solid var(--my-track)', padding: '4px 0' }}>
      <summary style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 10px', alignItems: 'center', minHeight: 44, cursor: 'pointer' }}>
        <span style={{ fontWeight: 600 }}>{t.card.ticket(ticket.number)}</span>
        <span style={{ fontSize: 13, color: answered ? 'var(--my-text)' : 'var(--my-muted)', fontWeight: answered ? 600 : 400 }}>
          {t.status[ticket.status]}
        </span>
        <span style={{ fontSize: 13, color: 'var(--my-muted)', flexBasis: '100%' }}>{t.kinds[ticket.kind]} · {date(ticket.created_at)}</span>
      </summary>
      <ol style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, display: 'grid', gap: 10 }}>
        {ticket.messages.map((m, i) => (
          <li key={i} style={{
            padding: '10px 12px', borderRadius: 'var(--my-radius-md, 12px)',
            background: m.author === 'team' ? 'var(--my-glass-strong)' : 'transparent',
            border: '1px solid var(--my-track)',
          }}>
            <p style={{ margin: 0, fontSize: 12.5, color: 'var(--my-muted)' }}>
              {m.author === 'team' ? t.card.team : t.card.you} · {date(m.created_at)}
            </p>
            <p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', unicodeBidi: 'plaintext' }}>{m.body}</p>
          </li>
        ))}
      </ol>
      {ticket.status === 'closed' ? (
        <p style={{ margin: '10px 0 4px', fontSize: 13.5, color: 'var(--my-muted)' }}>{t.card.closed}</p>
      ) : (
        <form onSubmit={e => { void send(e) }} style={{ display: 'grid', gap: 8, marginTop: 10 }}>
          <label className="my-field-label" htmlFor={`support-reply-${ticket.id}`}>{t.card.replyLabel}</label>
          <textarea id={`support-reply-${ticket.id}`} className="my-field-input" rows={3} maxLength={BODY_MAX}
            value={reply} onChange={e => setReply(e.target.value)} />
          <button type="submit" className="my-secondary" disabled={busy || !reply.trim()}>{busy ? t.card.sending : t.card.send}</button>
        </form>
      )}
      <p role="status" style={{ margin: '6px 0 0', fontSize: 13, color: note && !note.ok ? 'var(--my-danger)' : 'inherit' }}>{note?.text ?? ''}</p>
    </details>
  )
}

export function SupportCard({ area, titleClassName, titleStyle }: { area: 'studio' | 'life'; titleClassName?: string; titleStyle?: CSSProperties }) {
  const t = useSupportT()
  const email = useAuthStore(s => s.user?.email ?? null)
  const [open, setOpen] = useState(false)
  const [tickets, setTickets] = useState<MyTicket[] | null | undefined>(undefined)

  const [reload, setReload] = useState(0)
  const load = () => setReload(n => n + 1)
  useEffect(() => {
    let alive = true
    void loadMyTickets().then(r => { if (alive) setTickets(r) })
    return () => { alive = false }
  }, [reload])

  return (
    <section aria-labelledby="support-card-title" data-testid="support-card" style={{ display: 'grid', gap: 10 }}>
      <h2 id="support-card-title" className={titleClassName} style={titleStyle ?? { margin: 0, fontSize: 16 }}>{t.card.title}</h2>
      <p style={{ margin: 0, fontSize: 14, color: 'var(--my-muted)' }}>{t.card.intro}</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <SupportChatButton area={area} label className="my-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, width: 'auto' }} />
        <button type="button" className="my-secondary" onClick={() => setOpen(true)}>{t.card.write}</button>
      </div>
      {tickets === null && <p role="alert" style={{ margin: 0, fontSize: 13.5, color: 'var(--my-danger)' }}>{t.card.loadFailed}</p>}
      {tickets && tickets.length > 0 && (
        <div>
          <h3 style={{ margin: '6px 0 4px', fontSize: 14, fontWeight: 600 }}>{t.card.mine}</h3>
          {tickets.map(tk => <TicketItem key={tk.id} ticket={tk} onChanged={load} />)}
        </div>
      )}
      <SupportSheet open={open} onClose={() => setOpen(false)} area={area} email={email} onSent={load} />
    </section>
  )
}
