import { t, type Locale } from '../i18n'
import type { AppTheme } from '../themeContext'
import type { MarkdownLayout } from './markdownRenderer'
import { prepareExportAnchors } from './markdownAnchors'

const downloadBlob = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  try {
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
  } finally {
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}

export const downloadMermaidSvg = (svg: string) => {
  const content = `<?xml version="1.0" encoding="UTF-8"?>\n${svg}`
  downloadBlob(new Blob([content], { type: 'image/svg+xml;charset=utf-8' }), 'mermaid-diagram.svg')
}

const getPngSize = (width: number, height: number) => {
  // Bound the canvas allocation while preserving the aspect ratio of large diagrams.
  const scale = Math.min(2, 8192 / Math.max(width, height), Math.sqrt(16_777_216 / width / height))
  return {
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale)),
  }
}

export const downloadMermaidPng = async (svg: string, theme: AppTheme) => {
  const svgElement = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement
  if (svgElement.localName !== 'svg') throw new Error('Invalid SVG document')

  const [, , viewWidth, viewHeight] = (svgElement.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number)
  const hasViewBox = viewWidth > 0 && viewHeight > 0 && Number.isFinite(viewWidth) && Number.isFinite(viewHeight)
  const viewBoxSize = hasViewBox ? getPngSize(viewWidth, viewHeight) : undefined
  if (viewBoxSize) {
    svgElement.setAttribute('width', String(viewBoxSize.width))
    svgElement.setAttribute('height', String(viewBoxSize.height))
    svgElement.style.removeProperty('max-width')
  }

  const image = new Image()
  // Chromium taints the canvas for blob URLs when Mermaid uses foreignObject labels.
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svgElement))}`
  await image.decode()

  const { width, height } = viewBoxSize ?? getPngSize(Math.max(1, image.naturalWidth), Math.max(1, image.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height

  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas is unavailable')

  context.fillStyle = theme === 'light' ? '#ffffff' : '#0f1011'
  context.fillRect(0, 0, width, height)
  context.drawImage(image, 0, 0, width, height)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('PNG encoding failed')
  downloadBlob(blob, 'mermaid-diagram.png')
}

export const downloadMarkdownHtml = async (previewElement: HTMLDivElement, layout: MarkdownLayout, locale: Locale) => {
  const preview = previewElement.cloneNode(true) as HTMLDivElement
  for (const block of preview.querySelectorAll('[data-md-lines]')) block.removeAttribute('data-md-lines')
  for (const block of preview.querySelectorAll('.mermaid-block.rendered')) {
    const svg = block.querySelector('svg')
    if (!svg) continue
    // A percentage width would stretch a narrow vertical chart to the page.
    const width = Number(svg.getAttribute('viewBox')?.trim().split(/[\s,]+/)[2])
    if (Number.isFinite(width) && width > 0) svg.setAttribute('width', String(width))
    svg.style.removeProperty('width')
    svg.style.removeProperty('height')
    svg.style.removeProperty('max-width')
    if (!svg.style.length) svg.removeAttribute('style')
    block.replaceChildren(svg)
  }

  prepareExportAnchors(preview)
  const title = t("Markdown 导出")
  const { markdownExportBaseStyles, markdownExportHighlightStyles } = await import('./markdownRenderer')
  const mathStyles = preview.querySelector('.katex')
    ? (await import('./katexExportStyles')).katexExportStyles
    : ''
  const content = `<!DOCTYPE html>
<html lang="${locale === 'zh' ? 'zh-CN' : 'en'}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="script-src 'none'; object-src 'none'; base-uri 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>${mathStyles}${markdownExportHighlightStyles}${markdownExportBaseStyles(layout)}</style>
</head>
<body class="markdown-export-body">
<main class="markdown-export-main">${preview.innerHTML}</main>
</body>
</html>`
  downloadBlob(new Blob([content], { type: 'text/html;charset=utf-8' }), 'markdown-export.html')
}
