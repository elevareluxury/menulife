import { lazy, Suspense, useState } from 'react'
import { ArrowUpRight, ChevronDown, Clock, Mail, MapPin, MessageCircle, Navigation, Phone } from 'lucide-react'
import type { ProfileLang, ProfileModule, WeekSchedule } from '../lib/profileTypes'
import { tr, trLabel, ui } from '../lib/profileI18n'
import { isExternal, safeHref, telHref, whatsappHref } from '../lib/safeUrl'
import { dayBar, hoursStatus, todayKey, WEEK_DAYS } from '../lib/schedule'
import { urlKey } from '../lib/clickKeys'
import { formatPrice } from '../lib/price'
import { SocialIcon } from './SocialIcon'
import { SafeImage } from './SafeImage'
import { CountUp } from './CountUp'
// El visor baja recién cuando alguien abre una foto
const Lightbox = lazy(() => import('./Lightbox').then(m => ({ default: m.Lightbox })))
import { richText } from '../lib/richText'
import { cleanBranches, type Branch } from '../lib/branches'
import { mapLinks } from '../lib/mapLinks'
import { cardsToEvents } from '../lib/events'
const Branches = lazy(() => import('./Branches').then(m => ({ default: m.Branches })))
// Tarjetas con el diseño viejo "Flyers" (retirado): se muestran con el módulo Eventos hasta volver a publicar
const EventsModule = lazy(() => import('./EventsModule').then(m => ({ default: m.EventsModule })))
import { NETWORK_LABELS, networkFromUrl } from '../lib/networks'
import { generateHuella, huellaToSvg } from '@/lib/huella'
import { useProfileModule } from './profileModuleContext'

/** Título de una colección sin tarjeta (carruseles y listas de tarjetas): el mismo estilo que el de las tarjetas, a la
 *  altura de su texto, y la cantidad al lado cuando hay más de una. */
export function SectionTitle({ heading, count }: { heading: string; count?: number }) {
  if (!heading) return null
  return (
    <h2 className="mp-card-title mp-section-title">
      {heading}
      {count != null && count > 1 && <span className="mp-section-count" aria-hidden="true">{count}</span>}
    </h2>
  )
}

export interface ModuleProps {
  module: ProfileModule
  lang: ProfileLang
  /** Toque en un botón del módulo; `item` = clave del botón cuando el módulo tiene varios (lib/clickKeys) */
  onAction: (moduleId: string, item?: string) => void
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '')

function linkProps(href: string) {
  return isExternal(href) ? { target: '_blank', rel: 'noopener noreferrer nofollow ugc' } : {}
}

// ── Link ────────────────────────────────────────────────────────────────────

export function LinkModule({ module, lang, onAction }: ModuleProps) {
  const href = safeHref(module.content.url)
  if (!href) return null
  const title = tr(module.title, module.translations, 'title', lang) || href
  const subtitle = tr(str(module.content.subtitle), module.translations, 'subtitle', lang)
  const image = safeHref(module.content.image_url)
  // Sin red elegida (link común): se reconoce por el dominio (Instagram, YouTube, WhatsApp…); si no, la inicial
  const savedType = str(module.content.link_type)
  const linkType = !savedType || savedType === 'custom' || savedType === 'website' ? networkFromUrl(href) || savedType : savedType

  // Estilo "tarjeta": foto grande arriba, título abajo
  if (module.content.style === 'card' && image) {
    return (
      <a className="mp-link-card" href={href} {...linkProps(href)} onClick={() => onAction(module.id)}>
        <SafeImage className="mp-link-card-img" sizing="column" src={image} alt="" loading="lazy" />
        <span className="mp-link-card-body">
          <span className="mp-link-title">{title}</span>
          {subtitle && <span className="mp-link-sub" style={{ whiteSpace: 'normal' }}>{subtitle}</span>}
        </span>
      </a>
    )
  }

  return (
    <LinkRow href={href} title={title} subtitle={subtitle} image={image} linkType={linkType}
      highlight={module.content.style === 'highlight'} onClick={() => onAction(module.id)} />
  )
}

/** Link sin red reconocida (web suelta): una mini huella del perfil sobre el acento (antes, la inicial del título en
 *  un cuadrado, que se veía improvisada); sin contexto (fuera del perfil), la inicial */
