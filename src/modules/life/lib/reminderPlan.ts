// Avisos que insisten: cuándo vuelve a avisar una tarea o un hábito que sigue sin hacerse. Es el mismo plan de la base
// (life_task_reminder_due / life_habit_reminder_due en 20261220000001_life_reminders_insist.sql); acá lo usa la app
// nativa para programar las repeticiones en el teléfono. Puro (sin red ni DOM): tests/unit/reminderPlan.test.ts.
//
//   off    → una sola vez.
//   soft   → tareas: al momento, +15 min, +1 h, +3 h y a las 9 del día siguiente; hábitos: a su hora, +2 h y a las 20.
//   strong → tareas: cada 30 min (y a las 8 después de la noche) durante 7 días; hábitos como soft.
// Las repeticiones nunca salen entre las 22 y las 8 (hora de la cuenta). "Posponer" deja sólo el aviso pospuesto y
// lo que el plan tenía después.
import { dateKeyOf, zonedParts, zonedTimeToDate } from './zonedTime'
import type { ReminderNag } from './reminderNag'

export { REMINDER_NAGS, isReminderNag, type ReminderNag } from './reminderNag'

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
/** Una tarea con "insistir mucho" deja de avisar a los 7 días */
const STRONG_DAYS = 7
/** Un aviso perdido de hace más de esto no se manda (tareas 12 h, hábitos 2 h) */
const TASK_LATE = 12 * HOUR
const HABIT_LATE = 2 * HOUR

const quiet = (at: number, tz: string) => { const h = zonedParts(new Date(at), tz).hour; return h >= 22 || h < 8 }
const nextDay = (key: string) => {
  const d = new Date(`${key}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

/** Todos los avisos del plan de una tarea hasta `until` (instantes en ms), en orden. `first` = vence − anticipación. */
export function taskReminderTimes(first: number, nag: ReminderNag, tz: string, until: number): number[] {
  const out = [first]
  if (nag === 'soft') {
    for (const x of [first + 15 * MIN, first + HOUR, first + 3 * HOUR]) if (!quiet(x, tz)) out.push(x)
    out.push(zonedTimeToDate(nextDay(dateKeyOf(new Date(first), tz)), '09:00', tz).getTime())
  } else if (nag === 'strong') {
    const end = Math.min(until, first + STRONG_DAYS * DAY)
    for (let x = first + 30 * MIN; x <= end; x += 30 * MIN) if (!quiet(x, tz)) out.push(x)
    // Y a las 8 de cada mañana (el horario de cada 30 min puede no caer justo a las 8)
    for (let key = nextDay(dateKeyOf(new Date(first), tz)); ; key = nextDay(key)) {
      const m = zonedTimeToDate(key, '08:00', tz).getTime()
      if (m > end) break
      if (m > first) out.push(m)
    }
  }
  return [...new Set(out)].filter(x => x <= until).sort((a, b) => a - b)
}

/** Los avisos de un hábito el día `day` (YYYY-MM-DD) a la hora `time` (HH:MM) */
export function habitReminderTimes(day: string, time: string, nag: ReminderNag, tz: string): number[] {
  const a = zonedTimeToDate(day, time.slice(0, 5), tz).getTime()
  const out = [a]
  if (nag !== 'off') {
    for (const x of [a + 2 * HOUR, zonedTimeToDate(day, '20:00', tz).getTime()]) {
      if (x > a && dateKeyOf(new Date(x), tz) === day && !quiet(x, tz)) out.push(x)
    }
  }
  return [...new Set(out)].sort((x, y) => x - y)
}

/** Con "Posponer": sólo el aviso pospuesto y lo que el plan tenía después */
function withSnooze(times: number[], snooze: number | null): number[] {
  if (snooze == null) return times
  return [...new Set([...times.filter(x => x >= snooze), snooze])].sort((a, b) => a - b)
}

/** El aviso que toca ahora (el último del plan que ya llegó y es posterior al último enviado), o null */
function dueOf(times: number[], last: number | null, now: number, late: number): number | null {
  const ok = times.filter(x => x <= now && (last == null || x > last) && x >= now - late)
  return ok.length ? ok[ok.length - 1] : null
}

export function taskReminderDue(first: number, last: number | null, snooze: number | null, nag: ReminderNag, tz: string, now: number): number | null {
  // Pasados los 7 días, "insistir mucho" ya no repite (igual que la base)
  const plan = nag === 'strong' && now - first > STRONG_DAYS * DAY ? 'off' : nag
  return dueOf(withSnooze(taskReminderTimes(first, plan, tz, now), snooze), last, now, TASK_LATE)
}

export function habitReminderDue(day: string, time: string, last: number | null, snooze: number | null, nag: ReminderNag, tz: string, now: number): number | null {
  return dueOf(withSnooze(habitReminderTimes(day, time, nag, tz), snooze), last, now, HABIT_LATE)
}

/** Los próximos avisos de una tarea (después de `now` y del último enviado), hasta `horizon` ms: los programa la app nativa */
export function upcomingTaskReminders(first: number, last: number | null, snooze: number | null, nag: ReminderNag, tz: string, now: number, horizon = 2 * DAY): number[] {
  return withSnooze(taskReminderTimes(first, nag, tz, now + horizon), snooze).filter(x => x > now && (last == null || x > last))
}

/** Los próximos avisos de un hábito el día `day` */
export function upcomingHabitReminders(day: string, time: string, last: number | null, snooze: number | null, nag: ReminderNag, tz: string, now: number): number[] {
  return withSnooze(habitReminderTimes(day, time, nag, tz), snooze).filter(x => x > now && (last == null || x > last))
}
