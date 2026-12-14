import { t, useLocale } from '../i18n'
import {
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react'
import {
  DEFAULT_SPLIT_RATIO,
  MAX_SPLIT_RATIO,
  MIN_SPLIT_RATIO,
} from '../hooks/useSplitPane'
import './SplitPaneDivider.css'

const SPLIT_KEYBOARD_STEP = 2

type SplitPaneDividerProps = {
  containerRef: RefObject<HTMLElement | null>
  ratio: number
  onRatioChange: (ratio: number) => void
  label?: string
  minRatio?: number
  maxRatio?: number
  resetRatio?: number
}

const SplitPaneDivider = ({
  containerRef,
  ratio,
  onRatioChange,
  label = t("调整两侧宽度"),
  minRatio = MIN_SPLIT_RATIO,
  maxRatio = MAX_SPLIT_RATIO,
  resetRatio = DEFAULT_SPLIT_RATIO,
}: SplitPaneDividerProps) => {
  useLocale()
  const activePointerIdRef = useRef<number | null>(null)
  const [isDragging, setIsDragging] = useState(false)

  const updateRatio = (value: number) => onRatioChange(Math.max(minRatio, Math.min(maxRatio, value)))
  const updateRatioFromPointer = (clientX: number) => {
    const container = containerRef.current
    if (!container) return

    const bounds = container.getBoundingClientRect()
    if (bounds.width <= 0) return

    const nextRatio = ((clientX - bounds.left) / bounds.width) * 100
    updateRatio(nextRatio)
  }

  const startDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return

    activePointerIdRef.current = event.pointerId
    setIsDragging(true)
    event.currentTarget.setPointerCapture?.(event.pointerId)
    updateRatioFromPointer(event.clientX)
    event.preventDefault()
  }

  const moveDivider = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== event.pointerId) return

    updateRatioFromPointer(event.clientX)
    event.preventDefault()
  }

  const stopDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== event.pointerId) return

    activePointerIdRef.current = null
    setIsDragging(false)
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    let nextRatio = ratio

    if (event.key === 'ArrowLeft') nextRatio -= SPLIT_KEYBOARD_STEP
    else if (event.key === 'ArrowRight') nextRatio += SPLIT_KEYBOARD_STEP
    else if (event.key === 'Home') nextRatio = minRatio
    else if (event.key === 'End') nextRatio = maxRatio
    else return

    event.preventDefault()
    updateRatio(nextRatio)
  }

  return (
    <div
      className={`split-pane-divider${isDragging ? ' is-dragging' : ''}`}
      role="separator"
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={Math.round(minRatio)}
      aria-valuemax={Math.round(maxRatio)}
      aria-valuenow={Math.round(ratio)}
      tabIndex={0}
      title={t("拖动调整两侧宽度，双击重置")}
      onPointerDown={startDrag}
      onPointerMove={moveDivider}
      onPointerUp={stopDrag}
      onPointerCancel={stopDrag}
      onLostPointerCapture={stopDrag}
      onKeyDown={handleKeyDown}
      onDoubleClick={() => updateRatio(resetRatio)}
    >
      <span aria-hidden="true" />
    </div>
  )
}

export default SplitPaneDivider
