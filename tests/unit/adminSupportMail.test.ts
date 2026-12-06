import { describe, expect, it } from 'vitest'
import { buildActionMail, MAIL_LOCALES, mailLocale, safeMailLink } from '../../supabase/functions/admin-support/mail'
import { APP_LANGS } from '../../src/i18n/app/languages'

// Mails de las acciones de soporte (Edge Function admin-support): idioma de la cuenta, link sólo https y escapado, y el
// aviso de los dos pasos sin botón.

describe('buildActionMail', () => {
  it('comprobar identidad: botón con el link y número de la consulta', () => {
    const m = buildActionMail('identity', { locale: 'es', link: 'https://mycen.id/soporte/confirmar?t=abc', number: 1042 })
    expect(m.subject).toBe('Confirmá que sos vos [Mycen #1042]')
    expect(m.text).toContain('https://mycen.id/soporte/confirmar?t=abc')
    expect(m.html).toContain('href="https://mycen.id/soporte/confirmar?t=abc"')
  })
  it('el aviso de los dos pasos no lleva botón', () => {
    const m = buildActionMail('mfa_removed', { locale: 'en', number: 7 })
    expect(m.subject).toContain('two-step')
    expect(m.html).not.toContain('<a ')
  })
  it('sólo links https; lo demás no se pone', () => {
    expect(safeMailLink('javascript:alert(1)')).toBeNull()
    expect(safeMailLink('http://mycen.id')).toBeNull()
    expect(buildActionMail('login', { locale: 'es', link: 'javascript:alert(1)' }).html).not.toContain('javascript')
  })
  it('escapa el link en el HTML', () => {
    const m = buildActionMail('recovery', { locale: 'fr', link: 'https://mycen.id/auth/callback?token_hash=a"b&type=recovery' })
    expect(m.html).toContain('token_hash=a%22b&amp;type=recovery')
  })
  it('12 idiomas y español si no lo conoce; árabe de derecha a izquierda', () => {
    expect([...MAIL_LOCALES].sort()).toEqual([...APP_LANGS].sort())
    expect(mailLocale('xx')).toBe('es')
    expect(buildActionMail('login', { locale: 'ar', link: 'https://mycen.id' }).html).toContain('dir="rtl"')
    for (const l of MAIL_LOCALES) for (const k of ['identity', 'login', 'recovery', 'mfa_removed'] as const) {
      expect(buildActionMail(k, { locale: l, link: 'https://mycen.id' }).subject.length).toBeGreaterThan(2)
    }
  })
})
