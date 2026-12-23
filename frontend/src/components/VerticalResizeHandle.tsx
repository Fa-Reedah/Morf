import { useState, type KeyboardEvent, type PointerEvent } from 'react'

type Props = {
  label: string
  position: number
  min: number
  max: number
  onResize: (position: number) => void
  onResizeEnd?: () => void
  className?: string
}

export function VerticalResizeHandle({ label, position, min, max, onResize, onResizeEnd, className = '' }: Props) {
  const [dragging, setDragging] = useState(false)
  const clamp = (value: number) => Math.min(max, Math.max(min, value))

  const updateFromPointer = (event: PointerEvent<HTMLButtonElement>) => {
    const parent = event.currentTarget.parentElement
    if (!parent) return
    const bounds = parent.getBoundingClientRect()
    if (bounds.width <= 0) return
    onResize(clamp(((event.clientX - bounds.left) / bounds.width) * 100))
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const amount = event.shiftKey ? 5 : 2
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      onResize(clamp(position - amount))
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      onResize(clamp(position + amount))
    } else if (event.key === 'Home') {
      event.preventDefault()
      onResize(min)
    } else if (event.key === 'End') {
      event.preventDefault()
      onResize(max)
    }
  }

  return (
    <button
      type="button"
      role="separator"
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Math.round(position)}
      title={`${label} · drag or use the arrow keys`}
      className={`morf-resize-handle ${dragging ? 'is-dragging' : ''} ${className}`}
      style={{ left: `${position}%` }}
      onPointerDown={(event) => {
        event.preventDefault()
        event.currentTarget.setPointerCapture(event.pointerId)
        setDragging(true)
        updateFromPointer(event)
      }}
      onPointerMove={(event) => {
        if (dragging) updateFromPointer(event)
      }}
      onPointerUp={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
        setDragging(false)
        onResizeEnd?.()
      }}
      onPointerCancel={() => { setDragging(false); onResizeEnd?.() }}
      onLostPointerCapture={() => setDragging(false)}
      onKeyDown={handleKeyDown}
    >
      <span aria-hidden="true" />
    </button>
  )
}
