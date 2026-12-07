import { expect, test } from '@playwright/test'
import { createState, installSupabaseMock, profileRow } from './support/mockSupabase'
import { img, installTestImages, testPng } from './support/testImages'

// Studio → Apariencia → Estructura: miniaturas con lo real (nombre, módulos), la recomendada por el propósito
// (PURPOSE_LAYOUT, la misma que el onboarding) y la elegida con el tilde. Reglas puras en layoutPicker.test.ts.

test('la recomendada sale del propósito, la elegida lleva el tilde y las miniaturas usan el nombre real', async ({ page, context }) => {
  const state = createState({ profiles: [profileRow({ purpose: 'business', theme: { layout: 'clasica', mode: 'universo', accent: 'plasma' } })] })
  await installSupabaseMock(context, state, { signedIn: true })
  await page.goto('/studio/appearance')
  const group = page.getByRole('radiogroup', { name: 'Estructura' })
  const bento = group.getByRole('radio', { name: /Bento/ })
  await expect(bento).toContainText('Recomendada para vos')
  await expect(group.getByText('Recomendada para vos')).toHaveCount(1)
  await expect(bento).toContainText('Todo a la vista en bloques')
  await expect(group.locator('.st-thumb-portada .stt-name')).toHaveText('Ana Pérez')

  const clasica = group.getByRole('radio', { name: /Clásica/ })
  await expect(clasica).toHaveAttribute('aria-checked', 'true')
  await expect(clasica.locator('.st-layout-check')).toHaveCount(1)
  await group.getByRole('radio', { name: /Portada/ }).click()
  await expect(group.getByRole('radio', { name: /Portada/ })).toHaveAttribute('aria-checked', 'true')
  await expect(group.locator('.st-layout-check')).toHaveCount(1)
  await expect(clasica.locator('.st-layout-check')).toHaveCount(0)
})

test('en el celular las 5 van en una fila que se desliza, sin mover la pantalla de costado', async ({ page, context }) => {
  await page.setViewportSize({ width: 360, height: 780 })
  const state = createState({ profiles: [profileRow()] })
  await installSupabaseMock(context, state, { signedIn: true })
  await page.goto('/studio/appearance')
  const row = page.locator('.st-layouts')
  await expect(row.getByRole('radio')).toHaveCount(5)
  const scrolls = await row.evaluate(el => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === 'auto')
  expect(scrolls).toBe(true)
  // Con el teclado, la última se trae a la vista
  await row.getByRole('radio', { name: /Clásica/ }).focus()
  await expect(row.getByRole('radio', { name: /Clásica/ })).toBeInViewport()
})

// Portada única (Apariencia): vale para las 5 estructuras y cada una la pone a su manera; la de antes (cover_url, que
// se cargaba en Mi identidad) se ve hasta cambiarla. Regla pura: coverPhoto en profileLook.test.ts.
test('una sola portada en Apariencia para las 5 estructuras, cada una a su manera', async ({ page, context }) => {
  await installTestImages(context)
  const old = img(1500, 500)
  const state = createState({ profiles: [profileRow({ cover_url: old, theme: { layout: 'credencial', mode: 'universo', accent: 'plasma' } })] })
  await installSupabaseMock(context, state, { signedIn: true })

  // Mi identidad ya no tiene portada
  await page.goto('/studio/identity')
  await expect(page.getByRole('textbox', { name: 'Nombre' })).toBeVisible()
  await expect(page.getByText('Portada (opcional)')).toHaveCount(0)

  await page.goto('/studio/appearance')
  const card = page.getByTestId('cover-card')
  await expect(card).toContainText('Credencial: Va arriba de la tarjeta')
  await expect(card.locator(`img[src="${old}"]`)).toHaveCount(1)
  // Las miniaturas y la vista previa ya la usan (la de antes)
  const group = page.getByRole('radiogroup', { name: 'Estructura' })
  for (const l of ['credencial', 'portada', 'editorial', 'bento', 'clasica']) {
    await expect(group.locator(`.st-thumb-${l} .stt-photo img`)).toHaveCount(1)
  }
  const preview = page.locator('.st-appearance-preview')
  await expect(preview.locator('.mp-cred-photo img')).toHaveCount(1)

  // Subir otra: queda en el tema y se borra la de antes
  await card.locator('input[type="file"]').setInputFiles({ name: 'tapa.png', mimeType: 'image/png', buffer: testPng(1600, 1000) })
  await expect.poll(() => (state.tables.profiles[0].theme as { cover?: { type: string } }).cover?.type).toBe('imagen')
  expect(state.tables.profiles[0].cover_url).toBeNull()

  // Cada estructura la pone en su lugar
  const where = [['Portada', '.mp-cover-art img'], ['Editorial', '.mp-ed-photo img'], ['Bento', '.mp-bento-photo img'], ['Clásica', '.mp-cover img']]
  for (const [name, sel] of where) {
    await group.getByRole('radio', { name: new RegExp(name) }).click()
    await expect(preview.locator(sel)).toHaveCount(1)
    await expect(card).toContainText(`${name}: `)
  }

  // Sacarla: vuelve la huella en todas
  await card.getByRole('button', { name: /Quitar|Sacar/ }).click()
  await expect.poll(() => (state.tables.profiles[0].theme as { cover?: { type: string } }).cover?.type).toBe('huella')
  await expect(preview.locator('.mp-cover img')).toHaveCount(0)
  await expect(group.locator('.stt-photo')).toHaveCount(0)
})