const isGenericLink = (type?: string) => !type || type === 'website' || type === 'link' || type === 'custom'
const miniHuellas = new Map<string, string>()
function miniHuella(seed: string, variant: Parameters<typeof generateHuella>[1]): string {
  const key = `${seed}|${variant}`
  let svg = miniHuellas.get(key)
  if (!svg) {
    svg = huellaToSvg(generateHuella(seed, variant), { colorA: 'currentColor', colorB: 'currentColor', size: 40 })
    miniHuellas.set(key, svg)
  }
  return svg
}
function LinkGlyph({ type, title }: { type?: string; title: string }) {
  const ctx = useProfileModule()
  if (!isGenericLink(type)) return <SocialIcon network={type ?? ''} />
  if (ctx) return <span className="mp-link-huella" aria-hidden="true" dangerouslySetInnerHTML={{ __html: miniHuella(ctx.seed, ctx.variant) }} />
  const initial = Array.from(title.replace(/^https?:\/\/(www\.)?/i, '').trim())[0]?.toLocaleUpperCase() ?? ''
  return initial ? <span aria-hidden="true">{initial}</span> : <SocialIcon network={type ?? ''} />
}

/** Fila de link: ícono o miniatura, título, detalle y flecha. `highlight` = link destacado (color de acento). */
function LinkRow({ href, title, subtitle, image, linkType, highlight, onClick }: {
  href: string; title: string; subtitle?: string; image?: string | null; linkType?: string; highlight?: boolean; onClick: () => void
}) {
  return (
    <a className={`mp-link${highlight ? ' is-highlight' : ''}`} href={href} {...linkProps(href)} onClick={onClick}>
      <span className={`mp-link-icon${!image && isGenericLink(linkType) ? ' is-initial' : ''}`}>
        {image
          ? <SafeImage sizing="thumb" src={image} alt="" loading="lazy" fallback={<LinkGlyph type={linkType} title={title} />} />
          : <LinkGlyph type={linkType} title={title} />}
      </span>
      <span className="mp-link-body">
        <span className="mp-link-title">{title}</span>
        {subtitle && <span className="mp-link-sub">{subtitle}</span>}
      </span>
      <ArrowUpRight className="mp-link-arrow" size={18} aria-hidden="true" />
    </a>
  )
}

// ── Grupo de links (Fase 7) ─────────────────────────────────────────────────

interface LinkItem { title?: string; url?: string; subtitle?: string }

export function LinkGroupModule({ module, lang, onAction }: ModuleProps) {
  const items = (Array.isArray(module.content.items) ? module.content.items as LinkItem[] : [])
    .map(i => ({ ...i, href: safeHref(i?.url) }))
    .filter((i): i is LinkItem & { href: string } => !!i.href && !!str(i.title))
  if (!items.length) return null
  const heading = tr(module.title, module.translations, 'title', lang)
  // Títulos cortos (hasta 20 letras): tarjetas de a dos con el ícono grande de cada sitio, como baldosas (antes, una
  // lista con líneas que parecía un menú de configuración). Con títulos largos, la lista de siempre.
  const grid = items.length >= 2 && items.every(i => Array.from(str(i.title)).length <= 20)
  const rows = (
    <div className={`mp-link-group-rows${grid ? ' is-grid' : ''}`}>
      {items.map((i, n) => (
        <LinkRow key={i.href + n} href={i.href} title={str(i.title)} subtitle={str(i.subtitle)} linkType={networkFromUrl(i.href)}
          onClick={() => onAction(module.id, urlKey(i.url))} />
      ))}
    </div>
  )
  // Plegable (lo elige el dueño): el título abre y cierra la lista; sin título, "Links"
  if (module.content.collapse === 'folded') {
    return (
      <details className="mp-link-group is-folding">
        <summary className="mp-card-title mp-link-group-title">
          <span>{heading || ui(lang).links}</span>
          <span className="mp-link-group-count">{items.length}</span>
          <ChevronDown size={18} aria-hidden="true" className="mp-link-group-chevron" />
        </summary>
        {rows}
      </details>
    )
  }
  return (
    <section className="mp-link-group" aria-label={heading || ui(lang).links}>
      {heading && <h2 className="mp-card-title mp-link-group-title">{heading}</h2>}
      {rows}
    </section>
  )
}

// ── Social (se agrupan las redes consecutivas en una fila) ───────────────────

