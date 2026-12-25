import { t } from '../i18n'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useToast } from '../components/toastContext'
import {
  DRAFT_AUTOSAVE_DISABLED_EVENT, DRAFT_SETTINGS_KEY, getDraftSettings, getLocalStorage,
  isExpiredSnapshot, readExpiringStorageSnapshot, removeExpiringStorage, rewriteExpiringStorageSnapshot,
  serializeSnapshot, type SnapshotVersion,
} from '../utils/expiringStorage'
import { clearLargeDraft, isCurrentLargeDraft, largeDraftKey, largeDraftReference, loadLargeDraft, retireLargeDraft, saveLargeDraft } from '../utils/largeDraft'

type DraftSync = { temporary?: boolean; initialSnapshot: string | null; restore: (value: unknown) => void; migrate?: (value: unknown) => unknown }

// Compare only the filtered, JSON-compatible draft. Opening a file changes editor
// state but leaves the persisted binding unchanged. Skip shared subtrees and text.
function sameDraft(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((item, i) => sameDraft(item, b[i]))
  if (Array.isArray(b)) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((key) =>
    Object.hasOwn(b, key) && sameDraft(Reflect.get(a, key), Reflect.get(b, key)))
}

/** Debounce local edits and mirror saved drafts across browser tabs. */
export const useDraftPersistence = <T,>(key: string, value: T, revision: unknown = value, sync?: DraftSync) => {
  const { showToast } = useToast()
  const temporary = sync?.temporary
  const restoreDraft = sync?.restore
  const migrate = sync?.migrate
  const [remoteUpdates, setRemoteUpdates] = useState(0)
  const current = useRef({ value, showToast, revision, remoteUpdates, restore: restoreDraft, migrate })
  const lastSnapshot = useRef<SnapshotVersion | null>(sync?.initialSnapshot
    ? { serialized: sync.initialSnapshot, expiresAt: 0 } : null)
  const pendingWrite = useRef<symbol>(undefined)
  const clearing = useRef<string | null>(undefined)
  const dirty = useRef(false)
  const paused = useRef(false)
  const failed = useRef(false)
  const skipSaveAtRevision = useRef<{ revision: unknown }>(undefined)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const flush = useRef(() => {})
  const beforeUnload = useCallback((event: BeforeUnloadEvent) => {
    flush.current()
    if (!dirty.current) return
    event.preventDefault()
    event.returnValue = true
  }, [])
  const cancelSave = useCallback(() => {
    clearTimeout(timer.current)
    window.removeEventListener('beforeunload', beforeUnload)
    pendingWrite.current = undefined
    dirty.current = false
    paused.current = false
    failed.current = false
    skipSaveAtRevision.current = { revision: current.current.revision }
  }, [beforeUnload])

  useLayoutEffect(() => {
    const previous = current.current
    current.current = { value, showToast, revision, remoteUpdates, restore: restoreDraft, migrate }
    if (previous.remoteUpdates !== remoteUpdates) {
      // Derived results for a restored draft should not write back over a newer save.
      skipSaveAtRevision.current = { revision }
      return
    }
    // A preview finishing after a restore or save is not a new edit.
    if (restoreDraft && Object.is(previous.revision, revision)) return
    if (restoreDraft && revision === value && sameDraft(previous.value, value)) return
    clearTimeout(timer.current)
    if (!temporary && (!getDraftSettings().enabled || (skipSaveAtRevision.current && Object.is(skipSaveAtRevision.current.revision, revision)))) {
      cancelSave()
      return
    }
    skipSaveAtRevision.current = undefined
    if (!dirty.current) window.addEventListener('beforeunload', beforeUnload)
    pendingWrite.current = undefined
    dirty.current = true
    paused.current = false
    if (!temporary) timer.current = setTimeout(() => flush.current(), 600)
  }, [key, temporary, value, showToast, revision, remoteUpdates, restoreDraft, migrate, cancelSave, beforeUnload])

  useEffect(() => {
    if (temporary) return () => window.removeEventListener('beforeunload', beforeUnload)
    let active = true
    let loading: string | undefined
    const remember = ({ serialized, expiresAt, value }: SnapshotVersion & { value: unknown }) => {
      const migrate = current.current.migrate
      const updated = migrate && rewriteExpiringStorageSnapshot(key, serialized, migrate(value))
      lastSnapshot.current = { serialized: updated ?? serialized, expiresAt }
    }
    const initial = readExpiringStorageSnapshot<unknown>(key, lastSnapshot.current)
    if (initial && initial.serialized === lastSnapshot.current?.serialized) remember(initial)
    const finishSave = (snapshot: SnapshotVersion | null) => {
      pendingWrite.current = undefined
      if (!active) return
      if (snapshot) {
        lastSnapshot.current = snapshot
        window.removeEventListener('beforeunload', beforeUnload)
      } else if (!failed.current) {
        current.current.showToast(t("草稿保存失败，请导出文件或复制内容备份"), 'error')
      }
      dirty.current = !snapshot
      failed.current = !snapshot
    }
    flush.current = () => {
      clearTimeout(timer.current)
      if (!dirty.current || paused.current || pendingWrite.current || clearing.current !== undefined) return
      if (!getDraftSettings().enabled) {
        cancelSave()
        return
      }
      try {
        const snapshot = serializeSnapshot(current.current.value)
        try {
          window.localStorage.setItem(key, snapshot.serialized)
        } catch (error) {
          if (!(error instanceof DOMException && error.name === 'QuotaExceededError') || !globalThis.indexedDB) throw error
          const token = Symbol()
          pendingWrite.current = token
          const isCurrent = () => pendingWrite.current === token
          void saveLargeDraft(key, snapshot, isCurrent).then(
            (saved) => { if (isCurrent()) finishSave(saved) },
            () => { if (isCurrent()) finishSave(null) },
          )
          return
        }
        retireLargeDraft(key)
        finishSave(snapshot)
      } catch {
        finishSave(null)
      }
    }
    const pauseAfterRemoval = (removal?: StorageEvent) => {
      if (!removal || !dirty.current || paused.current || isExpiredSnapshot(removal.oldValue)) return
      // Honor the deletion without allowing subsequent saves to replace this tab's edits.
      clearTimeout(timer.current)
      pendingWrite.current = undefined
      paused.current = true
      current.current.showToast(t('其他标签页已清除草稿。本页修改尚未保存，继续编辑可恢复自动保存。'), 'info')
    }
    const syncDraft = (removal?: StorageEvent) => {
      const restore = current.current.restore
      if (!restore || !getDraftSettings().enabled) return
      const snapshot = readExpiringStorageSnapshot<unknown>(key, lastSnapshot.current)
      if (snapshot === undefined) return
      if (snapshot) {
        // A replacement may already exist when the removal event arrives. A removal
        // of the other storage key is just a successful handoff between stores.
        if (removal?.key === key) pauseAfterRemoval(removal)
        if (dirty.current || snapshot.serialized === lastSnapshot.current?.serialized) return
        remember(snapshot)
        setRemoteUpdates((count) => count + 1)
        restore(snapshot.value)
        return
      }
      try {
        const large = largeDraftReference(key)
        if (!large || large.expiresAt <= Date.now()) {
          if (large) retireLargeDraft(key, large.serialized)
          pauseAfterRemoval(removal)
          lastSnapshot.current = null
          return
        }
        if (removal?.key === largeDraftKey(key)) pauseAfterRemoval(removal)
        if (dirty.current || clearing.current === large.serialized || loading === large.id || large.serialized === lastSnapshot.current?.serialized) return
        loading = large.id
        const canRestore = () => active && !dirty.current && clearing.current !== large.serialized && loading === large.id && getDraftSettings().enabled
        void loadLargeDraft(key, large).then((value) => {
          if (!canRestore() || !isCurrentLargeDraft(key, large) || large.expiresAt <= Date.now()) return
          lastSnapshot.current = large
          setRemoteUpdates((count) => count + 1)
          current.current.restore?.(value)
        }).catch(() => {
          if (canRestore() && isCurrentLargeDraft(key, large)) current.current.showToast(t('无法读取已保存的草稿，请重试。'), 'error')
        }).finally(() => {
          if (loading === large.id) loading = undefined
        })
      } catch {
        current.current.showToast(t('无法读取已保存的草稿，请重试。'), 'error')
      }
    }
    const onReturn = () => syncDraft()
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flush.current()
      else syncDraft()
    }
    const onStorage = (event: StorageEvent) => {
      if (!event.storageArea || event.storageArea !== getLocalStorage()) return
      if (event.key === DRAFT_SETTINGS_KEY && !getDraftSettings().enabled) {
        cancelSave()
      } else if (event.key === key || event.key === largeDraftKey(key) || event.key === null) {
        if (current.current.restore) syncDraft(event.newValue === null ? event : undefined)
        else if (event.newValue === null) pauseAfterRemoval(event)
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
      active = false
      window.removeEventListener('pagehide', flush.current)
      window.removeEventListener('focus', onReturn)
      window.removeEventListener('pageshow', onReturn)
      window.removeEventListener(DRAFT_AUTOSAVE_DISABLED_EVENT, cancelSave)
      window.removeEventListener('storage', onStorage)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      flush.current()
      window.removeEventListener('beforeunload', beforeUnload)
    }
  }, [key, temporary, cancelSave, beforeUnload])

  return () => {
    if (temporary || clearing.current !== undefined) return
    const failedClear = () => showToast(t('草稿清除失败，请重试'), 'error')
    const cleared = () => showToast(t('已清除本页保存的草稿'))
    const token = Symbol()
    const referenceKey = largeDraftKey(key)
    const finishClear = (success: boolean) => {
      clearing.current = undefined
      if (pendingWrite.current === token) {
        pendingWrite.current = undefined
        if (success) cancelSave()
        else paused.current = dirty.current
      } else if (dirty.current) {
        // Edits made after the click still need to be saved.
        flush.current()
      }
      if (success) cleared()
      else failedClear()
    }
    try {
      const storage = window.localStorage
      const reference = storage.getItem(referenceKey)
      const local = storage.getItem(key)
      clearing.current = reference
      pendingWrite.current = token
      const removeLocal = () => {
        if (local !== null && storage.getItem(key) === local && !removeExpiringStorage(key)) {
          throw new Error('Draft unavailable')
        }
        const last = lastSnapshot.current?.serialized
        if (last === local || last === reference) lastSnapshot.current = null
        finishClear(true)
      }
      const deletion = clearLargeDraft(key, reference)
      if (deletion) void deletion.then(removeLocal).catch(() => finishClear(false))
      else removeLocal()
    } catch {
      finishClear(false)
    }
  }
}
