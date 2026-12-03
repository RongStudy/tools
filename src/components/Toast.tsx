import { useState, useEffect, useCallback, useMemo, useRef, type ReactNode } from 'react'
import { t, useLocale } from '../i18n'
import { ToastContext, type ToastType } from './toastContext'
import './Toast.css'

/** Toast 项 */
interface ToastItem {
  id: number
  message: string
  type: ToastType
}

/** 全局自增 ID */
let toastId = 0

const TOAST_DURATION_MS = 5000
const toastIcons: Record<ToastType, string> = { success: '✓', error: '!', info: 'ℹ' }

/**
 * Toast Provider 组件
 * 包裹在应用顶层，提供 toast 通知功能
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])

  const showToast = useCallback((message: string, type: ToastType = 'success') => {
    const id = ++toastId
    setToasts(prev => [...prev, { id, message, type }])
  }, [])

  const removeToast = useCallback((id: number) => {
    setToasts(prev => prev.filter(t => t.id !== id))
  }, [])
  const context = useMemo(() => ({ showToast }), [showToast])

  return (
    <ToastContext.Provider value={context}>
      {children}
      <div className="toast-announcements" aria-live="polite" aria-relevant="additions">
        {toasts.map(({ id, message }) => <div key={id}>{message}</div>)}
      </div>
      <div className="toast-container">
        {[...toasts].reverse().map(toast => (
          <ToastMessage
            key={toast.id}
            toast={toast}
            onClose={removeToast}
          />
        ))}
      </div>
    </ToastContext.Provider>
  )
}

/**
 * 单个 Toast 消息组件
 */
function ToastMessage({ toast, onClose }: { toast: ToastItem; onClose: (id: number) => void }) {
  useLocale()
  const { id, type, message } = toast
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const previousFocus = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (type === 'error' || hovered || focused) return
    const timer = setTimeout(() => onClose(id), TOAST_DURATION_MS)
    return () => clearTimeout(timer)
  }, [focused, hovered, id, onClose, type])

  return (
    <div className={`toast toast-${type}`} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
      <span className="toast-icon" aria-hidden="true">{toastIcons[type]}</span>
      <span className="toast-message" aria-hidden="true">{message}</span>
      <button
        type="button"
        className="btn-small toast-dismiss"
        aria-label={t("关闭通知：{message}", { message })}
        onFocus={(event) => {
          previousFocus.current = event.relatedTarget instanceof HTMLElement ? event.relatedTarget : null
          setFocused(true)
        }}
        onBlur={() => setFocused(false)}
        onClick={(event) => {
          if (document.activeElement === event.currentTarget && previousFocus.current?.isConnected) {
            previousFocus.current.focus()
          }
          onClose(id)
        }}
      >
        <span aria-hidden="true">×</span>
      </button>
    </div>
  )
}