/** "@usuario" para mostrar debajo del ícono (WhatsApp y links largos muestran el nombre de la red) */
function socialHandleLabel(network: string, handle: string): string {
  const h = handle.trim()
  if (!h || network === 'whatsapp' || /[/\s]/.test(h) || /^https?:/i.test(h)) return NETWORK_LABELS[network] ?? network
  return h.startsWith('@') ? h : `@${h}`
}

export function SocialRow({ modules, lang, onAction }: { modules: ProfileModule[]; lang: ProfileLang; onAction: (id: string) => void }) {
  const items = modules
    .map(m => ({ m, href: safeHref(m.content.url), network: str(m.content.network) }))
    .filter((x): x is { m: ProfileModule; href: string; network: string } => !!x.href)
  if (!items.length) return null
  // Con más de 6 redes, filas parejas (4 y 4, no 6 y 2); sin scroll de costado en la página pública
  const rowsNeeded = Math.ceil(items.length / 6)
  const cols = Math.ceil(items.length / rowsNeeded)
  const withHandle = items.some(x => x.m.content.show_handle === 'yes')
  return (
    <nav className={`mp-socials${withHandle ? ' has-handles' : ''}`} aria-label={ui(lang).socials}
      style={items.length > 6 ? { gridTemplateColumns: `repeat(${cols}, auto)` } : undefined} data-many={items.length > 6 || undefined}>
      {items.map(({ m, href, network }) => {
        const name = NETWORK_LABELS[network] ?? m.title ?? network
        const handle = withHandle ? socialHandleLabel(network, str(m.content.handle)) : ''
        return (
          <a key={m.id} className="mp-social" href={href} {...linkProps(href)}
            aria-label={handle && handle !== name ? `${name} ${handle}` : name}
            onClick={() => onAction(m.id)}>
            <span className="mp-social-ico"><SocialIcon network={network} /></span>
            {handle && <span className="mp-social-handle" aria-hidden="true">{handle}</span>}
          </a>
        )
      })}
    </nav>
  )
}

// ── Contact ─────────────────────────────────────────────────────────────────

export function ContactModule({ module, lang, onAction }: ModuleProps) {
  const t = ui(lang)
  const email = str(module.content.email)
  const phone = str(module.content.phone)
  const whatsapp = str(module.content.whatsapp)
  // Botones grandes con ícono (como la ficha de un contacto en el celular); el número o el email completo queda en
  // el nombre accesible y en el globito del mouse
  const rows = [
    whatsapp && whatsappHref(whatsapp) && { key: 'whatsapp', icon: <MessageCircle size={22} />, label: 'WhatsApp', detail: 'WhatsApp', href: whatsappHref(whatsapp)! },
    phone && telHref(phone) && { key: 'phone', icon: <Phone size={22} />, label: t.call, detail: `${t.call}: ${phone}`, href: telHref(phone)! },
    email && { key: 'email', icon: <Mail size={22} />, label: t.emailLabel, detail: `${t.emailLabel}: ${email}`, href: `mailto:${email}` },
  ].filter(Boolean) as { key: string; icon: React.ReactNode; label: string; detail: string; href: string }[]
  if (!rows.length) return null

  return (
    <section className="mp-card" aria-label={t.contact}>
      <h2 className="mp-card-title">{trLabel(module.title, lang) || t.contact}</h2>
      <div className="mp-contact-grid" data-count={rows.length}>
        {rows.map(r => (
          <a key={r.href} className="mp-contact-btn" href={r.href} {...linkProps(r.href)} aria-label={r.detail} title={r.detail}
            onClick={() => onAction(module.id, r.key)}>
            <span className="mp-contact-ico" aria-hidden="true">{r.icon}</span><span>{r.label}</span>
          </a>
        ))}
      </div>
    </section>
  )
}

// ── Location ────────────────────────────────────────────────────────────────

