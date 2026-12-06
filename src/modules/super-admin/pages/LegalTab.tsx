import { useEffect, useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSupportT } from '@/i18n/app/support'
import { useAdminT } from '@/i18n/app/admin'
import { useAdminFormat } from '../lib/adminFormat'
import { LoadMore } from '../components/LoadMore'
import { adminRpc, BTN, CARD, INPUT, MUTED, OK_COLOR, TEXT, WARN_COLOR } from '../lib/adminRpc'

// Pedidos de autoridades (auditoría del panel P1-6; 20261217000001): policía, juzgados y autoridades de datos piden
// conservar, entregar o retirar datos. Se registra qué se pidió, qué se entregó y cuándo; la retención de una cuenta
// se pone desde Personas (admin_set_legal_hold). Todo queda en la Actividad del equipo.

const KINDS = ['preservation', 'data', 'removal', 'emergency', 'other'] as const
const STATUSES = ['open', 'answered', 'refused', 'closed'] as const
type Kind = (typeof KINDS)[number]
type Status = (typeof STATUSES)[number]

export interface LegalRequest {
  id: string; number: number; authority: string; country: string | null; kind: Kind; reference: string | null
  received_at: string; due_at: string | null; status: Status; delivered: string | null; notes: string | null
  created_at: string; closed_at: string | null
  accounts: { user_id: string; email: string | null; held: boolean; handle: string | null }[]
}

type Draft = {
  authority: string; country: string; kind: Kind; reference: string; received_at: string; due_at: string
  status: Status; user_ids: string; delivered: string; notes: string
}

const today = () => new Date().toISOString().slice(0, 10)
const empty = (): Draft => ({ authority: '', country: '', kind: 'preservation', reference: '', received_at: today(), due_at: '',
  status: 'open', user_ids: '', delivered: '', notes: '' })
const toDraft = (r: LegalRequest): Draft => ({
  authority: r.authority, country: r.country ?? '', kind: r.kind, reference: r.reference ?? '', received_at: r.received_at,
  due_at: r.due_at ?? '', status: r.status, user_ids: r.accounts.map(a => a.user_id).join('\n'), delivered: r.delivered ?? '',
  notes: r.notes ?? '',
})

