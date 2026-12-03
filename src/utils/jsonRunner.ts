import { getLocale, t } from '../i18n'
import { transformJson, type JsonOperation } from './jsonText'
import { runWorkerTask, workerTaskCancelled } from './workerTask'

export const LARGE_JSON_THRESHOLD = 50_000

export const runJsonTask = async (text: string, operation: JsonOperation, indentSize: number, signal: AbortSignal): Promise<string> => {
  if (signal.aborted) throw workerTaskCancelled()
  if (typeof Worker === 'undefined') {
    await Promise.resolve()
    if (signal.aborted) throw workerTaskCancelled()
    return transformJson(text, operation, indentSize)
  }

  const response = await runWorkerTask<{ output?: string; error?: string }>(
    () => new Worker(new URL('../workers/json.worker.ts', import.meta.url), { type: 'module' }),
    (worker) => worker.postMessage({ text, operation, indentSize, locale: getLocale() }),
    {
      signal,
      timeoutMs: 15_000,
      timeoutMessage: t('处理超时，请减少内容后重试'),
      failureMessage: t('处理失败，请重试'),
    },
  )
  if (response.error) throw new Error(response.error)
  return response.output ?? ''
}
