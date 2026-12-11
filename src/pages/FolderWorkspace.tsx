import Editor from '@monaco-editor/react'
import EditorLoading from '../components/EditorLoading'
import type { EditorLoadState } from '../monaco/types'
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent, type MouseEvent } from 'react'
import { useMatch } from 'react-router'
import DirectoryTree from '../components/DirectoryTree'
import DocumentTab from '../components/DocumentTab'
import EditorStatusBar from '../components/EditorStatusBar'
import LocalFileSave from '../components/LocalFileSave'
import ToolLayout from '../components/ToolLayout'
import WorkspaceConfirm from '../components/WorkspaceConfirm'
import { useToast } from '../components/toastContext'
import { useDetectedLanguages } from '../hooks/useDetectedLanguages'
import { useEscapeToClose } from '../hooks/useEscapeToClose'
import { useMermaidPreview } from '../hooks/useMermaidPreview'
import { modelPath, useMonacoModels } from '../hooks/useMonacoModels'
import { t, useLocale } from '../i18n'
import { languageEditorOptions } from '../monaco/languageCapabilities'
import { useAppTheme } from '../themeContext'
import { downloadFile } from '../utils/downloadFile'
import { canPickDirectory, checkWorkspaceFileSize, directoryErrorMessage, findWorkspaceFile, importDirectory, isDirectoryPermissionError, pickDirectory, readWorkspaceFile, workspaceFromHandle, type DirectoryEntry, type DirectoryHandle, type DirectoryWorkspace, type WorkspaceText } from '../utils/localDirectory'
import { fileBytesMatch, isFilePickerCancelled, localSourceStatus, localSourceStatusLabel, writeLocalFile, type LocalSourceStatus } from '../utils/localFile'
import { forgetLocalHandle, readLocalHandle, storeLocalHandle } from '../utils/localFileHandles'
import { detectLanguageFromFileName } from '../utils/languageDetection'
import { editorLanguages } from '../monaco/editorLanguages'
import { getDraftSettings, readExpiringStorage, removeExpiringStorage, writeExpiringStorage } from '../utils/expiringStorage'
import './FolderWorkspace.css'
import '../styles/markdownPreview.css'
import '../styles/common.css'

type FileEntry = Extract<DirectoryEntry, { kind: 'file' }>
type FileTab = WorkspaceText & {
  entry: FileEntry
  language: string
  preview?: boolean
  modelId: number
  baseline: string
  downloaded?: boolean
  status?: LocalSourceStatus | 'snapshot-absent'
}
type Session = { id: number; workspace: DirectoryWorkspace; restore?: WorkspaceTabs }
type WorkspaceTabs = { paths: string[]; active: string; name: string }
const workspaceStorageKey = 'dev-tools:folder-workspace:tabs'
const workspaceHandleKey = 'folder-workspace:directory'

function readWorkspaceTabs(): WorkspaceTabs | undefined {
  const saved = readExpiringStorage<WorkspaceTabs>(workspaceStorageKey)
  if (Array.isArray(saved?.paths) && saved.paths.every((path) => typeof path === 'string') && typeof saved.active === 'string' && typeof saved.name === 'string') return saved
}

type Confirm = { kind: 'tab' | 'reload'; path: string } | { kind: 'workspace'; replacement?: DirectoryWorkspace }
const dirty = (file: FileTab) => file.content !== file.baseline
const editorPanelId = 'folder-workspace-editor'
const tabId = (path: string) => `folder-workspace-file-${encodeURIComponent(path)}`

type PreviewNavigation = { path: string; fragment?: string }

function resolvePreviewLink(currentPath: string, href: string): PreviewNavigation | undefined {
  const hash = href.indexOf('#')
  const fragment = hash < 0 ? undefined : decodeURIComponent(href.slice(hash + 1))
  const pathname = (hash < 0 ? href : href.slice(0, hash)).split('?')[0]
  if (!pathname) return { path: currentPath, fragment }

  const parts = pathname.startsWith('/') ? [] : currentPath.split('/').slice(0, -1)
  const segments = pathname.split('/').map(decodeURIComponent)
  const last = segments.at(-1)
  if (!last || last === '.' || last === '..') return
  for (const name of segments.filter(Boolean)) {
    if (name.includes('/') || name.includes('\0')) return
    if (name === '.') continue
    if (name === '..') {
      if (!parts.length) return
      parts.pop()
    } else parts.push(name)
  }
  return { path: parts.join('/'), fragment }
}