export function LegalTab() {
  const x = useSupportT().legal
  const t = useAdminT()
  const { dateTime } = useAdminFormat()
  const [filter, setFilter] = useState<'open' | 'closed' | 'all'>('open')
  const [reload, setReload] = useState(0)
  const key = `${filter}#${reload}`
  const [result, setResult] = useState<{ key: string; items: LegalRequest[]; failed: boolean } | null>(null)
  const [editing, setEditing] = useState<string | 'new' | null>(null)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    let alive = true
    void Promise.resolve(adminRpc('admin_list_legal_requests', { p_status: filter })).then(({ data, error }) => {
      if (alive) setResult({ key, items: error ? [] : (data as LegalRequest[] | null) ?? [], failed: !!error })
    })
    return () => { alive = false }
  }, [filter, key])

  const current = result?.key === key ? result : null
  const done = () => { setEditing(null); setSaved(true); setReload(n => n + 1) }

  return (
    <div style={{ maxWidth: 900, color: TEXT }}>
      <h1 style={{ margin: '0 0 4px', fontSize: 24, fontWeight: 800 }}>{x.title}</h1>
      <p style={{ margin: '0 0 16px', fontSize: 13.5, color: MUTED }}>{x.intro}</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        <div role="group" aria-label={t.common.filter} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {(['open', 'closed', 'all'] as const).map(f => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}
              style={{ ...BTN, ...(filter === f ? { background: 'rgba(255,255,255,0.12)' } : {}) }}>{x.filters[f]}</button>
          ))}
        </div>
        <button type="button" style={{ ...BTN, background: TEXT, color: '#0A0D12', border: 'none' }}
          onClick={() => { setSaved(false); setEditing('new') }}>{x.add}</button>
      </div>
      {saved && <p role="status" style={{ color: OK_COLOR }}>{x.saved}</p>}
      {editing === 'new' && <RequestForm initial={empty()} onCancel={() => setEditing(null)} onSaved={done} />}

      {!current ? <p role="status" style={{ color: MUTED }}>{t.common.loading}</p>
        : current.failed ? <p role="alert" style={{ color: WARN_COLOR }}>{x.loadFailed}</p>
          : current.items.length === 0 ? <div style={CARD}><p style={{ margin: 0, color: MUTED }}>{x.empty}</p></div>
            : (
              <ul style={{ listStyle: 'none', margin: 0, padding: 0 }} data-testid="legal-list">
                {current.items.map(r => (
                  <li key={r.id} style={CARD} aria-label={x.number(r.number)}>
                    {editing === r.id ? (
                      <RequestForm id={r.id} initial={toDraft(r)} onCancel={() => setEditing(null)} onSaved={done} />
                    ) : (
                      <>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: 15.5, overflowWrap: 'anywhere' }}>{x.number(r.number)} · {r.authority}{r.country ? ` (${r.country})` : ''}</strong>
                          <span style={{ color: r.status === 'open' ? '#FCD34D' : MUTED, fontSize: 13, fontWeight: 700 }}>{x.status[r.status]}</span>
                        </div>
                        <p style={{ margin: '6px 0 0', color: MUTED, fontSize: 13, overflowWrap: 'anywhere' }}>
                          {x.kinds[r.kind]}{r.reference ? ` · ${r.reference}` : ''} · {x.received} {r.received_at}
                          {r.due_at ? ` · ${x.due} ${r.due_at}` : ''}{r.closed_at ? ` · ${dateTime(r.closed_at)}` : ''}
                        </p>
                        {r.accounts.length > 0 && (
                          <ul style={{ margin: '10px 0 0', padding: 0, listStyle: 'none', display: 'grid', gap: 2 }}>
                            {r.accounts.map(a => (
                              <li key={a.user_id}>
                                <Link to={`/super-admin/personas?id=${a.user_id}`} style={{ color: '#93C5FD', display: 'inline-block', minHeight: 44, padding: '10px 0', overflowWrap: 'anywhere' }}>
                                  {a.email ?? a.user_id}{a.handle ? ` · /${a.handle}` : ''}
                                </Link>
                                {a.held && <span style={{ marginInlineStart: 8, color: WARN_COLOR, fontSize: 12, fontWeight: 700 }}>{x.held}</span>}
                              </li>
                            ))}
                          </ul>
                        )}
                        {r.delivered && <p style={{ margin: '8px 0 0', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><strong>{x.delivered}:</strong> {r.delivered}</p>}
                        {r.notes && <p style={{ margin: '6px 0 0', color: MUTED, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><strong>{x.notes}:</strong> {r.notes}</p>}
                        <button type="button" style={{ ...BTN, marginTop: 10 }} onClick={() => { setSaved(false); setEditing(r.id) }}>{x.edit}</button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
      {current && !current.failed && (
        <LoadMore key={key} fn="admin_list_legal_requests" args={{ p_status: filter }} items={current.items} cursor={(r: LegalRequest) => r.number}
          onMore={more => setResult(prev => prev && prev.key === key ? { ...prev, items: [...prev.items, ...more] } : prev)} />
      )}
    </div>
  )
}

function RequestForm({ id, initial, onCancel, onSaved }: { id?: string; initial: Draft; onCancel: () => void; onSaved: () => void }) {
  const x = useSupportT().legal
  const uid = useId()
  const [d, setD] = useState<Draft>(initial)
  const [busy, setBusy] = useState(false)
  const [invalid, setInvalid] = useState(false)
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD(prev => ({ ...prev, [k]: v }))

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setInvalid(false)
    const userIds = d.user_ids.split(/[\s,;]+/).map(s => s.trim()).filter(Boolean)
    const { error } = await adminRpc('admin_save_legal_request', {
      p_id: id ?? null,
      p: { ...d, user_ids: userIds, due_at: d.due_at || null, received_at: d.received_at || null },
    })
    setBusy(false)
    if (error) { setInvalid(true); return }
    onSaved()
  }

  const field = (k: keyof Draft, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label htmlFor={`${uid}-${k}`} style={{ display: 'grid', gap: 4, color: MUTED, fontSize: 13 }}>
      {label}
      <input id={`${uid}-${k}`} style={INPUT} value={d[k]} onChange={e => set(k, e.target.value as never)} {...props} />
    </label>
  )
  const area = (k: keyof Draft, label: string, hint?: string) => (
    <label htmlFor={`${uid}-${k}`} style={{ display: 'grid', gap: 4, color: MUTED, fontSize: 13 }}>
      {label}
      {hint && <span style={{ fontSize: 12 }}>{hint}</span>}
      <textarea id={`${uid}-${k}`} style={{ ...INPUT, minHeight: 70, resize: 'vertical' }} maxLength={4000} value={d[k]}
        onChange={e => set(k, e.target.value as never)} />
    </label>
  )

  return (
    <form onSubmit={e => { void save(e) }} style={{ ...CARD, display: 'grid', gap: 10 }} data-testid="legal-form">
      {field('authority', x.authority, { required: true, maxLength: 200 })}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: 10 }}>
        {field('country', x.country, { maxLength: 60 })}
        <label htmlFor={`${uid}-kind`} style={{ display: 'grid', gap: 4, color: MUTED, fontSize: 13 }}>
          {x.kindLabel}
          <select id={`${uid}-kind`} style={INPUT} value={d.kind} onChange={e => set('kind', e.target.value as Kind)}>
            {KINDS.map(k => <option key={k} value={k}>{x.kinds[k]}</option>)}
          </select>
        </label>
        <label htmlFor={`${uid}-status`} style={{ display: 'grid', gap: 4, color: MUTED, fontSize: 13 }}>
          {x.statusLabel}
          <select id={`${uid}-status`} style={INPUT} value={d.status} onChange={e => set('status', e.target.value as Status)}>
            {STATUSES.map(s => <option key={s} value={s}>{x.status[s]}</option>)}
          </select>
        </label>
        {field('reference', x.reference, { maxLength: 200 })}
        {field('received_at', x.received, { type: 'date' })}
        {field('due_at', x.due, { type: 'date' })}
      </div>
      {area('user_ids', x.accounts, x.accountsHint)}
      {area('delivered', x.delivered)}
      {area('notes', x.notes)}
      {invalid && <p role="alert" style={{ margin: 0, color: WARN_COLOR }}>{x.invalid}</p>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="submit" style={{ ...BTN, background: TEXT, color: '#0A0D12', border: 'none' }} disabled={busy}>{x.save}</button>
        <button type="button" style={BTN} onClick={onCancel}>{x.cancel}</button>
      </div>
    </form>
  )
}
