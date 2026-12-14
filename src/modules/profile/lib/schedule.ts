import type { DaySchedule, WeekSchedule } from './profileTypes'

export const WEEK_DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const
type Day = (typeof WEEK_DAYS)[number]

const JS_DAYS: Day[] = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

function toMinutes(hhmm: string | undefined): number | null {
  if (!hhmm) return null
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm)
  if (!m) return null
  return Number(m[1]) * 60 + Number(m[2])
}

/** Día y minuto actuales en la zona horaria del negocio (no la del visitante). */
export function nowInTimezone(timezone: string | null | undefined, date = new Date()): { day: Day; minutes: number } {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone || 'America/Argentina/Buenos_Aires',
      weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(date)
    const get = (t: string) => parts.find(p => p.type === t)?.value ?? ''
    const day = get('weekday').toLowerCase() as Day
    return { day, minutes: Number(get('hour')) * 60 + Number(get('minute')) }
  } catch {
    return { day: JS_DAYS[date.getDay()], minutes: date.getHours() * 60 + date.getMinutes() }
  }
}

function isWithin(slot: DaySchedule | undefined, minutes: number, part: 'same_day' | 'after_midnight'): boolean {
  if (!slot || slot.closed) return false
  const open = toMinutes(slot.open)
  const close = toMinutes(slot.close)
  if (open == null || close == null) return false
  const overnight = close <= open // ej. 20:00–02:00 o 11:00–00:00
  if (part === 'same_day') return overnight ? minutes >= open : minutes >= open && minutes < close
  return overnight && minutes < close
}

/**
 * ¿Está abierto ahora? Soporta horarios que cruzan la medianoche.
 * Devuelve null si no hay datos suficientes (no se inventa un estado).
 */
export function isOpenNow(schedule: WeekSchedule | null | undefined, timezone?: string | null, date = new Date()): boolean | null {
  if (!schedule || typeof schedule !== 'object') return null
  const hasData = WEEK_DAYS.some(d => schedule[d]?.closed || (schedule[d]?.open && schedule[d]?.close))
  if (!hasData) return null

  const { day, minutes } = nowInTimezone(timezone, date)
  const prevDay = WEEK_DAYS[(WEEK_DAYS.indexOf(day) + 6) % 7]
  return isWithin(schedule[day], minutes, 'same_day') || isWithin(schedule[prevDay], minutes, 'after_midnight')
}

export function todayKey(timezone?: string | null, date = new Date()): Day {
  return nowInTimezone(timezone, date).day
}

export interface HoursStatus {
  open: boolean
  /** Hora del próximo cambio (cierra o abre), HH:MM como está guardada */
  at: string
  /** Si está cerrado: en cuántos días abre (0 = hoy, 1 = mañana…) y qué día */
  inDays: number
  day: Day
}

const validSlot = (s: DaySchedule | undefined): s is DaySchedule & { open: string; close: string } =>
  !!s && !s.closed && toMinutes(s.open) != null && toMinutes(s.close) != null

/**
 * Estado del horario para mostrar arriba del módulo: abierto (y a qué hora cierra) o cerrado (y cuándo abre).
 * null si no hay datos o nunca abre: no se inventa nada.
 */
export function hoursStatus(schedule: WeekSchedule | null | undefined, timezone?: string | null, date = new Date()): HoursStatus | null {
  const open = isOpenNow(schedule, timezone, date)
  if (open == null || !schedule) return null
  const { day, minutes } = nowInTimezone(timezone, date)
  const idx = WEEK_DAYS.indexOf(day)
  if (open) {
    const today = schedule[day]
    // Abierto por el horario de hoy, o por el de ayer que pasó la medianoche
    const slot = isWithin(today, minutes, 'same_day') ? today : schedule[WEEK_DAYS[(idx + 6) % 7]]
    return validSlot(slot) ? { open: true, at: slot.close.slice(0, 5), inDays: 0, day } : null
  }
  for (let i = 0; i < 8; i++) {
    const d = WEEK_DAYS[(idx + i) % 7]
    const slot = schedule[d]
    if (!validSlot(slot)) continue
    if (i === 0 && toMinutes(slot.open)! <= minutes) continue
    return { open: false, at: slot.open.slice(0, 5), inDays: i, day: d }
  }
  return null
}

export interface DayBar {
  /** Tramos abiertos de hoy, en % del día (0 = 00:00, 100 = 24:00) */
  spans: { from: number; to: number }[]
  /** Dónde está ahora, en % del día */
  now: number
}

/**
 * Barra del día para el módulo Horarios: los tramos en que abre hoy (incluido lo que quedó del horario de ayer que
 * pasó la medianoche) y la hora actual, con la hora del negocio. null si hoy no abre o no hay datos.
 */
export function dayBar(schedule: WeekSchedule | null | undefined, timezone?: string | null, date = new Date()): DayBar | null {
  if (!schedule || typeof schedule !== 'object') return null
  const { day, minutes } = nowInTimezone(timezone, date)
  const idx = WEEK_DAYS.indexOf(day)
  const pct = (m: number) => Math.round((m / 1440) * 1000) / 10
  const spans: DayBar['spans'] = []
  const prev = schedule[WEEK_DAYS[(idx + 6) % 7]]
  if (validSlot(prev)) {
    const open = toMinutes(prev.open)!
    const close = toMinutes(prev.close)!
    if (close <= open && close > 0) spans.push({ from: 0, to: pct(close) })
  }
  const today = schedule[day]
  if (validSlot(today)) {
    const open = toMinutes(today.open)!
    const close = toMinutes(today.close)!
    spans.push({ from: pct(open), to: close <= open ? 100 : pct(close) })
  }
  return spans.length ? { spans, now: pct(minutes) } : null
}
