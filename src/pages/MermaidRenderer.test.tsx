import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EditorProps } from '@monaco-editor/react'
import { ToastProvider } from '../components/Toast'
import { ThemeProvider } from '../theme'
import { useAppTheme } from '../themeContext'
import { deferred, memoryLocalFile } from '../test/localFileMock'
import * as localFileHandles from '../utils/localFileHandles'
import { writeExpiringStorage } from '../utils/expiringStorage'
import { RendererLoadError } from '../utils/mermaidRenderer'
import MermaidRenderer, { DEFAULT_MERMAID_CODE } from './MermaidRenderer'

const { mermaidRenderMock, setMarkersMock, renderCommands } = vi.hoisted(() => ({
  mermaidRenderMock: vi.fn(),
  setMarkersMock: vi.fn(),
  renderCommands: [] as Array<() => void>,
}))

vi.mock('mermaid', () => ({
  default: {
    initialize: vi.fn(),
    render: mermaidRenderMock,
  },
}))

vi.mock('@monaco-editor/react', async () => {
  const { useEffect, useRef } = await import('react')
  const MockEditor = ({ value, onChange, onMount, language, theme }: {
    value?: string
    language?: string
    theme?: string
    onChange?: (value: string | undefined) => void
    onMount?: EditorProps['onMount']
  }) => {
    const source = useRef(value)
    source.current = value
    const mount = useRef(onMount)
    useEffect(() => {
      const model = {
        getLineCount: () => (source.current ?? '').split('\n').length,
        getLineMaxColumn: (line: number) => ((source.current ?? '').split('\n')[line - 1]?.length ?? 0) + 1,
      }
      mount.current?.({
        getModel: () => model,
        getValue: () => source.current ?? '',
        addCommand: (_key: number, command: () => void) => { renderCommands.push(command) },
      } as unknown as Parameters<NonNullable<EditorProps['onMount']>>[0], {
        KeyMod: { CtrlCmd: 1 }, KeyCode: { Enter: 2 }, MarkerSeverity: { Error: 8 },
        Uri: { parse: (path: string) => path },
        editor: { setModelMarkers: setMarkersMock, getModel: () => null },
      } as unknown as Parameters<NonNullable<EditorProps['onMount']>>[1])
    }, [])
    return (
      <textarea
        aria-label="内容编辑器"
        data-language={language}
        data-theme={theme}
        value={value}
        onChange={(event) => onChange?.(event.target.value)}
      />
    )
  }
  return { default: MockEditor }
})


function openOptions(name: string | RegExp) {
  const trigger = screen.getByRole('button', { name })
  if (trigger.getAttribute('aria-expanded') !== 'true') fireEvent.click(trigger)
}

