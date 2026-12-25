import DOMPurify from 'dompurify'
import { describe, expect, it } from 'vitest'
import {
  markdownExportBaseStyles,
  renderMarkdown,
} from '../markdownRenderer'
import { DEFAULT_MARKDOWN_CODE } from '../markdownExample'

describe('renderMarkdown', () => {
  it('按顶层块记录源码行，保留空行、隐藏注释、跨块引用和图表围栏的位置', () => {
    const source = [
      '# Title', '', '<!-- hidden', '-->', '', '[link][id]', '',
      '```mermaid', 'flowchart TD', ' A --> B', '```', '', '![tall](photo.png)', '', '[id]: /doc',
    ].join('\r\n')
    const preview = document.createElement('div')
    preview.innerHTML = renderMarkdown(source, true).html
    expect(Array.from(preview.children, (block) => block.getAttribute('data-md-lines')))
      .toEqual(['1:1', '6:6', '8:11', '13:13'])
    expect(preview.querySelector('a')).toHaveAttribute('href', '/doc')
    expect(preview.querySelector('.mermaid-block')).toHaveAttribute('data-md-lines', '8:11')
    expect(renderMarkdown(source).html).not.toContain('data-md-lines')
  })

  it('渲染标题与列表', () => {
    const { html } = renderMarkdown('# 标题\n\n- 一\n- 二')
    expect(html).toContain('<h1')
    expect(html).toContain('<li>一</li>')
    expect(html).toContain('<li>二</li>')
  })

  it('渲染 GFM 表格', () => {
    const { html } = renderMarkdown('| a | b |\n| --- | --- |\n| 1 | 2 |')
    expect(html).toContain('<table>')
    expect(html).toContain('<th>a</th>')
    expect(html).toContain('<td>1</td>')
  })

  it('渲染行内与块级 LaTeX 公式', () => {
    const { html } = renderMarkdown('行内公式：$E = mc^2$\n\n$$\n\\int_0^1 x\\,dx\n$$')
    expect(html).toContain('class="katex"')
    expect(html).toContain('katex-display')
  })

  it('代码块语法高亮', () => {
    const { html } = renderMarkdown('```ts\nconst a: number = 1\n```')
    expect(html).toContain('hljs')
    expect(html).toContain('language-ts')
  })

  it('isolates Markdown from hooks installed by other renderers', () => {
    const hook = (node: Element) => { if (node.tagName === 'A') node.setAttribute('title', 'other renderer') }
    DOMPurify.addHook('afterSanitizeAttributes', hook)
    try {
      const { html } = renderMarkdown('[link](https://example.org/)')
      expect(html).toContain('href="https://example.org/"')
      expect(html).not.toContain('other renderer')
    } finally {
      DOMPurify.removeHook('afterSanitizeAttributes', hook)
    }
  })

  it('移除危险 HTML', () => {
    const { html } = renderMarkdown('<script>alert(1)</script>\n\n**safe**')
    expect(html).not.toContain('<script')
    expect(html).toContain('<strong>safe</strong>')
  })

  it.each([true, false])('filters raw SVG, event attributes and script URLs (source lines: %s)', (lines) => {
    const source = [
      '<img src=x onerror=alert(1)>',
      '[click](javascript:alert(1))',
      '<svg><title>Raw SVG</title></svg>',
      '[Docs](https://example.org/docs)',
    ].join('\n\n')
    const { html } = renderMarkdown(source, lines)
    expect(html).not.toMatch(/onerror|javascript:|<svg/i)
    expect(html).toContain('href="https://example.org/docs"')
    expect(html).toContain('click')
  })

  it('注释中的 Mermaid 箭头不会提前结束隐藏模板', () => {
    const { html } = renderMarkdown([
      '# 正式正文',
      '',
      '<!-- 以下为模板骨架，不构成正文。',
      '',
      '## 隐藏模板',
      '',
      '```mermaid',
      'flowchart LR',
      '  A["触发条件"] --> B["用户动作"]',
      '  B --> C{"业务判断"}',
      '```',
      '',
      '## 隐藏验收表',
      '',
      '| 验收 ID | Given |',
      '| --- | --- |',
      '| AC-001 | `<条件>` |',
      '-->',
      '',
      '## 后续正文',
    ].join('\n'))
    const preview = document.createElement('div')
    preview.innerHTML = html
    expect(preview.textContent).toBe('正式正文\n后续正文\n')
    expect(preview.querySelector('pre, table, .mermaid-block')).toBeNull()
  })

  it('keeps source lines aligned across repeated comments and a final line without a newline', () => {
    const source = '<!-- comment -->\n\n## Body\n\n'.repeat(500) + '<!-- final -->'
    const { html } = renderMarkdown(source, true)
    expect(html.match(/<h2 /g)).toHaveLength(500)
    expect(html).toContain('data-md-lines="1999:1999">Body</h2>')
    expect(html).not.toContain('comment')
  })

  it('保持普通、行内和连续注释的结束位置', () => {
    const { html } = renderMarkdown([
      '<!-- 注释一 -->',
      '',
      '正文 <!-- 行内注释 --> 保留',
      '',
      '<!-- 多行注释',
      '在这里结束 -->',
      '',
      '**后续内容**',
      '',
      '<!-- 注释二 -->',
    ].join('\n'))
    expect(html).toContain('正文  保留')
    expect(html).toContain('<strong>后续内容</strong>')
    expect(html).not.toContain('注释')
  })

  it.each(['```', '~~~~'])('注释中的 %s 围栏保留箭头，较短围栏不结束代码块', (fence) => {
    const { html } = renderMarkdown([
      '<!-- 隐藏模板',
      `${fence}mermaid`,
      'A --> B',
      fence[0].repeat(fence.length - 1),
      'B --> C',
      fence,
      '隐藏文字',
      '-->',
      '',
      '保留正文',
    ].join('\n'))
    expect(html).toBe('<p>保留正文</p>\n')
  })

  it('代码示例中的 HTML 注释保持为代码，不被隐藏', () => {
    const { html } = renderMarkdown('```text\n<!-- 示例\nA --> B\n-->\n```\n\n`<!-- 行内代码 -->`')
    expect(html).toContain('&lt;!-- 示例')
    expect(html).toContain('A --&gt; B')
    expect(html).toContain('<code>&lt;!-- 行内代码 --&gt;</code>')
  })

  it('未闭合注释隐藏至文档末尾，独立结束符可关闭未闭合围栏', () => {
    expect(renderMarkdown('# 正文\n\n<!-- 隐藏\n```mermaid\nA --> B').html).toBe('<h1>正文</h1>\n')
    expect(renderMarkdown('<!-- 隐藏\n```mermaid\nA --> B\n-->\n\n保留').html).toBe('<p>保留</p>\n')
  })

  it('mermaid 代码块输出占位容器，源码只属于本次预览', () => {
    const source = 'flowchart LR\n  A --> B\n  B --> C'
    const { html, mermaidBlockSources } = renderMarkdown('```mermaid\n' + source + '\n```')
    expect(html).toContain('mermaid-block')
    expect(html).toContain('正在渲染图表')

    const preview = document.createElement('div')
    preview.innerHTML = html
    const block = preview.querySelector('.mermaid-block')
    expect(block).not.toBeNull()
    expect(mermaidBlockSources.get(block!.id)).toBe(source)
    expect(renderMarkdown('# 新预览').mermaidBlockSources.size).toBe(0)
    expect(html).not.toContain('language-mermaid')
  })

  it('默认示例包含各类型内容且可渲染', () => {
    expect(DEFAULT_MARKDOWN_CODE).not.toMatch(/[\u3400-\u9fff]/u)
    const { html } = renderMarkdown(DEFAULT_MARKDOWN_CODE)
    expect(html).toContain('<h1')
    expect(html).toContain('<table>')
    expect(html).toContain('katex')
    expect(html).toContain('hljs')
  })

  it('导出基础样式随预览布局变化', () => {
    // 铺满：无最大宽度、从左起
    expect(markdownExportBaseStyles('full')).toContain('max-width:none')
    expect(markdownExportBaseStyles('full')).toContain('margin:0;')
    // 居中：限制最大宽度并水平居中
    expect(markdownExportBaseStyles('centered')).toContain('max-width:52rem')
    expect(markdownExportBaseStyles('centered')).toContain('margin:0 auto')
  })
})
