import { t, useLocale } from '../i18n'
import SplitPaneDivider from '../components/SplitPaneDivider'
import EditorStatusBar from '../components/EditorStatusBar'
import { navigateDocumentTabs } from '../utils/documentTabs'
import DocumentTab from '../components/DocumentTab'
import { useDetectedLanguages } from '../hooks/useDetectedLanguages'
import { useDraftPersistence } from '../hooks/useDraftPersistence'
import { useMemo, useState, useCallback, useEffect, useRef, type ChangeEvent, type KeyboardEvent } from 'react'
import Editor from '@monaco-editor/react'
import EditorLoading from '../components/EditorLoading'
import LocalFileReload from '../components/LocalFileReload'
import { useLocalFileSources } from '../hooks/useLocalFileSources'
import { withInitialDraft, type DraftProps } from '../components/withInitialDraft'
import EditorLanguageTools, { type EditorLanguageBinding } from '../components/EditorLanguageTools'
import { languageEditorOptions } from '../monaco/languageCapabilities'
import { modelPath, useMonacoModels } from '../hooks/useMonacoModels'
import ToolLayout from '../components/ToolLayout'
import ToolOptions from '../components/ToolOptions'
import SaveFileDialog, { type SaveFileRequest } from '../components/SaveFileDialog'
import WorkspaceConfirm from '../components/WorkspaceConfirm'
import { useEscapeToClose } from '../hooks/useEscapeToClose'
import { useToast } from '../components/toastContext'
import { useAppTheme } from '../themeContext'
import { writeTextToClipboard } from '../utils/clipboard'
import { formatCurl, isCurlCommand } from '../utils/curlFormatter'
import { fileErrorName, localTextFileLimits, openLocalFile, readLocalTextFile, supportsFileWriteback, type OpenLocalFile } from '../utils/localFile'
import { useLocalFiles } from '../hooks/useLocalFiles'
import LocalFileSave from '../components/LocalFileSave'
import { editorLanguages } from '../monaco/editorLanguages'
import './ScratchPad.css'
import '../styles/common.css'

const SCRATCH_PAD_DRAFT_KEY = 'dev-tools:scratch-pad:draft'

const MIN_FONT_SIZE = 10
const MAX_FONT_SIZE = 32
const DEFAULT_FONT_SIZE = 14
const MAX_PANES = 3

type ScratchPane = {
  id: string
  content: string
  language: string
  fileName?: string
  sourceId?: string
}

type ScratchDocument = {
  id: string
  name: string
  panes: ScratchPane[]
}

type ScratchPadDraft = {
  activeDocumentId: string
  documents: ScratchDocument[]
  fontSize: number
}

type LegacyScratchDocument = {
  id: string
  name: string
  content: string
  language: string
}

type LegacyScratchPadDraft = {
  content: string
  fontSize: number
}
type ScratchClose = { documentId: string; paneId?: string }

const createPane = (content = '', language = 'auto'): ScratchPane => ({
  id: `pane-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  content,
  language,
})

const DEFAULT_SCRATCH_DOCUMENT: ScratchDocument = {
  id: 'scratch-1',
  name: '文本 1',
  panes: [{ id: 'pane-1', content: '', language: 'auto' }],
}

const DEFAULT_SCRATCH_PAD_DRAFT: ScratchPadDraft = {
  activeDocumentId: DEFAULT_SCRATCH_DOCUMENT.id,
  documents: [DEFAULT_SCRATCH_DOCUMENT],
  fontSize: DEFAULT_FONT_SIZE,
}

const createScratchDocument = (documents: ScratchDocument[]): ScratchDocument => {
  const highestDocumentNumber = documents.reduce((highest, document) => {
    const match = /^(?:文本|Text) (\d+)$/.exec(document.name)
    return match ? Math.max(highest, Number(match[1])) : highest
  }, 0)

  return {
    id: `scratch-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    name: t("文本 {value0}", { value0: highestDocumentNumber + 1 }),
    panes: [createPane()],
  }
}

const isScratchPane = (value: unknown): value is ScratchPane => {
  if (!value || typeof value !== 'object') return false

  const pane = value as Partial<ScratchPane>
  return typeof pane.id === 'string'
    && typeof pane.content === 'string'
    && typeof pane.language === 'string'
    && (pane.fileName === undefined || typeof pane.fileName === 'string')
}

