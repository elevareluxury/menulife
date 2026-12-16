// Módulo "Contador": "Faltan 12 días para…". Reglas puras que comparten la página pública y Studio.
// La fecha y la hora se leen en la zona horaria de quien lo cargó (la de su dispositivo al guardar), así el
// lanzamiento es el mismo instante para todos los visitantes. Cuando llega, el módulo deja de mostrarse.

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/

export const COUNTDOWN_TEXT_MAX = 140
export const COUNTDOWN_CTA_MAX = 40

/** Diferencia (ms) entre la hora de pared de `tz` y UTC en ese instante */
function tzOffset(instant: number, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(instant))
  const get = (t: string) => Number(parts.find(p => p.type === t)?.value)
  return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')) - instant
}

/**
 * El instante (ms) de "AAAA-MM-DD" a las "HH:MM" (sin hora, 00:00) en la zona `tz`. null si la fecha no es válida.
 * Con una zona inválida o sin zona, UTC.
 */
export function countdownTarget(date: unknown, time: unknown, tz: unknown): number | null {
  if (typeof date !== 'string') return null
  const d = DATE_RE.exec(date)
  if (!d) return null
  const t = typeof time === 'string' ? TIME_RE.exec(time) : null
  const wall = Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]), t ? Number(t[1]) : 0, t ? Number(t[2]) : 0)
  const check = new Date(wall)
  if (check.getUTCMonth() !== Number(d[2]) - 1 || check.getUTCDate() !== Number(d[3])) return null
  if (typeof tz !== 'string' || !tz) return wall
  try {
    // Dos pasadas: la segunda corrige si justo cae en un cambio de horario
    let guess = wall - tzOffset(wall, tz)
    guess = wall - tzOffset(guess, tz)
    return guess
  } catch {
    return wall
  }
}

export interface CountdownLeft { days: number; hours: number; minutes: number; seconds: number }

/** Lo que falta hasta `target`, o null si ya llegó */
export function countdownLeft(target: number | null, now: number): CountdownLeft | null {
  if (target == null || target <= now) return null
  const s = Math.floor((target - now) / 1000)
  return { days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60 }
}
