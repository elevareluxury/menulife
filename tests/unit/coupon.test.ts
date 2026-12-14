import { describe, expect, it } from 'vitest'
import { couponCountdown, couponDaysLeft } from '@/modules/profile/lib/coupon'

const T = { expiresToday: 'Vence hoy', expiresTomorrow: 'Vence mañana', expiresInDays: 'Vence en {n} días' }

describe('cupón: cuándo vence', () => {
  it('cuenta los días enteros entre hoy y el vencimiento (también entre meses y años)', () => {
    expect(couponDaysLeft('2026-12-14', '2026-12-14')).toBe(0)
    expect(couponDaysLeft('2026-12-15', '2026-12-14')).toBe(1)
    expect(couponDaysLeft('2027-01-02', '2026-12-30')).toBe(3)
    expect(couponDaysLeft('2026-12-13', '2026-12-14')).toBe(-1)
    expect(couponDaysLeft('15/12/2026', '2026-12-14')).toBeNull()
    expect(couponDaysLeft('', '2026-12-14')).toBeNull()
  })

  it('sólo avisa en la última semana; vencido o lejos, nada', () => {
    expect(couponCountdown(0, T)).toBe('Vence hoy')
    expect(couponCountdown(1, T)).toBe('Vence mañana')
    expect(couponCountdown(3, T)).toBe('Vence en 3 días')
    expect(couponCountdown(6, T)).toBe('Vence en 6 días')
    expect(couponCountdown(7, T)).toBeNull()
    expect(couponCountdown(-1, T)).toBeNull()
    expect(couponCountdown(null, T)).toBeNull()
  })
})
