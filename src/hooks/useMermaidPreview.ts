import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { t, type Locale } from '../i18n'
import type { AppTheme } from '../themeContext'
import { detectFormat, type ContentFormat } from '../utils/detectFormat'
import type { MarkdownRenderResult } from '../utils/markdownRenderer'
import { enhanceMermaidBlock } from '../utils/mermaidBlockViewer'
import { getMermaidErrorMessage, RendererLoadError, renderMermaidSvg } from '../utils/mermaidRenderer'
import { withStylesheetRetry } from '../utils/withStylesheetRetry'

const RENDER_DELAY_MS = 300
const INLINE_RENDER_BUDGET_MS = 16
const loadMarkdownRenderer = withStylesheetRetry(() => import('../utils/markdownRenderer'))

export type RenderMode = 'auto' | ContentFormat

type PreviewRequest = {
  documentId: string
  code: string
  mode: RenderMode
  theme: AppTheme
  locale: Locale
}

type Preview = {
  request: PreviewRequest
  source: string
  signal: AbortSignal
} & (
  | { format: 'mermaid'; svg: string }
  | ({ format: 'markdown'; inlineToken: symbol } & MarkdownRenderResult)
)

type RenderState = {
  format: ContentFormat | null
  preview: Preview | null
  error: { message: string; loadFailed: boolean } | null
  request: PreviewRequest | null
  rendering: boolean
}

const EMPTY_STATE: RenderState = { format: null, preview: null, error: null, request: null, rendering: false }

export const useMermaidPreview = ({ documentId, code, mode, theme, locale }: PreviewRequest, withSourceLines = false) => {
  const request = useMemo(() => ({ documentId, code, mode, theme, locale }), [documentId, code, mode, theme, locale])
  const inputFormat = useMemo(() => mode === 'auto' ? detectFormat(code) : mode, [code, mode])
  const [state, setState] = useState(EMPTY_STATE)
  const [completedInline, setCompletedInline] = useState<symbol>()
  const activeRender = useRef<AbortController>(undefined)
  const scheduledRender = useRef<number>(undefined)
  const hasRendered = useRef(false)
  const markdownPreviewRef = useRef<HTMLDivElement>(null)

  const cancelRender = useCallback(() => {
    window.clearTimeout(scheduledRender.current)
    scheduledRender.current = undefined
    activeRender.current?.abort()
    activeRender.current = undefined
  }, [])

  const clearPreview = useCallback(() => {
    cancelRender()
    setState(EMPTY_STATE)
  }, [cancelRender])

  const renderContent = useCallback(async (source = request.code) => {
    cancelRender()
    hasRendered.current = true
    const format = source !== request.code && request.mode === 'auto' ? detectFormat(source) : inputFormat
    if (!source.trim() || !format) {
      setState(EMPTY_STATE)
      return
    }

    const controller = new AbortController()
    activeRender.current = controller
    const { signal } = controller
    setState((previous) => ({
      format,
      preview: previous.preview?.format === format ? previous.preview : null,
      error: null,
      request,
      rendering: true,
    }))

    try {
      const input = { request, source, signal }
      if (format === 'mermaid') {
        const svg = await renderMermaidSvg(source, request.theme, signal)
        if (!signal.aborted && svg !== undefined) {
          setState({ format, preview: { ...input, format, svg }, error: null, request, rendering: false })
        }
      } else {
        const { renderMarkdown } = await loadMarkdownRenderer().catch((cause: unknown) => {
          throw new RendererLoadError(cause)
        })
        if (signal.aborted) return
        const preview: Preview = { ...input, format, ...renderMarkdown(source, withSourceLines), inlineToken: Symbol() }
        setState({ format, preview, error: null, request, rendering: false })
      }
    } catch (error) {
      if (!signal.aborted) {
        setState({
          format,
          preview: null,
          error: { message: getMermaidErrorMessage(error), loadFailed: error instanceof RendererLoadError },
          request,
          rendering: false,
        })
      }
    }
  }, [cancelRender, inputFormat, request, withSourceLines])

  useLayoutEffect(() => {
    scheduledRender.current = window.setTimeout(() => void renderContent(), hasRendered.current ? RENDER_DELAY_MS : 0)
    return cancelRender
  }, [cancelRender, renderContent])

  const { format: activeFormat, preview } = state
  const svg = preview?.format === 'mermaid' ? preview.svg : ''
  const markdownPreview = preview?.format === 'markdown' ? preview : null
  const html = markdownPreview?.html ?? ''
  const failure = state.request === request ? state.error : null
  const isRendering = state.request === request && state.rendering
  const isCurrent = preview?.request === request && preview.source === code && !preview.signal.aborted

  useLayoutEffect(() => {
    const container = markdownPreviewRef.current
    if (!container || !markdownPreview?.mermaidBlockSources.size) return

    const { mermaidBlockSources, inlineToken, signal, request } = markdownPreview
    const disposeBlocks: Array<() => void> = []
    const renderBlocks = async () => {
      let yieldAt = performance.now() + INLINE_RENDER_BUDGET_MS
      let loadFailure: RendererLoadError | undefined
      for (const block of container.querySelectorAll<HTMLElement>('.mermaid-block')) {
        if (performance.now() >= yieldAt) {
          await new Promise<void>((resolve) => window.setTimeout(resolve, 0))
          yieldAt = performance.now() + INLINE_RENDER_BUDGET_MS
        }
        if (signal.aborted) return
        const source = mermaidBlockSources.get(block.id)
        if (source === undefined) continue
        try {
          if (loadFailure) throw loadFailure
          const svg = await renderMermaidSvg(source, request.theme, signal, true)
          if (signal.aborted || svg === undefined) return
          block.innerHTML = svg
          block.classList.add('rendered')
          disposeBlocks.push(enhanceMermaidBlock(block))
        } catch (error) {
          if (signal.aborted) return
          if (error instanceof RendererLoadError && error.scope === 'renderer') loadFailure = error
          const message = document.createElement('div')
          message.className = 'mermaid-inline-error'
          message.setAttribute('role', 'alert')
          const title = document.createElement('strong')
          title.textContent = t("Mermaid 图表渲染失败")
          const details = document.createElement('pre')
          details.textContent = getMermaidErrorMessage(error)
          message.append(title, details)
          block.replaceChildren(message)
        }
      }
      if (!signal.aborted) setCompletedInline(inlineToken)
    }

    void renderBlocks()
    return () => {
      disposeBlocks.forEach((dispose) => dispose())
    }
  }, [markdownPreview])

  const canExportDiagram = Boolean(isCurrent && svg)
  const canExportHtml = Boolean(isCurrent && html && markdownPreview
    && (!markdownPreview.mermaidBlockSources.size || completedInline === markdownPreview.inlineToken))

  return {
    inputFormat, activeFormat, svg, html,
    markdownRevision: isCurrent ? markdownPreview?.inlineToken : undefined,
    error: failure?.message ?? '',
    loadFailed: failure?.loadFailed ?? false,
    isRendering, canExportDiagram, canExportHtml, markdownPreviewRef, renderContent, clearPreview,
  }
}
