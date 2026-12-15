import { useEffect } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import toast from 'react-hot-toast'
import { supabase } from '@/lib/supabase'
import { isNativeApp } from '@/lib/platform'
import { showSystemNotification } from '@/lib/notifications'
import { trackEvent } from '@/lib/productEvents'
import { useAppLang } from '@/i18n/app/store'
import { deviceTimeZone } from '../lib/zonedTime'
import { electLeader, onRemindersChanged } from '../lib/reminderLeader'
import { reminderUrl } from '../lib/reminderOpen'
import { pushPayload, type DueReminder } from '../../../../supabase/functions/life-reminders/payload'

const db = supabase as unknown as SupabaseClient
/** Cada cuánto pregunta la pestaña que avisa (la base decide qué toca: primer aviso, repeticiones o pospuesto) */
const EVERY_MS = 60_000

/**
 * Recordatorios con Life OS abierto en la web (tareas y hábitos, con sus repeticiones): la pestaña líder
 * (`lib/reminderLeader.ts`) pide cada minuto a `life_claim_my_reminders` lo que toca ahora; la base lo marca en el
 * mismo paso, así no sale dos veces (ni con push ni en otro dispositivo) y, si el push de la cuenta anda, no devuelve
 * nada (lo manda el servidor a todos sus dispositivos). Mismo texto y botones ("Hecho", "Posponer 1 h") que el push.
 * Si el aviso del sistema no sale (sin permiso), va en pantalla. En la app nativa no se usa (nativeReminders.ts).
 */
export function useReminderClaims(userId: string | undefined) {
  useEffect(() => {
    if (!userId || isNativeApp()) return
    return electLeader('mycen-life-reminders', () => {
      let stopped = false
      let busy = false
      const tick = async () => {
        if (stopped || busy) return
        busy = true
        try {
          const { data, error } = await db.rpc('life_claim_my_reminders', { p_tz: deviceTimeZone() })
          if (error || stopped) return
          for (const r of (data ?? []) as DueReminder[]) await show(r)
        } finally {
          busy = false
        }
      }
      void tick()
      const timer = window.setInterval(() => void tick(), EVERY_MS)
      const onVisible = () => { if (document.visibilityState === 'visible') void tick() }
      document.addEventListener('visibilitychange', onVisible)
      const off = onRemindersChanged(() => void tick())
      return () => {
        stopped = true
        window.clearInterval(timer)
        document.removeEventListener('visibilitychange', onVisible)
        off()
      }
    })
  }, [userId])
}

async function show(r: DueReminder) {
  // Los botones en el idioma de la app (la base manda el de la cuenta, que es el mismo salvo que recién se cambió)
  const p = pushPayload({ ...r, lang: useAppLang.getState().lang })
  const shown = await showSystemNotification(p.title, {
    body: p.body, tag: p.tag, url: reminderUrl(r.url, r.kind, 'app'),
    actions: p.actions, reminder: p.id ? { kind: r.kind, id: r.item_id, token: r.token } : undefined, renotify: p.renotify,
  })
  // Sólo cuenta el aviso del sistema (el que se puede tocar); el de pantalla no tiene "abrir"
  if (shown) trackEvent('reminder_shown', { kind: r.kind, channel: 'app' })
  else toast(`⏰ ${p.title}${p.body ? ` · ${p.body}` : ''}`, { duration: 8000 })
}
