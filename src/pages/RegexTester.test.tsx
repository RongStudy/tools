import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../components/Toast'
import { evaluateRegex, type RegexTaskInput, type RegexTaskResponse } from '../utils/regex'
import RegexTester from './RegexTester'

class MockRegexWorker {
  static instances: MockRegexWorker[] = []
  static autoReply = true

  onmessage: ((event: MessageEvent) => void) | null = null
  terminate = vi.fn()
  private input?: RegexTaskInput

  constructor() {
    MockRegexWorker.instances.push(this)
  }

  postMessage(input: RegexTaskInput) {
    this.input = input
    if (MockRegexWorker.autoReply) queueMicrotask(() => this.reply())
  }

  reply() {
    if (!this.input || !this.onmessage) return
    let data: RegexTaskResponse
    try {
      data = { ok: true, result: evaluateRegex(this.input) }
    } catch (error) {
      data = { ok: false, error: (error as Error).message, invalidPattern: error instanceof SyntaxError }
    }
    this.onmessage(new MessageEvent('message', { data }))
  }
}

beforeEach(() => {
  MockRegexWorker.instances = []
  MockRegexWorker.autoReply = true
  vi.stubGlobal('Worker', MockRegexWorker)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const renderRegexTester = () => render(
  <ToastProvider>
    <RegexTester />
  </ToastProvider>
)

describe('RegexTester', () => {
  it('实时显示默认示例的匹配和命名捕获组', async () => {
    renderRegexTester()
    expect(screen.getByRole('textbox', { name: '测试文本' })).toHaveValue('Published: 2026-08-11\nNext update: 2026-09-01')

    await waitFor(() => expect(screen.getByText('2 个匹配')).toBeInTheDocument())
    expect(screen.getAllByText('year').length).toBeGreaterThan(0)
    expect(screen.getAllByText('2026-08-11')).toHaveLength(2)
    expect(screen.getByText('11-21 · 1:12')).toBeInTheDocument()
    expect(screen.getByText('35-45 · 2:14')).toBeInTheDocument()
  })

  it('支持切换替换与分割结果', async () => {
    renderRegexTester()
    await waitFor(() => expect(screen.getByText('2 个匹配')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('tab', { name: '替换' }))
    expect(screen.getByText(/11\/08\/2026/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: '分割' }))
    expect(screen.getByText(/^分割结果 ·/)).toBeInTheDocument()
  })

  it('替换掉全部文本后明确显示空字符串', async () => {
    renderRegexTester()
    fireEvent.click(screen.getByRole('tab', { name: '替换' }))
    fireEvent.change(screen.getByLabelText('测试文本'), { target: { value: '2026-08-11' } })
    fireEvent.change(screen.getByLabelText('替换内容'), { target: { value: '' } })
    expect(await screen.findByText('(空字符串)')).toBeVisible()
    expect(screen.queryByText('运行后显示替换结果')).toBeNull()
  })

  it('表达式无效时显示错误状态', async () => {
    renderRegexTester()
    fireEvent.change(screen.getByLabelText('正则表达式'), { target: { value: '(' } })

    await waitFor(() => expect(screen.getByText(/Invalid regular expression/i)).toBeInTheDocument())
    expect(screen.getByLabelText('正则表达式')).toHaveAttribute('aria-invalid', 'true')
  })

  it('u 与 v 标志互斥', () => {
    renderRegexTester()

    fireEvent.click(screen.getByRole('button', { name: /^Flags/ }))
    const unicode = screen.getByLabelText('u：Unicode 模式')
    const unicodeSets = screen.getByLabelText('v：Unicode 集合模式')
    fireEvent.click(unicode)
    expect(unicode).toBeChecked()
    fireEvent.click(unicodeSets)
    expect(unicodeSets).toBeChecked()
    expect(unicode).not.toBeChecked()
  })

  it('缺少 Worker 时在状态栏提示，仍可编辑输入', async () => {
    vi.stubGlobal('Worker', undefined)
    renderRegexTester()
    expect(await screen.findByText('当前环境无法启动 Web Worker，正则执行已暂停。')).toBeInTheDocument()
    expect(screen.getByLabelText('正则表达式')).not.toHaveAttribute('aria-invalid')
    expect(screen.getByRole('textbox', { name: '测试文本' })).toBeEnabled()
    expect(screen.getByRole('button', { name: '运行' })).toBeEnabled()
  })

  it('编辑时立即取消旧任务，在防抖后只启动最新任务，卸载时取消任务', async () => {
    vi.useFakeTimers()
    MockRegexWorker.autoReply = false
    const { unmount } = renderRegexTester()
    act(() => vi.advanceTimersByTime(180))
    const original = MockRegexWorker.instances[0]

    const expression = screen.getByLabelText('正则表达式')
    fireEvent.change(expression, { target: { value: '2' } })
    expect(original.terminate).toHaveBeenCalledTimes(1)
    act(() => vi.advanceTimersByTime(100))
    fireEvent.change(expression, { target: { value: 'Published' } })
    act(() => vi.advanceTimersByTime(179))
    expect(MockRegexWorker.instances).toHaveLength(1)
    act(() => vi.advanceTimersByTime(1))
    expect(MockRegexWorker.instances).toHaveLength(2)
    await act(async () => MockRegexWorker.instances[1].reply())
    expect(screen.getByText('1 个匹配')).toBeInTheDocument()

    fireEvent.change(expression, { target: { value: 'Next' } })
    expect(screen.queryByText('1 个匹配')).not.toBeInTheDocument()
    act(() => vi.advanceTimersByTime(180))
    unmount()
    expect(MockRegexWorker.instances[2].terminate).toHaveBeenCalledTimes(1)
  })

  it('手动运行取消待触发的自动运行，关闭实时和后续编辑都能恢复运行按钮', () => {
    vi.useFakeTimers()
    MockRegexWorker.autoReply = false
    renderRegexTester()
    fireEvent.click(screen.getByRole('button', { name: '运行' }))
    act(() => vi.advanceTimersByTime(180))
    expect(MockRegexWorker.instances).toHaveLength(1)

    fireEvent.click(screen.getByRole('checkbox', { name: '实时' }))
    expect(MockRegexWorker.instances[0].terminate).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: '运行' }))
    expect(screen.getByRole('button', { name: '执行中' })).toBeDisabled()

    fireEvent.change(screen.getByLabelText('正则表达式'), { target: { value: 'Published' } })
    expect(MockRegexWorker.instances[1].terminate).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: '运行' })).toBeEnabled()
    act(() => vi.advanceTimersByTime(1000))
    expect(MockRegexWorker.instances).toHaveLength(2)
  })
})
