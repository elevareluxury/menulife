import { expect, test } from '@playwright/test'
import { settledAxe } from './support/settle'
import { createState, installSupabaseMock, OWNER_ID, profileRow } from './support/mockSupabase'

// Chat de soporte en la app (20261218000001): botón con contador, conversación que se actualiza sola, "Visto" y el
// panel en vivo con puntos de no leídos y presencia. Realtime no existe en el mock: la app cae a preguntar y se pone al
// día al volver a la pestaña (lo que se prueba acá). Las reglas de verdad: tests/db/support_chat.test.sql.

const wakeUp = () => document.dispatchEvent(new Event('visibilitychange'))

test('desde Mi día: abrir el chat, mandar un mensaje corto y ver la respuesta del equipo con su contador', async ({ page, context }) => {
  const state = createState({ profiles: [profileRow()] })
  await installSupabaseMock(context, state, { signedIn: true })
  await page.goto('/life')
  const button = page.getByTestId('support-chat-button')
  await expect(button).toHaveAccessibleName('Chat con el equipo')
  await button.click()

  const sheet = page.getByRole('dialog', { name: 'Chat con el equipo de Mycen' })
  await expect(sheet.getByRole('status')).toHaveText('Te respondemos por acá y por mail, en menos de 24 horas.')
  await expect(sheet).toContainText('Contanos qué pasa o en qué te ayudamos')
  await sheet.getByRole('button', { name: 'Enviar' }).click()
  await expect(sheet.getByRole('alert')).toHaveText('Escribí un mensaje.')
  await sheet.getByRole('textbox', { name: 'Tu mensaje' }).fill('hola')
  await sheet.getByRole('button', { name: 'Enviar' }).click()
  await expect(sheet.getByRole('list').getByText('hola')).toBeVisible()
  expect(state.tables.support_tickets[0]).toMatchObject({ kind: 'question', context: { channel: 'chat', area: 'life' } })

  // El equipo lo lee (Visto) y responde mientras el chat está abierto
  const t = state.tables.support_tickets[0]
  t.team_read_at = new Date(Date.now() + 1000).toISOString()
  state.supportTeamOnline = true
  await page.evaluate(wakeUp)
  await expect(sheet.getByTestId('support-chat-seen')).toHaveText('Visto')
  await expect(sheet.getByRole('status')).toHaveText('El equipo está en línea: te responde en minutos.')
  state.tables.support_messages.push({ id: 'sm-team', ticket_id: t.id, author: 'team', body: '¡Hola! ¿En qué te ayudo?',
    created_at: new Date().toISOString(), email_status: 'skipped', email_error: null, author_id: OWNER_ID })
  await page.evaluate(wakeUp)
  await expect(sheet.getByText('¡Hola! ¿En qué te ayudo?')).toBeVisible()
  await expect(sheet.getByTestId('support-chat-seen')).toHaveCount(0)

  // Cerrado: una respuesta nueva suma al contador del botón
  await sheet.getByRole('button', { name: 'Cerrar' }).click()
  state.tables.support_messages.push({ id: 'sm-team-2', ticket_id: t.id, author: 'team', body: 'Ya lo arreglamos',
    created_at: new Date(Date.now() + 60_000).toISOString(), email_status: 'sent', email_error: null, author_id: OWNER_ID })
  await page.reload()
  await expect(page.getByTestId('support-chat-unread')).toHaveText('1')
  await expect(button).toHaveAccessibleName('Chat con el equipo · 1 mensaje sin leer')
})

