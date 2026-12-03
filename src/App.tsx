import { t, useLocale } from './i18n'
import { Suspense, useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { PlatformRouter } from '@platform'
import { setupMonaco } from '@monaco-setup'
import { ToastProvider } from './components/Toast'
import AppShell from './components/AppShell'
import EditorLoading from './components/EditorLoading'
import MobileAccessNotice from './components/MobileAccessNotice'
import type { EditorLoadState, MonacoLanguages } from './monaco/types'
import { getDeviceKind, TABLET_MIN_WIDTH } from './utils/device'
import { tools } from './tools/registry'
import { ThemeProvider } from './theme'
import { suppressMonacoCancellationErrorLogs } from './utils/monacoErrorFilter'
import './App.css'
import './components/ToolLayout.css'
import './styles/common.css'

const ToolRoutes = () => {
  useLocale()
  const location = useLocation()
  const activePath = location.pathname.replace(/\/+$/, '') || '/'
  const activeTool = tools.find((tool) => tool.path === activePath)
  const languages = activeTool?.monacoLanguages
  const keepsMounted = activeTool?.monaco === 'keep-mounted'
  const [readyLanguages, setReadyLanguages] = useState<ReadonlySet<MonacoLanguages>>(() => new Set())
  const [failedLanguages, setFailedLanguages] = useState<MonacoLanguages>()
  const languageReady = !languages || readyLanguages.has(languages)
  const [initializationAttempt, setInitializationAttempt] = useState(0)
  const retryMonaco = () => {
    setFailedLanguages(undefined)
    setInitializationAttempt((attempt) => attempt + 1)
  }

  useEffect(() => {
    if (!languages || languageReady) return
    let cancelled = false
    setFailedLanguages(undefined)
    void setupMonaco(languages).then(() => {
      if (!cancelled) setReadyLanguages((ready) => new Set(ready).add(languages))
    }).catch(() => {
      if (!cancelled) setFailedLanguages(languages)
    })
    return () => { cancelled = true }
  }, [languages, languageReady, initializationAttempt])
  const [mountedCachedPaths, setMountedCachedPaths] = useState<string[]>(() => (
    keepsMounted ? [activePath] : []
  ))
  const cachedTools = tools.filter((tool) => (
    tool.monaco === 'keep-mounted' &&
    (!tool.monacoLanguages || tool.monacoLanguages === 'mermaid' || readyLanguages.has(tool.monacoLanguages)) && (
      mountedCachedPaths.includes(tool.path) || tool.path === activePath
    )
  ))
  const UncachedTool = keepsMounted || !languageReady ? undefined : activeTool?.component

  useEffect(() => {
    if (!keepsMounted) return

    setMountedCachedPaths((paths) => (
      paths.includes(activePath) ? paths : [...paths, activePath]
    ))
  }, [activePath, keepsMounted])

  const editorLoadFor = (group: MonacoLanguages): EditorLoadState => ({
    status: readyLanguages.has(group) ? 'ready' : failedLanguages === group ? 'error' : 'loading',
    retry: retryMonaco,
  })

  return (
    <div className="tool-route-stack">
      {cachedTools.map(({ path, monacoLanguages, component: ToolComponent }) => {
        const isActive = activePath === path

        return (
          <div
            key={path}
            className={isActive ? 'tool-route-panel active' : 'tool-route-panel'}
            aria-hidden={!isActive}
            ref={(panel) => { if (panel) panel.inert = !isActive }}
          >
            <ToolComponent editorLoad={monacoLanguages === 'mermaid' ? editorLoadFor('mermaid') : undefined} />
          </div>
        )
      })}
      {languages && !languageReady && languages !== 'mermaid' && (
        <div className="tool-route"><EditorLoading {...editorLoadFor(languages)} /></div>
      )}
      {UncachedTool && (
        <div key={activePath} className="tool-route">
          <UncachedTool />
        </div>
      )}
    </div>
  )
}

function App() {
  useLocale()
  useEffect(() => suppressMonacoCancellationErrorLogs(), [])
  const [device] = useState(getDeviceKind)
  const [viewportWidth, setViewportWidth] = useState(() => window.innerWidth)

  useEffect(() => {
    if (device !== 'tablet') return
    const updateWidth = () => setViewportWidth(window.innerWidth)
    window.addEventListener('resize', updateWidth)
    return () => window.removeEventListener('resize', updateWidth)
  }, [device])

  if (device === 'phone' || (device === 'tablet' && viewportWidth < TABLET_MIN_WIDTH)) {
    return (
      <ThemeProvider>
        <MobileAccessNotice tablet={device === 'tablet'} />
      </ThemeProvider>
    )
  }

  return (
    <ToastProvider>
      <PlatformRouter>
        <AppShell tools={tools}>
          <Suspense fallback={<div className="tool-route-loading">{t("工具加载中")}</div>}>
            <ToolRoutes />
          </Suspense>
        </AppShell>
      </PlatformRouter>
    </ToastProvider>
  )
}

export default App
