import { t, useLocale } from '../i18n'
import EditorStatusBar from '../components/EditorStatusBar'
import EditorLoading from '../components/EditorLoading'
import LocalFileReload from '../components/LocalFileReload'
import { useLocalFileSources } from '../hooks/useLocalFileSources'
import { useDraftPersistence } from '../hooks/useDraftPersistence'
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type MouseEvent,
} from 'react'
import Editor from '@monaco-editor/react'
import type { editor as MonacoEditorNamespace } from 'monaco-editor'
import { withInitialDraft, type DraftProps } from '../components/withInitialDraft'
import { navigateDocumentTabs } from '../utils/documentTabs'
import DocumentTab from '../components/DocumentTab'
import LocalFileSave from '../components/LocalFileSave'
import SplitPaneDivider from '../components/SplitPaneDivider'
import {
  getSplitPaneGridStyle,
  usePersistentSplitRatio,
} from '../hooks/useSplitPane'
import { useEscapeToClose } from '../hooks/useEscapeToClose'
import { useLocalFiles } from '../hooks/useLocalFiles'
import { useMermaidPreview, type RenderMode } from '../hooks/useMermaidPreview'
import { modelPath, useMonacoModels } from '../hooks/useMonacoModels'
import { useToast } from '../components/toastContext'
import ToolLayout from '../components/ToolLayout'
import ToolOptions from '../components/ToolOptions'
import { useAppTheme } from '../themeContext'
import { downloadMarkdownHtml, downloadMermaidPng, downloadMermaidSvg } from '../utils/mermaidExport'
import { getDroppedFileHandle, LocalFileError, localTextFileLimits, openLocalFile, readLocalFile, readLocalTextFile, supportsFileWriteback, type LoadedTextFile, type OpenLocalFile } from '../utils/localFile'
import { DEFAULT_MARKDOWN_CODE } from '../utils/markdownExample'
import { downloadFile } from '../utils/downloadFile'
import { attachDragPan, attachZoomable, DIAGRAM_ZOOM_MIN as MIN_ZOOM, DIAGRAM_ZOOM_MAX as MAX_ZOOM, DIAGRAM_ZOOM_STEP as ZOOM_STEP } from '../utils/mermaidBlockViewer'
import type { MarkdownLayout } from '../utils/markdownRenderer'
import { syncMarkdownScroll } from '../utils/markdownScroll'
import { decodeFragment, jumpToMarkdownAnchor } from '../utils/markdownAnchors'
import './MermaidRenderer.css'
import '../styles/markdownPreview.css'

const MERMAID_DRAFT_KEY = 'dev-tools:mermaid-renderer:draft'
const MERMAID_SPLIT_RATIO_KEY = 'dev-tools:mermaid-renderer:split-ratio'
const SUPPORTED_TEXT_EXTENSIONS = ['.md', '.markdown', '.mmd', '.mermaid', '.txt']
const createDocumentId = () => `mermaid-${Date.now()}-${Math.random().toString(36).slice(2)}`

type MermaidDocument = {
  id: string
  name: string
  code: string
  mode: RenderMode
  markdownLayout: MarkdownLayout
  sourceName: string
  sourceId?: string
  zoom: number
}

type MermaidDraft = {
  activeDocumentId: string
  documents: MermaidDocument[]
}

const MODE_OPTIONS: Array<{ value: RenderMode; label: string }> = [
  { value: 'auto', label: '自动' },
  { value: 'mermaid', label: 'Mermaid' },
  { value: 'markdown', label: 'Markdown' },
]

const EXPORT_ERRORS = {
  svg: '导出 SVG 失败，请重试',
  png: '导出 PNG 失败，请重试',
  html: '导出 HTML 失败，请重试',
}

const LAYOUT_OPTIONS: Array<{ value: MarkdownLayout; label: string; title: string }> = [
  { value: 'full', label: '铺满', title: '内容从左侧铺满显示' },
  { value: 'centered', label: '居中', title: '内容居中显示（限制最大宽度）' },
]

export const DEFAULT_MERMAID_CODE = `flowchart LR
  A[Enter Mermaid code] --> B{Valid syntax?}
  B -->|Yes| C[Render SVG diagram]
  B -->|No| D[Show error]
  D --> A`

