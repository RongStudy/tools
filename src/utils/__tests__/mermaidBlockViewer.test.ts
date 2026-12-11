import { beforeEach, describe, expect, it } from 'vitest'
import {
  attachDragPan,
  attachZoomable,
  DIAGRAM_ZOOM_MAX,
  DIAGRAM_ZOOM_MIN,
  enhanceMermaidBlock,
} from '../mermaidBlockViewer'

const SVG = '<svg viewBox="0 0 120 60"><text>diagram</text></svg>'

describe('attachZoomable', () => {
  it('放大/缩小修改画布与 svg 宽度，并受边界限制', () => {
    const canvas = document.createElement('div')
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 120 60')
    const zoom = attachZoomable(canvas, svg)

    expect(zoom.getZoom()).toBe(100)
    zoom.zoomIn()
    expect(zoom.getZoom()).toBe(125)
    expect(canvas.style.width).toBe('150px')
    expect(svg.style.width).toBe('150px')
    expect(svg.style.height).toBe('75px')
    expect(svg.style.maxWidth).toBe('none')

    zoom.zoomOut()
    expect(zoom.getZoom()).toBe(100)

    zoom.setZoom(DIAGRAM_ZOOM_MAX + 100)
    expect(zoom.getZoom()).toBe(DIAGRAM_ZOOM_MAX)
    zoom.setZoom(DIAGRAM_ZOOM_MIN - 100)
    expect(zoom.getZoom()).toBe(DIAGRAM_ZOOM_MIN)
  })

  it('缩放变化回调收到最新值', () => {
    const canvas = document.createElement('div')
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 120 60')
    const values: number[] = []
    const zoom = attachZoomable(canvas, svg, (value) => values.push(value))

    expect(values).toEqual([])
    zoom.zoomIn()
    expect(values).toEqual([125])
    zoom.zoomIn()
    expect(values).toEqual([125, 150])
  })

  it('按可见宽度等比缩放并覆盖 Mermaid 自带的最大宽度', () => {
    const scroller = document.createElement('div')
    const canvas = document.createElement('div')
    canvas.innerHTML = '<svg viewBox="0 0 1200 600" style="max-width:1200px"></svg>'
    scroller.appendChild(canvas)
    Object.defineProperty(scroller, 'clientWidth', { value: 400 })
    const svg = canvas.querySelector('svg')!
    const zoom = attachZoomable(canvas, svg)
    expect(svg.style.width).toBe('400px')
    expect(svg.style.height).toBe('200px')
    zoom.setZoom(500)
    expect(svg.style.width).toBe('2000px')
    expect(svg.style.height).toBe('1000px')
    expect(svg.style.maxWidth).toBe('none')
    zoom.setZoom(Number.NaN)
    expect(zoom.getZoom()).toBe(500)
    zoom.dispose()
  })
})

