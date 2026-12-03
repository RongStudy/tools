import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { evaluateRegex, type RegexTaskInput } from '../regex'
import { runRegexTask } from '../regexRunner'

const input: RegexTaskInput = { pattern: 'a', flags: 'g', text: 'aba', replacement: 'b', splitLimit: 10 }

class MockWorker {
  static instances: MockWorker[] = []

  onmessage: ((event: MessageEvent) => void) | null = null
  onerror: ((event: ErrorEvent) => void) | null = null
  onmessageerror: (() => void) | null = null
  postMessage = vi.fn<(input: RegexTaskInput) => void>()
  terminate = vi.fn()

  constructor() {
    MockWorker.instances.push(this)
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  MockWorker.instances = []
  vi.stubGlobal('Worker', MockWorker)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('runRegexTask', () => {
  it('拒绝在缺少 Worker 的环境中执行', async () => {
    vi.stubGlobal('Worker', undefined)
    await expect(runRegexTask(input)).rejects.toThrow('当前环境无法启动 Web Worker')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('Worker 构造失败时返回可读错误且不启动超时定时器', async () => {
    vi.stubGlobal('Worker', class {
      constructor() { throw new DOMException('Blocked', 'SecurityError') }
    })
    await expect(runRegexTask(input)).rejects.toThrow('当前环境无法启动 Web Worker')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('返回 Worker 的匹配结果并释放资源', async () => {
    const controller = new AbortController()
    const task = runRegexTask(input, { signal: controller.signal })
    const worker = MockWorker.instances[0]
    const result = evaluateRegex(input)
    expect(worker.postMessage).toHaveBeenCalledExactlyOnceWith(input)
    worker.onmessage?.(new MessageEvent('message', { data: { ok: true, result } }))
    await expect(task).resolves.toEqual(result)
    controller.abort()
    expect(worker.terminate).toHaveBeenCalledTimes(1)
    expect(worker.onmessage).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('保留 Worker 报告的正则错误', async () => {
    const task = runRegexTask(input)
    const worker = MockWorker.instances[0]
    worker.onmessage?.(new MessageEvent('message', {
      data: { ok: false, error: 'Invalid regular expression', invalidPattern: true },
    }))
    await expect(task).rejects.toThrow(SyntaxError)
    expect(worker.terminate).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each(['error', 'messageerror', 'postMessage'] as const)('在 %s 失败后清理 Worker 和定时器', async (source) => {
    if (source === 'postMessage') {
      vi.stubGlobal('Worker', class extends MockWorker {
        constructor() {
          super()
          this.postMessage.mockImplementation(() => { throw new DOMException('Invalid data', 'DataCloneError') })
        }
      })
    }

    const task = runRegexTask(input)
    const worker = MockWorker.instances[0]
    if (source === 'error') worker.onerror?.(new ErrorEvent('error'))
    if (source === 'messageerror') worker.onmessageerror?.()

    await expect(task).rejects.toThrow('正则执行失败')
    expect(worker.terminate).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('超时时终止 Worker，后续取消不重复清理', async () => {
    const controller = new AbortController()
    const task = runRegexTask(input, { signal: controller.signal, timeoutMs: 25 })
    const rejection = expect(task).rejects.toThrow('执行超过 25ms')
    vi.advanceTimersByTime(24)
    expect(MockWorker.instances[0].terminate).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    await rejection
    controller.abort()
    expect(MockWorker.instances[0].terminate).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('取消时立即终止 Worker，已取消的信号不创建 Worker', async () => {
    const controller = new AbortController()
    const task = runRegexTask(input, { signal: controller.signal })
    controller.abort()
    await expect(task).rejects.toMatchObject({ name: 'AbortError' })
    await expect(runRegexTask(input, { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' })
    expect(MockWorker.instances).toHaveLength(1)
    expect(MockWorker.instances[0].terminate).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })
})
