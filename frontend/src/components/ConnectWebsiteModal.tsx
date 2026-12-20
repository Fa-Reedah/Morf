import { useState } from 'react'
import { AlertCircle, CheckCircle2, Globe, Loader2, Shield, X } from 'lucide-react'
import type { ConnectedWebsite, ConnectionProvider } from '../data/morfData'
import { DEFAULT_OVERRIDES, mapBackendWebsite } from '../data/morfData'
import { getStoredToken, websitesApi } from '../lib/api'

type Props = {
  existingWebsites: ConnectedWebsite[]
  initialWebsite?: ConnectedWebsite | null
  onClose: () => void
  onConnect: (website: ConnectedWebsite) => void
}

export function ConnectWebsiteModal({
  existingWebsites,
  initialWebsite = null,
  onClose,
  onConnect,
}: Props) {
  const isEditing = Boolean(initialWebsite)
  const [name, setName] = useState(initialWebsite?.name ?? '')
  const [url, setUrl] = useState(initialWebsite?.url ?? '')
  const [repoOrSource, setRepoOrSource] = useState(initialWebsite?.repoOrSource ?? '')
  const [provider, setProvider] = useState<ConnectionProvider>(initialWebsite?.provider ?? 'GitHub')
  const [framework, setFramework] = useState(initialWebsite?.framework ?? 'Next.js')
  const [accessToken, setAccessToken] = useState('')
  const [step, setStep] = useState<'form' | 'connecting' | 'success' | 'error'>('form')
  const [errorMsg, setErrorMsg] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanName = name.trim()
    const cleanUrl = url.trim()
    const cleanSource = repoOrSource.trim()

    if (!cleanName || !cleanUrl || !cleanSource) {
      setErrorMsg('Please fill in the website name, URL, and repository or project identifier.')
      setStep('error')
      return
    }

    const normalizedUrl = cleanUrl.startsWith('http') ? cleanUrl : `https://${cleanUrl}`
    const duplicate = existingWebsites.some(
      (w) =>
        w.id !== initialWebsite?.id &&
        (w.name.toLowerCase() === cleanName.toLowerCase() ||
          w.url.toLowerCase() === normalizedUrl.toLowerCase()),
    )

    if (duplicate) {
      setErrorMsg(
        'A website with this name or URL is already connected. Choose a unique entry to avoid confusion.',
      )
      setStep('error')
      return
    }

    setStep('connecting')
    setErrorMsg('')

    // Use real backend API when authenticated
    if (getStoredToken()) {
      try {
        const savedSite = initialWebsite
          ? mapBackendWebsite(
              await websitesApi.update(initialWebsite.id, {
                name: cleanName,
                url: normalizedUrl,
                repo_or_source: cleanSource,
                provider,
                framework,
                access_token: accessToken.trim() || undefined,
              }),
              initialWebsite.overrides,
            )
          : mapBackendWebsite(
              (
                await websitesApi.connect({
                  name: cleanName,
                  url: normalizedUrl,
                  repo_or_source: cleanSource,
                  provider,
                  framework,
                  access_token: accessToken.trim() || undefined,
                })
              ).website,
            )

        setStep('success')
        setTimeout(() => onConnect(savedSite), 450)
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Could not connect website.')
        setStep('error')
      }
      return
    }

    // Offline demo fallback
    setTimeout(() => {
      const savedSite: ConnectedWebsite = initialWebsite
        ? {
            ...initialWebsite,
            name: cleanName,
            url: normalizedUrl,
            repoOrSource: cleanSource,
            provider,
            framework,
          }
        : {
            id:
              cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-') +
              '-' +
              Date.now().toString().slice(-4),
            name: cleanName,
            url: normalizedUrl,
            repoOrSource: cleanSource,
            provider,
            framework,
            status: 'connected',
            lastEdited: 'Just now',
            unpublishedChanges: 0,
            lastDeployed: 'Not yet deployed',
            overrides: {
              ...DEFAULT_OVERRIDES,
              headline: `Welcome to ${cleanName}.`,
            },
          }

      setStep('success')
      setTimeout(() => onConnect(savedSite), 500)
    }, 600)
  }

  return (
    <div className="morf-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="connect-title">
      <div className="morf-modal">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 16,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Globe size={18} color="var(--accent)" />
            <h2 id="connect-title" style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>
              {isEditing ? 'Edit Website Details' : 'Connect Website'}
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={16} />
          </button>
        </div>

        <div className="morf-demo-banner" style={{ marginBottom: 18, width: '100%' }}>
          <Shield size={14} color="var(--accent)" />
          <span>
            {getStoredToken()
              ? 'Connected to Morf backend: tokens are encrypted and stored securely.'
              : 'Offline demo mode: sign in with an account to persist connections to PostgreSQL.'}
          </span>
        </div>

        {step === 'connecting' && (
          <div style={{ padding: '32px 12px', textAlign: 'center' }}>
            <Loader2
              size={28}
              color="var(--accent)"
              style={{ animation: 'spin 1s linear infinite', marginBottom: 12 }}
            />
            <p style={{ margin: '0 0 4px', fontWeight: 500 }}>
              {isEditing ? 'Saving website details...' : 'Verifying connection...'}
            </p>
            <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
              Inspecting {provider} source structure and preview sandbox
            </p>
          </div>
        )}

        {step === 'success' && (
          <div style={{ padding: '32px 12px', textAlign: 'center' }}>
            <CheckCircle2 size={30} color="var(--success)" style={{ marginBottom: 12 }} />
            <p style={{ margin: '0 0 4px', fontWeight: 500 }}>
              {isEditing ? 'Website details updated' : 'Website connected'}
            </p>
            <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
              {isEditing
                ? `Saving changes for ${name}...`
                : `Adding ${name} to your Morf dashboard...`}
            </p>
          </div>
        )}

        {(step === 'form' || step === 'error') && (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {step === 'error' && errorMsg && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--error-bg)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  color: '#fca5a5',
                  fontSize: 12.5,
                }}
                role="alert"
              >
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="morf-field">
              <label className="morf-label" htmlFor="conn-provider">
                Connection method
              </label>
              <select
                id="conn-provider"
                className="morf-select"
                value={provider}
                onChange={(e) => setProvider(e.target.value as ConnectionProvider)}
              >
                <option value="GitHub">GitHub Repository</option>
                <option value="Vercel">Vercel Project</option>
                <option value="Netlify">Netlify Site</option>
                <option value="Local Reference">Local Reference</option>
              </select>
            </div>

            <div className="morf-field">
              <label className="morf-label" htmlFor="site-name">
                Website name
              </label>
              <input
                id="site-name"
                className="morf-input"
                placeholder="e.g. Acme Marketing"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="morf-field">
              <label className="morf-label" htmlFor="site-url">
                Website URL
              </label>
              <input
                id="site-url"
                className="morf-input"
                placeholder="https://acme.dev"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 140px', gap: 12 }}>
              <div className="morf-field">
                <label className="morf-label" htmlFor="site-repo">
                  {provider === 'GitHub' ? 'Repository (owner/repo)' : 'Project identifier'}
                </label>
                <input
                  id="site-repo"
                  className="morf-input morf-mono"
                  placeholder="Fareedah/acme-web"
                  value={repoOrSource}
                  onChange={(e) => setRepoOrSource(e.target.value)}
                />
              </div>
              <div className="morf-field">
                <label className="morf-label" htmlFor="site-fw">
                  Framework
                </label>
                <select
                  id="site-fw"
                  className="morf-select"
                  value={framework}
                  onChange={(e) => setFramework(e.target.value)}
                >
                  <option>Next.js</option>
                  <option>React + Vite</option>
                  <option>Astro</option>
                  <option>HTML / CSS</option>
                </select>
              </div>
            </div>

            {provider === 'GitHub' && (
              <div className="morf-field">
                <label className="morf-label" htmlFor="site-token">
                  GitHub Access Token (optional, for private repos &amp; deploy push)
                </label>
                <input
                  id="site-token"
                  type="password"
                  className="morf-input morf-mono"
                  placeholder={isEditing ? 'Leave blank to keep existing token' : 'ghp_...'}
                  value={accessToken}
                  onChange={(e) => setAccessToken(e.target.value)}
                />
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 4 }}>
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                {isEditing ? 'Save Changes' : 'Verify & Connect'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
