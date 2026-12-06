import { useState } from 'react'
import { useSupportT } from '@/i18n/app/support'
import { useAuthStore } from '@/store/authStore'
import { SupportSheet } from './SupportSheet'

/** "Pedir revisión" en el aviso de Studio de un Space suspendido (chunk propio: casi nadie lo ve) */
export default function AppealButton({ profileId }: { profileId: string }) {
  const t = useSupportT()
  const email = useAuthStore(s => s.user?.email ?? null)
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="my-secondary" onClick={() => setOpen(true)}>{t.appeal}</button>
      <SupportSheet open={open} onClose={() => setOpen(false)} area="studio" email={email} appealProfileId={profileId} />
    </>
  )
}
