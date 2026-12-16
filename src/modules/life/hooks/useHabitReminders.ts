import { useEffect } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { isNativeApp } from '@/lib/platform'
import { usePrefs } from '@/lib/prefs'
import { useAppLang } from '@/i18n/app/store'
import { lifeT, lifeTReady } from '@/i18n/app/life'
import { scheduleNativeReminders, type NativeReminder } from '../lib/nativeReminders'
import { electLeader, reminderLoop } from '../lib/reminderLeader'
import { habitReminderTimes, upcomingHabitReminders } from '../lib/reminderPlan'
import { lifeTimeZone, todayKey } from '../lib/zonedTime'
import { frequencyOf, isDone, isScheduledOn } from '../lib/habitStreak'
import { anchorHasPrefix, anchorLabel } from '../lib/habitAnchor'
import { reminderLabels } from '../../../../supabase/functions/life-reminders/payload'

const db = supabase as unknown as SupabaseClient

interface HabitRow {
  id: string; name: string; anchor: string | null; frequency: unknown
  target_value: number | null; reminder_time: string | null
}

/**
 * Recordatorio por hábito en la app de iOS/Android (V1 · etapa 10): se programan en el teléfono los próximos 7 días,
 * a la hora elegida, los días que le toca y, si sigue sin hacerse, con sus repeticiones (lib/reminderPlan.ts: +2 h y a
 * las 20, según Ajustes → Avisos). Texto: "Después de {ancla}: {hábito}" o sólo el hábito. El de hoy no se programa
 * si ya se cumplió, y respeta lo ya avisado o pospuesto (life_my_habit_reminder_state). En la web los avisa
 * `useReminderClaims` (app abierta) y el push (app cerrada).
 */
export function useHabitReminders(userId: string | undefined) {
  useEffect(() => {
    if (!userId || !isNativeApp()) return

    const load = async () => {
      const { data, error } = await db.from('life_habits')
        .select('id,name,anchor,frequency,target_value,reminder_time')
        .eq('user_id', userId).eq('is_active', true).eq('reminder_enabled', true)
      return error ? null : (data ?? []) as HabitRow[]
    }

    const check = async (habits: HabitRow[]) => {
      await lifeTReady()   // los textos del aviso, en el idioma de la cuenta
      await scheduleNativeHabits(userId, habits).catch(() => undefined)
    }

    return electLeader('mycen-life-habit-reminders', () => reminderLoop(load, check))
  }, [userId])
}

function reminderText(h: HabitRow): string {
  const p = lifeT().habitPlus
  return h.anchor
    ? (anchorHasPrefix(h.anchor, p.afterAnchor) ? `${anchorLabel(h.anchor, p.afterAnchor)}: ${h.name}` : p.reminderBody(h.anchor, h.name))
    : h.name
}

async function scheduleNativeHabits(userId: string, habits: HabitRow[]) {
  const now = Date.now()
  const tz = lifeTimeZone()
  const nag = usePrefs.getState().reminder_nag
  const labels = reminderLabels(useAppLang.getState().lang)
  const today = todayKey(tz, new Date(now))
  const withTime = habits.filter(h => h.reminder_time)
  const [{ data: logs }, { data: state }] = await Promise.all([
    db.from('life_habit_logs').select('habit_id,value').eq('user_id', userId).eq('completed_date', today).in('habit_id', withTime.map(h => h.id)),
    db.rpc('life_my_habit_reminder_state'),
  ])
  const doneToday = new Set((logs ?? []).filter(l => isDone(Number(l.value ?? 1), withTime.find(h => h.id === l.habit_id)?.target_value ?? null)).map(l => l.habit_id as string))
  const todayState = new Map(((state ?? []) as { habit_id: string; day: string; last_at: string | null; snooze_until: string | null }[])
    .filter(s => s.day === today).map(s => [s.habit_id, s]))
  const items: NativeReminder[] = []
  for (let i = 0; i < 7; i++) {
    const day = todayKey(tz, new Date(now + i * 86_400_000))
    for (const h of withTime) {
      if (!isScheduledOn(frequencyOf(h.frequency), day) || (i === 0 && doneToday.has(h.id))) continue
      const time = h.reminder_time!.slice(0, 5)
      const st = i === 0 ? todayState.get(h.id) : undefined
      const times = i === 0
        ? upcomingHabitReminders(day, time, st?.last_at ? Date.parse(st.last_at) : null, st?.snooze_until ? Date.parse(st.snooze_until) : null, nag, tz, now)
        : habitReminderTimes(day, time, nag, tz)
      const first = habitReminderTimes(day, time, 'off', tz)[0]
      for (const at of times) {
        items.push({ key: `${h.id}:${day}:${at}`, id: h.id, title: reminderText(h), body: at > first ? labels.pending : undefined, at: new Date(at) })
      }
    }
  }
  await scheduleNativeReminders('habit', items, labels)
}
