import type { ReactNode } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import EditorLoading from './components/EditorLoading'
import type { EditorLoadState } from './monaco/types'

const { setupMonaco, routerState } = vi.hoisted(() => ({ setupMonaco: vi.fn(), routerState: { path: '/' } }))
vi.mock('@monaco-setup', () => ({ setupMonaco }))
vi.mock('@platform', async () => {
  const { MemoryRouter } = await import('react-router')
  return { PlatformRouter: ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={[routerState.path]}>{children}</MemoryRouter> }
})
vi.mock('./components/AppShell', async () => {
  const { Link } = await import('react-router')
  return { default: ({ children }: { children: ReactNode }) => <><Link to="/">首页</Link><Link to="/json">JSON</Link><Link to="/mermaid">Mermaid</Link><Link to="/timestamp">时间</Link>{children}</> }
})
vi.mock('./tools/registry', () => ({ tools: [
  { path: '/', component: () => <div>home page</div> },
  { path: '/json', monaco: 'keep-mounted', monacoLanguages: 'json', editorStartup: 'parallel', component: ({ editorLoad }: { editorLoad: EditorLoadState }) => (
    <>
      <h2>json page</h2>
      {editorLoad.status === 'ready' ? <div>json editor</div> : <EditorLoading {...editorLoad} />}
    </>
  ) },
  { path: '/mermaid', monaco: 'keep-mounted', monacoLanguages: 'mermaid', editorStartup: 'on-request', component: ({ editorLoad }: { editorLoad: EditorLoadState }) => (
    <>
      <input aria-label="Mermaid draft" />
      <div>{editorLoad.status}</div>
      {editorLoad.status === 'idle' && <EditorLoading {...editorLoad} />}
    </>
  ) },
  { path: '/timestamp', component: () => <div>timestamp page</div> },
  { path: '/lottie', monaco: 'on-demand', monacoLanguages: 'json', editorStartup: 'on-request', component: ({ editorLoad }: { editorLoad: EditorLoadState }) => (
    <>
      <div>lottie page</div>
      {editorLoad.status === 'idle' && <EditorLoading {...editorLoad} />}
    </>
  ) },
] }))
beforeEach(() => { setupMonaco.mockReset(); setupMonaco.mockResolvedValue(undefined); routerState.path = '/' })
afterEach(() => vi.unstubAllGlobals())

describe('route based Monaco initialization', () => {
  it('skips homepage and noneditor tools and initializes only on first editor navigation', async () => {
    render(<App />)
    expect(await screen.findByText('home page')).toBeInTheDocument()
    fireEvent.click(screen.getByText('时间'))
    expect(screen.getByText('timestamp page')).toBeInTheDocument()
    expect(setupMonaco).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('JSON'))
    await screen.findByText('json editor')
    expect(setupMonaco).toHaveBeenCalledExactlyOnceWith('json')
    fireEvent.click(screen.getByText('首页'))
    fireEvent.click(screen.getByText('JSON'))
    expect(screen.getByText('json page')).toBeInTheDocument()
    expect(setupMonaco).toHaveBeenCalledTimes(1)
  })
  it('opens the Lottie page before it requests Monaco', async () => {
    routerState.path = '/lottie'
    render(<App />)
    await screen.findByText('lottie page')
    expect(setupMonaco).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '加载编辑器' }))
    expect(setupMonaco).toHaveBeenCalledExactlyOnceWith('json')
    await waitFor(() => expect(screen.queryByRole('button', { name: '加载编辑器' })).not.toBeInTheDocument())
  })

  it('mounts the Mermaid page immediately and keeps it mounted while another language group loads', async () => {
    let finishMermaid!: () => void
    let finishJson!: () => void
    const mermaid = new Promise<void>((resolve) => { finishMermaid = resolve })
    const json = new Promise<void>((resolve) => { finishJson = resolve })
    setupMonaco.mockImplementation((languages) => languages === 'mermaid' ? mermaid : json)
    routerState.path = '/mermaid'
    render(<App />)
    const previewPage = screen.getByRole('textbox', { name: 'Mermaid draft' })
    expect(screen.getByText('idle')).toBeInTheDocument()
    expect(setupMonaco).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '加载编辑器' }))
    expect(screen.getByText('loading')).toBeInTheDocument()
    expect(setupMonaco).toHaveBeenCalledExactlyOnceWith('mermaid')

    fireEvent.click(screen.getByText('JSON'))
    expect(previewPage).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'json page' })).toBeVisible()
    expect(screen.getByText('编辑器加载中')).toBeInTheDocument()
    expect(screen.queryByText('json editor')).not.toBeInTheDocument()
    expect(setupMonaco).toHaveBeenLastCalledWith('json')
    finishJson()
    await screen.findByText('json editor')

    fireEvent.click(screen.getByRole('link', { name: 'Mermaid' }))
    expect(screen.getByRole('textbox', { name: 'Mermaid draft' })).toBe(previewPage)
    finishMermaid()
    expect(await screen.findByText('ready')).toBeInTheDocument()
  })

  it('keeps the Mermaid editor mounted and inactive while using other tools', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('link', { name: 'Mermaid' }))
    const editor = await screen.findByRole('textbox', { name: 'Mermaid draft' })
    fireEvent.change(editor, { target: { value: 'Unsaved document' } })

    for (const tool of ['JSON', '时间', '首页']) {
      fireEvent.click(screen.getByRole('link', { name: tool }))
      expect(screen.queryByRole('textbox', { name: 'Mermaid draft' })).not.toBeInTheDocument()
    }
    fireEvent.click(screen.getByRole('link', { name: 'Mermaid' }))
    expect(screen.getByRole('textbox', { name: 'Mermaid draft' })).toBe(editor)
    expect(editor).toHaveValue('Unsaved document')
  })

  it('keeps the JSON page visible when Monaco fails and retries the editor in place', async () => {
    setupMonaco.mockRejectedValueOnce(new Error('network failure'))
    render(<App />)
    fireEvent.click(screen.getByText('JSON'))
    await screen.findByRole('alert')
    const heading = screen.getByRole('heading', { name: 'json page' })
    expect(heading).toBeVisible()
    expect(screen.queryByText('json editor')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    await screen.findByText('json editor')
    expect(screen.getByRole('heading', { name: 'json page' })).toBe(heading)
    await waitFor(() => expect(setupMonaco).toHaveBeenCalledTimes(2))
  })
})