describe('attachDragPan', () => {
  it('指针拖动修改滚动位置并恢复光标', () => {
    const scroller = document.createElement('div')
    scroller.scrollLeft = 50
    scroller.scrollTop = 40
    scroller.setPointerCapture = () => undefined
    scroller.hasPointerCapture = () => true
    scroller.releasePointerCapture = () => undefined
    const detach = attachDragPan(scroller)

    scroller.dispatchEvent(new PointerEvent('pointerdown', {
      button: 0, pointerId: 1, clientX: 100, clientY: 80,
    }))
    scroller.dispatchEvent(new PointerEvent('pointermove', {
      pointerId: 1, clientX: 60, clientY: 50,
    }))
    expect(scroller.classList.contains('is-dragging')).toBe(true)
    expect(scroller.scrollLeft).toBe(90)
    expect(scroller.scrollTop).toBe(70)

    scroller.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 }))
    expect(scroller.classList.contains('is-dragging')).toBe(false)

    detach()
  })

  it('拖动产生的点击只拦截一次，随后可点击图表链接', () => {
    const scroller = document.createElement('div')
    scroller.setPointerCapture = () => undefined
    scroller.innerHTML = '<a href="#node">node</a>'
    const link = scroller.querySelector('a')!
    const detach = attachDragPan(scroller)

    scroller.dispatchEvent(new PointerEvent('pointerdown', {
      button: 0, pointerId: 1, clientX: 80, clientY: 80,
    }))
    scroller.dispatchEvent(new PointerEvent('pointermove', {
      pointerId: 1, clientX: 40, clientY: 40,
    }))
    scroller.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 }))

    const dragClick = new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })
    link.dispatchEvent(dragClick)
    expect(dragClick.defaultPrevented).toBe(true)

    link.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, button: 0, pointerId: 2, clientX: 40, clientY: 40,
    }))
    const linkClick = new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })
    link.dispatchEvent(linkClick)
    expect(linkClick.defaultPrevented).toBe(false)

    detach()
  })

  it('忽略触摸与图表链接，取消拖动后清理状态', () => {
    const scroller = document.createElement('div')
    scroller.setPointerCapture = () => undefined
    scroller.innerHTML = '<a href="#node">node</a>'
    const detach = attachDragPan(scroller)
    const move = () => scroller.dispatchEvent(new PointerEvent('pointermove', {
      pointerId: 1, clientX: 40, clientY: 40,
    }))
    scroller.dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerType: 'touch', pointerId: 1, clientX: 80, clientY: 80 }))
    move()
    expect(scroller.scrollTop).toBe(0)
    scroller.querySelector('a')!.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, button: 0, pointerId: 1, clientX: 80, clientY: 80,
    }))
    move()
    expect(scroller.scrollTop).toBe(0)
    scroller.dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerId: 1, clientX: 80, clientY: 80 }))
    move()
    expect(scroller).toHaveClass('is-dragging')
    detach()
    expect(scroller).not.toHaveClass('is-dragging')
    move()
    expect(scroller.scrollTop).toBe(40)
  })
})

describe('enhanceMermaidBlock', () => {
  let block: HTMLElement

  beforeEach(() => {
    block = document.createElement('div')
    block.className = 'mermaid-block'
    block.innerHTML = SVG
  })

  it('包装出工具栏、滚动容器与画布', () => {
    enhanceMermaidBlock(block)

    expect(block.querySelector('.mermaid-block-toolbar')).not.toBeNull()
    expect(block.querySelector('.mermaid-block-body')).not.toBeNull()
    expect(block.querySelector('.mermaid-block-canvas svg')).not.toBeNull()
    expect(block.querySelector('button[title="全屏查看"]')).not.toBeNull()
  })

  it('工具栏按钮可放大缩小图表', () => {
    enhanceMermaidBlock(block)

    const canvas = block.querySelector('.mermaid-block-canvas') as HTMLElement
    const zoomValue = block.querySelector('.mermaid-block-zoom-value')
    const zoomIn = block.querySelector('button[aria-label="放大图表"]') as HTMLButtonElement
    const zoomOut = block.querySelector('button[aria-label="缩小图表"]') as HTMLButtonElement

    zoomIn.click()
    expect(canvas.style.width).toBe('150px')
    expect(zoomValue?.textContent).toBe('125%')

    zoomOut.click()
    expect(canvas.style.width).toBe('120px')
    expect(zoomValue?.textContent).toBe('100%')
  })

  it('全屏按钮打开覆盖层，ESC 退出并恢复背景滚动', () => {
    enhanceMermaidBlock(block)

    const fullscreen = block.querySelector('button[title="全屏查看"]') as HTMLButtonElement
    fullscreen.click()

    const overlay = document.querySelector('.mermaid-block-overlay')
    expect(overlay).not.toBeNull()
    expect(overlay?.querySelector('svg')).not.toBeNull()
    // 覆盖层展示的是克隆，原块图表不受影响
    expect(block.querySelector('svg')).not.toBeNull()
    expect(document.body.style.overflow).toBe('hidden')

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(document.querySelector('.mermaid-block-overlay')).toBeNull()
    expect(document.body.style.overflow).toBe('')
  })
})
