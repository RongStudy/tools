import { useLayoutEffect, useId, useRef, type ReactNode } from 'react'
import { t, useLocale } from '../i18n'
import './SaveFileDialog.css'

type Props = {
  title: string
  description: string
  onCancel: () => void
  children: ReactNode
  busy: boolean
}

export default function WorkspaceConfirm({ title, description, onCancel, children, busy }: Props) {
  useLocale()
  const dialog = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const descriptionId = useId()
  useLayoutEffect(() => {
    const element = dialog.current!
    const previous = document.activeElement
    if (typeof element.showModal === 'function') element.showModal()
    else element.setAttribute('open', '')
    cancel.current?.focus()
    return () => {
      if (typeof element.close === 'function') element.close()
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus()
    }
  }, [])
  return (
    <dialog className="folder-workspace-confirm save-file-dialog" ref={dialog} aria-labelledby={titleId} aria-describedby={descriptionId}
      aria-modal="true" aria-busy={busy} onCancel={(event) => { event.preventDefault(); if (!busy) onCancel() }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          event.preventDefault()
          if (!busy) onCancel()
        }
      }}>
      <h2 id={titleId}>{title}</h2>
      <p id={descriptionId}>{description}</p>
      {children}
      <div className="save-file-actions">
        <button ref={cancel} type="button" className="btn btn-secondary" disabled={busy} onClick={onCancel}>{t('取消')}</button>
      </div>
    </dialog>
  )
}
