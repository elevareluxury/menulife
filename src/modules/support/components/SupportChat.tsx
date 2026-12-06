import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { MessageCircle } from 'lucide-react'
import { Sheet } from '@/design'
import { useSupportT } from '@/i18n/app/support'
import { useAuthStore } from '@/store/authStore'
import { FEATURES } from '@/lib/features'
import { CHAT_MAX, loadChatState, loadChatThread, sendChatMessage, watchSignals, type ChatThread, type SendResult } from '../lib/supportChat'

// Chat de soporte (V1.1, FEATURES.supportChat; 20261218000001): botón con contador de no leídos (Mi día, Inicio de
// Studio, Ajustes → Ayuda) que abre la conversación en una hoja. En vivo con support_signals; ?ayuda=1 (el push de una
// respuesta) lo abre solo.

const OPEN_PARAM = 'ayuda'

/** Contador de no leídos; mira en vivo sólo si hay una consulta activa (así nadie más abre una conexión) */
function useChatBadge(userId: string | null, paused: boolean) {
  const [state, setState] = useState<{ unread: number; active: boolean } | null>(null)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!userId || paused) return
    let alive = true
    void loadChatState().then(s => { if (alive && s) setState({ unread: s.unread, active: s.active }) })
    return () => { alive = false }
  }, [userId, paused, tick])
  const active = !!state?.active
  useEffect(() => {
    if (!userId || paused || !active) return
    return watchSignals(`user_id=eq.${userId}`, () => setTick(n => n + 1), 60_000)
  }, [userId, paused, active])
  return { unread: paused ? 0 : state?.unread ?? 0, refresh: () => setTick(n => n + 1) }
}

export function SupportChatButton({ area, style, className, label }: {
  area: 'studio' | 'life'
  style?: CSSProperties
  className?: string
  /** Con texto (Ajustes → Ayuda); sin texto, sólo el ícono con su nombre accesible */
  label?: boolean
}) {
  const t = useSupportT().chat
  const userId = useAuthStore(s => s.user?.id ?? null)
  const [open, setOpen] = useState(() => {
    try { return new URLSearchParams(window.location.search).get(OPEN_PARAM) === '1' } catch { return false }
  })
  const { unread, refresh } = useChatBadge(userId, open)

  // El link del push (?ayuda=1) abre el chat y se saca de la dirección
  useEffect(() => {
    if (!open) return
    try {
      const url = new URL(window.location.href)
      if (url.searchParams.has(OPEN_PARAM)) {
        url.searchParams.delete(OPEN_PARAM)
        window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
      }
    } catch { /* sin URL */ }
  }, [open])

  if (!FEATURES.supportChat || !userId) return null
  const name = unread > 0 ? `${t.open} · ${t.unread(unread)}` : t.open
  return (
    <>
      <button type="button" className={className} style={{ position: 'relative', ...style }} onClick={() => setOpen(true)}
        aria-label={label ? undefined : name} title={label ? undefined : name} data-testid="support-chat-button">
        <MessageCircle size={label ? 18 : 16} aria-hidden="true" />
        {label && <span>{t.open}</span>}
        {label && unread > 0 && <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}> · {t.unread(unread)}</span>}
        {unread > 0 && (
          <span aria-hidden="true" data-testid="support-chat-unread" style={{
            position: 'absolute', top: -4, insetInlineEnd: -4, minWidth: 18, height: 18, padding: '0 5px', borderRadius: 999,
            background: 'var(--my-accent)', color: 'var(--my-on-accent, var(--my-bg))', fontSize: 11, fontWeight: 800,
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1,
          }}>{unread > 9 ? '9+' : unread}</span>
        )}
      </button>
      <SupportChatSheet open={open} area={area} userId={userId} onClose={() => { setOpen(false); refresh() }} />
    </>
  )
}