function findPreviewAnchor(container: HTMLElement, fragment: string) {
  const named = Array.from(container.querySelectorAll<HTMLElement>('[id], a[name]'))
    .find((element) => element.id === fragment || element.getAttribute('name') === fragment)
  if (named) return named

  // Generated Markdown headings have no IDs. Match the slugs used by common Markdown links.
  const used = new Set<string>()
  const nextSuffix = new Map<string, number>()
  for (const heading of container.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6')) {
    const base = (heading.textContent ?? '').trim().toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}\p{S}_\- ]/gu, '')
      .replace(/ /g, '-')
    let slug = base
    if (used.has(base)) {
      let suffix = nextSuffix.get(base) ?? 1
      do {
        slug = `${base}-${suffix}`
        suffix++
      } while (used.has(slug))
      nextSuffix.set(base, suffix)
    }
    if (slug === fragment) return heading
    used.add(slug)
  }
}

type MarkdownPreviewProps = {
  path: string
  content: string
  navigation?: PreviewNavigation
  onNavigate: (target: PreviewNavigation) => void
}

function MarkdownPreview({ path, content, navigation, onNavigate }: MarkdownPreviewProps) {
  const locale = useLocale()
  const { theme } = useAppTheme()
  const { showToast } = useToast()
  const { html, error, activeFormat, isRendering, markdownPreviewRef } = useMermaidPreview({ documentId: path, code: content, mode: 'markdown', theme, locale })
  const loading = Boolean(content.trim() && (!activeFormat || isRendering))
  const regionRef = useRef<HTMLDivElement>(null)
  const handledNavigation = useRef<PreviewNavigation>(undefined)

  useEffect(() => {
    const region = regionRef.current
    if (!region || !navigation || handledNavigation.current === navigation || (loading && !error)) return
    handledNavigation.current = navigation
    const fragment = navigation.fragment
    const container = markdownPreviewRef.current
    const anchor = fragment && container ? findPreviewAnchor(container, fragment) : undefined
    if (anchor) {
      if (!anchor.hasAttribute('tabindex') && anchor.tabIndex < 0) anchor.tabIndex = -1
      anchor.focus({ preventScroll: true })
      anchor.scrollIntoView?.({ block: 'start' })
    } else {
      region.focus({ preventScroll: true })
      if (!fragment) region.scrollTop = 0
      else if (!error) showToast(t('未找到 Markdown 锚点：{fragment}', { fragment }), 'info')
    }
  }, [navigation, html, error, loading, markdownPreviewRef, showToast])

  function followLink(event: MouseEvent<HTMLDivElement>) {
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null
    const href = link?.getAttribute('href')?.trim()
    if (href === undefined || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(href)) return
    if (event.type === 'auxclick' && event.button !== 1) return
    event.preventDefault()
    let target: PreviewNavigation | undefined
    try { target = resolvePreviewLink(path, href) } catch { /* Invalid percent encoding. */ }
    if (target) onNavigate(target)
    else showToast(t('无法打开工作区链接：{link}', { link: href }), 'info')
  }

  return <div ref={regionRef} className="folder-markdown-scroll" role="region" aria-label={t('Markdown 预览')} tabIndex={0}
    onClick={followLink} onAuxClick={followLink}>
    {error ? <p className="folder-markdown-placeholder" role="alert">{error}</p>
      : html ? <div ref={markdownPreviewRef} className="markdown-preview layout-centered" dangerouslySetInnerHTML={{ __html: html }} />
        : <p className="folder-markdown-placeholder" role="status">
          {loading ? t('正在渲染 Markdown...') : t('没有可预览的内容')}
        </p>}
  </div>
}

