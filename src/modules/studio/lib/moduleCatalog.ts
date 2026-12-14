import type { ComponentType } from 'react'
import type { ModuleType, WeekSchedule } from '@/modules/profile/lib/profileTypes'
import { WEEK_DAYS } from '@/modules/profile/lib/schedule'
import { safeHref, telHref, withWebScheme, whatsappHref, whatsappNeedsCountry } from '@/modules/profile/lib/safeUrl'
import { inspectMediaUrl, MEDIA_PROVIDER_NAME, parseMediaUrl } from '@/modules/profile/lib/media'
import { inspectChannelUrl, parseChannelUrl } from '@/modules/profile/lib/latestVideo'
import { featureOn } from '@/lib/features'
import type { CardItem } from '@/modules/profile/components/ProfileModules'
import { checkSupportMethod, isSupportKind, normalizeSupportMethod, SUPPORT_AMOUNTS_MAX, SUPPORT_MAX_METHODS, SUPPORT_MESSAGE_MAX, type SupportMethod } from '@/modules/profile/lib/support'
import { checkListenLink, detectListenPlatform, LISTEN_ARTIST_MAX, LISTEN_TITLE_MAX, listenHref, type ListenLink } from '@/modules/profile/lib/listenOn'
import type { StudioDict } from '@/i18n/app/studio'
import type { StudioModule } from './studioTypes'
import {
  CardsEditor, GalleryEditor, HoursEditor, LinkItemsEditor, MediaUrlEditor, PortfolioPicker, ProjectPicker, ReviewsEditor,
  type ExtraEditorProps, type GalleryItem, type LinkItemInput, type MediaValue, type ReviewsValue,
} from '../components/moduleExtraEditors'
import { LatestVideoEditor, type LatestVideoValue } from '../components/LatestVideoEditor'
import { ListenLinksEditor, SupportMethodsEditor } from '../components/supportListenEditors'
import { newOptionId } from './pollOptions'
import { BRANCHES_MAX, cleanBranches } from '@/modules/profile/lib/branches'
import { BranchesEditor, FilesEditor, PollOptionsEditor, type BranchInput, VideoListEditor, type FileInput, type PollOptionInput, type VideoInput } from '../components/v2Editors'
import { inspectFeedUrl } from '@/modules/profile/lib/podcast'
import { readEvents, validEventId, type EventItem } from '@/modules/profile/lib/events'
import { FAQ_MAX, readFaq, validFaqId, type FaqItem } from '@/modules/profile/lib/faq'
import { COUNTDOWN_CTA_MAX, COUNTDOWN_TEXT_MAX, countdownLeft, countdownTarget } from '@/modules/profile/lib/countdown'
import { FaqEditor } from '../components/FaqEditor'
import { EventsEditor } from '../components/EventsEditor'
import { AudienceEditor, BrandsEditor, CreditsEditor, MeasurementsEditor, PressEditor, RepresentationEditor, type AudienceValue, type Row } from '../components/portfolioEditors'
import {
  audienceFreshness, MEASURE_CM, MEASURE_TEXT, readAudience, readBrands, readCredits, readMeasurements, readPress, readRepresentation,
} from '@/modules/profile/lib/portfolio'
import { newEvent } from './newEvent'
import { duplicateListenRows, listenErrorText, supportErrorText, type ListenInput, type SupportInput } from './supportListenErrors'

/** Zona horaria del dispositivo de quien edita (los horarios se leen en la del dueño, no en la del visitante) */
import { CURRENCIES, formatPrice } from '../../profile/lib/price'

const deviceTimeZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' } catch { return 'UTC' } }

export type FieldKind = 'text' | 'textarea' | 'url' | 'email' | 'tel' | 'number' | 'select' | 'image' | 'date' | 'time'

export interface FieldDef {
  key: string
  label: string
  kind: FieldKind
  required?: boolean
  placeholder?: string
  /** Se puede cargar también en inglés */
  translatable?: boolean
  options?: { value: string; label: string }[]
  maxLength?: number
  /** El campo vive en `title` del módulo en vez de `content` */
  isTitle?: boolean
  /** Ayuda debajo del campo */
  help?: string
}

type Content = Record<string, unknown>

/** Contexto que algunos tipos necesitan al guardar */
export interface SaveContext {
  /** Zona horaria del negocio vinculado, si hay */
  businessTimezone?: string | null
}

/**
 * Parte del editor que no son campos simples (horarios, fotos, tarjetas, reseñas): su propio estado,
 * cómo se carga del módulo, cómo se valida y cómo se escribe en `content`.
 */
export interface ModuleExtra<S> {
  init: (module: StudioModule | null) => S
  /** Mensaje de error o null */
  validate: (value: S) => string | null
  apply: (value: S, content: Content, ctx: SaveContext) => void
  Editor: ComponentType<ExtraEditorProps<S>>
}

/**
 * Definición de un tipo de módulo en Studio. Registro único (`Record<ModuleType, …>`): el editor, la
 * lista de módulos, la biblioteca y la analítica leen de acá; no hay `if (type === …)` sueltos.
 * El dibujo público está en `profile/components/moduleRegistry.ts`.
 */
export interface ModuleDef {
  type: ModuleType
  label: string
  description: string
  /** Se ofrece en la biblioteca para agregar */
  addable: boolean
  fields: FieldDef[]
  /** Validación extra además de los requeridos. Devuelve el mensaje de error o null. */
  validate?: (values: Record<string, string>) => string | null
  /** Completa valores iniciales (por defecto o derivados del contenido guardado) */
  prefill?: (values: Record<string, string>, content: Content | null) => void
  /** Ajusta `content` al guardar, con datos derivados de los campos */
  finalize?: (content: Content, values: Record<string, string>) => void
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- cada tipo tiene su propio estado
  extra?: ModuleExtra<any>
  /** Texto corto para listar el módulo */
  summary: (content: Content) => string
  /** Nombre cuando el módulo no tiene título (por defecto, el nombre del tipo) */
  fallbackTitle?: (content: Content) => string | null
}

type ModuleSpec = Omit<ModuleDef, 'type' | 'label' | 'description'>

