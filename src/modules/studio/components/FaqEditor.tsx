import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { useStudioT } from '@/i18n/app/studio'
import { FAQ_A_MAX, FAQ_MAX, FAQ_Q_MAX, type FaqItem } from '@/modules/profile/lib/faq'
import { newOptionId } from '../lib/pollOptions'
import { Button, TextField } from './ui'
import type { ExtraEditorProps } from './moduleExtraEditors'

/** Editor de "Preguntas frecuentes": la lista de preguntas con su respuesta y, si se quiere, en inglés */
export function FaqEditor({ value: items, onChange }: ExtraEditorProps<FaqItem[]>) {
  const t = useStudioT()
  const v = t.faqCd
  const e = t.editor
  const update = (i: number, patch: Partial<FaqItem>) => onChange(items.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  const move = (i: number, d: -1 | 1) => {
    const to = i + d
    if (to < 0 || to >= items.length) return
    const next = [...items]
    ;[next[i], next[to]] = [next[to], next[i]]
    onChange(next)
  }
  return (
    <div className="st-stack" style={{ gap: 10 }}>
      <span className="st-label">{v.list}</span>
      {items.map((item, i) => (
        <div key={item.id} className="st-card" style={{ background: 'var(--st-bg)', margin: 0 }}>
          <div className="st-row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
            <strong style={{ fontSize: 14 }}>{v.item(i + 1)}</strong>
            <div className="st-row" style={{ gap: 0 }}>
              <button type="button" className="st-icon-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label={v.up(i + 1)}><ArrowUp size={15} /></button>
              <button type="button" className="st-icon-btn" disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label={v.down(i + 1)}><ArrowDown size={15} /></button>
              <button type="button" className="st-icon-btn" disabled={items.length === 1} onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label={v.remove(i + 1)}><Trash2 size={15} /></button>
            </div>
          </div>
          <div className="st-stack" style={{ gap: 12 }}>
            <TextField label={v.question} value={item.q} maxLength={FAQ_Q_MAX} onChange={x => update(i, { q: x })} />
            <TextField label={v.answer} multiline value={item.a} maxLength={FAQ_A_MAX} help={v.answerHelp} onChange={x => update(i, { a: x })} />
            <details>
              <summary className="st-help" style={{ cursor: 'pointer' }}><span className="st-en-tag">EN</span>{e.enOptional}</summary>
              <div className="st-stack" style={{ gap: 10, marginTop: 10 }}>
                <TextField label={v.enQuestion} value={item.en?.q ?? ''} maxLength={FAQ_Q_MAX} placeholder={item.q} onChange={x => update(i, { en: { ...item.en, q: x } })} />
                <TextField label={v.enAnswer} multiline value={item.en?.a ?? ''} maxLength={FAQ_A_MAX} placeholder={item.a} onChange={x => update(i, { en: { ...item.en, a: x } })} />
              </div>
            </details>
          </div>
        </div>
      ))}
      {items.length < FAQ_MAX && (
        <Button size="sm" onClick={() => onChange([...items, { id: newOptionId(), q: '', a: '' }])}><Plus size={15} aria-hidden="true" /> {v.add}</Button>
      )}
    </div>
  )
}
