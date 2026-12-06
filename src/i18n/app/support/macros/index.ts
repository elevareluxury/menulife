import type { AppLang } from '../../languages'
import type { MacroSet } from './types'
export { MACRO_IDS, type MacroId, type MacroSet } from './types'

// Cada idioma en su archivo: el panel baja sólo el del idioma de la persona (y el del equipo para los títulos)
const LOADERS: Record<AppLang, () => Promise<{ default: MacroSet }>> = {
  es: () => import('./es'), en: () => import('./en'), pt: () => import('./pt'), fr: () => import('./fr'),
  de: () => import('./de'), it: () => import('./it'), zh: () => import('./zh'), ja: () => import('./ja'),
  ko: () => import('./ko'), hi: () => import('./hi'), ar: () => import('./ar'), ru: () => import('./ru'),
}

export async function loadMacros(lang: string): Promise<MacroSet> {
  const loader = LOADERS[(lang in LOADERS ? lang : 'es') as AppLang]
  return (await loader()).default
}
