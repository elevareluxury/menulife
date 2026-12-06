import { expect, test, type Page } from '@playwright/test'
import { settledAxe } from './support/settle'
import { createState, installSupabaseMock, OWNER_ID, profileRow } from './support/mockSupabase'

// Soporte, parte 1 (20261213000001): la persona escribe desde Ajustes → Ayuda (Studio y Life OS), desde /soporte sin
// sesión o pide la revisión de un Space suspendido; el equipo lo ve en Super-admin → Soporte, responde (el mail lo manda
// support-mail) y deja notas internas que la persona no ve. Las reglas de verdad están en tests/db/support_inbox.test.sql.

test('desde Studio → Ajustes: escribir al equipo, ver la consulta y responder', async ({ page, context }) => {
  const state = createState({ profiles: [profileRow()] })
  await installSupabaseMock(context, state, { signedIn: true })
  await page.goto('/studio/settings')
  const card = page.getByTestId('support-card')
  await card.getByRole('button', { name: 'Escribir al equipo' }).click()

  const sheet = page.getByRole('dialog', { name: 'Escribir al equipo' })
  await sheet.getByRole('combobox', { name: '¿Sobre qué es?' }).selectOption('bug')
  await sheet.getByRole('button', { name: 'Enviar' }).click()
  await expect(sheet.getByRole('alert')).toHaveText('Escribí al menos 10 caracteres.')
  await sheet.getByRole('textbox', { name: 'Contanos qué pasa' }).fill('No me deja subir la foto de perfil')
  await sheet.getByRole('button', { name: 'Enviar' }).click()
  await expect(sheet.getByRole('status')).toContainText('Recibimos tu consulta #1001')
  const call = state.rpcCalls.find(c => c.fn === 'support_create_ticket')!
  expect(call.args.p_kind).toBe('bug')
  expect((call.args.p_context as Record<string, string>).area).toBe('studio')
  await sheet.getByRole('button', { name: 'Listo' }).click()
  await expect(sheet).toHaveCount(0)

  // Aparece en "Tus consultas" y se puede sumar un mensaje
  await card.getByText('Consulta #1001').click()
  await expect(card.getByText('No me deja subir la foto de perfil')).toBeVisible()
  await card.getByRole('textbox', { name: 'Tu respuesta' }).fill('Es una foto de 2 MB')
  await card.getByRole('button', { name: 'Enviar', exact: true }).click()
  await expect(card.getByRole('status').filter({ hasText: 'Listo, lo sumamos a la conversación.' })).toBeVisible()
  expect(state.tables.support_messages.filter(m => m.author === 'user')).toHaveLength(2)
})

