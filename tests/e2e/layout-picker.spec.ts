import { expect, test } from '@playwright/test'
import { createState, installSupabaseMock, profileRow } from './support/mockSupabase'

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
