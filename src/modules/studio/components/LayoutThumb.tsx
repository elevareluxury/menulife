import { Huella } from '@/design/components/Huella'
import type { HuellaVariant } from '@/lib/huella'
import type { MycenAccent, MycenTheme } from '@/design/themes'
import type { ProfileLayout } from '@/modules/profile/lib/profileLook'
import type { ModuleType } from '@/modules/profile/lib/profileTypes'
import { MODULE_ICONS } from '../lib/moduleUi'

// Miniatura de cada estructura en Studio → Apariencia, con lo real de la persona (foto, nombre, primeros módulos,
// huella, tema y acento). Cada estructura exagera lo que la define y usa la huella a su manera:
//   Credencial = gafete inclinado colgando con la huella como holograma · Portada = la huella gigante que respira
//   y el nombre encima · Editorial = nombre grande con serif, líneas finas y la huella como sello · Bento = baldosas
//   de distintos tamaños, la huella en una · Clásica = foto redonda con la huella como aro y botones apilados.
// Con foto de portada, cada una la pone donde va en el perfil (arriba de la tarjeta, la tapa, la foto de revista,
// una baldosa ancha o la banda de arriba).
// Decorativa (aria-hidden): el nombre de la estructura y para qué sirve van en el botón.

export interface LayoutThumbProps {
  layout: ProfileLayout
  seed: string
  variant: HuellaVariant
  mode: MycenTheme
  accent: MycenAccent
  name: string
  avatarUrl?: string | null
  /** Foto de portada (coverPhoto): cada estructura la muestra como en el perfil */
  coverUrl?: string | null
  modules: ModuleType[]
}

function Avatar({ url, name, className }: { url?: string | null; name: string; className: string }) {
  const initial = (name.trim()[0] ?? '·').toUpperCase()
  return (
    <span className={className}>
      {url ? <img src={url} alt="" loading="lazy" decoding="async" draggable={false} /> : <b>{initial}</b>}
    </span>
  )
}

function Photo({ url, className }: { url: string; className: string }) {
  return <span className={className}><img src={url} alt="" loading="lazy" decoding="async" draggable={false} /></span>
}

function ModuleIcon({ type }: { type: ModuleType }) {
  const Icon = MODULE_ICONS[type]
  return <Icon size={10} strokeWidth={2.2} aria-hidden="true" />
}

export function LayoutThumb({ layout, seed, variant, mode, accent, name, avatarUrl, coverUrl, modules }: LayoutThumbProps) {
  const label = name.trim() || '—'
  const huella = <Huella seed={seed} variant={variant} />
  return (
    <span className={`st-thumb st-thumb-${layout} my-sky`} data-mycen-theme={mode} data-mycen-accent={accent} aria-hidden="true">
      {layout === 'credencial' && (
        <>
          <span className="stt-strap" />
          <span className="stt-badge">
            {coverUrl && <Photo url={coverUrl} className="stt-photo stt-badge-photo" />}
            <span className="stt-clip" />
            <span className="stt-holo">{huella}<span className="stt-holo-shine" /></span>
            <Avatar url={avatarUrl} name={label} className="stt-avatar" />
            <span className="stt-name">{label}</span>
            <span className="stt-accent-bar" />
          </span>
          <span className="stt-rows">
            {modules.slice(0, 2).map((m, i) => <span key={i} className="stt-row"><ModuleIcon type={m} /></span>)}
          </span>
        </>
      )}

      {layout === 'portada' && (
        <>
          {coverUrl ? <Photo url={coverUrl} className="stt-photo stt-cover-photo" /> : <span className="stt-cover">{huella}</span>}
          <span className="stt-scrim" />
          <span className="stt-cover-text">
            <span className="stt-name stt-name-display">{label}</span>
            <span className="stt-pill" />
          </span>
        </>
      )}

      {layout === 'editorial' && (
        <>
          <span className="stt-seal">{huella}</span>
          <span className="stt-rule" />
          <span className="stt-name stt-name-serif">{label}</span>
          {coverUrl ? <Photo url={coverUrl} className="stt-photo stt-ed-photo" /> : <span className="stt-lines"><i /><i /><i /></span>}
          <span className="stt-rule" />
          <span className="stt-link" />
          <span className="stt-list">
            {modules.slice(0, 2).map((m, i) => <span key={i} className="stt-list-row"><ModuleIcon type={m} /><i /></span>)}
          </span>
        </>
      )}

      {layout === 'bento' && (
        <span className={`stt-bento${coverUrl ? ' has-photo' : ''}`}>
          {coverUrl && <Photo url={coverUrl} className="stt-photo stt-tile stt-tile-wide" />}
          <span className="stt-tile stt-tile-hero">
            <Avatar url={avatarUrl} name={label} className="stt-avatar" />
            <span className="stt-name">{label}</span>
          </span>
          <span className="stt-tile stt-tile-huella">{huella}</span>
          {modules.slice(0, coverUrl ? 1 : 2).map((m, i) => (
            <span key={i} className={`stt-tile${i === 1 ? ' stt-tile-wide' : ''}`}><ModuleIcon type={m} /></span>
          ))}
        </span>
      )}

      {layout === 'clasica' && (
        <span className={`stt-classic${coverUrl ? ' has-photo' : ''}`}>
          {coverUrl && <Photo url={coverUrl} className="stt-photo stt-banner" />}
          <span className="stt-ring">
            <span className="stt-ring-huella">{huella}</span>
            <Avatar url={avatarUrl} name={label} className="stt-avatar" />
          </span>
          <span className="stt-name">{label}</span>
          {modules.slice(0, 3).map((m, i) => (
            <span key={i} className={`stt-button${i === 0 ? ' stt-button-main' : ''}`}><ModuleIcon type={m} /><i /></span>
          ))}
        </span>
      )}
    </span>
  )
}
