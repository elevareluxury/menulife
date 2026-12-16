// Lo que lleva cada aviso push de Life OS (sin Deno ni red: también lo usan las pruebas, tests/unit/lifeReminders.test.ts)

export interface DueReminder {
  user_id: string
  kind: 'task' | 'habit'
  item_id: string
  title: string
  body: string | null
  url: string
  tag: string
  /** Idioma de la cuenta (los botones del aviso) */
  lang?: string | null
  /** Token de este aviso: autoriza "Posponer" sin sesión (life_reminder_snooze) */
  token?: string | null
  /** Es una repetición (la tarea o el hábito sigue sin hacerse) */
  repeat?: boolean | null
}

export interface PushAction { action: 'done' | 'snooze'; title: string }

export interface PushPayload {
  title: string
  body?: string
  url: string
  tag: string
  /** Para los botones "Hecho" y "Posponer" (sw.ts) */
  kind?: DueReminder['kind']
  id?: string
  token?: string
  actions?: PushAction[]
  /** Repetición: vuelve a sonar aunque reemplace el aviso anterior (mismo tag) */
  renotify?: boolean
}

/** Textos de los botones y de las repeticiones, en los 12 idiomas (también los usa la app abierta) */
export const REMINDER_LABELS: Record<string, { done: string; snooze: string; pending: string }> = {
  es: { done: 'Hecho', snooze: 'Posponer 1 h', pending: 'Sigue pendiente' },
  en: { done: 'Done', snooze: 'Snooze 1 h', pending: 'Still pending' },
  pt: { done: 'Feito', snooze: 'Adiar 1 h', pending: 'Ainda pendente' },
  fr: { done: 'Fait', snooze: 'Reporter 1 h', pending: 'Toujours en attente' },
  de: { done: 'Erledigt', snooze: '1 Std. später', pending: 'Noch offen' },
  it: { done: 'Fatto', snooze: 'Rimanda 1 h', pending: 'Ancora da fare' },
  zh: { done: '完成', snooze: '1 小时后提醒', pending: '仍未完成' },
  ja: { done: '完了', snooze: '1時間後に通知', pending: 'まだ未完了です' },
  ko: { done: '완료', snooze: '1시간 뒤 알림', pending: '아직 남아 있어요' },
  hi: { done: 'हो गया', snooze: '1 घंटे बाद', pending: 'अभी बाकी है' },
  ar: { done: 'تمّ', snooze: 'تأجيل ساعة', pending: 'ما زال معلّقًا' },
  ru: { done: 'Готово', snooze: 'Отложить на 1 ч', pending: 'Ещё не сделано' },
}
export const reminderLabels = (lang?: string | null) => REMINDER_LABELS[lang ?? ''] ?? REMINDER_LABELS.es

/** Tarea: el título y la hora ("⏰ 18:30"); hábito: el nombre y su ancla ("↪ el café"). Una repetición lo dice. */
export function pushPayload(r: DueReminder): PushPayload {
  const title = r.title.trim().slice(0, 120) || 'Mycen'
  const extra = r.body?.trim().slice(0, 120)
  const labels = reminderLabels(r.lang)
  const lines = [extra ? `${r.kind === 'task' ? '⏰' : '↪'} ${extra}` : '', r.repeat ? labels.pending : ''].filter(Boolean)
  const body = lines.length ? lines.join(' · ') : undefined
  // Sólo pantallas de Mycen (el aviso nunca lleva afuera)
  const url = r.url.startsWith('/') && !r.url.startsWith('//') ? r.url : '/life'
  const out: PushPayload = { title, body, url: withReminderMark(url, r.kind), tag: r.tag }
  if (r.token && /^[0-9a-f-]{36}$/i.test(r.token)) {
    out.kind = r.kind
    out.id = r.item_id
    out.token = r.token
    out.actions = [{ action: 'done', title: labels.done }, { action: 'snooze', title: labels.snooze }]
  }
  if (r.repeat) out.renotify = true
  return out
}

/**
 * ?aviso=<kind>.push: al tocarlo, Life OS registra reminder_opened y lo saca de la dirección
 * (lo mismo que reminderUrl en src/modules/life/lib/reminderOpen.ts, que acá no se puede importar).
 */
export function withReminderMark(url: string, kind: DueReminder['kind']): string {
  const [base, hash = ''] = url.split('#')
  return `${base}${base.includes('?') ? '&' : '?'}aviso=${kind}.push${hash ? `#${hash}` : ''}`
}

/** reminder_shown por recordatorio que llegó al menos a un dispositivo (sin título ni texto: sólo el tipo) */
export function shownEvents(delivered: DueReminder[]): Array<{ user_id: string; event: 'reminder_shown'; props: { kind: DueReminder['kind']; channel: 'push' } }> {
  return delivered.map(r => ({ user_id: r.user_id, event: 'reminder_shown', props: { kind: r.kind, channel: 'push' } }))
}

/** Comparación de la clave del cron sin cortar en el primer carácter distinto */
export function sameSecret(a: string | null, b: string | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}
