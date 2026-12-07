import { useEffect, useState } from 'react'
import type { ComponentType } from 'react'
import { GlassPanel } from '@/design/components/GlassPanel'
import { Huella } from '@/design/components/Huella'
import { SafeImage } from '../components/SafeImage'
import type { LayoutParts } from './types'
import { ModuleStack } from './ModuleStack'
import { inAt } from './motion'

type QrProps = { value: string; size: number; level: 'M'; bgColor: string; fgColor: string; className?: string }

/** QR de la credencial: la librería se baja aparte, después de mostrar el perfil (no pesa en la carga inicial). */
function CredentialQr({ url }: { url: string }) {
  const [Qr, setQr] = useState<ComponentType<QrProps> | null>(null)
  useEffect(() => {
    let alive = true
    import('qrcode.react').then(m => { if (alive) setQr(() => m.QRCodeSVG as ComponentType<QrProps>) }).catch(() => undefined)
    return () => { alive = false }
  }, [])
  return (
    <div className="mp-cred-qr" aria-hidden="true">
      {Qr && <Qr value={url} size={76} level="M" bgColor="transparent" fgColor="currentColor" />}
    </div>
  )
}

/**
 * Credencial (en la compu, la tarjeta del tamaño de un carnet fija a la izquierda y los módulos a la derecha):
 * tarjeta de identidad flotante con huella, nombre, estado y QR. Con portada, la foto ocupa la parte de
 * arriba de la tarjeta y se funde con el vidrio (la foto y el QR quedan encima). Debajo, la acción principal y los módulos.
 */
export default function Credencial(p: LayoutParts) {
  return (
    <div className="mp-cred-layout">
      <div className="mp-cred-side">{p.identity(<>
        {/* La tarjeta entra entera (envoltorio) y después flota: dos animaciones de transform no van en el mismo elemento */}
        <div className="mp-in mp-in-card" style={inAt(0)}>
          <GlassPanel as="section" variant="hero" className={`mp-header mp-cred my-float my-float-1${p.coverUrl ? ' has-photo' : ''}`}>
            {p.coverUrl && <div className="mp-cred-photo" aria-hidden="true"><SafeImage sizing="column" src={p.coverUrl} alt="" /></div>}
            <Huella seed={p.seed} variant={p.look.huellaVariant} spin draw className="mp-cred-huella" />
            <div className="mp-cred-top">
              <div className="mp-avatar mp-cred-avatar mp-in mp-in-pop" style={inAt(1)}>{p.avatar}</div>
              <CredentialQr url={`${p.profileUrl}?src=qr`} />
            </div>
            <h1 className="mp-name mp-cred-name mp-in mp-in-name" style={inAt(2)}>{p.name}{p.verifiedBadge}</h1>
            {p.descriptor && <p className="mp-descriptor mp-in" style={inAt(3)}>{p.descriptor}</p>}
            {p.chips}
            {p.tags}
            {/* La bio va en la tarjeta, junto al nombre (antes quedaba suelta debajo); la dirección ya la da el QR */}
            {p.bio && <p className="mp-bio mp-cred-bio mp-in" style={inAt(4)}>{p.bio}</p>}
            {p.socials}
          </GlassPanel>
        </div>
        <div className="mp-actions mp-in" style={inAt(6)}>
          {p.primary}
          {p.secondary}
        </div>
      </>)}</div>
      <ModuleStack blocks={p.blocks} className="mp-cred-modules" preview={p.preview} />
    </div>
  )
}
