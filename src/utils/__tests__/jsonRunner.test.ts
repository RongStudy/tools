import { afterEach, expect, it, vi } from 'vitest'
import { runJsonTask } from '../jsonRunner'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('releases the JSON worker immediately if submission fails', async () => {
  vi.useFakeTimers()
  const controller = new AbortController()
  const removeListener = vi.spyOn(controller.signal, 'removeEventListener')
  const worker = {
    onmessage: null,
    onerror: null,
    onmessageerror: null,
    terminate: vi.fn(),
    postMessage: vi.fn(() => { throw new DOMException('Cannot clone request', 'DataCloneError') }),
  }
  vi.stubGlobal('Worker', class { constructor() { return worker } })

  await expect(runJsonTask('{"a": 1}', 'compress', 2, controller.signal)).rejects.toThrow('处理失败，请重试')
  expect(worker.terminate).toHaveBeenCalledOnce()
  expect(removeListener).toHaveBeenCalledWith('abort', expect.any(Function))
  expect(vi.getTimerCount()).toBe(0)
  expect(worker.onmessage).toBeNull()
  expect(worker.onerror).toBeNull()
  expect(worker.onmessageerror).toBeNull()
  controller.abort()
  expect(worker.terminate).toHaveBeenCalledOnce()
})
