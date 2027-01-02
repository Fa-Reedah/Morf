import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ChevronDown,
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
  Pin,
  PinOff,
  Plus,
  Settings,
  Search,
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
  ApiError,
  authApi,
  getStoredToken,
  setStoredToken,
  websitesApi,
} from './lib/api'
import { AIWorkspace, WorkspaceLayoutIcon } from './components/AIWorkspace'
import { AuthView } from './components/AuthView'
import { ConnectWebsiteModal } from './components/ConnectWebsiteModal'
import { VerticalResizeHandle } from './components/VerticalResizeHandle'

type NavTab = 'overview' | 'websites' | 'history' | 'settings'
type ProjectConfigTab = 'general' | 'source' | 'deployment' | 'workspace'

type AppRoute = { tab: NavTab; editorId: string | null }

function readAppRoute(): AppRoute {
  const parts = window.location.hash.replace(/^#\/?/, '').split('/').filter(Boolean)
  if (parts[0] === 'editor' && parts[1]) return { tab: 'websites', editorId: decodeURIComponent(parts[1]) }
  const tab = parts[0]
  return {
    tab: tab === 'websites' || tab === 'history' || tab === 'settings' ? tab : 'overview',
    editorId: null,
  }
}

function AppSidebar({
  user, websites, activeTab, pinned, mobileOpen, editorMode = false, onTogglePin, onToggleSidebar, onSidebarMouseEnter, onSidebarMouseLeave, onNavigate, onOpenEditor, onSignOut,
}: {
  user: { name: string; username: string; email?: string }
  websites: ConnectedWebsite[]
  activeTab: NavTab
  pinned: boolean
  mobileOpen: boolean
  editorMode?: boolean
  onTogglePin: () => void
  onToggleSidebar?: () => void
  onSidebarMouseEnter?: () => void
  onSidebarMouseLeave?: () => void
  onNavigate: (tab: NavTab) => void
  onOpenEditor: (id: string) => void
  onSignOut: () => void
}) {
  const [searchQuery, setSearchQuery] = useState('')
  const searchInputRef = useRef<HTMLInputElement>(null)
  const navItems: { id: NavTab; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard size={16} /> },
    { id: 'websites', label: 'Projects', icon: <Globe size={16} /> },
    { id: 'history', label: 'Activity', icon: <History size={16} /> },
    { id: 'settings', label: 'Settings', icon: <Settings size={16} /> },
  ]
  const normalizedQuery = searchQuery.trim().toLowerCase()
  const visibleNav = navItems.filter((item) => item.label.toLowerCase().includes(normalizedQuery))
  const visibleProjects = websites.filter((site) => site.name.toLowerCase().includes(normalizedQuery))
  useEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchInputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onShortcut)
    return () => window.removeEventListener('keydown', onShortcut)
  }, [])
  return (
    <aside
      className={`morf-sidebar ${editorMode ? 'is-editor-sidebar' : ''} ${mobileOpen ? 'is-open' : ''} ${pinned || mobileOpen ? 'is-pinned' : 'is-collapsed'}`}
      onMouseEnter={editorMode ? onSidebarMouseEnter : undefined}
      onMouseLeave={editorMode ? (event) => {
        const target = event.relatedTarget
        if (target instanceof Element && target.closest('.morf-sidebar-resize-handle')) return
        onSidebarMouseLeave?.()
      } : undefined}
    >
      <button
        type="button"
        className="morf-sidebar-toggle"
        onClick={onToggleSidebar ?? onTogglePin}
        aria-label={editorMode && (pinned || mobileOpen) ? 'Close sidebar' : 'Open sidebar'}
        title={editorMode && (pinned || mobileOpen) ? 'Close sidebar' : 'Open sidebar'}
      >
        {editorMode
          ? <WorkspaceLayoutIcon chatWidthPct={pinned || mobileOpen ? 20 : 0} previewFull={!pinned && !mobileOpen} />
          : <Menu size={17} />}
      </button>
      <div className="morf-sidebar-content">
      <div className="morf-sidebar-top">
        <button type="button" className="morf-brand" onClick={() => onNavigate('overview')} aria-label="Go to overview">
          <span className="morf-brand-mark"><span className="morf-brand-letter">m</span></span>
          <span className="morf-brand-copy"><strong>{user.username || user.name}</strong><small>Morf</small></span>
        </button>
        <button type="button" className="morf-sidebar-pin" onClick={onTogglePin} aria-label={pinned ? 'Unpin sidebar' : 'Pin sidebar open'} title={pinned ? 'Unpin sidebar' : 'Pin sidebar open'}>
          {pinned ? <PinOff size={15} /> : <Pin size={15} />}
        </button>
      </div>
      <label className="morf-sidebar-search">
        <Search size={15} />
        <input ref={searchInputRef} value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Search Morf…" aria-label="Search projects and pages" />
        <kbd>Ctrl K</kbd>
      </label>
      <div className="morf-sidebar-team">
        <span className="morf-sidebar-team-avatar">{(user.username || user.name).slice(0, 1).toUpperCase()}</span>
        <span>Me</span>
        <ChevronDown size={14} />
      </div>
      <nav className="morf-nav" aria-label="Main navigation">
        <div className="morf-sidebar-section-title">Workspace</div>
        {visibleNav.map((item) => (
          <button key={item.id} type="button" className={`morf-nav-item ${activeTab === item.id ? 'is-active' : ''}`} onClick={() => onNavigate(item.id)} aria-label={item.label} title={item.label}>
            {item.icon}<span>{item.label}</span>
          </button>
        ))}
      </nav>
      <div className="morf-sidebar-projects">
        <div className="morf-sidebar-section-title">Projects</div>
        {visibleProjects.map((site) => (
          <button key={site.id} type="button" className="morf-sidebar-project" onClick={() => onOpenEditor(site.id)} title={`Open ${site.name}`}>
            <FolderGit2 size={15} />
            <span>{site.name}</span>
          </button>
        ))}
        {normalizedQuery && visibleNav.length === 0 && visibleProjects.length === 0 && <p className="morf-sidebar-no-results">No matches found.</p>}
      </div>
      <div className="morf-sidebar-footer">
        <div className="morf-user-card" title={user.name}>
          <div className="morf-avatar">{user.name.slice(0, 1).toUpperCase()}</div>
          <div className="morf-user-meta"><div className="morf-user-name">{user.name}</div><div className="morf-user-role">{user.email || `@${user.username}`}</div></div>
        </div>
        <button type="button" className="morf-nav-item" onClick={onSignOut} aria-label="Sign out" title="Sign out"><LogOut size={15} /><span>Sign out</span></button>
      </div>
      </div>
    </aside>
  )
}

