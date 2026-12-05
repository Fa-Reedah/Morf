import { useState } from 'react'
import { Layers, ArrowRight, CheckCircle2, AlertCircle } from 'lucide-react'

type Props = {
  onAuthenticated: (name: string, email: string) => void
}

export function AuthView({ onAuthenticated }: Props) {
  const [mode, setMode] = useState<'login' | 'signup' | 'recover'>('login')
  const [name, setName] = useState('Fareedah')
  const [email, setEmail] = useState('fareedah@morf.dev')
  const [password, setPassword] = useState('••••••••••••')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setNotice('')

    if (!email.trim() || !email.includes('@')) {
      setError('Enter a valid email address to continue.')
      return
    }

    if (mode === 'recover') {
      setNotice(`Demo mode: password recovery instructions would be sent to ${email}.`)
      return
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters.')
      return
    }

    if (mode === 'signup' && !name.trim()) {
      setError('Enter your name to create a workspace account.')
      return
    }

    onAuthenticated(name.trim() || 'Fareedah', email.trim())
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        background: 'var(--bg-main)',
      }}
    >
      <div style={{ width: '100%', maxWidth: 400 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 24 }}>
          <span className="morf-brand-mark">
            <Layers size={15} />
          </span>
          <span className="morf-brand-name">Morf</span>
          <span className="morf-badge morf-badge-neutral" style={{ marginLeft: 'auto' }}>
            Frontend Demo
          </span>
        </div>

        <div className="morf-card">
          <h1 style={{ fontSize: 20, fontWeight: 600, margin: '0 0 4px' }}>
            {mode === 'login'
              ? 'Sign in to Morf'
              : mode === 'signup'
                ? 'Create your Morf account'
                : 'Reset password'}
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '0 0 20px' }}>
            Describe the change. See the result. Deploy when ready.
          </p>

          {error && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '9px 12px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--error-bg)',
                color: '#fca5a5',
                fontSize: 12.5,
                marginBottom: 14,
              }}
              role="alert"
            >
              <AlertCircle size={15} />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '9px 12px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--success-bg)',
                color: '#86efac',
                fontSize: 12.5,
                marginBottom: 14,
              }}
              role="status"
            >
              <CheckCircle2 size={15} />
              <span>{notice}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {mode === 'signup' && (
              <div className="morf-field">
                <label className="morf-label" htmlFor="auth-name">
                  Developer name
                </label>
                <input
                  id="auth-name"
                  className="morf-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
            )}

            <div className="morf-field">
              <label className="morf-label" htmlFor="auth-email">
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                className="morf-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            {mode !== 'recover' && (
              <div className="morf-field">
                <label className="morf-label" htmlFor="auth-password">
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  className="morf-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            )}

            <button type="submit" className="btn btn-primary" style={{ marginTop: 4 }}>
              {mode === 'login'
                ? 'Continue to Dashboard'
                : mode === 'signup'
                  ? 'Create Demo Account'
                  : 'Send Recovery Link'}
              <ArrowRight size={15} />
            </button>
          </form>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              marginTop: 18,
              paddingTop: 14,
              borderTop: '1px solid var(--border-subtle)',
              fontSize: 12,
              color: 'var(--text-muted)',
            }}
          >
            {mode !== 'login' ? (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setMode('login')}
              >
                Back to sign in
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setMode('signup')}
              >
                Create account
              </button>
            )}

            {mode !== 'recover' && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setMode('recover')}
              >
                Forgot password?
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
