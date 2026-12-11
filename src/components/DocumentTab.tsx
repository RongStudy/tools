import { t, useLocale } from '../i18n'
import { useEffect, useRef, useState } from 'react'
import './DocumentTab.css'

type DocumentTabProps = {
  name: string
  selected: boolean
  prefix: string
  onSelect: () => void
  onRename?: (name: string) => void
  path?: string
  dirty?: boolean
  detail?: string
  id?: string
  panelId?: string
  onClose?: () => void
  closeDisabled?: boolean
  fileActions?: { label: string; status?: string; disabled?: boolean; onClick: () => void }[]
}

export default function DocumentTab({ name, selected, prefix, onSelect, onRename, onClose, closeDisabled, path, dirty, detail, id, panelId, fileActions }: DocumentTabProps) {
  useLocale()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(name)
  const inputRef = useRef<HTMLInputElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const finishedRef = useRef(true)
  const restoreFocusRef = useRef(false)

  useEffect(() => {
    if (editing) inputRef.current?.select()
    else if (restoreFocusRef.current) {
      restoreFocusRef.current = false
      buttonRef.current?.focus()
    }
  }, [editing])

  const beginRename = () => {
    if (!onRename) return
    onSelect()
    setDraft(name)
    finishedRef.current = false
    setEditing(true)
  }

  const finishRename = (save: boolean, restoreFocus = false) => {
    if (finishedRef.current) return
    finishedRef.current = true
    restoreFocusRef.current = restoreFocus
    setEditing(false)
    if (save && draft.trim()) onRename?.(draft.trim())
  }

  const label = path ?? name
  const statuses = [...new Set(fileActions?.flatMap((action) => action.status ? [action.status] : []))]
  return (
    <div className={`${prefix}-tab document-tab${selected ? ' is-active' : ''}`}>
      <div className="document-tab-name">
        <button
          ref={buttonRef}
          type="button"
          id={id}
          role="tab"
          aria-controls={panelId}
          aria-selected={selected}
          aria-hidden={editing || undefined}
          tabIndex={editing || (panelId && !selected) ? -1 : 0}
          className={`${prefix}-tab-button document-tab-button${selected ? ' is-active' : ''}`}
          style={editing ? { visibility: 'hidden' } : undefined}
          title={onRename ? t("{value0} · 双击或按 F2 重命名", { value0: name }) : label}
          aria-label={dirty ? t("{value0}，未保存", { value0: label }) : path}
          aria-description={statuses.join(' · ') || undefined}
          onClick={onSelect}
          onDoubleClick={onRename ? beginRename : undefined}
          onKeyDown={(event) => {
            if (onRename && event.key === 'F2') { event.preventDefault(); beginRename() }
          }}
        >
          <span className="document-tab-label">{name}</span>
          {detail && <span className="document-tab-detail" aria-hidden="true">{detail}</span>}
          {dirty && <span className="document-tab-dirty" aria-hidden="true">●</span>}
          {statuses.length > 0 && <span className="document-tab-file-status" aria-hidden="true" title={statuses.join(' · ')}>{statuses.join(' · ')}</span>}
        </button>
        {editing && <input
          ref={inputRef}
          autoFocus
          className="document-tab-rename"
          aria-label={t("重命名 {value0}", { value0: name })}
          value={draft}
          maxLength={80}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => finishRename(true)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return
            if (event.key === 'Enter' || event.key === 'Escape') {
              event.preventDefault()
              event.stopPropagation()
              finishRename(event.key === 'Enter', true)
            }
          }}
        />}
      </div>
      {fileActions?.map((action, index) => <button key={index} type="button"
        className="document-tab-close document-tab-reload" aria-label={action.label}
        title={action.status ? `${action.label} · ${action.status}` : action.label}
        disabled={action.disabled} onClick={action.onClick}>↻</button>)}
      {onClose && <button
        type="button"
        className={`${prefix}-tab-close document-tab-close`}
        aria-label={t("关闭 {value0}", { value0: label })}
        title={t("关闭 {value0}", { value0: label })}
        disabled={closeDisabled}
        onClick={(event) => { event.currentTarget.focus(); onClose() }}
      >×</button>}
    </div>
  )
}