function ProjectPageTabs({ activeTab, onNavigate }: { activeTab: NavTab; onNavigate: (tab: NavTab) => void }) {
  const tabs: { id: NavTab; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'websites', label: 'Projects' },
    { id: 'history', label: 'Activity' },
    { id: 'settings', label: 'Settings' },
  ]
  return (
    <nav className="morf-project-tabs" aria-label="Project sections">
      {tabs.map((tab) => (
        <button key={tab.id} type="button" className={activeTab === tab.id ? 'is-active' : ''} onClick={() => onNavigate(tab.id)}>
          {tab.label}
        </button>
      ))}
    </nav>
  )
}

function ProviderIcon({ provider }: { provider: string }) {
  if (provider === 'GitHub') return <FolderGit2 size={15} />
  if (provider === 'Vercel') return <Layers size={15} />
  return <Globe size={15} />
}

export function App() {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => Boolean(getStoredToken()))
  const [user, setUser] = useState({ name: 'Fareedah', username: 'fareedah', email: 'fareedah@morf.dev' })
  const initialRoute = readAppRoute()
  const [activeTab, setActiveTab] = useState<NavTab>(initialRoute.tab)
  const [websites, setWebsites] = useState<ConnectedWebsite[]>(() =>
    getStoredToken() ? [] : INITIAL_WEBSITES,
  )
  const [activity, setActivity] = useState<ActivityItem[]>(() =>
    getStoredToken() ? [] : INITIAL_ACTIVITY,
  )
  // True once the account's sites and activity have been loaded, so the greeting does not flash.
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [passwordMessage, setPasswordMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null)
  const [passwordSaving, setPasswordSaving] = useState(false)
  const [accountLoaded, setAccountLoaded] = useState(() => !getStoredToken())
  const [editingSiteId, setEditingSiteId] = useState<string | null>(initialRoute.editorId)
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(initialRoute.editorId ?? INITIAL_WEBSITES[0]?.id ?? null)
  const [projectConfigTab, setProjectConfigTab] = useState<ProjectConfigTab>('general')
  const [showConnectModal, setShowConnectModal] = useState(false)
  const [editingDetailsSite, setEditingDetailsSite] = useState<ConnectedWebsite | null>(null)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [sidebarPinned, setSidebarPinned] = useState(() => localStorage.getItem('morf_sidebar_pinned') === 'true')
  const [editorSidebarOpen, setEditorSidebarOpen] = useState(true)
  const [editorSidebarPinned, setEditorSidebarPinned] = useState(true)
  const [editorSidebarWidthPct, setEditorSidebarWidthPct] = useState(20)
  const [settingsSaved, setSettingsSaved] = useState(false)
  const [settingsSection, setSettingsSection] = useState<'profile' | 'projects'>('profile')
  const editorReturnTab = useRef<NavTab>(initialRoute.tab)
  const editorSidebarHideTimer = useRef<number | null>(null)

  useEffect(() => () => {
    if (editorSidebarHideTimer.current !== null) window.clearTimeout(editorSidebarHideTimer.current)
  }, [])

  const navigateToTab = (tab: NavTab) => {
    editorReturnTab.current = tab
    window.history.pushState({ morfRoute: true }, '', `#/${tab}`)
    setActiveTab(tab)
    setEditingSiteId(null)
    setMobileNavOpen(false)
  }

  const openEditor = (id: string) => {
    editorReturnTab.current = activeTab
    window.history.pushState({ morfRoute: true }, '', `#/editor/${encodeURIComponent(id)}`)
    setEditingSiteId(id)
    setMobileNavOpen(false)
  }

  const toggleSidebarPin = () => {
    setSidebarPinned((current) => {
      localStorage.setItem('morf_sidebar_pinned', String(!current))
      return !current
    })
  }

  useEffect(() => {
    const syncRoute = () => {
      const route = readAppRoute()
      setActiveTab(route.tab)
      setEditingSiteId(route.editorId)
      if (!route.editorId) editorReturnTab.current = route.tab
    }
    window.addEventListener('popstate', syncRoute)
    window.addEventListener('hashchange', syncRoute)
    return () => {
      window.removeEventListener('popstate', syncRoute)
      window.removeEventListener('hashchange', syncRoute)
    }
  }, [])

  const syncFromBackend = useCallback(async () => {
    if (!getStoredToken()) return
    try {
      const [me, siteRows, actRows] = await Promise.all([
        authApi.me(),
        websitesApi.list(),
        activityApi.list(),
      ])
      setUser({ name: me.name, username: me.username, email: me.email })
      setWebsites((prev) =>
        siteRows.map((row) => {
          const existing = prev.find((p) => p.id === row.id)
          return mapBackendWebsite(row, existing?.overrides)
        }),
      )
      setActivity(actRows.map(mapBackendActivity))
      setAccountLoaded(true)
      setIsAuthenticated(true)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setStoredToken(null)
        setIsAuthenticated(false)
      }
    }
  }, [])

  useEffect(() => {
    if (!getStoredToken()) return
    let cancelled = false
    Promise.all([authApi.me(), websitesApi.list(), activityApi.list()])
      .then(([me, siteRows, actRows]) => {
        if (cancelled) return
        setUser({ name: me.name, username: me.username, email: me.email })
        setWebsites((prev) =>
          siteRows.map((row) => {
            const existing = prev.find((p) => p.id === row.id)
            return mapBackendWebsite(row, existing?.overrides)
          }),
        )
        setActivity(actRows.map(mapBackendActivity))
        setAccountLoaded(true)
        setIsAuthenticated(true)
      })
      .catch((err) => {
        if (cancelled) return
        if (err instanceof ApiError && err.status === 401) {
          setStoredToken(null)
          setIsAuthenticated(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (!isAuthenticated) {
    return (
      <AuthView
        onAuthenticated={(name, email, username) => {
          setUser({ name, email, username })
          setIsAuthenticated(true)
          if (getStoredToken()) {
            setAccountLoaded(false)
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
  // A brand new account has no sites and no activity yet, so it should not be told "welcome back".
  const isFirstVisit = accountLoaded && websites.length === 0 && activity.length === 0
  const editorSidebarExpanded = editorSidebarOpen || editorSidebarPinned
  const selectedProject = websites.find((site) => site.id === selectedProjectId) ?? websites[0] ?? null

  const handleApplyEdit = (
    websiteId: string,
    nextOverrides: WebsitePreviewOverrides,
    instruction: string,
    summary: string,
    skipActivityAppend = false,
    resetPreview = false,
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
              unpublishedChanges: resetPreview ? 0 : w.unpublishedChanges + 1,
            }
          : w,
      ),
    )

    if (skipActivityAppend || resetPreview) {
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

  const handleDisconnectWebsite = async (websiteId: string) => {
    if (getStoredToken()) {
      try {
        await websitesApi.disconnect(websiteId)
      } catch {
        return
      }
    }
    setWebsites((prev) => prev.filter((w) => w.id !== websiteId))
    if (editingSiteId === websiteId) navigateToTab('websites')
  }

  if (editingSite) {
    return (
      <div className={`morf-shell morf-editor-shell ${editorSidebarExpanded ? 'has-editor-sidebar' : ''}`} style={{ '--morf-sidebar-width': `${editorSidebarWidthPct}%` } as React.CSSProperties}>
        <AppSidebar
          user={user} websites={websites} activeTab={activeTab} pinned={editorSidebarPinned} mobileOpen={editorSidebarOpen} editorMode
          onToggleSidebar={() => {
            if (editorSidebarOpen || editorSidebarPinned) {
              setEditorSidebarOpen(false)
              setEditorSidebarPinned(false)
            } else setEditorSidebarOpen(true)
          }}
          onTogglePin={() => {
            const nextPinned = !editorSidebarPinned
            setEditorSidebarPinned(nextPinned)
            setEditorSidebarOpen(true)
          }}
          onSidebarMouseEnter={() => {
            if (editorSidebarHideTimer.current !== null) window.clearTimeout(editorSidebarHideTimer.current)
            editorSidebarHideTimer.current = null
            if (!editorSidebarPinned) setEditorSidebarOpen(true)
          }}
          onSidebarMouseLeave={() => {
            if (editorSidebarPinned) return
            if (editorSidebarHideTimer.current !== null) window.clearTimeout(editorSidebarHideTimer.current)
            editorSidebarHideTimer.current = window.setTimeout(() => setEditorSidebarOpen(false), 360)
          }}
          onNavigate={navigateToTab} onOpenEditor={openEditor}
          onSignOut={() => { authApi.logout(); setIsAuthenticated(false) }}
        />
        {editorSidebarExpanded && (
          <VerticalResizeHandle
            className="morf-sidebar-resize-handle"
            label="Resize sidebar"
            position={editorSidebarWidthPct}
            min={14}
            max={34}
            onResize={setEditorSidebarWidthPct}
            onResizeEnd={() => {
              if (editorSidebarPinned) return
              if (editorSidebarHideTimer.current !== null) window.clearTimeout(editorSidebarHideTimer.current)
              editorSidebarHideTimer.current = window.setTimeout(() => setEditorSidebarOpen(false), 360)
            }}
          />
        )}
        <main className="morf-editor-main">
          <AIWorkspace
            websites={websites}
            selectedWebsite={editingSite}
            sidebarExpanded={editorSidebarExpanded}
            onSelectWebsite={openEditor}
            onBack={() => {
              if (window.history.state?.morfRoute) window.history.back()
              else navigateToTab(editorReturnTab.current)
            }}
            onApplyEdit={handleApplyEdit}
            onRefreshData={() => void syncFromBackend()}
          />
        </main>
      </div>
    )
  }

  const totalUnpublished = websites.reduce((sum, w) => sum + w.unpublishedChanges, 0)

  return (
    <div className="morf-shell">
      {/* Mobile Header */}
      <div className="morf-mobile-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="morf-brand-mark">
            <Layers size={15} />
          </span>
          <span className="morf-brand-name">{user.username}</span>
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

      <AppSidebar
        user={user} websites={websites} activeTab={activeTab} pinned={sidebarPinned} mobileOpen={mobileNavOpen}
        onTogglePin={toggleSidebarPin} onNavigate={navigateToTab} onOpenEditor={openEditor}
        onSignOut={() => { authApi.logout(); setIsAuthenticated(false) }}
      />

      {/* Main Content */}
      <main className="morf-main">
        <div className="morf-project-topbar">
          <div className="morf-project-breadcrumbs">
            <button type="button" onClick={() => navigateToTab('websites')}>Projects</button>
            <span>/</span>
            <strong>{activeTab === 'websites' && selectedProject ? selectedProject.name : user.username}</strong>
          </div>
          <span className="morf-project-status" title={getStoredToken() ? 'Your Morf account is signed in.' : 'This is an offline demo; changes are not saved online.'}>
            <i className={getStoredToken() ? 'is-connected' : ''} />
            {getStoredToken() ? 'Account connected' : 'Offline demo'}
          </span>
        </div>
        <div className="morf-main-inner">
        {/* OVERVIEW / DASHBOARD */}
        {activeTab === 'overview' && (
          <>
            <header className="morf-header-row">
              <div>
                <h1 className="morf-welcome-title">
                  {isFirstVisit ? `Welcome, ${user.name}.` : `Welcome back, ${user.name}.`}
                </h1>
                <p className="morf-welcome-subtitle">
                  {isFirstVisit
                    ? 'Connect your first site and Morf will help you reshape it.'
                    : 'Your sites, their drafts, and the last thing you tuned up.'}
                </p>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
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

            <ProjectPageTabs activeTab={activeTab} onNavigate={navigateToTab} />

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
                      onClick={() => navigateToTab('history')}
                    >
                      View all
                    </button>
                  )}
                </div>

                {activity.length === 0 ? (
                  <p style={{ margin: '18px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
                    Quiet in here. Open a site and give one little thing a nudge.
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
                  Link a GitHub repository or hosting project, ask for a change in plain English,
                  then inspect the exact files Morf touched before you push a preview branch.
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
                        {site.url ? (
                          <a
                            href={site.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open ${site.name} in a new tab`}
                            className="morf-site-url-link"
                            title={site.url}
                          >
                            <ExternalLink size={14} />
                            <span className="morf-mono">{site.url.replace(/^https?:\/\//, '')}</span>
                          </a>
                        ) : <span style={{ color: 'var(--text-muted)' }}>No live site connected</span>}
                      </div>
                      <div className="morf-site-meta-row">
                        <GitBranch size={14} />
                        <span title="Morf detects this project type from its files. You do not need to choose it.">
                          {site.framework} · {site.hostingProvider && site.hostingProvider !== 'none' ? site.hostingProvider : site.provider}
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
                      onClick={() => openEditor(site.id)}
                    >
                      Open Morf editor <span aria-hidden="true">↗</span>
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
            <button type="button" className="morf-project-overview-link" onClick={() => navigateToTab('overview')}>
              <span aria-hidden="true">↶</span> Project overview
            </button>
            <header className="morf-config-page-header">
              <div>
                <h1 className="morf-welcome-title">Project configuration</h1>
                <p className="morf-welcome-subtitle">Manage the code, preview, and editing workspace for your project.</p>
              </div>
              <button type="button" className="btn btn-primary" onClick={() => { setEditingDetailsSite(null); setShowConnectModal(true) }}>
                <Plus size={16} /> Connect project
              </button>
            </header>

            <nav className="morf-project-tabs morf-config-tabs" aria-label="Project configuration sections">
              {([
                ['general', 'General'],
                ['source', 'Code & repository'],
                ['deployment', 'Live preview'],
                ['workspace', 'AI workspace'],
              ] as [ProjectConfigTab, string][]).map(([tab, label]) => (
                <button key={tab} type="button" className={projectConfigTab === tab ? 'is-active' : ''} onClick={() => setProjectConfigTab(tab)}>
                  {label}
                </button>
              ))}
            </nav>

            <div className="morf-project-config-layout">
              <aside className="morf-project-list-nav" aria-label="Your projects">
                <h2>Your projects</h2>
                {websites.map((site) => (
                  <button key={site.id} type="button" className={selectedProject?.id === site.id ? 'is-active' : ''} onClick={() => setSelectedProjectId(site.id)}>
                    <span className="morf-site-icon"><ProviderIcon provider={site.provider} /></span>
                    <span className="morf-project-list-name">{site.name}</span>
                  </button>
                ))}
                {websites.length === 0 && <p className="morf-project-list-empty">Connected projects will appear here.</p>}
              </aside>

              {selectedProject ? (
                <section className="morf-project-config-content" aria-live="polite">
                  <div className="morf-config-section-heading">
                    <div>
                      <h2>{projectConfigTab === 'general' ? selectedProject.name : projectConfigTab === 'source' ? 'Code & repository' : projectConfigTab === 'deployment' ? 'Live preview' : 'AI workspace'}</h2>
                      <p>{projectConfigTab === 'general' ? 'Project details and current connection status.' : projectConfigTab === 'source' ? 'The editable source Morf uses to prepare code changes.' : projectConfigTab === 'deployment' ? 'The live site users can open while you work on changes.' : 'Open the editor to ask for changes and review the result.'}</p>
                    </div>
                    <span className={`morf-config-status ${selectedProject.status === 'connected' ? 'is-connected' : ''}`}><i />{selectedProject.status === 'connected' ? 'Connected' : selectedProject.status}</span>
                  </div>

                  {projectConfigTab === 'general' && (
                    <article className="morf-config-card">
                      <h3>Project overview</h3>
                      <p className="morf-config-description">This project brings its editable code and optional live website together in one Morf workspace.</p>
                      <dl className="morf-config-details">
                        <div><dt>Project name</dt><dd>{selectedProject.name}</dd></div>
                        <div><dt>Code source</dt><dd>{selectedProject.repoOrSource || 'Source not connected'}</dd></div>
                        <div><dt>Framework</dt><dd>{selectedProject.framework || 'Detected from project files'}</dd></div>
                        <div><dt>Live preview</dt><dd>{selectedProject.url ? <a href={selectedProject.url} target="_blank" rel="noopener noreferrer">Open deployed site <ExternalLink size={13} /></a> : 'No deployed site connected'}</dd></div>
                      </dl>
                      <div className="morf-config-actions">
                        <button type="button" className="btn btn-primary" onClick={() => openEditor(selectedProject.id)}>Open AI workspace</button>
                        <button type="button" className="btn btn-secondary" onClick={() => { setEditingDetailsSite(selectedProject); setShowConnectModal(true) }}>Edit project details</button>
                      </div>
                    </article>
                  )}

                  {projectConfigTab === 'source' && (
                    <article className="morf-config-card">
                      <h3>Repository</h3>
                      <p className="morf-config-description">Morf uses this project source to understand and prepare edits. A live website can be connected separately for previewing those changes.</p>
                      <dl className="morf-config-details">
                        <div><dt>Current source</dt><dd>{selectedProject.repoOrSource || 'Not connected'}</dd></div>
                        <div><dt>Source type</dt><dd>{selectedProject.sourceType === 'paste' ? 'Pasted code' : selectedProject.sourceType === 'upload' ? 'Uploaded project files' : 'Git repository'}</dd></div>
                        <div><dt>Provider</dt><dd>{selectedProject.provider}</dd></div>
                        <div><dt>Framework</dt><dd>{selectedProject.framework || 'Detected from project files'}</dd></div>
                      </dl>
                      <div className="morf-config-actions">
                        <button type="button" className="btn btn-primary" onClick={() => openEditor(selectedProject.id)}>Open project files</button>
                        <button type="button" className="btn btn-secondary" onClick={() => { setEditingDetailsSite(selectedProject); setShowConnectModal(true) }}>Change source</button>
                      </div>
                    </article>
                  )}

                  {projectConfigTab === 'deployment' && (
                    <article className="morf-config-card">
                      <h3>Deployment and preview</h3>
                      <p className="morf-config-description">Use the deployed address to see the real site. Morf keeps the editable project source linked alongside it.</p>
                      <dl className="morf-config-details">
                        <div><dt>Live site</dt><dd>{selectedProject.url ? <a className="morf-config-long-value" href={selectedProject.url} target="_blank" rel="noopener noreferrer">{selectedProject.url}<ExternalLink size={13} /></a> : 'No deployed site connected'}</dd></div>
                        <div><dt>Hosting provider</dt><dd>{selectedProject.hostingProvider || (selectedProject.provider === 'Vercel' || selectedProject.provider === 'Netlify' ? selectedProject.provider : 'Not connected')}</dd></div>
                        <div><dt>Last deployed</dt><dd>{selectedProject.lastDeployed === 'Not yet deployed' ? 'Not deployed yet' : selectedProject.lastDeployed}</dd></div>
                        <div><dt>Changes waiting</dt><dd>{selectedProject.unpublishedChanges}</dd></div>
                      </dl>
                      <div className="morf-config-actions">
                        {selectedProject.url && <a className="btn btn-primary" href={selectedProject.url} target="_blank" rel="noopener noreferrer">Open live site <ExternalLink size={14} /></a>}
                        <button type="button" className="btn btn-secondary" onClick={() => openEditor(selectedProject.id)}>Preview in Morf</button>
                      </div>
                    </article>
                  )}

                  {projectConfigTab === 'workspace' && (
                    <article className="morf-config-card">
                      <h3>AI editing workspace</h3>
                      <p className="morf-config-description">Ask Morf to update the project, inspect the code changes, and preview the result before saving changes back to GitHub.</p>
                      <div className="morf-workspace-summary">
                        <span className="morf-site-icon"><FolderGit2 size={16} /></span>
                        <div><strong>{selectedProject.name}</strong><span>{selectedProject.repoOrSource || 'Project source connected'}</span></div>
                      </div>
                      <div className="morf-config-actions"><button type="button" className="btn btn-primary" onClick={() => openEditor(selectedProject.id)}>Open AI workspace</button></div>
                    </article>
                  )}
                </section>
              ) : (
                <section className="morf-project-config-content morf-project-empty">
                  <div className="morf-config-card">
                    <h2>Connect your first project</h2>
                    <p className="morf-config-description">Add a repository, upload project files, or paste code. You can attach a deployed site for a live preview too.</p>
                    <button type="button" className="btn btn-primary" onClick={() => setShowConnectModal(true)}><Plus size={16} /> Connect project</button>
                  </div>
                </section>
              )}
            </div>
          </>
        )}

        {/* ACTIVITY / HISTORY */}
        {activeTab === 'history' && (
          <>
            <header className="morf-header-row">
              <div>
                <h1 className="morf-welcome-title">Activity &amp; Change History</h1>
                <p className="morf-welcome-subtitle">
                  Follow each request, file update, and preview branch push.
                </p>
              </div>
            </header>

            <ProjectPageTabs activeTab={activeTab} onNavigate={navigateToTab} />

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
                <h1 className="morf-welcome-title">Project configuration</h1>
                <p className="morf-welcome-subtitle">
                  Account profile, connected website management, and workspace preferences.
                </p>
              </div>
            </header>

            <ProjectPageTabs activeTab={activeTab} onNavigate={navigateToTab} />

            <div className="morf-settings-layout">
              <aside className="morf-settings-nav" aria-label="Project settings sections">
                <h2>Configuration</h2>
                <button type="button" className={settingsSection === 'profile' ? 'is-active' : ''} onClick={() => {
                  setSettingsSection('profile')
                  document.getElementById('morf-settings-profile')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }}>Account profile</button>
                <button type="button" className={settingsSection === 'projects' ? 'is-active' : ''} onClick={() => {
                  setSettingsSection('projects')
                  document.getElementById('morf-settings-projects')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }}>Connected projects</button>
              </aside>
              <div className="morf-settings-content">
              <section id="morf-settings-profile" className="morf-card">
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

              {getStoredToken() && (
                <section id="morf-settings-password" className="morf-card">
                  <h2 style={{ margin: '0 0 16px', fontSize: 16, fontWeight: 600 }}>Password</h2>
                  <form
                    onSubmit={async (event) => {
                      event.preventDefault()
                      setPasswordMessage(null)
                      if (newPassword.length < 8) {
                        setPasswordMessage({ kind: 'error', text: 'The new password must be at least 8 characters.' })
                        return
                      }
                      setPasswordSaving(true)
                      try {
                        await authApi.changePassword({ current_password: currentPassword, new_password: newPassword })
                        setCurrentPassword('')
                        setNewPassword('')
                        setPasswordMessage({ kind: 'success', text: 'Password updated.' })
                      } catch (err) {
                        setPasswordMessage({
                          kind: 'error',
                          text: err instanceof Error ? err.message : 'Could not update the password.',
                        })
                      } finally {
                        setPasswordSaving(false)
                      }
                    }}
                  >
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                      <div className="morf-field">
                        <label className="morf-label" htmlFor="pw-current">Current password</label>
                        <input
                          id="pw-current"
                          type="password"
                          className="morf-input"
                          autoComplete="current-password"
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                        />
                      </div>
                      <div className="morf-field">
                        <label className="morf-label" htmlFor="pw-new">New password</label>
                        <input
                          id="pw-new"
                          type="password"
                          className="morf-input"
                          autoComplete="new-password"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                        />
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 16 }}>
                      <button
                        type="submit"
                        className="btn btn-primary btn-sm"
                        disabled={passwordSaving || !currentPassword || !newPassword}
                      >
                        {passwordSaving ? 'Updating...' : 'Change password'}
                      </button>
                      {passwordMessage && (
                        <span
                          role={passwordMessage.kind === 'error' ? 'alert' : 'status'}
                          style={{
                            fontSize: 12,
                            color: passwordMessage.kind === 'error' ? 'var(--danger, #ffb4ad)' : 'var(--success)',
                          }}
                        >
                          {passwordMessage.text}
                        </span>
                      )}
                    </div>
                  </form>
                </section>
              )}

              <section id="morf-settings-projects" className="morf-card">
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
            </div>
          </>
        )}
        </div>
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
