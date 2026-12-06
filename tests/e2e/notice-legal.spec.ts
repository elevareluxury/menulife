import { expect, test, type Page } from '@playwright/test'
import { createState, installSupabaseMock, OWNER_ID, profileRow } from './support/mockSupabase'

// Auditoría del panel P1-5, P1-6, P1-3 y P1-10 (20261217000001): denuncias con contacto y derechos de autor, aviso del
// resultado a quien denunció, contranotificación, pedidos legales con retención, copia de los datos de quien no puede
// entrar y cambiar la dirección. Las reglas de verdad están en tests/db/notice_legal_export.test.sql.

const BETO = 'u-beto-0000-0000-0000-000000000002'

test('derechos de autor pide nombre, email, la obra y la declaración; el email opcional viaja en las demás', async ({ page, context }) => {
  const state = createState({ profiles: [profileRow()] })
  await installSupabaseMock(context, state)
  await page.goto('/ana')
  await page.getByRole('button', { name: 'Denunciar' }).click()
  const dialog = page.getByRole('dialog', { name: 'Denunciar este perfil' })

  await dialog.getByRole('radio', { name: 'Usa mi obra sin permiso (derechos de autor)' }).check()
  await dialog.getByRole('button', { name: 'Enviar denuncia' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Completá tu nombre, tu email, la declaración')
  expect(state.tables.profile_reports).toHaveLength(0)

  await dialog.getByRole('textbox', { name: 'Qué obra es y dónde está la original' }).fill('Mi foto de https://carla.example/obra usada sin permiso')
  await dialog.getByRole('textbox', { name: 'Tu nombre completo' }).fill('Carla Gómez')
  await dialog.getByRole('textbox', { name: 'Tu email', exact: true }).fill('Carla@Example.com')
  await dialog.getByRole('checkbox', { name: /Declaro de buena fe/ }).check()
  await dialog.getByRole('button', { name: 'Enviar denuncia' }).click()
  await expect(dialog.getByRole('status')).toHaveText('Gracias. Recibimos tu denuncia y la vamos a revisar.')
  expect(state.tables.profile_reports[0]).toMatchObject({
    reason: 'copyright', contact_email: 'carla@example.com', contact_name: 'Carla Gómez', good_faith: true, report_locale: 'es',
  })
})

test('el email mal escrito no sale; "datos privados" es un motivo más', async ({ page, context }) => {
  const state = createState({ profiles: [profileRow()] })
  await installSupabaseMock(context, state)
  await page.goto('/ana')
  await page.getByRole('button', { name: 'Denunciar' }).click()
  const dialog = page.getByRole('dialog', { name: 'Denunciar este perfil' })
  await dialog.getByRole('radio', { name: 'Publica datos privados míos o de otra persona' }).check()
  await dialog.getByRole('textbox', { name: 'Tu email (opcional)' }).fill('no-es-un-email')
  await dialog.getByRole('button', { name: 'Enviar denuncia' }).click()
  await expect(dialog.getByRole('alert')).toHaveText('Revisá el email.')
  await dialog.getByRole('textbox', { name: 'Tu email (opcional)' }).fill('')
  await dialog.getByRole('button', { name: 'Enviar denuncia' }).click()
  await expect(dialog.getByRole('status')).toBeVisible()
  expect(state.tables.profile_reports[0]).toMatchObject({ reason: 'privacy', contact_email: null })
})

async function asAdmin(page: Page, state: ReturnType<typeof createState>) {
  state.tables.super_admins.push({ id: 'sa-1', user_id: OWNER_ID })
  await installSupabaseMock(page.context(), state, { signedIn: true })
  const calls: Record<string, unknown>[] = []
  await page.route('**/functions/v1/admin-support', async route => {
    const body = route.request().postDataJSON() as Record<string, unknown>
    calls.push(body)
    if (body.action === 'report_outcomes') {
      const pending = state.tables.profile_reports.filter(r => r.profile_id === body.profile_id && r.status !== 'open' && r.contact_email && !r.outcome_notified_at)
      pending.forEach(r => { r.outcome_notified_at = new Date().toISOString() })
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'done', sent: pending.length, pending: 0 }) })
      return
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'done', mail: 'sent' }) })
  })
  page.on('dialog', d => { void d.accept() })
  return calls
}

