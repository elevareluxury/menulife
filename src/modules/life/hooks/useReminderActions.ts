import { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import type { SupabaseClient } from '@supabase/supabase-js'
import toast from 'react-hot-toast'
import { supabase } from '@/lib/supabase'
import { lifeTReady } from '@/i18n/app/life'
import { remindersChanged } from '../lib/reminderLeader'
import { DONE_PARAM, SNOOZE_PARAM, parseActionParam, type ReminderActionKind } from '../lib/reminderActions'

const db = supabase as unknown as SupabaseClient

/** Saca un parámetro de la dirección sin agregar un paso al historial */
function useDropParam() {
  const location = useLocation()
  const navigate = useNavigate()
  return (key: string) => {
    const params = new URLSearchParams(location.search)
    params.delete(key)
    const search = params.toString()
    navigate({ pathname: location.pathname, search: search ? `?${search}` : '', hash: location.hash }, { replace: true, state: location.state })
  }
}

/** LifeShell: "Posponer 1 h" de un aviso que abrió la app (?posponer=task.<id>) */
export function useReminderSnooze(userId: string | undefined) {
  const location = useLocation()
  const drop = useDropParam()
  const handled = useRef(new Set<string>())
  useEffect(() => {
    if (!userId) return
    const raw = new URLSearchParams(location.search).get(SNOOZE_PARAM)
    if (raw == null) return
    drop(SNOOZE_PARAM)
    const action = parseActionParam(raw)
    if (!action || handled.current.has(raw)) return
    handled.current.add(raw)
    void Promise.resolve(db.rpc('life_snooze_my_reminder', { p_kind: action.kind, p_id: action.id, p_minutes: 60 }))
      .then(async ({ error }) => {
        // Los textos recién acá: LifeShell no espera al diccionario para dibujarse
        const t = (await lifeTReady()).reminderNag
        if (error) toast.error(t.snoozeFailed)
        else { toast.success(t.snoozed); remindersChanged() }
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sólo cuando cambia la dirección
  }, [userId, location.search])
}

/**
 * Pantalla de tareas o de hábitos: "Hecho" de un aviso (?hecho=task.<id>). Espera a que la lista esté cargada
 * (`ready`) y llama a `onDone` una sola vez; la pantalla la tilda con su lógica de siempre (repeticiones, festejo).
 */
export function useReminderDone(kind: ReminderActionKind, ready: boolean, onDone: (id: string) => void) {
  const location = useLocation()
  const drop = useDropParam()
  const handled = useRef(new Set<string>())
  useEffect(() => {
    if (!ready) return
    const raw = new URLSearchParams(location.search).get(DONE_PARAM)
    if (raw == null) return
    const action = parseActionParam(raw)
    if (action && action.kind !== kind) return
    drop(DONE_PARAM)
    if (!action || handled.current.has(raw)) return
    handled.current.add(raw)
    onDone(action.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sólo cuando cambia la dirección o termina de cargar
  }, [ready, location.search])
}