export default function FolderWorkspace({ editorLoad }: { editorLoad?: EditorLoadState }) {
  const isRouteActive = Boolean(useMatch('/folder-workspace'))
  useLocale()
  const [session, setSession] = useState<Session>()
  const [candidate, setCandidate] = useState<DirectoryWorkspace>()
  const [choosing, setChoosing] = useState(false)
  const [savedHandle, setSavedHandle] = useState<DirectoryHandle>()
  const [savedTabs, setSavedTabs] = useState(readWorkspaceTabs)
  const currentTabs = useRef<WorkspaceTabs>(undefined)
  const rememberTabs = useCallback((value: WorkspaceTabs) => { currentTabs.current = value }, [])
  const sequence = useRef(0)
  const picker = useRef<HTMLInputElement | null>(null)
  const launcher = useRef<HTMLButtonElement>(null)
  const pickerRequest = useRef<symbol>(undefined)
  const { showToast } = useToast()

  useEffect(() => () => { pickerRequest.current = undefined }, [])
  useEffect(() => {
    if (!savedTabs || !canPickDirectory()) return
    let disposed = false
    void (async () => {
      const handle = await readLocalHandle<DirectoryHandle>(workspaceHandleKey)
      if (!handle || disposed) return
      setSavedHandle(handle)
      try {
        if (handle.queryPermission && await handle.queryPermission({ mode: 'readwrite' }) !== 'granted') return
        if (!disposed && sequence.current === 0 && !pickerRequest.current) {
          setSession({ id: ++sequence.current, workspace: workspaceFromHandle(handle), restore: savedTabs })
        }
      } catch { /* The user can reauthorize from the launcher. */ }
    })()
    return () => { disposed = true }
  }, [savedTabs])

  function changeSession(workspace?: DirectoryWorkspace, verifiedTabs?: WorkspaceTabs) {
    setCandidate(undefined)
    const previous = session ? currentTabs.current : savedTabs
    const sameHandle = Boolean(workspace?.handle && workspace.handle === savedHandle)
    const restore = verifiedTabs ?? (previous?.name === workspace?.name && (!workspace?.handle || sameHandle) ? previous : undefined)
    setSavedTabs(undefined)
    setSavedHandle(undefined)
    setSession(workspace ? { id: ++sequence.current, workspace, restore } : undefined)
    if (workspace?.handle && getDraftSettings().enabled) void storeLocalHandle(workspaceHandleKey, workspace.handle)
    else void forgetLocalHandle(workspaceHandleKey)
    if (!workspace) removeExpiringStorage(workspaceStorageKey)
    if (!workspace) requestAnimationFrame(() => launcher.current?.focus())
  }

  function select(workspace: DirectoryWorkspace) {
    if (session) setCandidate(workspace)
    else changeSession(workspace)
  }

  async function openFolder() {
    if (pickerRequest.current) return
    if (!canPickDirectory()) {
      if (picker.current && 'webkitdirectory' in picker.current) picker.current.click()
      else showToast(t('此浏览器无法打开文件夹，可在便签中加载单个文件'), 'error')
      return
    }
    const request = Symbol()
    pickerRequest.current = request
    setChoosing(true)
    try {
      const workspace = await pickDirectory()
      const same = !session && workspace.handle && savedHandle && await workspace.handle.isSameEntry?.(savedHandle).catch(() => false)
      if (pickerRequest.current === request) {
        if (same) changeSession(workspace, savedTabs)
        else select(workspace)
      }
    } catch (error) {
      if (pickerRequest.current === request && !isFilePickerCancelled(error)) {
        showToast(directoryErrorMessage(error, 'load'), 'error')
      }
    } finally {
      if (pickerRequest.current === request) {
        pickerRequest.current = undefined
        setChoosing(false)
      }
    }
  }

  async function reconnectFolder() {
    if (!savedHandle?.requestPermission || choosing) return
    setChoosing(true)
    try {
      if (await savedHandle.requestPermission({ mode: 'readwrite' }) === 'granted') changeSession(workspaceFromHandle(savedHandle))
      else showToast(t('目录访问未获授权，请重新授权或打开文件夹'), 'error')
    } catch (error) {
      showToast(directoryErrorMessage(error, 'load'), 'error')
    } finally { setChoosing(false) }
  }

  function onImport(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? [])
    event.currentTarget.value = ''
    const workspace = importDirectory(files)
    if (workspace) select(workspace)
    else showToast(t('未找到可导入的文件，请选择包含文件的文件夹'))
  }

  return (
    <>
      <input ref={(input) => { picker.current = input; input?.setAttribute('webkitdirectory', '') }}
        aria-label={t('选择本地文件夹')} type="file" hidden onChange={onImport} />
      {session ? <WorkspaceEditor key={session.id} session={session} candidate={candidate} isRouteActive={isRouteActive} editorLoad={editorLoad}
        choosing={choosing} openFolder={openFolder} onCancelSwitch={() => setCandidate(undefined)} changeSession={changeSession} rememberTabs={rememberTabs} />
        : <ToolLayout title={t('文件夹工作区')} className="folder-workspace">
          <div className="editor-panel folder-workspace-panel">
            <div className="folder-workspace-empty folder-workspace-start">
              <button ref={launcher} type="button" className="btn btn-primary"
                aria-disabled={choosing} onClick={openFolder}>{t('打开文件夹')}</button>
              {savedHandle?.requestPermission && <button type="button" className="btn btn-secondary" disabled={choosing}
                onClick={() => { void reconnectFolder() }}>{t('重新授权')}</button>}
              {savedTabs?.paths.length ? <small>{t('重新打开文件夹以恢复文件标签。')}</small>
                : <small>{t('浏览和编辑本地文件。')}</small>}
            </div>
          </div>
        </ToolLayout>}
    </>
  )
}

type EditorProps = {
  session: Session
  isRouteActive: boolean
  editorLoad?: EditorLoadState
  candidate?: DirectoryWorkspace
  choosing: boolean
  openFolder: () => void
  onCancelSwitch: () => void
  changeSession: (workspace?: DirectoryWorkspace) => void
  rememberTabs: (tabs: WorkspaceTabs) => void
}

