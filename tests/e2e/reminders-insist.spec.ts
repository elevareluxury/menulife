import { expect, test, type BrowserContext } from '@playwright/test'
import { createState, installSupabaseMock, OWNER_ID } from './support/mockSupabase'

// Avisos que insisten (20261220000001): una tarea sin hacer vuelve a avisar ("Sigue pendiente"), "Hecho" y "Posponer"
// del aviso la tildan o la corren 1 h, Ajustes → Avisos elige cuánto insiste y una tarea nueva con fecha avisa sola.

const pad = (n: number) => String(n).padStart(2, '0')
const ID = '40000000-0000-4000-8000-000000000001'

/** Una zona donde ahora es de día (10 a 19 h): las repeticiones no salen de noche, y la prueba corre a cualquier hora */
const ZONES = ['Pacific/Honolulu', 'America/Los_Angeles', 'America/New_York', 'America/Sao_Paulo', 'UTC', 'Europe/Madrid',
  'Asia/Dubai', 'Asia/Kolkata', 'Asia/Bangkok', 'Asia/Tokyo', 'Pacific/Auckland']
const hourIn = (tz: string, d: Date) => Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(d))
const DAY_TZ = ZONES.find(tz => { const h = hourIn(tz, new Date()); return h >= 10 && h <= 19 }) ?? 'UTC'
/** Fecha y hora de pared de un instante en esa zona */
function wall(d: Date, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}:00` }
}
const settings = (extra: Record<string, unknown> = {}) => [{
  user_id: OWNER_ID, language: 'es', currency: 'ARS', extra_currencies: [], timezone: DAY_TZ, week_start: 1, reminder_nag: 'soft', ...extra,
}]

function task(dueAgoMin: number, extra: Record<string, unknown> = {}) {
  const now = new Date()
  const due = wall(new Date(now.getTime() - dueAgoMin * 60_000), DAY_TZ)
  return {
    id: ID, user_id: OWNER_ID, type: 'task', title: 'Pagar la luz', content: null,
    due_date: due.date,
    due_time: due.time,
    remind_minutes: 0, reminded_at: null, reminder_snooze_until: null, completed_at: null, is_completed: false, is_archived: false,
    goal_id: null, is_focus: false, created_at: now.toISOString(), updated_at: now.toISOString(),
    recurrence: null, subtasks: [], next_occurrence_id: null, occurrence_of: null, ...extra,
  }
}

/** Como un celular sin aviso del sistema: el recordatorio sale en pantalla (se puede leer el texto) */
async function noSystemNotifications(context: BrowserContext) {
  await context.grantPermissions(['notifications'])
  await context.addInitScript(() => {
    const Original = window.Notification
    const Phone = function () { throw new TypeError('Illegal constructor') } as unknown as typeof Notification
    Object.defineProperty(Phone, 'permission', { get: () => Original.permission })
    Phone.requestPermission = Original.requestPermission.bind(Original)
    window.Notification = Phone
  })
}

test.use({ viewport: { width: 390, height: 844 } })

test('una tarea que sigue sin hacerse vuelve a avisar a los 15 minutos, y dice que sigue pendiente', async ({ page, context }) => {
  const state = createState()
  // Venció hace 16 min y ya avisó a la hora: toca el de +15 min
  const firstAt = new Date(Date.now() - 16 * 60_000).toISOString()
  state.tables.user_settings = settings()
  state.tables.life_brain_items = [task(16, { reminded_at: firstAt })]
  await installSupabaseMock(context, state, { signedIn: true })
  await noSystemNotifications(context)
  await page.goto('/life')
  await expect(page.getByText(/Pagar la luz.*Sigue pendiente/)).toBeVisible()
  await expect.poll(() => state.tables.life_brain_items[0].reminded_at).not.toBe(firstAt)
})

test('con "Una sola vez" no se repite', async ({ page, context }) => {
  const state = createState()
  state.tables.user_settings = settings({ reminder_nag: 'off' })
  const firstAt = new Date(Date.now() - 16 * 60_000).toISOString()
  state.tables.life_brain_items = [task(16, { reminded_at: firstAt })]
  await installSupabaseMock(context, state, { signedIn: true })
  await noSystemNotifications(context)
  await page.goto('/life')
  await expect(page.getByRole('heading', { level: 1, name: 'Mi día' })).toBeVisible()
  await page.waitForTimeout(1500)
  await expect(page.getByText(/Sigue pendiente/)).toHaveCount(0)
  expect(state.tables.life_brain_items[0].reminded_at).toBe(firstAt)
})

test('"Hecho" en el aviso abre las tareas y la tilda', async ({ page, context }) => {
  const state = createState()
  state.tables.life_brain_items = [task(5, { reminded_at: new Date().toISOString() })]
  await installSupabaseMock(context, state, { signedIn: true })
  await page.goto(`/life/brain?vista=tareas&hecho=task.${ID}`)
  await expect.poll(() => state.tables.life_brain_items[0].is_completed).toBe(true)
  await expect(page).not.toHaveURL(/hecho=/)
})

test('"Posponer" en el aviso lo corre 1 hora y lo dice', async ({ page, context }) => {
  const state = createState()
  state.tables.life_brain_items = [task(5, { reminded_at: new Date().toISOString() })]
  await installSupabaseMock(context, state, { signedIn: true })
  await page.goto(`/life/brain?vista=tareas&posponer=task.${ID}`)
  await expect(page.getByText('Listo, te lo recordamos en 1 hora.')).toBeVisible()
  await expect.poll(() => state.tables.life_brain_items[0].reminder_snooze_until).toBeTruthy()
  const until = Date.parse(String(state.tables.life_brain_items[0].reminder_snooze_until))
  expect(Math.abs(until - (Date.now() + 3_600_000))).toBeLessThan(120_000)
  await expect(page).not.toHaveURL(/posponer=/)
})

test('Ajustes → Avisos: se elige cuánto insiste y se guarda', async ({ page, context }) => {
  const state = createState()
  await installSupabaseMock(context, state, { signedIn: true })
  await page.goto('/life/settings')
  const group = page.getByRole('radiogroup', { name: 'Avisos' })
  await expect(group.getByRole('radio', { name: /Insistir un poco/ })).toHaveAttribute('aria-checked', 'true')
  await group.getByRole('radio', { name: /Insistir mucho/ }).click()
  await expect(group.getByRole('radio', { name: /Insistir mucho/ })).toHaveAttribute('aria-checked', 'true')
  await expect.poll(() => (state.tables.user_settings ?? []).find(r => r.user_id === OWNER_ID)?.reminder_nag).toBe('strong')
})

test('una tarea nueva con fecha avisa sola ("A la hora" de entrada)', async ({ page, context }) => {
  const state = createState()
  state.tables.life_brain_items = []
  await installSupabaseMock(context, state, { signedIn: true })
  await page.goto('/life/brain?vista=tareas')
  await page.getByRole('button', { name: /Nueva tarea|Agregar tarea/ }).first().click()
  const sheet = page.getByRole('dialog').last()
  await sheet.getByRole('textbox').first().fill('Llamar al médico')
  const tomorrow = new Date(Date.now() + 86_400_000)
  await sheet.locator('input[type="date"]').first().fill(`${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}`)
  await expect(sheet.getByLabel('Recordatorio')).toHaveValue('0')
  await sheet.getByRole('button', { name: 'Agregar tarea' }).last().click()
  await expect.poll(() => state.tables.life_brain_items.find(r => r.title === 'Llamar al médico')?.remind_minutes).toBe(0)
})
