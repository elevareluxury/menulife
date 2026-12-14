// Módulo "Preguntas frecuentes": reglas puras que comparten la página pública y Studio. Cada pregunta tiene un id
// corto (para contar en Analítica cuál abren más), la pregunta, la respuesta (texto con formato seguro) y, si el dueño
// quiere, la versión en inglés. La página vuelve a validar lo guardado.

export interface FaqItem {
  /** Id corto y estable: la clave de "Lo que más tocan" es `f:<id>` */
  id: string
  q: string
  a: string
  en?: { q?: string; a?: string }
}

export const FAQ_MAX = 20
export const FAQ_Q_MAX = 160
export const FAQ_A_MAX = 1000
const ID_RE = /^[a-z0-9]{4,16}$/

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export const validFaqId = (v: unknown): v is string => typeof v === 'string' && ID_RE.test(v)

/** Lo guardado, vuelto a validar: sin id válido (o repetido), sin pregunta o sin respuesta, afuera; hasta 20 */
export function readFaq(raw: unknown): FaqItem[] {
  if (!Array.isArray(raw)) return []
  const out: FaqItem[] = []
  const seen = new Set<string>()
  for (const x of raw) {
    if (out.length >= FAQ_MAX) break
    if (!x || typeof x !== 'object') continue
    const r = x as Record<string, unknown>
    if (!validFaqId(r.id) || seen.has(r.id)) continue
    const q = str(r.q, FAQ_Q_MAX)
    const a = str(r.a, FAQ_A_MAX)
    if (!q || !a) continue
    seen.add(r.id)
    const en = r.en && typeof r.en === 'object' ? r.en as Record<string, unknown> : null
    const enQ = en ? str(en.q, FAQ_Q_MAX) : ''
    const enA = en ? str(en.a, FAQ_A_MAX) : ''
    out.push({ id: r.id, q, a, ...(enQ || enA ? { en: { ...(enQ && { q: enQ }), ...(enA && { a: enA }) } } : {}) })
  }
  return out
}

/** Pregunta y respuesta en el idioma de la página (inglés sólo si el dueño lo escribió) */
export const faqText = (item: FaqItem, lang: string) => ({
  q: (lang === 'en' && item.en?.q) || item.q,
  a: (lang === 'en' && item.en?.a) || item.a,
})