test('el link del push (?ayuda=1) abre el chat en Studio y se saca de la dirección; axe en los dos temas', async ({ page, context }) => {
  for (const scheme of ['dark', 'light'] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const state = createState({ profiles: [profileRow()] })
    const now = new Date().toISOString()
    state.tables.support_tickets = [{ id: 'tk-1', number: 1001, user_id: OWNER_ID, email: 'ana@example.com', kind: 'question',
      status: 'waiting_user', priority: 'normal', locale: 'es', assignee: null, profile_id: null, verified: true,
      context: { channel: 'chat' }, created_at: now, updated_at: now, due_at: now }]
    state.tables.support_messages = [
      { id: 'sm-1', ticket_id: 'tk-1', author: 'user', body: 'No puedo publicar', created_at: now, email_status: null, email_error: null },
      { id: 'sm-2', ticket_id: 'tk-1', author: 'team', body: 'Probá de nuevo ahora', created_at: now, email_status: 'sent', email_error: null },
    ]
    await installSupabaseMock(context, state, { signedIn: true })
    await page.goto('/studio?ayuda=1')
    const sheet = page.getByRole('dialog', { name: 'Chat con el equipo de Mycen' })
    await expect(sheet.getByText('Probá de nuevo ahora')).toBeVisible()
    await expect(page).toHaveURL(/\/studio$/)
    const results = await (await settledAxe(page)).include('.my-sheet').withTags(['wcag2a', 'wcag2aa']).analyze()
    expect(results.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`)).toEqual([])
    await context.clearCookies()
  }
})

test('el panel de Soporte: en vivo, punto de no leídos que se va al abrir y "Sin mail" si lo vio en el chat', async ({ page }) => {
  const state = createState({ profiles: [profileRow()] })
  const now = new Date().toISOString()
  state.tables.super_admins.push({ id: 'sa-1', user_id: OWNER_ID })
  state.tables.support_tickets = [{ id: 'tk-1', number: 1001, user_id: OWNER_ID, email: 'ana@example.com', kind: 'question',
    status: 'new', priority: 'normal', locale: 'es', assignee: null, profile_id: null, verified: true,
    context: { channel: 'chat', area: 'studio' }, created_at: now, updated_at: now, due_at: new Date(Date.now() + 3_600_000).toISOString() }]
  state.tables.support_messages = [{ id: 'sm-1', ticket_id: 'tk-1', author: 'user', body: 'hola', created_at: now, email_status: null, email_error: null }]
  await installSupabaseMock(page.context(), state, { signedIn: true })
  await page.route('**/functions/v1/support-mail', async route => {
    const body = route.request().postDataJSON() as { message_id: string }
    const m = state.tables.support_messages.find(x => x.id === body.message_id)
    if (m) m.email_status = 'skipped'
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'skipped' }) })
  })

  await page.goto('/super-admin/soporte')
  await expect(page.getByTestId('support-live')).toContainText('En vivo')
  await expect.poll(() => state.supportHeartbeats ?? 0).toBeGreaterThan(0)
  await expect(page.getByTestId('support-unread-dot')).toHaveCount(1)
  await page.getByTestId('support-list').getByRole('button', { name: /#1001/ }).click()
  const detail = page.getByTestId('support-detail')
  await expect(detail).toContainText('channel=chat')
  await expect.poll(() => state.tables.support_tickets[0].team_read_at).toBeTruthy()

  // La persona escribe otra vez: llega sola (al volver a la pestaña, sin recargar)
  state.tables.support_messages.push({ id: 'sm-2', ticket_id: 'tk-1', author: 'user', body: 'sigo sin poder',
    created_at: new Date(Date.now() + 1000).toISOString(), email_status: null, email_error: null })
  await page.evaluate(wakeUp)
  await expect(detail.getByText('sigo sin poder')).toBeVisible()

  await detail.getByRole('textbox', { name: 'Respuesta' }).fill('Ya lo miro')
  await detail.getByRole('button', { name: 'Enviar respuesta' }).click()
  await expect(detail.getByText('Sin mail: lo vio en el chat')).toBeVisible()
  await page.getByRole('button', { name: 'Volver a la lista' }).click()
  await expect(page.getByTestId('support-unread-dot')).toHaveCount(0)
})
