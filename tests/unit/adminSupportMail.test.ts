import { describe, expect, it } from 'vitest'
import { buildActionMail, buildExportMail, buildReportOutcomeMail, buildSuspensionMail, MAIL_LOCALES, mailLocale, safeMailLink, SUSPENSION_RULES } from '../../supabase/functions/admin-support/mail'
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

describe('buildSuspensionMail', () => {
  it('dice el perfil, la regla en el idioma de la persona, el detalle y cómo pedir revisión', () => {
    const m = buildSuspensionMail({ locale: 'es', handle: 'ana', rule: 'scam', detail: 'Vende seguidores' })
    expect(m.subject).toBe('Suspendimos tu perfil de Mycen')
    expect(m.text).toContain('mycen.id/ana')
    expect(m.text).toContain('estafa o fraude')
    expect(m.text).toContain('Detalle: Vende seguidores')
    expect(m.text).toContain('Pedir revisión')
  })
  it('regla desconocida = otra regla; sin detalle no lo muestra; escapa todo', () => {
    const m = buildSuspensionMail({ locale: 'en', handle: 'ana<x>', rule: 'inventada', detail: '<b>x</b>' })
    expect(m.text).toContain('another content rule')
    expect(m.html).not.toContain('<b>x</b>')
    expect(m.text).toContain('mycen.id/anax')
    expect(buildSuspensionMail({ locale: 'en', handle: 'ana', rule: 'spam' }).text).not.toContain('Details:')
  })
  it('12 idiomas con las 10 reglas', () => {
    for (const l of MAIL_LOCALES) for (const r of SUSPENSION_RULES) {
      expect(buildSuspensionMail({ locale: l, handle: 'ana', rule: r }).text.length).toBeGreaterThan(40)
    }
  })
})

describe('buildExportMail', () => {
  it('link firmado en un botón, número de la consulta y aviso de los 7 días', () => {
    const m = buildExportMail({ locale: 'es', link: 'https://x.supabase.co/storage/v1/object/sign/mycen-exports/a.json?token=t', number: 1050 })
    expect(m.subject).toBe('Tu copia de los datos de Mycen [Mycen #1050]')
    expect(m.html).toContain('href="https://x.supabase.co/storage/v1/object/sign/mycen-exports/a.json?token=t"')
    expect(m.text).toContain('7 días')
  })
  it('sin https no hay botón; 12 idiomas', () => {
    expect(buildExportMail({ locale: 'en', link: 'http://x' }).html).not.toContain('<a ')
    for (const l of MAIL_LOCALES) expect(buildExportMail({ locale: l, link: 'https://mycen.id' }).text).toContain('7')
  })
})

describe('buildReportOutcomeMail', () => {
  it('medida tomada o no, con el perfil y cómo pedir que lo miremos de nuevo', () => {
    const a = buildReportOutcomeMail({ locale: 'es', handle: 'ana', outcome: 'actioned' })
    expect(a.text).toContain('mycen.id/ana')
    expect(a.text).toContain('tomamos medidas')
    const d = buildReportOutcomeMail({ locale: 'es', handle: 'ana', outcome: 'otra' })
    expect(d.text).toContain('sigue visible')
    expect(buildReportOutcomeMail({ locale: 'es', handle: '<b>x', outcome: 'actioned' }).html).not.toContain('<b>')
  })
  it('12 idiomas y árabe de derecha a izquierda', () => {
    for (const l of MAIL_LOCALES) for (const o of ['actioned', 'dismissed']) {
      expect(buildReportOutcomeMail({ locale: l, handle: 'ana', outcome: o }).text).toContain('ana')
    }
    expect(buildReportOutcomeMail({ locale: 'ar', handle: 'ana', outcome: 'actioned' }).html).toContain('dir="rtl"')
  })
})