test('al descartar una denuncia con email, se le avisa el resultado a quien denunció', async ({ page }) => {
  const state = createState({ profiles: [profileRow()] })
  state.tables.profile_reports.push({
    id: 'rep-1', profile_id: state.tables.profiles[0].id, content_object_id: null, reason: 'copyright',
    details: 'Usa mi foto sin permiso', reporter_hash: 'x', status: 'open', resolution_note: null, resolved_at: null,
    created_at: new Date().toISOString(), contact_email: 'carla@example.com', contact_name: 'Carla', good_faith: true, outcome_notified_at: null,
  })
  const calls = await asAdmin(page, state)
  await page.goto('/super-admin/denuncias')
  const report = page.getByRole('listitem', { name: /Denuncia a/ })
  await expect(report).toContainText('Derechos de autor')
  await expect(report.getByTestId('report-contact')).toContainText('Carla · carla@example.com')
  await expect(report.getByTestId('report-contact')).toContainText('Firmó la declaración de buena fe')
  await report.getByRole('button', { name: 'Descartar' }).click()
  await expect(page.getByTestId('report-outcome')).toHaveText('Le avisamos el resultado a quien denunció.')
  expect(calls).toContainEqual({ action: 'report_outcomes', profile_id: state.tables.profiles[0].id })
  expect(state.tables.profile_reports[0].outcome_notified_at).toBeTruthy()
})

test('un suspendido por derechos de autor manda una contranotificación firmada', async ({ page, context }) => {
  const state = createState({ profiles: [profileRow({ suspended_at: '2026-12-01T10:00:00Z', suspension_reason: 'Fotos ajenas', suspension_rule: 'copyright' })] })
  await installSupabaseMock(context, state, { signedIn: true })
  await page.goto('/studio')
  await page.locator('.st-suspended').getByRole('button', { name: 'Pedir revisión' }).click()
  const sheet = page.getByRole('dialog', { name: 'Pedir revisión' })
  await sheet.getByRole('textbox', { name: 'Contanos qué pasa' }).fill('Las fotos son mías, las saqué yo en 2024')
  await sheet.getByRole('button', { name: 'Enviar' }).click()
  await expect(sheet.getByRole('alert')).toHaveText('Escribí tu nombre completo y marcá la declaración.')
  await sheet.getByRole('textbox', { name: 'Tu nombre completo' }).fill('Ana Pérez')
  await sheet.getByRole('checkbox', { name: /Declaro bajo pena de perjurio/ }).check()
  await sheet.getByRole('button', { name: 'Enviar' }).click()
  await expect(sheet.getByRole('status')).toContainText('Recibimos tu consulta')
  const call = state.rpcCalls.find(c => c.fn === 'support_create_ticket')!
  expect(call.args).toMatchObject({ p_kind: 'appeal', p_context: { counter_notice: 'yes', legal_name: 'Ana Pérez' } })
})

