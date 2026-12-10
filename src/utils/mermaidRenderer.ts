import { t } from '../i18n'
import type { AppTheme } from '../themeContext'

let mermaidPromise: Promise<typeof import('mermaid')['default']> | undefined
let initializedMermaidTheme: AppTheme | undefined
let renderQueue = Promise.resolve()
let nextRenderId = 0

export class RendererLoadError extends Error {
  constructor(cause: unknown, readonly scope: 'renderer' | 'diagram' = 'renderer') {
    super('Could not load the renderer', { cause })
  }
}

export const renderMermaidSvg = (
  source: string,
  theme: AppTheme,
  signal: AbortSignal,
  inline = false,
): Promise<string | undefined> => {
  // Mermaid's configuration is global. Keep each theme change and render in the same queue.
  const result = renderQueue.then(async () => {
    if (signal.aborted) return
    mermaidPromise ??= import('mermaid').then(({ default: mermaid }) => mermaid).catch((cause: unknown) => {
      mermaidPromise = undefined
      throw new RendererLoadError(cause)
    })
    const mermaid = await mermaidPromise
    if (signal.aborted) return

    if (initializedMermaidTheme !== theme) {
      const light = theme === 'light'
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        look: 'classic',
        // Preserve Mermaid 11 layouts for diagram types that switched to ELK.
        flowchart: { layout: 'dagre' },
        class: { layout: 'dagre' },
        state: { layout: 'dagre' },
        er: { layout: 'dagre' },
        requirement: { layout: 'dagre' },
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

    const prefix = inline ? 'markdown-mermaid' : 'mermaid-diagram'
    // Mermaid loads diagram-specific chunks during render. Match Vite's original
    // error so a concurrent failure in another tool cannot become a diagram error.
    const preloadFailures = new Set<unknown>()
    const recordPreloadFailure = (event: Event) => {
      if ('payload' in event) preloadFailures.add(event.payload)
    }
    window.addEventListener('vite:preloadError', recordPreloadFailure)
    try {
      return (await mermaid.render(`${prefix}-${++nextRenderId}`, source)).svg
    } catch (error) {
      if (preloadFailures.has(error)) throw new RendererLoadError(error, 'diagram')
      throw error
    } finally {
      window.removeEventListener('vite:preloadError', recordPreloadFailure)
    }
  })
  renderQueue = result.then(() => undefined, () => undefined)
  return result
}

export const getMermaidErrorMessage = (error: unknown) => {
  if (error instanceof RendererLoadError) return t("渲染组件加载失败，请重试。")
  if (!(error instanceof Error)) return t("无法解析内容")

  return error.message
    .replace(/^Error:\s*/i, '')
    .replace(/\n+\s*at .*/s, '')
    .trim() || t("无法解析内容")
}