export function LocationModule({ module, lang, onAction }: ModuleProps) {
  const t = ui(lang)
  const address = str(module.content.address)
  const city = str(module.content.city)
  const full = [address, city].filter(Boolean).join(', ')
  const own = safeHref(module.content.maps_url)
  const branches = cleanBranches(module.content.branches)
  if (!full && !own && !branches.length) return null
  const title = trLabel(module.title, lang) || t.location

  // Varias sucursales: lista con "Ver la más cerca" (chunk propio)
  if (branches.length) {
    const places: Branch[] = [
      ...(full || own ? [{ name: str(module.content.name), address, city, maps_url: own ?? '' }] : []),
      ...branches,
    ]
    return (
      <section className="mp-card" aria-label={title}>
        <h2 className="mp-card-title">{title}</h2>
        <Suspense fallback={<div className="mp-branches-wait" style={{ minHeight: places.length * 76 }} />}>
          <Branches places={places} lang={lang} onOpen={() => onAction(module.id)} />
        </Suspense>
      </section>
    )
  }

  const apps = mapLinks(full, own)
  return (
    <section className="mp-card" aria-label={t.location}>
      <h2 className="mp-card-title">{title}</h2>
      <DrawnMap seed={full || own || module.id} />
      <div className="mp-row-list">
        {full && <div className="mp-row"><MapPin size={18} /><span>{full}</span></div>}
        <div className="mp-row mp-maps">
          <Navigation size={18} aria-hidden="true" />
          <span className="mp-maps-label">{t.howToGet}</span>
          <span className="mp-maps-apps">
            {apps.map(a => (
              <a key={a.key} className="mp-maps-app" href={a.href} target="_blank" rel="noopener noreferrer nofollow ugc"
                aria-label={`${t.howToGet}: ${a.label}`} onClick={() => onAction(module.id)}>{a.label}</a>
            ))}
          </span>
        </div>
      </div>
    </section>
  )
}

/** Mapa dibujado (decorativo): calles con el color del perfil y un pin del acento. No carga Google Maps ni se
 *  conecta con nadie; la forma cambia con la dirección para que cada perfil tenga la suya. */
function DrawnMap({ seed }: { seed: string }) {
  let h = 2166136261
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0
  const rnd = () => { h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0; h = (h ^ (h >>> 13)) >>> 0; return (h % 1000) / 1000 }
  const tilt = Math.round((rnd() - 0.5) * 30)
  const cols = [40 + rnd() * 40, 120 + rnd() * 30, 200 + rnd() * 40, 280 + rnd() * 30].map(Math.round)
  const rows = [20 + rnd() * 20, 70 + rnd() * 20, 115 + rnd() * 20].map(Math.round)
  const avenue = Math.round(30 + rnd() * 80)
  const park = { x: cols[Math.floor(rnd() * 3)] + 8, y: rows[0] + 8 }
  return (
    <div className="mp-map" aria-hidden="true">
      <svg viewBox="0 0 320 140" preserveAspectRatio="xMidYMid slice" focusable="false">
        <g transform={`rotate(${tilt} 160 70)`}>
          <rect className="mp-map-park" x={park.x} y={park.y} width={56} height={34} rx={6} />
          {cols.map(x => <line key={'c' + x} className="mp-map-street" x1={x} y1={-80} x2={x} y2={220} />)}
          {rows.map(y => <line key={'r' + y} className="mp-map-street" x1={-80} y1={y} x2={400} y2={y} />)}
          <path className="mp-map-avenue" d={`M -80 ${avenue + 60} L 400 ${avenue - 40}`} />
        </g>
        <circle className="mp-map-halo" cx={160} cy={74} r={22} />
        <path className="mp-map-pin" d="M160 82c-6-8-12-14-12-21a12 12 0 0 1 24 0c0 7-6 13-12 21z" />
        <circle className="mp-map-pin-dot" cx={160} cy={61} r={4.5} />
      </svg>
    </div>
  )
}

// ── Text / Image ────────────────────────────────────────────────────────────

export function TextModule({ module, lang }: ModuleProps) {
  const title = tr(module.title, module.translations, 'title', lang)
  const body = tr(str(module.content.body), module.translations, 'body', lang)
  const image = safeHref(module.content.image_url)
  const [imageFailed, setImageFailed] = useState(false)
  if (!title && !body && !image) return null
  const showImage = !!image && !imageFailed
  if (!title && !body && !showImage) return null
  const text = (title || body) && (
    <>
      {title && <h2 className="mp-text-heading">{title}</h2>}
      {body && richText(body)}
    </>
  )
  // Con foto: la foto ocupa todo el ancho de la tarjeta (en cualquier estructura) y el texto va debajo con su margen
  if (showImage) {
    return (
      <article className="mp-card mp-card-media">
        <SafeImage className="mp-text-image" sizing="column" src={image!} alt={str(module.content.image_alt)} loading="lazy" onFail={() => setImageFailed(true)} />
        {text && <div className="mp-card-media-body">{text}</div>}
      </article>
    )
  }
  return <article className="mp-card mp-text-plain">{text}</article>
}

