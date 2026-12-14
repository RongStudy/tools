/// <reference types="vite/client" />
import type { ToolIconName } from '../components/ToolIcon'
import catalog from './catalog.json'

type ToolMetadata = {
  path: string
  title: string
  navTitle: string
  category: string
  icon: ToolIconName
  iconFile?: string
  description?: string
  keywords?: string[]
  isTool?: boolean
  monaco?: 'on-demand' | 'keep-mounted'
  homeCard?: {
    order: number
    title: string
    subtitle: string
    preview: string
  }
}

export type ToolId = keyof typeof catalog

const icons = import.meta.glob<string>('../assets/tool-icons/*.{webp,svg}', {
  eager: true,
  import: 'default',
  query: '?url',
})
const metadata: Record<ToolId, ToolMetadata> = catalog as Record<ToolId, ToolMetadata>

export const toolCatalog = (Object.keys(metadata) as ToolId[]).map((id) => {
  const { iconFile, ...tool } = metadata[id]
  return {
    id,
    ...tool,
    description: tool.description ?? '',
    iconSrc: iconFile ? icons[`../assets/tool-icons/${iconFile}`] : undefined,
  }
})

export const homeCards = toolCatalog.flatMap(({ path, icon, iconSrc, homeCard }) => (
  homeCard ? [{ path, icon, iconSrc, ...homeCard }] : []
)).sort((first, second) => first.order - second.order)
