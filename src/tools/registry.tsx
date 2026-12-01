import { lazy, type ComponentType } from 'react'
import Home from '../pages/Home'
import type { ToolIconName } from '../components/ToolIcon'
import { toolCatalog, type ToolId } from './catalog'

const components: Record<ToolId, ComponentType> = {
  home: Home,
  json: lazy(() => import('../pages/JsonFormatter')),
  scratchPad: lazy(() => import('../pages/ScratchPad')),
  codeDiff: lazy(() => import('../pages/CodeDiff')),
  urlCodec: lazy(() => import('../pages/UrlCodec')),
  qrCode: lazy(() => import('../pages/QrCode')),
  mermaid: lazy(() => import('../pages/MermaidRenderer')),
  timestamp: lazy(() => import('../pages/TimestampConverter')),
  regex: lazy(() => import('../pages/RegexTester')),
  lottie: lazy(() => import('../pages/LottiePlayer')),
}

export type ToolDefinition = {
  path: string
  title: string
  navTitle: string
  description: string
  category: string
  icon?: ToolIconName
  iconSrc?: string
  component: ComponentType
  isTool?: boolean
  monaco?: 'on-demand' | 'keep-mounted'
}

export const tools: ToolDefinition[] = toolCatalog.map(({ id, ...tool }) => ({
  ...tool,
  component: components[id],
}))
