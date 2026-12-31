import { useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  FolderGit2,
  Loader2,
} from 'lucide-react'
import { authApi, setStoredToken } from '../lib/api'

type Props = {
  onAuthenticated: (name: string, email: string, username: string) => void
}

export function AuthView({ onAuthenticated }: Props) {
  const [mode, setMode] = useState<'login' | 'signup' | 'recover'>('login')
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const switchMode = (next: 'login' | 'signup' | 'recover') => {
    setMode(next)
    setError('')
    setNotice('')
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setNotice('')

    if (mode === 'recover' && (!email.trim() || !email.includes('@'))) {
      setError('Enter the email address used for your account.')
      return
    }
    if (mode === 'login' && !username.trim()) {
      setError('Enter your username to continue.')
      return
    }
    if (mode === 'signup' && (!email.trim() || !email.includes('@'))) {
      setError('Enter a valid email address to create your account.')
      return
    }

    if (mode === 'recover') {
      setLoading(true)
      try {
        const res = await authApi.recover(email.trim())
        setNotice(res.message)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Recovery request failed.')
      } finally {
        setLoading(false)
      }
      return
    }

    if (mode === 'signup' && password.length < 8) {
      setError('Password must be at least 8 characters.')
      return
    }
    if (mode !== 'signup' && !password) {
      setError('Enter your password to continue.')
      return
    }

    if (mode === 'signup' && !name.trim()) {
      setError('Enter your full name to create an account.')
      return
    }
    if (mode === 'signup' && !/^[A-Za-z0-9_.-]{3,50}$/.test(username.trim())) {
      setError('Choose a username with 3–50 letters, numbers, dots, dashes, or underscores.')
      return
    }

    setLoading(true)
    try {
      const res =
        mode === 'signup'
          ? await authApi.register({
              name: name.trim(),
              username: username.trim(),
              email: email.trim(),
              password,
            })
          : await authApi.login({
              username: username.trim(),
              password,
            })

      setStoredToken(res.access_token)
      onAuthenticated(res.user.name, res.user.email, res.user.username)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.')
    } finally {
      setLoading(false)
    }
  }

  const handleDemo = () => {
    setStoredToken(null)
    onAuthenticated('Fareedah', 'fareedah@morf.dev', 'fareedah')
  }

  return (
    <div className="morf-auth-page">
      <div className="morf-auth-card">
        {/* Left Column: Form */}
        <div className="morf-auth-form-col">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              marginBottom: 18,
            }}
          >
            <span className="morf-brand-mark" style={{ width: 22, height: 22 }}>
              m
            </span>
            <span style={{ fontSize: 16, fontWeight: 600, letterSpacing: '-0.02em' }}>Morf</span>
          </div>

          <h1 className="morf-auth-heading">
            {mode === 'login' ? (
              <>
                Welcome back
                <br />
                to Morf
              </>
            ) : mode === 'signup' ? (
              <>
                Start editing
                <br />
                with Morf
              </>
            ) : (
              <>
                Reset your
                <br />
                password
              </>
            )}
          </h1>

          {error && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '9px 14px',
                borderRadius: 12,
                background: 'var(--error-bg)',
                color: '#fca5a5',
                fontSize: 12.5,
                marginBottom: 12,
              }}
              role="alert"
            >
              <AlertCircle size={15} style={{ flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '9px 14px',
                borderRadius: 12,
                background: 'var(--success-bg)',
                color: '#86efac',
                fontSize: 12.5,
                marginBottom: 12,
              }}
              role="status"
            >
              <CheckCircle2 size={15} style={{ flexShrink: 0 }} />
              <span>{notice}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {mode === 'signup' && (
              <div className="morf-field">
                <label className="morf-auth-label" htmlFor="auth-name">
                  Full name
                </label>
                <input
                  id="auth-name"
                  className="morf-auth-input"
                  placeholder=""
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="name"
                />
              </div>
            )}

            {mode !== 'recover' && (
              <div className="morf-field">
                <label className="morf-auth-label" htmlFor="auth-username">
                  Username
                </label>
                <input
                  id="auth-username"
                  className="morf-auth-input"
                  placeholder="e.g. fareedah"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                />
              </div>
            )}

            {(mode === 'signup' || mode === 'recover') && <div className="morf-field">
              <label className="morf-auth-label" htmlFor="auth-email">
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                className="morf-auth-input"
                placeholder=""
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
              />
              {mode === 'signup' && <small style={{ color: 'var(--text-muted)', fontSize: 10 }}>Email ownership confirmation isn’t configured yet; use an address you can access for recovery.</small>}
            </div>}

            {mode !== 'recover' && (
              <div className="morf-field">
                <label className="morf-auth-label" htmlFor="auth-password">
                  Password
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    className="morf-auth-input"
                    style={{ paddingRight: 42 }}
                    placeholder=""
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    style={{
                      position: 'absolute',
                      right: 12,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--text-muted)',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      padding: 4,
                    }}
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>
            )}

            <button type="submit" className="btn btn-primary morf-auth-submit" disabled={loading}>
              {loading && <Loader2 size={15} style={{ animation: 'spin 1s linear infinite' }} />}
              {mode === 'login'
                ? 'Log in'
                : mode === 'signup'
                  ? 'Start'
                  : 'Send recovery link'}
            </button>
          </form>

          {mode === 'login' && (
            <div className="morf-auth-demo-option">
              <span>Just looking around?</span>
              <button type="button" className="morf-auth-link" onClick={handleDemo}>
                Explore the offline demo
              </button>
              <small>The demo skips account sign-in and doesn’t save your work online.</small>
            </div>
          )}

          <div className="morf-auth-footer">
            {mode === 'login' && (
              <>
                <div>
                  Don&apos;t have an account?{' '}
                  <button
                    type="button"
                    className="morf-auth-link"
                    onClick={() => switchMode('signup')}
                  >
                    Sign up
                  </button>
                </div>
                <button
                  type="button"
                  className="morf-auth-link"
                  style={{ color: 'var(--text-muted)', fontWeight: 400 }}
                  onClick={() => switchMode('recover')}
                >
                  Forgot password?
                </button>
              </>
            )}

            {mode === 'signup' && (
              <div>
                Already have an account?{' '}
                <button
                  type="button"
                  className="morf-auth-link"
                  onClick={() => switchMode('login')}
                >
                  Log in
                </button>
              </div>
            )}

            {mode === 'recover' && (
              <div>
                Remember your password?{' '}
                <button
                  type="button"
                  className="morf-auth-link"
                  onClick={() => switchMode('login')}
                >
                  Log in
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Visual Showcase Panel */}
        <div className="morf-auth-visual-col" aria-hidden="true">
          <div className="morf-auth-grid-bg" />

          <div className="morf-auth-callout" style={{ top: '20%', left: '12%' }}>
            <span className="morf-auth-callout-icon">
              <FolderGit2 size={14} />
            </span>
            <div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Connected Repository</div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>Sample project · Next.js</div>
            </div>
          </div>

          <div className="morf-auth-callout" style={{ top: '46%', right: '10%', maxWidth: 230 }}>
            <span className="morf-auth-callout-icon" style={{ color: 'var(--accent-hover)' }}>
              <span className="morf-auth-initial">m</span>
            </span>
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 600 }}>A clean little change</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                Ready to inspect in the diff
              </div>
            </div>
          </div>

          <div className="morf-auth-pill-bottom">
            Make a change. Check the diff. Push a preview when it feels right.
          </div>
        </div>
      </div>
    </div>
  )
}
