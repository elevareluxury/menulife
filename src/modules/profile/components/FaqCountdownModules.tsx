import { useEffect, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { tr } from '../lib/profileI18n'
import { isExternal, safeHref } from '../lib/safeUrl'
import { richText } from '../lib/richText'
import { faqText, readFaq } from '../lib/faq'
import { countdownLeft, countdownTarget, type CountdownLeft } from '../lib/countdown'
import type { ModuleProps } from './ProfileModules'
import './faqCountdown.css'

// Preguntas frecuentes y Contador (chunk propio: sólo lo baja un perfil que usa alguno). Sin textos de sistema propios:
// las unidades del contador las da el navegador en el idioma de la página (Intl).

const str = (v: unknown): string => (typeof v === 'string' ? v : '')

// ── Preguntas frecuentes ────────────────────────────────────────────────────

export function FaqModule({ module, lang, onAction }: ModuleProps) {
  const items = readFaq(module.content.items)
  if (!items.length) return null
  const title = tr(module.title, module.translations, 'title', lang)
  return (
    <section className="mp-card mp-faq" aria-label={title || undefined}>
      {title && <h2 className="mp-card-title">{title}</h2>}
      <div className="mp-faq-list">
        {items.map(item => {
          const { q, a } = faqText(item, lang)
          return (
            // Plegable nativo: se abre con el teclado y lo anuncian los lectores de pantalla sin nada extra
            <details key={item.id} className="mp-faq-item"
              onToggle={e => { if ((e.currentTarget as HTMLDetailsElement).open) onAction(module.id, `f:${item.id}`) }}>
              <summary className="mp-faq-q">
                <span>{q}</span>
                <ChevronDown className="mp-faq-chev" size={18} aria-hidden="true" />
              </summary>
              <div className="mp-faq-a">{richText(a)}</div>
            </details>
          )
        })}
      </div>
    </section>
  )
}

// ── Contador ────────────────────────────────────────────────────────────────

type Unit = 'day' | 'hour' | 'minute' | 'second'
const UNITS: { key: keyof CountdownLeft; unit: Unit }[] = [
  { key: 'days', unit: 'day' }, { key: 'hours', unit: 'hour' }, { key: 'minutes', unit: 'minute' }, { key: 'seconds', unit: 'second' },
]

/** "días", "hours", "分"… en el idioma de la página, según la cantidad (lo da el navegador) */
function unitLabel(lang: string, unit: Unit, n: number): string {
  try {
    return new Intl.NumberFormat(lang, { style: 'unit', unit, unitDisplay: 'long' }).formatToParts(n)
      .filter(p => p.type === 'unit').map(p => p.value).join('').trim()
  } catch { return '' }
}

/** "12 días, 4 horas, 30 minutos" para los lectores de pantalla (sin los segundos, que cambian siempre) */
function spoken(lang: string, left: CountdownLeft): string {
  const parts = UNITS.slice(0, 3).filter(u => left[u.key] > 0 || u.key === 'minutes').map(u => {
    try { return new Intl.NumberFormat(lang, { style: 'unit', unit: u.unit, unitDisplay: 'long' }).format(left[u.key]) } catch { return String(left[u.key]) }
  })
  return parts.join(', ')
}

export function CountdownModule({ module, lang, onAction }: ModuleProps) {
  const target = countdownTarget(module.content.date, module.content.time, module.content.timezone)
  const [now, setNow] = useState(() => Date.now())
  const live = target != null && target > now
  useEffect(() => {
    if (!live) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [live])
  const left = countdownLeft(target, now)
  // Ya llegó (o la fecha no sirve): no se muestra un contador en cero
  if (!left) return null
  const title = tr(module.title, module.translations, 'title', lang)
  const text = tr(str(module.content.text), module.translations, 'text', lang)
  const cta = tr(str(module.content.cta), module.translations, 'cta', lang).trim()
  const href = safeHref(module.content.url)
  const shown = left.days > 0 ? UNITS : UNITS.slice(1)
  return (
    <section className="mp-card mp-countdown" aria-label={title || undefined}>
      {title && <h2 className="mp-card-title">{title}</h2>}
      <div className="mp-countdown-units" role="timer" aria-label={spoken(lang, left)}>
        {shown.map(u => {
          const n = u.key === 'days' ? String(left[u.key]) : String(left[u.key]).padStart(2, '0')
          return (
          // --mp-cd-len: el número se achica si tiene muchas cifras (un lanzamiento dentro de 300 días entra igual)
          <div key={u.key} className="mp-countdown-unit" aria-hidden="true" style={{ '--mp-cd-len': Math.max(2, n.length) } as React.CSSProperties}>
            <span className="mp-countdown-n">{n}</span>
            <span className="mp-countdown-l">{unitLabel(lang, u.unit, left[u.key])}</span>
          </div>
          )
        })}
      </div>
      {text && <p className="mp-countdown-text">{text}</p>}
      {href && cta && (
        <a className="mp-primary mp-countdown-cta" href={href} onClick={() => onAction(module.id)}
          {...(isExternal(href) ? { target: '_blank', rel: 'noopener noreferrer nofollow ugc' } : {})}>{cta}</a>
      )}
    </section>
  )
}
