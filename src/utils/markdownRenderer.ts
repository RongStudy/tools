import { t } from '../i18n'
/**
 * Markdown 渲染模块（纯前端）
 *
 * - Marked + marked-katex-extension：GFM（表格/删除线/任务列表/自动链接）+ LaTeX 数学公式
 * - 使用私有 Marked 实例，避免 katex 扩展污染全局 marked（mermaid 内部也使用 marked 渲染节点标签）
 * - highlight.js：围栏代码块语法高亮
 * - DOMPurify：渲染结果消毒后再注入 DOM
 */
import { Marked, Parser, Renderer } from 'marked'
import markedKatex from 'marked-katex-extension'
import hljs from 'highlight.js/lib/common'
import createDOMPurify from 'dompurify'
import 'katex/dist/katex.min.css'
import 'highlight.js/styles/github-dark.css'
import hljsThemeCss from 'highlight.js/styles/github.css?inline'

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

export type MarkdownRenderResult = {
  html: string
  mermaidBlockSources: ReadonlyMap<string, string>
}

let markdownRenderId = 0
const markdown = new Marked({ gfm: true, breaks: true })
// Mermaid installs link hooks on the shared instance when rendering labels.
const markdownPurifier = createDOMPurify()

markdown.use(
  markedKatex({
    throwOnError: false,
    errorColor: '#f87171',
    // nonStandard: 允许 $ 紧贴中文标点（如 "公式：$x^2$"）时也能解析行内公式
    nonStandard: true,
  })
)

markdown.use({
  extensions: [{
    name: 'markdownComment',
    level: 'block',
    tokenizer(source) {
      if (!/^ {0,3}<!--/.test(source)) return

      // 文档模板注释可能包裹 Mermaid 代码，围栏内的 --> 是箭头而非结束符。
      // 在词法阶段整体消费注释，避免提前结束后破坏后续 Markdown 的结构。
      let fence = ''
      let offset = 0
      // Marked passes the entire remaining document to each tokenizer call.
      while (offset < source.length) {
        const newline = source.indexOf('\n', offset)
        const line = source.slice(offset, newline < 0 ? source.length : newline)
        const closing = line.indexOf('-->')
        if (closing !== -1 && (!fence || /^\s*-->\s*$/.test(line))) {
          return { type: 'markdownComment', raw: source.slice(0, offset + closing + 3) }
        }

        const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
        if (marker) {
          if (!fence && (marker[1][0] !== '`' || !marker[2].includes('`'))) {
            fence = marker[1]
          } else if (
            marker[1][0] === fence[0] &&
            marker[1].length >= fence.length &&
            !marker[2].trim()
          ) {
            fence = ''
          }
        }
        if (newline < 0) break
        offset = newline + 1
      }

      return { type: 'markdownComment', raw: source }
    },
    renderer() {
      return ''
    },
  }],
})

// Lex the entire document first so references still work across blocks. Mark the
// outer element only, keeping lists, tables, code fences and math intact.
const renderWithSourceLines = (source: string, renderer: Renderer) => {
  const parser = new Parser({ ...markdown.defaults, renderer })
  let line = 1
  return markdown.lexer(source).map((token) => {
    const start = line
    line += token.raw.match(/\n/g)?.length ?? 0
    const html = parser.parse([token])
    if (!html) return ''
    const end = line - (token.raw.match(/\n+$/)?.[0].length ?? 0)
    return html.replace(/^(\s*<[a-z][\w-]*)(?=[\s/>])/i, `$1 data-md-lines="${start}:${end}"`)
  }).join('')
}

/** 返回已消毒的 HTML，以及本次预览中占位容器对应的 Mermaid 源码。 */
export const renderMarkdown = (source: string, withSourceLines = false): MarkdownRenderResult => {
  const renderId = ++markdownRenderId
  const mermaidBlockSources = new Map<string, string>()
  const renderer = new Renderer()
  renderer.code = ({ text, lang }) => {
    const language = (lang || '').trim().split(/\s+/)[0]

    if (language === 'mermaid') {
      // 源码留在本次渲染的结果中，DOMPurify 会剥离值含 "-->" 的 data-* 属性。
      const id = `mmb-${renderId}-${mermaidBlockSources.size + 1}`
      mermaidBlockSources.set(id, text)
      return `<div class="mermaid-block" id="${id}">` +
        t("<div class=\"mermaid-block-loading\">正在渲染图表...</div></div>")
    }

    if (language && hljs.getLanguage(language)) {
      const highlighted = hljs.highlight(text, { language, ignoreIllegals: true }).value
      return `<pre><code class="hljs language-${language}">${highlighted}</code></pre>`
    }

    return `<pre><code class="hljs">${escapeHtml(text)}</code></pre>`
  }

  const rawHtml = withSourceLines
    ? renderWithSourceLines(source, renderer)
    : markdown.parse(source, { async: false, renderer })
  return {
    html: markdownPurifier.sanitize(rawHtml, { USE_PROFILES: { html: true } }),
    mermaidBlockSources,
  }
}

/** Markdown 预览布局：铺满（从左起）或居中 */
export type MarkdownLayout = 'full' | 'centered'

export const markdownExportHighlightStyles = hljsThemeCss

/** 导出独立 HTML 时的基础排版样式，随当前预览布局生成（与显示格式保持一致） */
export const markdownExportBaseStyles = (layout: MarkdownLayout): string => `
.markdown-export-body{margin:0;background:#ffffff;color:#1f2328;font:16px/1.7 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;}
.markdown-export-main{max-width:${layout === 'centered' ? '52rem' : 'none'};margin:${layout === 'centered' ? '0 auto' : '0'};padding:2rem 1.5rem;}
.markdown-export-main h1,.markdown-export-main h2,.markdown-export-main h3{line-height:1.3;border-bottom:1px solid #d8dee4;padding-bottom:.3em;}
.markdown-export-main pre{background:#eef1f5;color:#24292e;padding:1rem;border-radius:8px;overflow:auto;}
.markdown-export-main pre code.hljs{background:transparent;padding:0;}
.markdown-export-main code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;}
.markdown-export-main table{border-collapse:collapse;}
.markdown-export-main th,.markdown-export-main td{border:1px solid #d8dee4;padding:.4rem .7rem;}
.markdown-export-main blockquote{margin:1em 0;padding:.2em 1em;border-left:3px solid #5e6ad2;color:#57606a;background:#f6f8fa;}
.markdown-export-main img{max-width:100%;}
.markdown-export-main .mermaid-block svg{display:block;margin:0 auto;max-width:100%;height:auto;}
.markdown-export-main .katex-block{overflow-x:auto;overflow-y:hidden;}
`
