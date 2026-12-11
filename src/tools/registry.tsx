import { lazy, type ComponentType } from 'react'
import Home from '../pages/Home'
import type { ToolIconName } from '../components/ToolIcon'
import type { EditorLoadState, MonacoLanguages } from '../monaco/types'
import { toolCatalog, type ToolId } from './catalog'

type ToolProps = { editorLoad?: EditorLoadState }

const components: Record<ToolId, ComponentType<ToolProps>> = {
  home: Home,
  json: lazy(() => import('../pages/JsonFormatter')),
  scratchPad: lazy(() => import('../pages/ScratchPad')),
  folderWorkspace: lazy(() => import('../pages/FolderWorkspace')),
  codeDiff: lazy(() => import('../pages/CodeDiff')),
  urlCodec: lazy(() => import('../pages/UrlCodec')),
  qrCode: lazy(() => import('../pages/QrCode')),
  mermaid: lazy(() => import('../pages/MermaidRenderer')),
  timestamp: lazy(() => import('../pages/TimestampConverter')),
  regex: lazy(() => import('../pages/RegexTester')),
  lottie: lazy(() => import('../pages/LottiePlayer')),
}

const monacoLanguages: Partial<Record<ToolId, MonacoLanguages>> = {
  json: 'json',
  lottie: 'json',
  mermaid: 'mermaid',
  scratchPad: 'code',
  folderWorkspace: 'code',
  codeDiff: 'code',
}

export type ToolDefinition = {
  path: string
  title: string
  navTitle: string
  description: string
  category: string
  icon?: ToolIconName
  iconSrc?: string
  component: ComponentType<ToolProps>
  isTool?: boolean
  monaco?: 'on-demand' | 'keep-mounted'
  monacoLanguages?: MonacoLanguages
  editorStartup?: 'parallel' | 'on-request'
}

const editorStartup: Partial<Record<ToolId, ToolDefinition['editorStartup']>> = {
  json: 'parallel',
  scratchPad: 'parallel',
  codeDiff: 'parallel',
  folderWorkspace: 'on-request',
  lottie: 'on-request',
  mermaid: 'on-request',
}

export const tools: ToolDefinition[] = toolCatalog.map(({ id, ...tool }) => ({
  ...tool,
  component: components[id],
  monacoLanguages: monacoLanguages[id],
  editorStartup: editorStartup[id],
}))