function WorkspaceEditor({ session, isRouteActive, editorLoad, candidate, choosing, openFolder, onCancelSwitch, changeSession, rememberTabs }: EditorProps) {
  const { workspace, id, restore } = session
  const [tabs, setTabs] = useState<FileTab[]>([])
  const tabsRef = useRef(tabs)
  const [path, setPath] = useState('')
  const [previewNavigation, setPreviewNavigation] = useState<PreviewNavigation>()
  const [fullscreen, setFullscreen] = useState(false)
  const [treeHidden, setTreeHidden] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const [loadingPath, setLoadingPath] = useState<string>()
  const [restoring, setRestoring] = useState(Boolean(restore))
  const [busy, setBusy] = useState<string>()
  const operation = useRef(false)
  const [error, setError] = useState('')
  const [permissionLost, setPermissionLost] = useState(false)
  const [confirmation, setConfirmation] = useState<Confirm>()
  const openRequest = useRef<symbol>(undefined)
  const nextModel = useRef(0)
  const closedWhileRestoring = useRef(new Set<string>())
  const mounted = useRef(true)
  const treeToggle = useRef<HTMLButtonElement>(null)
  const activeTabRef = useRef<HTMLDivElement>(null)
  const { monacoTheme } = useAppTheme()
  const { showToast } = useToast()
  const active = tabs.find((tab) => tab.entry.path === path)
  const hasActiveFile = Boolean(active)
  const startEditor = editorLoad?.status === 'idle' ? editorLoad.start : undefined
  useEffect(() => {
    if (hasActiveFile) startEditor?.()
  }, [hasActiveFile, startEditor])
  const dirtyTabs = tabs.filter(dirty)
  const pending = candidate ? { kind: 'workspace' as const, replacement: candidate } : confirmation
  const pathFor = (tab: FileTab) => modelPath('folder-workspace', String(id), String(tab.modelId), ...tab.entry.path.split('/'))
  const registerMonaco = useMonacoModels(tabs.map(pathFor))

  const fileLanguage = active ? detectLanguageFromFileName(active.entry.name) : 'plaintext'
  const detectionInputs = useMemo(() => {
    if (!active || active.language !== 'auto' || fileLanguage !== 'plaintext') return []
    return [{ id: active.entry.path, content: active.content, language: active.language, filename: active.entry.name }]
  }, [active, fileLanguage])
  const inferred = useDetectedLanguages(detectionInputs)[path] ?? 'plaintext'
  const language = active && active.language !== 'auto' ? active.language
    : fileLanguage === 'plaintext' ? inferred : fileLanguage
  const canPreview = fileLanguage === 'markdown' || active?.language === 'markdown'
  const showPreview = Boolean(canPreview && active?.preview)
  const names = new Map<string, number>()
  for (const tab of tabs) names.set(tab.entry.name, (names.get(tab.entry.name) ?? 0) + 1)

  useEffect(() => {
    mounted.current = true
    treeToggle.current?.focus()
    return () => { mounted.current = false; openRequest.current = undefined }
  }, [])

  useEffect(() => {
    activeTabRef.current?.querySelector('[aria-selected="true"]')?.closest('.document-tab')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [path])

  useEffect(() => {
    if (!dirtyTabs.length) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirtyTabs.length])

  useEffect(() => {
    if (candidate && !tabsRef.current.some(dirty)) changeSession(candidate)
  }, [candidate, changeSession])

  useEscapeToClose(isRouteActive && fullscreen && !pending, () => setFullscreen(false))

  function updateTabs(update: (current: FileTab[]) => FileTab[]) {
    tabsRef.current = update(tabsRef.current)
    setTabs(tabsRef.current)
  }

  function updateTab(filePath: string, update: (tab: FileTab) => FileTab) {
    updateTabs((current) => current.map((tab) => tab.entry.path === filePath ? update(tab) : tab))
  }

  function report(error: unknown, action: 'load' | 'save') {
    if (isDirectoryPermissionError(error)) setPermissionLost(true)
    setError(directoryErrorMessage(error, action))
  }

  useEffect(() => {
    if (!restore) return
    let disposed = false
    void (async () => {
      const reopened: FileTab[] = []
      for (const path of new Set(restore.paths)) {
        try {
          const entry = await findWorkspaceFile(workspace, path)
          if (entry) {
            const text = await readWorkspaceFile(entry)
            reopened.push({ ...text, entry, language: 'auto', modelId: ++nextModel.current, baseline: text.content })
            continue
          }
          // A newly imported snapshot only contains files the user selected.
          if (!workspace.handle) {
            const name = path.split('/').at(-1) ?? path
            const entry: FileEntry = { kind: 'file', name, path, getFile: async () => { throw new Error('Snapshot entry unavailable') } }
            reopened.push({ entry, status: 'snapshot-absent', content: '', baseline: '', hasBom: false, language: 'auto', modelId: ++nextModel.current })
            continue
          }
          throw new DOMException('File is missing', 'NotFoundError')
        } catch (error) {
          const status = localSourceStatus(error)
          const name = path.split('/').at(-1) ?? path
          const entry: FileEntry = { kind: 'file', name, path, getFile: async () => { throw error } }
          reopened.push({ entry, status: status ?? 'reselect', content: '', baseline: '', hasBom: false, language: 'auto', modelId: ++nextModel.current })
        }
      }
      if (disposed) return
      const existing = tabsRef.current
      const available = reopened.filter((file) => !closedWhileRestoring.current.has(file.entry.path))
      tabsRef.current = [...available.filter((file) => !existing.some((tab) => tab.entry.path === file.entry.path)), ...existing]
      setTabs(tabsRef.current)
      setPath((current) => current || (available.some((file) => file.entry.path === restore.active) ? restore.active : available[0]?.entry.path ?? ''))
      setRestoring(false)
    })()
    return () => { disposed = true }
  }, [restore, workspace])

  const savedPaths = JSON.stringify(tabs.map((tab) => tab.entry.path))
  useEffect(() => {
    if (restoring) return
    const value = { paths: JSON.parse(savedPaths) as string[], active: path, name: workspace.name }
    rememberTabs(value)
    if (getDraftSettings().enabled) writeExpiringStorage(workspaceStorageKey, value)
  }, [restoring, savedPaths, path, workspace.name, rememberTabs])

  useEffect(() => {
    if (!workspace.handle || !isRouteActive) return
    let disposed = false
    let checking = false
    let pendingCheck = false
    const check = async () => {
      if (document.visibilityState === 'hidden' || operation.current) return
      if (checking) { pendingCheck = true; return }
      checking = true
      for (const tab of tabsRef.current) {
        if (disposed || operation.current) break
        if (!tab.disk) continue
        const checkFile = async (): Promise<LocalSourceStatus | undefined> => {
          try { return await fileBytesMatch(await tab.entry.getFile(), tab.disk!) ? undefined : 'changed' }
          catch (error) { return localSourceStatus(error) }
        }
        const status = await checkFile()
        if (disposed || operation.current) break
        const latest = tabsRef.current.find((file) => file.entry.path === tab.entry.path)
        if (!latest || latest.disk !== tab.disk || latest.status === status) continue
        tabsRef.current = tabsRef.current.map((file) => file === latest ? { ...file, status } : file)
        setTabs(tabsRef.current)
      }
      checking = false
      if (pendingCheck && !disposed) { pendingCheck = false; void check() }
    }
    void check()
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      disposed = true
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [workspace, path, refresh, isRouteActive])

  async function openFile(target: FileEntry | PreviewNavigation) {
    const navigation = 'kind' in target ? undefined : target
    const filePath = target.path
    closedWhileRestoring.current.delete(filePath)
    const request = Symbol()
    openRequest.current = request
    setError('')
    setPreviewNavigation(undefined)

    const opened = tabsRef.current.find((tab) => tab.entry.path === filePath)
    if (opened) {
      setLoadingPath(undefined)
      if (navigation) {
        updateTab(filePath, (tab) => ({ ...tab, preview: true }))
        setPreviewNavigation(navigation)
      }
      setPath(filePath)
      return
    }

    setLoadingPath(filePath)
    try {
      const entry = 'kind' in target ? target : await findWorkspaceFile(workspace, filePath)
      if (openRequest.current !== request) return
      if (!entry) {
        showToast(t('无法打开工作区链接：{link}', { link: filePath }), 'info')
        return
      }
      const text = await readWorkspaceFile(entry)
      if (openRequest.current !== request) return
      const modelId = ++nextModel.current
      updateTabs((current) => [...current, { ...text, entry, language: 'auto', modelId, baseline: text.content, preview: Boolean(navigation) }])
      setPath(filePath)
      setPreviewNavigation(navigation)
    } catch (error) {
      if (openRequest.current === request) report(error, 'load')
    } finally {
      if (openRequest.current === request) setLoadingPath(undefined)
    }
  }

  function selectTab(filePath: string) {
    openRequest.current = undefined
    setPreviewNavigation(undefined)
    setLoadingPath(undefined)
    setError('')
    setPath(filePath)
  }

  function navigateTabs(event: KeyboardEvent<HTMLDivElement>) {
    if (!(event.target instanceof HTMLElement) || event.target.getAttribute('role') !== 'tab') return
    const index = tabs.findIndex((tab) => tab.entry.path === path)
    let next: FileTab | undefined
    switch (event.key) {
      case 'ArrowLeft': next = tabs[(index + tabs.length - 1) % tabs.length]; break
      case 'ArrowRight': next = tabs[(index + 1) % tabs.length]; break
      case 'Home': next = tabs[0]; break
      case 'End': next = tabs.at(-1); break
      case 'Delete':
        if (active && !busy && !choosing) {
          event.preventDefault()
          closeTab(active)
        }
        return
      default: return
    }
    if (!next) return
    event.preventDefault()
    selectTab(next.entry.path)
    focusActiveTab()
  }

  function focusActiveTab() {
    requestAnimationFrame(() => {
      const selected = activeTabRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')
      const next = selected ?? treeToggle.current
      next?.focus()
    })
  }

  function removeTab(filePath: string) {
    closedWhileRestoring.current.add(filePath)
    const current = tabsRef.current
    const index = current.findIndex((tab) => tab.entry.path === filePath)
    updateTabs((tabs) => tabs.filter((tab) => tab.entry.path !== filePath))
    if (path === filePath) setPath(current[index + 1]?.entry.path ?? current[index - 1]?.entry.path ?? '')
    focusActiveTab()
  }

  function closeWorkspace() {
    openRequest.current = undefined
    setLoadingPath(undefined)
    if (tabsRef.current.some(dirty)) {
      setError('')
      setConfirmation({ kind: 'workspace' })
    } else changeSession()
  }

  function closeTab(tab: FileTab) {
    if (operation.current || choosing) return
    if (dirty(tab)) {
      setError('')
      setConfirmation({ kind: 'tab', path: tab.entry.path })
    } else removeTab(tab.entry.path)
  }

  function cancel() {
    setConfirmation(undefined)
    onCancelSwitch()
  }

  function finish(target: Confirm) {
    cancel()
    if (target.kind === 'workspace') changeSession(target.replacement)
    else if (target.kind === 'tab') removeTab(target.path)
  }

  async function save(tab: FileTab) {
    if (!dirty(tab)) return true
    if (!tab.disk || tab.status === 'missing') return false
    try {
      checkWorkspaceFileSize(tab.entry.name, new Blob([tab.hasBom ? '\ufeff' : '', tab.content]).size)
      const disk = await writeLocalFile(tab.disk, tab.content)
      if (!mounted.current) return false
      updateTab(tab.entry.path, (latest) => ({ ...latest, disk, baseline: disk.content }))
      return tabsRef.current.find((latest) => latest.entry.path === tab.entry.path)?.content === disk.content
    } catch (error) {
      if (mounted.current) {
        const status = localSourceStatus(error)
        if (status) updateTab(tab.entry.path, (latest) => ({ ...latest, status }))
        report(error, 'save')
      }
      return false
    }
  }

  async function saveFiles(files: FileTab[], after?: Confirm) {
    if (operation.current) return
    operation.current = true
    setError('')
    try {
      for (const file of files) {
        setBusy(file.entry.path)
        if (!await save(file)) return
      }
      if (after && mounted.current) finish(after)
    } finally {
      operation.current = false
      if (mounted.current) setBusy(undefined)
    }
  }

  function download(tab: FileTab, after?: Confirm) {
    setError('')
    try {
      downloadFile(`${tab.hasBom ? '\ufeff' : ''}${tab.content}`, tab.entry.name, 'application/octet-stream')
      if (!tab.disk) {
        updateTab(tab.entry.path, (latest) => ({ ...latest, baseline: tab.content, downloaded: true }))
      }
      showToast(t('已发起文件下载'))
      if (after && (after.kind === 'tab' || !tabsRef.current.some(dirty))) finish(after)
    } catch {
      setError(t('保存文件失败，请重试'))
    }
  }

  async function reload(tab: FileTab) {
    if (operation.current) return
    operation.current = true
    setBusy(tab.entry.path)
    setError('')
    try {
      const entry = tab.disk && tab.status !== 'missing' ? tab.entry : await findWorkspaceFile(workspace, tab.entry.path)
      if (!entry) throw new DOMException('File is missing', 'NotFoundError')
      const text = await readWorkspaceFile(entry)
      if (!mounted.current) return
      if (tabsRef.current.find((latest) => latest.entry.path === tab.entry.path)?.content !== tab.content) return
      // Replace the model so discarded text is not retained in the undo stack.
      const modelId = ++nextModel.current
      updateTab(tab.entry.path, (latest) => ({ ...latest, ...text, entry, status: undefined, modelId, baseline: text.content }))
      cancel()
    } catch (error) {
      if (mounted.current) {
        const status = localSourceStatus(error)
        if (status) updateTab(tab.entry.path, (latest) => ({ ...latest, status }))
        report(error, 'load')
      }
    } finally {
      operation.current = false
      if (mounted.current) setBusy(undefined)
    }
  }

  async function reauthorize() {
    if (!workspace.handle?.requestPermission || operation.current) return
    operation.current = true
    setBusy(t('目录权限'))
    try {
      if (await workspace.handle.requestPermission({ mode: 'readwrite' }) !== 'granted') {
        setError(t('目录访问未获授权，请重新授权或打开文件夹'))
        return
      }
      setPermissionLost(false)
      setError('')
      setRefresh((number) => number + 1)
    } catch (error) {
      report(error, 'load')
    } finally {
      operation.current = false
      if (mounted.current) setBusy(undefined)
    }
  }

  function refreshTree() {
    openRequest.current = undefined
    setLoadingPath(undefined)
    setError('')
    setRefresh((number) => number + 1)
  }

  function requestReload(tab: FileTab) {
    if (dirty(tab)) { setError(''); setConfirmation({ kind: 'reload', path: tab.entry.path }) }
    else void reload(tab)
  }

  const affected = pending?.kind === 'workspace' ? dirtyTabs
    : pending ? tabs.filter((tab) => tab.entry.path === pending.path) : []
  const modalVisible = pending && (!candidate || affected.length > 0)
  const modeHint = workspace.handle ? t('可保存到原文件') : t('目录快照 · 下载副本')
  const fileStatus = busy ? t('正在处理 {value0}…', { value0: busy })
    : loadingPath ? t('正在读取 {value0}…', { value0: loadingPath })
    : active?.status === 'snapshot-absent' ? t('此文件不在导入的文件夹快照中')
    : localSourceStatusLabel(active?.status) ?? (active && !active.disk ? dirty(active) ? t('未保存') : active.downloaded ? t('已发起副本下载') : modeHint : '')

  const workspaceActions = <>
    <button type="button" className="btn btn-secondary btn-small" disabled={Boolean(busy) || choosing} onClick={(event) => { event.currentTarget.focus(); openFolder() }}>
      {workspace.handle ? t('更换文件夹') : t('重新导入文件夹')}
    </button>
    <button type="button" className="btn btn-secondary btn-small" disabled={Boolean(busy) || choosing} onClick={(event) => { event.currentTarget.focus(); closeWorkspace() }}>{t('关闭工作区')}</button>
  </>

  return (
    <ToolLayout title={t('文件夹工作区')} className={`folder-workspace ${fullscreen ? 'fullscreen-mode' : ''}`}
      hideHeader={fullscreen} actions={workspaceActions}>
      {fullscreen && <div className="folder-workspace-fullscreen-actions">{workspaceActions}</div>}
      <div className={`editor-panel folder-workspace-panel${treeHidden ? ' tree-hidden' : ''}`}>
        <div className="panel-header folder-workspace-header">
          <div className="folder-workspace-root">
            <button ref={treeToggle} type="button" className="btn-small"
              aria-expanded={!treeHidden} aria-controls="folder-workspace-sidebar" onClick={() => setTreeHidden(!treeHidden)}>{t('文件树')}</button>
            <span className="folder-workspace-name" title={workspace.name} dir="auto">{workspace.name}</span>
          </div>
          <div className="panel-actions folder-workspace-actions">
            {active && <>
              <LocalFileSave file={active.disk} label={t('保存到原文件')} content={active.content}
                saving={busy === path} disabled={Boolean(busy) || choosing || active.status === 'missing'} onSave={() => { void saveFiles([active]) }} />
              <button type="button" className="btn-small" disabled={Boolean(busy)} onClick={() => download(active)}>{t('下载副本')}</button>
            </>}
            <button type="button" className="btn-small btn-fullscreen" onClick={() => setFullscreen(!fullscreen)}>
              {fullscreen ? t('⤓ 退出全屏') : t('⛶ 全屏')}
            </button>
          </div>
        </div>
        <div className="folder-workspace-body">
          <aside id="folder-workspace-sidebar" className="folder-workspace-sidebar" hidden={treeHidden} aria-label={t('目录导航')}>
            <div className="folder-tree-header">
              <span>{modeHint}</span>
              {workspace.handle && <button type="button" className="btn-small" onClick={refreshTree}>{t('刷新文件树')}</button>}
            </div>
            <DirectoryTree workspace={workspace} activePath={path} hidden={treeHidden} onOpen={(entry) => { void openFile(entry) }}
              onReadError={(error) => { if (isDirectoryPermissionError(error)) setPermissionLost(true) }} refresh={refresh} />
          </aside>
          <div className="folder-workspace-main">
            <div className="folder-workspace-tabs document-tabs">
              {active && <div ref={activeTabRef} className="document-tab-list" role="tablist" aria-label={t('打开的文件')} onKeyDown={navigateTabs}>
                {tabs.map((tab) => <DocumentTab key={tab.entry.path} name={tab.entry.name} path={tab.entry.path}
                  id={tabId(tab.entry.path)} panelId={editorPanelId}
                  detail={(names.get(tab.entry.name) ?? 0) > 1 ? tab.entry.path.slice(0, -tab.entry.name.length) || './' : undefined}
                  prefix="folder-workspace" dirty={dirty(tab)} selected={tab.entry.path === path} onSelect={() => selectTab(tab.entry.path)}
                  fileActions={[{ label: `${t(workspace.handle ? '重新加载文件' : '重新导入文件夹')} · ${tab.entry.path}`, status: tab.status === 'snapshot-absent' ? t('此文件不在导入的文件夹快照中') : localSourceStatusLabel(tab.status),
                    disabled: Boolean(busy) || choosing, onClick: () => workspace.handle ? requestReload(tab) : openFolder() }]}
                  closeDisabled={Boolean(busy) || choosing} onClose={() => closeTab(tab)} />)}
              </div>}
            </div>
            <div className="folder-workspace-tools">
              <label>
                {t('文件语言')}
                <select aria-label={t('文件语言')} disabled={!active} value={active?.language ?? 'auto'}
                  onChange={(event) => updateTab(path, (tab) => ({ ...tab, language: event.target.value }))}>
                  {editorLanguages.map(({ value, label }) => <option key={value} value={value}>
                    {value === 'auto' && active?.language === 'auto'
                      ? t('自动 · {value0}', { value0: t(editorLanguages.find((item) => item.value === language)?.label ?? '纯文本') })
                      : t(label)}
                  </option>)}
                </select>
              </label>
              {canPreview && <div className="folder-markdown-modes" role="group" aria-label={t('Markdown 视图')}>
                <button type="button" className="btn-small" aria-pressed={!showPreview}
                  onClick={() => {
                    setPreviewNavigation(undefined)
                    updateTab(path, (tab) => ({ ...tab, preview: false }))
                  }}>{t('源码')}</button>
                <button type="button" className="btn-small" aria-pressed={showPreview}
                  onClick={() => updateTab(path, (tab) => ({ ...tab, preview: true }))}>{t('预览')}</button>
              </div>}
              {active?.disk && <button type="button" className="btn-small" disabled={Boolean(busy)} onClick={(event) => {
                event.currentTarget.focus()
                requestReload(active)
              }}>{t('重新加载文件')}</button>}
              {permissionLost && workspace.handle?.requestPermission && <button type="button" className="btn-small"
                disabled={Boolean(busy)} onClick={() => { void reauthorize() }}>{t('重新授权')}</button>}
            </div>
            <div className="folder-workspace-edit" id={editorPanelId} role={active ? 'tabpanel' : 'region'}
              aria-labelledby={active ? tabId(path) : undefined} aria-label={active ? undefined : t('文件编辑区')}>
              {active ? <>
                <div className="folder-workspace-source" hidden={showPreview}>
                  {editorLoad && editorLoad.status !== 'ready' ? <EditorLoading {...editorLoad} /> : <Editor height="100%" path={pathFor(active)} keepCurrentModel onMount={(_editor, monaco) => registerMonaco(monaco)}
                    language={language}
                    value={active.content} onChange={(content) => updateTab(path, (tab) => ({ ...tab, content: content ?? '' }))}
                    theme={monacoTheme} loading={<div className="monaco-loading">{t('编辑器加载中')}</div>}
                    options={{ ...languageEditorOptions, minimap: { enabled: false }, fontSize: 14, wordWrap: 'on', automaticLayout: true,
                      scrollBeyondLastLine: false, ariaLabel: path }} />}
                </div>
                {showPreview && <MarkdownPreview key={pathFor(active)} path={path} content={active.content}
                  navigation={previewNavigation?.path === path ? previewNavigation : undefined}
                  onNavigate={(target) => { void openFile(target) }} />}
              </>
                : <div className="folder-workspace-empty">
                  <p>{t('从文件树打开文本文件')}</p>
                </div>}
            </div>
            <EditorStatusBar text={active?.content ?? ''} label={t('文件编辑区')} error={modalVisible ? undefined : error}>
              {!error && <span role="status" title={fileStatus || path}>{fileStatus || path}</span>}
            </EditorStatusBar>
          </div>
        </div>
      </div>
      {modalVisible && <WorkspaceConfirm title={pending.kind === 'reload' ? t('重新加载文件') : t('有未保存的文件')}
        description={pending.kind === 'reload' ? t('重新加载会用磁盘内容替换当前编辑。') : t('关闭前请处理以下文件。')}
        onCancel={cancel} busy={Boolean(busy)}>
        <ul className="folder-confirm-files">
          {affected.map((tab) => <li key={tab.entry.path}>
            <span title={tab.entry.path}>{tab.entry.path}</span>
            {(!tab.disk || pending.kind === 'reload' || tab.status === 'missing') && <button type="button" className="btn-small"
              aria-label={t('下载副本 · {value0}', { value0: tab.entry.path })}
              onClick={() => download(tab, pending.kind === 'reload' ? undefined : pending)}>{t('下载副本')}</button>}
          </li>)}
        </ul>
        {error && <p className="save-file-error" role="alert">{error}</p>}
        <div className="folder-confirm-actions">
          {pending.kind === 'reload' ? <button type="button" className="btn btn-danger" disabled={Boolean(busy)}
            onClick={() => { if (affected[0]) void reload(affected[0]) }}>{t('丢弃编辑并重新加载')}</button>
            : <>
              <button type="button" className="btn btn-danger" disabled={Boolean(busy)} onClick={() => finish(pending)}>{t('丢弃并关闭')}</button>
              {workspace.handle && <button type="button" className="btn btn-primary" disabled={Boolean(busy)}
                onClick={() => { void saveFiles(affected, pending) }}>{t('保存并关闭')}</button>}
            </>}
        </div>
      </WorkspaceConfirm>}
    </ToolLayout>
  )
}