describe('MermaidRenderer', () => {
  afterEach(() => vi.unstubAllGlobals())

  beforeEach(() => {
    localStorage.clear()
    mermaidRenderMock.mockReset()
    setMarkersMock.mockClear()
    renderCommands.length = 0
    mermaidRenderMock.mockResolvedValue({
      svg: '<svg viewBox="0 0 120 60"><text>diagram</text></svg>',
    })
  })

  it('switches Monaco and Mermaid themes without replacing the editor', async () => {
    localStorage.setItem('dev-tools:theme', 'dark')
    const ThemeToggle = () => {
      const { setThemePreference } = useAppTheme()
      return <button onClick={() => setThemePreference('light')}>切换主题</button>
    }
    render(<ThemeProvider><ToastProvider><ThemeToggle /><MermaidRenderer /></ToastProvider></ThemeProvider>)
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })
    const editor = screen.getByLabelText('内容编辑器')
    expect(editor).toHaveAttribute('data-theme', 'vs-dark')

    fireEvent.click(screen.getByRole('button', { name: '切换主题' }))
    await waitFor(() => expect(editor).toHaveAttribute('data-theme', 'vs'))
    await waitFor(() => expect(mermaidRenderMock).toHaveBeenCalledTimes(2))
    expect(editor).toBe(screen.getByLabelText('内容编辑器'))
  })

  it('默认示例会自动渲染为图表', async () => {
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)

    await waitFor(() => {
      expect(mermaidRenderMock).toHaveBeenCalledWith(
        expect.stringMatching(/^mermaid-diagram-/),
        DEFAULT_MERMAID_CODE
      )
    })

    expect(await screen.findByRole('img', { name: 'Mermaid 图表预览' })).toHaveTextContent('diagram')
    expect(screen.getByRole('status')).toHaveTextContent('已渲染')
  })

  it('渲染组件加载失败时提示重试，不标记语法错误', async () => {
    mermaidRenderMock.mockRejectedValueOnce(new RendererLoadError(new Error('offline')))
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)

    expect(await screen.findByText('渲染组件加载失败，请重试。')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('渲染组件加载失败')
    expect(setMarkersMock).toHaveBeenLastCalledWith(expect.anything(), 'mermaid-renderer', [])
    expect(screen.getByLabelText('内容编辑器')).toHaveValue(DEFAULT_MERMAID_CODE)

    fireEvent.click(screen.getByRole('button', { name: '渲染' }))
    expect(await screen.findByRole('img', { name: 'Mermaid 图表预览' })).toBeInTheDocument()
  })

  it('同一份 Markdown 里的多个图共享渲染组件加载失败的结果', async () => {
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })
    mermaidRenderMock.mockClear()
    mermaidRenderMock.mockRejectedValueOnce(new RendererLoadError(new Error('offline')))
    const code = '# 标题\n\n```mermaid\nflowchart LR\nA --> B\n```\n\n```mermaid\nflowchart LR\nC --> D\n```'
    fireEvent.change(screen.getByLabelText('内容编辑器'), { target: { value: code } })

    await waitFor(() => expect(screen.getAllByText('渲染组件加载失败，请重试。')).toHaveLength(2))
    expect(mermaidRenderMock).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('heading', { name: '标题' })).toBeInTheDocument()
  })

  it('单一图种的模块加载失败时继续渲染其他内嵌图', async () => {
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })
    mermaidRenderMock.mockClear()
    mermaidRenderMock.mockRejectedValueOnce(new RendererLoadError(new Error('flowchart unavailable'), 'diagram'))
    const code = '# 标题\n\n```mermaid\nflowchart LR\nA --> B\n```\n\n```mermaid\nsequenceDiagram\nA->>B: Hello\n```'
    fireEvent.change(screen.getByLabelText('内容编辑器'), { target: { value: code } })

    expect(await screen.findByText('渲染组件加载失败，请重试。')).toBeInTheDocument()
    const preview = screen.getByTestId('markdown-preview')
    await waitFor(() => expect(preview.querySelector('.mermaid-block svg')).not.toBeNull())
    expect(mermaidRenderMock).toHaveBeenCalledTimes(2)
    expect(preview.querySelectorAll('.mermaid-inline-error')).toHaveLength(1)
  })

  it('在编辑器加载及重试期间保留可用的图表预览', async () => {
    const retry = vi.fn()
    const { rerender } = render(<ToastProvider><MermaidRenderer editorLoad={{ status: 'loading', retry }} /></ToastProvider>)
    const preview = await screen.findByRole('img', { name: 'Mermaid 图表预览' })
    expect(screen.getByText('编辑器加载中')).toBeInTheDocument()
    expect(screen.queryByLabelText('内容编辑器')).not.toBeInTheDocument()

    rerender(<ToastProvider><MermaidRenderer editorLoad={{ status: 'error', retry }} /></ToastProvider>)
    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(retry).toHaveBeenCalledOnce()
    expect(screen.getByRole('img', { name: 'Mermaid 图表预览' })).toBe(preview)

    rerender(<ToastProvider><MermaidRenderer editorLoad={{ status: 'ready', retry }} /></ToastProvider>)
    expect(screen.getByLabelText('内容编辑器')).toHaveValue(DEFAULT_MERMAID_CODE)
    expect(screen.getByRole('img', { name: 'Mermaid 图表预览' })).toBe(preview)
  })

  it('在自动渲染触发前手动渲染，只执行一次图表渲染', async () => {
    vi.useFakeTimers()
    try {
      render(<ToastProvider><MermaidRenderer /></ToastProvider>)
      fireEvent.click(screen.getByRole('button', { name: '渲染' }))
      await act(async () => { await vi.advanceTimersByTimeAsync(350) })
      expect(mermaidRenderMock).toHaveBeenCalledTimes(1)
      expect(screen.getByRole('img', { name: 'Mermaid 图表预览' })).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('编辑图表后等待当前预览再开放 SVG 和 PNG 导出', async () => {
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })
    openOptions('导出')
    const svg = screen.getByRole('button', { name: 'SVG' })
    const png = screen.getByRole('button', { name: 'PNG' })
    expect(svg).toBeEnabled()
    expect(png).toBeEnabled()

    fireEvent.change(screen.getByLabelText('内容编辑器'), { target: { value: 'flowchart LR\n  C --> D' } })
    expect(svg).toBeDisabled()
    expect(png).toBeDisabled()
    await waitFor(() => expect(svg).toBeEnabled())
    expect(png).toBeEnabled()
  })

  it('各标签独立保留内容、设置和名称，重新打开时恢复活动标签', async () => {
    const { unmount } = render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })
    fireEvent.click(screen.getByRole('button', { name: '放大图表' }))
    fireEvent.click(screen.getByRole('button', { name: '新建文档' }))
    expect(screen.getByRole('tab', { name: 'Mermaid 2' })).toHaveFocus()
    expect(screen.getByLabelText('内容编辑器')).toHaveValue('')
    expect(screen.queryByRole('img', { name: 'Mermaid 图表预览' })).not.toBeInTheDocument()

    fireEvent.change(screen.getByRole('combobox', { name: '渲染格式' }), { target: { value: 'markdown' } })
    fireEvent.change(screen.getByLabelText('内容编辑器'), { target: { value: '# 标签二' } })
    await screen.findByTestId('markdown-preview')
    openOptions('预览选项')
    fireEvent.click(screen.getByRole('button', { name: '居中' }))
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Mermaid 2' }), { key: 'F2' })
    const nameInput = screen.getByRole('textbox', { name: '重命名 Mermaid 2' })
    fireEvent.change(nameInput, { target: { value: '文档草稿' } })
    fireEvent.keyDown(nameInput, { key: 'Enter' })

    fireEvent.keyDown(screen.getByRole('tab', { name: '文档草稿' }), { key: 'ArrowLeft' })
    expect(screen.getByLabelText('内容编辑器')).toHaveValue(DEFAULT_MERMAID_CODE)
    expect(screen.getByRole('combobox', { name: '渲染格式' })).toHaveValue('auto')
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })
    expect(screen.getByRole('button', { name: '重置图表缩放，当前 125%' })).toBeEnabled()

    fireEvent.click(screen.getByRole('tab', { name: '文档草稿' }))
    unmount()
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    expect(screen.getByRole('tab', { name: '文档草稿' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByLabelText('内容编辑器')).toHaveValue('# 标签二')
    expect(screen.getByRole('combobox', { name: '渲染格式' })).toHaveValue('markdown')
    expect(await screen.findByTestId('markdown-preview')).toHaveClass('layout-centered')

    fireEvent.click(screen.getByRole('button', { name: '关闭 文档草稿' }))
    expect(screen.getByRole('tab', { name: 'Mermaid 1' })).toHaveFocus()
    expect(screen.getByLabelText('内容编辑器')).toHaveValue(DEFAULT_MERMAID_CODE)
    expect(screen.queryByRole('tab', { name: '文档草稿' })).not.toBeInTheDocument()
  })

  it('将旧版单文档草稿保留在首个标签', () => {
    writeExpiringStorage('dev-tools:mermaid-renderer:draft', '# 旧版草稿')
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    expect(screen.getByRole('tab', { name: 'Mermaid 1' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByLabelText('内容编辑器')).toHaveValue('# 旧版草稿')
  })

  it('切换标签后丢弃上一标签尚未完成的预览和文件读取', async () => {
    let finishRender!: (result: { svg: string }) => void
    let finishRead!: (source: string) => void
    mermaidRenderMock.mockImplementationOnce(() => new Promise((resolve) => { finishRender = resolve }))
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    await waitFor(() => expect(mermaidRenderMock).toHaveBeenCalled())
    const file = Object.assign(new File([], '慢文件.md'), {
      text: () => new Promise<string>((resolve) => { finishRead = resolve }),
    })
    fireEvent.change(screen.getByLabelText('选择 Markdown 或 Mermaid 文件'), { target: { files: [file] } })
    fireEvent.click(screen.getByRole('button', { name: '新建文档' }))
    await act(async () => {
      finishRender({ svg: '<svg><text>old diagram</text></svg>' })
      finishRead('# 旧文件')
    })
    expect(screen.getByLabelText('内容编辑器')).toHaveValue('')
    expect(screen.queryByRole('img', { name: 'Mermaid 图表预览' })).not.toBeInTheDocument()
  })

  it('加载 Markdown 到新标签，移除 BOM 并保留原标签内容和模式', async () => {
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })
    fireEvent.change(screen.getByRole('combobox', { name: '渲染格式' }), { target: { value: 'mermaid' } })
    const file = new File(['\uFEFF# 本地文档\n\n正文'], '说明.md')
    fireEvent.change(screen.getByLabelText('选择 Markdown 或 Mermaid 文件'), { target: { files: [file] } })
    expect(await screen.findByTestId('markdown-preview')).toHaveTextContent('本地文档')
    expect(screen.getByLabelText('内容编辑器')).toHaveValue('# 本地文档\n\n正文')
    expect(screen.getByRole('combobox', { name: '渲染格式' })).toHaveValue('auto')
    expect(screen.getByTitle('说明.md')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: '说明.md' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByRole('button', { name: '保存到原文件' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '关闭 说明.md' }))
    expect(screen.queryByRole('tab', { name: '说明.md' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('内容编辑器')).toHaveValue(DEFAULT_MERMAID_CODE)
    expect(screen.getByRole('combobox', { name: '渲染格式' })).toHaveValue('mermaid')
  })

  it('仅持久化文件关联，刷新后重新选择并校验替换文件', async () => {
    const { unmount } = render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    fireEvent.change(screen.getByLabelText('选择 Markdown 或 Mermaid 文件'), {
      target: { files: [new File(['# Imported body'], 'source.md')] },
    })
    await screen.findByRole('tab', { name: 'source.md' })
    unmount()
    const snapshot = localStorage.getItem('dev-tools:mermaid-renderer:draft')!
    expect(snapshot).toContain('source.md')
    expect(snapshot).not.toContain('Imported body')
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    expect(screen.getByLabelText('内容编辑器')).toHaveValue('')
    const reselect = await screen.findByRole('button', { name: '重新选择文件 · source.md' })
    const tab = screen.getByRole('tab', { name: 'source.md' })
    expect(tab).toHaveTextContent(/^source\.md$/)
    expect(tab).toHaveAttribute('aria-description', '需要重新选择文件')
    expect(reselect.title).toContain('需要重新选择文件')
    fireEvent.click(reselect)
    fireEvent.change(screen.getByLabelText('重新选择文件'), { target: { files: [new File(['bad'], 'wrong.png')] } })
    await screen.findByRole('button', { name: '关闭通知：请选择 Markdown、Mermaid 或文本文件' })
    expect(screen.getByLabelText('内容编辑器')).toHaveValue('')
    fireEvent.click(screen.getByRole('button', { name: '重新选择文件 · source.md' }))
    fireEvent.change(screen.getByLabelText('重新选择文件'), { target: { files: [new File(['# Latest body'], 'source.md')] } })
    await waitFor(() => expect(screen.getByLabelText('内容编辑器')).toHaveValue('# Latest body'))
  })

  it('拖入 Mermaid 文件时高亮面板并加载图表', async () => {
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })
    const panel = screen.getByLabelText('内容编辑器').closest('.editor-panel')!
    const source = 'sequenceDiagram\n A->>B: 本地图表'
    const dataTransfer = { types: ['Files'], files: [new File([source], '时序.mmd')], dropEffect: 'none' }
    fireEvent.dragOver(panel, { dataTransfer })
    expect(panel).toHaveClass('is-file-dragging')
    fireEvent.drop(panel, { dataTransfer })
    expect(panel).not.toHaveClass('is-file-dragging')
    await waitFor(() => expect(screen.getByLabelText('内容编辑器')).toHaveValue(source))
    expect(screen.getByRole('tab', { name: '时序.mmd' })).toHaveAttribute('aria-selected', 'true')
    await waitFor(() => expect(mermaidRenderMock).toHaveBeenLastCalledWith(expect.any(String), source))
  })

  it('恢复文件期间点击重载会等待已保存的句柄，之后可直接读取磁盘更新', async () => {
    const disk = memoryLocalFile('notes.md', '# 原文')
    const saved = deferred<typeof disk.handle>()
    const read = vi.spyOn(localFileHandles, 'readLocalHandle').mockReturnValue(saved.promise)
    const picker = vi.fn(async () => [disk.handle])
    vi.stubGlobal('showOpenFilePicker', picker)
    writeExpiringStorage('dev-tools:mermaid-renderer:draft', {
      activeDocumentId: 'doc',
      documents: [{ id: 'doc', sourceId: 'saved', name: 'notes.md', sourceName: 'notes.md', code: '', mode: 'auto', markdownLayout: 'full', zoom: 100 }],
    })
    try {
      render(<ToastProvider><MermaidRenderer /></ToastProvider>)
      const reload = screen.getByRole('button', { name: '重新加载文件 · notes.md' })
      fireEvent.click(reload)
      await act(async () => { saved.resolve(disk.handle) })
      await waitFor(() => expect(screen.getByLabelText('内容编辑器')).toHaveValue('# 原文'))
      disk.setDisk('# 外部更新')
      fireEvent.click(reload)
      await waitFor(() => expect(screen.getByLabelText('内容编辑器')).toHaveValue('# 外部更新'))
      expect(picker).not.toHaveBeenCalled()
    } finally {
      read.mockRestore()
    }
  })

  it('加载可写文件后能保存到原文件，并可关闭最后一个文件标签', async () => {
    const disk = memoryLocalFile('示例.md', '\ufeff# 原文')
    const picker = vi.fn(async () => [disk.handle])
    vi.stubGlobal('showOpenFilePicker', picker)
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    expect(screen.queryByRole('button', { name: '保存到原文件' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '加载文件' }))
    await waitFor(() => expect(screen.getByRole('tab', { name: '示例.md' })).toHaveFocus())
    expect(picker).toHaveBeenCalledOnce()
    const save = screen.getByRole('button', { name: '保存到原文件' })
    expect(save).toBeDisabled()
    expect(disk.handle.createWritable).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('内容编辑器'), { target: { value: '# 编辑后' } })
    expect(save).toBeEnabled()
    fireEvent.click(save)
    await waitFor(() => expect(save).toBeDisabled())
    expect([...disk.bytes]).toEqual([...new TextEncoder().encode('\ufeff# 编辑后')])

    fireEvent.click(screen.getByRole('button', { name: '关闭 Mermaid 1' }))
    fireEvent.click(screen.getByRole('button', { name: '关闭 示例.md' }))
    expect(screen.getByRole('tab', { name: 'Mermaid 1' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByLabelText('内容编辑器')).toHaveValue('')
    expect(screen.queryByRole('button', { name: '保存到原文件' })).not.toBeInTheDocument()
  })

  it('拖入带文件句柄的图表时可以写回', async () => {
    const source = 'flowchart LR\n  A --> B'
    const disk = memoryLocalFile('chart.mmd', source)
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    const panel = screen.getByLabelText('内容编辑器').closest('.editor-panel')!
    const getAsFileSystemHandle = vi.fn(async () => ({ kind: 'file', ...disk.handle }))
    fireEvent.drop(panel, { dataTransfer: {
      files: [new File([source], 'chart.mmd')],
      items: [{ kind: 'file', getAsFileSystemHandle }],
    } })
    expect(getAsFileSystemHandle).toHaveBeenCalledOnce()
    await waitFor(() => expect(screen.getByRole('tab', { name: 'chart.mmd' })).toHaveFocus())
    expect(screen.getByRole('button', { name: '保存到原文件' })).toBeDisabled()
  })

  it('拒绝超限的拖入文件，文件句柄超限时不回退读取快照', async () => {
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    const editor = screen.getByLabelText('内容编辑器')
    const panel = editor.closest('.editor-panel')!
    const snapshot = new File([], 'large.md')
    const text = vi.spyOn(snapshot, 'text').mockResolvedValue('# Snapshot')
    const current = new File([], 'large.md')
    Object.defineProperty(current, 'size', { value: 2 * 1024 * 1024 + 1 })
    const bytes = vi.spyOn(current, 'arrayBuffer')
    const getAsFileSystemHandle = async () => ({
      kind: 'file', ...memoryLocalFile(current.name, '').handle, getFile: async () => current,
    })

    fireEvent.drop(panel, { dataTransfer: { files: [snapshot], items: [{ kind: 'file', getAsFileSystemHandle }] } })
    await screen.findByRole('button', { name: '关闭通知：文件 large.md 超过 2 MB 导入上限' })
    expect(bytes).not.toHaveBeenCalled()
    expect(text).not.toHaveBeenCalled()
    expect(editor).toHaveValue(DEFAULT_MERMAID_CODE)
  })

  it('读取失败、二进制或不支持的文件不会替换已有内容', async () => {
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })
    const fileInput = screen.getByLabelText('选择 Markdown 或 Mermaid 文件')
    const failed = Object.assign(new File([], '失败.md'), { text: vi.fn().mockRejectedValue(new Error('read failed')) })
    fireEvent.change(fileInput, { target: { files: [failed] } })
    await screen.findByRole('button', { name: '关闭通知：读取文件失败：失败.md' })
    fireEvent.change(fileInput, { target: { files: [new File(['a\0b'], '二进制.txt')] } })
    await screen.findByRole('button', { name: '关闭通知：读取文件失败：二进制.txt' })
    fireEvent.change(fileInput, { target: { files: [new File(['image'], '图片.png')] } })
    await screen.findByRole('button', { name: '关闭通知：请选择 Markdown、Mermaid 或文本文件' })
    expect(screen.getByLabelText('内容编辑器')).toHaveValue(DEFAULT_MERMAID_CODE)
  })

  it('慢读取不会覆盖较晚加载的文件或手动编辑', async () => {
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })
    let finishRead!: (source: string) => void
    const read = () => new Promise<string>((resolve) => { finishRead = resolve })
    const slow = Object.assign(new File([], '慢文件.md'), { text: read })
    const fileInput = screen.getByLabelText('选择 Markdown 或 Mermaid 文件')
    fireEvent.change(fileInput, { target: { files: [slow] } })
    fireEvent.change(fileInput, { target: { files: [new File(['# 最新文件'], '最新.md')] } })
    await waitFor(() => expect(screen.getByLabelText('内容编辑器')).toHaveValue('# 最新文件'))
    await act(async () => { finishRead('# 旧文件') })
    expect(screen.getByLabelText('内容编辑器')).toHaveValue('# 最新文件')
    fireEvent.change(fileInput, { target: { files: [slow] } })
    fireEvent.change(screen.getByLabelText('内容编辑器'), { target: { value: '# 手动编辑' } })
    await act(async () => { finishRead('# 旧文件') })
    expect(screen.getByLabelText('内容编辑器')).toHaveValue('# 手动编辑')
  })

  it('重复加载同名文件为两个独立标签，均可渲染解析错误', async () => {
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })
    mermaidRenderMock.mockRejectedValue(new Error('Parse error on line 1'))
    const file = new File(['flowchart ???'], '错误.mermaid')
    const fileInput = screen.getByLabelText('选择 Markdown 或 Mermaid 文件')
    fireEvent.change(fileInput, { target: { files: [file] } })
    expect(await screen.findByRole('alert')).toHaveTextContent('Parse error on line 1')
    fireEvent.change(fileInput, { target: { files: [file] } })
    await waitFor(() => expect(screen.getAllByText('已加载 错误.mermaid')).toHaveLength(2))
    expect(screen.getAllByRole('tab', { name: '错误.mermaid' })).toHaveLength(2)
    expect(fileInput).toHaveValue('')
    expect(await screen.findByRole('alert')).toHaveTextContent('Parse error on line 1')
  })

  it('修改代码后会实时重新渲染', async () => {
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })
    mermaidRenderMock.mockClear()

    fireEvent.change(screen.getByLabelText('内容编辑器'), {
      target: { value: 'sequenceDiagram\n  A->>B: Hello' },
    })

    await waitFor(() => {
      expect(mermaidRenderMock).toHaveBeenCalledWith(
        expect.stringMatching(/^mermaid-diagram-/),
        'sequenceDiagram\n  A->>B: Hello'
      )
    })
  })

  it('语法错误时保留工作区尺寸并显示错误', async () => {
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })
    mermaidRenderMock.mockRejectedValueOnce(new Error('Parse error on line 2'))

    fireEvent.change(screen.getByLabelText('内容编辑器'), {
      target: { value: 'flowchart ???' },
    })

    expect(await screen.findByRole('alert')).toHaveTextContent('Parse error on line 2')
    expect(screen.queryByRole('img', { name: 'Mermaid 图表预览' })).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('语法错误')
  })

  it('自动识别 Markdown 内容并渲染', async () => {
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })

    fireEvent.change(screen.getByLabelText('内容编辑器'), {
      target: { value: '# 标题\n\n- 项目一\n- 项目二' },
    })

    const preview = await screen.findByTestId('markdown-preview')
    expect(preview.querySelector('h1')).toHaveTextContent('标题')
    expect(preview.querySelectorAll('li')).toHaveLength(2)
    expect(screen.getByRole('status')).toHaveTextContent('已渲染')
  })

  it('退出全屏后为重新挂载的模型恢复错误标记，切到 Markdown 后清除', async () => {
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })
    mermaidRenderMock.mockRejectedValue(new Error('Parse error on line 2'))
    fireEvent.change(screen.getByLabelText('内容编辑器'), {
      target: { value: 'flowchart LR\n A[broken' },
    })
    await screen.findByRole('alert')
    await waitFor(() => expect(setMarkersMock.mock.lastCall?.[2]).toEqual([
      expect.objectContaining({ startLineNumber: 2, severity: 8 }),
    ]))
    const firstModel = setMarkersMock.mock.lastCall?.[0]
    fireEvent.click(screen.getByRole('button', { name: /全屏/ }))
    setMarkersMock.mockClear()
    fireEvent.click(screen.getByRole('button', { name: /退出全屏/ }))
    await waitFor(() => expect(setMarkersMock.mock.lastCall?.[2]).toEqual([
      expect.objectContaining({ startLineNumber: 2, message: 'Parse error on line 2' }),
    ]))
    expect(setMarkersMock.mock.lastCall?.[0]).not.toBe(firstModel)
    fireEvent.change(screen.getByRole('combobox', { name: '渲染格式' }), { target: { value: 'markdown' } })
    await screen.findByTestId('markdown-preview')
    expect(setMarkersMock.mock.lastCall?.[2]).toEqual([])
  })

  it('渲染快捷键使用最新模式并同步编辑器语言', async () => {
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })
    fireEvent.change(screen.getByRole('combobox', { name: '渲染格式' }), { target: { value: 'markdown' } })
    fireEvent.change(screen.getByLabelText('内容编辑器'), { target: { value: '# 快捷键' } })
    mermaidRenderMock.mockClear()
    await act(async () => { renderCommands[0]() })
    expect(screen.getByTestId('markdown-preview')).toHaveTextContent('快捷键')
    expect(screen.getByLabelText('内容编辑器')).toHaveAttribute('data-language', 'markdown')
    expect(mermaidRenderMock).not.toHaveBeenCalled()
  })

  it('支持 LaTeX 数学公式（行内与块级）', async () => {
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })

    fireEvent.change(screen.getByLabelText('内容编辑器'), {
      target: { value: '公式：$E = mc^2$\n\n$$\n\\int_0^1 x\\,dx\n$$' },
    })

    const preview = await screen.findByTestId('markdown-preview')
    expect(preview.querySelector('.katex')).not.toBeNull()
  })

  it('支持 GFM 表格与任务列表', async () => {
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })

    fireEvent.change(screen.getByLabelText('内容编辑器'), {
      target: { value: '| a | b |\n| --- | --- |\n| 1 | 2 |\n\n- [x] 完成' },
    })

    const preview = await screen.findByTestId('markdown-preview')
    expect(preview.querySelector('table')).not.toBeNull()
    expect(preview.querySelector('input[type="checkbox"]')).not.toBeNull()
  })

  it('可以手动切换渲染格式', async () => {
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })

    // 强制 Markdown 模式
    fireEvent.change(screen.getByRole('combobox', { name: '渲染格式' }), { target: { value: 'markdown' } })
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: '渲染格式' })).toHaveValue('markdown')
    })

    fireEvent.change(screen.getByLabelText('内容编辑器'), {
      target: { value: 'Hello **world**' },
    })
    const preview = await screen.findByTestId('markdown-preview')
    expect(preview.querySelector('strong')).toHaveTextContent('world')

    // 切回自动模式 → 内容首行非 Mermaid 关键字，仍按 Markdown 渲染
    fireEvent.change(screen.getByRole('combobox', { name: '渲染格式' }), { target: { value: 'auto' } })
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: '渲染格式' })).toHaveValue('auto')
    })
    await waitFor(() => {
      expect(screen.getByTestId('markdown-preview')).not.toBeNull()
    })
  })

  it('Markdown 预览默认铺满显示，可切换为居中', async () => {
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })

    fireEvent.change(screen.getByLabelText('内容编辑器'), {
      target: { value: '# 布局测试' },
    })

    const preview = await screen.findByTestId('markdown-preview')
    expect(preview).toHaveClass('layout-full')
    expect(preview).not.toHaveClass('layout-centered')
    openOptions('预览选项')
    expect(screen.getByRole('button', { name: '铺满' })).toHaveAttribute('aria-pressed', 'true')

    openOptions('预览选项')
    fireEvent.click(screen.getByRole('button', { name: '居中' }))
    expect(preview).toHaveClass('layout-centered')
    expect(screen.getByRole('button', { name: '居中' })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(screen.getByRole('button', { name: '铺满' }))
    expect(preview).toHaveClass('layout-full')
  })

  it('文内链接在当前预览中跳转，支持中文、重复标题、手写锚点和返回顶部', async () => {
    writeExpiringStorage('dev-tools:mermaid-renderer:draft', [
      '# 目录', '[**第二节**](#%E9%85%8D%E7%BD%AE-api-1)', '[自定义](#custom)', '[顶部](#)', '[无效](#missing)',
      '## 配置 API', '## 配置 `API`', '<a name="custom"></a>',
    ].join('\n\n'))
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    const preview = await screen.findByTestId('markdown-preview')
    const body = screen.getByTestId('mermaid-preview-body')
    const headings = preview.querySelectorAll('h2')
    expect(fireEvent.click(screen.getByText('第二节'))).toBe(false)
    expect(headings[1]).toHaveFocus()
    expect(fireEvent.click(screen.getByText('自定义'))).toBe(false)
    expect(preview.querySelector('a[name]')).toHaveFocus()
    body.scrollTop = 300
    expect(fireEvent.click(screen.getByText('顶部'))).toBe(false)
    expect(body.scrollTop).toBe(0)
    expect(fireEvent.click(screen.getByText('无效'))).toBe(false)
    expect(screen.getByRole('button', { name: '关闭通知：未找到 Markdown 锚点：missing' })).toBeVisible()
  })

  it('Markdown 模式导出 HTML 与当前显示布局一致', async () => {
    let capturedBlob: Blob | null = null
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: (blob: Blob) => {
        capturedBlob = blob
        return 'blob:mock'
      },
      revokeObjectURL,
    })
    const clickSpy = vi.spyOn(HTMLElement.prototype, 'click').mockImplementation(() => undefined)

    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })

    fireEvent.change(screen.getByLabelText('内容编辑器'), {
      target: { value: '# 导出测试\n\n[第二节](#配置-api-1)\n\n## 配置 API\n\n## 配置 API' },
    })
    await screen.findByTestId('markdown-preview')

    // 默认铺满布局 → 导出 HTML 铺满样式
    fireEvent.click(screen.getByRole('button', { name: 'HTML' }))
    await waitFor(() => expect(clickSpy).toHaveBeenCalledTimes(1))
    let text = await capturedBlob!.text()
    expect(text).toContain('http-equiv="Content-Security-Policy"')
    expect(text).toContain("script-src 'none'")
    expect(text).toContain('max-width:none')
    expect(text).toContain('<h1 id="导出测试">导出测试</h1>')
    expect(text).toContain('<h2 id="配置-api-1">配置 API</h2>')
    expect(text).toContain('href="#%E9%85%8D%E7%BD%AE-api-1"')

    // 切换为居中 → 导出 HTML 居中样式
    openOptions('预览选项')
    fireEvent.click(screen.getByRole('button', { name: '居中' }))
    fireEvent.click(screen.getByRole('button', { name: 'HTML' }))
    await waitFor(() => expect(clickSpy).toHaveBeenCalledTimes(2))
    text = await capturedBlob!.text()
    expect(text).toContain('max-width:52rem')
    expect(text).toContain('margin:0 auto')

    clickSpy.mockRestore()
    vi.unstubAllGlobals()
  })

  it('等待内嵌图表完成后导出独立 HTML 和内联数学字体', async () => {
    let capturedBlob: Blob | undefined
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      if (blob instanceof Blob) capturedBlob = blob
      return 'blob:mock'
    })
    const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    try {
      render(<ToastProvider><MermaidRenderer /></ToastProvider>)
      await screen.findByRole('img', { name: 'Mermaid 图表预览' })
      let finishDiagram: ((result: { svg: string }) => void) | undefined
      mermaidRenderMock.mockImplementationOnce(() => new Promise((resolve) => { finishDiagram = resolve }))
      const source = '# 图表\n\n公式 $x^2$\n\n```mermaid\nflowchart LR\nA --> B\n```'
      fireEvent.change(screen.getByLabelText('内容编辑器'), { target: { value: source } })
      const exportButton = await screen.findByRole('button', { name: 'HTML' })
      await waitFor(() => expect(finishDiagram).toBeTypeOf('function'))
      expect(exportButton).toBeDisabled()
      await act(async () => finishDiagram!({ svg: '<svg><text>export diagram</text></svg>' }))
      await waitFor(() => expect(exportButton).toBeEnabled())
      const preview = screen.getByTestId('markdown-preview')
      fireEvent.click(preview.querySelector('button[aria-label="放大图表"]')!)
      expect(preview.querySelector('.mermaid-block-canvas')).toHaveStyle({ width: '1.25px' })
      fireEvent.click(exportButton)
      await waitFor(() => expect(capturedBlob).toBeDefined())
      const html = await capturedBlob!.text()
      expect(html).toContain('<svg><text>export diagram</text></svg>')
      expect(html).not.toContain('mermaid-block-toolbar')
      expect(html).not.toContain('mermaid-block-canvas')
      expect(preview.querySelector('.mermaid-block-canvas')).toHaveStyle({ width: '1.25px' })
      expect(html).not.toContain('/tools/assets/')
      expect(html).toMatch(/url\("data:[^"]+;base64,[^"]+"\) format\("woff2"\)/)
    } finally {
      clickSpy.mockRestore()
      createObjectURL.mockRestore()
      revokeObjectURL.mockRestore()
    }
  })

  it('Markdown 中的 mermaid 代码块渲染为图表', async () => {
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })

    fireEvent.change(screen.getByLabelText('内容编辑器'), {
      target: { value: '# 架构\n\n```mermaid\nflowchart LR\n  A --> B\n```' },
    })

    const preview = await screen.findByTestId('markdown-preview')
    await waitFor(() => {
      expect(preview.querySelector('.mermaid-block svg')).not.toBeNull()
    })
    expect(mermaidRenderMock).toHaveBeenCalledWith(
      expect.stringMatching(/^markdown-mermaid-/),
      'flowchart LR\n  A --> B'
    )
  })

  it('Markdown 中 mermaid 渲染失败时显示错误而不影响整篇文档', async () => {
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })
    mermaidRenderMock.mockRejectedValueOnce(new Error('Parse error on line 2'))

    fireEvent.change(screen.getByLabelText('内容编辑器'), {
      target: { value: '# 标题\n\n```mermaid\nflowchart ??\n```\n\n正文段落' },
    })

    const preview = await screen.findByTestId('markdown-preview')
    const errorBlock = await waitFor(() => preview.querySelector('.mermaid-inline-error'))
    expect(errorBlock).toHaveTextContent('Parse error on line 2')
    expect(preview.querySelector('h1')).toHaveTextContent('标题')
    expect(preview.textContent).toContain('正文段落')
  })

  it('切换文档会丢弃未完成的内嵌图表，切回时重新渲染全部图表', async () => {
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })

    let finishRender: ((result: { svg: string }) => void) | undefined
    mermaidRenderMock.mockImplementationOnce(() => new Promise((resolve) => { finishRender = resolve }))
    fireEvent.change(screen.getByLabelText('内容编辑器'), {
      target: { value: '# 图表\n\n```mermaid\nflowchart LR\nA --> B\n```\n\n```mermaid\nflowchart LR\nC --> D\n```' },
    })
    const previousPreview = await screen.findByTestId('markdown-preview')
    await waitFor(() => expect(finishRender).toBeTypeOf('function'))
    mermaidRenderMock.mockClear()

    fireEvent.click(screen.getByRole('button', { name: '新建文档' }))
    await act(async () => finishRender!({ svg: '<svg><text>旧图表</text></svg>' }))
    expect(screen.queryByTestId('markdown-preview')).not.toBeInTheDocument()
    expect(previousPreview.querySelector('svg')).toBeNull()
    expect(mermaidRenderMock).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('tab', { name: 'Mermaid 1' }))
    const currentPreview = await screen.findByTestId('markdown-preview')
    await waitFor(() => expect(currentPreview.querySelectorAll('.mermaid-block svg')).toHaveLength(2))
    expect(mermaidRenderMock.mock.calls.map(([, source]) => source)).toEqual([
      'flowchart LR\nA --> B',
      'flowchart LR\nC --> D',
    ])
  })

  it('单篇 Markdown 超过 512 张图时也会渲染第一张和最后一张', async () => {
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })
    const diagrams = Array.from({ length: 513 }, (_, index) =>
      `\`\`\`mermaid\nflowchart LR\nA${index} --> B${index}\n\`\`\``
    )
    fireEvent.change(screen.getByLabelText('内容编辑器'), {
      target: { value: ['# 图表', ...diagrams].join('\n\n') },
    })

    const preview = await screen.findByTestId('markdown-preview')
    const blocks = preview.querySelectorAll('.mermaid-block')
    await waitFor(() => expect(blocks[512]?.querySelector('svg')).not.toBeNull())
    expect(blocks).toHaveLength(513)
    expect(blocks[0].querySelector('svg')).not.toBeNull()
    expect(preview.querySelector('.mermaid-block-loading')).toBeNull()
  })

  it('Markdown 中的 mermaid 块支持缩放与全屏查看', async () => {
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })

    fireEvent.change(screen.getByLabelText('内容编辑器'), {
      target: { value: '# 图\n\n```mermaid\nflowchart LR\n  A --> B\n```' },
    })

    const preview = await screen.findByTestId('markdown-preview')
    await waitFor(() => {
      expect(preview.querySelector('.mermaid-block svg')).not.toBeNull()
    })

    const block = preview.querySelector('.mermaid-block') as HTMLElement
    expect(block.querySelector('.mermaid-block-toolbar')).not.toBeNull()

    // 缩放
    const canvas = block.querySelector('.mermaid-block-canvas') as HTMLElement
    ;(block.querySelector('button[aria-label="放大图表"]') as HTMLButtonElement).click()
    expect(canvas.style.width).toBe('150px')
    expect(block.querySelector('.mermaid-block-zoom-value')?.textContent).toBe('125%')

    // 全屏打开
    ;(block.querySelector('button[title="全屏查看"]') as HTMLButtonElement).click()
    expect(document.querySelector('.mermaid-block-overlay')).not.toBeNull()

    // ESC 退出
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(document.querySelector('.mermaid-block-overlay')).toBeNull()
  })

  it('切回浏览器标签页时恢复最新草稿并退出旧图表全屏', async () => {
    const key = 'dev-tools:mermaid-renderer:draft'
    const oldCode = '# 旧图表\n\n```mermaid\nflowchart LR\nA --> B\n```'
    writeExpiringStorage(key, oldCode)
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    const preview = await screen.findByTestId('markdown-preview')
    const fullscreen = await waitFor(() => {
      const button = preview.querySelector<HTMLButtonElement>('.mermaid-block-toolbar .btn-fullscreen')
      expect(button).not.toBeNull()
      return button!
    })
    fireEvent.click(fullscreen)
    expect(document.querySelector('.mermaid-block-overlay')).not.toBeNull()

    writeExpiringStorage(key, '# 新草稿')
    fireEvent.focus(window)

    expect(screen.getByLabelText('内容编辑器')).toHaveValue('# 新草稿')
    expect(document.querySelector('.mermaid-block-overlay')).toBeNull()
    expect(document.body.style.overflow).toBe('')
    expect(await screen.findByRole('heading', { name: '新草稿' })).toBeInTheDocument()
  })

  it('离开仍挂载的工具页时关闭图表全屏并还原页面滚动', async () => {
    writeExpiringStorage('dev-tools:mermaid-renderer:draft', '# 图表\n\n```mermaid\nflowchart LR\nA --> B\n```')
    const { container } = render(
      <div className="tool-route-panel" aria-hidden="false"><ToastProvider><MermaidRenderer /></ToastProvider></div>
    )
    const preview = await screen.findByTestId('markdown-preview')
    await waitFor(() => expect(preview.querySelector('.mermaid-block-toolbar .btn-fullscreen')).not.toBeNull())
    fireEvent.click(preview.querySelector('.mermaid-block-toolbar .btn-fullscreen')!)
    expect(document.body.style.overflow).toBe('hidden')

    container.firstElementChild?.setAttribute('aria-hidden', 'true')
    await waitFor(() => expect(document.querySelector('.mermaid-block-overlay')).toBeNull())
    expect(document.body.style.overflow).toBe('')
    expect(preview.querySelector('.mermaid-block-toolbar .btn-fullscreen')).toBeInTheDocument()
  })

  it('可以清空代码和预览', async () => {
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })

    fireEvent.click(screen.getByRole('button', { name: '清空' }))

    expect(screen.getByLabelText('内容编辑器')).toHaveValue('')
    expect(screen.queryByRole('img', { name: 'Mermaid 图表预览' })).not.toBeInTheDocument()
    expect(screen.getByText(/自动识别 Mermaid \/ Markdown/)).toBeInTheDocument()
  })

  it('支持放大、缩小和重置图表', async () => {
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    const diagram = await screen.findByRole('img', { name: 'Mermaid 图表预览' })
    const canvas = screen.getByTestId('mermaid-canvas')

    const svg = diagram.querySelector('svg')!
    expect(canvas.style.width).toMatch(/px$/)
    const initialWidth = parseFloat(svg.style.width)
    fireEvent.click(screen.getByRole('button', { name: '放大图表' }))
    expect(screen.getByRole('button', { name: '重置图表缩放，当前 125%' })).toBeEnabled()
    expect(parseFloat(svg.style.width)).toBeCloseTo(initialWidth * 1.25)
    expect(svg.style.maxWidth).toBe('none')
    fireEvent.click(screen.getByRole('button', { name: '重置图表缩放，当前 125%' }))
    expect(screen.getByRole('button', { name: '重置图表缩放，当前 100%' })).toBeDisabled()
    expect(parseFloat(svg.style.width)).toBeCloseTo(initialWidth)
    for (let i = 0; i < 16; i++) fireEvent.click(screen.getByRole('button', { name: '放大图表' }))
    expect(screen.getByRole('button', { name: '重置图表缩放，当前 500%' })).toBeEnabled()
    expect(screen.getByRole('button', { name: '放大图表' })).toBeDisabled()
    expect(parseFloat(svg.style.width)).toBeCloseTo(initialWidth * 5)

  })

  it('支持按住鼠标拖动超出预览区的图表', async () => {
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })
    const preview = screen.getByTestId('mermaid-preview-body')

    preview.scrollLeft = 100
    preview.scrollTop = 80
    preview.setPointerCapture = vi.fn()
    preview.hasPointerCapture = vi.fn(() => true)
    preview.releasePointerCapture = vi.fn()

    fireEvent.pointerDown(preview, {
      button: 0,
      pointerId: 1,
      pointerType: 'mouse',
      clientX: 200,
      clientY: 150,
    })
    fireEvent.pointerMove(preview, {
      pointerId: 1,
      pointerType: 'mouse',
      clientX: 150,
      clientY: 100,
    })

    expect(preview).toHaveClass('is-dragging')
    expect(preview.scrollLeft).toBe(150)
    expect(preview.scrollTop).toBe(130)

    fireEvent.pointerUp(preview, { pointerId: 1, pointerType: 'mouse' })
    fireEvent.pointerMove(preview, {
      pointerId: 1,
      pointerType: 'mouse',
      clientX: 100,
      clientY: 50,
    })

    expect(preview).not.toHaveClass('is-dragging')
    expect(preview.scrollLeft).toBe(150)
    expect(preview.scrollTop).toBe(130)
  })

  it('应保存内容与预览的分割比例', () => {
    const { unmount } = render(<ToastProvider><MermaidRenderer /></ToastProvider>)

    const divider = screen.getByLabelText('调整内容预览宽度', { selector: '[role=separator]' })
    expect(divider).toHaveAttribute('aria-valuenow', '30')
    fireEvent.keyDown(divider, { key: 'ArrowRight' })
    expect(divider).toHaveAttribute('aria-valuenow', '32')

    unmount()
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)

    expect(screen.getByLabelText('调整内容预览宽度', { selector: '[role=separator]' })).toHaveAttribute('aria-valuenow', '32')
  })

  it('点击全屏按钮应切换全屏状态', async () => {
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })

    const fullscreenButton = screen.getByRole('button', { name: /全屏/ })
    expect(fullscreenButton).toHaveAccessibleName('全屏查看')

    fireEvent.click(fullscreenButton)

    const previewContainer = screen.getByTestId('mermaid-preview')
    expect(previewContainer).toHaveClass('fullscreen-panel')
    expect(fullscreenButton).toHaveAccessibleName('退出全屏')

    fireEvent.click(fullscreenButton)
    expect(previewContainer).not.toHaveClass('fullscreen-panel')
  })

  it('全屏状态下按 ESC 键应退出全屏', async () => {
    render(<ToastProvider><MermaidRenderer /></ToastProvider>)
    await screen.findByRole('img', { name: 'Mermaid 图表预览' })

    const fullscreenButton = screen.getByRole('button', { name: /全屏/ })
    fireEvent.click(fullscreenButton)

    const previewContainer = screen.getByTestId('mermaid-preview')
    expect(previewContainer).toHaveClass('fullscreen-panel')

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(previewContainer).not.toHaveClass('fullscreen-panel')
  })
})
