// Botones de los recordatorios ("Hecho" y "Posponer 1 h"): el aviso abre su pantalla con ?hecho=<tipo>.<id> o
// ?posponer=<tipo>.<id> (sw.ts en la web, NativeBridge en la app) y Life OS lo hace con la sesión: la pantalla de
// tareas o de hábitos la tilda (useReminderDone) y LifeShell la pospone (useReminderSnooze). Puro: sin red ni React.

export const DONE_PARAM = 'hecho'
export const SNOOZE_PARAM = 'posponer'
export type ReminderActionKind = 'task' | 'habit'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** "task.<uuid>" → { kind, id }; cualquier otra cosa, null */
export function parseActionParam(raw: string | null): { kind: ReminderActionKind; id: string } | null {
  const m = raw?.match(/^(task|habit)\.(.+)$/)
  return m && UUID_RE.test(m[2]) ? { kind: m[1] as ReminderActionKind, id: m[2] } : null
}

/** La pantalla del aviso con el botón que se tocó ("done" / "snooze"); tocar el aviso en sí, la pantalla tal cual */
export function reminderActionPath(path: string, actionId: string | undefined, kind: unknown, id: unknown): string {
  const key = actionId === 'done' ? DONE_PARAM : actionId === 'snooze' ? SNOOZE_PARAM : null
  if (!key || (kind !== 'task' && kind !== 'habit') || typeof id !== 'string' || !UUID_RE.test(id)) return path
  const [base, hash = ''] = path.split('#')
  return `${base}${base.includes('?') ? '&' : '?'}${key}=${kind}.${id}${hash ? `#${hash}` : ''}`
}
