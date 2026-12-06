import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'

// RPC del panel (todas exigen super-admin en la base) y estilos compartidos de las pantallas de Mycen.

type Rpc = { rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }> }
export const adminRpc = (fn: string, args?: Record<string, unknown>) => (supabase as unknown as Rpc).rpc(fn, args)

/** Edge Function del panel con la sesión del super-admin (la función vuelve a chequear en la base) */
export const adminFunction = <T,>(name: string, body: Record<string, unknown>) =>
  supabase.functions.invoke<T>(name, { body })

export const TEXT = '#F5F7FA'
export const MUTED = '#98A2B3'
export const OK_COLOR = '#22C55E'
export const WARN_COLOR = '#FCA5A5'
export const CARD: React.CSSProperties = {
  background: '#0A0D12', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 16, padding: '18px 20px', marginBottom: 14,
}
export const BTN: React.CSSProperties = {
  padding: '9px 16px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)',
  color: TEXT, fontSize: 13.5, fontWeight: 600, cursor: 'pointer', minHeight: 44,
}
export const INPUT: React.CSSProperties = {
  width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.1)',
  background: 'rgba(255,255,255,0.04)', color: TEXT, fontSize: 16, fontFamily: 'inherit', boxSizing: 'border-box', minHeight: 44,
}

export interface PendingCounts { reports: number; verifications: number; errors: number; tickets: number }

// Se pide al abrir el panel y al cambiar de pantalla (así baja el número al resolver algo)
export function usePendingCounts(refreshKey: string): PendingCounts | null {
  const [counts, setCounts] = useState<PendingCounts | null>(null)
  useEffect(() => {
    let cancelled = false
    void Promise.resolve(adminRpc('admin_pending_counts')).then(({ data, error }) => {
      if (!cancelled && !error && data) setCounts(data as PendingCounts)
    })
    return () => { cancelled = true }
  }, [refreshKey])
  return counts
}

/** Aviso por mail de una suspensión (Edge Function admin-support; la base decide y nunca avisa con retención por abuso infantil) */
export async function sendSuspensionNotice(profileId: string): Promise<'sent' | 'csam' | 'failed'> {
  const { data, error } = await adminFunction<{ status?: string; reason?: string }>('admin-support', { action: 'suspension_notice', profile_id: profileId })
  if (!error && data?.status === 'done') return 'sent'
  let reason: string | undefined
  try { reason = ((await (error as { context?: { json?: () => Promise<{ reason?: string }> } } | null)?.context?.json?.()) ?? {}).reason } catch { reason = undefined }
  return reason === 'csam' ? 'csam' : 'failed'
}

/** Resultado de las denuncias resueltas de un perfil a quien dejó su email (DSA art. 16.5; admin-support). Devuelve
 *  cuántas salieron, o 'failed' si quedó alguna sin mandar. Sin denuncias con email, 0. */
export async function sendReportOutcomes(profileId: string): Promise<number | 'failed'> {
  const { data, error } = await adminFunction<{ status?: string; sent?: number; pending?: number }>('admin-support', { action: 'report_outcomes', profile_id: profileId })
  if (error || !data || (data.pending ?? 0) > 0) return 'failed'
  return data.sent ?? 0
}
