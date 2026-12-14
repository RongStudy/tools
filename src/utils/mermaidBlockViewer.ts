import { t } from '../i18n'
/**
 * 内嵌 Mermaid 图表块交互增强（纯前端、命令式 DOM 操作）
 *
 * 为 Markdown 中渲染出的每个 mermaid 图表块提供：
 * - 缩放：工具栏 − / + 按钮，按 SVG viewBox 同步调整宽高
 * - 拖动平移：按住拖动画布（基于滚动条位移，与主页面预览交互一致）
 * - 全屏：右上角按钮 → 浏览器标签页内 fixed 覆盖层（ESC / 关闭按钮退出）
 */

export const DIAGRAM_ZOOM_MIN = 50
export const DIAGRAM_ZOOM_MAX = 500
export const DIAGRAM_ZOOM_STEP = 25

type ZoomableView = {
  setZoom: (zoom: number) => void
  zoomIn: () => void
  zoomOut: () => void
  getZoom: () => number
  dispose: () => void
}

/** Size the SVG viewport itself so text and paths are painted at the displayed size. */
export const attachZoomable = (
  canvas: HTMLElement,
  svg: SVGElement,
  onZoomChange?: (zoom: number) => void
): ZoomableView => {
  const scroller = canvas.parentElement ?? canvas
  const viewBox = svg.getAttribute('viewBox')?.trim().split(/[ ,]+/).map(Number)
  const bounds = svg.getBoundingClientRect()
  const naturalWidth = viewBox?.length === 4 && Number.isFinite(viewBox[2]) && viewBox[2] > 0 ? viewBox[2] : Math.max(1, bounds.width)
  const naturalHeight = viewBox?.length === 4 && Number.isFinite(viewBox[3]) && viewBox[3] > 0 ? viewBox[3] : Math.max(1, bounds.height)
  let zoom = 100
  let availableWidth = -1

  const layout = () => {
    const style = getComputedStyle(scroller)
    const viewportWidth = Math.max(0, scroller.clientWidth - parseFloat(style.paddingLeft || '0') - parseFloat(style.paddingRight || '0'))
    availableWidth = viewportWidth
    const old = svg.getBoundingClientRect()
    const viewport = scroller.getBoundingClientRect()
    const centerX = viewport.left + scroller.clientLeft + scroller.clientWidth / 2
    const centerY = viewport.top + scroller.clientTop + scroller.clientHeight / 2
    const x = old.width ? Math.max(0, Math.min(1, (centerX - old.left) / old.width)) : 0.5
    const y = old.height ? Math.max(0, Math.min(1, (centerY - old.top) / old.height)) : 0.5
    const width = Math.min(naturalWidth, viewportWidth || naturalWidth) * zoom / 100
    const height = width * naturalHeight / naturalWidth
    canvas.style.width = `${Math.max(viewportWidth, width)}px`
    canvas.style.height = `${height}px`
    svg.style.width = `${width}px`
    svg.style.height = `${height}px`
    // Mermaid includes an intrinsic max-width that otherwise caps inline zoom.
    svg.style.setProperty('max-width', 'none', 'important')
    const next = svg.getBoundingClientRect()
    if (old.width && old.height) {
      scroller.scrollLeft += next.left + next.width * x - centerX
      scroller.scrollTop += next.top + next.height * y - centerY
    }
  }

  const apply = (value: number) => {
    if (!Number.isFinite(value)) return
    zoom = Math.min(DIAGRAM_ZOOM_MAX, Math.max(DIAGRAM_ZOOM_MIN, value))
    layout()
    onZoomChange?.(zoom)
  }
  const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => {
    const style = getComputedStyle(scroller)
    const width = Math.max(0, scroller.clientWidth - parseFloat(style.paddingLeft || '0') - parseFloat(style.paddingRight || '0'))
    if (width !== availableWidth) layout()
  })
  observer?.observe(scroller)
  layout()

  return {
    setZoom: apply,
    zoomIn: () => apply(zoom + DIAGRAM_ZOOM_STEP),
    zoomOut: () => apply(zoom - DIAGRAM_ZOOM_STEP),
    getZoom: () => zoom,
    dispose: () => observer?.disconnect(),
  }
}

