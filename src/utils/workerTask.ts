export const workerTaskCancelled = () => new DOMException('Cancelled', 'AbortError')

type WorkerTaskOptions = {
  signal?: AbortSignal
  timeoutMs: number
  timeoutMessage: string
  failureMessage: string
  startupMessage?: string
  includeWorkerErrorMessage?: boolean
}

export function runWorkerTask<Response>(
  createWorker: () => Worker,
  submit: (worker: Worker) => void,
  { signal, timeoutMs, timeoutMessage, failureMessage, startupMessage = failureMessage, includeWorkerErrorMessage = false }: WorkerTaskOptions,
): Promise<Response> {
  if (signal?.aborted) return Promise.reject(workerTaskCancelled())

  return new Promise((resolve, reject) => {
    let worker: Worker
    try {
      worker = createWorker()
    } catch {
      reject(new Error(startupMessage))
      return
    }

    let settled = false
    const cleanup = () => {
      if (settled) return false
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      worker.onmessage = null
      worker.onerror = null
      worker.onmessageerror = null
      worker.terminate()
      return true
    }
    const fail = (error: Error) => {
      if (cleanup()) reject(error)
    }
    const abort = () => fail(workerTaskCancelled())
    const timer = setTimeout(() => fail(new Error(timeoutMessage)), timeoutMs)

    signal?.addEventListener('abort', abort, { once: true })
    worker.onmessage = (event: MessageEvent<Response>) => {
      if (cleanup()) resolve(event.data)
    }
    worker.onerror = (event) => fail(new Error((includeWorkerErrorMessage && event.message) || failureMessage))
    worker.onmessageerror = () => fail(new Error(failureMessage))

    try {
      submit(worker)
    } catch {
      fail(new Error(failureMessage))
    }
  })
}
