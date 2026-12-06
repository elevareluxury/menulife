import { expect, test, type Page } from '@playwright/test'
import { createState, installSupabaseMock, OWNER_ID, profileRow } from './support/mockSupabase'

// Soporte, parte 2 (20261214000001): acciones sobre la cuenta desde la ficha de una consulta. La base decide qué se
// puede (tests/db/support_account_actions.test.sql); acá, lo que ve el equipo y lo que se le pide a la Edge Function
// admin-support (simulada), y la página donde la persona confirma su identidad.

const BETO = 'u-beto-0000-0000-0000-000000000002'

function seed(ticket: Record<string, unknown>) {
  const state = createState({
    profiles: [profileRow(), profileRow({ id: 'p-beto', user_id: BETO, username: 'beto', display_name: 'Beto' })],
  })
  const now = new Date().toISOString()
  state.tables.support_tickets = [{
    id: 'tk-1', number: 1001, user_id: null, email: 'beto@example.com', kind: 'account', status: 'new', priority: 'normal',
    locale: 'es', assignee: null, profile_id: null, verified: false, context: {}, created_at: now, updated_at: now,
    due_at: new Date(Date.now() + 3_600_000).toISOString(), ...ticket,
  }]
  state.tables.support_messages = [{ id: 'sm-1', ticket_id: 'tk-1', author: 'user', body: 'Perdí el celular', created_at: now, email_status: null, email_error: null }]
  state.tables.super_admins.push({ id: 'sa-1', user_id: OWNER_ID })
  return state
}

async function openTicket(page: Page, state: ReturnType<typeof seed>, reply: (body: Record<string, unknown>) => { status: number; json: unknown }) {
  const calls: Record<string, unknown>[] = []
  await installSupabaseMock(page.context(), state, { signedIn: true })
  await page.route('**/functions/v1/admin-support', async route => {
    const body = route.request().postDataJSON() as Record<string, unknown>
    calls.push(body)
    const r = reply(body)
    await route.fulfill({ status: r.status, contentType: 'application/json', body: JSON.stringify(r.json) })
  })
  await page.goto('/super-admin/soporte?t=tk-1')
  const actions = page.getByTestId('support-actions')
  await expect(actions).toBeVisible()
  return { actions, calls }
}

test('sin comprobar: sólo comprobar identidad y mandar links al email de la cuenta', async ({ page }) => {
  const state = seed({})
  const { actions, calls } = await openTicket(page, state, () => ({ status: 200, json: { status: 'done', mail: 'sent' } }))
  await expect(actions).toContainText('Primero comprobá la identidad')
  await expect(actions.getByRole('button', { name: 'Sacar la verificación en dos pasos' })).toHaveCount(0)
  await expect(actions.getByRole('button', { name: 'Borrar la cuenta' })).toHaveCount(0)
  await expect(actions.getByRole('button', { name: 'Mandar link para cambiar la contraseña' })).toBeVisible()

  await actions.getByRole('button', { name: 'Comprobar identidad por mail' }).click()
  await expect(actions.getByRole('status')).toHaveText('Listo, le mandamos el mail.')
  expect(calls[0]).toMatchObject({ action: 'identity_check', ticket_id: 'tk-1', user_id: BETO })
})

test('comprobada: sacar los dos pasos pide escribir el email de la cuenta', async ({ page }) => {
  const state = seed({ user_id: BETO, verified: true })
  state.authFlags = { [BETO]: { mfa: 1 } }
  const { actions, calls } = await openTicket(page, state, () => ({ status: 200, json: { status: 'done', mail: 'sent' } }))
  await actions.getByRole('button', { name: 'Sacar la verificación en dos pasos' }).click()
  const confirm = actions.getByRole('button', { name: 'Confirmar' })
  await expect(confirm).toBeDisabled()
  await actions.getByRole('textbox', { name: 'Email de la cuenta' }).fill('otra@example.com')
  await expect(confirm).toBeDisabled()
  await actions.getByRole('textbox', { name: 'Email de la cuenta' }).fill('Beto@example.com')
  await confirm.click()
  await expect(actions.getByRole('status')).toHaveText('Listo, le mandamos el mail.')
  expect(calls[0]).toMatchObject({ action: 'reset_mfa', confirm_email: 'Beto@example.com', user_id: BETO })
})

