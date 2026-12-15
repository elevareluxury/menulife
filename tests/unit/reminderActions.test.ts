import { describe, expect, it } from 'vitest'
import { pushPayload, REMINDER_LABELS, type DueReminder } from '../../supabase/functions/life-reminders/payload'
import { parseActionParam, reminderActionPath } from '@/modules/life/lib/reminderActions'
import { snoozeRequest } from '../../api/reminder-snooze'
import { APP_LANGS } from '@/i18n/app/languages'

// Avisos que insisten: botones "Hecho" y "Posponer 1 h" (push, app abierta y app nativa) y el aviso que se repite.

const ID = '3f2b8c1e-1d2a-4b5c-8d9e-0a1b2c3d4e5f'
const TOKEN = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d'
const base: DueReminder = {
  user_id: 'u1', kind: 'task', item_id: ID, title: 'Pagar la luz', body: '18:30',
  url: '/life/brain?vista=tareas', tag: `life-task-${ID}`, lang: 'en', token: TOKEN, repeat: false,
}

describe('aviso con botones', () => {
  it('con token: lleva tipo, id, token y los dos botones en el idioma de la cuenta', () => {
    expect(pushPayload(base)).toMatchObject({
      kind: 'task', id: ID, token: TOKEN,
      actions: [{ action: 'done', title: 'Done' }, { action: 'snooze', title: 'Snooze 1 h' }],
    })
    expect(pushPayload(base).renotify).toBeUndefined()
  })

  it('una repetición dice que sigue pendiente y vuelve a sonar', () => {
    const p = pushPayload({ ...base, lang: 'es', repeat: true })
    expect(p.body).toBe('⏰ 18:30 · Sigue pendiente')
    expect(p.renotify).toBe(true)
  })

  it('sin token (o con uno raro), sin botones', () => {
    expect(pushPayload({ ...base, token: null }).actions).toBeUndefined()
    expect(pushPayload({ ...base, token: '<script>' }).actions).toBeUndefined()
  })

  it('idioma desconocido: español', () => {
    expect(pushPayload({ ...base, lang: 'xx' }).actions?.[0].title).toBe('Hecho')
  })

  it('los textos están en los 12 idiomas', () => {
    for (const lang of APP_LANGS) {
      const l = REMINDER_LABELS[lang]
      expect(l, lang).toBeDefined()
      expect(l.done && l.snooze && l.pending, lang).toBeTruthy()
    }
  })
})

describe('botón tocado → pantalla', () => {
  it('"Hecho" y "Posponer" agregan su parámetro; tocar el aviso, nada', () => {
    expect(reminderActionPath('/life/habits', 'done', 'habit', ID)).toBe(`/life/habits?hecho=habit.${ID}`)
    expect(reminderActionPath('/life/brain?vista=tareas', 'snooze', 'task', ID)).toBe(`/life/brain?vista=tareas&posponer=task.${ID}`)
    expect(reminderActionPath('/life/habits', 'tap', 'habit', ID)).toBe('/life/habits')
    expect(reminderActionPath('/life/habits', 'done', 'otro', ID)).toBe('/life/habits')
    expect(reminderActionPath('/life/habits', 'done', 'habit', '../x')).toBe('/life/habits')
  })

  it('el parámetro se valida', () => {
    expect(parseActionParam(`task.${ID}`)).toEqual({ kind: 'task', id: ID })
    expect(parseActionParam('task.1')).toBeNull()
    expect(parseActionParam(`goal.${ID}`)).toBeNull()
    expect(parseActionParam(null)).toBeNull()
  })
})

describe('/api/reminder-snooze', () => {
  it('sólo acepta tipo, id y token con forma de uuid; siempre 1 h', () => {
    expect(snoozeRequest({ kind: 'task', id: ID, token: TOKEN })).toEqual({ p_kind: 'task', p_id: ID, p_token: TOKEN, p_minutes: 60 })
    expect(snoozeRequest({ kind: 'task', id: ID, token: TOKEN, minutes: 5 })?.p_minutes).toBe(60)
    expect(snoozeRequest({ kind: 'note', id: ID, token: TOKEN })).toBeNull()
    expect(snoozeRequest({ kind: 'task', id: 'x', token: TOKEN })).toBeNull()
    expect(snoozeRequest({ kind: 'task', id: ID })).toBeNull()
    expect(snoozeRequest(null)).toBeNull()
  })
})
