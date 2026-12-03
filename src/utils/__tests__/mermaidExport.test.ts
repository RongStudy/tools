import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { downloadMermaidPng, downloadMermaidSvg } from '../mermaidExport'

const diagram = (width: number, height: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 ${width} ${height}" style="max-width:${width}px"><text>A</text></svg>`

const context = { fillStyle: '', fillRect: vi.fn(), drawImage: vi.fn() }
const capture = { downloadName: '', imageSource: '', blob: undefined as Blob | undefined }
const png = new Blob(['PNG'], { type: 'image/png' })

beforeEach(() => {
  capture.downloadName = ''
  capture.imageSource = ''
  capture.blob = undefined
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.stubGlobal('Image', class {
    set src(source: string) { capture.imageSource = source }
    async decode() {}
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => callback(png))
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    if (blob instanceof Blob) capture.blob = blob
    return 'blob:diagram'
  })
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    expect(this.isConnected).toBe(true)
    capture.downloadName = this.download
  })
})

afterEach(() => {
  vi.runOnlyPendingTimers()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Mermaid exports', () => {
  it('按图表 viewBox 以 2 倍分辨率渲染 PNG，保留当前主题背景', async () => {
    await downloadMermaidPng(diagram(480, 120), 'dark')
    expect(decodeURIComponent(capture.imageSource)).toMatch(/width="960"[^>]*height="240"/)
    expect(context.fillStyle).toBe('#0f1011')
    expect(context.fillRect).toHaveBeenCalledWith(0, 0, 960, 240)
    expect(context.drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 960, 240)
    expect(capture.blob).toBe(png)
    expect(capture.downloadName).toBe('mermaid-diagram.png')
  })

  it('缩放超大图表以限制 PNG 像素数并保留宽高比', async () => {
    await downloadMermaidPng(diagram(12000, 6000), 'light')
    const [, , width, height] = context.fillRect.mock.calls[0]
    expect(width * height).toBeLessThanOrEqual(16_777_216)
    expect(width / height).toBeCloseTo(2)
    expect(context.fillStyle).toBe('#ffffff')
  })

  it('编码失败时返回错误，不发起下载', async () => {
    vi.mocked(HTMLCanvasElement.prototype.toBlob).mockImplementation((callback) => callback(null))
    await expect(downloadMermaidPng(diagram(480, 120), 'light')).rejects.toThrow('PNG encoding failed')
    expect(URL.createObjectURL).not.toHaveBeenCalled()
  })

  it('生成独立 SVG，下载开始后回收 URL 和临时链接', async () => {
    downloadMermaidSvg(diagram(480, 120))
    expect(capture.downloadName).toBe('mermaid-diagram.svg')
    expect(capture.blob?.type).toBe('image/svg+xml;charset=utf-8')
    expect(await capture.blob?.text()).toContain('<?xml version="1.0" encoding="UTF-8"?>')
    expect(document.querySelector('a[download="mermaid-diagram.svg"]')).toBeNull()
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1000)
    expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:diagram')
  })
})
