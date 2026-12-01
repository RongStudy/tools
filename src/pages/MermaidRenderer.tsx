import { t, useLocale } from '../i18n'
import EditorStatusBar from '../components/EditorStatusBar'
import { readInitialDraft, useDraftPersistence } from '../hooks/useDraftPersistence'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import Editor from '@monaco-editor/react'
import type { editor as MonacoEditorNamespace } from 'monaco-editor'
import DocumentTab from '../components/DocumentTab'
import LocalFileSave from '../components/LocalFileSave'
import SplitPaneDivider from '../components/SplitPaneDivider'
import {
  getSplitPaneGridStyle,
  usePersistentSplitRatio,
} from '../hooks/useSplitPane'
import { useEscapeToClose } from '../hooks/useEscapeToClose'
import { useLocalFiles } from '../hooks/useLocalFiles'
import { modelPath, useMonacoModels } from '../hooks/useMonacoModels'
import { useToast } from '../components/toastContext'
import ToolLayout from '../components/ToolLayout'
import ToolOptions from '../components/ToolOptions'
import { useAppTheme, type AppTheme } from '../themeContext'
import { detectFormat, type ContentFormat } from '../utils/detectFormat'
import { enhanceMermaidBlock } from '../utils/mermaidBlockViewer'
import { getDroppedFileHandle, openLocalFile, readLocalFile, supportsFileWriteback, type LoadedTextFile, type OpenLocalFile } from '../utils/localFile'
import {
  DEFAULT_MARKDOWN_CODE,
  markdownExportBaseStyles,
  markdownExportHighlightStyles,
  renderMarkdown,
  type MarkdownLayout,
  type MarkdownRenderResult,
} from '../utils/markdownRenderer'
import './MermaidRenderer.css'

const MERMAID_DRAFT_KEY = 'dev-tools:mermaid-renderer:draft'
const MERMAID_SPLIT_RATIO_KEY = 'dev-tools:mermaid-renderer:split-ratio'
const RENDER_DELAY_MS = 300
const MIN_ZOOM = 50
const MAX_ZOOM = 200
const ZOOM_STEP = 25
const SUPPORTED_TEXT_EXTENSIONS = ['.md', '.markdown', '.mmd', '.mermaid', '.txt']
const createDocumentId = () => `mermaid-${Date.now()}-${Math.random().toString(36).slice(2)}`

type RenderMode = 'auto' | 'mermaid' | 'markdown'

type MermaidDocument = {
  id: string
  name: string
  code: string
  mode: RenderMode
  markdownLayout: MarkdownLayout
  sourceName: string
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

const LAYOUT_OPTIONS: Array<{ value: MarkdownLayout; label: string; title: string }> = [
  { value: 'full', label: '铺满', title: '内容从左侧铺满显示' },
  { value: 'centered', label: '居中', title: '内容居中显示（限制最大宽度）' },
]

type PreviewDrag = {
  pointerId: number
  startX: number
  startY: number
  scrollLeft: number
  scrollTop: number
}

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

let mermaidPromise: Promise<typeof import('mermaid')['default']> | null = null
let initializedMermaidTheme: AppTheme | null = null

const loadMermaid = async (theme: AppTheme) => {
  if (!mermaidPromise) {
    mermaidPromise = import('mermaid').then(({ default: mermaid }) => mermaid)
  }

  const mermaid = await mermaidPromise
  if (initializedMermaidTheme !== theme) {
    const light = theme === 'light'
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: light ? 'default' : 'dark',
      suppressErrorRendering: true,
      fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif',
      themeVariables: light ? {
        background: '#ffffff',
        primaryColor: '#eef1f5',
        primaryTextColor: '#20232b',
        primaryBorderColor: '#4f5bc3',
        lineColor: '#5d6572',
        secondaryColor: '#f1f3f6',
        tertiaryColor: '#ffffff',
      } : {
        background: '#0f1011',
        primaryColor: '#18191a',
        primaryTextColor: '#f7f8f8',
        primaryBorderColor: '#5e6ad2',
        lineColor: '#8a8f98',
        secondaryColor: '#141516',
        tertiaryColor: '#191a1b',
      },
    })
    initializedMermaidTheme = theme
  }
  return mermaid
}

const getErrorMessage = (error: unknown) => {
  if (!(error instanceof Error)) return t("无法解析内容")

  return error.message
    .replace(/^Error:\s*/i, '')
    .replace(/\n+\s*at .*/s, '')
    .trim() || t("无法解析内容")
}

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

