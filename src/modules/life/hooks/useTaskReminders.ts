import { useEffect } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { isNativeApp } from '@/lib/platform'
import { usePrefs } from '@/lib/prefs'
import { useAppLang } from '@/i18n/app/store'
import { lifeTReady } from '@/i18n/app/life'
import { scheduleNativeReminders } from '../lib/nativeReminders'
import { electLeader, reminderLoop } from '../lib/reminderLeader'
import { upcomingTaskReminders } from '../lib/reminderPlan'
import { lifeNow, lifeTimeZone } from '../lib/zonedTime'
import { reminderLabels } from '../../../../supabase/functions/life-reminders/payload'
import { taskDueAt, localDateKey, type LifeTask } from './useTasks'

const db = supabase as unknown as SupabaseClient

type ReminderTask = Pick<LifeTask, 'id' | 'title' | 'due_date' | 'due_time' | 'remind_minutes' | 'reminded_at'> & {
  reminder_snooze_until: string | null
}

/**
 * Recordatorios de tareas en la app de iOS/Android: se programan en el teléfono (llegan con la app cerrada), con sus
 * repeticiones mientras la tarea siga sin hacerse (lib/reminderPlan.ts, lo que eligió la persona en Ajustes → Avisos).
 * Se vuelven a programar al abrir, al volver a la app, al cambiar algo y cada 5 min: lo completado o borrado desaparece.
 * En la web los avisa `useReminderClaims` (app abierta) y el push (app cerrada).
 */
export function useTaskReminders(userId: string | undefined) {
  useEffect(() => {
    if (!userId || !isNativeApp()) return

    const load = async () => {
      const today = lifeNow()   // días de calendario en la zona de la cuenta
      const from = new Date(today); from.setDate(from.getDate() - 8)
      const to = new Date(today); to.setDate(to.getDate() + 8)
      const { data, error } = await db.from('life_brain_items')
        .select('id, title, due_date, due_time, remind_minutes, reminded_at, reminder_snooze_until')
        .eq('user_id', userId)
        .eq('type', 'task')
        .eq('is_completed', false)
        .eq('is_archived', false)
        .not('remind_minutes', 'is', null)
        .gte('due_date', localDateKey(from))
        .lte('due_date', localDateKey(to))
      return error ? null : (data ?? []) as ReminderTask[]
    }

    const check = async (tasks: ReminderTask[]) => {
      const ts = (await lifeTReady()).taskSheet
      const labels = reminderLabels(useAppLang.getState().lang)
      const nag = usePrefs.getState().reminder_nag
      const tz = lifeTimeZone()
      const now = Date.now()
      await scheduleNativeReminders('task', tasks.flatMap(task => {
        const due = taskDueAt(task)
        if (!due) return []
        const first = due.getTime() - (task.remind_minutes ?? 0) * 60_000
        const when = task.due_time ? ts.reminderAt(task.due_time.slice(0, 5)) : ts.reminderToday
        const last = task.reminded_at ? Date.parse(task.reminded_at) : null
        const snooze = task.reminder_snooze_until ? Date.parse(task.reminder_snooze_until) : null
        return upcomingTaskReminders(first, last, snooze, nag, tz, now).map(at => ({
          key: `${task.id}:${at}`, id: task.id, title: task.title,
          body: at > first ? `${ts.reminderBody(when)} · ${labels.pending}` : ts.reminderBody(when),
          at: new Date(at),
        }))
      }), labels).catch(() => undefined)
    }

    return electLeader('mycen-life-task-reminders', () => reminderLoop(load, check))
  }, [userId])
}