const normalizeDocument = (value: unknown): ScratchDocument | null => {
  if (!value || typeof value !== 'object') return null

  const document = value as Partial<ScratchDocument> & Partial<LegacyScratchDocument>
  if (typeof document.id !== 'string' || typeof document.name !== 'string') return null

  if (Array.isArray(document.panes)) {
    const panes = document.panes.filter(isScratchPane).slice(0, MAX_PANES)
    return panes.length ? { id: document.id, name: document.name, panes } : null
  }

  if (typeof document.content === 'string' && typeof document.language === 'string') {
    return {
      id: document.id,
      name: document.name,
      panes: [createPane(document.content, document.language)],
    }
  }

  return null
}

const normalizeFontSize = (fontSize: unknown): number => {
  if (typeof fontSize !== 'number' || Number.isNaN(fontSize)) return DEFAULT_FONT_SIZE
  return Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(fontSize)))
}

const normalizeScratchPadDraft = (savedDraft: unknown): ScratchPadDraft => {
  const defaultDraft = { ...DEFAULT_SCRATCH_PAD_DRAFT, documents: DEFAULT_SCRATCH_PAD_DRAFT.documents.map((document) => ({ ...document, name: t("文本 {value0}", { value0: 1 }) })) }
  if (!savedDraft || typeof savedDraft !== 'object') return defaultDraft

  const draft = savedDraft as Partial<ScratchPadDraft> & Partial<LegacyScratchPadDraft>
  if (Array.isArray(draft.documents)) {
    const documents = draft.documents
      .map(normalizeDocument)
      .filter((document): document is ScratchDocument => document !== null)
    if (documents.length) {
      const activeDocumentId = documents.some((document) => document.id === draft.activeDocumentId)
        ? draft.activeDocumentId as string
        : documents[0].id
      return { activeDocumentId, documents, fontSize: normalizeFontSize(draft.fontSize) }
    }
  }

  if (typeof draft.content === 'string') {
    return {
      activeDocumentId: DEFAULT_SCRATCH_DOCUMENT.id,
      documents: [{
        id: DEFAULT_SCRATCH_DOCUMENT.id,
        name: DEFAULT_SCRATCH_DOCUMENT.name,
        panes: [createPane(draft.content, 'plaintext')],
      }],
      fontSize: normalizeFontSize(draft.fontSize),
    }
  }

  return defaultDraft
}

const persistScratchDraft = ({ documents, ...draft }: ScratchPadDraft): ScratchPadDraft => ({
  ...draft,
  documents: documents.map((document) => ({
    ...document, panes: document.panes.map((pane) => pane.fileName ? { ...pane, content: '' } : pane),
  })),
})
const migrateScratchDraft = (value: unknown) => persistScratchDraft(normalizeScratchPadDraft(value))