const downloadBlob = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

const MermaidRenderer = () => {
  const locale = useLocale()
  const { theme, monacoTheme } = useAppTheme()
  const [{ draft: initialDraft, serialized: initialSnapshot }] = useState(() => readInitialDraft(MERMAID_DRAFT_KEY, normalizeMermaidDraft))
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
  const [activeFormat, setActiveFormat] = useState<ContentFormat | null>(null)
  type PreviewSource = {
    source: string
    mode: RenderMode
    theme: AppTheme
    locale: typeof locale
  }
  const [diagram, setDiagram] = useState<(PreviewSource & { svg: string }) | null>(null)
  const [markdownPreview, setMarkdownPreview] = useState<(PreviewSource & MarkdownRenderResult & { sequence: number }) | null>(null)
  const [completedMarkdownSequence, setCompletedMarkdownSequence] = useState<number>()
  const [isExportingHtml, setIsExportingHtml] = useState(false)
  const svg = diagram?.svg ?? ''
  const html = markdownPreview?.html ?? ''
  const isCurrentPreview = (preview: PreviewSource) => (
    preview.source === code && preview.mode === mode && preview.theme === theme && preview.locale === locale
  )
  const canExportDiagram = Boolean(svg && diagram && isCurrentPreview(diagram))
  const canExportHtml = Boolean(html && markdownPreview && isCurrentPreview(markdownPreview)
    && (!markdownPreview.mermaidBlockSources.size || completedMarkdownSequence === markdownPreview.sequence))
  const [error, setError] = useState('')
  const [isRendering, setIsRendering] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const [splitRatio, setSplitRatio] = usePersistentSplitRatio(MERMAID_SPLIT_RATIO_KEY)
  const previewDragRef = useRef<PreviewDrag | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const fileReadSequenceRef = useRef(0)
  const workspaceRef = useRef<HTMLDivElement>(null)
  const renderSequenceRef = useRef(0)
  const markdownMermaidSeqRef = useRef(0)
  const markdownPreviewRef = useRef<HTMLDivElement>(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [isFileDragging, setIsFileDragging] = useState(false)
  const { showToast } = useToast()
  const [editorState, setEditorState] = useState<{
    editor: MonacoEditorNamespace.IStandaloneCodeEditor
    monaco: Parameters<NonNullable<import('@monaco-editor/react').EditorProps['onMount']>>[1]
  } | null>(null)
  const renderContentRef = useRef<(source: string) => Promise<void>>(async () => {})

  const renderContent = useCallback(async (source: string) => {
    const sequence = ++renderSequenceRef.current

    if (!source.trim()) {
      setDiagram(null)
      setMarkdownPreview(null)
      setError('')
      setActiveFormat(null)
      setIsRendering(false)
      return
    }

    const format = mode === 'auto' ? detectFormat(source) : mode

    if (format === 'mermaid') {
      setActiveFormat('mermaid')
      setIsRendering(true)
      try {
        const mermaid = await loadMermaid(theme)
        const result = await mermaid.render(`mermaid-diagram-${sequence}`, source)
        if (sequence !== renderSequenceRef.current) return

        setDiagram({ svg: result.svg, source, mode, theme, locale })
        setMarkdownPreview(null)
        setError('')
      } catch (renderError) {
        if (sequence !== renderSequenceRef.current) return

        setDiagram(null)
        setMarkdownPreview(null)
        setError(getErrorMessage(renderError))
      } finally {
        if (sequence === renderSequenceRef.current) {
          setIsRendering(false)
        }
      }
      return
    }

    setActiveFormat('markdown')
    setIsRendering(true)
    try {
      const result = renderMarkdown(source)
      if (sequence !== renderSequenceRef.current) return

      setMarkdownPreview({ ...result, sequence, source, mode, theme, locale })
      setDiagram(null)
      setError('')
    } catch (renderError) {
      if (sequence !== renderSequenceRef.current) return

      setMarkdownPreview(null)
      setDiagram(null)
      setError(getErrorMessage(renderError))
    } finally {
      if (sequence === renderSequenceRef.current) {
        setIsRendering(false)
      }
    }
  }, [mode, theme, locale])
  renderContentRef.current = renderContent

  useEffect(() => {
    const monaco = editorState?.monaco
    const model = editorState?.editor.getModel()
    if (!monaco || !model) return
    const match = /(?:Parse error on line|line)\s+(\d+)/i.exec(error)
    const line = Math.min(model.getLineCount(), Math.max(1, Number(match?.[1] ?? 1)))
    monaco.editor.setModelMarkers(model, 'mermaid-renderer', error && activeFormat === 'mermaid' ? [{
      severity: monaco.MarkerSeverity.Error,
      message: error,
      startLineNumber: line,
      endLineNumber: line,
      startColumn: 1,
      endColumn: model.getLineMaxColumn(line),
    }] : [])
  }, [activeDocumentId, error, activeFormat, code, editorState])

  const draft = useMemo(() => ({ activeDocumentId, documents }), [activeDocumentId, documents])
  const clearSavedDraft = useDraftPersistence(MERMAID_DRAFT_KEY, draft, documents, {
    initialSnapshot,
    restore: (saved) => {
      const next = normalizeMermaidDraft(saved)
      const documentIds = new Set(next.documents.map(({ id }) => id))
      const removedFiles = Object.keys(localFiles.files).filter((id) => !documentIds.has(id))
      if (removedFiles.length) localFiles.remove(...removedFiles)
      const nextActive = next.documents.find(({ id }) => id === next.activeDocumentId)
      if (nextActive?.id !== activeDocumentId || nextActive.code !== code || nextActive.mode !== mode) {
        fileReadSequenceRef.current += 1
        renderSequenceRef.current += 1
        setIsFileDragging(false)
        clearPreview()
      }
      setDocuments(next.documents)
      setActiveDocumentId(next.activeDocumentId)
    },
  })

  useEffect(() => () => {
    fileReadSequenceRef.current += 1
    renderSequenceRef.current += 1
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void renderContent(code)
    }, RENDER_DELAY_MS)

    return () => window.clearTimeout(timer)
  }, [activeDocumentId, code, renderContent, locale])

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

  // Markdown 内容中的 mermaid 代码块：DOM 注入后逐个异步渲染为 SVG
  useEffect(() => {
    const container = markdownPreviewRef.current
    if (activeFormat !== 'markdown' || !markdownPreview?.mermaidBlockSources.size || !container) return

    const pendingBlocks = new Map<HTMLElement, string>()
    for (const block of container.querySelectorAll<HTMLElement>('.mermaid-block')) {
      const source = markdownPreview.mermaidBlockSources.get(block.id)
      if (source !== undefined && !block.querySelector('svg')) pendingBlocks.set(block, source)
    }

    let cancelled = false
    const disposeBlocks: Array<() => void> = []
    const renderBlocks = async () => {
      for (const [block, source] of pendingBlocks) {
        pendingBlocks.delete(block)
        try {
          const mermaid = await loadMermaid(theme)
          if (cancelled) return
          const result = await mermaid.render(
            `markdown-mermaid-${++markdownMermaidSeqRef.current}`,
            source
          )
          if (cancelled) return
          // 注入 SVG 并增强为可缩放/拖动/全屏的视图
          block.innerHTML = result.svg
          block.classList.add('rendered')
          disposeBlocks.push(enhanceMermaidBlock(block))
        } catch (renderError) {
          if (cancelled) return
          block.innerHTML =
            '<div class="mermaid-inline-error" role="alert">' +
            t("<strong>Mermaid 图表渲染失败</strong>") +
            `<pre>${escapeHtml(getErrorMessage(renderError))}</pre>` +
            '</div>'
        }
      }
      if (!cancelled) setCompletedMarkdownSequence(markdownPreview.sequence)
    }

    void renderBlocks()
    return () => {
      cancelled = true
      pendingBlocks.clear()
      disposeBlocks.forEach((dispose) => dispose())
      disposeBlocks.length = 0
    }
  }, [activeFormat, markdownPreview, theme])

  const updateDocument = (id: string, updates: Partial<Omit<MermaidDocument, 'id'>>) => {
    setDocuments((current) => current.map((item) => item.id === id ? { ...item, ...updates } : item))
  }

  const clearPreview = () => {
    setDiagram(null)
    setMarkdownPreview(null)
    setError('')
    setActiveFormat(null)
    setIsRendering(false)
    previewDragRef.current = null
    setIsDragging(false)
  }

  const selectDocument = (id: string) => {
    if (id === activeDocumentId) return
    fileReadSequenceRef.current += 1
    renderSequenceRef.current += 1
    setIsFileDragging(false)
    clearPreview()
    setActiveDocumentId(id)
  }

  const appendDocument = (name: string, file?: LoadedTextFile | OpenLocalFile) => {
    const id = createDocumentId()
    if (file && 'handle' in file) localFiles.bind(id, file)
    setDocuments((current) => [...current, { ...EMPTY_DOCUMENT, id, name, code: file?.content ?? '', sourceName: file?.name ?? '' }])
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

  const navigateTabs = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'))
    const index = tabs.findIndex((tab) => tab === event.target)
    if (index < 0) return
    let next: HTMLButtonElement
    switch (event.key) {
      case 'ArrowLeft': next = tabs[(index + tabs.length - 1) % tabs.length]; break
      case 'ArrowRight': next = tabs[(index + 1) % tabs.length]; break
      case 'Home': next = tabs[0]; break
      case 'End': next = tabs[tabs.length - 1]; break
      default: return
    }
    event.preventDefault()
    next.focus()
    next.click()
  }

  const changeCode = (value: string) => {
    fileReadSequenceRef.current += 1
    if (value !== code) renderSequenceRef.current += 1
    updateDocument(activeDocumentId, { code: value })
  }

  const changeMode = (nextMode: RenderMode) => {
    if (nextMode === mode) return
    renderSequenceRef.current += 1
    updateDocument(activeDocumentId, { mode: nextMode })
  }

  const resetExample = () => {
    changeCode(mode === 'markdown' || (mode === 'auto' && activeFormat === 'markdown')
      ? DEFAULT_MARKDOWN_CODE
      : DEFAULT_MERMAID_CODE)
  }

  const clearCode = () => {
    fileReadSequenceRef.current += 1
    renderSequenceRef.current += 1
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
      const file = await openLocalFile({ types: [{ accept: { 'text/plain': SUPPORTED_TEXT_EXTENSIONS } }] })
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
          const opened = await readLocalFile(handle).catch(() => null)
          if (sequence !== fileReadSequenceRef.current) return
          if (opened) {
            if (acceptsFile(opened.name)) loadDocument(opened)
            return
          }
        }
      }
      const content = await file.text()
      if (sequence !== fileReadSequenceRef.current) return
      loadDocument({ name: file.name, content: content.replace(/^\uFEFF/, '') })
    } catch {
      if (sequence === fileReadSequenceRef.current) showToast(t("读取文件失败：{value0}", { value0: file.name }), 'error')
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

  const startPreviewDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!svg || event.button !== 0 || (event.pointerType === 'touch')) return

    previewDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      scrollLeft: event.currentTarget.scrollLeft,
      scrollTop: event.currentTarget.scrollTop,
    }
    event.currentTarget.setPointerCapture?.(event.pointerId)
    setIsDragging(true)
    event.preventDefault()
  }

  const movePreview = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = previewDragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return

    event.currentTarget.scrollLeft = drag.scrollLeft + drag.startX - event.clientX
    event.currentTarget.scrollTop = drag.scrollTop + drag.startY - event.clientY
    event.preventDefault()
  }

  const stopPreviewDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = previewDragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return

    previewDragRef.current = null
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    setIsDragging(false)
  }

  const downloadSvg = () => {
    if (!canExportDiagram) return

    const content = `<?xml version="1.0" encoding="UTF-8"?>\n${svg}`
    downloadBlob(new Blob([content], { type: 'image/svg+xml;charset=utf-8' }), 'mermaid-diagram.svg')
  }

  const downloadPng = async () => {
    if (!canExportDiagram) return

    try {
      const image = new Image()
      // Chromium taints the canvas for blob URLs when Mermaid uses foreignObject labels.
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
      await image.decode()
      const scale = 2
      const width = Math.max(1, image.naturalWidth || image.width)
      const height = Math.max(1, image.naturalHeight || image.height)
      const canvas = document.createElement('canvas')
      canvas.width = width * scale
      canvas.height = height * scale

      const context = canvas.getContext('2d')
      if (!context) throw new Error('Canvas is unavailable')

      context.fillStyle = theme === 'light' ? '#ffffff' : '#0f1011'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
      if (!blob) throw new Error('PNG encoding failed')
      downloadBlob(blob, 'mermaid-diagram.png')
    } catch {
      showToast(t("导出 PNG 失败，请重试"), 'error')
    }
  }

  const downloadHtml = async () => {
    if (!canExportHtml || !markdownPreviewRef.current) return

    const preview = markdownPreviewRef.current.cloneNode(true) as HTMLDivElement
    preview.querySelectorAll('.mermaid-block-toolbar').forEach((toolbar) => toolbar.remove())
    setIsExportingHtml(true)
    try {
      const mathStyles = preview.querySelector('.katex')
        ? (await import('../utils/katexExportStyles')).katexExportStyles
        : ''
      const content = `<!DOCTYPE html>
<html lang="${locale === "zh" ? "zh-CN" : "en"}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t("Markdown 导出")}</title>
<style>${mathStyles}${markdownExportHighlightStyles}${markdownExportBaseStyles(markdownLayout)}</style>
</head>
<body class="markdown-export-body">
<main class="markdown-export-main">${preview.innerHTML}</main>
</body>
</html>`
      downloadBlob(new Blob([content], { type: 'text/html;charset=utf-8' }), 'markdown-export.html')
    } catch {
      showToast(t("导出 HTML 失败，请重试"), 'error')
    } finally {
      setIsExportingHtml(false)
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
      ? t("语法错误")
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
        onClick={() => void renderContent(code)}
        disabled={!code.trim() || isRendering}
      >
        {t("渲染")}</button>
      <ToolOptions label={t('编辑选项')} closeOnAction>
        <button type="button" className="btn-small" onClick={clearSavedDraft}>{t("清除已保存草稿")}</button>
      </ToolOptions>
    </div>
  )

  return (
    <ToolLayout
      className={`mermaid-renderer ${isFullscreen ? 'fullscreen-mode' : ''}`}
      title={t("Mermaid / Markdown 渲染")}
      actions={toolbar}
      hideHeader={isFullscreen}
    >
      {!isFullscreen && (
        <div className="mermaid-document-tabs document-tabs">
          <div className="mermaid-tab-strip">
            <div ref={tabListRef} className="document-tab-list" role="tablist" aria-label={t("Mermaid / Markdown 文档")} onKeyDown={navigateTabs}>
              {documents.map(({ id, name, sourceName }) => (
                <DocumentTab
                  key={id}
                  prefix="mermaid-document"
                  name={name}
                  selected={id === activeDocumentId}
                  onSelect={() => selectDocument(id)}
                  onRename={(name) => updateDocument(id, { name })}
                  onClose={documents.length > 1 || sourceName ? () => closeDocument(id) : undefined}
                />
              ))}
            </div>
            <button type="button" className="btn-small document-tab-add" onClick={addDocument}>
              {t("新建文档")}
            </button>
          </div>
          {activeFile && (
            <div className="mermaid-file-actions">
              <LocalFileSave file={activeFile} content={code} label={t("保存到原文件")}
                saving={localFiles.savingFile === activeFile} disabled={localFiles.savingFile !== null}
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
                <button type="button" className="btn-small" onClick={resetExample}>{t("示例")}</button>
                <button type="button" className="btn-small" onClick={clearCode} disabled={!code}>{t('清空')}</button>
              </div>
            </div>
            <div className="mermaid-editor-body">
              <Editor
                height="100%"
                path={editorPath}
                keepCurrentModel
                language={(mode === 'auto' ? detectFormat(code) : mode) === 'mermaid' ? 'mermaid' : 'markdown'}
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
              />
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
                  <button type="button" className="btn-small" onClick={downloadSvg} disabled={!canExportDiagram}>SVG</button>
                  <button type="button" className="btn-small" onClick={() => void downloadPng()} disabled={!canExportDiagram}>PNG</button>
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
                  </ToolOptions>
                <button type="button" className="btn-small" onClick={() => void downloadHtml()} disabled={!canExportHtml || isExportingHtml}>HTML</button>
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
            className={`mermaid-preview-body ${svg ? 'has-diagram' : ''} ${isDragging ? 'is-dragging' : ''}`}
            data-testid="mermaid-preview-body"
            onPointerDown={startPreviewDrag}
            onPointerMove={movePreview}
            onPointerUp={stopPreviewDrag}
            onPointerCancel={stopPreviewDrag}
            onLostPointerCapture={stopPreviewDrag}
            onDragStart={(event) => event.preventDefault()}
          >
            <div
              className={`mermaid-canvas ${activeFormat === 'markdown' ? 'has-markdown' : ''}`}
              data-testid="mermaid-canvas"
              style={svg ? { width: `${Math.max(100, zoom)}%` } : undefined}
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
                    style={{
                      width: `${Math.min(100, zoom)}%`,
                      maxWidth: `${48 * zoom / 100}rem`,
                    } as CSSProperties}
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
    </ToolLayout>
  )
}

export default MermaidRenderer