describe('mobile access', () => {
  const device = (userAgent: string, width: number, platform = '', maxTouchPoints = 0, mobile = false) => {
    vi.stubGlobal('navigator', { userAgent, platform, maxTouchPoints, userAgentData: { mobile } })
    vi.stubGlobal('innerWidth', width)
  }

  it.each([
    ['iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Mobile/15E148', false],
    ['Android phone', 'Mozilla/5.0 (Linux; Android 15) Chrome/130.0 Mobile Safari/537.36', false],
    ['client hints phone', 'Mozilla/5.0', true],
  ])('blocks %s even with a large viewport and skips editor initialization on direct links', (_, userAgent, mobile) => {
    device(userAgent, 1200, '', 5, mobile)
    routerState.path = '/json'
    render(<App />)
    expect(screen.getByRole('heading', { name: '请使用 PC 访问' })).toBeInTheDocument()
    expect(screen.queryByText('json page')).not.toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(setupMonaco).not.toHaveBeenCalled()
  })

  it.each([
    ['iPad', 'Mozilla/5.0 (iPad; CPU OS 18_0)', 'iPad'],
    ['iPad desktop mode', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)', 'MacIntel'],
    ['Android tablet', 'Mozilla/5.0 (Linux; Android 15) Chrome/130.0 Safari/537.36', 'Linux armv8l'],
  ])('allows %s above the desktop layout breakpoint and updates when rotated', async (_, userAgent, platform) => {
    device(userAgent, 900, platform, 5)
    routerState.path = '/json'
    render(<App />)
    expect(screen.getByText('当前屏幕宽度不足，请尝试横屏或使用电脑打开。')).toBeInTheDocument()
    expect(setupMonaco).not.toHaveBeenCalled()
    vi.stubGlobal('innerWidth', 901)
    fireEvent(window, new Event('resize'))
    const page = await screen.findByText('json page')
    expect(setupMonaco).toHaveBeenCalledTimes(1)
    vi.stubGlobal('innerWidth', 834)
    fireEvent(window, new Event('resize'))
    expect(screen.getByRole('heading', { name: '请使用 PC 访问' })).toBeInTheDocument()
    expect(page).not.toBeVisible()
    vi.stubGlobal('innerWidth', 901)
    fireEvent(window, new Event('resize'))
    expect(screen.getByText('json page')).toBe(page)
    expect(page).toBeVisible()
    expect(setupMonaco).toHaveBeenCalledTimes(1)
  })

  it('keeps a desktop browser usable in a narrow window, including touch enabled PCs', async () => {
    device('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0', 390, 'Win32', 10)
    render(<App />)
    expect(await screen.findByText('home page')).toBeInTheDocument()
    expect(screen.queryByText('请使用 PC 访问')).not.toBeInTheDocument()
  })
})
