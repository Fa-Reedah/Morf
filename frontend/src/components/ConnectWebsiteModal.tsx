import { useState } from 'react'
import { AlertCircle, CheckCircle2, FileArchive, Globe, Loader2, Shield, X } from 'lucide-react'
import type { ConnectedWebsite, ConnectionProvider } from '../data/morfData'
import { DEFAULT_OVERRIDES, mapBackendWebsite } from '../data/morfData'
import { getStoredToken, websitesApi } from '../lib/api'

type Props = {
  existingWebsites: ConnectedWebsite[]
  initialWebsite?: ConnectedWebsite | null
  onClose: () => void
  onConnect: (website: ConnectedWebsite) => void
}

type SourceMode = 'repository' | 'upload' | 'paste'
type HostingProvider = 'none' | 'Vercel' | 'Netlify'

const starterHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>My website</title>
    <style>
      body { margin: 0; font: 16px system-ui, sans-serif; color: #18181b; }
      main { max-width: 760px; margin: 12vh auto; padding: 24px; }
      a { color: #4f46e5; }
    </style>
  </head>
  <body>
    <main>
      <h1>Welcome to my website</h1>
      <p>Paste your page code here, then ask Morf to help shape it.</p>
      <a href="#contact">Get in touch</a>
    </main>
  </body>
</html>`

export function ConnectWebsiteModal({
  existingWebsites,
  initialWebsite = null,
  onClose,
  onConnect,
}: Props) {
  const isEditing = Boolean(initialWebsite)
  const initialHost = initialWebsite?.hostingProvider ??
    (initialWebsite?.provider === 'Vercel' || initialWebsite?.provider === 'Netlify' ? initialWebsite.provider : 'none')
  const [name, setName] = useState(initialWebsite?.name ?? '')
  const [url, setUrl] = useState(initialWebsite?.url ?? '')
  const [repoOrSource, setRepoOrSource] = useState(initialWebsite?.repoOrSource ?? '')
  const [sourceMode, setSourceMode] = useState<SourceMode>(initialWebsite?.sourceType ?? 'repository')
  const [hostingProvider, setHostingProvider] = useState<HostingProvider>(initialHost)
  const [hostingProjectId, setHostingProjectId] = useState(initialWebsite?.hostingProjectId ?? '')
  const [accessToken, setAccessToken] = useState('')
  const [zipFile, setZipFile] = useState<File | null>(null)
  const [html, setHtml] = useState(starterHtml)
  const [step, setStep] = useState<'form' | 'connecting' | 'success' | 'error'>('form')
  const [errorMsg, setErrorMsg] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanName = name.trim()
    const cleanUrl = url.trim()
    const cleanSource = repoOrSource.trim()
    const normalizedUrl = cleanUrl
      ? cleanUrl.startsWith('http') ? cleanUrl : `https://${cleanUrl}`
      : ''

    if (!cleanName) {
      setErrorMsg('Give this project a name first.')
      setStep('error')
      return
    }
    if (!isEditing && sourceMode === 'repository' && !cleanSource) {
      setErrorMsg('Add the GitHub repository that contains this project.')
      setStep('error')
      return
    }
    if (!isEditing && sourceMode === 'upload' && !zipFile) {
      setErrorMsg('Choose a project ZIP file to upload.')
      setStep('error')
      return
    }
    if (!isEditing && sourceMode === 'paste' && !html.trim()) {
      setErrorMsg('Paste the HTML for your page.')
      setStep('error')
      return
    }

    const duplicate = existingWebsites.some(
      (w) =>
        w.id !== initialWebsite?.id &&
        (w.name.toLowerCase() === cleanName.toLowerCase() ||
          Boolean(normalizedUrl) && w.url.toLowerCase() === normalizedUrl.toLowerCase()),
    )
    if (duplicate) {
      setErrorMsg('A project with this name or live site URL is already connected. Choose a unique entry.')
      setStep('error')
      return
    }

    if (!getStoredToken() && !isEditing && sourceMode !== 'repository') {
      setErrorMsg('Upload and paste need a Morf account so the project files can be saved. Sign in, then try again.')
      setStep('error')
      return
    }

    setStep('connecting')
    setErrorMsg('')

    if (getStoredToken()) {
      try {
        const result = isEditing
          ? {
              website: await websitesApi.update(initialWebsite!.id, {
                name: cleanName,
                url: normalizedUrl,
                hosting_provider: hostingProvider,
                hosting_project_id: hostingProjectId,
              }),
            }
          : sourceMode === 'upload'
            ? await websitesApi.uploadProject({
                name: cleanName,
                url: normalizedUrl,
                hosting_provider: hostingProvider,
                hosting_project_id: hostingProjectId,
                file: zipFile!,
              })
            : sourceMode === 'paste'
              ? await websitesApi.pasteProject({
                  name: cleanName,
                  url: normalizedUrl,
                  html,
                  hosting_provider: hostingProvider,
                  hosting_project_id: hostingProjectId,
                })
              : await websitesApi.connect({
                  name: cleanName,
                  url: normalizedUrl,
                  repo_or_source: cleanSource,
                  provider: hostingProvider === 'none' ? 'GitHub' : hostingProvider,
                  source_type: 'repository',
                  hosting_provider: hostingProvider,
                  hosting_project_id: hostingProjectId,
                  access_token: accessToken.trim() || undefined,
                })

        const savedSite = mapBackendWebsite(result.website, initialWebsite?.overrides)
        setStep('success')
        setTimeout(() => onConnect(savedSite), 450)
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Could not save this project.')
        setStep('error')
      }
      return
    }

    // Keep the offline demo clearly separate from saved project files.
    setTimeout(() => {
      const savedSite: ConnectedWebsite = initialWebsite
        ? {
            ...initialWebsite,
            name: cleanName,
            url: normalizedUrl,
            repoOrSource: cleanSource,
            provider: (hostingProvider === 'none' ? 'GitHub' : hostingProvider) as ConnectionProvider,
            hostingProvider,
          }
        : {
            id: cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + Date.now().toString().slice(-4),
            name: cleanName,
            url: normalizedUrl,
            repoOrSource: cleanSource,
            provider: (hostingProvider === 'none' ? 'GitHub' : hostingProvider) as ConnectionProvider,
            sourceType: sourceMode,
            hostingProvider,
            hostingProjectId,
            framework: 'Auto-detected',
            status: 'connected',
            lastEdited: 'Just now',
            unpublishedChanges: 0,
            lastDeployed: 'Not yet deployed',
            overrides: { ...DEFAULT_OVERRIDES, headline: `Welcome to ${cleanName}.` },
          }

      setStep('success')
      setTimeout(() => onConnect(savedSite), 500)
    }, 450)
  }

  return (
    <div className="morf-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="connect-title">
      <div className="morf-modal" style={{ maxHeight: '92vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Globe size={18} color="var(--accent)" />
            <h2 id="connect-title" style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>
              {isEditing ? 'Edit Project Details' : 'Add a Project'}
            </h2>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close modal">
            <X size={16} />
          </button>
        </div>

        <div className="morf-demo-banner" style={{ marginBottom: 18, width: '100%' }}>
          <Shield size={14} color="var(--accent)" />
          <span>
            {getStoredToken()
              ? 'Your project files are saved in your Morf workspace. Hosting credentials are not connected yet.'
              : 'Offline demo mode: repository details are shown for the demo; uploads and pasted code need a saved Morf account.'}
          </span>
        </div>

        {step === 'connecting' && (
          <div style={{ padding: '32px 12px', textAlign: 'center' }}>
            <Loader2 size={28} color="var(--accent)" style={{ animation: 'spin 1s linear infinite', marginBottom: 12 }} />
            <p style={{ margin: '0 0 4px', fontWeight: 500 }}>{isEditing ? 'Saving project details...' : 'Saving project files...'}</p>
            <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>The code source and live site are stored separately.</p>
          </div>
        )}

        {step === 'success' && (
          <div style={{ padding: '32px 12px', textAlign: 'center' }}>
            <CheckCircle2 size={30} color="var(--success)" style={{ marginBottom: 12 }} />
            <p style={{ margin: '0 0 4px', fontWeight: 500 }}>{isEditing ? 'Project details updated' : 'Project source saved'}</p>
            <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
              {hostingProvider === 'none' ? 'You can still edit and download the project files.' : `${hostingProvider} is selected; hosted preview connection is a separate setup step.`}
            </p>
          </div>
        )}

        {(step === 'form' || step === 'error') && (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {step === 'error' && errorMsg && (
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '10px 12px', borderRadius: 'var(--radius-sm)', background: 'var(--error-bg)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#fca5a5', fontSize: 12.5 }} role="alert">
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="morf-field">
              <label className="morf-label" htmlFor="site-name">Project name</label>
              <input id="site-name" className="morf-input" placeholder="e.g. Acme Marketing" value={name} onChange={(e) => setName(e.target.value)} />
            </div>

            <section style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 13, border: '1px solid var(--border-subtle)', borderRadius: 12 }}>
              <div>
                <h3 style={{ margin: '0 0 3px', fontSize: 13 }}>1. Project code <span style={{ color: '#fca5a5' }}>required</span></h3>
                <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 11 }}>Morf needs the editable files to make changes.</p>
              </div>
              <div className="morf-field">
                <label className="morf-label" htmlFor="source-mode">Where is the code?</label>
                <select id="source-mode" className="morf-select" value={sourceMode} disabled={isEditing} onChange={(e) => setSourceMode(e.target.value as SourceMode)}>
                  <option value="repository">GitHub repository</option>
                  <option value="upload">Upload a project ZIP</option>
                  <option value="paste">Paste one HTML page</option>
                </select>
              </div>

              {isEditing ? (
                <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 11 }}>Source: {initialWebsite?.repoOrSource}. To replace project files, add it as a new project.</p>
              ) : sourceMode === 'repository' ? (
                <>
                  <div className="morf-field">
                    <label className="morf-label" htmlFor="site-repo">GitHub repository</label>
                    <input id="site-repo" className="morf-input morf-mono" placeholder="Fareedah/acme-web" value={repoOrSource} onChange={(e) => setRepoOrSource(e.target.value)} />
                  </div>
                  <div className="morf-field">
                    <label className="morf-label" htmlFor="site-token">GitHub token (only for private repositories)</label>
                    <input id="site-token" type="password" className="morf-input morf-mono" placeholder="ghp_..." value={accessToken} onChange={(e) => setAccessToken(e.target.value)} />
                  </div>
                </>
              ) : sourceMode === 'upload' ? (
                <div className="morf-field">
                  <label className="morf-label" htmlFor="project-zip">Project ZIP</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 12, border: '1px dashed var(--border)', borderRadius: 9 }}>
                    <FileArchive size={18} color="var(--text-secondary)" />
                    <input id="project-zip" type="file" accept=".zip,application/zip" onChange={(e) => setZipFile(e.target.files?.[0] ?? null)} />
                  </div>
                  <span style={{ color: 'var(--text-muted)', fontSize: 10 }}>ZIP only, up to 50 MB. Morf keeps the editable project files.</span>
                </div>
              ) : (
                <div className="morf-field">
                  <label className="morf-label" htmlFor="project-html">HTML page code</label>
                  <textarea id="project-html" className="morf-input morf-mono" style={{ minHeight: 210, resize: 'vertical', whiteSpace: 'pre', fontSize: 11 }} spellCheck={false} value={html} onChange={(e) => setHtml(e.target.value)} />
                  <span style={{ color: 'var(--text-muted)', fontSize: 10 }}>This creates one self-contained index.html file. Use ZIP for multi-file or framework projects.</span>
                </div>
              )}
            </section>

            <section style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 13, border: '1px solid var(--border-subtle)', borderRadius: 12 }}>
              <div>
                <h3 style={{ margin: '0 0 3px', fontSize: 13 }}>2. Current live site <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>optional</span></h3>
                <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 11 }}>Add the URL if this project is already online. New projects can leave it blank.</p>
              </div>
              <div className="morf-field">
                <label className="morf-label" htmlFor="site-url">Live website URL</label>
                <input id="site-url" className="morf-input" placeholder="https://acme.dev" value={url} onChange={(e) => setUrl(e.target.value)} />
              </div>
            </section>

            <section style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 13, border: '1px solid var(--border-subtle)', borderRadius: 12 }}>
              <div>
                <h3 style={{ margin: '0 0 3px', fontSize: 13 }}>3. Preview host <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>optional</span></h3>
                <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 11 }}>Choose where Morf should request a temporary preview. The live URL above stays separate.</p>
              </div>
              <div className="morf-field">
                <label className="morf-label" htmlFor="preview-host">Hosting service</label>
                <select id="preview-host" className="morf-select" value={hostingProvider} onChange={(e) => setHostingProvider(e.target.value as HostingProvider)}>
                  <option value="none">Not set up yet</option>
                  <option value="Vercel">Vercel</option>
                  <option value="Netlify">Netlify</option>
                </select>
              </div>
              {hostingProvider !== 'none' && (
                <div className="morf-field">
                  <label className="morf-label" htmlFor="host-project">{hostingProvider} project ID</label>
                  <input id="host-project" className="morf-input morf-mono" placeholder="Project or site ID" value={hostingProjectId} onChange={(e) => setHostingProjectId(e.target.value)} />
                  <span style={{ color: 'var(--text-muted)', fontSize: 10 }}>This records the intended preview host. Account authorization and automatic previews still need to be connected.</span>
                </div>
              )}
            </section>

            {!isEditing && <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 11 }}>Morf will identify the project type from its files. You do not need to know the language or framework.</p>}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 4 }}>
              <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
              <button type="submit" className="btn btn-primary">{isEditing ? 'Save Details' : 'Save Project'}</button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
