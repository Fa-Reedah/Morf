import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Maximize2,
  Minimize2,
  Monitor,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Rocket,
  RotateCcw,
  Send,
  Smartphone,
  Tablet,
  X,
} from 'lucide-react'
import type { ChatMessage, ConnectedWebsite, WebsitePreviewOverrides } from '../data/morfData'
import { DEFAULT_OVERRIDES } from '../data/morfData'
import { aiApi, deployApi, getStoredToken, websitesApi } from '../lib/api'
import { WebsitePrototype } from './WebsitePrototype'

type Props = {
  websites: ConnectedWebsite[]
  selectedWebsite: ConnectedWebsite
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
  onSelectWebsite,
  onBack,
  onApplyEdit,
  onRefreshData,
}: Props) {
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop')
  const [chatLayout, setChatLayout] = useState<'normal' | 'expanded' | 'collapsed'>('normal')
  const [previewMode, setPreviewMode] = useState<'live' | 'sandbox' | 'changes'>('sandbox')
  const [iframeKey, setIframeKey] = useState(0)
  const [input, setInput] = useState('')
  const [isProcessing, setIsProcessing] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [showDeployModal, setShowDeployModal] = useState(false)
  const [deployState, setDeployState] = useState<'confirm' | 'deploying' | 'done' | 'error'>('confirm')
  const [deployError, setDeployError] = useState('')
  const [deployMessage, setDeployMessage] = useState('')
  const [messagesBySite, setMessagesBySite] = useState<Record<string, ChatMessage[]>>({})
  const [latestChangedFiles, setLatestChangedFiles] = useState<string[]>([])
  const [previewDiff, setPreviewDiff] = useState('')
  const [changeExplanation, setChangeExplanation] = useState('')
  const [selectedDiffFile, setSelectedDiffFile] = useState('')
  const [fileDraft, setFileDraft] = useState('')
  const [savedFileContent, setSavedFileContent] = useState('')
  const [isFileLoading, setIsFileLoading] = useState(false)
  const [isFileSaving, setIsFileSaving] = useState(false)
  const [fileError, setFileError] = useState('')
  const msgCounter = useRef(0)

  const nextId = (prefix: string) => {
    msgCounter.current += 1
    return `${prefix}-${msgCounter.current}`
  }

  useEffect(() => {
    if (!getStoredToken()) return
    let cancelled = false
    Promise.all([aiApi.chatHistory(selectedWebsite.id), aiApi.previewDiff(selectedWebsite.id)])
      .then(([history, diff]) => {
        if (cancelled) return
        setPreviewDiff(diff.diff)
        const changedPaths = Array.from(diff.diff.matchAll(/^diff --git a\/(.+) b\/(.+)$/gm), (match) => match[1])
        setLatestChangedFiles(changedPaths)
        setSelectedDiffFile(changedPaths[0] ?? '')
        const lastApplied = [...history].reverse().find((message) => message.role === 'assistant' && message.status === 'applied')
        setChangeExplanation(lastApplied?.content ?? (changedPaths.length ? `${changedPaths.length} file${changedPaths.length === 1 ? '' : 's'} differ from the saved preview baseline. Open a file below to inspect the current version.` : ''))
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

  const submitPrompt = async (text: string) => {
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
        const res = await aiApi.submitEdit(selectedWebsite.id, trimmed)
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
          setChangeExplanation(res.assistant_message.content)
          setSelectedDiffFile(res.changed_files[0] ?? '')
          setPreviewDiff('Loading current diff…')
          aiApi.previewDiff(selectedWebsite.id).then((result) => setPreviewDiff(result.diff)).catch(() => {})
          setPreviewMode('changes')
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
    setPreviewDiff('')
    setChangeExplanation('')
    setSelectedDiffFile('')
    setPreviewMode('sandbox')
  }

  const saveFileChanges = async () => {
    if (!selectedDiffFile || fileDraft === savedFileContent || isFileSaving) return
    setIsFileSaving(true)
    setFileError('')
    try {
      await websitesApi.saveFileContent(selectedWebsite.id, selectedDiffFile, fileDraft)
      setSavedFileContent(fileDraft)
      setChangeExplanation((current) => `${current}${current ? '\n\n' : ''}You also saved your manual edits to ${selectedDiffFile} on the preview branch. The live site is unchanged.`)
      onRefreshData()
      aiApi.previewDiff(selectedWebsite.id).then((result) => {
        setPreviewDiff(result.diff)
        setLatestChangedFiles(Array.from(result.diff.matchAll(/^diff --git a\/(.+) b\/(.+)$/gm), (match) => match[1]))
      }).catch(() => {})
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Could not save this file.')
    } finally {
      setIsFileSaving(false)
    }
  }

  const handleConfirmDeploy = async () => {
    setDeployState('deploying')
    setDeployError('')

    if (getStoredToken()) {
      try {
        const res = await deployApi.deploy(selectedWebsite.id, true)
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

  return (
    <div className="morf-workspace">
      {/* Workspace Header */}
      <header className="morf-workspace-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
            <ArrowLeft size={15} />
            Dashboard
          </button>

          <div style={{ width: 1, height: 20, background: 'var(--border-subtle)' }} />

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

          <a
            href={selectedWebsite.url}
            target="_blank"
            rel="noopener noreferrer"
            className="morf-mono"
            style={{
              color: 'var(--text-muted)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {selectedWebsite.url}
            <ExternalLink size={11} />
          </a>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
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
            disabled={selectedWebsite.unpublishedChanges === 0 || (Boolean(getStoredToken()) && selectedWebsite.provider !== 'GitHub')}
            title={getStoredToken() && selectedWebsite.provider !== 'GitHub' ? `Live deployment is not connected for ${selectedWebsite.provider}.` : undefined}
            onClick={() => {
              setDeployState('confirm')
              setDeployError('')
              setShowDeployModal(true)
            }}
          >
            <Rocket size={14} />
            {getStoredToken() ? (selectedWebsite.provider === 'GitHub' ? 'Push preview branch' : 'Deployment unavailable') : 'Demo only'}
          </button>
        </div>
      </header>

      {/* Split-Screen Body */}
      <div
        className={`morf-workspace-body ${
          chatLayout === 'expanded'
            ? 'is-chat-expanded'
            : chatLayout === 'collapsed'
              ? 'is-chat-collapsed'
              : ''
        }`}
      >
        {/* Left Panel: AI Chat */}
        <section className="morf-chat-panel" aria-label="AI editing chat">
          <div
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
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() =>
                  setChatLayout((prev) => (prev === 'expanded' ? 'normal' : 'expanded'))
                }
                title={chatLayout === 'expanded' ? 'Restore chat width' : 'Expand chat panel'}
                aria-label={chatLayout === 'expanded' ? 'Restore chat width' : 'Expand chat panel'}
              >
                {chatLayout === 'expanded' ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setChatLayout('collapsed')}
                title="Hide chat to expand preview"
                aria-label="Hide chat panel"
              >
                <PanelLeftClose size={13} />
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={handleResetPreview}
                title="Reset preview to baseline"
              >
                <RotateCcw size={13} />
                Reset
              </button>
            </div>
          </div>

          {/* Conversation History */}
          <div className="morf-conversation" aria-live="polite">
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
                </div>
              </div>
            ))}

            {isProcessing && (
              <div className="morf-thinking">
                <span className="morf-thinking-dot" /> Looking through the files…
              </div>
            )}
          </div>

          {/* Suggested Prompts */}
          <div className="morf-suggestions" aria-label="Try a suggestion">
            {['Give the hero more drama', 'Make the headline punchier', 'Add a little breathing room', 'Make the nav stick around'].map((prompt) => (
              <button
                key={prompt}
                type="button"
                className="btn btn-secondary btn-sm"
                className="morf-suggestion-chip"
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
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {chatLayout === 'collapsed' && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setChatLayout('normal')}
                  title="Show AI chat panel"
                >
                  <PanelLeftOpen size={14} />
                  Show Chat
                </button>
              )}
              <button
                type="button"
                className={`btn btn-sm ${viewport === 'desktop' ? 'btn-secondary' : 'btn-ghost'}`}
                onClick={() => setViewport('desktop')}
                aria-label="Desktop viewport"
              >
                <Monitor size={14} />
                Desktop
              </button>
              <button
                type="button"
                className={`btn btn-sm ${viewport === 'tablet' ? 'btn-secondary' : 'btn-ghost'}`}
                onClick={() => setViewport('tablet')}
                aria-label="Tablet viewport"
              >
                <Tablet size={14} />
                Tablet
              </button>
              <button
                type="button"
                className={`btn btn-sm ${viewport === 'mobile' ? 'btn-secondary' : 'btn-ghost'}`}
                onClick={() => setViewport('mobile')}
                aria-label="Mobile viewport"
              >
                <Smartphone size={14} />
                Mobile
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                className={`btn btn-sm ${previewMode === 'live' ? 'btn-secondary' : 'btn-ghost'}`}
                onClick={() => setPreviewMode('live')}
                title="Shows the currently connected live URL, not the edited preview branch."
              >
                Live site
              </button>
              <button
                type="button"
                className={`btn btn-sm ${previewMode === 'sandbox' ? 'btn-secondary' : 'btn-ghost'}`}
                onClick={() => setPreviewMode('sandbox')}
                title="A design sketch. It does not run the repository code."
              >
                Prototype
              </button>
              {getStoredToken() && (
                <button
                  type="button"
                  className={`btn btn-sm ${previewMode === 'changes' ? 'btn-secondary' : 'btn-ghost'}`}
                  onClick={() => setPreviewMode('changes')}
                  title="Review and edit the actual repository files changed by Morf."
                >
                  Code diff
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
            </div>
          </div>

          <div className="morf-preview-stage">
            <div
              className="morf-preview-frame"
              style={{
                width: previewWidth,
                maxWidth: '100%',
                height: previewMode === 'live' ? '100%' : 'auto',
                minHeight: previewMode === 'live' ? '560px' : undefined,
                opacity: isRefreshing ? 0.55 : 1,
                transition: 'width 0.2s ease, opacity 0.15s ease',
              }}
            >
              {previewMode === 'live' ? (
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
              ) : previewMode === 'sandbox' ? (
                <WebsitePrototype website={selectedWebsite} viewport={viewport} />
              ) : (
                <div className="morf-diff-view">
                  <div className="morf-diff-heading">
                    <span className="prototype-eyebrow">REAL REPOSITORY CHANGES</span>
                    <h2>What changed, in plain language.</h2>
                    <p>The explanation describes the edit. Choose a changed file below to review or make your own edits.</p>
                  </div>
                  <section className="morf-change-explanation" aria-label="Plain language explanation">
                    <span className="morf-assistant-mark" aria-hidden="true">m</span>
                    <p>{changeExplanation || 'No repository edits yet. Ask Morf for a change and I’ll explain what moved and why.'}</p>
                  </section>
                  <div className="morf-diff-workbench">
                    <div className="morf-diff-file-list" aria-label="Changed files">
                      <div className="morf-diff-label">CHANGED FILES <span>{latestChangedFiles.length}</span></div>
                      {latestChangedFiles.map((file) => (
                        <button
                          key={file}
                          type="button"
                          className={selectedDiffFile === file ? 'is-selected' : ''}
                          onClick={() => setSelectedDiffFile(file)}
                          disabled={hasUnsavedFileChanges}
                          title={hasUnsavedFileChanges ? 'Save or discard your draft before opening another file.' : undefined}
                        >
                          {file}
                        </button>
                      ))}
                      {latestChangedFiles.length === 0 && <p className="morf-empty-files">No changed files yet.</p>}
                    </div>
                    <div className="morf-file-editor">
                      <div className="morf-file-editor-heading">
                        <span className="morf-mono">{selectedDiffFile || 'Choose a changed file'}</span>
                        <button type="button" className="btn btn-primary btn-sm" onClick={saveFileChanges} disabled={!hasUnsavedFileChanges || isFileSaving || isFileLoading}>
                          {isFileSaving ? 'Saving…' : 'Save file'}
                        </button>
                      </div>
                      {isFileLoading ? <div className="morf-file-empty">Opening file…</div> : fileError ? <div className="morf-file-error" role="alert">{fileError}</div> : selectedDiffFile ? (
                        <textarea
                          className="morf-code-editor"
                          value={fileDraft}
                          onChange={(event) => setFileDraft(event.target.value)}
                          spellCheck={false}
                          aria-label={`Edit ${selectedDiffFile}`}
                        />
                      ) : <div className="morf-file-empty">Your file edits will appear here. Saving is optional; unsaved text stays in this editor.</div>}
                      {hasUnsavedFileChanges && <div className="morf-unsaved-note">Unsaved draft · Save file to add it to your preview branch.</div>}
                      {selectedDiffFile && hasUnsavedFileChanges && <button type="button" className="morf-discard-draft" onClick={() => setFileDraft(savedFileContent)}>Discard unsaved draft</button>}
                    </div>
                  </div>
                  <details className="morf-raw-diff">
                    <summary>Show raw diff</summary>
                    <pre>{previewDiff || 'No code changes yet.'}</pre>
                  </details>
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
                Review and push preview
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
                    <>You are about to push <strong style={{ color: 'var(--text-primary)' }}>{selectedWebsite.unpublishedChanges} preview {selectedWebsite.unpublishedChanges === 1 ? 'change' : 'changes'}</strong> for <strong style={{ color: 'var(--text-primary)' }}>{selectedWebsite.name}</strong> to the {selectedWebsite.provider} preview branch. This does not publish the live site.</>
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
                    Target URL: <span className="morf-mono">{selectedWebsite.url}</span>
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setShowDeployModal(false)}
                  >
                    Keep Editing
                  </button>
                  <button type="button" className="btn btn-primary" onClick={handleConfirmDeploy}>
                    <Rocket size={14} />
                    {getStoredToken() ? 'Push Preview Branch' : 'Done'}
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
                  GitHub is receiving the preview branch. The live site stays as it is.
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
                <p style={{ margin: '0 0 6px', fontWeight: 600 }}>{getStoredToken() ? 'Preview branch pushed' : 'Demo preview only'}</p>
                <p style={{ margin: '0 0 18px', fontSize: 12.5, color: 'var(--text-muted)' }}>
                  {deployMessage}
                </p>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setShowDeployModal(false)}
                >
                  Done
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
