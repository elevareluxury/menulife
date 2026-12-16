import { describe, expect, it } from 'vitest'
import { faqText, readFaq } from '../../src/modules/profile/lib/faq'
import { countdownLeft, countdownTarget } from '../../src/modules/profile/lib/countdown'

// Preguntas frecuentes y Contador: la página vuelve a validar lo guardado y el contador cuenta en la zona del dueño.

describe('readFaq', () => {
  it('deja sólo preguntas con id válido, pregunta y respuesta (sin repetir ids)', () => {
    const out = readFaq([
      { id: 'envios1', q: ' ¿Hacen envíos? ', a: 'Sí.' },
      { id: 'envios1', q: 'Repetida', a: 'x' },
      { id: 'X!', q: 'Id malo', a: 'x' },
      { id: 'turnos1', q: 'Sin respuesta', a: '  ' },
      { id: 'pagos1', q: '¿Cómo pago?', a: 'Transferencia.', en: { q: 'How do I pay?', a: '' } },
      null, 'texto',
    ])
    expect(out).toEqual([
      { id: 'envios1', q: '¿Hacen envíos?', a: 'Sí.' },
      { id: 'pagos1', q: '¿Cómo pago?', a: 'Transferencia.', en: { q: 'How do I pay?' } },
    ])
  })

  it('corta en 20 y recorta los largos', () => {
    const many = Array.from({ length: 25 }, (_, i) => ({ id: `q${String(i).padStart(4, '0')}`, q: 'x'.repeat(300), a: 'y' }))
    const out = readFaq(many)
    expect(out).toHaveLength(20)
    expect(out[0].q).toHaveLength(160)
  })

  it('en inglés usa la traducción si existe; si no, el original', () => {
    const [item] = readFaq([{ id: 'pagos1', q: '¿Cómo pago?', a: 'Transferencia.', en: { q: 'How do I pay?' } }])
    expect(faqText(item, 'en')).toEqual({ q: 'How do I pay?', a: 'Transferencia.' })
    expect(faqText(item, 'es')).toEqual({ q: '¿Cómo pago?', a: 'Transferencia.' })
  })
})

describe('countdownTarget', () => {
  it('lee la fecha y la hora en la zona del dueño', () => {
    // 20:00 en Buenos Aires (UTC−3) = 23:00 UTC
    expect(countdownTarget('2099-03-01', '20:00', 'America/Argentina/Buenos_Aires')).toBe(Date.UTC(2099, 2, 1, 23, 0))
    // Sin hora: medianoche; sin zona: UTC
    expect(countdownTarget('2099-03-01', '', null)).toBe(Date.UTC(2099, 2, 1))
  })

  it('respeta el horario de verano (Madrid en julio es UTC+2)', () => {
    expect(countdownTarget('2099-07-10', '12:00', 'Europe/Madrid')).toBe(Date.UTC(2099, 6, 10, 10, 0))
  })

  it('una fecha que no existe o mal escrita: null', () => {
    expect(countdownTarget('2099-02-30', '10:00', 'UTC')).toBeNull()
    expect(countdownTarget('1/3/2099', '', 'UTC')).toBeNull()
    expect(countdownTarget(undefined, '', 'UTC')).toBeNull()
  })

  it('una zona inválida no rompe: cuenta en UTC', () => {
    expect(countdownTarget('2099-03-01', '10:00', 'Marte/Olympus')).toBe(Date.UTC(2099, 2, 1, 10, 0))
  })
})

describe('countdownLeft', () => {
  const now = Date.UTC(2099, 0, 1, 0, 0, 0)
  it('días, horas, minutos y segundos que faltan', () => {
    const target = now + ((2 * 24 + 3) * 3600 + 4 * 60 + 5) * 1000
    expect(countdownLeft(target, now)).toEqual({ days: 2, hours: 3, minutes: 4, seconds: 5 })
  })

  it('ya llegó o no hay fecha: null (no se muestra un contador en cero)', () => {
    expect(countdownLeft(now, now)).toBeNull()
    expect(countdownLeft(now - 1000, now)).toBeNull()
    expect(countdownLeft(null, now)).toBeNull()
  })
})
