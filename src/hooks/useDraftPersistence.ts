import { t } from '../i18n'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useToast } from '../components/toastContext'
import { DRAFT_AUTOSAVE_DISABLED_EVENT, DRAFT_SETTINGS_KEY, getDraftSettings, readExpiringStorageSnapshot, removeExpiringStorage, rewriteExpiringStorageSnapshot, writeExpiringStorageSnapshot } from '../utils/expiringStorage'

export const readInitialDraft = <T,>(key: string, normalize: (value: unknown) => T) => {
  const snapshot = readExpiringStorageSnapshot<unknown>(key)
  return { draft: normalize(snapshot?.value), serialized: snapshot?.serialized ?? null }
}

type DraftSync = { initialSnapshot: string | null; restore: (value: unknown) => void; migrate?: (value: unknown) => unknown }

/** Debounce local edits and mirror saved drafts across browser tabs. */
export const useDraftPersistence = <T,>(key: string, value: T, revision: unknown = value, sync?: DraftSync) => {
  const { showToast } = useToast()
  const restoreDraft = sync?.restore
  const migrate = sync?.migrate
  const [remoteUpdates, setRemoteUpdates] = useState(0)
  const current = useRef({ value, showToast, revision, remoteUpdates, restore: restoreDraft, migrate })
  const lastSnapshot = useRef(sync?.initialSnapshot ?? null)
  const dirty = useRef(false)
  const failed = useRef(false)
  const skipSaveAtRevision = useRef<{ revision: unknown }>(undefined)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const flush = useRef(() => {})
  const cancelSave = useCallback(() => {
    clearTimeout(timer.current)
    dirty.current = false
    failed.current = false
    skipSaveAtRevision.current = { revision: current.current.revision }
  }, [])

  useLayoutEffect(() => {
    const previous = current.current
    current.current = { value, showToast, revision, remoteUpdates, restore: restoreDraft, migrate }
    if (previous.remoteUpdates !== remoteUpdates) {
      // Derived results for a restored draft should not write back over a newer save.
      skipSaveAtRevision.current = { revision }
      return
    }
    if (restoreDraft && Object.is(previous.value, value) && Object.is(previous.revision, revision)) return
    clearTimeout(timer.current)
    if (!getDraftSettings().enabled || (skipSaveAtRevision.current && Object.is(skipSaveAtRevision.current.revision, revision))) {
      cancelSave()
      return
    }
    skipSaveAtRevision.current = undefined
    dirty.current = true
    timer.current = setTimeout(() => flush.current(), 600)
  }, [key, value, showToast, revision, remoteUpdates, restoreDraft, migrate, cancelSave])

  useEffect(() => {
    const initial = readExpiringStorageSnapshot<unknown>(key)
    if (initial && initial.serialized === lastSnapshot.current && current.current.migrate) {
      lastSnapshot.current = rewriteExpiringStorageSnapshot(key, initial.serialized, current.current.migrate(initial.value)) ?? initial.serialized
    }
    flush.current = () => {
      clearTimeout(timer.current)
      if (!dirty.current) return
      if (!getDraftSettings().enabled) {
        cancelSave()
        return
      }
      const snapshot = writeExpiringStorageSnapshot(key, current.current.value)
      const saved = snapshot !== null
      if (saved) lastSnapshot.current = snapshot
      dirty.current = !saved
      if (!saved && !failed.current) {
        current.current.showToast(t("草稿保存失败，请导出文件或复制内容备份"), 'error')
      }
      failed.current = !saved
    }
    const syncDraft = (clearedInAnotherTab = false) => {
      const restore = current.current.restore
      if (!restore || !getDraftSettings().enabled) return
      const snapshot = readExpiringStorageSnapshot<unknown>(key)
      if (!snapshot) {
        if (clearedInAnotherTab) cancelSave()
        lastSnapshot.current = null
        return
      }
      if (dirty.current || snapshot.serialized === lastSnapshot.current) return

      lastSnapshot.current = current.current.migrate
        ? rewriteExpiringStorageSnapshot(key, snapshot.serialized, current.current.migrate(snapshot.value)) ?? snapshot.serialized
        : snapshot.serialized
      setRemoteUpdates((count) => count + 1)
      restore(snapshot.value)
    }
    const onReturn = () => syncDraft()
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flush.current()
      else syncDraft()
    }
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea !== window.localStorage) return
      if (event.key === DRAFT_SETTINGS_KEY && !getDraftSettings().enabled) {
        cancelSave()
      } else if (event.key === key || event.key === null) {
        if (current.current.restore) syncDraft(event.newValue === null)
        else if (event.newValue === null) cancelSave()
      }
    }
    window.addEventListener('pagehide', flush.current)
    window.addEventListener('focus', onReturn)
    window.addEventListener('pageshow', onReturn)
    window.addEventListener(DRAFT_AUTOSAVE_DISABLED_EVENT, cancelSave)
    window.addEventListener('storage', onStorage)
    document.addEventListener('visibilitychange', onVisibilityChange)
    syncDraft()
    return () => {
      window.removeEventListener('pagehide', flush.current)
      window.removeEventListener('focus', onReturn)
      window.removeEventListener('pageshow', onReturn)
      window.removeEventListener(DRAFT_AUTOSAVE_DISABLED_EVENT, cancelSave)
      window.removeEventListener('storage', onStorage)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      flush.current()
    }
  }, [key, cancelSave])

  return () => {
    if (!removeExpiringStorage(key)) {
      showToast(t('草稿清除失败，请重试'), 'error')
      return
    }
    lastSnapshot.current = null
    cancelSave()
    showToast(t('已清除本页保存的草稿'))
  }
}