const EMPTY_DOCUMENT: MermaidDocument = {
  id: 'mermaid-1',
  name: 'Mermaid 1',
  code: '',
  mode: 'auto',
  markdownLayout: 'full',
  sourceName: '',
  zoom: 100,
}

const isMermaidDocument = (value: unknown): value is MermaidDocument => {
  if (!value || typeof value !== 'object') return false
  const document = value as Partial<MermaidDocument>
  return typeof document.id === 'string'
    && Boolean(document.id)
    && typeof document.name === 'string'
    && typeof document.code === 'string'
    && MODE_OPTIONS.some(({ value }) => value === document.mode)
    && LAYOUT_OPTIONS.some(({ value }) => value === document.markdownLayout)
    && typeof document.sourceName === 'string'
    && typeof document.zoom === 'number'
    && document.zoom >= MIN_ZOOM && document.zoom <= MAX_ZOOM
}

const normalizeMermaidDraft = (saved: unknown): MermaidDraft => {
  if (saved && typeof saved === 'object') {
    const draft = saved as Partial<MermaidDraft>
    if (Array.isArray(draft.documents)) {
      const documents = draft.documents.filter(isMermaidDocument)
      if (documents.length) {
        const active = documents.find(({ id }) => id === draft.activeDocumentId) ?? documents[0]
        return { activeDocumentId: active.id, documents }
      }
    }
  }
  return {
    activeDocumentId: EMPTY_DOCUMENT.id,
    documents: [{ ...EMPTY_DOCUMENT, code: typeof saved === 'string' ? saved : DEFAULT_MERMAID_CODE }],
  }
}

const persistMermaidDraft = ({ documents, ...draft }: MermaidDraft): MermaidDraft => ({
  ...draft, documents: documents.map((document) => document.sourceName ? { ...document, code: '' } : document),
})
const migrateMermaidDraft = (value: unknown) => persistMermaidDraft(normalizeMermaidDraft(value))