/** Proporción de una foto suelta: muy alta se recorta a 4:5 (como en las redes), chica no se agranda */
type ImageShape = 'normal' | 'tall' | 'small'
const imageShape = (img: HTMLImageElement): ImageShape =>
  img.naturalWidth < 320 && img.naturalHeight < 320 ? 'small' : img.naturalHeight / Math.max(1, img.naturalWidth) > 1.25 ? 'tall' : 'normal'

export function ImageModule({ module, lang }: ModuleProps) {
  const src = safeHref(module.content.url)
  const [failed, setFailed] = useState(false)
  const [shape, setShape] = useState<ImageShape>('normal')
  const [viewing, setViewing] = useState(false)
  // Una foto que ya no existe no deja un ícono roto: el bloque no se muestra
  if (!src || failed) return null
  const caption = tr(str(module.content.caption), module.translations, 'caption', lang)
  const alt = str(module.content.alt) || caption
  const over = !!caption && module.content.caption_style === 'over'
  const t = ui(lang)
  return (
    <figure className={`mp-card mp-image-card${over ? ' is-caption-over' : ''}`} style={{ padding: 0, margin: 0 }}>
      {/* Tocar la foto la abre a pantalla completa (el mismo visor que la galería) */}
      <button type="button" className="mp-image-open" aria-label={alt || t.gallery} onClick={() => setViewing(true)}>
        <SafeImage className={`mp-image mp-image-${shape}`} sizing="column" src={src} alt={alt} loading="lazy"
          onLoad={e => setShape(imageShape(e.currentTarget))} onFail={() => setFailed(true)} />
      </button>
      {caption && <figcaption className="mp-image-caption">{caption}</figcaption>}
      {viewing && (
        <Suspense fallback={null}><Lightbox items={[{ url: src, caption, alt: alt || undefined }]} index={0} onIndex={() => undefined} onClose={() => setViewing(false)}
          labels={{ close: t.close, prev: t.prevPhoto, next: t.nextPhoto }} /></Suspense>
      )}
    </figure>
  )
}

// ── Featured action / Product ───────────────────────────────────────────────

export function FeaturedActionModule({ module, lang, onAction }: ModuleProps) {
  const href = safeHref(module.content.url)
  const label = tr(str(module.content.label) || module.title, module.translations, 'label', lang)
  const subtitle = tr(str(module.content.subtitle), module.translations, 'subtitle', lang)
  if (!href || !label) return null
  return (
    <a className={`mp-featured${subtitle ? ' has-sub' : ''}`} href={href} {...linkProps(href)} onClick={() => onAction(module.id)}>
      <span className="mp-featured-text">
        <span>{label}</span>
        {subtitle && <small className="mp-featured-sub">{subtitle}</small>}
      </span>
      <ArrowUpRight size={18} aria-hidden="true" />
    </a>
  )
}

export function ProductModule({ module, lang, onAction }: ModuleProps) {
  const name = tr(str(module.content.name) || module.title, module.translations, 'name', lang)
  const description = tr(str(module.content.description), module.translations, 'description', lang)
  const image = safeHref(module.content.image_url)
  const tag = tr(str(module.content.tag), module.translations, 'tag', lang)
  const price = typeof module.content.price === 'number' ? module.content.price : null
  const ctaHref = safeHref(module.content.cta_url)
  const ctaText = tr(str(module.content.cta_text), module.translations, 'cta_text', lang)
  // Sin foto, la huella del perfil sobre su acento (no un hueco): la misma regla que proyectos y portfolio
  const ctx = useProfileModule()
  const art = !image && ctx ? huellaToSvg(generateHuella(ctx.seed, ctx.variant), { colorA: 'currentColor', colorB: 'currentColor', size: 64 }) : null
  if (!name) return null

  return (
    <article className="mp-card">
      <div className={`mp-product${image ? ' has-image' : ''}${art ? ' has-art' : ''}`}>
        {art && <span className="mp-product-art" aria-hidden="true" dangerouslySetInnerHTML={{ __html: art }} />}
        {image && (
          <span className="mp-product-media">
            <SafeImage sizing="thumb" src={image} alt="" loading="lazy" />
            {tag && <span className="mp-product-tag is-over">{tag}</span>}
          </span>
        )}
        <div style={{ minWidth: 0 }}>
          {tag && !image && <span className="mp-product-tag">{tag}</span>}
          <h2 className="mp-product-name">{name}</h2>
          {description && <p className="mp-product-desc">{description}</p>}
        </div>
      </div>
      {/* Precio y botón en una sola barra de compra (el precio a la vista al decidir) */}
      {(price != null || (ctaHref && ctaText)) && (
        <div className="mp-product-foot">
          {price != null && (
            <span className="mp-product-price">
              {formatPrice(price, str(module.content.currency), lang)}
            </span>
          )}
          {ctaHref && ctaText && (
            <a className="mp-primary mp-product-cta" href={ctaHref} {...linkProps(ctaHref)}
              onClick={() => onAction(module.id)}>
              {ctaText}
            </a>
          )}
        </div>
      )}
    </article>
  )
}

