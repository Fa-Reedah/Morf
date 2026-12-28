import { useEffect, useState } from 'react'
import { previewApi, type PreviewSession } from '../lib/api'

type RepoPreviewProps = {
  websiteId: string
  websiteName: string
  refreshKey: number
  onKind?: (kind: PreviewSession['kind'] | '') => void
}

// Shows the real files from the site's preview branch, served by the Morf backend.
export function RepoPreview({ websiteId, websiteName, refreshKey, onKind }: RepoPreviewProps) {
  const [session, setSession] = useState<PreviewSession | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    setSession(null)
    setError('')
    previewApi
      .session(websiteId)
      .then((result) => {
        if (cancelled) return
        setSession(result)
        onKind?.(result.kind)
      })
      .catch((err) => {
        if (cancelled) return
        setError(err instanceof Error ? err.message : 'Could not load the preview.')
        onKind?.('')
      })
    return () => {
      cancelled = true
    }
    // onKind is a state setter from the parent and does not need to retrigger loading.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [websiteId, refreshKey])

  if (error) {
    return (
      <div className="morf-preview-empty" role="alert">
        <span className="prototype-eyebrow">PREVIEW UNAVAILABLE</span>
        <h2>The preview could not load.</h2>
        <p>{error}</p>
      </div>
    )
  }

  if (!session) {
    return (
      <div className="morf-preview-empty" role="status">
        <p>Loading preview...</p>
      </div>
    )
  }

  if (!session.url) {
    return (
      <div className="morf-preview-empty">
        <span className="prototype-eyebrow">NO PAGE TO SHOW</span>
        <h2>This project cannot be shown as a page yet.</h2>
        <p>{session.message}</p>
      </div>
    )
  }

  return (
    <iframe
      key={`${websiteId}-${refreshKey}`}
      src={previewApi.absoluteUrl(session.url)}
      title={`${websiteName} preview`}
      sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
      style={{
        width: '100%',
        height: '100%',
        minHeight: '560px',
        border: 'none',
        display: 'block',
        background: '#ffffff',
      }}
    />
  )
}
