import { retryableLazy } from '../utils/retryableLazy'
import { type ComponentType } from 'react'
import Home from '../pages/Home'
import type { ToolIconName } from '../components/ToolIcon'
import type { EditorLoadState, MonacoLanguages } from '../monaco/types'
import { toolCatalog, type ToolId } from './catalog'

type ToolProps = { editorLoad?: EditorLoadState }

const components: Record<ToolId, ComponentType<ToolProps>> = {
  home: Home,
  json: retryableLazy(() => import('../pages/JsonFormatter')),
  scratchPad: retryableLazy(() => import('../pages/ScratchPad')),
  folderWorkspace: retryableLazy(() => import('../pages/FolderWorkspace')),
  codeDiff: retryableLazy(() => import('../pages/CodeDiff')),
  urlCodec: retryableLazy(() => import('../pages/UrlCodec')),
  qrCode: retryableLazy(() => import('../pages/QrCode')),
  mermaid: retryableLazy(() => import('../pages/MermaidRenderer')),
  timestamp: retryableLazy(() => import('../pages/TimestampConverter')),
  regex: retryableLazy(() => import('../pages/RegexTester')),
  lottie: retryableLazy(() => import('../pages/LottiePlayer')),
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
  keywords?: string[]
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
  keywords: [...(tool.keywords ?? []), ...(tool.homeCard ? [tool.homeCard.title, tool.homeCard.subtitle] : [])],
  component: components[id],
  monacoLanguages: monacoLanguages[id],
  editorStartup: editorStartup[id],
}))
