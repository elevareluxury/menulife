import { useId, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import toast from 'react-hot-toast'
import { authErrorMessage, authFailureForReport, isNotConfirmed } from '@/lib/authErrors'
import { authCallbackUrl } from '@/lib/platform'
import { clearPendingConfirm } from '@/lib/pendingConfirm'
import { reportError } from '@/lib/errorReporter'
import { useAuthT } from '@/i18n/app/auth'
import { postLoginRoute } from '@/modules/auth/lib/postLoginRoute'
import { GoogleButton } from '@/modules/auth/components/GoogleButton'
import { featureOn } from '@/lib/features'
import { withCaptcha } from '@/lib/turnstile'
import { CaptchaField } from '@/modules/auth/components/Captcha'
import { useCaptcha } from '@/modules/auth/lib/useCaptcha'

const BASE_INPUT: React.CSSProperties = {
  width: '100%',
  padding: '11px 14px',
  borderRadius: '10px',
  background: 'rgba(255,255,255,0.06)',
  color: '#fff',
  fontSize: '14px',
  fontFamily: 'var(--font-jakarta)',
  outline: 'none',
  transition: 'border-color 0.2s, box-shadow 0.2s',
  boxSizing: 'border-box',
}

function DarkInput({ label, ...props }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const [focused, setFocused] = useState(false)
  const id = useId()
  return (
    <div>
      <label htmlFor={id} style={{ display: 'block', fontFamily: 'var(--font-jakarta)', fontSize: '11px', fontWeight: 600, color: 'rgba(255,255,255,0.7)', marginBottom: '6px', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
        {label}
      </label>
      <input
        id={id}
        {...props}
        onFocus={e => { setFocused(true); props.onFocus?.(e) }}
        onBlur={e => { setFocused(false); props.onBlur?.(e) }}
        style={{
          ...BASE_INPUT,
          border: `1px solid ${focused ? 'var(--ml-salmon)' : 'rgba(255,255,255,0.1)'}`,
          boxShadow: focused ? '0 0 0 3px rgba(244,112,90,0.12)' : 'none',
        }}
      />
    </div>
  )
}

/**
 * La cuenta espera la confirmación por mail: un aviso (no un error) con "Reenviar el mail". Sale al llegar desde el
 * registro (`?message=check_email`) o si se intenta entrar antes de confirmar.
 */
function ConfirmNotice({ title, text, email, captcha }: {
  title: string; text: string; email: string; captcha: ReturnType<typeof useCaptcha>
}) {
  const t = useAuthT()
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle')
  const resend = async () => {
    if (!email.trim() || !captcha.check()) return
    setState('sending')
    const { error } = await supabase.auth.resend({
      type: 'signup', email: email.trim(),
      options: withCaptcha({ emailRedirectTo: authCallbackUrl() }, captcha.token),
    })
    captcha.reset()
    setState(error ? 'failed' : 'sent')
  }
  return (
    <div role="status" data-testid="confirm-notice" style={{
      padding: '14px 16px', borderRadius: '12px',
      background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.16)',
      fontFamily: 'var(--font-jakarta)', fontSize: '13px', color: 'rgba(255,255,255,0.82)', lineHeight: 1.55,
    }}>
      <p style={{ margin: '0 0 4px', fontSize: '15px', fontWeight: 700, color: '#fff' }}>{title}</p>
      <p style={{ margin: 0 }}>{text}</p>
      {email.trim() && <p style={{ margin: '6px 0 0', fontWeight: 600, color: '#fff', overflowWrap: 'anywhere' }}>{email.trim()}</p>}
      <p style={{ margin: '6px 0 0', color: 'rgba(255,255,255,0.65)' }}>{t.login.checkSpam}</p>
      <button type="button" onClick={() => { void resend() }} disabled={state === 'sending' || !email.trim()} style={{
        marginTop: '10px', minHeight: '44px', padding: '10px 16px', borderRadius: '50px',
        background: 'transparent', border: '1px solid rgba(255,255,255,0.3)', color: '#fff',
        fontFamily: 'var(--font-jakarta)', fontSize: '13px', fontWeight: 600,
        cursor: state === 'sending' || !email.trim() ? 'default' : 'pointer', opacity: !email.trim() ? 0.55 : 1,
      }}>
        {state === 'sending' ? t.login.resending : t.login.resend}
      </button>
      {state === 'sent' && <p style={{ margin: '8px 0 0', color: '#fff' }}>{t.login.resent}</p>}
      {state === 'failed' && <p style={{ margin: '8px 0 0', color: '#F4705A' }}>{t.login.resendFailed}</p>}
    </div>
  )
}

export function LoginForm({ pendingEmail = '', checkEmail = false }: { pendingEmail?: string; checkEmail?: boolean }) {
  const t = useAuthT()
  const navigate = useNavigate()
  const [email, setEmail] = useState(pendingEmail)
  // Cuenta sin confirmar: al llegar desde el registro o al intentar entrar antes de confirmar
  const [unconfirmed, setUnconfirmed] = useState<'fresh' | 'retry' | null>(checkEmail ? 'fresh' : null)
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const captcha = useCaptcha()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (unconfirmed === 'retry') setUnconfirmed(null)
    if (!captcha.check()) return
    try {
      setLoading(true)
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email, password, options: withCaptcha({}, captcha.token),
      })
      if (signInError) throw signInError

      clearPendingConfirm()
      toast.success(t.login.welcome)
      navigate(await postLoginRoute(data.user.id))
    } catch (err: unknown) {
      // Todavía no confirmó el email: no es un error, es el paso que falta (aviso con "Reenviar el mail")
      if (isNotConfirmed(err)) { setUnconfirmed('retry'); captcha.reset(); return }
      const message = authErrorMessage(err, t.errors, t.login.failed)
      if (message.startsWith(t.login.failed)) reportError(authFailureForReport(err, 'login'), { area: 'auth' })
      setError(message)
      captcha.reset()
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      {unconfirmed && (
        <ConfirmNotice title={t.login.checkEmailTitle} email={email} captcha={captcha}
          text={unconfirmed === 'fresh' ? t.login.checkEmail : t.login.notConfirmed} />
      )}
      {/* Error banner */}
      {error && (
        <div role="alert" style={{
          padding: '10px 14px', borderRadius: '10px',
          background: 'rgba(244,112,90,0.1)', border: '1px solid rgba(244,112,90,0.3)',
          fontFamily: 'var(--font-jakarta)', fontSize: '13px', color: '#F4705A',
          lineHeight: 1.5,
        }}>
          {error}
        </div>
      )}

      <DarkInput
        label={t.common.email}
        type="email"
        placeholder={t.common.emailPlaceholder}
        value={email}
        onChange={e => setEmail(e.target.value)}
        required
        autoComplete="email"
      />

      <div>
        <DarkInput
          label={t.common.password}
          type="password"
          placeholder="••••••••"
          value={password}
          onChange={e => setPassword(e.target.value)}
          required
          autoComplete="current-password"
        />
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '6px' }}>
          <Link
            to="/forgot-password"
            style={{ fontFamily: 'var(--font-jakarta)', fontSize: '12px', color: 'var(--ml-salmon)', textDecoration: 'none', fontWeight: 500 }}
            onMouseEnter={e => (e.currentTarget.style.textDecoration = 'underline')}
            onMouseLeave={e => (e.currentTarget.style.textDecoration = 'none')}
          >
            {t.login.forgot}
          </Link>
        </div>
      </div>

      <CaptchaField captcha={captcha} t={t.captcha} />

      {/* Primary CTA */}
      <button
        type="submit"
        disabled={loading}
        style={{
          width: '100%', padding: '13px',
          borderRadius: '50px', border: 'none',
          background: loading ? 'rgba(200,68,47,0.6)' : '#C8442F', // coral oscuro: texto blanco a 4.8:1 (WCAG AA)
          color: '#fff', fontSize: '14px', fontWeight: 600,
          cursor: loading ? 'not-allowed' : 'pointer',
          fontFamily: 'var(--font-jakarta)',
          position: 'relative', overflow: 'hidden',
          transition: 'all 0.2s',
        }}
        onMouseEnter={e => { if (!loading) { e.currentTarget.style.boxShadow = '0 0 24px rgba(244,112,90,0.45)'; e.currentTarget.style.transform = 'scale(1.01)' } }}
        onMouseLeave={e => { e.currentTarget.style.boxShadow = ''; e.currentTarget.style.transform = '' }}
      >
        {loading ? t.login.submitting : t.login.submit}
        {!loading && (
          <span style={{
            position: 'absolute', top: 0, left: '-100%', width: '100%', height: '100%',
            background: 'linear-gradient(90deg,transparent,rgba(255,255,255,0.18),transparent)',
            animation: 'ml-shimmer 3s infinite',
          }} />
        )}
      </button>

    </form>
    {featureOn('googleSignIn') && <GoogleButton />}
    </>
  )
}
