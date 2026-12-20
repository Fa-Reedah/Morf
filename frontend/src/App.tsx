import { useCallback, useEffect, useState } from 'react'
import {
  Activity,
  CheckCircle2,
  Clock,
  ExternalLink,
  FolderGit2,
  GitBranch,
  Globe,
  History,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Pencil,
  Plus,
  Settings,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import {
  INITIAL_ACTIVITY,
  INITIAL_WEBSITES,
  mapBackendActivity,
  mapBackendWebsite,
  type ActivityItem,
  type ConnectedWebsite,
  type WebsitePreviewOverrides,
} from './data/morfData'
import {
  activityApi,
  authApi,
  getStoredToken,
  setStoredToken,
  websitesApi,
} from './lib/api'
import { AIWorkspace } from './components/AIWorkspace'
import { AuthView } from './components/AuthView'
import { ConnectWebsiteModal } from './components/ConnectWebsiteModal'

type NavTab = 'overview' | 'websites' | 'history' | 'settings'

function ProviderIcon({ provider }: { provider: string }) {
  if (provider === 'GitHub') return <FolderGit2 size={15} />
  if (provider === 'Vercel') return <Layers size={15} />
  return <Globe size={15} />
}

export function App() {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => Boolean(getStoredToken()))
  const [user, setUser] = useState({ name: 'Fareedah', email: 'fareedah@morf.dev' })
  const [activeTab, setActiveTab] = useState<NavTab>('overview')
  const [websites, setWebsites] = useState<ConnectedWebsite[]>(() =>
    getStoredToken() ? [] : INITIAL_WEBSITES,
  )
  const [activity, setActivity] = useState<ActivityItem[]>(() =>
    getStoredToken() ? [] : INITIAL_ACTIVITY,
  )
  const [editingSiteId, setEditingSiteId] = useState<string | null>(null)
  const [showConnectModal, setShowConnectModal] = useState(false)
  const [editingDetailsSite, setEditingDetailsSite] = useState<ConnectedWebsite | null>(null)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [settingsSaved, setSettingsSaved] = useState(false)

  const syncFromBackend = useCallback(async () => {
    if (!getStoredToken()) return
    try {
      const [me, siteRows, actRows] = await Promise.all([
        authApi.me(),
        websitesApi.list(),
        activityApi.list(),
      ])
      setUser({ name: me.name, email: me.email })
      setWebsites((prev) =>
        siteRows.map((row) => {
          const existing = prev.find((p) => p.id === row.id)
          return mapBackendWebsite(row, existing?.overrides)
        }),
      )
      setActivity(actRows.map(mapBackendActivity))
      setIsAuthenticated(true)
    } catch {
      setStoredToken(null)
      setIsAuthenticated(false)
    }
  }, [])

  useEffect(() => {
    if (!getStoredToken()) return
    let cancelled = false
    Promise.all([authApi.me(), websitesApi.list(), activityApi.list()])
      .then(([me, siteRows, actRows]) => {
        if (cancelled) return
        setUser({ name: me.name, email: me.email })
        setWebsites((prev) =>
          siteRows.map((row) => {
            const existing = prev.find((p) => p.id === row.id)
            return mapBackendWebsite(row, existing?.overrides)
          }),
        )
        setActivity(actRows.map(mapBackendActivity))
        setIsAuthenticated(true)
      })
      .catch(() => {
        if (cancelled) return
        setStoredToken(null)
        setIsAuthenticated(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (!isAuthenticated) {
    return (
      <AuthView
        onAuthenticated={(name, email) => {
          setUser({ name, email })
          setIsAuthenticated(true)
          if (getStoredToken()) {
            void syncFromBackend()
          } else {
            setWebsites(INITIAL_WEBSITES)
            setActivity(INITIAL_ACTIVITY)
          }
        }}
      />
    )
  }

  const editingSite = websites.find((w) => w.id === editingSiteId) ?? null

  const handleApplyEdit = (
    websiteId: string,
    nextOverrides: WebsitePreviewOverrides,
    instruction: string,
    summary: string,
    skipActivityAppend = false,
  ) => {
    const target = websites.find((w) => w.id === websiteId)
    if (!target) return

    setWebsites((prev) =>
      prev.map((w) =>
        w.id === websiteId
          ? {
              ...w,
              overrides: nextOverrides,
              lastEdited: 'Just now',
              unpublishedChanges: w.unpublishedChanges + 1,
            }
          : w,
      ),
    )

    if (skipActivityAppend) {
      void syncFromBackend()
      return
    }

    const newItem: ActivityItem = {
      id: `act-${Date.now()}`,
      websiteId,
      websiteName: target.name,
      instruction,
      summary,
      timestamp: 'Just now',
      changeStatus: 'Applied to preview',
      deploymentStatus: 'Preview only',
      versionRef: `draft-${Math.floor(100 + Math.random() * 899)}`,
      source: target.provider,
    }
    setActivity((prev) => [newItem, ...prev])
  }

  const handleDeployWebsite = (websiteId: string, skipActivityAppend = false) => {
    const target = websites.find((w) => w.id === websiteId)
    if (!target) return

    setWebsites((prev) =>
      prev.map((w) =>
        w.id === websiteId
          ? {
              ...w,
              unpublishedChanges: 0,
              lastDeployed: 'Just now',
            }
          : w,
      ),
    )

    if (skipActivityAppend) {
      void syncFromBackend()
      return
    }

    const newItem: ActivityItem = {
      id: `act-dep-${Date.now()}`,
      websiteId,
      websiteName: target.name,
      instruction: 'Published reviewed preview changes',
      summary: `Simulated deployment via ${target.provider}`,
      timestamp: 'Just now',
      changeStatus: 'Deployed',
      deploymentStatus: 'Published',
      versionRef: `v1.${Math.floor(4 + Math.random() * 5)}.${Math.floor(Math.random() * 9)}`,
      source: target.provider,
    }
    setActivity((prev) => [newItem, ...prev])
  }

  const handleDisconnectWebsite = async (websiteId: string) => {
    if (getStoredToken()) {
      try {
        await websitesApi.disconnect(websiteId)
      } catch {
        return
      }
    }
    setWebsites((prev) => prev.filter((w) => w.id !== websiteId))
    if (editingSiteId === websiteId) setEditingSiteId(null)
  }

  if (editingSite) {
    return (
      <AIWorkspace
        websites={websites}
        selectedWebsite={editingSite}
        onSelectWebsite={(id) => setEditingSiteId(id)}
        onBack={() => setEditingSiteId(null)}
        onApplyEdit={handleApplyEdit}
        onDeployWebsite={handleDeployWebsite}
      />
    )
  }

  const totalUnpublished = websites.reduce((sum, w) => sum + w.unpublishedChanges, 0)

  const navItems: { id: NavTab; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard size={16} /> },
    { id: 'websites', label: 'My Websites', icon: <Globe size={16} /> },
    { id: 'history', label: 'Activity / History', icon: <History size={16} /> },
    { id: 'settings', label: 'Settings', icon: <Settings size={16} /> },
  ]

  return (
    <div className="morf-shell">
      {/* Mobile Header */}
      <div className="morf-mobile-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="morf-brand-mark">
            <Layers size={15} />
          </span>
          <span className="morf-brand-name">Morf</span>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => setMobileNavOpen(!mobileNavOpen)}
          aria-label="Toggle navigation"
        >
          {mobileNavOpen ? <X size={18} /> : <Menu size={18} />}
        </button>
      </div>

      {/* Left Sidebar */}
      <aside className={`morf-sidebar ${mobileNavOpen ? 'is-open' : ''}`}>
        <div
          className="morf-brand"
          onClick={() => {
            setActiveTab('overview')
            setMobileNavOpen(false)
          }}
        >
          <span className="morf-brand-mark">
            <Layers size={15} />
          </span>
          <span className="morf-brand-name">Morf</span>
        </div>

        <nav className="morf-nav" aria-label="Main navigation">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`morf-nav-item ${activeTab === item.id ? 'is-active' : ''}`}
              onClick={() => {
                setActiveTab(item.id)
                setMobileNavOpen(false)
              }}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="morf-sidebar-footer">
          <div className="morf-user-card">
            <div className="morf-avatar">{user.name.slice(0, 1).toUpperCase()}</div>
            <div className="morf-user-meta">
              <div className="morf-user-name">{user.name}</div>
              <div className="morf-user-role">Frontend Demo</div>
            </div>
          </div>
          <button
            type="button"
            className="morf-nav-item"
            onClick={() => {
              authApi.logout()
              setIsAuthenticated(false)
            }}
          >
            <LogOut size={15} />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="morf-main">
        {/* OVERVIEW / DASHBOARD */}
        {activeTab === 'overview' && (
          <>
            <header className="morf-header-row">
              <div>
                <h1 className="morf-welcome-title">Welcome back, {user.name}.</h1>
                <p className="morf-welcome-subtitle">
                  Here&apos;s your connected websites and AI editing activity at a glance.
                </p>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="morf-demo-banner">
                  {getStoredToken() ? 'Connected to API' : 'Demo workspace'}
                </span>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setShowConnectModal(true)}
                >
                  <Plus size={16} />
                  Connect Website
                </button>
              </div>
            </header>

            <h2 className="morf-section-title">Overall Activity</h2>

            {/* Top 2-Column Row (matching reference image) */}
            <section className="morf-grid-top" aria-label="Activity overview">
              {/* Left Summary Card */}
              <div className="morf-card">
                <p className="morf-stat-hero">
                  {websites.length} {websites.length === 1 ? 'website' : 'websites'}
                </p>
                <p className="morf-stat-caption">
                  {totalUnpublished > 0
                    ? `${totalUnpublished} unpublished preview ${totalUnpublished === 1 ? 'change' : 'changes'} pending review`
                    : 'All connected previews are in sync'}
                </p>

                <div className="morf-source-list">
                  {websites.length === 0 ? (
                    <div className="morf-source-row">
                      <Globe size={15} color="var(--text-muted)" />
                      <span className="morf-source-label">Sources:</span>
                      <span className="morf-source-value">No websites connected yet</span>
                    </div>
                  ) : (
                    websites.slice(0, 3).map((site) => (
                      <div key={site.id} className="morf-source-row">
                        <ProviderIcon provider={site.provider} />
                        <span className="morf-source-label">{site.provider}:</span>
                        <span className="morf-source-value">{site.repoOrSource}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Right Recent Activity Card */}
              <div className="morf-card">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <h3 style={{ margin: 0, fontSize: 17, fontWeight: 500 }}>Recent Activity</h3>
                  {activity.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setActiveTab('history')}
                    >
                      View all
                    </button>
                  )}
                </div>

                {activity.length === 0 ? (
                  <p style={{ margin: '18px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
                    No recent modifications yet. Open a website in the AI Editor to start.
                  </p>
                ) : (
                  <div className="morf-activity-list">
                    {activity.slice(0, 4).map((item) => (
                      <div key={item.id} className="morf-activity-row">
                        <div className="morf-activity-text">
                          <strong>{item.websiteName}</strong> — {item.instruction}
                          <span className="morf-activity-time">{item.timestamp}</span>
                        </div>
                        <span className="morf-activity-icon" title={item.source}>
                          <ProviderIcon provider={item.source} />
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* Bottom 3-Column Connected Websites Grid (matching reference image) */}
            {websites.length === 0 ? (
              <section className="morf-card" style={{ textAlign: 'center', padding: '48px 24px' }}>
                <Globe size={28} color="var(--accent)" style={{ marginBottom: 12 }} />
                <h3 style={{ margin: '0 0 6px', fontSize: 17, fontWeight: 600 }}>
                  Connect your first website
                </h3>
                <p
                  style={{
                    margin: '0 auto 20px',
                    maxWidth: 440,
                    fontSize: 13,
                    color: 'var(--text-muted)',
                  }}
                >
                  Link a GitHub repository or hosting project to inspect components, describe
                  changes in plain English, and preview edits before deploying.
                </p>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setShowConnectModal(true)}
                >
                  <Plus size={16} />
                  Connect Website
                </button>
              </section>
            ) : (
              <section className="morf-grid-3" aria-label="Connected websites">
                {websites.map((site) => (
                  <article key={site.id} className="morf-card morf-card-interactive">
                    <div className="morf-site-card-header">
                      <div className="morf-site-title-wrap">
                        <span className="morf-site-icon">
                          <ProviderIcon provider={site.provider} />
                        </span>
                        <h3 className="morf-site-name">{site.name}</h3>
                      </div>
                      {site.unpublishedChanges > 0 ? (
                        <span className="morf-badge morf-badge-warning">
                          {site.unpublishedChanges} draft
                        </span>
                      ) : (
                        <span className="morf-badge morf-badge-success">Connected</span>
                      )}
                    </div>

                    <div className="morf-site-meta-list">
                      <div className="morf-site-meta-row">
                        <a
                          href={site.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open ${site.name} in a new tab`}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 9,
                            color: 'inherit',
                          }}
                        >
                          <ExternalLink size={14} />
                          <span className="morf-mono">{site.url.replace('https://', '')}</span>
                        </a>
                      </div>
                      <div className="morf-site-meta-row">
                        <GitBranch size={14} />
                        <span>
                          {site.framework} · {site.provider}
                        </span>
                      </div>
                      <div className="morf-site-meta-row">
                        <Clock size={14} />
                        <span>
                          {site.lastEdited === 'Not yet edited'
                            ? 'Not yet edited'
                            : `Edited ${site.lastEdited}`}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ width: '100%' }}
                      onClick={() => setEditingSiteId(site.id)}
                    >
                      <Sparkles size={14} color="var(--accent)" />
                      Open AI Editor
                    </button>
                  </article>
                ))}
              </section>
            )}
          </>
        )}

        {/* MY WEBSITES */}
        {activeTab === 'websites' && (
          <>
            <header className="morf-header-row">
              <div>
                <h1 className="morf-welcome-title">My Websites</h1>
                <p className="morf-welcome-subtitle">
                  Manage connected repositories, preview states, and open the AI editing workspace.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setShowConnectModal(true)}
              >
                <Plus size={16} />
                Connect Website
              </button>
            </header>

            {websites.length === 0 ? (
              <div className="morf-card" style={{ textAlign: 'center', padding: '48px 24px' }}>
                <p style={{ margin: '0 0 16px', color: 'var(--text-muted)' }}>
                  No websites connected yet.
                </p>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setShowConnectModal(true)}
                >
                  <Plus size={16} />
                  Connect Website
                </button>
              </div>
            ) : (
              <div className="morf-grid-3">
                {websites.map((site) => (
                  <article key={site.id} className="morf-card morf-card-interactive">
                    <div className="morf-site-card-header">
                      <div className="morf-site-title-wrap">
                        <span className="morf-site-icon">
                          <ProviderIcon provider={site.provider} />
                        </span>
                        <h3 className="morf-site-name">{site.name}</h3>
                      </div>
                      <span className="morf-badge morf-badge-neutral">{site.framework}</span>
                    </div>

                    <div className="morf-site-meta-list">
                      <div className="morf-site-meta-row">
                        <Globe size={14} />
                        <span className="morf-mono">{site.url}</span>
                      </div>
                      <div className="morf-site-meta-row">
                        <FolderGit2 size={14} />
                        <span className="morf-mono">{site.repoOrSource}</span>
                      </div>
                      <div className="morf-site-meta-row">
                        <Activity size={14} />
                        <span>Last deployed {site.lastDeployed}</span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ flex: 1 }}
                        onClick={() => setEditingSiteId(site.id)}
                      >
                        Open Editor
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => {
                          setEditingDetailsSite(site)
                          setShowConnectModal(true)
                        }}
                        aria-label={`Edit details for ${site.name}`}
                        title="Edit website details"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => handleDisconnectWebsite(site.id)}
                        aria-label={`Disconnect ${site.name}`}
                        title="Disconnect website"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </>
        )}

        {/* ACTIVITY / HISTORY */}
        {activeTab === 'history' && (
          <>
            <header className="morf-header-row">
              <div>
                <h1 className="morf-welcome-title">Activity &amp; Change History</h1>
                <p className="morf-welcome-subtitle">
                  Inspect previous AI instructions, preview updates, and deployment statuses.
                </p>
              </div>
            </header>

            <div className="morf-card" style={{ padding: 0, overflow: 'hidden' }}>
              {activity.length === 0 ? (
                <p style={{ padding: 24, margin: 0, color: 'var(--text-muted)' }}>
                  No modification history recorded yet.
                </p>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table
                    style={{
                      width: '100%',
                      borderCollapse: 'collapse',
                      fontSize: 13,
                      textAlign: 'left',
                    }}
                  >
                    <thead>
                      <tr
                        style={{
                          borderBottom: '1px solid var(--border-subtle)',
                          color: 'var(--text-muted)',
                          fontSize: 12,
                        }}
                      >
                        <th style={{ padding: '14px 20px', fontWeight: 500 }}>Website</th>
                        <th style={{ padding: '14px 20px', fontWeight: 500 }}>Instruction</th>
                        <th style={{ padding: '14px 20px', fontWeight: 500 }}>Change Status</th>
                        <th style={{ padding: '14px 20px', fontWeight: 500 }}>Deployment</th>
                        <th style={{ padding: '14px 20px', fontWeight: 500 }}>Ref</th>
                        <th style={{ padding: '14px 20px', fontWeight: 500 }}>When</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activity.map((item) => (
                        <tr
                          key={item.id}
                          style={{ borderBottom: '1px solid var(--border-subtle)' }}
                        >
                          <td style={{ padding: '14px 20px', fontWeight: 500 }}>
                            {item.websiteName}
                          </td>
                          <td style={{ padding: '14px 20px', color: 'var(--text-secondary)' }}>
                            <div>{item.instruction}</div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                              {item.summary}
                            </div>
                          </td>
                          <td style={{ padding: '14px 20px' }}>
                            <span
                              className={`morf-badge ${
                                item.changeStatus === 'Deployed'
                                  ? 'morf-badge-success'
                                  : 'morf-badge-info'
                              }`}
                            >
                              {item.changeStatus}
                            </span>
                          </td>
                          <td style={{ padding: '14px 20px' }}>
                            <span
                              className={`morf-badge ${
                                item.deploymentStatus === 'Published'
                                  ? 'morf-badge-success'
                                  : 'morf-badge-warning'
                              }`}
                            >
                              {item.deploymentStatus}
                            </span>
                          </td>
                          <td style={{ padding: '14px 20px' }}>
                            <span className="morf-mono" style={{ color: 'var(--text-muted)' }}>
                              {item.versionRef}
                            </span>
                          </td>
                          <td style={{ padding: '14px 20px', color: 'var(--text-muted)' }}>
                            {item.timestamp}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}

        {/* SETTINGS */}
        {activeTab === 'settings' && (
          <>
            <header className="morf-header-row">
              <div>
                <h1 className="morf-welcome-title">Settings</h1>
                <p className="morf-welcome-subtitle">
                  Account profile, connected website management, and workspace preferences.
                </p>
              </div>
            </header>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 680 }}>
              <section className="morf-card">
                <h2 style={{ margin: '0 0 16px', fontSize: 16, fontWeight: 600 }}>
                  Developer Profile
                </h2>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                  <div className="morf-field">
                    <label className="morf-label" htmlFor="prof-name">
                      Display name
                    </label>
                    <input
                      id="prof-name"
                      className="morf-input"
                      value={user.name}
                      onChange={(e) => setUser((u) => ({ ...u, name: e.target.value }))}
                    />
                  </div>
                  <div className="morf-field">
                    <label className="morf-label" htmlFor="prof-email">
                      Email address
                    </label>
                    <input
                      id="prof-email"
                      className="morf-input"
                      value={user.email}
                      onChange={(e) => setUser((u) => ({ ...u, email: e.target.value }))}
                    />
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 16 }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={async () => {
                      if (getStoredToken()) {
                        await authApi.updateMe({ name: user.name, email: user.email })
                      }
                      setSettingsSaved(true)
                      setTimeout(() => setSettingsSaved(false), 2000)
                    }}
                  >
                    Save Profile
                  </button>
                  {settingsSaved && (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        fontSize: 12,
                        color: 'var(--success)',
                      }}
                    >
                      <CheckCircle2 size={14} /> Saved (demo state)
                    </span>
                  )}
                </div>
              </section>

              <section className="morf-card">
                <h2 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 600 }}>
                  Connected Websites
                </h2>
                <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--text-muted)' }}>
                  Disconnect a website to remove it from your Morf workspace.
                </p>
                {websites.length === 0 ? (
                  <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                    No websites currently connected.
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {websites.map((site) => (
                      <div
                        key={site.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '10px 12px',
                          borderRadius: 'var(--radius-sm)',
                          background: 'var(--bg-main)',
                          border: '1px solid var(--border-subtle)',
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 500, fontSize: 13.5 }}>{site.name}</div>
                          <div className="morf-mono" style={{ color: 'var(--text-muted)' }}>
                            {site.repoOrSource} · {site.provider}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setEditingDetailsSite(site)
                              setShowConnectModal(true)
                            }}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleDisconnectWebsite(site.id)}
                          >
                            Disconnect
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </>
        )}
      </main>

      {showConnectModal && (
        <ConnectWebsiteModal
          existingWebsites={websites}
          initialWebsite={editingDetailsSite}
          onClose={() => {
            setShowConnectModal(false)
            setEditingDetailsSite(null)
          }}
          onConnect={(savedSite) => {
            setWebsites((prev) =>
              editingDetailsSite
                ? prev.map((w) => (w.id === savedSite.id ? savedSite : w))
                : [savedSite, ...prev],
            )
            setShowConnectModal(false)
            setEditingDetailsSite(null)
          }}
        />
      )}
    </div>
  )
}

export default App