/** Drag the scroll surface with the primary mouse button, leaving touch scrolling native. */
export const attachDragPan = (scroller: HTMLElement, verticalScroller = scroller): (() => void) => {
  let drag: {
    pointerId: number
    startX: number
    startY: number
    scrollLeft: number
    scrollTop: number
  } | null = null
  let moved = false
  let suppressClick = false
  let clearClickSuppression: number | undefined

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 || event.pointerType === 'touch') return
    if (event.target instanceof Element && event.target.closest('a, button, input, select, textarea')) return
    const bounds = scroller.getBoundingClientRect()
    if (scroller.clientWidth && (event.clientX >= bounds.left + scroller.clientLeft + scroller.clientWidth
      || event.clientY >= bounds.top + scroller.clientTop + scroller.clientHeight)) return
    window.clearTimeout(clearClickSuppression)
    clearClickSuppression = undefined
    suppressClick = false
    moved = false
    drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      scrollLeft: scroller.scrollLeft,
      scrollTop: verticalScroller.scrollTop,
    }
    scroller.setPointerCapture?.(event.pointerId)
    event.preventDefault()
  }

  const onPointerMove = (event: PointerEvent) => {
    if (!drag || drag.pointerId !== event.pointerId) return
    if (!moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 4) return
    if (!moved) {
      moved = true
      scroller.classList.add('is-dragging')
    }
    scroller.scrollLeft = drag.scrollLeft + drag.startX - event.clientX
    verticalScroller.scrollTop = drag.scrollTop + drag.startY - event.clientY
    event.preventDefault()
  }

  const end = (event: PointerEvent) => {
    if (!drag || drag.pointerId !== event.pointerId) return
    const shouldSuppressClick = moved && event.type === 'pointerup'
    drag = null
    if (scroller.hasPointerCapture?.(event.pointerId)) scroller.releasePointerCapture(event.pointerId)
    scroller.classList.remove('is-dragging')
    moved = false
    suppressClick = shouldSuppressClick
    if (shouldSuppressClick) {
      clearClickSuppression = window.setTimeout(() => {
        suppressClick = false
        clearClickSuppression = undefined
      }, 0)
    }
  }
  const preventDrag = (event: DragEvent) => event.preventDefault()
  const preventClick = (event: MouseEvent) => {
    if (suppressClick && event.detail) {
      event.preventDefault()
      event.stopPropagation()
      suppressClick = false
      window.clearTimeout(clearClickSuppression)
      clearClickSuppression = undefined
    }
  }
  scroller.addEventListener('pointerdown', onPointerDown)
  scroller.addEventListener('pointermove', onPointerMove)
  scroller.addEventListener('pointerup', end)
  scroller.addEventListener('pointercancel', end)
  scroller.addEventListener('lostpointercapture', end)
  scroller.addEventListener('dragstart', preventDrag)
  scroller.addEventListener('click', preventClick, true)

  return () => {
    if (drag && scroller.hasPointerCapture?.(drag.pointerId)) scroller.releasePointerCapture(drag.pointerId)
    drag = null
    moved = false
    suppressClick = false
    window.clearTimeout(clearClickSuppression)
    scroller.classList.remove('is-dragging')
    scroller.removeEventListener('pointerdown', onPointerDown)
    scroller.removeEventListener('pointermove', onPointerMove)
    scroller.removeEventListener('pointerup', end)
    scroller.removeEventListener('pointercancel', end)
    scroller.removeEventListener('lostpointercapture', end)
    scroller.removeEventListener('dragstart', preventDrag)
    scroller.removeEventListener('click', preventClick, true)
  }
}

const createButton = (label: string, title: string, className: string, onClick: () => void) => {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = className
  button.textContent = label
  button.title = title
  button.setAttribute('aria-label', title)
  button.addEventListener('click', onClick)
  return button
}

/**
 * 全屏覆盖层：fixed 铺满视口，展示图表的克隆（不移动原节点，避免影响 React 管理的 DOM）。
 * 自带缩放、拖动与 ESC 退出。
 */