// ── Gallery ─────────────────────────────────────────────────────────────────

interface GalleryItem { url: string; type?: string; caption?: string; alt?: string; thumbnail_url?: string }

const isVideo = (item: GalleryItem) => item.type === 'video' || /\.(mp4|webm|mov)(\?|$)/i.test(item.url)

export function GalleryModule({ module, lang }: ModuleProps) {
  const t = ui(lang)
  const [open, setOpen] = useState<number | null>(null)
  // Fotos que no cargaron: se sacan de la grilla y del visor
  const [broken, setBroken] = useState<ReadonlySet<string>>(() => new Set())
  const items = (Array.isArray(module.content.items) ? module.content.items : [])
    .filter((i): i is GalleryItem => !!i && typeof (i as GalleryItem).url === 'string' && !!safeHref((i as GalleryItem).url))
    .filter(i => !broken.has(i.url))
  const book = module.content.layout === 'book'

  if (!items.length) return null

  return (
    <section className="mp-card" aria-label={t.gallery}>
      <h2 className="mp-card-title">{trLabel(module.title, lang) || t.gallery}</h2>
      {/* Estilo revista: la primera grande. Según cuántas fotos haya, la primera ocupa 2×2 o toda la fila (y con
          resto 2, la última va de a dos), así la grilla siempre cierra sin huecos */}
      {/* Book (modelos, fotógrafos): cada foto entera, con su forma, en dos columnas; nada se recorta */}
      <div className={`mp-gallery${book ? ' is-book' : items.length >= 3 ? ` is-mag-${items.length % 3}` : ''}`}>
        {items.map((item, i) => {
          const thumb = safeHref(item.thumbnail_url) ?? (isVideo(item) ? null : item.url)
          return (
            <button key={item.url + i} type="button" onClick={() => setOpen(i)}
              aria-label={str(item.alt) || item.caption || `${t.gallery} ${i + 1}`}>
              {thumb
                ? <SafeImage sizing={book ? 'column' : 'third'} src={thumb} alt="" loading="lazy" onFail={() => setBroken(b => new Set(b).add(item.url))} />
                : <video src={item.url} muted playsInline preload="metadata" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
            </button>
          )
        })}
      </div>
      {open != null && (
        <Suspense fallback={null}><Lightbox items={items.map(i => ({ url: i.url, caption: i.caption, alt: str(i.alt) || undefined, video: isVideo(i) }))} index={open} onIndex={setOpen}
          onClose={() => setOpen(null)} labels={{ close: ui(lang).close, prev: t.prevPhoto, next: t.nextPhoto }} /></Suspense>
      )}
    </section>
  )
}

// ── Testimonials ────────────────────────────────────────────────────────────

interface Review { author_name?: string; rating?: number; text?: string }

/** Siempre 5 estrellas (las que faltan, tenues): la fila no se corre y se entiende "4 de 5" de un vistazo */
function Stars({ rating }: { rating: number }) {
  const full = Math.max(0, Math.min(5, Math.round(rating)))
  return (
    <span className="mp-stars" role="img" aria-label={`${rating} / 5`}>
      {[0, 1, 2, 3, 4].map(i => <span key={i} aria-hidden="true" className={i < full ? undefined : 'is-off'}>★</span>)}
    </span>
  )
}

export function TestimonialsModule({ module, lang, onAction }: ModuleProps) {
  const t = ui(lang)
  const items = (Array.isArray(module.content.items) ? module.content.items : []) as Review[]
  const google = (module.content.google ?? null) as { rating?: number; count?: number; url?: string } | null
  const googleHref = safeHref(google?.url)
  if (!items.length && !google?.rating) return null

  return (
    <section className="mp-card" aria-label={t.reviews}>
      <h2 className="mp-card-title">{trLabel(module.title, lang) || t.reviews}</h2>
      {google?.rating != null && (
        <div className={`mp-rating${items.length ? ' has-items' : ''}`}>
          <CountUp className="mp-rating-value" value={google.rating} />
          <div className="mp-rating-meta">
            <Stars rating={google.rating} />
            {google.count ? <span>{google.count} {t.reviewsCount}</span> : null}
          </div>
          {googleHref && (
            <a className="mp-btn-ghost mp-rating-link" href={googleHref}
              target="_blank" rel="noopener noreferrer nofollow ugc" onClick={() => onAction(module.id)}>
              {t.seeOnGoogle}
            </a>
          )}
        </div>
      )}
      {/* Cada reseña como una cita: el texto primero y, abajo, quién la escribió (inicial) y sus estrellas */}
      {items.map((r, i) => {
        const author = (r.author_name ?? '').trim()
        return (
          <figure key={i} className="mp-review">
            {r.text && <blockquote className="mp-review-text"><p>{r.text}</p></blockquote>}
            <figcaption className="mp-review-head">
              {author && <span className="mp-review-avatar" aria-hidden="true">{[...author][0]?.toUpperCase()}</span>}
              <span className="mp-review-author">{author}</span>
              {r.rating ? <Stars rating={r.rating} /> : null}
            </figcaption>
          </figure>
        )
      })}
    </section>
  )
}

// ── Hours ───────────────────────────────────────────────────────────────────

/** Agrupa días seguidos con el mismo horario (en el orden de la semana) */
function hourGroups(schedule: WeekSchedule, closed: string) {
  const groups: { days: (typeof WEEK_DAYS)[number][]; value: string }[] = []
  for (const day of WEEK_DAYS) {
    const slot = schedule[day]
    const value = !slot || slot.closed || !slot.open || !slot.close ? closed : `${slot.open} – ${slot.close}`
    const last = groups[groups.length - 1]
    if (last && last.value === value) last.days.push(day)
    else groups.push({ days: [day], value })
  }
  return groups
}

/** Nombre completo del día en el idioma de la página (lunes, Montag…) */
function weekdayName(day: (typeof WEEK_DAYS)[number], lang: ProfileLang): string {
  try {
    return new Intl.DateTimeFormat(lang, { weekday: 'long' }).format(new Date(2024, 0, 1 + WEEK_DAYS.indexOf(day)))
  } catch { return day }
}

export function HoursModule({ module, lang }: ModuleProps) {
  const t = ui(lang)
  const schedule = (module.content.schedule ?? null) as WeekSchedule | null
  const timezone = str(module.content.timezone) || null
  if (!schedule) return null
  const today = todayKey(timezone)
  const now = hoursStatus(schedule, timezone)
  const bar = now ? dayBar(schedule, timezone) : null
  const nowText = !now ? null
    : now.open ? t.closesAt.replace('{t}', now.at)
    : now.inDays === 0 ? t.opensAt.replace('{t}', now.at)
    : now.inDays === 1 ? t.opensTomorrow.replace('{t}', now.at)
    : t.opensOn.replace('{t}', now.at).replace('{d}', weekdayName(now.day, lang))

  return (
    <section className="mp-card" aria-label={t.hours}>
      <h2 className="mp-card-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <Clock size={14} aria-hidden="true" /> {trLabel(module.title, lang) || t.hours}
      </h2>
      {/* Ahora: abierto (y a qué hora cierra) o cerrado (y cuándo abre), con la hora del negocio */}
      {now && (
        <p className={`mp-hours-now${now.open ? ' is-open' : ''}`}>
          <span className="mp-hours-dot" aria-hidden="true" />
          <strong>{now.open ? t.openNow : t.closedNow}</strong>
          <span className="mp-hours-next">{nowText}</span>
        </p>
      )}
      {/* Barra del día: cuándo abre hoy y dónde está ahora (decorativa: el texto de arriba ya lo dice) */}
      {bar && (
        <div className="mp-hours-bar" aria-hidden="true">
          {bar.spans.map(s => <span key={s.from} className="mp-hours-span" style={{ insetInlineStart: `${s.from}%`, width: `${s.to - s.from}%` }} />)}
          <span className="mp-hours-mark" style={{ insetInlineStart: `${bar.now}%` }} />
        </div>
      )}
      {/* Días seguidos con el mismo horario van juntos ("Mar – Dom · Cerrado"); el grupo de hoy, resaltado */}
      <dl className="mp-hours" style={{ margin: 0 }}>
        {hourGroups(schedule, t.closed).map(g => {
          const cls = g.days.includes(today as typeof g.days[number]) ? 'is-today' : undefined
          const first = g.days[0]
          const last = g.days[g.days.length - 1]
          const label = g.days.length === 1 ? t.days[first] : `${t.days[first]} – ${t.days[last]}`
          return [
            <dt key={first + '-d'} className={cls}>{label}</dt>,
            <dd key={first + '-h'} className={cls}>{g.value}</dd>,
          ]
        })}
      </dl>
    </section>
  )
}

// ── Cards: tarjetas con foto (eventos, productos…), deslizables o apiladas ──

export interface CardItem {
  image_url?: string
  title?: string
  subtitle?: string
  date?: string
  /** Hora HH:MM (sólo del diseño Flyers retirado: pasa a Eventos) */
  time?: string
  url?: string
  /** Traducciones por tarjeta: { en: { title, subtitle } } */
  en?: { title?: string; subtitle?: string }
}

function formatCardDate(date: string, lang: ProfileLang): string {
  const d = new Date(`${date}T12:00:00`)
  if (Number.isNaN(d.getTime())) return date
  return d.toLocaleDateString(lang === 'en' ? 'en-US' : 'es-AR', { weekday: 'short', day: 'numeric', month: 'short' })
}

export function CardsModule({ module, lang, onAction }: ModuleProps) {
  const items = (Array.isArray(module.content.items) ? module.content.items : []) as CardItem[]
  const visible = items.filter(i => i && (i.title || i.image_url))
  if (!visible.length) return null
  if (module.content.layout === 'tickets') {
    return <Suspense fallback={null}><EventsModule module={{ ...module, type: 'events', content: { items: cardsToEvents(visible) } }} lang={lang} onAction={onAction} /></Suspense>
  }
  const layout = module.content.layout === 'stack' ? 'stack' : 'carousel'
  const heading = tr(module.title, module.translations, 'title', lang)

  return (
    <section aria-label={heading || ui(lang).cards}>
      <SectionTitle heading={heading} count={visible.length} />
      <div className={layout === 'carousel' ? 'mp-cards-carousel' : 'mp-cards-stack'}
        tabIndex={layout === 'carousel' ? 0 : undefined}
        role={layout === 'carousel' ? 'region' : undefined}
        aria-label={layout === 'carousel' ? `${heading || ui(lang).cards} — ${ui(lang).swipeHint}` : undefined}>
        {visible.map((item, i) => {
          const href = safeHref(item.url)
          const title = (lang === 'en' && item.en?.title) || item.title || ''
          const subtitle = (lang === 'en' && item.en?.subtitle) || item.subtitle || ''
          const body = (
            <>
              {safeHref(item.image_url) && <SafeImage className="mp-cards-img" sizing="column" src={safeHref(item.image_url)!} alt="" loading="lazy" />}
              <div className="mp-cards-body">
                {item.date && <span className="mp-cards-date">{formatCardDate(item.date, lang)}</span>}
                {title && <span className="mp-cards-title">{title}</span>}
                {subtitle && <span className="mp-cards-sub">{subtitle}</span>}
                {/* Con link, la misma flecha que los links: se ve que se toca */}
                {href && <ArrowUpRight size={18} className="mp-link-arrow mp-cards-go" aria-hidden="true" />}
              </div>
            </>
          )
          return href
            ? <a key={i} className="mp-cards-item" href={href} {...linkProps(href)} onClick={() => onAction(module.id, urlKey(item.url))}>{body}</a>
            : <article key={i} className="mp-cards-item">{body}</article>
        })}
      </div>
    </section>
  )
}
