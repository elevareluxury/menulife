import { useState } from 'react'
import { useSupportT } from '@/i18n/app/support'
import { useAuthStore } from '@/store/authStore'
import { SupportSheet } from './SupportSheet'

/**
 * En el aviso de Studio de un Space suspendido: la regla que incumple (traducida), el detalle y "Pedir revisión"
 * (DSA art. 17). Chunk propio: casi nadie lo ve.
 */
export default function AppealButton({ profileId, rule, detail }: { profileId: string; rule?: string | null; detail?: string | null }) {
  const t = useSupportT()
  const email = useAuthStore(s => s.user?.email ?? null)
  const [open, setOpen] = useState(false)
  return (
    <>
      {rule && (
        <p data-testid="suspension-rule">
          <strong>{t.rules.label}:</strong> {t.rules.names[rule] ?? t.rules.names.other}
          {detail && <><br /><span style={{ unicodeBidi: 'plaintext' }}>{t.rules.detail}: {detail}</span></>}
        </p>
      )}
      <button type="button" className="my-secondary" onClick={() => setOpen(true)}>{t.appeal}</button>
      <SupportSheet open={open} onClose={() => setOpen(false)} area="studio" email={email} appealProfileId={profileId} counterNotice={rule === 'copyright'} />
    </>
  )
}
