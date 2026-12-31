import { useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Check,
  Copy,
  Download,
  ExternalLink,
  FolderGit2,
  Loader2,
  Monitor,
  RefreshCw,
  RotateCcw,
  Send,
  Smartphone,
  Tablet,
  X,
} from 'lucide-react'
import type { ChatMessage, ConnectedWebsite, WebsitePreviewOverrides } from '../data/morfData'
import { DEFAULT_OVERRIDES } from '../data/morfData'
import { aiApi, deployApi, getStoredToken, themesApi, websitesApi, type PresetTheme } from '../lib/api'
import { RepoPreview } from './RepoPreview'
import { WebsitePrototype } from './WebsitePrototype'
import { VerticalResizeHandle } from './VerticalResizeHandle'

export function WorkspaceLayoutIcon({ chatWidthPct, previewFull }: { chatWidthPct: number; previewFull: boolean }) {
  const dividerX = previewFull ? 5 : 4 + Math.max(0, Math.min(100, chatWidthPct)) * 0.16
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3.25" y="4.25" width="17.5" height="15.5" rx="2.6" stroke="currentColor" strokeWidth="1.7" />
      <path d={`M${dividerX} 4.8v14.4`} stroke="currentColor" strokeWidth="1.7" />
    </svg>
  )
}

function getPlainChangeDetails(content: string) {
  const marker = content.match(/(?:^|\n)(?:Changes made|In plain language):\s*\n/i)
  return marker ? content.slice((marker.index ?? 0) + marker[0].length).trim() : content.trim()
}

type Props = {
  websites: ConnectedWebsite[]
  selectedWebsite: ConnectedWebsite
  sidebarExpanded: boolean
  onSelectWebsite: (id: string) => void
  onBack: () => void
  onApplyEdit: (
    websiteId: string,
    nextOverrides: WebsitePreviewOverrides,
    instruction: string,
    summary: string,
    skipActivityAppend?: boolean,
    resetPreview?: boolean,
  ) => void
  onRefreshData: () => void
}

function hasGitHubRepository(website: ConnectedWebsite) {
  return website.sourceType === 'repository' || /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(website.repoOrSource)
}

function interpretPreviewOverrides(
  prompt: string,
  current: WebsitePreviewOverrides,
): {
  next?: WebsitePreviewOverrides
  reply: string
  targetFile?: string
  summary?: string
  status: 'applied' | 'clarification'
} {
  const q = prompt.toLowerCase()

  if (q.includes('dark blue') || (q.includes('hero') && (q.includes('blue') || q.includes('drama')))) {
    return {
      next: { ...current, heroBg: 'dark-blue' },
      reply:
        'Gave the hero a deep navy background and tuned the text contrast so the headline stays easy to read.',
      targetFile: 'src/styles/hero.css',
      summary: 'Changed hero background to dark blue (#14263F)',
      status: 'applied',
    }
  }

  if (q.includes('shorter') || q.includes('headline')) {
    return {
      next: { ...current, headline: 'Big ideas, made simple.' },
      reply:
        'Trimmed the headline to “Big ideas, made simple.” The page keeps its existing rhythm and supporting copy.',
      targetFile: 'src/pages/home.tsx',
      summary: 'Shortened hero headline copy',
      status: 'applied',
    }
  }

  if (q.includes('not sticky') || q.includes('stop sticking') || q.includes('un-stick')) {
    return { next: { ...current, stickyNav: false }, reply: 'The navigation will scroll with the page again.', targetFile: 'src/styles/navigation.css', summary: 'Turned off sticky navigation', status: 'applied' }
  }

  if (q.includes('sticky') || q.includes('stick around') || (q.includes('nav') && !q.includes('remove'))) {
    return {
      next: { ...current, stickyNav: true },
      reply:
        'Made the top navigation bar sticky (`position: sticky; top: 0`) so navigation links and primary CTA remain accessible while scrolling.',
      targetFile: 'app/globals.css',
      summary: 'Made navigation bar sticky',
      status: 'applied',
    }
  }

  if (q.includes('spacing') || q.includes('gap') || q.includes('card') || q.includes('breathing room')) {
    return {
      next: { ...current, cardGap: 'relaxed' },
      reply:
        'Added more breathing room between the feature cards on wide and mid-sized screens.',
      targetFile: 'app/globals.css',
      summary: 'Added breathing room between feature cards',
      status: 'applied',
    }
  }

  if (q.includes('violet') || q.includes('purple') || q.includes('button')) {
    return {
      next: { ...current, primaryBtnColor: 'violet' },
      reply:
        'Switched the main call-to-action to a brighter violet and left the quieter controls alone.',
      targetFile: 'src/styles/tokens.css',
      summary: 'Changed primary button colour to violet',
      status: 'applied',
    }
  }

  if ((q.includes('remove') || q.includes('break')) && q.includes('testimonial')) {
    return {
      next: { ...current, showTestimonials: false },
      reply:
        'Removed the testimonials section from the landing page layout. All other sections remain untouched.',
      targetFile: 'src/components/testimonial-section.tsx',
      summary: 'Removed testimonials section',
      status: 'applied',
    }
  }

  if (q.includes('restore') && q.includes('testimonial')) {
    return {
      next: { ...current, showTestimonials: true },
      reply: 'Restored the client testimonials section below the featured listings.',
      targetFile: 'src/components/testimonial-section.tsx',
      summary: 'Restored testimonials section',
      status: 'applied',
    }
  }

  return {
    reply:
      'I’m not sure which part you mean yet. Point me to a section or describe the vibe you want, and I’ll take another pass.',
    status: 'clarification',
  }
}

