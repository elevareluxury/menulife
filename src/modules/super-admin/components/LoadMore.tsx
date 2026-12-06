import { useState } from 'react'
import { useSupportT } from '@/i18n/app/support'
import { adminRpc, BTN } from '../lib/adminRpc'

// "Ver más" de las listas del panel (Soporte, parte 3): la base devuelve de a PAGE (20261215000001: p_before + p_limit).
// Se muestra mientras la última tanda vino llena; la pide desde la fecha de la última fila.
export const PAGE = 100

export function LoadMore<T>({ fn, args, items, cursor, onMore }: {
  fn: string
  args: Record<string, unknown>
  items: T[]
  cursor: (item: T) => string | number
  onMore: (more: T[]) => void
}) {
  const t = useSupportT()
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  if (done || items.length === 0 || items.length % PAGE !== 0) return null

  async function more() {
    setBusy(true)
    const { data, error } = await adminRpc(fn, { ...args, p_before: cursor(items[items.length - 1]), p_limit: PAGE })
    setBusy(false)
    if (error) return
    const rows = (Array.isArray(data) ? data : []) as T[]
    if (rows.length < PAGE) setDone(true)
    onMore(rows)
  }

  return (
    <button type="button" style={{ ...BTN, margin: '4px 0 14px' }} disabled={busy} onClick={() => { void more() }}>
      {t.order.more}
    </button>
  )
}
