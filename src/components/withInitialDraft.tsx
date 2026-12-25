import { useEffect, useState, type ComponentType } from 'react'
import { t, useLocale } from '../i18n'
import { useToast } from './toastContext'
import type { EditorLoadState } from '../monaco/types'
import { getLocalStorage, readExpiringStorageSnapshot } from '../utils/expiringStorage'
import { activeLargeDraftReference, clearLargeDraft, largeDraftKey, loadLargeDraft, parseLargeDraftReference, retireLargeDraft, type LargeDraft } from '../utils/largeDraft'

type EditorProps = { editorLoad?: EditorLoadState }
export type DraftProps<T> = EditorProps & { initialDraft: T; initialSnapshot: string | null; temporary: boolean }

// Only block editor creation when an asynchronous restore is necessary. An empty
// editor must never autosave over a draft that's still being read.
export function withInitialDraft<T>(key: string, normalize: (value: unknown) => T, Tool: ComponentType<DraftProps<T>>) {
  type State = { draft: T; serialized: string | null; temporary?: boolean } | { pending: LargeDraft } | { failed: true; reference?: string }

  function read(restoring = false): State {
    const snapshot = readExpiringStorageSnapshot<unknown>(key)
    // A browser that blocks storage entirely can still run the editor in memory.
    if (snapshot === undefined) {
      if (restoring || getLocalStorage()) return { failed: true }
      return { draft: normalize(undefined), serialized: null, temporary: true }
    }
    if (snapshot === null) {
      try {
        const reference = activeLargeDraftReference(key)
        if (reference !== null) {
          const pending = parseLargeDraftReference(reference)
          if (!pending) return { failed: true, reference }
          if (pending.expiresAt > Date.now()) return { pending }
          retireLargeDraft(key, reference)
        }
      } catch {
        return { failed: true }
      }
    }
    return { draft: normalize(snapshot?.value), serialized: snapshot?.serialized ?? null }
  }

  return function DraftTool(props: EditorProps) {
    useLocale()
    const { showToast } = useToast()
    const [state, setState] = useState(() => read())
    const [clearing, setClearing] = useState(false)
    useEffect(() => {
      if (!('pending' in state)) return
      let active = true
      const { pending } = state
      void loadLargeDraft(key, pending).then((value) => {
        if (!active) return
        const latest = read(true)
        setState('pending' in latest && latest.pending.serialized === pending.serialized
          ? { draft: normalize(value), serialized: pending.serialized } : latest)
      }).catch(() => {
        if (!active) return
        const latest = read(true)
        setState('pending' in latest && latest.pending.serialized === pending.serialized
          ? { failed: true, reference: pending.serialized } : latest)
      })
      return () => { active = false }
    }, [state])

    if ('draft' in state) return <Tool {...props} initialDraft={state.draft} initialSnapshot={state.serialized} temporary={!!state.temporary} />
    if ('pending' in state) return <div className="tool-route-loading" role="status">{t('正在恢复草稿')}</div>
    return <div className="tool-load-error" role="alert">
      <span>{t('无法读取已保存的草稿，请重试。')}</span>
      <button className="btn-small" type="button" disabled={clearing} onClick={() => setState(read(true))}>{t('重试')}</button>
      <button className="btn-small" type="button" disabled={clearing} onClick={() => {
        setState({ draft: normalize(undefined), serialized: null, temporary: true })
      }}>{t('临时使用，不保存')}</button>
      {state.reference !== undefined && <button className="btn-small" type="button" disabled={clearing} onClick={async () => {
        if (!window.confirm(t('清除后将无法恢复这份草稿。确定清除吗？'))) return
        try {
          // Another tab may have recovered the draft while the error was visible.
          if (window.localStorage.getItem(largeDraftKey(key)) === state.reference) {
            const deletion = clearLargeDraft(key, state.reference)
            if (deletion) {
              setClearing(true)
              await deletion
            }
          }
        } catch {
          showToast(t('草稿清除失败，请重试'), 'error')
          return
        } finally {
          setClearing(false)
        }
        setState(read(true))
      }}>{t('清除已保存草稿')}</button>}
    </div>
  }
}
