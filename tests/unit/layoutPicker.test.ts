import { describe, expect, it } from 'vitest'
import { PURPOSE_LAYOUT, recommendedLayout, SAMPLE_THUMB_MODULES, thumbModules } from '../../src/modules/studio/lib/layoutPicker'
import { PROFILE_LAYOUTS } from '../../src/modules/profile/lib/profileLook'

// Apariencia → Estructura: la recomendada sale del propósito (igual que el onboarding) y las miniaturas usan los
// primeros módulos visibles de la persona.

const mod = (type: string, position: number, extra: Record<string, unknown> = {}) =>
  ({ type, position, visibility: 'active', deleted_at: null, ...extra }) as Parameters<typeof thumbModules>[0][number]

describe('recommendedLayout', () => {
  it('cada propósito lleva a una estructura que existe; sin propósito o desconocido, ninguna', () => {
    for (const l of Object.values(PURPOSE_LAYOUT)) expect(PROFILE_LAYOUTS).toContain(l)
    expect(recommendedLayout('business')).toBe('bento')
    expect(recommendedLayout('musician')).toBe('portada')
    expect(recommendedLayout(null)).toBeNull()
    expect(recommendedLayout('toString')).toBeNull()
  })
})

describe('thumbModules', () => {
  it('en orden, sólo visibles, sin borrados ni la tarjeta de contacto, sin repetir seguidos y hasta 4', () => {
    expect(thumbModules([
      mod('media', 3), mod('link', 1), mod('link', 2), mod('social', 0),
      mod('gallery', 4, { visibility: 'hidden' }), mod('product', 5, { deleted_at: '2026-01-01' }), mod('contact_card', 6),
      mod('contact', 7), mod('hours', 8), mod('text', 9),
    ])).toEqual(['social', 'link', 'media', 'contact'])
  })
  it('sin módulos, el ejemplo', () => {
    expect(thumbModules([])).toEqual(SAMPLE_THUMB_MODULES)
    expect(thumbModules([], 2)).toEqual(SAMPLE_THUMB_MODULES.slice(0, 2))
  })
})
