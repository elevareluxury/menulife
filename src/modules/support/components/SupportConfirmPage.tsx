import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSupportT } from '@/i18n/app/support'
import { useLangDir } from '@/i18n/app/useLangDir'
import { publicRpc } from '@/lib/publicRpc'

// /soporte/confirmar?t=… — la persona toca el link del mail de soporte y confirma que el email es suyo
// (support_confirm_identity, pública, un solo uso, 24 h). Sin Supabase (publicRpc).

type Result = 'checking' | 'ok' | 'used' | 'expired' | 'invalid' | 'failed'

export default function SupportConfirmPage() {
  const t = useSupportT()
  useLangDir()
  const [token] = useState(() => new URLSearchParams(window.location.search).get('t') ?? '')
  const [result, setResult] = useState<Result>(token ? 'checking' : 'invalid')
  const ran = useRef(false)

  useEffect(() => {
    if (ran.current) return
    ran.current = true
    // El token no queda en la barra ni en el historial
    window.history.replaceState(null, '', window.location.pathname)
    if (!token) return
    void publicRpc<string>('support_confirm_identity', { p_token: token }).then(({ data, error }) => {
      setResult(!error && (data === 'ok' || data === 'used' || data === 'expired' || data === 'invalid') ? data : 'failed')
    })
  }, [token])

  useEffect(() => {
    const prev = document.title
    document.title = `${t.confirm.title} · Mycen`
    return () => { document.title = prev }
  }, [t.confirm.title])

  return (
    <main className="my-tap-root" style={{ minHeight: '100svh', background: '#111311', color: '#F1F0E9', fontFamily: "'Geist', sans-serif" }}>
      <div style={{ maxWidth: 560, margin: '0 auto', padding: '40px 20px 64px', lineHeight: 1.6, fontSize: 16 }}>
        <Link to="/" style={{ color: '#F1F0E9', fontWeight: 700, textDecoration: 'none', fontSize: 18 }}>mycen.</Link>
        <h1 style={{ fontSize: 28, letterSpacing: '-0.02em', margin: '28px 0 12px' }}>{t.confirm.title}</h1>
        <p role={result === 'checking' ? undefined : 'status'} data-testid="support-confirm-result"
          style={{ margin: 0, color: result === 'ok' ? '#F1F0E9' : '#C9C9BF' }}>
          {t.confirm[result]}
        </p>
        {result !== 'checking' && (
          <p style={{ marginTop: 24 }}>
            <Link to="/" style={{ color: '#F1F0E9' }}>{t.confirm.back}</Link>
          </p>
        )}
      </div>
    </main>
  )
}
