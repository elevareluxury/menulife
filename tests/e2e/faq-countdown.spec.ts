import { expect, test } from '@playwright/test'
import { settledAxe } from './support/settle'
import { createState, installSupabaseMock, moduleRow, profileRow } from './support/mockSupabase'

// Preguntas frecuentes (plegables, se cuenta cuál abren) y Contador ("faltan N días", deja de verse cuando llega).

const FAQ = () => moduleRow({
  id: 'm-faq', type: 'faq', title: 'Preguntas frecuentes', position: 5,
  content: { items: [
    { id: 'envios1', q: '¿Hacen envíos?', a: 'Sí, a **todo el país**.\n- Correo\n- Moto en CABA' },
    { id: 'pagos01', q: '¿Cómo pago?', a: 'Transferencia o efectivo.', en: { q: 'How do I pay?', a: 'Bank transfer or cash.' } },
  ] },
})
const COUNTDOWN = (date = '2099-03-01') => moduleRow({
  id: 'm-cd', type: 'countdown', title: 'Sale el disco', position: 10,
  content: { date, time: '20:00', timezone: 'America/Argentina/Buenos_Aires', text: 'Escuchalo primero.', url: 'https://example.com/presave', cta: 'Pre-guardar' },
})

test('preguntas plegables: se abren con un toque y se cuenta cuál', async ({ page, context }) => {
  const state = createState({ profiles: [profileRow()], profile_modules: [FAQ()] })
  await installSupabaseMock(context, state)
  await page.goto('/ana')
  const faq = page.getByRole('region', { name: 'Preguntas frecuentes' })
  await expect(faq).toBeVisible()
  await expect(faq.getByText('Transferencia o efectivo.')).toBeHidden()

  await faq.getByText('¿Hacen envíos?').click()
  await expect(faq.getByText('todo el país')).toBeVisible()
  await expect(faq.locator('strong', { hasText: 'todo el país' })).toHaveCount(1)
  await expect(faq.getByRole('listitem')).toHaveCount(2)
  await expect.poll(() => state.rpcCalls.find(c => c.fn === 'track_profile_event' && c.args.p_event_type === 'module_click')?.args)
    .toMatchObject({ p_module_id: 'm-faq', p_item_key: 'f:envios1' })
})

test('contador: muestra lo que falta y el botón; cuando llegó la fecha, no se ve', async ({ page, context }) => {
  await installSupabaseMock(context, createState({ profiles: [profileRow()], profile_modules: [COUNTDOWN(), { ...COUNTDOWN('2020-01-01'), id: 'm-old', title: 'Ya pasó' }] }))
  await page.goto('/ana')
  const cd = page.getByRole('region', { name: 'Sale el disco' })
  await expect(cd).toBeVisible()
  await expect(cd.getByRole('timer')).toHaveAttribute('aria-label', /\d+ días/)
  await expect(cd.locator('.mp-countdown-unit')).toHaveCount(4)
  const cta = cd.getByRole('link', { name: 'Pre-guardar' })
  await expect(cta).toHaveAttribute('href', 'https://example.com/presave')
  await expect(page.getByRole('region', { name: 'Ya pasó' })).toHaveCount(0)
})

test('axe y celular angosto en los dos temas', async ({ page, context }) => {
  for (const mode of ['universo', 'amanecer'] as const) {
    await installSupabaseMock(context, createState({ profiles: [profileRow({ theme: { layout: 'clasica', mode } })], profile_modules: [FAQ(), COUNTDOWN()] }))
    await page.setViewportSize({ width: 320, height: 760 })
    await page.goto('/ana')
    await page.getByText('¿Cómo pago?').click()
    const results = await (await settledAxe(page)).withTags(['wcag2a', 'wcag2aa']).analyze()
    expect(results.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${mode} · ${v.id}`)).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  }
})

test('Studio: crear preguntas frecuentes y un contador', async ({ page, context }) => {
  const state = createState({ profiles: [profileRow()] })
  await installSupabaseMock(context, state, { signedIn: true })
  await page.goto('/studio/modules')

  await page.getByRole('button', { name: 'Agregar', exact: true }).click()
  await page.getByRole('button', { name: /^Preguntas frecuentes\b/ }).first().click()
  let sheet = page.getByRole('dialog').last()
  await sheet.getByRole('textbox', { name: /^Pregunta/ }).fill('¿Hacen envíos?')
  await sheet.getByRole('button', { name: 'Agregar', exact: true }).last().click()
  await expect(sheet.getByText('Agregá al menos una pregunta con su respuesta.')).toBeVisible()
  await sheet.getByRole('textbox', { name: /^Respuesta/ }).fill('Sí, a todo el país.')
  await sheet.getByRole('button', { name: 'Agregar', exact: true }).last().click()
  await expect.poll(() => state.writes.find(w => w.method === 'POST' && w.table === 'profile_modules' && (w.body as { type?: string }).type === 'faq')?.body)
    .toMatchObject({ type: 'faq', content: { items: [{ q: '¿Hacen envíos?', a: 'Sí, a todo el país.', id: expect.stringMatching(/^[a-z0-9]{4,16}$/) }] } })

  await page.getByRole('button', { name: 'Agregar', exact: true }).click()
  await page.getByRole('button', { name: /^Contador\b/ }).first().click()
  sheet = page.getByRole('dialog').last()
  await sheet.getByRole('textbox', { name: /^Título/ }).fill('Sale el disco')
  await sheet.getByLabel('Fecha', { exact: false }).first().fill('2020-01-01')
  await sheet.getByRole('button', { name: 'Agregar', exact: true }).last().click()
  await expect(sheet.getByText('Elegí una fecha que todavía no pasó.')).toBeVisible()
  await sheet.getByLabel('Fecha', { exact: false }).first().fill('2099-03-01')
  await sheet.getByLabel(/^Hora/).fill('20:00')
  await sheet.getByRole('textbox', { name: /^Link del botón/ }).fill('example.com/presave')
  await sheet.getByRole('button', { name: 'Agregar', exact: true }).last().click()
  await expect(sheet.getByText('Escribí el texto del botón o sacá el link.')).toBeVisible()
  await sheet.getByRole('textbox', { name: /^Texto del botón/ }).fill('Pre-guardar')
  await sheet.getByRole('button', { name: 'Agregar', exact: true }).last().click()
  await expect.poll(() => state.writes.find(w => w.method === 'POST' && w.table === 'profile_modules' && (w.body as { type?: string }).type === 'countdown')?.body)
    .toMatchObject({ type: 'countdown', title: 'Sale el disco', content: { date: '2099-03-01', time: '20:00', url: 'https://example.com/presave', cta: 'Pre-guardar', timezone: expect.any(String) } })
})
