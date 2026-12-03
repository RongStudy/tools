import { t } from '../i18n'
import type { RegexTaskInput, RegexTaskResponse, RegexTaskResult } from './regex'

const DEFAULT_TIMEOUT_MS = 1000

type RegexTaskOptions = { signal?: AbortSignal; timeoutMs?: number }

export const runRegexTask = (
  input: RegexTaskInput,
  { signal, timeoutMs = DEFAULT_TIMEOUT_MS }: RegexTaskOptions = {}
): Promise<RegexTaskResult> => {
  const cancelled = () => new DOMException('Cancelled', 'AbortError')
  if (signal?.aborted) return Promise.reject(cancelled())

  return new Promise((resolve, reject) => {
    let worker: Worker
    try {
      worker = new Worker(new URL('../workers/regex.worker.ts', import.meta.url), { type: 'module' })
    } catch {
      reject(new Error(t("当前环境无法启动 Web Worker，正则执行已暂停。")))
      return
    }

    const cleanup = () => {
      window.clearTimeout(timeout)
      signal?.removeEventListener('abort', abort)
      worker.onmessage = null
      worker.onerror = null
      worker.onmessageerror = null
      worker.terminate()
    }
    const fail = (error: Error) => {
      cleanup()
      reject(error)
    }
    const abort = () => fail(cancelled())
    const timeout = window.setTimeout(() => {
      fail(new Error(t("执行超过 {value0}ms，表达式可能存在灾难性回溯", { value0: timeoutMs })))
    }, timeoutMs)
    signal?.addEventListener('abort', abort, { once: true })

    worker.onmessage = (event: MessageEvent<RegexTaskResponse>) => {
      cleanup()
      const response = event.data
      if (response.ok) resolve(response.result)
      else reject(response.invalidPattern ? new SyntaxError(response.error) : new Error(response.error))
    }
    worker.onerror = (event) => fail(new Error(event.message || t("正则执行失败")))
    worker.onmessageerror = () => fail(new Error(t("正则执行失败")))

    try {
      worker.postMessage(input)
    } catch {
      fail(new Error(t("正则执行失败")))
    }
  })
}
