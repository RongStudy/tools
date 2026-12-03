import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, act, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider } from '../Toast'
import { useToast } from '../toastContext'

/** 测试用子组件，用于触发 toast */
function TestComponent() {
  const { showToast } = useToast()
  return (
    <div>
      <button onClick={() => showToast('成功消息', 'success')}>成功</button>
      <button onClick={() => showToast('错误消息', 'error')}>错误</button>
      <button onClick={() => showToast('信息消息', 'info')}>信息</button>
      <button onClick={() => showToast('默认消息')}>默认</button>
    </div>
  )
}

afterEach(() => {
  vi.useRealTimers()
})

describe('Toast', () => {
  it('应在 ToastProvider 外使用 useToast 时抛出错误', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    
    expect(() => {
      renderHookOutsideProvider()
    }).toThrow('useToast must be used within a ToastProvider')
    
    spy.mockRestore()
  })

  it('应显示成功类型的 toast', () => {
    render(
      <ToastProvider>
        <TestComponent />
      </ToastProvider>
    )

    fireEvent.click(screen.getByText('成功'))

    expect(screen.getByRole('button', { name: '关闭通知：成功消息' })).toBeInTheDocument()
    expect(screen.getByText('✓')).toBeInTheDocument()
  })

  it('应显示错误类型的 toast', () => {
    render(
      <ToastProvider>
        <TestComponent />
      </ToastProvider>
    )

    fireEvent.click(screen.getByText('错误'))

    expect(screen.getByRole('button', { name: '关闭通知：错误消息' })).toBeInTheDocument()
    expect(screen.getByText('!')).toBeInTheDocument()
  })

  it('应显示信息类型的 toast', () => {
    render(
      <ToastProvider>
        <TestComponent />
      </ToastProvider>
    )

    fireEvent.click(screen.getByText('信息'))

    expect(screen.getByRole('button', { name: '关闭通知：信息消息' })).toBeInTheDocument()
    expect(screen.getByText('ℹ')).toBeInTheDocument()
  })

  it('默认类型应为 success', () => {
    render(
      <ToastProvider>
        <TestComponent />
      </ToastProvider>
    )

    fireEvent.click(screen.getByText('默认'))

    expect(screen.getByRole('button', { name: '关闭通知：默认消息' })).toBeInTheDocument()
    expect(screen.getByText('✓')).toBeInTheDocument()
  })

  it('在常驻播报区追加通知，并支持用键盘关闭和恢复焦点', async () => {
    const user = userEvent.setup()
    const { container } = render(<ToastProvider><TestComponent /></ToastProvider>)
    const announcements = container.querySelector('[aria-live="polite"]')
    expect(announcements).toBeEmptyDOMElement()

    const trigger = screen.getByRole('button', { name: '默认' })
    await user.click(trigger)
    expect(announcements).toHaveTextContent('默认消息')

    const close = screen.getByRole('button', { name: '关闭通知：默认消息' })
    await user.tab()
    expect(close).toHaveFocus()
    await user.keyboard('{Enter}')

    expect(close).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    expect(announcements).toBeEmptyDOMElement()
  })

  it('分别计时，已有消息的自动关闭时间不受新消息影响', () => {
    vi.useFakeTimers()
    render(<ToastProvider><TestComponent /></ToastProvider>)
    fireEvent.click(screen.getByRole('button', { name: '成功' }))
    act(() => vi.advanceTimersByTime(4000))
    fireEvent.click(screen.getByRole('button', { name: '信息' }))

    act(() => vi.advanceTimersByTime(1000))
    expect(screen.queryByRole('button', { name: '关闭通知：成功消息' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '关闭通知：信息消息' })).toBeInTheDocument()
  })

  it('在悬停或聚焦期间保留临时消息，失焦和移出后恢复计时', () => {
    vi.useFakeTimers()
    render(<ToastProvider><TestComponent /></ToastProvider>)
    fireEvent.click(screen.getByRole('button', { name: '成功' }))
    const close = screen.getByRole('button', { name: '关闭通知：成功消息' })
    const toast = close.closest('.toast')!
    fireEvent.mouseEnter(toast)
    act(() => vi.advanceTimersByTime(6000))
    expect(close).toBeInTheDocument()

    act(() => close.focus())
    fireEvent.mouseLeave(toast)
    act(() => vi.advanceTimersByTime(6000))
    expect(close).toHaveFocus()

    act(() => close.blur())
    act(() => vi.advanceTimersByTime(5000))
    expect(close).not.toBeInTheDocument()
  })

  it('保留错误消息直到用户关闭', () => {
    vi.useFakeTimers()
    render(<ToastProvider><TestComponent /></ToastProvider>)
    fireEvent.click(screen.getByRole('button', { name: '错误' }))
    act(() => vi.advanceTimersByTime(60_000))
    const close = screen.getByRole('button', { name: '关闭通知：错误消息' })
    fireEvent.click(close)
    expect(close).not.toBeInTheDocument()
  })

  it('应支持同时显示多个 toast', () => {
    render(
      <ToastProvider>
        <TestComponent />
      </ToastProvider>
    )

    fireEvent.click(screen.getByText('成功'))
    fireEvent.click(screen.getByText('错误'))

    const [newest, oldest] = screen.getAllByRole('button', { name: /^关闭通知：/ })
    expect(newest).toHaveAccessibleName('关闭通知：错误消息')
    expect(oldest).toHaveAccessibleName('关闭通知：成功消息')
  })
})

/** 辅助函数：在 ToastProvider 外部使用 useToast */
function renderHookOutsideProvider() {
  function BadComponent() {
    useToast()
    return null
  }
  render(<BadComponent />)
}
