import { useEffect, useRef, useState } from 'react'
import { t } from '../i18n'
import { getDraftSettings } from '../utils/expiringStorage'
import { fileBytesMatch, localSourceStatus, localSourceStatusLabel, openLocalFile, readLocalFile, readLocalTextFile, supportsFileWriteback, type LoadedTextFile, type LocalFileHandle, type LocalSourceStatus, type OpenLocalFile } from '../utils/localFile'
import { readLocalHandle, storeLocalHandle } from '../utils/localFileHandles'
import { useToast } from '../components/toastContext'

type DiscardAction = 'close' | 'replace' | 'clear'
export type FileSource = { key: string; name: string; content: string; sourceId?: string }

export function useLocalFileSources(
  sources: FileSource[],
  limit: number,
  update: (source: FileSource, file: LoadedTextFile | OpenLocalFile, sourceId: string | undefined) => void,
  reportError: (error: unknown) => void,
  files: Record<string, OpenLocalFile>,
  options: { temporary?: boolean; validate?: (file: LoadedTextFile | OpenLocalFile) => boolean; activeKey: string; savingFile: OpenLocalFile | null },
) {
  const [statuses, setStatuses] = useState<Record<string, LocalSourceStatus | undefined>>({})
  const [confirmation, setConfirmation] = useState<FileSource>()
  const [discard, setDiscard] = useState<{ sources: FileSource[]; action: DiscardAction; confirm: () => void }>()
  const [busy, setBusy] = useState<string>()
  const { showToast } = useToast()
  const input = useRef<HTMLInputElement>(null)
  const pickerTarget = useRef<FileSource>(undefined)
  const operation = useRef<symbol>(undefined)
  const mounted = useRef(false)
  const baselines = useRef(new Map<string, string>())
  const handles = useRef(new Map<string, LocalFileHandle>())
  const checked = useRef(new Set<string>())
  const latest = useRef({ sources, update, reportError, files, options })
  latest.current = { sources, update, reportError, files, options }
  const legacyText = sources.some((source) => !source.sourceId && Boolean(source.content))

  useEffect(() => {
    if (legacyText) {
      showToast(t('旧文件草稿仅保留在当前页面，请下载或复制需要保留的内容。'), 'info')
    }
  }, [legacyText, showToast])

  const identity = (source: FileSource) => source.sourceId ?? source.key
  const isDirty = (source: FileSource) => source.content !== (
    files[source.key]?.content ?? baselines.current.get(identity(source)) ?? ''
  )
  const hasUnsavedContent = sources.some(isDirty)
  useEffect(() => {
    if (!hasUnsavedContent) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [hasUnsavedContent])
  const currentSource = (source: FileSource) => latest.current.sources.find((item) => (
    item.key === source.key && item.sourceId === source.sourceId && item.name === source.name
  ))
  const reportStatus = (source: FileSource, status?: LocalSourceStatus) => {
    if (!mounted.current || !currentSource(source)) return
    const id = identity(source)
    setStatuses((previous) => previous[id] === status ? previous : { ...previous, [id]: status })
  }
  const remember = (file: LoadedTextFile | OpenLocalFile) => {
    // The ID is also used on HTTP origins where crypto.randomUUID is unavailable.
    const sourceId = Array.from(crypto.getRandomValues(new Uint32Array(4)), (value) => value.toString(16).padStart(8, '0')).join('')
    baselines.current.set(sourceId, file.content)
    checked.current.add(sourceId)
    if ('handle' in file) {
      handles.current.set(sourceId, file.handle)
      if (!options.temporary && getDraftSettings().enabled) void storeLocalHandle(sourceId, file.handle)
    }
    return sourceId
  }

  const sourceKeys = JSON.stringify(sources.map(({ key, name, sourceId }) => [key, name, sourceId]))
  useEffect(() => {
    mounted.current = true
    let disposed = false
    let checking = false
    let pendingCheck = false
    const ids = new Set(latest.current.sources.map(identity))
    for (const id of handles.current.keys()) if (!ids.has(id)) handles.current.delete(id)
    for (const id of baselines.current.keys()) if (!ids.has(id)) baselines.current.delete(id)
    for (const id of checked.current) if (!ids.has(id)) checked.current.delete(id)
    setStatuses((previous) => Object.keys(previous).every((id) => ids.has(id))
      ? previous : Object.fromEntries(Object.entries(previous).filter(([id]) => ids.has(id))))
    const verify = async (source: FileSource) => {
      const id = identity(source)
      const original = latest.current.files[source.key]
      try {
        if (original) {
          const unchanged = await fileBytesMatch(await original.handle.getFile(), original)
          if (!disposed && latest.current.files[source.key] === original) reportStatus(source, unchanged ? undefined : 'changed')
          return
        }
        if (latest.current.options.temporary || !source.sourceId || checked.current.has(id)) return
        const handle = await readLocalHandle<LocalFileHandle>(source.sourceId)
        if (disposed || operation.current || !currentSource(source) || latest.current.files[source.key]) return
        if (!handle) { checked.current.add(id); reportStatus(source, 'reselect'); return }
        handles.current.set(id, handle)
        if (handle.queryPermission && await handle.queryPermission({ mode: 'read' }) !== 'granted') {
          if (!disposed) reportStatus(source, 'permission')
          return
        }
        const loaded = await readLocalFile(handle, limit)
        const current = currentSource(source)
        if (disposed || operation.current || !current || latest.current.files[source.key]) return
        if (current.content || !('handle' in loaded)) { reportStatus(source, 'changed'); return }
        if (latest.current.options.validate && !latest.current.options.validate(loaded)) return
        checked.current.add(id)
        baselines.current.set(id, loaded.content)
        latest.current.update(current, loaded, source.sourceId)
        reportStatus(source)
      } catch (error) {
        if (!disposed && latest.current.files[source.key] === original) reportStatus(source, localSourceStatus(error) ?? 'reselect')
      }
    }
    const check = async () => {
      if (document.visibilityState === 'hidden' || operation.current) return
      if (checking) { pendingCheck = true; return }
      checking = true
      try {
        for (const source of latest.current.sources) {
          if (disposed || operation.current) break
          await verify(source)
        }
      } finally {
        checking = false
        if (pendingCheck && !disposed) { pendingCheck = false; void check() }
      }
    }
    // Run on mount or a binding change. Ordinary editing does not rescan files.
    void check()
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      disposed = true
      mounted.current = false
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
    }
  // The key tracks bindings independently of the changing editor text.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceKeys, limit, options.activeKey, busy])

  const reload = async (source: FileSource, picked?: File) => {
    if (operation.current || !currentSource(source) || latest.current.options.savingFile) return
    const token = Symbol()
    operation.current = token
    setBusy(source.key)
    setConfirmation(undefined)
    try {
      let loaded: LoadedTextFile | OpenLocalFile
      let sourceId = source.sourceId
      const live = latest.current.files[source.key]
      const key = identity(source)
      let handle: LocalFileHandle | undefined = live?.handle ?? handles.current.get(key)
      // A click can beat the background IndexedDB lookup when reopening a draft.
      if (!options.temporary && !picked && !handle && sourceId && !checked.current.has(key)) {
        handle = await readLocalHandle<LocalFileHandle>(sourceId)
        if (!mounted.current || currentSource(source)?.content !== source.content) return
        if (handle) handles.current.set(key, handle)
      }
      if (picked) {
        loaded = { name: picked.name, content: await readLocalTextFile(picked, limit) }
        sourceId = undefined
      } else if (handle && statuses[key] !== 'missing') {
        if (handle.requestPermission && (!live || statuses[key] === 'permission') && await handle.requestPermission({ mode: 'read' }) !== 'granted') {
          reportStatus(source, 'permission')
          return
        }
        loaded = await readLocalFile(handle, limit)
      } else if (supportsFileWriteback()) {
        loaded = await openLocalFile(limit)
        sourceId = undefined
      } else {
        pickerTarget.current = source
        input.current?.click()
        return
      }
      const current = currentSource(source)
      if (!mounted.current || !current || current.content !== source.content || latest.current.files[source.key] !== live || latest.current.options.savingFile) return
      if (latest.current.options.validate && !latest.current.options.validate(loaded)) return
      if (sourceId && handle && !('handle' in loaded)) {
        reportStatus(source, 'changed')
        return
      }
      const id = sourceId ?? remember(loaded)
      checked.current.add(id)
      baselines.current.set(id, loaded.content)
      latest.current.update(current, loaded, id)
      reportStatus(source)
    } catch (error) {
      const status = localSourceStatus(error)
      if (status) reportStatus(source, status)
      if (mounted.current && currentSource(source)) latest.current.reportError(error)
    } finally {
      if (operation.current === token) {
        operation.current = undefined
        if (mounted.current) setBusy(undefined)
      }
    }
  }

  const status = (source: FileSource) => statuses[identity(source)] ?? (
    !source.sourceId || checked.current.has(identity(source)) && !handles.current.has(identity(source)) ? 'reselect' : undefined
  )
  const requestReload = (source: FileSource) => {
    if (isDirty(source)) setConfirmation(source)
    else void reload(source)
  }
  const acceptPicker = (file?: File) => {
    const source = pickerTarget.current
    pickerTarget.current = undefined
    if (source && file) void reload(source, file)
  }
  const fileTabAction = (source: FileSource, disabled = false, side?: string) => {
    const currentStatus = status(source)
    const action = currentStatus === 'reselect' || currentStatus === 'missing' ? t('重新选择文件') : currentStatus === 'permission' ? t('重新授权') : t('重新加载文件')
    return {
      label: [action, side, source.name].filter(Boolean).join(' · '),
      statusCode: currentStatus,
      status: localSourceStatusLabel(currentStatus),
      disabled: disabled || Boolean(busy) || Boolean(latest.current.options.savingFile),
      onClick: () => requestReload(source),
    }
  }
  // A saved draft only contains the binding. Its autosave does not save file edits.
  const restoreBindings = (merge: (retain: (key: string, name?: string, sourceId?: string) => string | undefined) => void) => {
    const previous = new Map(sources.map((source) => [source.key, source]))
    const retained = new Set<string>()
    merge((key, name, sourceId) => {
      const source = previous.get(key)
      if (!source || source.name !== name || source.sourceId !== sourceId) return
      retained.add(key)
      return source.content
    })
    const conflict = sources.some((source) => !retained.has(source.key) && (
      isDirty(source) || options.savingFile && files[source.key] === options.savingFile
    ))
    if (conflict) showToast(t('其他标签页更改了文件列表，已保留本页未保存的编辑。'), 'info')
    return conflict ? null : Object.keys(files).filter((key) => !retained.has(key))
  }
  const requestDiscard = (keys: string[], confirm: () => void, action: DiscardAction = 'close') => {
    if (operation.current || latest.current.options.savingFile) return
    const dirtySources = sources.filter((source) => keys.includes(source.key) && isDirty(source))
    if (dirtySources.length) setDiscard({
      sources: dirtySources, action,
      confirm: () => {
        if (operation.current || latest.current.options.savingFile) return
        if (dirtySources.every((source) => currentSource(source)?.content === source.content)) confirm()
      },
    })
    else confirm()
  }
  return { restoreBindings, status, remember, isDirty, requestDiscard, discard, setDiscard, input, acceptPicker, confirmation, setConfirmation, reload, busy, fileTabAction }
}
