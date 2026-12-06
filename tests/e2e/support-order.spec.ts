import { expect, test, type Page } from '@playwright/test'
import { createState, installSupabaseMock, OWNER_ID, profileRow } from './support/mockSupabase'

// Soporte, parte 3 (20261215000001): respuestas preparadas en el idioma de la persona, notas internas de la cuenta y
// "Ver más" en las listas del panel. Las reglas de verdad están en tests/db/support_order.test.sql.

const BETO = 'u-beto-0000-0000-0000-000000000002'

async function asAdmin(page: Page, state: ReturnType<typeof createState>) {
  state.tables.super_admins.push({ id: 'sa-1', user_id: OWNER_ID })
  await installSupabaseMock(page.context(), state, { signedIn: true })
}

test('respuesta preparada: se elige en el idioma del equipo y se carga en el de la persona', async ({ page }) => {
  const state = createState({ profiles: [profileRow()] })
  const now = new Date().toISOString()
  state.tables.support_tickets = [{ id: 'tk-1', number: 1001, user_id: null, email: 'x@example.com', kind: 'account', status: 'new',
    priority: 'normal', locale: 'pt', assignee: null, profile_id: null, verified: false, context: {}, created_at: now, updated_at: now,
    due_at: new Date(Date.now() + 3_600_000).toISOString() }]
  state.tables.support_messages = [{ id: 'sm-1', ticket_id: 'tk-1', author: 'user', body: 'Não chegou o e-mail', created_at: now, email_status: null, email_error: null }]
  await asAdmin(page, state)
  await page.goto('/super-admin/soporte?t=tk-1')
  await page.getByRole('combobox', { name: 'Respuesta preparada' }).selectOption({ label: 'No le llegó el mail de confirmación' })
  await expect(page.getByRole('textbox', { name: 'Respuesta' })).toHaveValue(/Acabamos de enviar um link/)
  // Se puede editar antes de mandar
  await page.getByRole('textbox', { name: 'Respuesta' }).fill('Olá! Editado.')
  await expect(page.getByRole('textbox', { name: 'Respuesta' })).toHaveValue('Olá! Editado.')
})

test('notas internas en la ficha de la cuenta: guardar y borrar (quedan en la actividad)', async ({ page }) => {
  const state = createState({ profiles: [profileRow(), profileRow({ id: 'p-beto', user_id: BETO, username: 'beto', display_name: 'Beto' })] })
  await asAdmin(page, state)
  await page.goto(`/super-admin/personas?id=${BETO}`)
  const notes = page.getByTestId('account-notes')
  await expect(notes).toContainText('Sin notas.')
  await notes.getByRole('textbox', { name: 'Nota nueva' }).fill('Pidió borrar la cuenta desde su email')
  await notes.getByRole('button', { name: 'Guardar nota' }).click()
  await expect(notes.getByText('Pidió borrar la cuenta desde su email')).toBeVisible()
  await expect(notes.getByRole('textbox', { name: 'Nota nueva' })).toHaveValue('')
  expect((state.tables.admin_audit_log ?? []).map(a => a.action)).toContain('account_note_added')
  await notes.getByRole('button', { name: 'Borrar' }).click()
  await expect(notes).toContainText('Sin notas.')
})

test('Denuncias muestra de a 100 y "Ver más" trae las que siguen', async ({ page }) => {
  const state = createState({ profiles: [profileRow()] })
  const base = Date.now()
  for (let i = 0; i < 130; i++) {
    state.tables.profile_reports.push({ id: `rep-${i}`, profile_id: state.tables.profiles[0].id, content_object_id: null, reason: 'spam',
      details: `Denuncia ${i}`, reporter_hash: 'x', status: 'open', resolution_note: null, resolved_at: null,
      created_at: new Date(base - i * 60_000).toISOString() })
  }
  await asAdmin(page, state)
  await page.goto('/super-admin/denuncias')
  const list = page.getByRole('list', { name: /Denuncias|denuncias/ }).first()
  await expect(page.getByText('Denuncia 99', { exact: true })).toBeVisible()
  await expect(page.getByText('Denuncia 100', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Ver más' }).first().click()
  await expect(page.getByText('Denuncia 129', { exact: true })).toBeVisible()
  await expect(list).toBeVisible()
  const calls = state.rpcCalls.filter(c => c.fn === 'admin_list_reports')
  const call = calls[calls.length - 1]
  expect(call.args).toMatchObject({ p_status: 'open', p_limit: 100 })
  expect(call.args.p_before).toBeTruthy()
})
