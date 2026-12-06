import { createNamespace } from '../namespace'
import es, { type SupportDict, type SupportKind, type SupportStatus } from './es'

const support = createNamespace<SupportDict>(es, {
  en: () => import('./en'), pt: () => import('./pt'), fr: () => import('./fr'), de: () => import('./de'),
  it: () => import('./it'), zh: () => import('./zh'), ja: () => import('./ja'), ko: () => import('./ko'),
  hi: () => import('./hi'), ar: () => import('./ar'), ru: () => import('./ru'),
})

export const useSupportT = support.useDict
export type { SupportDict, SupportKind, SupportStatus }