test('borrar la cuenta: confirma con el email y muestra lo que borró; un rechazo de la base se explica', async ({ page }) => {
  const state = seed({ user_id: BETO, verified: true })
  let refuse = true
  const { actions } = await openTicket(page, state, () => refuse
    ? { status: 409, json: { status: 'refused', reason: 'legal_hold' } }
    : { status: 200, json: { status: 'done', files_removed: 3 } })
  await actions.getByRole('button', { name: 'Borrar la cuenta' }).click()
  await expect(actions).toContainText('No se puede deshacer')
  await actions.getByRole('textbox', { name: 'Email de la cuenta' }).fill('beto@example.com')
  await actions.getByRole('button', { name: 'Confirmar' }).click()
  await expect(actions.getByRole('status')).toHaveText('Tiene una retención legal: no se puede borrar.')
  refuse = false
  await actions.getByRole('button', { name: 'Confirmar' }).click()
  await expect(actions.getByRole('status')).toHaveText('Cuenta borrada (3 archivos).')
})

test('bloquear el acceso pide confirmar y una cuenta bloqueada ofrece devolverlo', async ({ page }) => {
  const state = seed({ user_id: BETO, verified: true })
  const { actions, calls } = await openTicket(page, state, body => {
    state.authFlags = { [BETO]: { banned: body.action === 'ban' } }
    return { status: 200, json: { status: 'done' } }
  })
  await actions.getByRole('button', { name: 'Bloquear el acceso' }).click()
  await expect(actions).toContainText('no va a poder entrar')
  await actions.getByRole('button', { name: 'Confirmar' }).click()
  await expect(actions.getByRole('button', { name: 'Devolver el acceso' })).toBeVisible()
  expect(calls.map(c => c.action)).toEqual(['ban'])
})

test('la persona confirma su identidad con el link del mail (un solo uso, sin dejar el token en la barra)', async ({ page, context }) => {
  const state = seed({})
  const token = 'tokenDePruebaParaConfirmarIdentidad0123456789'
  state.tables.support_identity_tokens = [{ token, ticket_id: 'tk-1', expires_at: new Date(Date.now() + 3_600_000).toISOString(), used_at: null }]
  await installSupabaseMock(context, state)
  await page.goto(`/soporte/confirmar?t=${token}`)
  await expect(page.getByTestId('support-confirm-result')).toContainText('confirmamos que sos vos')
  expect(new URL(page.url()).search).toBe('')
  expect(state.tables.support_tickets[0]).toMatchObject({ verified: true, user_id: BETO })
  await page.goto(`/soporte/confirmar?t=${token}`)
  await expect(page.getByTestId('support-confirm-result')).toContainText('ya se usó')
  await page.goto('/soporte/confirmar?t=corto')
  await expect(page.getByTestId('support-confirm-result')).toContainText('no es válido')
})

test('Personas muestra el acceso de la cuenta y sus consultas', async ({ page }) => {
  const state = seed({ user_id: BETO, verified: true })
  state.authFlags = { [BETO]: { mfa: 1, banned: true } }
  await installSupabaseMock(page.context(), state, { signedIn: true })
  await page.goto(`/super-admin/personas?id=${BETO}`)
  const access = page.getByTestId('account-access')
  await expect(access).toContainText('Acceso bloqueado')
  await expect(access).toContainText('Activada')
  await expect(access.getByRole('link', { name: /#1001/ })).toHaveAttribute('href', '/super-admin/soporte?t=tk-1')
})
