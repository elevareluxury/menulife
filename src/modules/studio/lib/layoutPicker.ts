import type { ProfileLayout } from '@/modules/profile/lib/profileLook'
import type { ModuleType } from '@/modules/profile/lib/profileTypes'

// Elegir la estructura (Studio → Apariencia): la recomendada según el propósito del perfil (la misma que arma el
// onboarding) y los módulos que se dibujan en las miniaturas (los primeros visibles; sin módulos, unos de ejemplo).

/** Propósito del perfil → estructura con la que arranca (onboarding) y que se recomienda en Apariencia */
export const PURPOSE_LAYOUT: Record<string, ProfileLayout> = {
  personal: 'credencial', creator: 'portada', professional: 'editorial', business: 'bento',
  model: 'portada', actor: 'editorial', influencer: 'portada', musician: 'portada', creative: 'bento',
}

export function recommendedLayout(purpose: string | null | undefined): ProfileLayout | null {
  return purpose && Object.prototype.hasOwnProperty.call(PURPOSE_LAYOUT, purpose) ? PURPOSE_LAYOUT[purpose] : null
}

/** Ejemplo para quien todavía no tiene módulos: un link, las redes y el contacto */
export const SAMPLE_THUMB_MODULES: ModuleType[] = ['link', 'social', 'contact']

/** Los tipos de los primeros `max` módulos visibles, en el orden del perfil (sin repetir el mismo seguido) */
export function thumbModules(modules: { type: ModuleType; position: number; visibility: string; deleted_at: string | null }[], max = 4): ModuleType[] {
  const out: ModuleType[] = []
  for (const m of [...modules].sort((a, b) => a.position - b.position)) {
    if (m.deleted_at || m.visibility !== 'active' || m.type === 'contact_card') continue
    if (out[out.length - 1] === m.type) continue
    out.push(m.type)
    if (out.length >= max) break
  }
  return out.length ? out : SAMPLE_THUMB_MODULES.slice(0, max)
}
