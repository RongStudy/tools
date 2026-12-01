/**
 * 内容格式检测：区分 Mermaid 与 Markdown
 *
 * 跳过 Mermaid 支持的开头 YAML front matter、空行和注释后，检查图类型关键字。
 */

export type ContentFormat = 'mermaid' | 'markdown'

export const MERMAID_DIAGRAM_KEYWORDS = [
  'flowchart',
  'graph',
  'sequenceDiagram',
  'classDiagram',
  'classDiagram-v2',
  'stateDiagram',
  'stateDiagram-v2',
  'erDiagram',
  'gantt',
  'pie',
  'journey',
  'mindmap',
  'timeline',
  'gitGraph',
  'quadrantChart',
  'requirementDiagram',
  'C4Context',
  'C4Container',
  'C4Component',
  'C4Dynamic',
  'C4Deployment',
  'sankey-beta',
  'block-beta',
  'xychart-beta',
  'packet-beta',
  'zenuml',
  'kanban',
  'architecture-beta',
  'info',
] as const

const KEYWORD_SET = new Set<string>(MERMAID_DIAGRAM_KEYWORDS)
const FRONT_MATTER = /^([ \t]*)---[ \t]*\r?\n(?:.*\r?\n)*?\1---[ \t]*\r?\n/

/**
 * 根据内容判断渲染格式。
 * @returns 'mermaid' | 'markdown'；内容为空或只有注释时返回 null
 */
export const detectFormat = (source: string): ContentFormat | null => {
  const frontMatter = FRONT_MATTER.exec(source)
  for (const line of source.slice(frontMatter?.[0].length ?? 0).split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('%%')) continue

    const firstToken = trimmed.split(/\s+/)[0]
    return KEYWORD_SET.has(firstToken) ? 'mermaid' : 'markdown'
  }

  return frontMatter ? 'markdown' : null
}
