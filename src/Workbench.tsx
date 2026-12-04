import { t, useLocale } from './i18n'
import { Suspense, useCallback, useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { PlatformRouter } from '@platform'
import { setupMonaco } from '@monaco-setup'
import { ToastProvider } from './components/Toast'
import AppShell from './components/AppShell'
import EditorLoading from './components/EditorLoading'
import type { EditorLoadState, MonacoLanguages } from './monaco/types'
import { tools } from './tools/registry'
import { suppressMonacoCancellationErrorLogs } from './utils/monacoErrorFilter'

const ToolRoutes = () => {
  useLocale()
  const location = useLocation()
  const activePath = location.pathname.replace(/\/+$/, '') || '/'
  const activeTool = tools.find((tool) => tool.path === activePath)
  const languages = activeTool?.monacoLanguages
  const keepsMounted = activeTool?.monaco === 'keep-mounted'
  const [requestedEditors, setRequestedEditors] = useState<ReadonlySet<string>>(() => new Set())
  const editorRequested = activeTool?.editorStartup !== 'on-request' || requestedEditors.has(activePath)
  const requestEditor = useCallback(() => {
    setRequestedEditors((paths) => paths.has(activePath) ? paths : new Set(paths).add(activePath))
  }, [activePath])
  const [readyLanguages, setReadyLanguages] = useState<ReadonlySet<MonacoLanguages>>(() => new Set())
  const [failedLanguages, setFailedLanguages] = useState<MonacoLanguages>()
  const languageReady = !languages || readyLanguages.has(languages)
  const [initializationAttempt, setInitializationAttempt] = useState(0)
  const retryMonaco = () => {
    setFailedLanguages(undefined)
    setInitializationAttempt((attempt) => attempt + 1)
  }

  useEffect(() => {
    if (!languages || languageReady || !editorRequested) return
    let cancelled = false
    setFailedLanguages(undefined)
    void setupMonaco(languages).then(() => {
      if (!cancelled) setReadyLanguages((ready) => new Set(ready).add(languages))
    }).catch(() => {
      if (!cancelled) setFailedLanguages(languages)
    })
    return () => { cancelled = true }
  }, [languages, languageReady, editorRequested, initializationAttempt])
  const [mountedCachedPaths, setMountedCachedPaths] = useState<string[]>(() => (
    keepsMounted ? [activePath] : []
  ))
  const cachedTools = tools.filter((tool) => (
    tool.monaco === 'keep-mounted' &&
    (!tool.monacoLanguages || tool.editorStartup || readyLanguages.has(tool.monacoLanguages)) && (
      mountedCachedPaths.includes(tool.path) || tool.path === activePath
    )
  ))
  const rendersBeforeEditor = Boolean(activeTool?.editorStartup)
  const UncachedTool = !keepsMounted && (languageReady || rendersBeforeEditor) ? activeTool?.component : undefined

  useEffect(() => {
    if (!keepsMounted) return

    setMountedCachedPaths((paths) => (
      paths.includes(activePath) ? paths : [...paths, activePath]
    ))
  }, [activePath, keepsMounted])

  const editorLoadFor = (group: MonacoLanguages, tool = activeTool): EditorLoadState => {
    if (readyLanguages.has(group)) return { status: 'ready', retry: retryMonaco }
    if (tool?.editorStartup === 'on-request' && !requestedEditors.has(tool.path)) {
      return { status: 'idle', start: tool.path === activePath ? requestEditor : undefined }
    }
    return { status: failedLanguages === group ? 'error' : 'loading', retry: retryMonaco }
  }
  const toolLoading = <div className="tool-route-loading">{t("工具加载中")}</div>

  return (
    <div className="tool-route-stack">
      {cachedTools.map((tool) => {
        const { path, monacoLanguages, editorStartup, component: ToolComponent } = tool
        const isActive = activePath === path

        return (
          <div
            key={path}
            className={isActive ? 'tool-route-panel active' : 'tool-route-panel'}
            aria-hidden={!isActive}
            ref={(panel) => { if (panel) panel.inert = !isActive }}
          >
            <Suspense fallback={toolLoading}>
              <ToolComponent editorLoad={editorStartup && monacoLanguages ? editorLoadFor(monacoLanguages, tool) : undefined} />
            </Suspense>
          </div>
        )
      })}
      {languages && !languageReady && !rendersBeforeEditor && (
        <div className="tool-route"><EditorLoading {...editorLoadFor(languages)} /></div>
      )}
      {UncachedTool && (
        <div key={activePath} className="tool-route">
          <Suspense fallback={toolLoading}>
            <UncachedTool editorLoad={rendersBeforeEditor && languages ? editorLoadFor(languages) : undefined} />
          </Suspense>
        </div>
      )}
    </div>
  )
}

export default function Workbench() {
  useEffect(() => suppressMonacoCancellationErrorLogs(), [])

  return (
    <ToastProvider>
      <PlatformRouter>
        <AppShell tools={tools}>
          <ToolRoutes />
        </AppShell>
      </PlatformRouter>
    </ToastProvider>
  )
}
