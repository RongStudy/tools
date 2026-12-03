import { withStylesheetRetry } from '../utils/withStylesheetRetry'
import type { MonacoLanguages, MonacoSetup } from './types'

const loadRuntime = withStylesheetRetry(() => import('./runtime'))
let initialization: Promise<void> | undefined
const languageLoads = new Map<MonacoLanguages, Promise<void>>()

const loadLanguages: Record<MonacoLanguages, () => Promise<unknown>> = {
  json: () => import('monaco-editor/languages/features/json/register').then(({ jsonDefaults }) => {
    jsonDefaults.setDiagnosticsOptions({ ...jsonDefaults.diagnosticsOptions, validate: true, enableSchemaRequest: false })
  }),
  mermaid: () => import('./mermaid').then(({ registerMermaidLanguage }) => registerMermaidLanguage()),
  code: () => Promise.all([
    ensureLanguages('json'),
    ensureLanguages('mermaid'),
    import('./languageServices').then(({ configureBuiltinLanguageServices }) => configureBuiltinLanguageServices()),
  ]),
}

function ensureLanguages(languages: MonacoLanguages): Promise<void> {
  const existing = languageLoads.get(languages)
  if (existing) return existing

  const loading = loadLanguages[languages]().then(() => undefined).catch((error: unknown) => {
    languageLoads.delete(languages)
    throw error
  })
  languageLoads.set(languages, loading)
  return loading
}

/** Both targets initialize the shared local editor and register the languages the tool can use. */
export const setupMonaco: MonacoSetup = async (languages) => {
  initialization ??= loadRuntime().then(({ initializeMonaco }) => initializeMonaco()).catch((error: unknown) => {
    initialization = undefined
    throw error
  })
  // Language providers can initialize Monaco's singleton services on first access.
  await initialization
  await ensureLanguages(languages)
}