const extra = <S,>(def: ModuleExtra<S>) => def
const text = (v: unknown) => (typeof v === 'string' ? v : '')
const count = (v: unknown) => (Array.isArray(v) ? v.length : 0)
/** Ítems guardados → filas de texto para los editores del portfolio */
const rowsOf = (v: unknown, blank: Row = {}): Row[] => {
  const rows = (Array.isArray(v) ? v : []).filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    .map(x => Object.fromEntries(Object.entries(x).map(([k, val]) => [k, val == null ? '' : String(val)])))
  return rows.length ? rows : [{ ...blank }]
}
const filledRows = (rows: Row[]) => rows.filter(r => Object.entries(r).some(([k, v]) => k !== 'role' && k !== 'platform' && v.trim()))
/** Algún link escrito que no abre */
const badLinks = (rows: Row[], keys: string[]) => rows.some(r => keys.some(k => r[k]?.trim() && !safeHref(r[k])))
const localDay = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

export const SOCIAL_NETWORKS = [
  { value: 'instagram', label: 'Instagram', base: 'https://instagram.com/' },
  { value: 'tiktok',    label: 'TikTok',    base: 'https://tiktok.com/@' },
  { value: 'youtube',   label: 'YouTube',   base: 'https://youtube.com/@' },
  { value: 'facebook',  label: 'Facebook',  base: 'https://facebook.com/' },
  { value: 'linkedin',  label: 'LinkedIn',  base: 'https://linkedin.com/in/' },
  { value: 'x',         label: 'X',         base: 'https://x.com/' },
  { value: 'whatsapp',  label: 'WhatsApp',  base: 'https://wa.me/' },
  { value: 'threads',   label: 'Threads',   base: 'https://www.threads.net/@' },
  { value: 'bluesky',   label: 'Bluesky',   base: 'https://bsky.app/profile/' },
  { value: 'telegram',  label: 'Telegram',  base: 'https://t.me/' },
  { value: 'pinterest', label: 'Pinterest', base: 'https://pinterest.com/' },
  { value: 'snapchat',  label: 'Snapchat',  base: 'https://snapchat.com/add/' },
  { value: 'twitch',    label: 'Twitch',    base: 'https://twitch.tv/' },
  { value: 'kick',      label: 'Kick',      base: 'https://kick.com/' },
  { value: 'spotify',   label: 'Spotify',   base: 'https://open.spotify.com/user/' },
  { value: 'soundcloud', label: 'SoundCloud', base: 'https://soundcloud.com/' },
  { value: 'github',    label: 'GitHub',    base: 'https://github.com/' },
  { value: 'behance',   label: 'Behance',   base: 'https://behance.net/' },
  { value: 'dribbble',  label: 'Dribbble',  base: 'https://dribbble.com/' },
  { value: 'reddit',    label: 'Reddit',    base: 'https://reddit.com/user/' },
  { value: 'discord',   label: 'Discord',   base: 'https://discord.gg/' },
  { value: 'line',      label: 'LINE',      base: 'https://line.me/ti/p/~' },
  { value: 'vk',        label: 'VK',        base: 'https://vk.com/' },
]

