import { useEffect, useId, useState } from 'react'
import { useSupportT } from '@/i18n/app/support'
import { useAppLang } from '@/i18n/app/store'
import { loadMacros, MACRO_IDS, type MacroId, type MacroSet } from '@/i18n/app/support/macros'
import { INPUT, MUTED } from '../lib/adminRpc'

// Respuestas preparadas (Soporte, parte 3): los títulos en el idioma del equipo, el texto en el de la persona. Al
// elegir una, reemplaza la respuesta para que la revisen antes de mandar.
export function MacroPicker({ locale, onPick }: { locale: string; onPick: (body: string) => void }) {
  const t = useSupportT()
  const lang = useAppLang(s => s.lang)
  const id = useId()
  const [titles, setTitles] = useState<MacroSet | null>(null)

  useEffect(() => {
    let alive = true
    void loadMacros(lang).then(m => { if (alive) setTitles(m) })
    return () => { alive = false }
  }, [lang])

  async function pick(value: string) {
    if (!value) return
    const set = await loadMacros(locale)
    onPick(set[value as MacroId].body)
  }

  if (!titles) return null
  return (
    <div style={{ margin: '0 0 8px' }}>
      <label htmlFor={id} style={{ display: 'block', color: MUTED, fontSize: 13, marginBottom: 4 }}>{t.order.macro}</label>
      <select id={id} style={INPUT} value="" onChange={e => { void pick(e.target.value) }}>
        <option value="">{t.order.macroPick}</option>
        {MACRO_IDS.map(m => <option key={m} value={m}>{titles[m].title}</option>)}
      </select>
      <p style={{ margin: '4px 0 0', color: MUTED, fontSize: 12.5 }}>{t.order.macroHint}</p>
    </div>
  )
}
