import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Layers,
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
  Sparkles,
  Tablet,
  X,
} from 'lucide-react'
import type { ChatMessage, ConnectedWebsite, WebsitePreviewOverrides } from '../data/morfData'
import { DEFAULT_OVERRIDES, SUGGESTED_PROMPTS } from '../data/morfData'
import { aiApi, deployApi, getStoredToken } from '../lib/api'
import { NestwellPreview } from './NestwellPreview'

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
  ) => void
  onDeployWebsite: (websiteId: string, skipActivityAppend?: boolean) => void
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

  if (q.includes('dark blue') || (q.includes('hero') && q.includes('blue'))) {
    return {
      next: { ...current, heroBg: 'dark-blue' },
      reply:
        'Updated the hero section background to deep navy (#14263F) and adjusted foreground text contrast for readability while preserving the search bar layout.',
      targetFile: 'app/globals.css',
      summary: 'Changed hero background to dark blue (#14263F)',
      status: 'applied',
    }
  }

  if (q.includes('shorter') || q.includes('headline')) {
    return {
      next: { ...current, headline: 'Find a home you love.' },
      reply:
        'Replaced the hero headline with a shorter version ("Find a home you love.") while keeping the existing typography scale and subheading.',
      targetFile: 'components/nestwell-home.tsx',
      summary: 'Shortened hero headline copy',
      status: 'applied',
    }
  }

  if (q.includes('sticky') || (q.includes('nav') && !q.includes('remove'))) {
    return {
      next: { ...current, stickyNav: true },
      reply:
        'Made the top navigation bar sticky (`position: sticky; top: 0`) so navigation links and primary CTA remain accessible while scrolling.',
      targetFile: 'app/globals.css',
      summary: 'Made navigation bar sticky',
      status: 'applied',
    }
  }

  if (q.includes('spacing') || q.includes('gap') || q.includes('card')) {
    return {
      next: { ...current, cardGap: 'relaxed' },
      reply:
        'Increased the grid gap between listing cards from 14px to 26px across desktop and tablet breakpoints.',
      targetFile: 'app/globals.css',
      summary: 'Increased spacing between listing cards',
      status: 'applied',
    }
  }

  if (q.includes('violet') || q.includes('purple') || q.includes('button')) {
    return {
      next: { ...current, primaryBtnColor: 'violet' },
      reply:
        'Updated primary action buttons and active filter pills to electric violet (#8B5CF6) while keeping secondary surfaces unchanged.',
      targetFile: 'app/globals.css',
      summary: 'Changed primary button colour to violet (#8B5CF6)',
      status: 'applied',
    }
  }

  if (q.includes('remove') && q.includes('testimonial')) {
    return {
      next: { ...current, showTestimonials: false },
      reply:
        'Removed the testimonials section from the landing page layout. All other sections remain untouched.',
      targetFile: 'components/nestwell-home.tsx',
      summary: 'Removed testimonials section',
      status: 'applied',
    }
  }

  if (q.includes('restore') && q.includes('testimonial')) {
    return {
      next: { ...current, showTestimonials: true },
      reply: 'Restored the client testimonials section below the featured listings.',
      targetFile: 'components/nestwell-home.tsx',
      summary: 'Restored testimonials section',
      status: 'applied',
    }
  }

  return {
    reply:
      'That instruction is slightly ambiguous. Specify which section or style you want to update (for example: hero background, headline copy, sticky navigation, card spacing, or primary button colour) so unrelated sections are preserved.',
    status: 'clarification',
  }
}