/** "@usuario" o URL completa → URL de la red. */
export function socialUrl(network: string, handle: string): string | null {
  const v = handle.trim()
  if (!v) return null
  const net = SOCIAL_NETWORKS.find(n => n.value === network)
  if (network === 'whatsapp') return whatsappNeedsCountry(v) ? null : whatsappHref(v)
  // Link entero, con o sin https:// ("instagram.com/ana", "www.tiktok.com/@ana"): se usa tal cual
  if (!net || /^https?:\/\//i.test(v) || /^[^@\s/]+\.[a-z]{2,}\//i.test(v)) return safeHref(v)
  const clean = v.replace(/^@+/, '').replace(/\/+$/, '')
  // Un usuario no tiene espacios ni barras: "ana perez" no abre ningún perfil
  return clean && /^[\p{L}\p{N}._-]+$/u.test(clean) ? net.base + clean : null
}

const urlOk = (v: string | undefined) => !v || !!safeHref(v)

/** Grupos de la biblioteca "Agregar un módulo" (títulos en `modules.libraryGroups`) */
export type ModuleGroup = 'basics' | 'content' | 'contact' | 'portfolio' | 'bio'

/**
 * En qué grupo de la biblioteca va cada tipo, en el orden en que se muestran. Todo tipo que se puede agregar está en
 * un solo grupo (lo verifica tests/unit/moduleGroups.test.ts); contact_card no se agrega (se maneja desde Compartir).
 */
export const MODULE_GROUPS: readonly { id: ModuleGroup; types: readonly ModuleType[] }[] = [
  { id: 'basics', types: ['link', 'link_group', 'social', 'featured_action', 'text', 'image', 'gallery'] },
  { id: 'content', types: ['media', 'video_gallery', 'cards', 'project', 'portfolio', 'events', 'countdown', 'product', 'testimonials', 'faq', 'poll', 'coupon', 'downloads', 'podcast'] },
  { id: 'contact', types: ['contact', 'contact_form', 'location', 'hours'] },
  { id: 'portfolio', types: ['measurements', 'audience', 'brands', 'press', 'credits', 'representation'] },
  { id: 'bio', types: ['latest_video', 'listen_on', 'support', 'subscribe', 'collab'] },
]

/** La biblioteca por grupos: sólo lo que se puede agregar (respeta los interruptores de FEATURES); sin grupos vacíos */
export function libraryGroups(catalog: readonly ModuleDef[]): { id: ModuleGroup; defs: ModuleDef[] }[] {
  const byType = new Map(catalog.filter(d => d.addable).map(d => [d.type, d]))
  return MODULE_GROUPS
    .map(g => ({ id: g.id, defs: g.types.map(type => byType.get(type)).filter((d): d is ModuleDef => !!d) }))
    .filter(g => g.defs.length > 0)
}

const catalogCache = new WeakMap<StudioDict, ModuleDef[]>()

/** Catálogo de módulos con los textos en el idioma activo (en el orden de la biblioteca). */
export function buildCatalog(t: StudioDict): ModuleDef[] {
  const hit = catalogCache.get(t)
  if (hit) return hit
  const c = t.catalog
  const f = c.fields
  const p = c.placeholders
  const v = c.validation
  const e = t.editor
  const sm = c.summary

  const specs: Record<ModuleType, ModuleSpec> = {
    link: {
      addable: true,
      fields: [
        { key: 'title', label: f.title, kind: 'text', required: true, translatable: true, isTitle: true, maxLength: 120, placeholder: p.linkTitle },
        { key: 'url', label: f.url, kind: 'url', required: true, placeholder: 'https://…' },
        { key: 'subtitle', label: f.subtitle, kind: 'text', translatable: true, maxLength: 120 },
        { key: 'image_url', label: f.imageOptional, kind: 'image' },
        { key: 'style', label: f.style, kind: 'select', required: true, options: [
          { value: 'button', label: c.styleButton },
          { value: 'card', label: c.styleCard },
          { value: 'highlight', label: c.styleHighlight },
        ] },
      ],
      validate: x => {
        if (!urlOk(x.url)) return v.badUrl
        if (x.style === 'card' && !x.image_url) return v.cardNeedsImage
        return null
      },
      prefill: x => { if (!x.style) x.style = 'button' },
      finalize: content => { if (!content.link_type) content.link_type = 'custom' },
      summary: x => text(x.url),
    },
    social: {
      addable: true,
      fields: [
        { key: 'network', label: f.network, kind: 'select', required: true, options: SOCIAL_NETWORKS.map(n => ({ value: n.value, label: n.label })) },
        { key: 'handle', label: f.handle, kind: 'text', required: true, placeholder: p.handle },
        // La fila de redes muestra "@usuario" debajo de cada ícono si alguna lo pide
        { key: 'show_handle', label: c.showHandleLabel, kind: 'select', options: [
          { value: '', label: c.optNo },
          { value: 'yes', label: c.optYes },
        ] },
      ],
      validate: x => (socialUrl(x.network, x.handle ?? '') ? null
        : x.network === 'whatsapp' && whatsappNeedsCountry(x.handle) ? v.badWhatsapp : v.badHandle),
      // Módulos viejos sin handle: se edita a partir de la URL
      prefill: (x, content) => { if (content && !x.handle) x.handle = text(content.url) },
      finalize: (content, x) => { content.url = socialUrl(x.network, x.handle ?? '') },
      summary: x => text(x.handle) || text(x.url),
      fallbackTitle: x => SOCIAL_NETWORKS.find(n => n.value === text(x.network))?.label ?? sm.social,
    },
    contact: {
      addable: true,
      fields: [
        { key: 'title', label: f.title, kind: 'text', isTitle: true, translatable: true, placeholder: p.contactTitle },
        { key: 'whatsapp', label: f.whatsapp, kind: 'tel', placeholder: '+54 9 341 000 0000' },
        { key: 'phone', label: f.phone, kind: 'tel' },
        { key: 'email', label: f.email, kind: 'email' },
      ],
      validate: x => {
        if (!x.whatsapp && !x.phone && !x.email) return v.contactEmpty
        if (x.whatsapp && (whatsappNeedsCountry(x.whatsapp) || !whatsappHref(x.whatsapp))) return v.badWhatsapp
        if (x.phone && !telHref(x.phone)) return v.badPhone
        if (x.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.email.trim())) return v.badEmail
        return null
      },
      summary: x => [text(x.whatsapp), text(x.phone), text(x.email)].filter(Boolean).join(' · '),
    },
    location: {
      addable: true,
      fields: [
        { key: 'title', label: f.title, kind: 'text', isTitle: true, translatable: true, placeholder: p.locationTitle },
        { key: 'address', label: f.address, kind: 'text', placeholder: p.address },
        { key: 'city', label: f.city, kind: 'text' },
        { key: 'maps_url', label: f.mapsUrl, kind: 'url' },
      ],
      validate: x => {
        if (!x.address && !x.maps_url) return v.locationEmpty
        return urlOk(x.maps_url) ? null : v.badMaps
      },
      // Otras sucursales (opcional): con dos o más, la página ofrece "Ver la más cerca"
      extra: extra<BranchInput[]>({
        init: m => cleanBranches(m?.content.branches),
        validate: list => {
          const filled = list.filter(b => b.name.trim() || b.address.trim() || b.city.trim() || b.maps_url.trim())
          if (filled.some(b => !b.address.trim() && !b.maps_url.trim())) return t.v2.branchEmpty
          return filled.every(b => urlOk(b.maps_url)) ? null : v.badMaps
        },
        apply: (list, content) => {
          const branches = list.filter(b => b.address.trim() || b.maps_url.trim()).slice(0, BRANCHES_MAX).map(b => ({
            name: b.name.trim().slice(0, 60), address: b.address.trim().slice(0, 120), city: b.city.trim().slice(0, 60),
            maps_url: b.maps_url.trim() ? safeHref(b.maps_url) ?? '' : '',
          }))
          if (branches.length) content.branches = branches
          else delete content.branches
        },
        Editor: BranchesEditor,
      }),
      summary: x => {
        const main = [text(x.address), text(x.city)].filter(Boolean).join(', ') || text(x.maps_url)
        const n = count(x.branches)
        return n ? `${main} · ${t.v2.branchesCount(n + 1)}` : main
      },
    },
    text: {
      addable: true,
      fields: [
        { key: 'title', label: f.title, kind: 'text', isTitle: true, translatable: true, maxLength: 120 },
        { key: 'body', label: f.text, kind: 'textarea', required: true, translatable: true, maxLength: 2000, placeholder: c.textFormatHint },
        { key: 'image_url', label: f.imageOptional, kind: 'image' },
        // Qué se ve en la foto, para quien usa un lector de pantalla (sin texto, la foto es decorativa)
        { key: 'image_alt', label: f.alt, kind: 'text', maxLength: 200 },
      ],
      summary: x => text(x.body).slice(0, 80),
    },
    image: {
      addable: true,
      fields: [
        { key: 'url', label: f.image, kind: 'image', required: true },
        { key: 'caption', label: f.caption, kind: 'text', translatable: true, maxLength: 200 },
        { key: 'caption_style', label: c.captionLabel, kind: 'select', options: [
          { value: '', label: c.captionBelow },
          { value: 'over', label: c.captionOver },
        ] },
        { key: 'alt', label: f.alt, kind: 'text', maxLength: 200 },
      ],
      summary: x => text(x.caption) || sm.image,
    },
    featured_action: {
      addable: true,
      fields: [
        { key: 'label', label: f.buttonText, kind: 'text', required: true, translatable: true, maxLength: 60, placeholder: p.featuredLabel },
        { key: 'subtitle', label: c.buttonSubtitle, kind: 'text', translatable: true, maxLength: 60 },
        { key: 'url', label: f.url, kind: 'url', required: true },
      ],
      validate: x => (urlOk(x.url) ? null : v.badUrl),
      summary: x => text(x.url),
      fallbackTitle: x => text(x.label) || sm.button,
    },
    product: {
      addable: true,
      fields: [
        { key: 'name', label: f.name, kind: 'text', required: true, translatable: true, maxLength: 120 },
        { key: 'description', label: f.description, kind: 'textarea', translatable: true, maxLength: 500 },
        { key: 'price', label: f.price, kind: 'number' },
        { key: 'currency', label: f.currency, kind: 'select', options: CURRENCIES.map(c => ({ value: c, label: c })) },
        { key: 'tag', label: f.tag, kind: 'text', translatable: true, maxLength: 30, placeholder: p.tag },
        { key: 'image_url', label: f.image, kind: 'image' },
        { key: 'cta_text', label: f.ctaText, kind: 'text', translatable: true, maxLength: 40 },
        { key: 'cta_url', label: f.ctaUrl, kind: 'url' },
      ],
      validate: x => (urlOk(x.cta_url) ? null : v.badCta),
      summary: x => (typeof x.price === 'number' ? formatPrice(x.price, text(x.currency), 'es') : text(x.description).slice(0, 60)),
      fallbackTitle: x => text(x.name) || sm.product,
    },
    hours: {
      addable: true,
      fields: [],
      extra: extra<WeekSchedule>({
        init: m => (m?.content.schedule as WeekSchedule) ?? {},
        validate: schedule => (WEEK_DAYS.some(d => schedule[d]) ? null : e.hoursEmpty),
        apply: (schedule, content, ctx) => {
          content.schedule = schedule
          content.timezone = text(content.timezone) || ctx.businessTimezone || deviceTimeZone()
        },
        Editor: HoursEditor,
      }),
      summary: () => sm.hours,
    },
    gallery: {
      addable: true,
      fields: [
        // Revista (la primera grande, recortadas parejas) o book (enteras, sin recortar: modelos y fotógrafos)
        { key: 'layout', label: f.layout, kind: 'select', required: true, options: [
          { value: 'grid', label: c.layoutMagazine },
          { value: 'book', label: c.layoutBook },
        ] },
      ],
      prefill: x => { if (!x.layout) x.layout = 'grid' },
      // Revista es lo de siempre: no se guarda (abrir y guardar una galería vieja no la cambia)
      finalize: content => { if (content.layout !== 'book') delete content.layout },
      extra: extra<GalleryItem[]>({
        init: m => (Array.isArray(m?.content.items) ? m.content.items as GalleryItem[] : []),
        validate: items => (items.length ? null : e.galleryEmpty),
        apply: (items, content) => { content.items = items },
        Editor: GalleryEditor,
      }),
      summary: x => sm.photos(count(x.items)),
    },
    cards: {
      addable: true,
      fields: [
        { key: 'title', label: f.sectionTitle, kind: 'text', isTitle: true, translatable: true, maxLength: 80, placeholder: p.cardsTitle },
        { key: 'layout', label: f.layout, kind: 'select', required: true, options: [
          { value: 'carousel', label: c.layoutCarousel },
          { value: 'stack', label: c.layoutStack },
        ] },
      ],
      // "Flyers" (tickets) se retiró: lo que quede así se edita como carrusel (la migración lo pasa a Eventos)
      prefill: x => { if (!x.layout || x.layout === 'tickets') x.layout = 'carousel' },
      extra: extra<CardItem[]>({
        init: m => (Array.isArray(m?.content.items) ? m.content.items as CardItem[] : [{}]),
        validate: items => {
          const filled = items.filter(i => i.title?.trim() || i.image_url)
          if (!filled.length) return e.cardsEmpty
          if (filled.some(i => i.url?.trim() && !safeHref(i.url))) return e.cardsBadLink
          return null
        },
        apply: (items, content) => {
          content.items = items
            .filter(i => i.title?.trim() || i.image_url)
            .map(i => Object.fromEntries(Object.entries({
              image_url: i.image_url, title: i.title?.trim(), subtitle: i.subtitle?.trim(), date: i.date,
              time: /^\d{2}:\d{2}$/.test(i.time ?? '') ? i.time : undefined,
              url: i.url?.trim() ? safeHref(i.url) : undefined,
              en: i.en?.title?.trim() || i.en?.subtitle?.trim() ? { title: i.en?.title?.trim() || undefined, subtitle: i.en?.subtitle?.trim() || undefined } : undefined,
            }).filter(([, val]) => val)))
        },
        Editor: CardsEditor,
      }),
      summary: x => sm.cards(count(x.items), x.layout === 'stack'),
    },
    testimonials: {
      addable: true,
      fields: [
        { key: 'title', label: f.title, kind: 'text', isTitle: true, translatable: true, placeholder: p.reviewsTitle },
      ],
      extra: extra<ReviewsValue>({
        init: m => {
          const g = (m?.content.google ?? {}) as { rating?: number; count?: number; url?: string }
          return {
            items: Array.isArray(m?.content.items) ? m.content.items as ReviewsValue['items'] : [],
            google: { rating: g.rating != null ? String(g.rating) : '', count: g.count != null ? String(g.count) : '', url: g.url ?? '' },
          }
        },
        validate: ({ items, google }) => {
          if (!items.some(r => r.author_name?.trim() && r.text?.trim()) && !google.rating) return e.reviewsEmpty
          const rating = Number(google.rating.replace(',', '.'))
          if (google.rating && (Number.isNaN(rating) || rating < 1 || rating > 5)) return e.googleRange
          if (google.url && !safeHref(google.url)) return e.googleBadLink
          return null
        },
        apply: ({ items, google }, content) => {
          content.items = items
            .filter(r => r.author_name?.trim() && r.text?.trim())
            .map(r => ({ author_name: r.author_name!.trim(), rating: r.rating ?? 5, text: r.text!.trim() }))
          const g: Content = {}
          if (google.rating) g.rating = Number(google.rating.replace(',', '.'))
          if (google.count) g.count = Number(google.count)
          if (google.url) g.url = safeHref(google.url)
          if (Object.keys(g).length) content.google = g
          else delete content.google
        },
        Editor: ReviewsEditor,
      }),
      summary: x => sm.reviews(count(x.items)),
    },
    // Fase 5: guardan sólo ids; la página pública recibe las tarjetas de los proyectos publicados
    project: {
      addable: true,
      fields: [],
      extra: extra<string>({
        init: m => text(m?.content.project_id),
        validate: id => (id ? null : e.projectRequired),
        apply: (id, content) => { content.project_id = id },
        Editor: ProjectPicker,
      }),
      summary: () => sm.project,
    },
    portfolio: {
      addable: true,
      fields: [
        { key: 'title', label: f.sectionTitle, kind: 'text', isTitle: true, translatable: true, maxLength: 80, placeholder: p.portfolioTitle },
      ],
      extra: extra<string[] | null>({
        init: m => (Array.isArray(m?.content.project_ids) && m.content.project_ids.length
          ? (m.content.project_ids as unknown[]).filter((x): x is string => typeof x === 'string') : null),
        validate: ids => (ids && !ids.length ? e.portfolioPickEmpty : null),
        apply: (ids, content) => {
          if (ids) content.project_ids = ids
          else delete content.project_ids
        },
        Editor: PortfolioPicker,
      }),
      summary: x => (Array.isArray(x.project_ids) && x.project_ids.length ? sm.portfolioSome(x.project_ids.length) : sm.portfolioAll),
    },
    link_group: {
      addable: true,
      fields: [
        { key: 'title', label: f.sectionTitle, kind: 'text', isTitle: true, translatable: true, maxLength: 80 },
        { key: 'collapse', label: c.collapseLabel, kind: 'select', options: [
          { value: '', label: c.collapseOpen },
          { value: 'folded', label: c.collapseFolded },
        ] },
      ],
      extra: extra<LinkItemInput[]>({
        init: m => (Array.isArray(m?.content.items) ? m.content.items as LinkItemInput[] : [{}]),
        validate: items => {
          const filled = items.filter(i => i.title?.trim() || i.url?.trim())
          if (!filled.some(i => i.title?.trim() && i.url?.trim())) return e.linksEmpty
          if (filled.some(i => !i.title?.trim() || !safeHref(i.url))) return e.linksBadUrl
          return null
        },
        apply: (items, content) => {
          content.items = items
            .filter(i => i.title?.trim() && safeHref(i.url))
            .map(i => Object.fromEntries(Object.entries({
              title: i.title!.trim(), url: safeHref(i.url), subtitle: i.subtitle?.trim() || undefined,
            }).filter(([, val]) => val)))
        },
        Editor: LinkItemsEditor,
      }),
      summary: x => sm.links(count(x.items)),
    },
    // V1 · etapa 05: formulario de contacto (los mensajes llegan a Studio → Mensajes; no se manda email)
    contact_form: {
      addable: true,
      fields: [
        { key: 'title', label: f.sectionTitle, kind: 'text', isTitle: true, translatable: true, maxLength: 80, placeholder: t.messages.titlePlaceholder },
        { key: 'intro', label: t.messages.intro, kind: 'textarea', translatable: true, maxLength: 200, placeholder: t.messages.introPlaceholder },
      ],
      summary: () => t.messages.moduleSummary,
    },
    // V1.1 · módulos de bio: Colaboraciones (las propuestas llegan a Studio → Mensajes, filtro "Colaboraciones")
    collab: {
      addable: featureOn('bioModules'),
      fields: [
        { key: 'title', label: f.sectionTitle, kind: 'text', isTitle: true, translatable: true, maxLength: 80, placeholder: t.collab.titlePlaceholder },
        { key: 'intro', label: t.collab.intro, kind: 'textarea', translatable: true, maxLength: 200, placeholder: t.collab.introPlaceholder },
        { key: 'rates', label: t.collab.rates, kind: 'text', translatable: true, maxLength: 80, placeholder: t.collab.ratesPlaceholder },
        { key: 'button', label: t.collab.button, kind: 'text', translatable: true, maxLength: 40, placeholder: t.collab.buttonPlaceholder },
      ],
      summary: x => text(x.rates) || t.collab.moduleSummary,
    },
    // V1 · etapa 04: video y música integrados (fachada en la página; el reproductor se carga al tocar)
    media: {
      addable: true,
      fields: [
        { key: 'title', label: f.sectionTitle, kind: 'text', isTitle: true, translatable: true, maxLength: 80 },
      ],
      extra: extra<MediaValue>({
        init: m => ({ url: text(m?.content.url), cover: text(m?.content.cover_url) }),
        validate: ({ url, cover }) => {
          const r = inspectMediaUrl(url)
          if ('error' in r) return t.media.errors[r.error]
          return cover && !safeHref(cover) ? v.badUrl : null
        },
        apply: ({ url, cover }, content) => {
          const embed = parseMediaUrl(url)
          content.url = withWebScheme(url)
          if (embed) { content.provider = embed.provider; content.kind = embed.kind }
          if (cover) content.cover_url = cover
          else delete content.cover_url
        },
        Editor: MediaUrlEditor,
      }),
      summary: x => {
        const embed = parseMediaUrl(x.url)
        return embed ? `${MEDIA_PROVIDER_NAME[embed.provider]} · ${embed.kind === 'video' ? t.media.video : t.media.music}` : ''
      },
    },
    // Módulos de bio (V1.1): "Suscribirse". La lista llega a Studio → Suscriptores; Mycen no le manda nada.
    subscribe: {
      addable: featureOn('bioModules'),
      fields: [
        { key: 'title', label: f.sectionTitle, kind: 'text', isTitle: true, translatable: true, maxLength: 80, placeholder: t.subscribers.titlePlaceholder },
        { key: 'text', label: t.subscribers.textLabel, kind: 'textarea', translatable: true, maxLength: 200, placeholder: t.subscribers.textPlaceholder },
        { key: 'ask_name', label: t.subscribers.askName, kind: 'select', required: true, options: [
          { value: 'no', label: t.subscribers.askNameNo },
          { value: 'yes', label: t.subscribers.askNameYes },
        ] },
        { key: 'button', label: t.subscribers.button, kind: 'text', translatable: true, maxLength: 40, placeholder: t.subscribers.buttonPlaceholder },
      ],
      prefill: (x, content) => { x.ask_name = content?.ask_name === true ? 'yes' : 'no' },
      finalize: (content, x) => { content.ask_name = x.ask_name === 'yes' },
      summary: () => t.subscribers.moduleSummary,
    },
    // Bio: el video más nuevo de un canal de YouTube (lo trae /api/youtube-latest; no hace falta volver a publicar)
    latest_video: {
      addable: featureOn('bioModules'),
      fields: [
        { key: 'title', label: f.sectionTitle, kind: 'text', isTitle: true, translatable: true, maxLength: 80 },
      ],
      extra: extra<LatestVideoValue>({
        init: m => ({ url: text(m?.content.url), showTitle: m?.content.show_title !== false, count: m?.content.count === 3 ? 3 : 1 }),
        validate: v => {
          const r = inspectChannelUrl(v.url)
          return 'error' in r ? t.latestVideo.errors[r.error] : null
        },
        apply: (v, content) => {
          delete content.channel_id
          delete content.handle
          content.url = v.url.trim()
          Object.assign(content, parseChannelUrl(v.url) ?? {})
          content.show_title = v.showTitle
          content.count = v.count
        },
        Editor: LatestVideoEditor,
      }),
      summary: x => {
        const ref = parseChannelUrl(x.url)
        return ref ? `YouTube · ${'handle' in ref ? ref.handle : ref.channel_id}` : ''
      },
    },
    // ── Entrega 2 ──
    poll: {
      addable: featureOn('modulesV2'),
      fields: [
        { key: 'title', label: t.v2.pollQuestion, kind: 'text', isTitle: true, required: true, translatable: true, maxLength: 140 },
      ],
      extra: extra<PollOptionInput[]>({
        init: m => {
          const saved = (Array.isArray(m?.content.options) ? m!.content.options as PollOptionInput[] : [])
            .filter(o => o && /^[a-z0-9]{1,16}$/.test(o.id)).map(o => ({ id: o.id, label: text(o.label) }))
          while (saved.length < 2) saved.push({ id: newOptionId(), label: '' })
          return saved
        },
        validate: opts => (opts.filter(o => o.label.trim()).length < 2 ? t.v2.pollNeedTwo : null),
        // Los ids no cambian al editar: los votos siguen siendo de su opción
        apply: (opts, content) => { content.options = opts.filter(o => o.label.trim()).slice(0, 6).map(o => ({ id: o.id, label: o.label.trim().slice(0, 60) })) },
        Editor: PollOptionsEditor,
      }),
      summary: x => (Array.isArray(x.options) ? (x.options as PollOptionInput[]).map(o => o.label).join(' · ') : ''),
    },
    downloads: {
      addable: featureOn('modulesV2'),
      fields: [
        { key: 'title', label: f.sectionTitle, kind: 'text', isTitle: true, translatable: true, maxLength: 80 },
      ],
      extra: extra<FileInput[]>({
        init: m => (Array.isArray(m?.content.items) && m!.content.items.length ? m!.content.items as FileInput[] : [{ title: '', url: '' }]),
        validate: items => (items.some(i => i.url && i.title.trim()) ? null : t.v2.fileEmpty),
        apply: (items, content) => {
          content.items = items.filter(i => i.url && i.title.trim() && /^https:\/\//.test(i.url))
            .map(i => ({ title: i.title.trim().slice(0, 80), url: i.url, ...(i.size ? { size: i.size } : {}) }))
        },
        Editor: FilesEditor,
      }),
      summary: x => (Array.isArray(x.items) ? (x.items as FileInput[]).map(i => i.title).join(' · ') : ''),
    },
    coupon: {
      addable: featureOn('modulesV2'),
      fields: [
        { key: 'title', label: f.title, kind: 'text', isTitle: true, translatable: true, maxLength: 80 },
        { key: 'code', label: t.v2.couponCode, kind: 'text', required: true, maxLength: 40, placeholder: 'OLIVIA10' },
        { key: 'text', label: t.v2.couponText, kind: 'textarea', translatable: true, maxLength: 140 },
        { key: 'expires', label: t.v2.couponExpires, kind: 'date' },
        { key: 'url', label: t.v2.couponUrl, kind: 'url' },
      ],
      validate: x => {
        if (!/^[A-Za-z0-9_-]{2,40}$/.test((x.code ?? '').trim())) return t.v2.couponBad
        return urlOk(x.url) ? null : v.badUrl
      },
      finalize: content => { if (typeof content.code === 'string') content.code = content.code.trim() },
      summary: x => text(x.code),
    },
    video_gallery: {
      addable: featureOn('modulesV2'),
      fields: [
        { key: 'title', label: f.sectionTitle, kind: 'text', isTitle: true, translatable: true, maxLength: 80 },
      ],
      extra: extra<VideoInput[]>({
        init: m => (Array.isArray(m?.content.items) && m!.content.items.length
          ? (m!.content.items as VideoInput[]).map(i => ({ url: text(i.url), title: text(i.title) }))
          : [{ url: '', title: '' }, { url: '', title: '' }]),
        validate: items => {
          const filled = items.filter(i => i.url.trim())
          if (!filled.length) return t.v2.videoEmpty
          return filled.every(i => parseMediaUrl(withWebScheme(i.url.trim()))?.kind === 'video') ? null : t.v2.videoBad
        },
        apply: (items, content) => {
          content.items = items.filter(i => i.url.trim()).slice(0, 12)
            .map(i => ({ url: withWebScheme(i.url.trim()), ...(i.title.trim() ? { title: i.title.trim().slice(0, 100) } : {}) }))
        },
        Editor: VideoListEditor,
      }),
      summary: x => sm.links(count(x.items)),
    },
    podcast: {
      addable: featureOn('modulesV2'),
      fields: [
        { key: 'title', label: f.sectionTitle, kind: 'text', isTitle: true, translatable: true, maxLength: 80 },
        { key: 'feed', label: t.v2.podFeed, kind: 'url', required: true, placeholder: 'https://anchor.fm/s/…/podcast/rss' },
        { key: 'count', label: t.v2.podCount, kind: 'select', required: true, options: [
          { value: '1', label: '1' }, { value: '3', label: '3' }, { value: '5', label: '5' },
        ] },
      ],
      validate: x => ('error' in inspectFeedUrl(x.feed) ? t.v2.podBad : null),
      prefill: x => { if (!x.count) x.count = '3' },
      finalize: content => { content.count = Number(content.count) || 3 },
      summary: x => text(x.feed).replace(/^https:\/\//, ''),
    },
    // Eventos (ticketera para productoras): flyer, datos, descripción (ficha del evento) y link de entradas
    events: {
      addable: featureOn('eventsModule'),
      fields: [
        { key: 'title', label: f.sectionTitle, kind: 'text', isTitle: true, translatable: true, maxLength: 80, placeholder: t.events.titlePlaceholder },
      ],
      extra: extra<EventItem[]>({
        init: m => (Array.isArray(m?.content.items) && m!.content.items.length
          ? (m!.content.items as EventItem[]).map(i => ({ ...i, id: validEventId(i?.id) ? i.id : newEvent().id }))
          : [newEvent()]),
        validate: items => {
          const filled = items.filter(i => i.title?.trim() || i.image_url)
          if (!filled.length) return t.events.empty
          if (filled.some(i => i.url?.trim() && !safeHref(i.url))) return t.events.badLink
          return null
        },
        apply: (items, content) => {
          content.items = readEvents(items
            .filter(i => i.title?.trim() || i.image_url)
            .map(i => ({ ...i, url: i.url?.trim() ? safeHref(i.url) ?? undefined : undefined })))
        },
        Editor: EventsEditor,
      }),
      summary: x => t.events.summary(count(x.items)),
    },
    // Portfolio profesional: lo que no se carga no se muestra; la página vuelve a validar todo (profile/lib/portfolio.ts)
    measurements: {
      addable: featureOn('portfolioModules'),
      fields: [{ key: 'title', label: f.sectionTitle, kind: 'text', isTitle: true, translatable: true, maxLength: 80 }],
      extra: extra<Row>({
        init: m => Object.fromEntries([...MEASURE_CM, ...MEASURE_TEXT].map(k => [k, m?.content[k] == null ? '' : String(m.content[k])])),
        validate: x => {
          const shown = readMeasurements(x)
          if (MEASURE_CM.some(k => x[k]?.trim() && !shown.some(s => s.key === k))) return t.portfolio.measureBad
          return shown.length ? null : t.portfolio.measuresEmpty
        },
        apply: (x, content) => {
          for (const k of [...MEASURE_CM, ...MEASURE_TEXT]) delete content[k]
          for (const m of readMeasurements(x)) content[m.key] = m.cm ?? m.text
        },
        Editor: MeasurementsEditor,
      }),
      summary: x => t.portfolio.summary(readMeasurements(x).length),
    },
    audience: {
      addable: featureOn('portfolioModules'),
      fields: [{ key: 'title', label: f.sectionTitle, kind: 'text', isTitle: true, translatable: true, maxLength: 80 }],
      extra: extra<AudienceValue>({
        init: m => ({ as_of: text(m?.content.as_of) || localDay(), items: rowsOf(m?.content.items, { platform: 'instagram' }) }),
        validate: x => {
          if (!readAudience({ items: x.items }).length) return t.portfolio.audienceEmpty
          if (audienceFreshness(x.as_of) === 'missing') return t.portfolio.asOfMissing
          return badLinks(x.items, ['url']) ? t.portfolio.badLink : null
        },
        apply: (x, content) => { content.as_of = x.as_of; content.items = readAudience({ items: x.items }) },
        Editor: AudienceEditor,
      }),
      summary: x => [text(x.as_of), t.portfolio.summary(count(x.items))].filter(Boolean).join(' · '),
    },
    brands: {
      addable: featureOn('portfolioModules'),
      fields: [{ key: 'title', label: f.sectionTitle, kind: 'text', isTitle: true, translatable: true, maxLength: 80 }],
      extra: extra<Row[]>({
        init: m => rowsOf(m?.content.items),
        validate: rows => (!readBrands({ items: filledRows(rows) }).length ? t.portfolio.brandsEmpty : badLinks(rows, ['url']) ? t.portfolio.badLink : null),
        apply: (rows, content) => { content.items = readBrands({ items: filledRows(rows) }) },
        Editor: BrandsEditor,
      }),
      summary: x => t.portfolio.summary(count(x.items)),
    },
    press: {
      addable: featureOn('portfolioModules'),
      fields: [{ key: 'title', label: f.sectionTitle, kind: 'text', isTitle: true, translatable: true, maxLength: 80 }],
      extra: extra<Row[]>({
        init: m => rowsOf(m?.content.items),
        validate: rows => {
          const filled = filledRows(rows)
          if (!filled.length || readPress({ items: filled }).length < filled.length) return t.portfolio.pressEmpty
          return badLinks(rows, ['url']) ? t.portfolio.badLink : null
        },
        apply: (rows, content) => { content.items = readPress({ items: filledRows(rows) }) },
        Editor: PressEditor,
      }),
      summary: x => t.portfolio.summary(count(x.items)),
    },
    credits: {
      addable: featureOn('portfolioModules'),
      fields: [{ key: 'title', label: f.sectionTitle, kind: 'text', isTitle: true, translatable: true, maxLength: 80 }],
      extra: extra<Row[]>({
        init: m => rowsOf(m?.content.items),
        validate: rows => {
          const filled = filledRows(rows)
          if (!filled.length || readCredits({ items: filled }).length < filled.length) return t.portfolio.creditsEmpty
          return badLinks(rows, ['url']) ? t.portfolio.badLink : null
        },
        apply: (rows, content) => { content.items = readCredits({ items: filledRows(rows) }) },
        Editor: CreditsEditor,
      }),
      summary: x => t.portfolio.summary(count(x.items)),
    },
    representation: {
      addable: featureOn('portfolioModules'),
      fields: [{ key: 'title', label: f.sectionTitle, kind: 'text', isTitle: true, translatable: true, maxLength: 80 }],
      extra: extra<Row[]>({
        init: m => rowsOf(m?.content.items, { role: 'agency' }),
        validate: rows => {
          const filled = filledRows(rows)
          if (!filled.length || readRepresentation({ items: filled }).length < filled.length) return t.portfolio.repEmpty
          for (const r of filled) {
            const ok = readRepresentation({ items: [r] })[0]
            if (r.email?.trim() && !ok?.email) return t.portfolio.badEmail
            if (r.phone?.trim() && !ok?.phone) return t.portfolio.badPhone
          }
          return badLinks(rows, ['url']) ? t.portfolio.badLink : null
        },
        apply: (rows, content) => { content.items = readRepresentation({ items: filledRows(rows) }) },
        Editor: RepresentationEditor,
      }),
      summary: x => t.portfolio.summary(count(x.items)),
    },
    // V1.1 · Preguntas frecuentes: plegables con pregunta, respuesta (texto con formato seguro) y, si se quiere, inglés
    faq: {
      addable: featureOn('faqCountdown'),
      fields: [
        { key: 'title', label: f.sectionTitle, kind: 'text', isTitle: true, translatable: true, maxLength: 80, placeholder: t.faqCd.faqTitlePlaceholder },
      ],
      extra: extra<FaqItem[]>({
        init: m => {
          const saved = Array.isArray(m?.content.items) ? (m!.content.items as FaqItem[]) : []
          return saved.length
            ? saved.map(i => ({ ...i, id: validFaqId(i?.id) ? i.id : newOptionId(), q: text(i?.q), a: text(i?.a) }))
            : [{ id: newOptionId(), q: '', a: '' }]
        },
        // Una pregunta sin respuesta (o al revés) no se guarda callada: se avisa
        validate: items => (readFaq(items).length && !items.some(i => !!i.q.trim() !== !!i.a.trim()) ? null : t.faqCd.empty),
        apply: (items, content) => { content.items = readFaq(items).slice(0, FAQ_MAX) },
        Editor: FaqEditor,
      }),
      summary: x => t.faqCd.summary(readFaq(x.items).length),
    },
    // V1.1 · Contador: "Faltan N días" hasta una fecha y hora (en la zona de quien lo carga); al llegar, no se muestra
    countdown: {
      addable: featureOn('faqCountdown'),
      fields: [
        { key: 'title', label: f.title, kind: 'text', isTitle: true, translatable: true, maxLength: 80, placeholder: t.faqCd.titlePlaceholder },
        { key: 'date', label: t.faqCd.date, kind: 'date', required: true, help: t.faqCd.help },
        { key: 'time', label: t.faqCd.time, kind: 'time' },
        { key: 'text', label: t.faqCd.text, kind: 'textarea', translatable: true, maxLength: COUNTDOWN_TEXT_MAX },
        { key: 'url', label: t.faqCd.url, kind: 'url', placeholder: 'https://…' },
        { key: 'cta', label: t.faqCd.cta, kind: 'text', translatable: true, maxLength: COUNTDOWN_CTA_MAX, placeholder: t.faqCd.ctaPlaceholder },
      ],
      validate: x => {
        if (!countdownLeft(countdownTarget(x.date, x.time, deviceTimeZone()), Date.now())) return t.faqCd.badDate
        if (!urlOk(x.url)) return v.badUrl
        if (x.url?.trim() && !x.cta?.trim()) return t.faqCd.needsCta
        return null
      },
      finalize: content => {
        content.timezone = deviceTimeZone()
        if (!text(content.time)) delete content.time
      },
      summary: x => (countdownLeft(countdownTarget(x.date, x.time, x.timezone), Date.now())
        ? [text(x.date), text(x.time)].filter(Boolean).join(' ')
        : t.faqCd.done),
    },
    // V1.1 · Apoyame: links de pago y alias/Pix para copiar (Mycen no cobra ni procesa pagos)
    support: {
      addable: featureOn('bioModules'),
      fields: [
        { key: 'title', label: f.sectionTitle, kind: 'text', isTitle: true, translatable: true, maxLength: 80, placeholder: t.support.titlePlaceholder },
        { key: 'message', label: t.support.message, kind: 'textarea', translatable: true, maxLength: SUPPORT_MESSAGE_MAX, placeholder: t.support.messagePlaceholder },
        { key: 'amounts', label: t.support.amounts, kind: 'text', translatable: true, maxLength: SUPPORT_AMOUNTS_MAX, placeholder: t.support.amountsPlaceholder },
      ],
      validate: x => ((x.message ?? '').length > SUPPORT_MESSAGE_MAX || (x.amounts ?? '').length > SUPPORT_AMOUNTS_MAX ? t.support.errors.too_long : null),
      extra: extra<SupportInput[]>({
        init: m => {
          const saved = Array.isArray(m?.content.methods) ? m.content.methods as Partial<SupportMethod>[] : []
          const items = saved.map(x => ({ kind: isSupportKind(x.kind) ? x.kind : 'link', value: text(x.value), label: text(x.label) }))
          return items.length ? items : [{ kind: 'mercadopago', value: '', label: '' }]
        },
        validate: items => {
          const filled = items.filter(i => i.value.trim() || i.label.trim())
          if (!filled.length) return t.support.errors.none
          for (const [n, i] of items.entries()) {
            if (!i.value.trim() && !i.label.trim()) continue
            const err = checkSupportMethod(i)
            if (err) return `${t.support.methodN(n + 1)}: ${supportErrorText(t, err, i.kind)}`
          }
          return null
        },
        apply: (items, content) => {
          content.methods = items.map(i => normalizeSupportMethod(i)).filter((m): m is SupportMethod => !!m).slice(0, SUPPORT_MAX_METHODS)
        },
        Editor: SupportMethodsEditor,
      }),
      summary: x => t.support.summary(count(x.methods)),
    },
    // V1.1 · Escuchá en: canción o disco con un link por plataforma (sin reproductores ni íconos de terceros)
    listen_on: {
      addable: featureOn('bioModules'),
      fields: [
        { key: 'title', label: t.listenOn.titleLabel, kind: 'text', isTitle: true, required: true, maxLength: LISTEN_TITLE_MAX, placeholder: t.listenOn.titlePlaceholder },
        { key: 'artist', label: t.listenOn.artist, kind: 'text', maxLength: LISTEN_ARTIST_MAX },
        { key: 'cover_url', label: t.listenOn.cover, kind: 'image' },
      ],
      validate: x => (x.cover_url && !safeHref(x.cover_url) ? v.badUrl : null),
      extra: extra<ListenInput[]>({
        init: m => {
          const saved = Array.isArray(m?.content.links) ? m.content.links as Partial<ListenLink>[] : []
          const items = saved.map(x => ({ url: text(x.url) }))
          return items.length ? items : [{ url: '' }]
        },
        validate: items => {
          if (!items.some(i => i.url.trim())) return t.listenOn.errors.none
          const dup = duplicateListenRows(items)
          for (const [n, i] of items.entries()) {
            if (!i.url.trim()) continue
            const err = checkListenLink(i.url) ?? (dup.has(n) ? 'duplicate' : null)
            if (err) return `${t.listenOn.linkN(n + 1)}: ${listenErrorText(t, err, i.url)}`
          }
          return null
        },
        apply: (items, content) => {
          content.links = items.flatMap(i => {
            const platform = detectListenPlatform(i.url)
            const url = platform ? listenHref(platform, i.url) : null
            return platform && url ? [{ platform, url }] : []
          })
        },
        Editor: ListenLinksEditor,
      }),
      summary: x => [text(x.artist), t.listenOn.summary(count(x.links))].filter(Boolean).join(' · '),
    },
    // Se edita en Mi identidad → tarjeta de contacto; en la página es el botón "Guardar contacto"
    contact_card: { addable: false, fields: [], summary: () => '' },
  }

  const list = (Object.keys(specs) as ModuleType[]).map(type => ({
    type, ...(c.types[type] ?? { label: type, description: '' }), ...specs[type],
  }))
  catalogCache.set(t, list)
  return list
}

export function moduleDef(type: ModuleType, t: StudioDict): ModuleDef {
  const catalog = buildCatalog(t)
  return catalog.find(d => d.type === type) ?? catalog[0]
}

type ModuleLike = { type: ModuleType; title: string | null; content: Record<string, unknown> }

/** Texto corto para listar un módulo en Studio. */
export function moduleSummary(m: ModuleLike, t: StudioDict): string {
  return buildCatalog(t).find(d => d.type === m.type)?.summary(m.content) ?? ''
}

export function moduleDisplayTitle(m: ModuleLike, t: StudioDict): string {
  if (m.title) return m.title
  const def = moduleDef(m.type, t)
  return def.fallbackTitle?.(m.content) || def.label
}