test('pedidos legales: alta, retención de la cuenta con el número externo y cambio de dirección liberando la anterior', async ({ page }) => {
  const state = createState({
    profiles: [profileRow(), profileRow({ id: 'p-beto', user_id: BETO, username: 'beto', display_name: 'Beto' })],
  })
  await asAdmin(page, state)
  await page.goto('/super-admin/legal')
  await page.getByRole('button', { name: 'Nuevo pedido' }).click()
  const form = page.getByTestId('legal-form')
  await form.getByRole('textbox', { name: 'Autoridad (juzgado, fiscalía, policía…)' }).fill('Juzgado Federal 3')
  await form.getByRole('textbox', { name: 'Referencia (causa, expediente)' }).fill('Causa 123/2026')
  await form.getByRole('textbox', { name: /Cuentas afectadas/ }).fill(BETO)
  await form.getByRole('button', { name: 'Guardar' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Guardado.' })).toBeVisible()
  await expect(page.getByTestId('legal-list')).toContainText('Pedido #1 · Juzgado Federal 3')
  await expect(page.getByTestId('legal-list')).toContainText('Conservar datos · Causa 123/2026')

  await page.goto(`/super-admin/personas?id=${BETO}`)
  const setter = page.getByTestId('legal-hold-setter')
  await setter.getByRole('combobox').selectOption({ label: 'Pedido #1 · Juzgado Federal 3' })
  await setter.getByRole('button', { name: 'Retener' }).click()
  const hold = page.getByTestId('hold-reference')
  await expect(hold).toContainText('Retención: pedido legal #1')
  await hold.getByRole('textbox').fill('UFECI 4455')
  await hold.getByRole('button', { name: 'Guardar número' }).click()
  await expect(hold.getByRole('status')).toHaveText('Guardado.')
  expect(state.tables.mycen_legal_holds?.[0]).toMatchObject({ user_id: BETO, reason: 'legal_request', external_ref: 'UFECI 4455' })

  const rename = page.getByTestId('rename-username')
  await rename.getByRole('button', { name: 'Cambiar la dirección' }).click()
  await rename.getByRole('textbox', { name: 'Dirección nueva' }).fill('ana')
  await rename.getByRole('button', { name: 'Cambiar', exact: true }).click()
  await expect(rename.getByRole('alert')).toHaveText('Esa dirección ya está ocupada.')
  await rename.getByRole('textbox', { name: 'Dirección nueva' }).fill('beto-original')
  await rename.getByRole('checkbox', { name: /Liberar la dirección anterior/ }).check()
  await rename.getByRole('button', { name: 'Cambiar', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Listo: ahora es /beto-original.' })).toBeVisible()
  expect(state.tables.profiles.find(p => p.id === 'p-beto')?.username).toBe('beto-original')
  expect((state.tables.admin_audit_log ?? []).map(a => a.action)).toEqual(expect.arrayContaining(
    ['legal_request_created', 'legal_hold_set', 'legal_hold_reference', 'username_changed']))
})

test('consulta comprobada: mandarle una copia de sus datos al email de la cuenta', async ({ page }) => {
  const state = createState({
    profiles: [profileRow(), profileRow({ id: 'p-beto', user_id: BETO, username: 'beto', display_name: 'Beto' })],
  })
  const now = new Date().toISOString()
  state.tables.support_tickets = [{
    id: 'tk-1', number: 1001, user_id: BETO, email: 'beto@example.com', kind: 'data_access', status: 'new', priority: 'normal',
    locale: 'es', assignee: null, profile_id: null, verified: true, context: {}, created_at: now, updated_at: now,
    due_at: new Date(Date.now() + 3_600_000).toISOString(),
  }]
  state.tables.support_messages = [{ id: 'sm-1', ticket_id: 'tk-1', author: 'user', body: 'No puedo entrar y quiero mis datos', created_at: now, email_status: null, email_error: null }]
  const calls = await asAdmin(page, state)
  await page.goto('/super-admin/soporte?t=tk-1')
  const actions = page.getByTestId('support-actions')
  await actions.getByRole('button', { name: 'Mandarle una copia de sus datos' }).click()
  await expect(actions).toContainText('Le llega un link de 7 días al email de la cuenta')
  await actions.getByRole('button', { name: 'Confirmar' }).click()
  await expect(actions.getByRole('status')).toHaveText('Listo, le mandamos el link de descarga.')
  expect(calls).toContainEqual(expect.objectContaining({ action: 'export_account', ticket_id: 'tk-1', user_id: BETO }))
})