export function AIWorkspace({
  websites,
  selectedWebsite,
  sidebarExpanded,
  onSelectWebsite,
  onBack,
  onApplyEdit,
  onRefreshData,
}: Props) {
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop')
  const [chatLayout, setChatLayout] = useState<'normal' | 'collapsed'>('normal')
  const [chatWidthPct, setChatWidthPct] = useState(50)
  const [previewMode, setPreviewMode] = useState<'live' | 'sandbox' | 'changes'>('sandbox')
  const [iframeKey, setIframeKey] = useState(0)
  const [previewKind, setPreviewKind] = useState('')
  const [input, setInput] = useState('')
  const [isProcessing, setIsProcessing] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [showDeployModal, setShowDeployModal] = useState(false)
  const [deployState, setDeployState] = useState<'confirm' | 'deploying' | 'done' | 'error'>('confirm')
  const [deployError, setDeployError] = useState('')
  const [deployMessage, setDeployMessage] = useState('')
  const [messagesBySite, setMessagesBySite] = useState<Record<string, ChatMessage[]>>({})
  const [latestChangedFiles, setLatestChangedFiles] = useState<string[]>([])
  const [changeExplanation, setChangeExplanation] = useState('')
  const [selectedDiffFile, setSelectedDiffFile] = useState('')
  const [fileDraft, setFileDraft] = useState('')
  const [savedFileContent, setSavedFileContent] = useState('')
  const [isFileLoading, setIsFileLoading] = useState(false)
  const [isFileSaving, setIsFileSaving] = useState(false)
  const [fileError, setFileError] = useState('')
  const [fileNotice, setFileNotice] = useState('')
  const [sourceDownloadError, setSourceDownloadError] = useState('')
  const [workspaceHeaderPinned, setWorkspaceHeaderPinned] = useState(true)
  const [workspaceHeaderVisible, setWorkspaceHeaderVisible] = useState(true)
  const [githubSaveMode, setGithubSaveMode] = useState<'existing' | 'create'>(hasGitHubRepository(selectedWebsite) ? 'existing' : 'create')
  const [githubRepository, setGithubRepository] = useState(hasGitHubRepository(selectedWebsite) ? selectedWebsite.repoOrSource : '')
  const [newRepositoryName, setNewRepositoryName] = useState(selectedWebsite.name.toLowerCase().replace(/[^a-z0-9_.-]+/g, '-'))
  const [githubToken, setGithubToken] = useState('')
  const [githubPrivate, setGithubPrivate] = useState(true)
  const [savedRepositoryUrl, setSavedRepositoryUrl] = useState('')
  const msgCounter = useRef(0)
  const [copiedMessageId, setCopiedMessageId] = useState('')
  const [presetThemes, setPresetThemes] = useState<PresetTheme[]>([])
  const copyResetTimer = useRef<number | null>(null)
  const conversationRef = useRef<HTMLDivElement>(null)
  const [showScrollLatest, setShowScrollLatest] = useState(false)
  const headerHideTimer = useRef<number | null>(null)

  useEffect(() => () => {
    if (headerHideTimer.current !== null) window.clearTimeout(headerHideTimer.current)
  }, [])

  const revealWorkspaceHeader = () => {
    if (headerHideTimer.current !== null) window.clearTimeout(headerHideTimer.current)
    headerHideTimer.current = null
    setWorkspaceHeaderVisible(true)
  }

  const maybeHideWorkspaceHeader = () => {
    if (workspaceHeaderPinned) return
    if (headerHideTimer.current !== null) window.clearTimeout(headerHideTimer.current)
    headerHideTimer.current = window.setTimeout(() => setWorkspaceHeaderVisible(false), 420)
  }

  const toggleWorkspaceHeaderPin = () => {
    if (workspaceHeaderPinned) {
      if (headerHideTimer.current !== null) window.clearTimeout(headerHideTimer.current)
      headerHideTimer.current = null
      setWorkspaceHeaderPinned(false)
      setWorkspaceHeaderVisible(false)
      return
    }

    setWorkspaceHeaderPinned(true)
    revealWorkspaceHeader()
  }

  const pinWorkspaceHeaderOpen = () => {
    setWorkspaceHeaderPinned(true)
    revealWorkspaceHeader()
  }

  const nextId = (prefix: string) => {
    msgCounter.current += 1
    return `${prefix}-${msgCounter.current}`
  }

  useEffect(() => {
    if (!getStoredToken()) return
    setGithubSaveMode(hasGitHubRepository(selectedWebsite) ? 'existing' : 'create')
    setGithubRepository(hasGitHubRepository(selectedWebsite) ? selectedWebsite.repoOrSource : '')
    setNewRepositoryName(selectedWebsite.name.toLowerCase().replace(/[^a-z0-9_.-]+/g, '-'))
    setGithubToken('')
    let cancelled = false
    Promise.all([aiApi.chatHistory(selectedWebsite.id), aiApi.previewDiff(selectedWebsite.id)])
      .then(([history, diff]) => {
        if (cancelled) return
        const changedPaths = Array.from(diff.diff.matchAll(/^diff --git a\/(.+) b\/(.+)$/gm), (match) => match[1])
        setLatestChangedFiles(changedPaths)
        setSelectedDiffFile(changedPaths[0] ?? '')
        const lastApplied = [...history].reverse().find((message) => message.role === 'assistant' && message.status === 'applied')
        setChangeExplanation(lastApplied ? getPlainChangeDetails(lastApplied.content) : (changedPaths.length ? `${changedPaths.length} file${changedPaths.length === 1 ? '' : 's'} changed in the preview branch.` : ''))
        if (history.length === 0) return
        setMessagesBySite((prev) => ({
          ...prev,
          [selectedWebsite.id]: history.map((m) => ({
            id: m.id,
            role: m.role,
            content: m.content,
            timestamp: 'Saved',
            targetFile: m.target_file ?? undefined,
            status: m.status ?? undefined,
          })),
        }))
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [selectedWebsite.id])

  useEffect(() => {
    if (!selectedDiffFile || !getStoredToken()) {
      setFileDraft('')
      setSavedFileContent('')
      setFileError('')
      return
    }
    let cancelled = false
    setIsFileLoading(true)
    setFileError('')
    setFileNotice('')
    websitesApi.fileContent(selectedWebsite.id, selectedDiffFile)
      .then((file) => {
        if (cancelled) return
        setFileDraft(file.content)
        setSavedFileContent(file.content)
      })
      .catch((err) => {
        if (cancelled) return
        setFileDraft('')
        setSavedFileContent('')
        setFileError(err instanceof Error ? err.message : 'Could not open this file.')
      })
      .finally(() => { if (!cancelled) setIsFileLoading(false) })
    return () => { cancelled = true }
  }, [selectedWebsite.id, selectedDiffFile])

  const messages = messagesBySite[selectedWebsite.id] ?? [
    {
      id: 'welcome-msg',
      role: 'assistant',
      content: `Hey, I’m Morf. I’ve got ${selectedWebsite.name} open. Tell me what feels a little off, and we’ll tune it together.`,
      timestamp: 'Session ready',
    },
  ]

  // Preset themes come from the backend so there is one list for the app and the AI.
  useEffect(() => {
    if (!getStoredToken()) return
    let cancelled = false
    themesApi
      .list()
      .then((themes) => {
        if (!cancelled) setPresetThemes(themes)
      })
      .catch(() => {
        if (!cancelled) setPresetThemes([])
      })
    return () => {
      cancelled = true
    }
  }, [])

  const copyMessage = async (id: string, text: string) => {
    let copied = false
    try {
      await navigator.clipboard.writeText(text)
      copied = true
    } catch {
      // Older browsers and non-secure pages: fall back to a hidden text box.
      const box = document.createElement('textarea')
      box.value = text
      box.setAttribute('readonly', '')
      box.style.position = 'fixed'
      box.style.opacity = '0'
      document.body.appendChild(box)
      box.select()
      try {
        copied = document.execCommand('copy')
      } catch {
        copied = false
      }
      document.body.removeChild(box)
    }
    if (!copied) return
    setCopiedMessageId(id)
    if (copyResetTimer.current !== null) window.clearTimeout(copyResetTimer.current)
    copyResetTimer.current = window.setTimeout(() => setCopiedMessageId(''), 1600)
  }

  useEffect(() => () => {
    if (copyResetTimer.current !== null) window.clearTimeout(copyResetTimer.current)
  }, [])

  const copyButton = (msg: ChatMessage) => (
    <button
      type="button"
      className="morf-copy-message"
      onClick={() => copyMessage(msg.id, msg.content)}
      aria-label={msg.role === 'user' ? 'Copy your prompt' : 'Copy this response'}
      title="Copy"
    >
      {copiedMessageId === msg.id ? <Check size={13} /> : <Copy size={13} />}
      <span>{copiedMessageId === msg.id ? 'Copied' : 'Copy'}</span>
    </button>
  )

  // Show the arrow when the chat is scrolled up away from the newest message.
  const updateScrollLatest = () => {
    const el = conversationRef.current
    if (!el) return
    setShowScrollLatest(el.scrollHeight - el.scrollTop - el.clientHeight > 80)
  }

  const scrollToLatest = () => {
    const el = conversationRef.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }

  // New messages or the "looking through the files" line make the chat taller without a scroll event.
  useEffect(() => {
    const frame = window.requestAnimationFrame(updateScrollLatest)
    return () => window.cancelAnimationFrame(frame)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, isProcessing])

  const submitPrompt = async (text: string, themeId?: string) => {
    const trimmed = text.trim()
    if (!trimmed || isProcessing) return

    const userMsg: ChatMessage = {
      id: nextId('u'),
      role: 'user',
      content: trimmed,
      timestamp: 'Just now',
    }

    setMessagesBySite((prev) => ({
      ...prev,
      [selectedWebsite.id]: [...(prev[selectedWebsite.id] ?? messages), userMsg],
    }))
    setInput('')
    setIsProcessing(true)

    const hasBackend = Boolean(getStoredToken())
    const previewGuess = interpretPreviewOverrides(trimmed, selectedWebsite.overrides)

    if (hasBackend) {
      try {
        const res = await aiApi.submitEdit(selectedWebsite.id, trimmed, themeId)
        const aiMsg: ChatMessage = {
          id: res.assistant_message.id,
          role: 'assistant',
          content: res.assistant_message.content,
          timestamp: 'Just now',
          targetFile: res.assistant_message.target_file ?? undefined,
          status: res.assistant_message.status ?? undefined,
        }

        if (res.assistant_message.status === 'applied') {
          setLatestChangedFiles(res.changed_files)
          setChangeExplanation(getPlainChangeDetails(res.assistant_message.content))
          setSelectedDiffFile(res.changed_files[0] ?? '')
          setIframeKey((k) => k + 1)
          setPreviewMode(previewKind === 'static' || previewKind === '' ? 'sandbox' : 'changes')
          onApplyEdit(
            selectedWebsite.id,
            selectedWebsite.overrides,
            trimmed,
            res.changed_files.length
              ? `Updated ${res.changed_files.length} file${res.changed_files.length === 1 ? '' : 's'} in your preview branch.`
              : res.assistant_message.content,
            true,
          )
        }

        setMessagesBySite((prev) => ({
          ...prev,
          [selectedWebsite.id]: [...(prev[selectedWebsite.id] ?? []), aiMsg],
        }))
      } catch (err) {
        const errMsg: ChatMessage = {
          id: nextId('e'),
          role: 'assistant',
          content:
            err instanceof Error
              ? err.message
              : 'Could not reach the AI editing endpoint.',
          timestamp: 'Error',
          status: 'error',
        }
        setMessagesBySite((prev) => ({
          ...prev,
          [selectedWebsite.id]: [...(prev[selectedWebsite.id] ?? []), errMsg],
        }))
      } finally {
        setIsProcessing(false)
      }
      return
    }

    // Offline demo fallback
    setTimeout(() => {
      const aiMsg: ChatMessage = {
        id: nextId('a'),
        role: 'assistant',
        content: previewGuess.reply,
        timestamp: 'Just now',
        targetFile: undefined,
        status: previewGuess.status,
      }

      if (previewGuess.next && previewGuess.summary) {
        onApplyEdit(selectedWebsite.id, previewGuess.next, trimmed, previewGuess.summary)
      }

      setMessagesBySite((prev) => ({
        ...prev,
        [selectedWebsite.id]: [...(prev[selectedWebsite.id] ?? []), aiMsg],
      }))
      setIsProcessing(false)
    }, 550)
  }

  const handleRefreshPreview = () => {
    setIsRefreshing(true)
    setIframeKey((k) => k + 1)
    setTimeout(() => setIsRefreshing(false), 450)
  }

  const handleResetPreview = async () => {
    if (getStoredToken()) {
      try {
        await aiApi.resetPreview(selectedWebsite.id)
      } catch {
        setMessagesBySite((prev) => ({
          ...prev,
          [selectedWebsite.id]: [...(prev[selectedWebsite.id] ?? messages), {
            id: nextId('e'), role: 'assistant', content: 'I couldn’t reset the preview. Your current files are still there, so nothing was cleared.', timestamp: 'Error', status: 'error',
          }],
        }))
        return
      }
    }
    onApplyEdit(
      selectedWebsite.id,
      { ...DEFAULT_OVERRIDES },
      'Reset preview to original baseline',
      'Restored the original prototype settings.',
      Boolean(getStoredToken()),
      true,
    )
    setLatestChangedFiles([])
    setChangeExplanation('')
    setSelectedDiffFile('')
    setIframeKey((k) => k + 1)
    setPreviewMode('sandbox')
  }

  const saveFileChanges = async () => {
    if (!selectedDiffFile || isFileSaving || isFileLoading) return
    if (fileDraft === savedFileContent) {
      setFileNotice('Nothing to save yet. Edit the file first.')
      return
    }
    setIsFileSaving(true)
    setFileError('')
    setFileNotice('')
    try {
      await websitesApi.saveFileContent(selectedWebsite.id, selectedDiffFile, fileDraft)
      setSavedFileContent(fileDraft)
      setFileNotice('Saved to the preview branch. The live site is unchanged.')
      onRefreshData()
      aiApi.previewDiff(selectedWebsite.id).then((result) => {
        setLatestChangedFiles(Array.from(result.diff.matchAll(/^diff --git a\/(.+) b\/(.+)$/gm), (match) => match[1]))
      }).catch(() => {})
    } catch (err) {
      setFileNotice('')
      setFileError(err instanceof Error ? err.message : 'Could not save this file.')
    } finally {
      setIsFileSaving(false)
    }
  }

  const downloadSource = async () => {
    setSourceDownloadError('')
    try {
      const blob = await websitesApi.downloadSource(selectedWebsite.id)
      const objectUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = objectUrl
      link.download = `${selectedWebsite.name.trim().replace(/[^a-z0-9-_]+/gi, '-')}-source.zip`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
    } catch (err) {
      setSourceDownloadError(err instanceof Error ? err.message : 'Could not download project files.')
    }
  }

  const handleConfirmDeploy = async () => {
    setDeployState('deploying')
    setDeployError('')

    if (getStoredToken()) {
      try {
        const res = await deployApi.saveToGithub(selectedWebsite.id, {
          create_repository: githubSaveMode === 'create',
          repository: githubSaveMode === 'existing' ? githubRepository.trim() || undefined : undefined,
          new_repository_name: githubSaveMode === 'create' ? newRepositoryName.trim() : undefined,
          private: githubPrivate,
          token: githubToken.trim() || undefined,
        })
        setSavedRepositoryUrl(res.repository_url ?? '')
        if (res.repository_url) {
          setGithubRepository(res.repository_url.replace('https://github.com/', ''))
          setGithubSaveMode('existing')
        }
        setDeployMessage(res.message)
        if (res.status === 'preview_pushed') onRefreshData()
        setDeployState('done')
      } catch (err) {
        setDeployError(err instanceof Error ? err.message : 'Deployment failed.')
        setDeployState('error')
      }
      return
    }

    setTimeout(() => {
      setDeployMessage('This is a demo preview. No changes were pushed or published.')
      setDeployState('done')
    }, 800)
  }

  const previewWidth =
    viewport === 'mobile' ? '375px' : viewport === 'tablet' ? '768px' : '100%'
  const hasUnsavedFileChanges = fileDraft !== savedFileContent
  const previewFull = chatLayout === 'collapsed'
  const layoutButton = (
    <button
      type="button"
      className="btn btn-ghost btn-sm morf-layout-toggle"
      onClick={() => setChatLayout((current) => current === 'collapsed' ? 'normal' : 'collapsed')}
      aria-label={previewFull ? 'Show chat beside preview' : 'Expand preview to full width'}
      title={previewFull ? 'Show chat beside preview' : 'Expand preview to full width'}
      aria-pressed={previewFull}
    >
      <WorkspaceLayoutIcon chatWidthPct={chatWidthPct} previewFull={previewFull} />
    </button>
  )

  return (
    <div className={`morf-workspace ${sidebarExpanded ? 'has-expanded-sidebar' : ''} ${previewMode === 'changes' ? 'is-code-mode' : ''} ${workspaceHeaderPinned ? 'has-pinned-toolbar' : ''}`}>
      {/* Workspace Header */}
      <header className={`morf-workspace-header ${workspaceHeaderVisible ? '' : 'is-hidden'}`} onMouseEnter={revealWorkspaceHeader} onMouseLeave={maybeHideWorkspaceHeader}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
            <ArrowLeft size={15} />
            Dashboard
          </button>

          <div className="morf-workspace-header-divider" style={{ width: 1, height: 20, background: 'var(--border-subtle)' }} />

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="morf-brand-mark morf-brand-letter" style={{ width: 22, height: 22 }}>m</span>
            <select
              aria-label="Select connected website"
              className="morf-select"
              style={{ width: 'auto', padding: '5px 10px', fontWeight: 500 }}
              value={selectedWebsite.id}
              onChange={(e) => onSelectWebsite(e.target.value)}
            >
              {websites.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>

          {selectedWebsite.url ? (
            <a
              href={selectedWebsite.url}
              target="_blank"
              rel="noopener noreferrer"
              className="morf-mono"
              style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            >
              {selectedWebsite.url}
              <ExternalLink size={11} />
            </a>
          ) : <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>No live site connected</span>}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm morf-toolbar-arrow"
            onClick={toggleWorkspaceHeaderPin}
            aria-label={workspaceHeaderPinned ? 'Hide top toolbar' : 'Pin top toolbar open'}
            aria-pressed={workspaceHeaderPinned}
            title={workspaceHeaderPinned ? 'Hide top toolbar' : 'Pin top toolbar open'}
          >
            {workspaceHeaderPinned ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
          {getStoredToken() && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void downloadSource()}>
              <Download size={13} />
              Download code
            </button>
          )}
          {sourceDownloadError && <span role="alert" style={{ maxWidth: 180, color: '#fca5a5', fontSize: 10 }}>{sourceDownloadError}</span>}
          {selectedWebsite.unpublishedChanges > 0 ? (
            <span className="morf-badge morf-badge-warning">
              {selectedWebsite.unpublishedChanges} unpublished{' '}
              {selectedWebsite.unpublishedChanges === 1 ? 'change' : 'changes'}
            </span>
          ) : (
            <span className="morf-badge morf-badge-success">In sync with live</span>
          )}

          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              setDeployState('confirm')
              setDeployError('')
              setShowDeployModal(true)
            }}
          >
            <FolderGit2 size={14} />
            {getStoredToken() ? 'Save to GitHub' : 'Demo only'}
          </button>
        </div>
      </header>
      {!workspaceHeaderVisible && <button type="button" className="morf-toolbar-reveal" onClick={pinWorkspaceHeaderOpen} onMouseEnter={revealWorkspaceHeader} aria-label="Show and pin top toolbar" title="Show and pin top toolbar">
          <ChevronDown size={16} />
      </button>}

      {/* Split-Screen Body */}
      <div
        className={`morf-workspace-body ${chatLayout === 'collapsed' ? 'is-chat-collapsed' : ''} ${previewMode === 'changes' ? 'is-code-mode' : ''}`}
        style={{ '--morf-chat-width': `${chatWidthPct}%` } as CSSProperties}
      >
        {chatLayout !== 'collapsed' && <VerticalResizeHandle
          className="morf-chat-resize-handle"
          label="Resize chat and preview"
          position={chatWidthPct}
          min={35}
          max={sidebarExpanded ? 75 : 80}
          onResize={setChatWidthPct}
        />}
        {/* Left Panel: AI Chat */}
        <section className="morf-chat-panel" aria-label="AI editing chat">
          <div
            className="morf-chat-toolbar"
            style={{
              padding: '12px 16px',
              borderBottom: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="morf-assistant-mark" aria-hidden="true">m</span>
              <div className="morf-chat-title"><strong>Morf</strong><span>Let’s make this feel right.</span></div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              {previewMode !== 'changes' && <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={handleResetPreview}
                title="Restore the original preview"
              >
                <RotateCcw size={13} />
                Reset preview
              </button>}
            </div>
          </div>

          {/* Conversation History */}
          <div
            className="morf-conversation"
            aria-live="polite"
            ref={conversationRef}
            onScroll={updateScrollLatest}
          >
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`morf-message is-${msg.role} ${msg.status === 'error' ? 'has-error' : ''}`}
              >
                {msg.role === 'assistant' && <span className="morf-message-mark" aria-hidden="true">m</span>}
                <div className="morf-message-body"><p>{msg.content}</p>
                {msg.targetFile && (
                  <div className="morf-message-file">
                    <span className="morf-mono" style={{ color: 'var(--accent-hover)' }}>
                      {msg.targetFile}
                    </span>
                    <span>File updated</span>
                  </div>
                )}
                {msg.role === 'assistant' && copyButton(msg)}
                </div>
                {msg.role === 'user' && copyButton(msg)}
              </div>
            ))}

            {isProcessing && (
              <div className="morf-thinking">
                <span className="morf-thinking-dot" /> Looking through the files…
              </div>
            )}

            <div className="morf-scroll-latest-anchor">
              {showScrollLatest && (
                <button
                  type="button"
                  className="morf-scroll-latest"
                  onClick={scrollToLatest}
                  aria-label="Scroll to the latest message"
                  title="Scroll to the latest message"
                >
                  <ChevronDown size={16} />
                </button>
              )}
            </div>
          </div>

          {/* Preset themes */}
          {presetThemes.length > 0 && (
            <div className="morf-themes" role="group" aria-label="Apply a preset theme">
              <span className="morf-themes-label">Themes</span>
              {presetThemes.map((theme) => (
                <button
                  key={theme.id}
                  type="button"
                  className="morf-theme-chip"
                  onClick={() => submitPrompt(`Apply the ${theme.name} theme`, theme.id)}
                  disabled={isProcessing}
                  title={theme.tagline}
                >
                  <span className="morf-theme-swatch" aria-hidden="true">
                    <span style={{ background: theme.palette.background }} />
                    <span style={{ background: theme.palette.accent }} />
                    <span style={{ background: theme.palette.accent_alt }} />
                  </span>
                  {theme.name}
                </button>
              ))}
            </div>
          )}

          {/* Suggested Prompts */}
          <div className="morf-suggestions" aria-label="Try a suggestion">
            {['Give the hero more drama', 'Make the headline punchier', 'Add a little breathing room', 'Make the nav stick around'].map((prompt) => (
              <button
                key={prompt}
                type="button"
                className="btn btn-secondary btn-sm morf-suggestion-chip"
                onClick={() => submitPrompt(prompt)}
                disabled={isProcessing}
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Prompt Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              submitPrompt(input)
            }}
            className="morf-composer-wrap"
          >
            <input
              className="morf-input"
              placeholder="What should we tune up?"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={isProcessing}
              aria-label="Natural language editing instruction"
            />
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!input.trim() || isProcessing}
              aria-label="Send instruction"
            >
              <Send size={15} />
            </button>
          </form>
        </section>

        {/* Right Panel: Live Website Preview */}
        <section className="morf-preview-panel" aria-label="Website live preview">
          <div className="morf-preview-toolbar">
            {layoutButton}
            {previewMode === 'changes' ? (
              <div className="morf-code-toolbar-title">
                <span>Code changes</span>
                <div className="morf-pane-actions">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPreviewMode('sandbox')}>Back to preview</button>
                </div>
              </div>
            ) : <div className="morf-viewport-controls">
              <button
                type="button"
                className={`btn btn-sm ${viewport === 'desktop' ? 'btn-secondary' : 'btn-ghost'}`}
                onClick={() => setViewport('desktop')}
                aria-label="Desktop viewport"
                title="Desktop preview"
              >
                <Monitor size={14} />
                <span className="morf-viewport-label">Desktop</span>
              </button>
              <button
                type="button"
                className={`btn btn-sm ${viewport === 'tablet' ? 'btn-secondary' : 'btn-ghost'}`}
                onClick={() => setViewport('tablet')}
                aria-label="Tablet viewport"
                title="Tablet preview"
              >
                <Tablet size={14} />
                <span className="morf-viewport-label">Tablet</span>
              </button>
              <button
                type="button"
                className={`btn btn-sm ${viewport === 'mobile' ? 'btn-secondary' : 'btn-ghost'}`}
                onClick={() => setViewport('mobile')}
                aria-label="Mobile viewport"
                title="Mobile preview"
              >
                <Smartphone size={14} />
                <span className="morf-viewport-label">Mobile</span>
              </button>
            </div>}

            {previewMode !== 'changes' && <div className="morf-preview-actions">
              {selectedWebsite.url && <button
                type="button"
                className={`btn btn-sm ${previewMode === 'live' ? 'btn-secondary' : 'btn-ghost'}`}
                onClick={() => setPreviewMode('live')}
                title="Open the connected live website"
              >
                Live site
              </button>}
              <button
                type="button"
                className={`btn btn-sm ${previewMode === 'sandbox' ? 'btn-secondary' : 'btn-ghost'}`}
                onClick={() => setPreviewMode('sandbox')}
                title={getStoredToken() ? 'See your project files as a page' : 'Open the editable design preview'}
              >
                {getStoredToken() ? 'Preview' : 'Prototype'}
              </button>
              {getStoredToken() && (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => setPreviewMode('changes')}
                  title="Review and edit the actual repository files changed by Morf."
                >
                  Code changes
                </button>
              )}
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={handleRefreshPreview}
                aria-label="Refresh preview"
              >
                <RefreshCw
                  size={14}
                  style={isRefreshing ? { animation: 'spin 0.8s linear infinite' } : undefined}
                />
              </button>
            </div>}
          </div>

          <div className="morf-preview-stage">
            <div
              className={`morf-preview-frame ${previewMode === 'changes' ? 'is-code-diff' : ''}`}
              style={{
                width: previewWidth,
                maxWidth: '100%',
                height: previewMode === 'live' ? '100%' : 'auto',
                minHeight: previewMode === 'live' ? '560px' : undefined,
                opacity: isRefreshing ? 0.55 : 1,
                transition: 'width 0.2s ease, opacity 0.15s ease',
              }}
            >
              {previewMode === 'live' && selectedWebsite.url ? (
                <iframe
                  key={`${selectedWebsite.id}-${iframeKey}`}
                  src={selectedWebsite.url}
                  title={`${selectedWebsite.name} live preview`}
                  style={{
                    width: '100%',
                    height: '100%',
                    minHeight: '560px',
                    border: 'none',
                    display: 'block',
                    background: '#ffffff',
                  }}
                />
              ) : previewMode === 'live' ? (
                <div className="morf-preview-empty">
                  <span className="prototype-eyebrow">NO LIVE SITE YET</span>
                  <h2>Your project code is ready to edit.</h2>
                  <p>Add a live website URL when you deploy this project. A hosted preview will appear here after its hosting service is connected.</p>
                </div>
              ) : previewMode === 'sandbox' ? (
                getStoredToken() ? (
                  <RepoPreview
                    websiteId={selectedWebsite.id}
                    websiteName={selectedWebsite.name}
                    refreshKey={iframeKey}
                    onKind={setPreviewKind}
                  />
                ) : (
                  <WebsitePrototype website={selectedWebsite} viewport={viewport} />
                )
              ) : (
                <div className="morf-diff-view">
                  <div className="morf-diff-heading">
                    <h2>Code changes</h2>
                    <p>These are the files Morf changed. Select a file to review or edit it. Saving updates the preview branch; the live site stays unchanged.</p>
                  </div>
                  <section className="morf-change-explanation" aria-label="Plain language explanation">
                    <span className="morf-assistant-mark" aria-hidden="true">m</span>
                    <div>
                      <strong>Change summary</strong>
                      <p>{changeExplanation || 'No code changes yet. Ask Morf to update a file.'}</p>
                    </div>
                  </section>
                  <section className="morf-diff-sources" aria-label="Project sources">
                    <div className="morf-diff-label">Project links</div>
                    {selectedWebsite.repoOrSource && (
                      <div className="morf-diff-source-row">
                        <span>Repository</span>
                        {hasGitHubRepository(selectedWebsite) ? (
                          <a href={`https://github.com/${selectedWebsite.repoOrSource}`} target="_blank" rel="noopener noreferrer" title={selectedWebsite.repoOrSource}>{selectedWebsite.repoOrSource}</a>
                        ) : <strong title={selectedWebsite.repoOrSource}>{selectedWebsite.repoOrSource}</strong>}
                      </div>
                    )}
                    {selectedWebsite.url && <div className="morf-diff-source-row"><span>Live site</span><a href={selectedWebsite.url} target="_blank" rel="noopener noreferrer" title={selectedWebsite.url}>{selectedWebsite.url}</a></div>}
                  </section>
                  <div className="morf-diff-workbench">
                    <div className="morf-diff-file-list" aria-label="Changed files">
                      <div className="morf-diff-label">Files changed <span>{latestChangedFiles.length}</span></div>
                      {latestChangedFiles.map((file) => (
                        <button
                          key={file}
                          type="button"
                          className={selectedDiffFile === file ? 'is-selected' : ''}
                          onClick={() => { setSelectedDiffFile(file); setFileNotice(''); setFileError('') }}
                          disabled={hasUnsavedFileChanges}
                          title={hasUnsavedFileChanges ? 'Save or discard your draft before opening another file.' : undefined}
                        >
                          {file}
                        </button>
                      ))}
                      {latestChangedFiles.length === 0 && <p className="morf-empty-files">No files have changed yet.</p>}
                    </div>
                    <div className="morf-file-editor">
                      <div className="morf-file-editor-heading">
                        <div className="morf-file-name-block">
                          <span>File contents</span>
                          <strong className="morf-mono">{selectedDiffFile || 'Choose a file'}</strong>
                        </div>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={saveFileChanges}
                          disabled={!selectedDiffFile || isFileSaving || isFileLoading}
                          title={!selectedDiffFile ? 'Choose a file to enable saving.' : isFileLoading ? 'Wait for the file to finish loading.' : 'Save edits to the preview branch.'}
                        >
                          {isFileSaving ? 'Saving…' : 'Save changes'}
                        </button>
                      </div>
                      {isFileLoading ? <div className="morf-file-empty">Opening file…</div> : fileError ? <div className="morf-file-error" role="alert">{fileError}</div> : selectedDiffFile ? (
                        <textarea
                          className="morf-code-editor"
                          value={fileDraft}
                          onChange={(event) => { setFileDraft(event.target.value); setFileNotice(''); setFileError('') }}
                          spellCheck={false}
                          aria-label={`Edit ${selectedDiffFile}`}
                        />
                      ) : <div className="morf-file-empty">Choose a file from the list to review its current contents.</div>}
                      {hasUnsavedFileChanges && <div className="morf-unsaved-note">Unsaved changes. Save to update the preview branch.</div>}
                      {fileNotice && <div className="morf-file-notice" role="status">{fileNotice}</div>}
                      {selectedDiffFile && hasUnsavedFileChanges && <button type="button" className="morf-discard-draft" onClick={() => { setFileDraft(savedFileContent); setFileNotice(''); setFileError('') }}>Discard edits</button>}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Review and push modal */}
      {showDeployModal && (
        <div className="morf-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="deploy-title">
          <div className="morf-modal">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 16,
              }}
            >
              <h2 id="deploy-title" style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>
                Save code to GitHub
              </h2>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowDeployModal(false)}
                aria-label="Close deploy modal"
              >
                <X size={16} />
              </button>
            </div>

            {deployState === 'confirm' && (
              <>
                <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '0 0 14px' }}>
                  {getStoredToken() ? (
                    <>Save the current code for <strong style={{ color: 'var(--text-primary)' }}>{selectedWebsite.name}</strong> to a GitHub branch. The live website will not change until you deploy or merge it.</>
                  ) : (
                    <>Demo mode has <strong style={{ color: 'var(--text-primary)' }}>{selectedWebsite.unpublishedChanges} preview {selectedWebsite.unpublishedChanges === 1 ? 'change' : 'changes'}</strong> for <strong style={{ color: 'var(--text-primary)' }}>{selectedWebsite.name}</strong>. Nothing will be pushed or published.</>
                  )}
                </p>

                <div
                  style={{
                    padding: 12,
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-main)',
                    border: '1px solid var(--border-subtle)',
                    fontSize: 12,
                    color: 'var(--text-muted)',
                    marginBottom: 18,
                  }}
                >
                  <div>
                    Source: <span className="morf-mono">{selectedWebsite.repoOrSource}</span>
                  </div>
                  <div style={{ marginTop: 4 }}>
                    Current live site: <span className="morf-mono">{selectedWebsite.url || 'Not added yet'}</span>
                  </div>
                </div>

                {getStoredToken() && <div style={{ display: 'flex', flexDirection: 'column', gap: 11, marginBottom: 18 }}>
                  <div className="morf-field">
                    <label className="morf-label" htmlFor="github-save-mode">GitHub destination</label>
                    <select id="github-save-mode" className="morf-select" value={githubSaveMode} onChange={(event) => setGithubSaveMode(event.target.value as 'existing' | 'create')}>
                      <option value="existing">Update an existing repository</option>
                      <option value="create">Create a new repository</option>
                    </select>
                  </div>
                  {githubSaveMode === 'existing' ? <div className="morf-field">
                    <label className="morf-label" htmlFor="github-repository">Repository (owner/name)</label>
                    <input id="github-repository" className="morf-input morf-mono" placeholder="owner/project" value={githubRepository} onChange={(event) => setGithubRepository(event.target.value)} />
                  </div> : <>
                    <div className="morf-field">
                      <label className="morf-label" htmlFor="github-new-name">New repository name</label>
                      <input id="github-new-name" className="morf-input morf-mono" value={newRepositoryName} onChange={(event) => setNewRepositoryName(event.target.value)} />
                    </div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-secondary)', fontSize: 12 }}>
                      <input type="checkbox" checked={githubPrivate} onChange={(event) => setGithubPrivate(event.target.checked)} />
                      Keep the new repository private
                    </label>
                  </>}
                  <div className="morf-field">
                    <label className="morf-label" htmlFor="github-write-token">GitHub token {hasGitHubRepository(selectedWebsite) ? '(optional if already connected)' : ''}</label>
                    <input id="github-write-token" type="password" autoComplete="off" className="morf-input morf-mono" placeholder={hasGitHubRepository(selectedWebsite) ? 'Paste a token to connect or replace access' : 'Required to create a repository'} value={githubToken} onChange={(event) => setGithubToken(event.target.value)} />
                    <small style={{ color: 'var(--text-muted)', fontSize: 10 }}>
                      Morf stores a supplied token encrypted for future saves. A classic token needs <code>repo</code> for private repositories or <code>public_repo</code> for public ones. A fine-grained token needs <code>Repository creation: write</code> or <code>Administration: write</code>; pushing code also needs contents write access.{' '}
                      <a href="https://docs.github.com/en/rest/repos/repos#create-a-repository-for-the-authenticated-user" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--text-secondary)', textDecoration: 'underline' }}>GitHub permission details</a>.
                    </small>
                  </div>
                </div>}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setShowDeployModal(false)}
                  >
                    Keep Editing
                  </button>
                  <button type="button" className="btn btn-primary" onClick={handleConfirmDeploy}>
                    <FolderGit2 size={14} />
                    {getStoredToken() ? 'Save preview branch' : 'Close demo'}
                  </button>
                </div>
              </>
            )}

            {deployState === 'deploying' && (
              <div style={{ padding: '28px 12px', textAlign: 'center' }}>
                <Loader2
                  size={28}
                  color="var(--accent)"
                  style={{ animation: 'spin 1s linear infinite', marginBottom: 12 }}
                />
                <p style={{ margin: '0 0 4px', fontWeight: 500 }}>
                  Pushing the preview branch…
                </p>
                <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
                  GitHub is receiving your code on a preview branch. The live website stays as it is.
                </p>
              </div>
            )}

            {deployState === 'error' && (
              <div style={{ padding: '16px 8px' }}>
                <p style={{ color: '#fca5a5', fontSize: 13, margin: '0 0 16px' }}>{deployError}</p>
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setShowDeployModal(false)}
                  >
                    Close
                  </button>
                </div>
              </div>
            )}

            {deployState === 'done' && (
              <div style={{ padding: '20px 8px', textAlign: 'center' }}>
                <CheckCircle2 size={30} color="var(--success)" style={{ marginBottom: 10 }} />
                <p style={{ margin: '0 0 6px', fontWeight: 600 }}>{getStoredToken() ? 'Code saved to GitHub' : 'Demo preview only'}</p>
                <p style={{ margin: '0 0 18px', fontSize: 12.5, color: 'var(--text-muted)' }}>
                  {deployMessage}
                </p>
                <div className="morf-deploy-success-actions">
                  {savedRepositoryUrl && <a href={savedRepositoryUrl} target="_blank" rel="noopener noreferrer" className="btn btn-secondary">
                    <ExternalLink size={14} />
                    Open GitHub repository
                  </a>}
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setShowDeployModal(false)}
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
