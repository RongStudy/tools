import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import CodeDiff from './CodeDiff'
import { ToastProvider } from '../components/Toast'

vi.mock('@monaco-editor/react', () => ({
  DiffEditor: ({
    original,
    modified,
    originalModelPath,
    modifiedModelPath,
    keepCurrentOriginalModel,
    keepCurrentModifiedModel,
    options,
    originalLanguage,
    modifiedLanguage,
  }: {
    original: string
    modified: string
    originalLanguage?: string
    modifiedLanguage?: string
    originalModelPath?: string
    modifiedModelPath?: string
    keepCurrentOriginalModel?: boolean
    keepCurrentModifiedModel?: boolean
    options?: {
      originalEditable?: boolean
      formatOnPaste?: boolean
      formatOnType?: boolean
      wordWrapOverride1?: string
      wordWrapOverride2?: string
      enableSplitViewResizing?: boolean
      hideUnchangedRegions?: { enabled: boolean }
      experimental?: { showMoves: boolean }
    }
  }) => (
    <div
      data-testid="diff-editor"
      data-original-language={originalLanguage}
      data-modified-language={modifiedLanguage}
      data-original-editable={String(options?.originalEditable)}
      data-format-on-paste={String(options?.formatOnPaste)}
      data-format-on-type={String(options?.formatOnType)}
      data-word-wrap-override-1={String(options?.wordWrapOverride1)}
      data-word-wrap-override-2={String(options?.wordWrapOverride2)}
      data-enable-split-view-resizing={String(options?.enableSplitViewResizing)}
      data-hide-unchanged={String(options?.hideUnchangedRegions?.enabled)}
      data-show-moves={String(options?.experimental?.showMoves)}
      data-original-model-path={originalModelPath}
      data-modified-model-path={modifiedModelPath}
      data-keep-current-original-model={String(keepCurrentOriginalModel)}
      data-keep-current-modified-model={String(keepCurrentModifiedModel)}
    >
      <textarea aria-label="original-code" value={original} readOnly />
      <textarea aria-label="modified-code" value={modified} readOnly />
    </div>
  ),
}))

function renderCodeDiff() {
  return render(
    <ToastProvider>
      <CodeDiff />
    </ToastProvider>
  )
}

beforeEach(() => {
  localStorage.clear()
})
afterEach(() => vi.unstubAllGlobals())


function openOptions(name: string | RegExp) {
  const trigger = screen.getByRole('button', { name })
  if (trigger.getAttribute('aria-expanded') !== 'true') fireEvent.click(trigger)
}

