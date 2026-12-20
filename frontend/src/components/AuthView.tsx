import { useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  FolderGit2,
  Globe,
  Layers,
  Loader2,
  Sparkles,
} from 'lucide-react'
import { authApi, setStoredToken } from '../lib/api'

type Props = {
  onAuthenticated: (name: string, email: string) => void
}

export function AuthView({ onAuthenticated }: Props) {
  const [mode, setMode] = useState<'login' | 'signup' | 'recover'>('login')
  const [name, setName] = useState('')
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

    if (!email.trim() || !email.includes('@')) {
      setError('Enter a valid email address to continue.')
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

    if (password.length < 6) {
      setError('Password must be at least 6 characters.')
      return
    }

    if (mode === 'signup' && !name.trim()) {
      setError('Enter your full name to create an account.')
      return
    }

    setLoading(true)
    try {
      const res =
        mode === 'signup'
          ? await authApi.register({
              name: name.trim(),
              email: email.trim(),
              password,
            })
          : await authApi.login({
              email: email.trim(),
              password,
            })

      setStoredToken(res.access_token)
      onAuthenticated(res.user.name, res.user.email)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.')
    } finally {
      setLoading(false)
    }
  }

  const handleDemoProvider = (provider: string) => {
    setStoredToken(null)
    onAuthenticated(`Fareedah (${provider})`, 'fareedah@morf.dev')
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
              <Layers size={13} />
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

          {mode !== 'recover' && (
            <>
              <div className="morf-auth-oauth-group" aria-label="Quick demo sign in">
                <button
                  type="button"
                  className="morf-auth-oauth-btn"
                  onClick={() => handleDemoProvider('GitHub')}
                  title="Continue with GitHub (Offline Demo)"
                  aria-label="Continue with GitHub"
                >
                  <FolderGit2 size={16} />
                </button>
                <button
                  type="button"
                  className="morf-auth-oauth-btn"
                  onClick={() => handleDemoProvider('Vercel')}
                  title="Continue with Vercel (Offline Demo)"
                  aria-label="Continue with Vercel"
                >
                  <Layers size={16} />
                </button>
                <button
                  type="button"
                  className="morf-auth-oauth-btn"
                  onClick={() => handleDemoProvider('Demo')}
                  title="Continue in Offline Demo"
                  aria-label="Continue in Offline Demo"
                >
                  <Globe size={16} />
                </button>
              </div>

              <div className="morf-auth-divider">
                <span>or</span>
              </div>
            </>
          )}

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

            <div className="morf-field">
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
            </div>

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
              <div style={{ fontSize: 13, fontWeight: 600 }}>Nestwell · Next.js 16</div>
            </div>
          </div>

          <div className="morf-auth-callout" style={{ top: '46%', right: '10%', maxWidth: 230 }}>
            <span className="morf-auth-callout-icon" style={{ color: 'var(--accent-hover)' }}>
              <Sparkles size={14} />
            </span>
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 600 }}>Hero updated</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                Preserved layout &amp; typography
              </div>
            </div>
          </div>

          <div className="morf-auth-pill-bottom">
            Describe the change. See the result. Deploy when ready.
          </div>
        </div>
      </div>
    </div>
  )
}
