import { useCallback, useEffect, useState } from 'react'
import { useLifeT } from '@/i18n/app/life'
import { isNativeApp, nativePlatform } from '@/lib/platform'
import { LifeCard, colors, font, radius } from '../design-system'
import { remindersChanged } from '../lib/reminderLeader'

type Perm = 'granted' | 'denied' | 'prompt' | 'unknown'

/**
 * Sólo en la app de iOS/Android (Life OS → Ajustes): si los avisos del celular están permitidos y, en Android 12+, si
 * llegan a la hora justa (alarmas exactas; sin ese permiso Android los puede atrasar unos minutos). Los recordatorios
 * se programan en el teléfono (nativeReminders.ts): sin permiso no llega ninguno. Se vuelve a leer al volver a la app
 * (la persona pudo cambiarlo en los ajustes del celular).
 */
export function DeviceRemindersCard() {
  const t = useLifeT().reminderNag
  const [perm, setPerm] = useState<Perm>('unknown')
  const [exact, setExact] = useState<Perm>('unknown')
  const android = nativePlatform() === 'android'

  const read = useCallback(async () => {
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications')
      const p = await LocalNotifications.checkPermissions()
      setPerm(p.display === 'granted' ? 'granted' : p.display === 'denied' ? 'denied' : 'prompt')
      if (android) {
        const e = await LocalNotifications.checkExactNotificationSetting()
        setExact(e.exact_alarm === 'granted' ? 'granted' : 'denied')
      }
    } catch { /* sin el plugin: no se muestra nada */ }
  }, [android])

  useEffect(() => {
    if (!isNativeApp()) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lee el permiso del celular (asíncrono, del plugin)
    void read()
    const onVisible = () => { if (document.visibilityState === 'visible') void read() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [read])

  if (!isNativeApp() || perm === 'unknown') return null

  const allow = async () => {
    const { LocalNotifications } = await import('@capacitor/local-notifications')
    await LocalNotifications.requestPermissions().catch(() => undefined)
    await read()
    remindersChanged()   // con el permiso nuevo se programan los que faltan
  }
  const allowExact = async () => {
    const { LocalNotifications } = await import('@capacitor/local-notifications')
    await LocalNotifications.changeExactNotificationSetting().catch(() => undefined)
    await read()
    remindersChanged()
  }

  const text: React.CSSProperties = { fontFamily: font, fontSize: 13, color: colors.text.secondary, margin: 0, lineHeight: 1.5 }
  const button: React.CSSProperties = {
    marginTop: 10, minHeight: 44, padding: '8px 16px', borderRadius: radius.full, cursor: 'pointer', fontFamily: font,
    fontSize: 14, fontWeight: 700, background: colors.accent.soft, border: `1px solid ${colors.accent.default}`, color: colors.accent.ink,
  }
  return (
    <LifeCard>
      <h2 style={{ fontFamily: font, fontSize: 11, fontWeight: 700, color: colors.text.tertiary, letterSpacing: '0.08em', textTransform: 'uppercase', margin: '0 0 10px' }}>
        {t.deviceTitle}
      </h2>
      <div role="status">
        {perm === 'granted' && <p style={text}>{t.deviceOn}</p>}
        {perm === 'prompt' && <p style={text}>{t.deviceAsk}</p>}
        {perm === 'denied' && <p style={text}>{t.deviceDenied}</p>}
      </div>
      {perm === 'prompt' && <button type="button" style={button} onClick={() => void allow()}>{t.deviceAllow}</button>}
      {android && perm === 'granted' && exact !== 'unknown' && (
        <>
          <p style={{ ...text, marginTop: 12 }}>{exact === 'granted' ? t.exactOn : t.exactOff}</p>
          {exact !== 'granted' && <button type="button" style={button} onClick={() => void allowExact()}>{t.exactAllow}</button>}
        </>
      )}
    </LifeCard>
  )
}
