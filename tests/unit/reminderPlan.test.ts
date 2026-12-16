import { describe, expect, it } from 'vitest'
import { habitReminderDue, taskReminderDue, upcomingHabitReminders, upcomingTaskReminders } from '../../src/modules/life/lib/reminderPlan'

// El plan de avisos que insisten: los mismos casos que tests/db/life_reminders_insist.test.sql (la base y la app nativa
// tienen que avisar a las mismas horas).

const at = (iso: string) => Date.parse(iso)
const T = at('2026-12-10T14:00:00Z')
const M = 60_000

describe('taskReminderDue', () => {
  it('soft: al momento, +15 min, +1 h, +3 h y a las 9 del día siguiente', () => {
    expect(taskReminderDue(T, null, null, 'soft', 'UTC', T)).toBe(T)
    expect(taskReminderDue(T, T, null, 'soft', 'UTC', T + 10 * M)).toBeNull()
    expect(taskReminderDue(T, T, null, 'soft', 'UTC', T + 15 * M)).toBe(T + 15 * M)
    expect(taskReminderDue(T, T + 15 * M, null, 'soft', 'UTC', T + 60 * M)).toBe(T + 60 * M)
    expect(taskReminderDue(T, T + 60 * M, null, 'soft', 'UTC', T + 180 * M)).toBe(T + 180 * M)
    expect(taskReminderDue(T, T + 180 * M, null, 'soft', 'UTC', at('2026-12-11T08:59:00Z'))).toBeNull()
    expect(taskReminderDue(T, T + 180 * M, null, 'soft', 'UTC', at('2026-12-11T09:00:00Z'))).toBe(at('2026-12-11T09:00:00Z'))
    expect(taskReminderDue(T, at('2026-12-11T09:00:00Z'), null, 'soft', 'UTC', at('2026-12-11T12:00:00Z'))).toBeNull()
  })

  it('si se perdieron varios, sale uno solo (el último)', () => {
    expect(taskReminderDue(T, T, null, 'soft', 'UTC', T + 120 * M)).toBe(T + 60 * M)
  })

  it('off: una sola vez', () => {
    expect(taskReminderDue(T, T, null, 'off', 'UTC', T + 60 * M)).toBeNull()
  })

  it('strong: cada 30 min de día, nada de noche, a las 8 de nuevo, hasta 7 días', () => {
    expect(taskReminderDue(T, T, null, 'strong', 'UTC', T + 31 * M)).toBe(T + 30 * M)
    expect(taskReminderDue(T, T + 30 * M, null, 'strong', 'UTC', T + 50 * M)).toBeNull()
    expect(taskReminderDue(T, at('2026-12-10T21:30:00Z'), null, 'strong', 'UTC', at('2026-12-10T23:10:00Z'))).toBeNull()
    expect(taskReminderDue(T, at('2026-12-10T21:30:00Z'), null, 'strong', 'UTC', at('2026-12-11T08:05:00Z'))).toBe(at('2026-12-11T08:00:00Z'))
    expect(taskReminderDue(T, at('2026-12-17T13:30:00Z'), null, 'strong', 'UTC', at('2026-12-17T15:00:00Z'))).toBeNull()
  })

  it('el primero sale de noche (lo eligió la persona); las repeticiones no', () => {
    const late = at('2026-12-10T23:00:00Z')
    expect(taskReminderDue(late, null, null, 'soft', 'UTC', late)).toBe(late)
    expect(taskReminderDue(late, late, null, 'soft', 'UTC', at('2026-12-11T02:30:00Z'))).toBeNull()
  })

  it('pospuesto: no salen los del plan de antes; sale a la hora pospuesta y sigue el plan', () => {
    const s = T + 65 * M
    expect(taskReminderDue(T, T, s, 'soft', 'UTC', T + 60 * M)).toBeNull()
    expect(taskReminderDue(T, T, s, 'soft', 'UTC', s)).toBe(s)
    expect(taskReminderDue(T, s, s, 'soft', 'UTC', T + 180 * M)).toBe(T + 180 * M)
  })

  it('lo de más de 12 h no se avisa', () => {
    expect(taskReminderDue(T, null, null, 'off', 'UTC', T + 13 * 60 * M)).toBeNull()
  })

  it('en la zona de la cuenta: la noche es la de Buenos Aires', () => {
    // 20:00 en Buenos Aires = 23:00 UTC; +3 h = 23:00 en Buenos Aires (de noche): no
    const ba = at('2026-12-10T23:00:00Z')
    expect(taskReminderDue(ba, ba + 60 * M, null, 'soft', 'America/Argentina/Buenos_Aires', ba + 180 * M)).toBeNull()
    expect(taskReminderDue(ba, ba + 60 * M, null, 'soft', 'America/Argentina/Buenos_Aires', at('2026-12-11T12:00:00Z'))).toBe(at('2026-12-11T12:00:00Z'))
  })
})

describe('habitReminderDue', () => {
  it('a su hora, +2 h y a las 20; off sólo a su hora; nada de noche', () => {
    expect(habitReminderDue('2026-12-10', '09:00', null, null, 'soft', 'UTC', at('2026-12-10T09:00:00Z'))).toBe(at('2026-12-10T09:00:00Z'))
    expect(habitReminderDue('2026-12-10', '09:00', at('2026-12-10T09:00:00Z'), null, 'soft', 'UTC', at('2026-12-10T11:00:00Z'))).toBe(at('2026-12-10T11:00:00Z'))
    expect(habitReminderDue('2026-12-10', '09:00', at('2026-12-10T11:00:00Z'), null, 'soft', 'UTC', at('2026-12-10T20:00:00Z'))).toBe(at('2026-12-10T20:00:00Z'))
    expect(habitReminderDue('2026-12-10', '09:00', at('2026-12-10T09:00:00Z'), null, 'off', 'UTC', at('2026-12-10T11:00:00Z'))).toBeNull()
    expect(habitReminderDue('2026-12-10', '21:00', at('2026-12-10T21:00:00Z'), null, 'soft', 'UTC', at('2026-12-10T23:30:00Z'))).toBeNull()
  })
})

describe('lo que programa la app nativa', () => {
  it('tarea soft: las repeticiones que faltan, en orden', () => {
    expect(upcomingTaskReminders(T, null, null, 'soft', 'UTC', T - M)).toEqual([
      T, T + 15 * M, T + 60 * M, T + 180 * M, at('2026-12-11T09:00:00Z'),
    ])
    expect(upcomingTaskReminders(T, T, null, 'off', 'UTC', T + M)).toEqual([])
  })

  it('tarea strong: cada 30 min de día dentro del horizonte, a las 8 al otro día', () => {
    const next = upcomingTaskReminders(T, null, null, 'strong', 'UTC', T + 7 * 60 * M + M, 12 * 60 * M)
    expect(next[0]).toBe(at('2026-12-10T21:30:00Z'))
    expect(next).toContain(at('2026-12-11T08:00:00Z'))
    expect(next.some(x => { const h = new Date(x).getUTCHours(); return h >= 22 || h < 8 })).toBe(false)
  })

  it('hábito: lo que queda de hoy', () => {
    expect(upcomingHabitReminders('2026-12-10', '09:00', at('2026-12-10T09:00:00Z'), null, 'soft', 'UTC', at('2026-12-10T10:00:00Z')))
      .toEqual([at('2026-12-10T11:00:00Z'), at('2026-12-10T20:00:00Z')])
  })
})
