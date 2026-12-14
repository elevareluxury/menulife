// Reglas puras del cupón: días que faltan para que venza (con la fecha de quien mira). Sin dependencias.

/** Días enteros entre hoy y el vencimiento ('YYYY-MM-DD'); null si la fecha no es válida */
export function couponDaysLeft(expires: string, today: string): number | null {
  const re = /^(\d{4})-(\d{2})-(\d{2})$/
  const a = re.exec(today)
  const b = re.exec(expires)
  if (!a || !b) return null
  const t = Date.UTC(+a[1], +a[2] - 1, +a[3])
  const e = Date.UTC(+b[1], +b[2] - 1, +b[3])
  if (Number.isNaN(t) || Number.isNaN(e)) return null
  return Math.round((e - t) / 86_400_000)
}

/** Cuándo vence, en palabras, si falta menos de una semana ("Vence mañana"); si falta más o ya venció, null */
export function couponCountdown(daysLeft: number | null, t: { expiresToday: string; expiresTomorrow: string; expiresInDays: string }): string | null {
  if (daysLeft == null || daysLeft < 0 || daysLeft > 6) return null
  if (daysLeft === 0) return t.expiresToday
  if (daysLeft === 1) return t.expiresTomorrow
  return t.expiresInDays.replace('{n}', String(daysLeft))
}