const openFullscreen = (svg: SVGSVGElement) => {
  const overlay = document.createElement('div')
  overlay.className = 'mermaid-block-overlay'

  const toolbar = document.createElement('div')
  toolbar.className = 'mermaid-block-overlay-toolbar'

  const zoomLabel = createButton('100%', t('重置为 100%'), 'btn-small mermaid-block-zoom-value', () => zoomView.setZoom(100))

  const zoomControls = document.createElement('div')
  zoomControls.className = 'mermaid-zoom-controls'
  zoomControls.setAttribute('role', 'group')
  zoomControls.setAttribute('aria-label', t("图表缩放"))

  const body = document.createElement('div')
  body.tabIndex = 0
  body.setAttribute('aria-label', t('图表预览，可按住鼠标左键拖动'))
  body.className = 'mermaid-block-overlay-body'

  const canvas = document.createElement('div')
  canvas.className = 'mermaid-block-overlay-canvas'

  const svgClone = svg.cloneNode(true) as SVGSVGElement
  canvas.appendChild(svgClone)
  body.appendChild(canvas)

  const zoomView = attachZoomable(canvas, svgClone, (zoom) => {
    zoomLabel.textContent = `${zoom}%`
  })
  const detachDrag = attachDragPan(body)
  const previousOverflow = document.body.style.overflow
  const routePanel = svg.closest('.tool-route-panel')
  let closed = false

  const close = () => {
    if (closed) return
    closed = true
    window.removeEventListener('keydown', onKeyDown)
    document.body.style.overflow = previousOverflow
    routeObserver?.disconnect()
    detachDrag()
    zoomView.dispose()
    overlay.remove()
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') close()
  }
  window.addEventListener('keydown', onKeyDown)
  const routeObserver = routePanel ? new MutationObserver(() => {
    if (routePanel.getAttribute('aria-hidden') === 'true') close()
  }) : null
  if (routePanel) routeObserver?.observe(routePanel, { attributes: true, attributeFilter: ['aria-hidden'] })

  zoomControls.appendChild(createButton('−', t("缩小图表"), 'btn-small mermaid-zoom-button', zoomView.zoomOut))
  zoomControls.appendChild(zoomLabel)
  zoomControls.appendChild(createButton('+', t("放大图表"), 'btn-small mermaid-zoom-button', zoomView.zoomIn))

  const fullscreenButton = createButton(t("退出全屏"), t("退出全屏"), 'btn-small btn-fullscreen', close)

  toolbar.appendChild(zoomControls)
  toolbar.appendChild(fullscreenButton)
  overlay.appendChild(toolbar)
  overlay.appendChild(body)
  document.body.appendChild(overlay)

  // 锁定背景滚动
  document.body.style.overflow = 'hidden'
  return close
}

/**
 * 增强已注入 SVG 的 mermaid 块：包装结构 + 工具栏（缩放/全屏）+ 拖动平移。
 * 返回解绑函数。
 */
export const enhanceMermaidBlock = (block: HTMLElement): (() => void) => {
  const svg = block.querySelector('svg')
  if (!svg) return () => {}

  // 包装：工具栏 + 滚动容器 + 画布
  const toolbar = document.createElement('div')
  toolbar.className = 'mermaid-block-toolbar'

  const zoomLabel = createButton('100%', t('重置为 100%'), 'btn-small mermaid-block-zoom-value', () => zoomView.setZoom(100))

  const zoomControls = document.createElement('div')
  zoomControls.className = 'mermaid-zoom-controls'
  zoomControls.setAttribute('role', 'group')
  zoomControls.setAttribute('aria-label', t("图表缩放"))

  const body = document.createElement('div')
  body.tabIndex = 0
  body.setAttribute('aria-label', t('图表预览，可按住鼠标左键拖动'))
  body.className = 'mermaid-block-body'

  const canvas = document.createElement('div')
  canvas.className = 'mermaid-block-canvas'
  canvas.appendChild(svg)

  block.appendChild(toolbar)
  block.appendChild(body)
  body.appendChild(canvas)

  const zoomView = attachZoomable(canvas, svg, (zoom) => {
    zoomLabel.textContent = `${zoom}%`
  })
  // Inline diagrams expand vertically in the document. Horizontal panning
  // stays local; a vertical drag moves the surrounding Markdown preview.
  const preview = block.closest<HTMLElement>('.mermaid-preview-body, .folder-markdown-scroll')
  const detachDrag = attachDragPan(body, preview ?? body)

  zoomControls.appendChild(createButton('−', t("缩小图表"), 'btn-small mermaid-zoom-button', zoomView.zoomOut))
  zoomControls.appendChild(zoomLabel)
  zoomControls.appendChild(createButton('+', t("放大图表"), 'btn-small mermaid-zoom-button', zoomView.zoomIn))

  let closeFullscreen: (() => void) | undefined
  const fullscreenButton = createButton('⛶', t("全屏查看"), 'btn-small btn-fullscreen', () => {
    closeFullscreen?.()
    closeFullscreen = openFullscreen(svg)
  })

  toolbar.appendChild(zoomControls)
  toolbar.appendChild(fullscreenButton)

  return () => {
    detachDrag()
    zoomView.dispose()
    closeFullscreen?.()
  }
}