export function AIWorkspace({
  websites,
  selectedWebsite,
  onSelectWebsite,
  onBack,
  onApplyEdit,
  onDeployWebsite,
}: Props) {
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop')
  const [chatLayout, setChatLayout] = useState<'normal' | 'expanded' | 'collapsed'>('normal')
  const [previewMode, setPreviewMode] = useState<'live' | 'sandbox'>('live')
  const [iframeKey, setIframeKey] = useState(0)
  const [input, setInput] = useState('')
  const [isProcessing, setIsProcessing] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [showDeployModal, setShowDeployModal] = useState(false)
  const [deployState, setDeployState] = useState<'confirm' | 'deploying' | 'done' | 'error'>('confirm')
  const [deployError, setDeployError] = useState('')
  const [deployMessage, setDeployMessage] = useState('')
  const [messagesBySite, setMessagesBySite] = useState<Record<string, ChatMessage[]>>({})
  const msgCounter = useRef(0)

  const nextId = (prefix: string) => {
    msgCounter.current += 1
    return `${prefix}-${msgCounter.current}`
  }

  useEffect(() => {
    if (!getStoredToken()) return
    let cancelled = false
    aiApi
      .chatHistory(selectedWebsite.id)
      .then((history) => {
        if (cancelled || history.length === 0) return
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
      .catch(() => {
        // Keep default welcome message if history fetch fails
      })
    return () => {
      cancelled = true
    }
  }, [selectedWebsite.id])

  const messages = messagesBySite[selectedWebsite.id] ?? [
    {
      id: 'welcome-msg',
      role: 'assistant',
      content: `Connected to ${selectedWebsite.name} (${selectedWebsite.repoOrSource}). Describe a visual or content change below to preview it before deploying.`,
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

    const previewGuess = interpretPreviewOverrides(trimmed, selectedWebsite.overrides)

    if (getStoredToken()) {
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
          onApplyEdit(
            selectedWebsite.id,
            previewGuess.next ?? selectedWebsite.overrides,
            trimmed,
            res.assistant_message.content,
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
        targetFile: previewGuess.targetFile,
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
        // Ignore reset error
      }
    }
    onApplyEdit(
      selectedWebsite.id,
      { ...DEFAULT_OVERRIDES },
      'Reset preview to original baseline',
      'Restored original website styles and copy',
      Boolean(getStoredToken()),
    )
  }

  const handleConfirmDeploy = async () => {
    setDeployState('deploying')
    setDeployError('')

    if (getStoredToken()) {
      try {
        const res = await deployApi.deploy(selectedWebsite.id, true)
        setDeployMessage(res.message)
        onDeployWebsite(selectedWebsite.id, true)
        setDeployState('done')
      } catch (err) {
        setDeployError(err instanceof Error ? err.message : 'Deployment failed.')
        setDeployState('error')
      }
      return
    }

    setTimeout(() => {
      setDeployMessage(`${selectedWebsite.name} is marked as published in this demo session.`)
      onDeployWebsite(selectedWebsite.id)
      setDeployState('done')
    }, 800)
  }

  const previewWidth =
    viewport === 'mobile' ? '375px' : viewport === 'tablet' ? '768px' : '100%'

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
            <span className="morf-brand-mark" style={{ width: 22, height: 22 }}>
              <Layers size={13} />
            </span>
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
            disabled={selectedWebsite.unpublishedChanges === 0}
            onClick={() => {
              setDeployState('confirm')
              setDeployError('')
              setShowDeployModal(true)
            }}
          >
            <Rocket size={14} />
            Review &amp; Deploy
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
              <Sparkles size={15} color="var(--accent)" />
              <span style={{ fontSize: 13, fontWeight: 600 }}>AI Editor</span>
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
          <div
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: 16,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            {messages.map((msg) => (
              <div
                key={msg.id}
                style={{
                  alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start',
                  maxWidth: '92%',
                  padding: '10px 13px',
                  borderRadius: 'var(--radius-md)',
                  background:
                    msg.status === 'error'
                      ? 'var(--error-bg)'
                      : msg.role === 'user'
                        ? 'var(--accent-subtle)'
                        : 'var(--bg-surface)',
                  border:
                    msg.status === 'error'
                      ? '1px solid rgba(239, 68, 68, 0.35)'
                      : msg.role === 'user'
                        ? '1px solid var(--accent-border)'
                        : '1px solid var(--border-subtle)',
                  fontSize: 13,
                  lineHeight: 1.5,
                }}
              >
                <p style={{ margin: 0, color: 'var(--text-primary)' }}>{msg.content}</p>
                {msg.targetFile && (
                  <div
                    style={{
                      marginTop: 8,
                      paddingTop: 6,
                      borderTop: '1px solid var(--border-subtle)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <span className="morf-mono" style={{ color: 'var(--accent-hover)' }}>
                      {msg.targetFile}
                    </span>
                    <span style={{ fontSize: 11, color: 'var(--success)' }}>Preview updated</span>
                  </div>
                )}
              </div>
            ))}

            {isProcessing && (
              <div
                style={{
                  alignSelf: 'flex-start',
                  padding: '10px 13px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 12.5,
                  color: 'var(--text-secondary)',
                }}
              >
                <Loader2 size={14} color="var(--accent)" style={{ animation: 'spin 1s linear infinite' }} />
                Inspecting components &amp; applying change...
              </div>
            )}
          </div>

          {/* Suggested Prompts */}
          <div
            style={{
              padding: '10px 16px',
              borderTop: '1px solid var(--border-subtle)',
              display: 'flex',
              flexWrap: 'wrap',
              gap: 6,
            }}
          >
            {SUGGESTED_PROMPTS.slice(0, 4).map((prompt) => (
              <button
                key={prompt}
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ fontSize: 11.5, padding: '4px 9px' }}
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
            style={{
              padding: 14,
              borderTop: '1px solid var(--border-subtle)',
              display: 'flex',
              gap: 8,
            }}
          >
            <input
              className="morf-input"
              placeholder="Describe the change you want..."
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
              >
                Live URL
              </button>
              <button
                type="button"
                className={`btn btn-sm ${previewMode === 'sandbox' ? 'btn-secondary' : 'btn-ghost'}`}
                onClick={() => setPreviewMode('sandbox')}
              >
                Sandbox
              </button>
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
              ) : (
                <NestwellPreview website={selectedWebsite} viewport={viewport} />
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Review & Deploy Modal */}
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
                Review &amp; Deploy Changes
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
                  You are about to publish{' '}
                  <strong style={{ color: 'var(--text-primary)' }}>
                    {selectedWebsite.unpublishedChanges} preview{' '}
                    {selectedWebsite.unpublishedChanges === 1 ? 'change' : 'changes'}
                  </strong>{' '}
                  for <strong style={{ color: 'var(--text-primary)' }}>{selectedWebsite.name}</strong>{' '}
                  via {selectedWebsite.provider}.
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
                    Confirm &amp; Deploy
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
                  Deploying via {selectedWebsite.provider}...
                </p>
                <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
                  Validating changes and updating deployment status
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
                <p style={{ margin: '0 0 6px', fontWeight: 600 }}>Deployment complete</p>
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