describe('CodeDiff', () => {
  it('keeps clear and both language statuses visible on an empty document', () => {
    renderCodeDiff()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '清空' })).toBeVisible()
    expect(screen.queryByRole('button', { name: '保存原始文件' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '保存修改文件' })).not.toBeInTheDocument()
    expect(screen.getByRole('status', { name: '原始代码' })).toHaveTextContent('plaintext')
    expect(screen.getByRole('status', { name: '修改代码' })).toHaveTextContent('plaintext')
  })

  it('自动模式反复识别左右内容，不覆盖手动模式并保留纯文本选择', async () => {
    const { unmount } = renderCodeDiff()
    const language = () => { openOptions(/^选项/); return screen.getByRole('combobox', { name: '语言:' }) }
    const load = (side: string, text: string) => { fireEvent.change(screen.getByLabelText(`加载${side}文件`, { selector: 'input' }), {
      target: { files: [new File([text], 'snippet.txt')] },
    }) }
    load('原始', '<?php echo $name;')
    load('修改', 'public class Main {}')
    await waitFor(() => {
      expect(screen.getByTestId('diff-editor')).toHaveAttribute('data-original-language', 'php')
      expect(screen.getByTestId('diff-editor')).toHaveAttribute('data-modified-language', 'java')
    })
    expect(language()).toHaveValue('auto')
    load('原始', 'package main\nfunc main() {}')
    await waitFor(() => expect(screen.getByTestId('diff-editor')).toHaveAttribute('data-original-language', 'go'))
    expect(screen.getByTestId('diff-editor')).toHaveAttribute('data-modified-language', 'java')
    fireEvent.change(language(), { target: { value: 'php' } })
    load('修改', 'package main\nfunc main() {}')
    await waitFor(() => expect(screen.getByLabelText('modified-code')).toHaveValue('package main\nfunc main() {}'))
    expect(screen.getByTestId('diff-editor')).toHaveAttribute('data-modified-language', 'php')
    fireEvent.change(language(), { target: { value: 'auto' } })
    await waitFor(() => expect(screen.getByTestId('diff-editor')).toHaveAttribute('data-modified-language', 'go'))
    fireEvent.change(language(), { target: { value: 'plaintext' } })
    unmount()
    renderCodeDiff()
    openOptions(/^选项/)
    expect(screen.getByRole('combobox', { name: '语言:' })).toHaveValue('plaintext')
  })

  it('加载文件后应保留原始空白字符，不应提前规范化展示内容', async () => {
    renderCodeDiff()

    const originalText = 'function demo() {\n    return 1;   \n}\n\n'
    const modifiedText = 'function demo() {\n  return 2;\n}\n'

    fireEvent.change(screen.getByLabelText('加载原始文件', { selector: 'input' }), {
      target: {
        files: [new File([originalText], 'original.js', { type: 'text/javascript' })],
      },
    })
    fireEvent.change(screen.getByLabelText('加载修改文件', { selector: 'input' }), {
      target: {
        files: [new File([modifiedText], 'modified.js', { type: 'text/javascript' })],
      },
    })

    await waitFor(() => {
      expect(screen.getByLabelText('original-code')).toHaveValue(originalText)
      expect(screen.getByLabelText('modified-code')).toHaveValue(modifiedText)
    })
  })

  it('应显式开启左侧原始编辑区编辑，并关闭自动格式化', () => {
    renderCodeDiff()

    const diffEditor = screen.getByTestId('diff-editor')
    expect(diffEditor).toHaveAttribute('data-original-editable', 'true')
    expect(diffEditor).toHaveAttribute('data-format-on-paste', 'false')
    expect(diffEditor).toHaveAttribute('data-format-on-type', 'false')
  })

  it('左右侧编辑区都应开启换行展示', () => {
    renderCodeDiff()

    const diffEditor = screen.getByTestId('diff-editor')
    expect(diffEditor).toHaveAttribute('data-word-wrap-override-1', 'on')
    expect(diffEditor).toHaveAttribute('data-word-wrap-override-2', 'on')
  })

  it('分栏视图应默认左右等宽，并保留拖拽调整', () => {
    renderCodeDiff()

    const diffEditor = screen.getByTestId('diff-editor')
    expect(diffEditor).toHaveAttribute('data-enable-split-view-resizing', 'true')
  })

  it('应使用稳定模型路径并保留当前模型，避免 DiffEditor 重建时提前释放 TextModel', () => {
    renderCodeDiff()

    const diffEditor = screen.getByTestId('diff-editor')
    expect(diffEditor).toHaveAttribute('data-original-model-path', 'inmemory://dev-tools/diff/diff-1/original')
    expect(diffEditor).toHaveAttribute('data-modified-model-path', 'inmemory://dev-tools/diff/diff-1/modified')
    expect(diffEditor).toHaveAttribute('data-keep-current-original-model', 'true')
    expect(diffEditor).toHaveAttribute('data-keep-current-modified-model', 'true')
  })

  it('新文档使用独立模型，差异折叠和移动检测设置随文档恢复', () => {
    renderCodeDiff()
    openOptions(/^选项/)
    fireEvent.click(screen.getByRole('checkbox', { name: '仅看差异' }))
    fireEvent.click(screen.getByRole('checkbox', { name: '识别移动' }))
    const originalPath = screen.getByTestId('diff-editor').getAttribute('data-original-model-path')
    fireEvent.click(screen.getByRole('button', { name: '新建对比' }))
    expect(screen.getByTestId('diff-editor').getAttribute('data-original-model-path')).not.toBe(originalPath)
    expect(screen.getByRole('checkbox', { name: '仅看差异' })).not.toBeChecked()
    fireEvent.click(screen.getByRole('tab', { name: '对比 1' }))
    expect(screen.getByTestId('diff-editor')).toHaveAttribute('data-original-model-path', originalPath)
    expect(screen.getByTestId('diff-editor')).toHaveAttribute('data-hide-unchanged', 'true')
    expect(screen.getByTestId('diff-editor')).toHaveAttribute('data-show-moves', 'true')
  })

  it('重新挂载后保留两侧文件关联并从重新选择的文件读取内容', async () => {
    const { unmount } = renderCodeDiff()

    const originalText = 'const before = 1\n'
    const modifiedText = 'const after = 2\n'

    fireEvent.change(screen.getByLabelText('加载原始文件', { selector: 'input' }), {
      target: {
        files: [new File([originalText], 'before.ts', { type: 'text/typescript' })],
      },
    })
    fireEvent.change(screen.getByLabelText('加载修改文件', { selector: 'input' }), {
      target: {
        files: [new File([modifiedText], 'after.ts', { type: 'text/typescript' })],
      },
    })

    await waitFor(() => {
      expect(screen.getByLabelText('original-code')).toHaveValue(originalText)
      expect(screen.getByLabelText('modified-code')).toHaveValue(modifiedText)
    })

    unmount()
    renderCodeDiff()

    expect(screen.getByLabelText('original-code')).toHaveValue('')
    expect(screen.getByLabelText('modified-code')).toHaveValue('')
    const saved = localStorage.getItem('dev-tools:code-diff:draft')
    expect(saved).toContain('before.ts')
    expect(saved).toContain('after.ts')
    expect(saved).not.toContain('const before')
    expect(saved).not.toContain('const after')
  })

  it('可以新增多个对比标签并保留各自的左右代码', async () => {
    renderCodeDiff()

    fireEvent.change(screen.getByLabelText('加载原始文件', { selector: 'input' }), {
      target: { files: [new File(['const first = 1'], 'first.ts')] },
    })
    await waitFor(() => {
      expect(screen.getByLabelText('original-code')).toHaveValue('const first = 1')
    })

    fireEvent.click(screen.getByRole('button', { name: '新建对比' }))
    expect(screen.getByRole('tab', { name: '对比 2' })).toHaveAttribute('aria-selected', 'true')

    fireEvent.change(screen.getByLabelText('加载修改文件', { selector: 'input' }), {
      target: { files: [new File(['const second = 2'], 'second.ts')] },
    })
    await waitFor(() => {
      expect(screen.getByLabelText('modified-code')).toHaveValue('const second = 2')
    })

    fireEvent.click(screen.getByRole('tab', { name: '对比 1' }))
    expect(screen.getByLabelText('original-code')).toHaveValue('const first = 1')
    expect(screen.getByLabelText('modified-code')).toHaveValue('')

    fireEvent.click(screen.getByRole('tab', { name: '对比 2' }))
    expect(screen.getByLabelText('original-code')).toHaveValue('')
    expect(screen.getByLabelText('modified-code')).toHaveValue('const second = 2')
  })

  it('关闭当前对比标签后应切换到相邻的保留标签', () => {
    renderCodeDiff()

    fireEvent.click(screen.getByRole('button', { name: '新建对比' }))
    fireEvent.click(screen.getByRole('button', { name: '关闭 对比 2' }))

    expect(screen.queryByRole('tab', { name: '对比 2' })).not.toBeInTheDocument()
    expect(screen.getByRole('tab', { name: '对比 1' })).toHaveAttribute('aria-selected', 'true')
  })

  it('应兼容恢复旧版单组对比草稿', () => {
    localStorage.setItem('dev-tools:code-diff:draft', JSON.stringify({
      value: {
        originalCode: 'old left',
        modifiedCode: 'old right',
        viewMode: 'split',
        language: 'plaintext',
        originalFileName: '',
        modifiedFileName: '',
        ignoreWhitespace: false,
      },
      expiresAt: Date.now() + 1_000,
    }))

    renderCodeDiff()

    expect(screen.getByLabelText('original-code')).toHaveValue('old left')
    expect(screen.getByLabelText('modified-code')).toHaveValue('old right')
  })

  it('超过两天的保存内容应过期失效', () => {
    localStorage.setItem('dev-tools:code-diff:draft', JSON.stringify({
      value: {
        originalCode: 'old left',
        modifiedCode: 'old right',
        viewMode: 'split',
        language: 'plaintext',
        originalFileName: '',
        modifiedFileName: '',
        ignoreWhitespace: false,
      },
      expiresAt: Date.now() - 1,
    }))

    renderCodeDiff()

    expect(screen.getByLabelText('original-code')).toHaveValue('')
    expect(screen.getByLabelText('modified-code')).toHaveValue('')
  })

  it('点击全屏按钮应切换全屏状态', () => {
    renderCodeDiff()

    const fullscreenButton = screen.getByRole('button', { name: /全屏/ })
    expect(fullscreenButton).toHaveTextContent('⛶ 全屏')

    fireEvent.click(fullscreenButton)

    const diffPanel = screen.getByTestId('diff-editor').closest('.diff-panel')
    expect(diffPanel).toHaveClass('fullscreen-panel')
    expect(fullscreenButton).toHaveTextContent('⤓ 退出全屏')

    fireEvent.click(fullscreenButton)
    expect(diffPanel).not.toHaveClass('fullscreen-panel')
  })

  it('全屏状态下按 ESC 键应退出全屏', () => {
    renderCodeDiff()

    const fullscreenButton = screen.getByRole('button', { name: /全屏/ })
    fireEvent.click(fullscreenButton)

    const diffPanel = screen.getByTestId('diff-editor').closest('.diff-panel')
    expect(diffPanel).toHaveClass('fullscreen-panel')

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(diffPanel).not.toHaveClass('fullscreen-panel')
  })
})
