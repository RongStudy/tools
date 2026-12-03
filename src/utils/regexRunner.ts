import { t } from '../i18n'
import type { RegexTaskInput, RegexTaskResponse, RegexTaskResult } from './regex'
import { runWorkerTask } from './workerTask'

const DEFAULT_TIMEOUT_MS = 1000

type RegexTaskOptions = { signal?: AbortSignal; timeoutMs?: number }

export const runRegexTask = async (
  input: RegexTaskInput,
  { signal, timeoutMs = DEFAULT_TIMEOUT_MS }: RegexTaskOptions = {}
): Promise<RegexTaskResult> => {
  const response = await runWorkerTask<RegexTaskResponse>(
    () => new Worker(new URL('../workers/regex.worker.ts', import.meta.url), { type: 'module' }),
    (worker) => worker.postMessage(input),
    {
      signal,
      timeoutMs,
      timeoutMessage: t('执行超过 {value0}ms，表达式可能存在灾难性回溯', { value0: timeoutMs }),
      failureMessage: t('正则执行失败'),
      includeWorkerErrorMessage: true,
      startupMessage: t('当前环境无法启动 Web Worker，正则执行已暂停。'),
    },
  )
  if (response.ok) return response.result
  throw response.invalidPattern ? new SyntaxError(response.error) : new Error(response.error)
}
