// Cuánto insisten los recordatorios (user_settings.reminder_nag, 20261220000001). Aparte de reminderPlan.ts: lo lee
// prefs.ts, que viaja con todas las páginas (también el perfil público), y no tiene que arrastrar el plan entero.
export const REMINDER_NAGS = ['off', 'soft', 'strong'] as const
export type ReminderNag = typeof REMINDER_NAGS[number]
export const isReminderNag = (v: unknown): v is ReminderNag => REMINDER_NAGS.includes(v as ReminderNag)
