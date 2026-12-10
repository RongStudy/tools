import { describe, expect, it, vi } from 'vitest'
import { renderMermaidSvg } from '../mermaidRenderer'

const { initialize, render } = vi.hoisted(() => ({ initialize: vi.fn(), render: vi.fn() }))

vi.mock('mermaid', () => ({ default: { initialize, render } }))

describe('renderMermaidSvg', () => {
  it('串行切换全局主题，跳过已取消的排队渲染并在失败后继续', async () => {
    let finishFirst: ((result: { svg: string }) => void) | undefined
    render
      .mockImplementationOnce(() => new Promise((resolve) => { finishFirst = resolve }))
      .mockRejectedValueOnce(new Error('invalid diagram'))
      .mockResolvedValueOnce({ svg: '<svg>light</svg>' })

    const signal = new AbortController().signal
    const cancelled = new AbortController()
    const first = renderMermaidSvg('dark diagram', 'dark', signal)
    const obsolete = renderMermaidSvg('cancelled diagram', 'light', cancelled.signal, true)
    const invalid = renderMermaidSvg('invalid diagram', 'light', signal)
    const last = renderMermaidSvg('light diagram', 'light', signal, true)
    const failure = expect(invalid).rejects.toThrow('invalid diagram')

    await vi.waitFor(() => expect(finishFirst).toBeTypeOf('function'))
    expect(initialize).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      theme: 'dark', flowchart: { layout: 'dagre' }, look: 'classic', securityLevel: 'strict',
    }))
    expect(render).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^mermaid-diagram-/), 'dark diagram')

    cancelled.abort()
    finishFirst!({ svg: '<svg>dark</svg>' })
    await expect(first).resolves.toBe('<svg>dark</svg>')
    await expect(obsolete).resolves.toBeUndefined()
    await failure
    await expect(last).resolves.toBe('<svg>light</svg>')
    expect(initialize).toHaveBeenCalledTimes(2)
    expect(initialize).toHaveBeenLastCalledWith(expect.objectContaining({ theme: 'default' }))
    expect(render.mock.calls.map(([, source]) => source)).toEqual(['dark diagram', 'invalid diagram', 'light diagram'])
    expect(render).toHaveBeenLastCalledWith(expect.stringMatching(/^markdown-mermaid-/), 'light diagram')
  })

  it('区分当前图种模块加载失败与其他请求失败后的语法错误', async () => {
    const loadFailure = new TypeError('diagram module unavailable')
    const syntaxFailure = new Error('invalid diagram')
    const reportPreloadFailure = () => {
      window.dispatchEvent(Object.assign(new Event('vite:preloadError'), { payload: loadFailure }))
    }
    render
      .mockImplementationOnce(async () => {
        reportPreloadFailure()
        throw loadFailure
      })
      .mockImplementationOnce(async () => {
        reportPreloadFailure()
        throw syntaxFailure
      })
      .mockResolvedValueOnce({ svg: '<svg>recovered</svg>' })

    const signal = new AbortController().signal
    await expect(renderMermaidSvg('first graph', 'light', signal)).rejects.toMatchObject({
      scope: 'diagram', cause: loadFailure,
    })
    await expect(renderMermaidSvg('second graph', 'light', signal)).rejects.toBe(syntaxFailure)
    await expect(renderMermaidSvg('third graph', 'light', signal)).resolves.toBe('<svg>recovered</svg>')
  })
})