const MermaidRenderer = ({ editorLoad, initialDraft, initialSnapshot, temporary }: DraftProps<MermaidDraft>) => {
  const locale = useLocale()
  const { theme, monacoTheme } = useAppTheme()
  const [documents, setDocuments] = useState(initialDraft.documents)
  const [activeDocumentId, setActiveDocumentId] = useState(initialDraft.activeDocumentId)
  const activeDocument = documents.find(({ id }) => id === activeDocumentId) ?? documents[0]
  const { code, mode, markdownLayout, sourceName, zoom } = activeDocument
  const localFiles = useLocalFiles()
  const activeFile = localFiles.files[activeDocument.id]
  const editorPath = modelPath('mermaid', activeDocument.id, 'source')
  const registerMonaco = useMonacoModels(documents.map(({ id }) => modelPath('mermaid', id, 'source')))
  const tabListRef = useRef<HTMLDivElement>(null)
  const focusActiveTabRef = useRef(false)
  const {
    inputFormat,
    activeFormat,
    svg,
    html,
    error,
    loadFailed,
    isRendering,
    canExportDiagram,
    canExportHtml,
    markdownPreviewRef,
    markdownRevision,
    renderContent,
    clearPreview: resetPreview,
  } = useMermaidPreview({ documentId: activeDocument.id, code, mode, theme, locale }, true)
  const startEditor = editorLoad?.status === 'idle' ? editorLoad.start : undefined
  const canStartEditor = !code.trim() || !inputFormat || Boolean(svg || html || error)
  useEffect(() => {
    if (canStartEditor) startEditor?.()
  }, [canStartEditor, startEditor])
  const [isExporting, setIsExporting] = useState(false)
  const [splitRatio, setSplitRatio] = usePersistentSplitRatio(MERMAID_SPLIT_RATIO_KEY)
  const previewBodyRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const zoomView = useRef<ReturnType<typeof attachZoomable>>(undefined)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const fileReadSequenceRef = useRef(0)
  const workspaceRef = useRef<HTMLDivElement>(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [syncScroll, setSyncScroll] = useState(true)
  const scrollSync = useRef<ReturnType<typeof syncMarkdownScroll>>(undefined)
  const [isFileDragging, setIsFileDragging] = useState(false)
  const { showToast } = useToast()
  const [editorState, setEditorState] = useState<{
    editor: MonacoEditorNamespace.IStandaloneCodeEditor
    monaco: Parameters<NonNullable<import('@monaco-editor/react').EditorProps['onMount']>>[1]
  } | null>(null)
  const renderContentRef = useRef(renderContent)
  useLayoutEffect(() => { renderContentRef.current = renderContent }, [renderContent])

  useLayoutEffect(() => {
    const editor = editorState?.editor
    const body = previewBodyRef.current
    const content = markdownPreviewRef.current
    if (!syncScroll || isFullscreen || !markdownRevision || !editor?.onDidScrollChange || !body || !content) return
    const sync = syncMarkdownScroll(editor, body, content)
    scrollSync.current = sync
    return () => {
      scrollSync.current = undefined
      sync.dispose()
    }
  }, [editorState, markdownPreviewRef, markdownRevision, syncScroll, isFullscreen])

  useEffect(() => {
    const monaco = editorState?.monaco
    const model = editorState?.editor.getModel()
    if (!monaco || !model) return
    const match = /(?:Parse error on line|line)\s+(\d+)/i.exec(error)
    const line = Math.min(model.getLineCount(), Math.max(1, Number(match?.[1] ?? 1)))
    monaco.editor.setModelMarkers(model, 'mermaid-renderer', error && !loadFailed && activeFormat === 'mermaid' ? [{
      severity: monaco.MarkerSeverity.Error,
      message: error,
      startLineNumber: line,
      endLineNumber: line,
      startColumn: 1,
      endColumn: model.getLineMaxColumn(line),
    }] : [])
  }, [activeDocumentId, error, loadFailed, activeFormat, code, editorState])

  const sources = documents.flatMap(({ id, sourceName, code, sourceId }) => (
    sourceName ? [{ key: id, name: sourceName, content: code, sourceId }] : []
  ))
  const fileSources = useLocalFileSources(sources, localTextFileLimits.markdown, (source, file, sourceId) => {
    if ('handle' in file) localFiles.bind(source.key, file)
    else localFiles.remove(source.key)
    if (source.key === activeDocumentId) clearPreview()
    setDocuments((current) => current.map((document) => document.id === source.key
      ? { ...document, sourceName: file.name, code: file.content, sourceId } : document))
  }, localFiles.reportLoadError, localFiles.files, { temporary, activeKey: activeDocumentId, savingFile: localFiles.savingFile, validate: (file) => {
    if (!acceptsFile(file.name)) return false
    if (!file.content.includes('\0')) return true
    showToast(t('读取文件失败：{value0}', { value0: file.name }), 'error')
    return false
  } })
  const activeSource = sources.find(({ key }) => key === activeDocumentId)
  const activeMissing = activeSource && fileSources.status(activeSource) === 'missing'
  const draft = useMemo(() => persistMermaidDraft({ activeDocumentId, documents }), [activeDocumentId, documents])
  const clearSavedDraft = useDraftPersistence(MERMAID_DRAFT_KEY, draft, draft, {
    initialSnapshot, temporary,
    migrate: migrateMermaidDraft,
    restore: (saved) => {
      const next = normalizeMermaidDraft(saved)
      const removedFiles = fileSources.restoreBindings((retain) => {
        for (const document of next.documents) {
          document.code = retain(document.id, document.sourceName, document.sourceId) ?? document.code
        }
      })
      if (!removedFiles) return
      if (removedFiles.length) localFiles.remove(...removedFiles)
      const nextActive = next.documents.find(({ id }) => id === next.activeDocumentId)
      if (nextActive?.id !== activeDocumentId || nextActive.code !== code || nextActive.mode !== mode) {
        fileReadSequenceRef.current += 1
        setIsFileDragging(false)
        clearPreview()
      }
      setDocuments(next.documents)
      setActiveDocumentId(next.activeDocumentId)
    },
  })

  useEffect(() => () => {
    fileReadSequenceRef.current += 1
  }, [])

  useEscapeToClose(isFullscreen, () => setIsFullscreen(false))

  useEffect(() => {
    const list = tabListRef.current
    const tab = list?.querySelector<HTMLElement>('.document-tab.is-active')
    if (!list || !tab) return

    const listBounds = list.getBoundingClientRect()
    const tabBounds = tab.getBoundingClientRect()
    if (tabBounds.left < listBounds.left) list.scrollLeft += tabBounds.left - listBounds.left
    else if (tabBounds.right > listBounds.right) list.scrollLeft += tabBounds.right - listBounds.right

    if (focusActiveTabRef.current) {
      focusActiveTabRef.current = false
      tab.querySelector<HTMLButtonElement>('[role="tab"]')?.focus({ preventScroll: true })
    }
  }, [activeDocumentId, documents.length, isFullscreen])

  const updateDocument = (id: string, updates: Partial<Omit<MermaidDocument, 'id'>>) => {
    setDocuments((current) => current.map((item) => item.id === id ? { ...item, ...updates } : item))
  }

  const clearPreview = () => {
    resetPreview()
  }

  const selectDocument = (id: string) => {
    if (id === activeDocumentId) return
    fileReadSequenceRef.current += 1
    setIsFileDragging(false)
    clearPreview()
    setActiveDocumentId(id)
  }

  const appendDocument = (name: string, file?: LoadedTextFile | OpenLocalFile) => {
    const id = createDocumentId()
    if (file && 'handle' in file) localFiles.bind(id, file)
    const sourceId = file && fileSources.remember(file)
    setDocuments((current) => [...current, { ...EMPTY_DOCUMENT, id, name, code: file?.content ?? '', sourceName: file?.name ?? '', sourceId }])
    focusActiveTabRef.current = true
    selectDocument(id)
  }

  const addDocument = () => {
    const highestNumber = documents.reduce((highest, { name }) => {
      const match = /^Mermaid (\d+)$/.exec(name)
      return match ? Math.max(highest, Number(match[1])) : highest
    }, 0)
    appendDocument(`Mermaid ${highestNumber + 1}`)
  }

  const closeDocument = (id: string) => {
    const index = documents.findIndex((item) => item.id === id)
    if (index < 0) return
    const fallback = documents.length === 1 ? { ...EMPTY_DOCUMENT, id: createDocumentId() } : null
    const next = documents[index + 1] ?? documents[index - 1] ?? fallback
    localFiles.remove(id)
    focusActiveTabRef.current = true
    setDocuments((current) => fallback ? [fallback] : current.filter((item) => item.id !== id))
    if (id === activeDocumentId && next) selectDocument(next.id)
  }

  const changeCode = (value: string) => {
    fileReadSequenceRef.current += 1
    updateDocument(activeDocumentId, { code: value })
  }

  const changeMode = (nextMode: RenderMode) => {
    if (nextMode === mode) return
    updateDocument(activeDocumentId, { mode: nextMode })
  }

  const resetExample = () => {
    changeCode(mode === 'markdown' || (mode === 'auto' && activeFormat === 'markdown')
      ? DEFAULT_MARKDOWN_CODE
      : DEFAULT_MERMAID_CODE)
  }

  const clearCode = () => {
    fileReadSequenceRef.current += 1
    updateDocument(activeDocumentId, { code: '', zoom: 100 })
    clearPreview()
  }

  const acceptsFile = (name: string) => {
    if (!SUPPORTED_TEXT_EXTENSIONS.some((extension) => name.toLowerCase().endsWith(extension))) {
      showToast(t("请选择 Markdown、Mermaid 或文本文件"), 'error')
      return false
    }
    return true
  }

  const loadDocument = (file: LoadedTextFile | OpenLocalFile) => {
    if (file.content.includes('\0')) {
      showToast(t("读取文件失败：{value0}", { value0: file.name }), 'error')
      return
    }
    appendDocument(file.name, file)
    showToast(t("已加载 {value0}", { value0: file.name }))
  }

  const chooseFile = async () => {
    if (!supportsFileWriteback()) {
      fileInputRef.current?.click()
      return
    }
    const sequence = ++fileReadSequenceRef.current
    try {
      const file = await openLocalFile(localTextFileLimits.markdown, { types: [{ accept: { 'text/plain': SUPPORTED_TEXT_EXTENSIONS } }] })
      if (sequence === fileReadSequenceRef.current && acceptsFile(file.name)) loadDocument(file)
    } catch (error) {
      if (sequence === fileReadSequenceRef.current) localFiles.reportLoadError(error)
    }
  }

  const loadTextFile = async (file: File, item?: DataTransferItem) => {
    const sequence = ++fileReadSequenceRef.current
    if (!acceptsFile(file.name)) return
    try {
      if (item) {
        const handle = await getDroppedFileHandle(item)
        if (sequence !== fileReadSequenceRef.current) return
        if (handle) {
          const opened = await readLocalFile(handle, localTextFileLimits.markdown).catch((error: unknown) => {
            if (error instanceof LocalFileError) throw error
            return null
          })
          if (sequence !== fileReadSequenceRef.current) return
          if (opened) {
            if (acceptsFile(opened.name)) loadDocument(opened)
            return
          }
        }
      }
      const content = await readLocalTextFile(file, localTextFileLimits.markdown)
      if (sequence !== fileReadSequenceRef.current) return
      loadDocument({ name: file.name, content: content.replace(/^\uFEFF/, '') })
    } catch (error) {
      if (sequence !== fileReadSequenceRef.current) return
      if (error instanceof LocalFileError) localFiles.reportLoadError(error)
      else showToast(t("读取文件失败：{value0}", { value0: file.name }), 'error')
    }
  }

  const onFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) void loadTextFile(file)
  }

  const onFileDragOver = (event: DragEvent<HTMLElement>) => {
    if (!event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    setIsFileDragging(true)
  }

  const onFileDragLeave = (event: DragEvent<HTMLElement>) => {
    if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
      setIsFileDragging(false)
    }
  }

  const onFileDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault()
    setIsFileDragging(false)
    const file = event.dataTransfer.files[0]
    if (file) void loadTextFile(file, Array.from(event.dataTransfer.items ?? []).find(({ kind }) => kind === 'file'))
  }

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    const body = previewBodyRef.current
    const diagram = canvas?.querySelector('svg')
    if (!svg || !canvas || !body || !diagram) return
    const view = attachZoomable(canvas, diagram)
    zoomView.current = view
    const detachDrag = attachDragPan(body)
    return () => {
      detachDrag()
      view.dispose()
      canvas.style.removeProperty('width')
      canvas.style.removeProperty('height')
      zoomView.current = undefined
    }
  }, [svg, activeDocumentId, isFullscreen])

  useLayoutEffect(() => {
    zoomView.current?.setZoom(zoom)
  }, [svg, activeDocumentId, isFullscreen, zoom])

  const followMarkdownLink = (event: MouseEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || (event.type === 'auxclick' && event.button !== 1)) return
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null
    const href = link?.getAttribute('href')?.trim()
    const body = previewBodyRef.current
    if (!body || !href?.startsWith('#')) return
    event.preventDefault()
    const fragment = decodeFragment(href)
    const target = jumpToMarkdownAnchor(event.currentTarget, body, fragment)
    if (target) scrollSync.current?.alignAnchor(target)
    else showToast(t('未找到 Markdown 锚点：{fragment}', { fragment }), 'info')
  }

  const exportPreview = async (format: 'svg' | 'png' | 'html') => {
    const previewElement = markdownPreviewRef.current
    if (isExporting || (format === 'html' ? !canExportHtml || !previewElement : !canExportDiagram)) return

    setIsExporting(true)
    try {
      if (format === 'html' && previewElement) await downloadMarkdownHtml(previewElement, markdownLayout, locale)
      else if (format === 'png') await downloadMermaidPng(svg, theme)
      else downloadMermaidSvg(svg)
    } catch {
      showToast(t(EXPORT_ERRORS[format]), 'error')
    } finally {
      setIsExporting(false)
    }
  }

  const formatLabel = activeFormat === 'mermaid'
    ? 'Mermaid'
    : activeFormat === 'markdown'
      ? 'Markdown'
      : ''

  const statusText = isRendering || (activeFormat === 'markdown' && html && !canExportHtml)
    || (activeFormat === 'mermaid' && svg && !canExportDiagram)
    ? t("渲染中")
    : error
      ? t(loadFailed ? "渲染组件加载失败" : "语法错误")
      : activeFormat === 'mermaid' && svg
        ? t("已渲染 {value0}", { value0: formatLabel })
        : activeFormat === 'markdown' && html
          ? t("已渲染 {value0}", { value0: formatLabel })
          : t("等待输入")

  const toolbar = (
    <div className="mermaid-toolbar">
      <label className="tool-select-control"><span className="dock-sr-only">{t('渲染格式')}</span>
        <select aria-label={t('渲染格式')} value={mode} onChange={(event) => changeMode(event.target.value as RenderMode)}>{MODE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{t(option.label)}</option>)}</select>
      </label>
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => void renderContent()}
        disabled={!code.trim() || isRendering}
      >
        {t("渲染")}</button>
      {!temporary && <ToolOptions label={t('编辑选项')} closeOnAction>
        <button type="button" className="btn-small" onClick={clearSavedDraft}>{t("清除已保存草稿")}</button>
      </ToolOptions>}
    </div>
  )

  return (
    <ToolLayout
      temporary={temporary}
      className={`mermaid-renderer ${isFullscreen ? 'fullscreen-mode' : ''}`}
      title={t("Mermaid / Markdown 渲染")}
      actions={toolbar}
      hideHeader={isFullscreen}
    >
      {!isFullscreen && (
        <div className="mermaid-document-tabs document-tabs">
          <div className="mermaid-tab-strip">
            <div ref={tabListRef} className="document-tab-list" role="tablist" aria-label={t("Mermaid / Markdown 文档")} onKeyDown={navigateDocumentTabs}>
              {documents.map(({ id, name, sourceName }) => {
                const source = sources.find(({ key }) => key === id)
                return (
                <DocumentTab
                  key={id}
                  prefix="mermaid-document"
                  compact
                  name={name}
                  selected={id === activeDocumentId}
                  onSelect={() => selectDocument(id)}
                  onRename={(name) => updateDocument(id, { name })}
                  fileActions={source && [fileSources.fileTabAction(source, localFiles.savingFile !== null)]}
                  closeDisabled={Boolean(localFiles.savingFile)}
                  onClose={documents.length > 1 || sourceName ? () => fileSources.requestDiscard([id], () => closeDocument(id)) : undefined}
                />
                )
              })}
            </div>
            <button type="button" className="btn-small document-tab-add" onClick={addDocument}>
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                <path d="M8 3v10M3 8h10" />
              </svg>
              {t("新建文档")}
            </button>
          </div>
          {activeFile && (
            <div className="mermaid-file-actions">
              <LocalFileSave file={activeFile} content={code} label={t("保存到原文件")}
                saving={localFiles.savingFile === activeFile} disabled={Boolean(fileSources.busy) || localFiles.savingFile !== null || Boolean(activeMissing)}
                onSave={() => localFiles.save(activeDocument.id, code)} />
            </div>
          )}
        </div>
      )}
      <div
        ref={workspaceRef}
        className={`mermaid-workspace ${isFullscreen ? 'preview-is-fullscreen' : ''}`}
        style={getSplitPaneGridStyle(splitRatio)}
      >
      {!isFullscreen && (
          <div
            className={`editor-panel mermaid-code-panel${isFileDragging ? ' is-file-dragging' : ''}`}
            onDragOver={onFileDragOver}
            onDragLeave={onFileDragLeave}
            onDrop={onFileDrop}
          >
            <div className="panel-header">
              <span className="mermaid-source-title" title={sourceName || t("编辑 Markdown 或 Mermaid 内容")}>
                {t("内容")}<small>{sourceName || t("可拖入本地文件")}</small>
              </span>
              <div className="panel-actions">
                <input
                  ref={fileInputRef}
                  hidden
                  type="file"
                  accept=".md,.markdown,.mmd,.mermaid,.txt,text/markdown,text/plain"
                  aria-label={t("选择 Markdown 或 Mermaid 文件")}
                  onChange={onFileInputChange}
                />
                <button type="button" className="btn-small" onClick={() => void chooseFile()}>
                  {t("加载文件")}</button>
                {sourceName && <button type="button" className="btn-small" onClick={() => downloadFile(code, sourceName, 'text/plain;charset=utf-8')}>{t('下载副本')}</button>}
                <button type="button" className="btn-small" onClick={resetExample}>{t("示例")}</button>
                <button type="button" className="btn-small" onClick={clearCode} disabled={!code}>{t('清空')}</button>
              </div>
            </div>
            <div className="mermaid-editor-body">
              {editorLoad && editorLoad.status !== 'ready' ? <EditorLoading {...editorLoad} /> : <Editor
                height="100%"
                path={editorPath}
                keepCurrentModel
                language={inputFormat === 'mermaid' ? 'mermaid' : 'markdown'}
                value={code}
                loading={<div className="monaco-loading">{t("编辑器加载中")}</div>}
                onChange={(value) => changeCode(value ?? '')}
                onMount={(editor, monaco) => {
                  registerMonaco(monaco)
                  setEditorState({ editor, monaco })
                  editor.addCommand(
                    monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter,
                    () => void renderContentRef.current(editor.getValue())
                  )
                }}
                theme={monacoTheme}
                options={{
                  minimap: { enabled: false },
                  fontSize: 14,
                  lineNumbersMinChars: 3,
                  wordWrap: 'on',
                  automaticLayout: true,
                  scrollBeyondLastLine: false,
                  padding: { top: 12 },
                  ariaLabel: t("内容编辑器"),
                }}
              />}
            </div>
            <EditorStatusBar text={code} label={t("内容")}>{sourceName || 'Markdown / Mermaid'}</EditorStatusBar>
          </div>
        )}

        {!isFullscreen && (
          <SplitPaneDivider
            containerRef={workspaceRef}
            ratio={splitRatio}
            onRatioChange={setSplitRatio}
            label={t("调整内容预览宽度")}
          />
        )}

        <div
          className={`editor-panel mermaid-preview-panel ${isFullscreen ? 'fullscreen-panel' : ''}`}
          data-testid="mermaid-preview"
        >
          <div className="panel-header">
            <span>{t("预览")}</span>
            <div className="panel-actions">
              <div className="mermaid-format-actions">
                <div className={`mermaid-format-action-group${activeFormat === 'mermaid' ? ' is-visible' : ''}`} aria-hidden={activeFormat !== 'mermaid'}>
                  <div className="mermaid-zoom-controls" role="group" aria-label={t("图表缩放")}>
                    <button
                      type="button"
                      className="btn-small mermaid-zoom-button"
                      onClick={() => updateDocument(activeDocumentId, { zoom: Math.max(MIN_ZOOM, zoom - ZOOM_STEP) })}
                      disabled={!svg || zoom <= MIN_ZOOM}
                      aria-label={t("缩小图表")}
                      title={t("缩小")}
                    >−</button>
                    <button
                      type="button"
                      className="btn-small mermaid-zoom-value"
                      onClick={() => updateDocument(activeDocumentId, { zoom: 100 })}
                      disabled={!svg || zoom === 100}
                      aria-label={t("重置图表缩放，当前 {value0}%", { value0: zoom })}
                      title={t("重置为 100%")}
                    >{zoom}%</button>
                    <button
                      type="button"
                      className="btn-small mermaid-zoom-button"
                      onClick={() => updateDocument(activeDocumentId, { zoom: Math.min(MAX_ZOOM, zoom + ZOOM_STEP) })}
                      disabled={!svg || zoom >= MAX_ZOOM}
                      aria-label={t("放大图表")}
                      title={t("放大")}
                    >+</button>
                  </div>
                  <ToolOptions label={t('导出')} compact closeOnAction>
                  <button type="button" className="btn-small" onClick={() => void exportPreview('svg')} disabled={!canExportDiagram || isExporting}>SVG</button>
                  <button type="button" className="btn-small" onClick={() => void exportPreview('png')} disabled={!canExportDiagram || isExporting}>PNG</button>
                  </ToolOptions>
                </div>
                <div className={`mermaid-format-action-group${activeFormat === 'markdown' ? ' is-visible' : ''}`} aria-hidden={activeFormat !== 'markdown'}>
                  <ToolOptions label={t('预览选项')} compact>
                  <div className="mermaid-layout-switch" role="group" aria-label={t("内容布局")}>
                    {LAYOUT_OPTIONS.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        className={`btn-small mode-button ${markdownLayout === option.value ? 'active' : ''}`}
                        onClick={() => updateDocument(activeDocumentId, { markdownLayout: option.value })}
                        aria-pressed={markdownLayout === option.value}
                        title={t(option.title)}
                      >
                        {t(option.label)}
                      </button>
                    ))}
                  </div>
                  <label className="toggle-switch">
                    <input type="checkbox" checked={syncScroll} onChange={(event) => setSyncScroll(event.target.checked)} />
                    <span className="toggle-slider" />
                    <span className="toggle-label">{t('同步滚动')}</span>
                  </label>
                  </ToolOptions>
                <button type="button" className="btn-small" onClick={() => void exportPreview('html')} disabled={!canExportHtml || isExporting}>HTML</button>
                </div>
              </div>
              <button
                type="button"
                className="btn-small btn-fullscreen mermaid-fullscreen-button"
                onClick={() => setIsFullscreen((value) => !value)}
                aria-label={isFullscreen ? t("退出全屏") : t("全屏查看")}
                title={isFullscreen ? t("退出全屏") : t("全屏查看")}
              >
                <span aria-hidden="true">{isFullscreen ? '⤓' : '⛶'}</span>
                <span className="mermaid-fullscreen-label">{isFullscreen ? t("退出全屏") : t("全屏")}</span>
              </button>
            </div>
          </div>
          <div
            key={activeDocumentId}
            ref={previewBodyRef}
            className={`mermaid-preview-body ${svg ? 'has-diagram' : ''}`}
            style={syncScroll && markdownRevision && !isFullscreen ? { overflowAnchor: 'none' } : undefined}
            tabIndex={svg ? 0 : html ? -1 : undefined}
            aria-label={svg ? t('图表预览，可按住鼠标左键拖动') : undefined}
            data-testid="mermaid-preview-body"
          >
            <div
              className={`mermaid-canvas ${activeFormat === 'markdown' ? 'has-markdown' : ''}`}
              data-testid="mermaid-canvas"
              ref={canvasRef}
            >
              {error ? (
                <div className="mermaid-error" role="alert">
                  <strong>{t("无法渲染")}{formatLabel ? ` ${formatLabel}` : ''}{t("内容")}</strong>
                  <pre>{error}</pre>
                </div>
              ) : activeFormat === 'markdown' ? (
                html ? (
                  <div
                    className={`markdown-preview layout-${markdownLayout}`}
                    data-testid="markdown-preview"
                    ref={markdownPreviewRef}
                    onClick={followMarkdownLink}
                    onAuxClick={followMarkdownLink}
                    dangerouslySetInnerHTML={{ __html: html }}
                  />
                ) : (
                  <div className="mermaid-empty">
                    {isRendering ? t("正在渲染 Markdown...") : t("输入 Markdown 内容后将在这里显示渲染结果")}
                  </div>
                )
              ) : activeFormat === 'mermaid' ? (
                svg ? (
                  <div
                    className="mermaid-diagram"
                    role="img"
                    aria-label={t("Mermaid 图表预览")}
                    dangerouslySetInnerHTML={{ __html: svg }}
                  />
                ) : (
                  <div className="mermaid-empty">
                    {isRendering ? t("正在生成图表...") : t("输入 Mermaid 代码后将在这里显示图表")}
                  </div>
                )
              ) : (
                <div className="mermaid-empty">
                  {t("输入内容后将在这里显示渲染结果（自动识别 Mermaid / Markdown，支持 LaTeX 数学公式）")}</div>
              )}
            </div>
          </div>
          <div className="editor-status-bar">
            <span className={error ? 'mermaid-render-status error' : 'mermaid-render-status'} role="status">{statusText}</span>
            <span title={t("Cmd/Ctrl + Enter 渲染")}>⌘ / Ctrl + Enter</span>
          </div>
        </div>
      </div>
      <LocalFileReload files={fileSources} />
    </ToolLayout>
  )
}

const MermaidRendererPage = withInitialDraft(MERMAID_DRAFT_KEY, normalizeMermaidDraft, MermaidRenderer)
export default MermaidRendererPage