const ScratchPad = ({ editorLoad, initialDraft, initialSnapshot, temporary }: DraftProps<ScratchPadDraft>) => {
  useLocale()
  const { monacoTheme } = useAppTheme()
  const [documents, setDocuments] = useState(initialDraft.documents)
  const [activeDocumentId, setActiveDocumentId] = useState(initialDraft.activeDocumentId)
  const [fontSize, setFontSize] = useState(initialDraft.fontSize)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [selectedPaneIds, setSelectedPaneIds] = useState<Record<string, string>>({})
  const [saveRequest, setSaveRequest] = useState<SaveFileRequest | null>(null)
  const [closeRequest, setCloseRequest] = useState<ScratchClose>()
  const [paneBindings, setPaneBindings] = useState<Record<string, EditorLanguageBinding>>({})
  const paneContainer = useRef<HTMLDivElement>(null)
  const [dividers, setDividers] = useState<Record<number, number[]>>({})
  const fileInputRef = useRef<HTMLInputElement>(null)
  const tabListRef = useRef<HTMLDivElement>(null)
  const localFiles = useLocalFiles()
  const pendingLoads = useRef(new Set<symbol>())
  useEffect(() => {
    const requests = pendingLoads.current
    return () => requests.clear()
  }, [])
  const paneIdsKey = documents.flatMap((document) => document.panes.map((pane) => pane.id)).join('\n')
  useEffect(() => {
    const liveIds = new Set(paneIdsKey.split('\n'))
    setPaneBindings((current) => Object.fromEntries(Object.entries(current).filter(([id]) => liveIds.has(id))))
  }, [paneIdsKey])
  const activeDocument = documents.find((document) => document.id === activeDocumentId) ?? documents[0]
  const { panes } = activeDocument
  const boundaries = dividers[panes.length] ?? Array.from({ length: panes.length + 1 }, (_, i) => 100 * i / panes.length)
  const languageInputs = useMemo(() => panes.map((pane) => ({ ...pane, filename: pane.fileName, id: `${activeDocument.id}/${pane.id}` })), [activeDocument.id, panes])
  const detectedLanguages = useDetectedLanguages(languageInputs)
  const registerMonaco = useMonacoModels(documents.flatMap((document) => document.panes.map((pane) => modelPath('scratch', document.id, pane.id))))
  const selectedPaneIndex = Math.max(0, panes.findIndex((pane) => pane.id === selectedPaneIds[activeDocument.id]))
  const selectedPane = panes[selectedPaneIndex]
  const selectedFile = localFiles.files[selectedPane.id]
  const hasUnsavedFile = (pane: ScratchPane) => {
    return Boolean(pane.fileName && fileSources.isDirty({ key: pane.id, name: pane.fileName, content: pane.content, sourceId: pane.sourceId }))
  }
  const isSavingPane = (pane: ScratchPane) => localFiles.savingFile !== null && localFiles.savingFile === localFiles.files[pane.id]
  const { showToast } = useToast()

  const sources = documents.flatMap(({ panes }) => panes.flatMap(({ id, content, fileName, sourceId }) => (
    fileName ? [{ key: id, name: fileName, content, sourceId }] : []
  )))
  const fileSources = useLocalFileSources(sources, localTextFileLimits.scratch, (source, file, sourceId) => {
    if ('handle' in file) localFiles.bind(source.key, file)
    else localFiles.remove(source.key)
    setDocuments((current) => current.map((document) => ({ ...document, panes: document.panes.map((pane) => (
      pane.id === source.key ? { ...pane, fileName: file.name, content: file.content, sourceId } : pane
    )) })))
  }, localFiles.reportLoadError, localFiles.files, { temporary, activeKey: activeDocumentId, savingFile: localFiles.savingFile })
  const selectedSource = sources.find(({ key }) => key === selectedPane.id)
  const selectedMissing = selectedSource && fileSources.status(selectedSource) === 'missing'
  const draft = useMemo(() => persistScratchDraft({ activeDocumentId, documents, fontSize }), [activeDocumentId, documents, fontSize])
  const clearSavedDraft = useDraftPersistence(SCRATCH_PAD_DRAFT_KEY, draft, draft, {
    initialSnapshot, temporary,
    migrate: migrateScratchDraft,
    restore: (saved) => {
      const next = normalizeScratchPadDraft(saved)
      const removedFiles = fileSources.restoreBindings((retain) => {
        for (const { panes } of next.documents) for (const pane of panes) {
          pane.content = retain(pane.id, pane.fileName, pane.sourceId) ?? pane.content
        }
      })
      if (!removedFiles) return
      if (removedFiles.length) localFiles.remove(...removedFiles)
      pendingLoads.current.clear()
      setDocuments(next.documents)
      setActiveDocumentId(next.activeDocumentId)
      setFontSize(next.fontSize)
      setSaveRequest(null)
      setCloseRequest(undefined)
    },
  })

  useEscapeToClose(isFullscreen, () => setIsFullscreen(false))

  useEffect(() => {
    const tabList = tabListRef.current
    const activeTab = tabList?.querySelector('[role="tab"][aria-selected="true"]')
    if (!tabList || !activeTab) return

    const revealActiveTab = () => {
      const listBounds = tabList.getBoundingClientRect()
      const tabBounds = activeTab.getBoundingClientRect()
      if (tabBounds.left < listBounds.left) tabList.scrollLeft += tabBounds.left - listBounds.left
      else if (tabBounds.right > listBounds.right) tabList.scrollLeft += tabBounds.right - listBounds.right
    }
    revealActiveTab()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(revealActiveTab)
    observer.observe(tabList)
    observer.observe(activeTab)
    return () => observer.disconnect()
  }, [activeDocumentId, isFullscreen])

  const updateActiveDocument = useCallback((updater: (document: ScratchDocument) => ScratchDocument) => {
    setDocuments((currentDocuments) => currentDocuments.map((document) => (
      document.id === activeDocumentId ? updater(document) : document
    )))
  }, [activeDocumentId])

  const updatePane = useCallback((paneId: string, updates: Partial<Omit<ScratchPane, 'id'>>) => {
    updateActiveDocument((document) => ({
      ...document,
      panes: document.panes.map((pane) => (
        pane.id === paneId ? { ...pane, ...updates } : pane
      )),
    }))
  }, [updateActiveDocument])

  const addPane = () => {
    updateActiveDocument((document) => {
      if (document.panes.length >= MAX_PANES) return document
      return { ...document, panes: [...document.panes, createPane()] }
    })
  }

  const removePane = (paneId: string) => {
    if (panes.length <= 1) return
    const pane = panes.find((item) => item.id === paneId)
    if (!pane || isSavingPane(pane)) return
    if (hasUnsavedFile(pane)) {
      setCloseRequest({ documentId: activeDocument.id, paneId })
      return
    }
    discardPane(activeDocument.id, paneId)
  }

  const discardPane = (documentId: string, paneId: string) => {
    localFiles.remove(paneId)
    setDocuments((current) => current.map((document) => document.id === documentId
      ? { ...document, panes: document.panes.filter((pane) => pane.id !== paneId) }
      : document))
  }

  const clearAllPanes = () => {
    updateActiveDocument((document) => ({
      ...document,
      panes: document.panes.map((pane) => ({ ...pane, content: '' })),
    }))
  }

  const addDocument = () => {
    const document = createScratchDocument(documents)
    setDocuments((currentDocuments) => [...currentDocuments, document])
    setActiveDocumentId(document.id)
  }

  const addFileDocument = (name: string, content: string, opened?: OpenLocalFile) => {
    const pane = { ...createPane(content), fileName: name, sourceId: fileSources.remember(opened ?? { name, content }) }
    const document: ScratchDocument = {
      id: `scratch-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      name,
      panes: [pane],
    }
    if (opened) localFiles.bind(pane.id, opened)
    setDocuments((currentDocuments) => [...currentDocuments, document])
    setActiveDocumentId(document.id)
  }

  const loadFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const request = Symbol()
    pendingLoads.current.add(request)
    try {
      const content = await readLocalTextFile(file, localTextFileLimits.scratch)
      if (pendingLoads.current.has(request)) addFileDocument(file.name, content)
    } catch (error) {
      localFiles.reportLoadError(error)
    } finally { pendingLoads.current.delete(request) }
  }

  const chooseFile = async () => {
    if (pendingLoads.current.size) return
    if (!supportsFileWriteback()) {
      fileInputRef.current?.click()
      return
    }
    const request = Symbol()
    pendingLoads.current.add(request)
    try {
      const opened = await openLocalFile(localTextFileLimits.scratch)
      if (pendingLoads.current.has(request)) addFileDocument(opened.name, opened.content, 'handle' in opened ? opened : undefined)
    } catch (error) {
      if (pendingLoads.current.has(request) && fileErrorName(error) === 'SecurityError') fileInputRef.current?.click()
      else if (pendingLoads.current.has(request)) localFiles.reportLoadError(error)
    } finally { pendingLoads.current.delete(request) }
  }

  const closeDocument = (documentId: string) => {
    const document = documents.find((item) => item.id === documentId)
    if (!document || documents.length === 1 || document.panes.some(isSavingPane)) return
    if (document.panes.some(hasUnsavedFile)) {
      setCloseRequest({ documentId })
      return
    }
    discardDocument(documentId)
  }

  const discardDocument = (documentId: string) => {
    const currentIndex = documents.findIndex((document) => document.id === documentId)
    const nextActiveDocument = documents[currentIndex + 1] ?? documents[currentIndex - 1]
    if (currentIndex < 0 || !nextActiveDocument) return
    localFiles.remove(...documents[currentIndex].panes.map((pane) => pane.id))
    setDocuments((currentDocuments) => currentDocuments.filter((document) => document.id !== documentId))
    if (documentId === activeDocumentId) {
      setActiveDocumentId(nextActiveDocument.id)
    }
    requestAnimationFrame(() => tabListRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus())
  }

  const confirmClose = () => {
    if (!closeRequest) return
    const { documentId, paneId } = closeRequest
    if (paneId) discardPane(documentId, paneId)
    else discardDocument(documentId)
    setCloseRequest(undefined)
  }

  const zoomIn = () => setFontSize((size) => Math.min(MAX_FONT_SIZE, size + 1))
  const zoomOut = () => setFontSize((size) => Math.max(MIN_FONT_SIZE, size - 1))
  const resetZoom = () => setFontSize(DEFAULT_FONT_SIZE)

  const copyPane = async (pane: ScratchPane) => {
    const success = await writeTextToClipboard(pane.content)
    if (success) {
      showToast(t("已复制到剪贴板"))
    } else {
      showToast(t("复制失败"), 'error')
    }
  }

  const formatPaneCurl = (pane: ScratchPane) => {
    const editor = paneBindings[pane.id]?.editor
    const model = editor?.getModel()
    if (!editor || !model || model.isDisposed() || model.uri.toString() !== modelPath('scratch', activeDocument.id, pane.id)) return
    try {
      const content = editor.getValue()
      const formatted = formatCurl(content)
      if (formatted === content) { showToast(t("已是格式化后的内容"), 'info'); return }
      editor.pushUndoStop()
      editor.executeEdits('format-curl', [{ range: model.getFullModelRange(), text: formatted, forceMoveMarkers: true }])
      editor.pushUndoStop()
      editor.focus()
      showToast(t("格式化成功"))
    } catch (error) {
      showToast(error instanceof Error ? error.message : t("格式化失败，已保留原文"), 'error')
    }
  }

  const selectPane = (paneId: string) => {
    setSelectedPaneIds((current) => current[activeDocument.id] === paneId
      ? current
      : { ...current, [activeDocument.id]: paneId })
  }

  const downloadPane = (pane: ScratchPane, index: number) => {
    setSaveRequest({
      content: localFiles.files[pane.id]?.hasBom ? `\ufeff${pane.content}` : pane.content,
      defaultFilename: pane.fileName ?? `${activeDocument.name}-栏 ${index + 1}.txt`,
      mimeType: 'text/plain;charset=utf-8',
    })
  }

  const handlePaneSave = (event: KeyboardEvent, pane: ScratchPane, index: number) => {
    if (event.nativeEvent.isComposing || event.altKey || event.shiftKey || !(event.metaKey || event.ctrlKey)
      || event.key.toLowerCase() !== 's' || !pane.fileName) return
    event.preventDefault()
    event.stopPropagation()
    if (event.repeat) return
    const source = sources.find(({ key }) => key === pane.id)
    if (localFiles.files[pane.id]) {
      if (!fileSources.busy && (!source || fileSources.status(source) !== 'missing')) void localFiles.save(pane.id, pane.content)
    } else downloadPane(pane, index)
  }

  const totalChars = panes.reduce((sum, pane) => sum + pane.content.length, 0)

  const toolbar = (
    <div className="scratch-toolbar">
      <button onClick={addPane} className="btn btn-secondary" disabled={panes.length >= MAX_PANES}>{t('＋ 分栏')}</button>
      <ToolOptions label={t('编辑选项')}>
      <div className="scratch-zoom-control" role="group" aria-label={t("字号缩放")}>
        <button
          onClick={zoomOut}
          className="btn btn-secondary"
          disabled={fontSize <= MIN_FONT_SIZE}
          aria-label={t('缩小')}
          title={t("缩小字号")}
        >
          −</button>
        <span className="scratch-font-size" title={t("当前字号")}>{fontSize}px</span>
        <button
          onClick={zoomIn}
          className="btn btn-secondary"
          disabled={fontSize >= MAX_FONT_SIZE}
          aria-label={t('放大')}
          title={t("放大字号")}
        >
          ＋</button>
        <button
          onClick={resetZoom}
          aria-label={t('默认字号')}
          className="btn btn-secondary"
          title={t("恢复默认字号（{value0}px）", { value0: DEFAULT_FONT_SIZE })}
        >
          ↺</button>
      </div>
      {!temporary && <>
        <hr className="tool-options-divider" />
        <button type="button" className="btn btn-secondary" onClick={clearSavedDraft}>{t("清除已保存草稿")}</button>
      </>}
      </ToolOptions>
      <button onClick={clearAllPanes} className="btn btn-danger">{t("清空")}</button>
    </div>
  )

  const fileActions = (
    <div className="panel-actions scratch-file-actions">
      <button type="button" onClick={chooseFile} className="btn-small" title={t("加载本地文件")}>
        {t("加载文件")}</button>
      <LocalFileSave file={selectedFile} content={selectedPane.content} label={t("保存到原文件")}
        saving={isSavingPane(selectedPane)} disabled={Boolean(fileSources.busy) || localFiles.savingFile !== null || Boolean(selectedMissing)}
        onSave={() => localFiles.save(selectedPane.id, selectedPane.content)} />
      <button
        type="button"
        onClick={() => downloadPane(selectedPane, selectedPaneIndex)}
        className="btn-small"
        title={selectedPane.fileName ? t("下载副本") : t("保存栏 {value0} 到本地文件", { value0: selectedPaneIndex + 1 })}
      >
        {selectedPane.fileName ? t("下载副本") : t("保存本栏")}</button>
      <small className="scratch-char-count">{totalChars.toLocaleString()} {t("字符")}</small>
      <button
        type="button"
        onClick={() => setIsFullscreen((value) => !value)}
        className="btn-small btn-fullscreen"
        title={isFullscreen ? t("退出全屏") : t("浏览器内全屏")}
      >
        {isFullscreen ? t("⤓ 退出全屏") : t("⛶ 全屏")}
      </button>
    </div>
  )

  return (
    <ToolLayout
      temporary={temporary}
      className={`scratch-pad ${isFullscreen ? 'fullscreen-mode' : ''}`}
      title={t("临时文本输入")}
      actions={toolbar}
      hideHeader={isFullscreen}
    >
      {!isFullscreen && (
        <div className="scratch-tabs document-tabs">
          <div className="scratch-tab-strip">
            <div ref={tabListRef} className="document-tab-list" role="tablist" onKeyDown={navigateDocumentTabs} aria-label={t("临时文本")}>
              {documents.map((document) => (
                <DocumentTab
                  key={document.id}
                  prefix="scratch"
                  name={document.name}
                  selected={document.id === activeDocumentId}
                  dirty={document.panes.some(hasUnsavedFile)}
                  closeDisabled={document.panes.some(isSavingPane)}
                  fileActions={document.panes.flatMap((pane) => {
                    const source = sources.find(({ key }) => key === pane.id)
                    return source ? [fileSources.fileTabAction(source, isSavingPane(pane))] : []
                  })}
                  onSelect={() => setActiveDocumentId(document.id)}
                  onRename={(name) => setDocuments((current) => current.map((item) => item.id === document.id ? { ...item, name } : item))}
                  onClose={documents.length > 1 ? () => closeDocument(document.id) : undefined}
                />
              ))}
            </div>
            <button type="button" className="btn-small scratch-tab-add document-tab-add" onClick={addDocument}>
              {t("新建文本")}</button>
          </div>
          {fileActions}
        </div>
      )}
      <div className={`editor-panel scratch-editor-panel ${isFullscreen ? 'fullscreen-panel' : ''}`}>
        <input ref={fileInputRef} type="file" hidden aria-label={t("选择本地文件")} onChange={loadFile} />
        {isFullscreen && <div className="panel-header">
          <span>{t("输入")}</span>
          {fileActions}
        </div>}
        <div
          ref={paneContainer}
          className="scratch-editor-body"
          style={{ gridTemplateColumns: panes.map((_, i) => `minmax(0, ${boundaries[i + 1] - boundaries[i]}fr)`).join(' ') }}
        >
          {panes.map((pane, index) => (
            <div
              className={`scratch-pane${pane.id === selectedPane.id ? ' is-active' : ''}`}
              key={pane.id}
              onPointerDownCapture={() => selectPane(pane.id)}
              onFocusCapture={() => selectPane(pane.id)}
              onKeyDownCapture={(event) => handlePaneSave(event, pane, index)}
            >
              <div className="panel-header scratch-pane-header">
                <span className="scratch-pane-label">{t("栏")}{index + 1}</span>
                <select
                  value={pane.language}
                  onChange={(e) => updatePane(pane.id, { language: e.target.value })}
                  aria-label={t("栏 {value0} 语言", { value0: index + 1 })}
                >
                  {editorLanguages.map((option) => (
                    <option key={option.value} value={option.value}>{option.value === 'auto' && pane.language === 'auto' ? t("自动 · {value0}", { value0: t(editorLanguages.find((item) => item.value === detectedLanguages[`${activeDocument.id}/${pane.id}`])?.label ?? '纯文本') }) : t(option.label)}</option>
                  ))}
                </select>
                <button
                  onClick={() => copyPane(pane)}
                  className="btn-small"
                  disabled={!pane.content}
                  title={t("复制栏 {value0}", { value0: index + 1 })}
                >
                  {t("复制")}</button>
                {isCurlCommand(pane.content) ? <button
                  type="button"
                  onClick={() => formatPaneCurl(pane)}
                  className="btn-small"
                  disabled={!paneBindings[pane.id]}
                  aria-label={t("栏 {value0}格式化 curl", { value0: index + 1 })}
                  title={t("格式化 curl，保留参数内容和顺序")}
                >{t("格式化")}</button> : <EditorLanguageTools
                  binding={paneBindings[pane.id]}
                  language={detectedLanguages[`${activeDocument.id}/${pane.id}`]}
                  path={modelPath('scratch', activeDocument.id, pane.id)}
                  label={t("栏 {value0}", { value0: index + 1 })}
                />}
                {panes.length > 1 && (
                  <button
                    onClick={() => removePane(pane.id)}
                    disabled={isSavingPane(pane)}
                    className="scratch-pane-close"
                    aria-label={t("关闭栏 {value0}", { value0: index + 1 })}
                    title={t("关闭栏 {value0}", { value0: index + 1 })}
                  >
                    ×
                  </button>
                )}
              </div>
              {index > 0 && <SplitPaneDivider
                containerRef={paneContainer}
                label={t('调整第 {value0} 栏和下一栏的宽度', { value0: index })}
                ratio={boundaries[index]}
                minRatio={boundaries[index - 1] + 20}
                maxRatio={boundaries[index + 1] - 20}
                resetRatio={100 * index / panes.length}
                onRatioChange={(ratio) => setDividers({ ...dividers, [panes.length]: boundaries.map((value, i) => i === index ? ratio : value) })}
              />}
              <div className="scratch-pane-editor">
                {editorLoad && editorLoad.status !== 'ready' ? <EditorLoading {...editorLoad} /> : <Editor
                  height="100%"
                  path={modelPath('scratch', activeDocument.id, pane.id)}
                  keepCurrentModel
                  onMount={(editor, monaco) => {
                    registerMonaco(monaco)
                    setPaneBindings((current) => ({ ...current, [pane.id]: { editor, monaco } }))
                  }}
                  language={detectedLanguages[`${activeDocument.id}/${pane.id}`]}
                  value={pane.content}
                  loading={<div className="monaco-loading">{t("编辑器加载中")}</div>}
                  onChange={(value) => updatePane(pane.id, { content: value ?? '' })}
                  theme={monacoTheme}
                  options={{
                    ...languageEditorOptions,
                    minimap: { enabled: false },
                    fontSize,
                    wordWrap: 'on',
                    automaticLayout: true,
                    scrollBeyondLastLine: false,
                    ariaLabel: t("临时文本栏 {value0}", { value0: index + 1 }),
                  }}
                />}
              </div>
              <EditorStatusBar text={pane.content} label={t("临时文本栏 {value0}", { value0: index + 1 })}>
                {pane.fileName && !localFiles.files[pane.id] && <span role="status" title={t("未连接原文件，可下载副本")}>{t("未连接原文件，可下载副本")}</span>}
              </EditorStatusBar>
            </div>
          ))}
        </div>
      </div>
      <LocalFileReload files={fileSources} />
      {saveRequest && <SaveFileDialog {...saveRequest} onClose={() => setSaveRequest(null)} />}
      {closeRequest && <WorkspaceConfirm title={t('有未保存的文件')}
        description={t('关闭将丢弃尚未写回原文件的修改。')} onCancel={() => setCloseRequest(undefined)} busy={false}>
        <button type="button" className="btn btn-danger" onClick={confirmClose}>{t('丢弃并关闭')}</button>
      </WorkspaceConfirm>}
    </ToolLayout>
  )
}

const ScratchPadPage = withInitialDraft(SCRATCH_PAD_DRAFT_KEY, normalizeScratchPadDraft, ScratchPad)
export default ScratchPadPage