export function SupportChatSheet({ open, onClose, area, userId }: { open: boolean; onClose: () => void; area: 'studio' | 'life'; userId: string }) {
  const ts = useSupportT()
  const t = ts.chat
  const inputId = useId()
  const [thread, setThread] = useState<ChatThread | null>(null)
  const [failed, setFailed] = useState(false)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<SendResult | null>(null)
  const [tick, setTick] = useState(0)
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    let alive = true
    void loadChatThread().then(r => {
      if (!alive) return
      if (r) { setThread(r); setFailed(false) } else setFailed(true)
    })
    return () => { alive = false }
  }, [open, tick])

  // En vivo mientras está abierto (sin Realtime, cada 8 s)
  useEffect(() => {
    if (!open) return
    return watchSignals(`user_id=eq.${userId}`, () => setTick(n => n + 1), 8_000)
  }, [open, userId])

  const count = thread?.messages.length ?? 0
  useEffect(() => { end.current?.scrollIntoView?.({ block: 'end' }) }, [count])

  const send = useCallback(async () => {
    const text = draft.trim()
    if (!text) { setError('invalid'); return }
    setBusy(true); setError(null)
    const r = await sendChatMessage(text, area)
    setBusy(false)
    if (r !== 'ok') { setError(r); return }
    setDraft('')
    setTick(n => n + 1)
  }, [draft, area])

  const messages = thread?.messages ?? []
  const lastUser = [...messages].reverse().find(m => m.author === 'user')
  const seen = !!(lastUser && thread?.team_read_at && thread.team_read_at >= lastUser.created_at
    && messages[messages.length - 1]?.author === 'user')
  const time = (iso: string) => {
    try { return new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) } catch { return '' }
  }

  return (
    <Sheet open={open} onClose={onClose} title={t.title} closeLabel={ts.sheet.close}>
      <div style={{ display: 'grid', gap: 12 }} data-testid="support-chat">
        <p role="status" style={{ margin: 0, fontSize: 13.5, color: 'var(--my-muted)', display: 'flex', gap: 8, alignItems: 'center' }}>
          <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 999, flex: 'none',
            background: thread?.online ? 'var(--my-ok)' : 'var(--my-muted)' }} />
          {thread?.online ? t.online : t.offline}
        </p>

        {!thread && !failed && <p style={{ margin: 0, color: 'var(--my-muted)' }}>{t.loading}</p>}
        {failed && <p role="alert" style={{ margin: 0, color: 'var(--my-danger)' }}>{t.loadFailed}</p>}
        {thread && messages.length === 0 && <p style={{ margin: 0, fontSize: 14.5 }}>{t.empty}</p>}

        {messages.length > 0 && (
          <ol aria-label={t.title} style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {messages.map(m => {
              const mine = m.author === 'user'
              return (
                <li key={m.id} style={{ display: 'flex', justifyContent: mine ? 'flex-end' : 'flex-start' }}>
                  <div style={{
                    maxWidth: '85%', padding: '9px 12px', borderRadius: 16,
                    borderEndEndRadius: mine ? 4 : 16, borderEndStartRadius: mine ? 16 : 4,
                    background: mine ? 'var(--my-accent)' : 'var(--my-glass-solid, var(--my-tile))',
                    color: mine ? 'var(--my-on-accent, var(--my-bg))' : 'var(--my-text)',
                    border: mine ? 'none' : '1px solid var(--my-border)',
                  }}>
                    <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{mine ? t.you : t.team}: </span>
                    <p style={{ margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', unicodeBidi: 'plaintext', fontSize: 15 }}>{m.body}</p>
                    <p style={{ margin: '3px 0 0', fontSize: 12, textAlign: 'end' }}>{time(m.created_at)}</p>
                  </div>
                </li>
              )
            })}
          </ol>
        )}
        {seen && <p style={{ margin: 0, fontSize: 12, color: 'var(--my-muted)', textAlign: 'end' }} data-testid="support-chat-seen">{t.seen}</p>}
        {thread?.ticket?.status === 'resolved' && <p style={{ margin: 0, fontSize: 13, color: 'var(--my-muted)' }}>{t.resolved}</p>}
        <div ref={end} />

        <form onSubmit={e => { e.preventDefault(); void send() }} style={{ display: 'grid', gap: 8 }} noValidate>
          <label htmlFor={inputId} className="my-field-label">{t.label}</label>
          <textarea id={inputId} className="my-field-input" rows={3} maxLength={CHAT_MAX} value={draft}
            style={{ resize: 'vertical', fontSize: 16 }}
            onChange={e => { setDraft(e.target.value); if (error) setError(null) }}
            onKeyDown={e => {
              // En la compu, Enter manda y Shift + Enter baja de línea (en el celular, el teclado baja de línea)
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia?.('(pointer: fine)').matches) {
                e.preventDefault(); void send()
              }
            }} />
          {error && <p role="alert" style={{ margin: 0, fontSize: 14, color: 'var(--my-danger)' }}>{t.errors[error === 'ok' ? 'failed' : error]}</p>}
          <button type="submit" className="my-primary" disabled={busy}>{busy ? t.sending : t.send}</button>
        </form>
      </div>
    </Sheet>
  )
}
