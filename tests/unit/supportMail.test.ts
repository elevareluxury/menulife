import { describe, expect, it } from 'vitest'
import { buildSupportMail, SUPPORT_LOCALES, supportLocale, supportPush } from '../../supabase/functions/support-mail/mail'
import { APP_LANGS } from '../../src/i18n/app/languages'

// Mail de una respuesta de soporte (Edge Function support-mail): número en el asunto, idioma de la consulta y el texto
// del equipo siempre escapado en el HTML.

describe('buildSupportMail', () => {
  it('lleva el número en el asunto y en el texto', () => {
    const m = buildSupportMail({ number: 1042, locale: 'es', body: 'Hola' })
    expect(m.subject).toBe('[Mycen #1042] Respuesta del equipo de Mycen')
    expect(m.text).toContain('[Mycen #1042]')
    expect(m.text).toContain('Hola')
  })
  it('usa el idioma de la consulta y español si no lo conoce', () => {
    expect(buildSupportMail({ number: 1, locale: 'pt', body: 'x' }).subject).toContain('Resposta')
    expect(buildSupportMail({ number: 1, locale: 'xx', body: 'x' }).subject).toContain('Respuesta')
    expect(buildSupportMail({ number: 1, locale: 'ar', body: 'x' }).html).toContain('dir="rtl"')
  })
  it('escapa lo que escribe el equipo y respeta los párrafos', () => {
    const m = buildSupportMail({ number: 7, locale: 'en', body: '<script>alert(1)</script>\n\nSegundo "párrafo"\nlínea' })
    expect(m.html).not.toContain('<script>')
    expect(m.html).toContain('&lt;script&gt;')
    expect(m.html).toContain('&quot;párrafo&quot;<br>línea')
    expect((m.html.match(/<p style="margin:0 0 14px">/g) ?? []).length).toBe(2)
  })
  it('tiene los 12 idiomas de la app', () => {
    expect([...SUPPORT_LOCALES].sort()).toEqual([...APP_LANGS].sort())
    for (const l of SUPPORT_LOCALES) expect(supportLocale(l)).toBe(l)
  })
})

describe('supportPush (chat de soporte)', () => {
  it('título en el idioma de la consulta, el comienzo de la respuesta y abre el chat donde escribió', () => {
    const p = supportPush({ locale: 'pt', body: 'Olá!\n\nResponda   aqui', area: 'life', number: 1042 })
    expect(p).toEqual({ title: 'A equipe do Mycen respondeu', body: 'Olá! Responda aqui', url: '/life?ayuda=1', tag: 'support-1042' })
    expect(supportPush({ locale: 'xx', body: 'a'.repeat(300), area: 'otra', number: 1 }).url).toBe('/studio?ayuda=1')
    expect(supportPush({ locale: 'es', body: 'a'.repeat(300), area: 'studio', number: 1 }).body).toHaveLength(120)
    for (const l of SUPPORT_LOCALES) expect(supportPush({ locale: l, body: 'x', area: 'studio', number: 1 }).title.length).toBeGreaterThan(5)
  })
})