test('desde Life OS → Ajustes también, y la hoja pasa axe en los dos temas', async ({ page, context }) => {
  for (const scheme of ['dark', 'light'] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const state = createState({ profiles: [profileRow()] })
    await installSupabaseMock(context, state, { signedIn: true })
    await page.goto('/life/settings')
    await page.getByTestId('support-card').getByRole('button', { name: 'Escribir al equipo' }).click()
    const sheet = page.getByRole('dialog', { name: 'Escribir al equipo' })
    await expect(sheet.getByText('Te respondemos a ana@example.com.')).toBeVisible()
    const results = await (await settledAxe(page)).include('.my-sheet').withTags(['wcag2a', 'wcag2aa']).analyze()
    expect(results.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`)).toEqual([])
    await sheet.getByRole('textbox', { name: 'Contanos qué pasa' }).fill('Quiero cambiar mi email de la cuenta')
    await sheet.getByRole('button', { name: 'Enviar' }).click()
    await expect(sheet.getByRole('status')).toContainText('Recibimos tu consulta')
    expect((state.rpcCalls.find(c => c.fn === 'support_create_ticket')!.args.p_context as Record<string, string>).area).toBe('life')
    await context.clearCookies()
  }
})

test('un Space suspendido puede pedir revisión desde el aviso de Studio', async ({ page, context }) => {
  const state = createState({ profiles: [profileRow({ suspended_at: '2026-12-01T10:00:00Z', suspension_reason: 'Vende seguidores', suspension_rule: 'scam' })] })
  await installSupabaseMock(context, state, { signedIn: true })
  await page.goto('/studio')
  const notice = page.locator('.st-suspended')
  // La regla traducida y el detalle (DSA art. 17)
  await expect(notice.getByTestId('suspension-rule')).toContainText('Regla que incumple: Estafa o fraude')
  await expect(notice.getByTestId('suspension-rule')).toContainText('Detalle: Vende seguidores')
  await notice.getByRole('button', { name: 'Pedir revisión' }).click()
  const sheet = page.getByRole('dialog', { name: 'Pedir revisión' })
  await expect(sheet.getByRole('combobox')).toHaveCount(0)
  await sheet.getByRole('textbox', { name: 'Contanos qué pasa' }).fill('Mi perfil es de mi banda, no es spam')
  await sheet.getByRole('button', { name: 'Enviar' }).click()
  await expect(sheet.getByRole('status')).toContainText('Recibimos tu consulta')
  const t = state.tables.support_tickets[0]
  expect(t.kind).toBe('appeal')
  expect(t.profile_id).toBe(state.tables.profiles[0].id)
})

test('/soporte sin sesión: el formulario guarda la consulta sin comprobar y los bots no', async ({ page, context }) => {
  const state = createState({})
  await installSupabaseMock(context, state)
  await page.clock.install()
  await page.goto('/soporte')
  const form = page.getByRole('region', { name: 'Escribinos' })
  await form.getByRole('textbox', { name: 'Tu email' }).fill('ana@mail.com')
  await form.getByRole('combobox', { name: '¿Sobre qué es?' }).selectOption('account')
  await form.getByRole('textbox', { name: 'Contanos qué pasa' }).fill('Perdí el celular de los dos pasos y no puedo entrar')
  await page.clock.fastForward(5000)
  await form.getByRole('button', { name: 'Enviar' }).click()
  await expect(form.getByTestId('support-form-sent')).toContainText('Nunca te vamos a pedir tu contraseña')
  expect(state.tables.support_tickets).toHaveLength(1)
  expect(state.tables.support_tickets[0]).toMatchObject({ email: 'ana@mail.com', kind: 'account', verified: false, user_id: null })

  // Un bot que manda enseguida ve lo mismo y no se guarda nada
  await page.goto('/soporte')
  await form.getByRole('textbox', { name: 'Tu email' }).fill('bot@mail.com')
  await form.getByRole('textbox', { name: 'Contanos qué pasa' }).fill('Mensaje automático de un robot')
  await form.getByRole('button', { name: 'Enviar' }).click()
  await expect(form.getByTestId('support-form-sent')).toBeVisible()
  expect(state.tables.support_tickets).toHaveLength(1)
})

async function asAdmin(page: Page, state: ReturnType<typeof createState>) {
  state.tables.super_admins.push({ id: 'sa-1', user_id: OWNER_ID })
  await installSupabaseMock(page.context(), state, { signedIn: true })
}

test('el equipo responde desde Soporte: el mail sale, la nota no y queda en la actividad', async ({ page }) => {
  const state = createState({ profiles: [profileRow()] })
  const now = new Date().toISOString()
  state.tables.support_tickets = [
    { id: 'tk-1', number: 1001, user_id: null, email: 'ana@example.com', kind: 'account', status: 'new', priority: 'normal', locale: 'pt',
      assignee: null, profile_id: null, verified: false, context: {}, created_at: now, updated_at: now,
      due_at: new Date(Date.now() + 3_600_000).toISOString() },
  ]
  state.tables.support_messages = [
    { id: 'sm-1', ticket_id: 'tk-1', author: 'user', body: 'Perdi meu celular', created_at: now, email_status: null, email_error: null },
  ]
  await asAdmin(page, state)
  const mails: unknown[] = []
  await page.route('**/functions/v1/support-mail', async route => {
    const body = route.request().postDataJSON() as { message_id: string }
    mails.push(body)
    const m = state.tables.support_messages.find(x => x.id === body.message_id)
    if (m) m.email_status = 'sent'
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'sent' }) })
  })

  await page.goto('/super-admin/soporte')
  await expect(page.getByRole('link', { name: /Soporte/ }).first()).toContainText('1')
  await page.getByTestId('support-list').getByRole('button', { name: /#1001/ }).click()
  const detail = page.getByTestId('support-detail')
  await expect(detail).toContainText('Sin comprobar')
  await expect(detail).toContainText('Hay una cuenta con este email')
  await expect(detail.getByRole('link', { name: 'Ver en Personas' })).toHaveAttribute('href', `/super-admin/personas?id=${OWNER_ID}`)

  await detail.getByRole('textbox', { name: 'Nota interna' }).fill('Pedirle que confirme desde el mail de la cuenta')
  await detail.getByRole('button', { name: 'Guardar nota' }).click()
  await expect(detail.getByText('Pedirle que confirme desde el mail de la cuenta')).toBeVisible()

  await detail.getByRole('textbox', { name: 'Respuesta' }).fill('Olá! Responda a partir do e-mail da sua conta.')
  await detail.getByRole('button', { name: 'Enviar respuesta' }).click()
  await expect(detail.getByText('Mail enviado')).toBeVisible()
  expect(mails).toHaveLength(1)
  expect(state.tables.support_tickets[0].status).toBe('waiting_user')
  expect(state.tables.support_messages.map(m => m.author)).toEqual(['user', 'note', 'team'])

  await page.goto('/super-admin/actividad')
  await expect(page.getByRole('main')).toBeVisible()
  expect((state.tables.admin_audit_log ?? []).map(a => a.action)).toEqual(expect.arrayContaining(['ticket_note_added', 'ticket_reply']))
})
