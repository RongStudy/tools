import { beforeEach, describe, expect, it, vi } from 'vitest'

const { initializeMonaco, registerMermaidLanguage, configureBuiltinLanguageServices, setDiagnosticsOptions } = vi.hoisted(() => ({
  initializeMonaco: vi.fn<() => Promise<void>>(),
  registerMermaidLanguage: vi.fn(),
  configureBuiltinLanguageServices: vi.fn(),
  setDiagnosticsOptions: vi.fn(),
}))

vi.mock('./runtime', () => ({ initializeMonaco }))
vi.mock('./mermaid', () => ({ registerMermaidLanguage }))
vi.mock('./languageServices', () => ({ configureBuiltinLanguageServices }))
vi.mock('monaco-editor/languages/features/json/register', () => ({
  jsonDefaults: { diagnosticsOptions: {}, setDiagnosticsOptions },
}))

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  initializeMonaco.mockReset().mockResolvedValue(undefined)
})

describe('setupMonaco', () => {
  it('initializes core before registering either language scope and shares it across concurrent tools', async () => {
    let finishCore!: () => void
    initializeMonaco.mockImplementation(() => new Promise((resolve) => { finishCore = resolve }))
    const { setupMonaco } = await import('./setup')

    const preparation = Promise.all([setupMonaco('mermaid'), setupMonaco('json')])
    await vi.waitFor(() => expect(initializeMonaco).toHaveBeenCalledOnce())
    expect(registerMermaidLanguage).not.toHaveBeenCalled()
    expect(setDiagnosticsOptions).not.toHaveBeenCalled()
    expect(configureBuiltinLanguageServices).not.toHaveBeenCalled()

    finishCore()
    await preparation
    expect(registerMermaidLanguage).toHaveBeenCalledOnce()
    expect(setDiagnosticsOptions).toHaveBeenCalledExactlyOnceWith({ validate: true, enableSchemaRequest: false })
    expect(configureBuiltinLanguageServices).not.toHaveBeenCalled()

    await setupMonaco('code')
    expect(initializeMonaco).toHaveBeenCalledOnce()
    expect(registerMermaidLanguage).toHaveBeenCalledOnce()
    expect(setDiagnosticsOptions).toHaveBeenCalledOnce()
    expect(configureBuiltinLanguageServices).toHaveBeenCalledOnce()
  })

  it('retries a failed core load before registering languages', async () => {
    initializeMonaco.mockRejectedValueOnce(new Error('core failed'))
    const { setupMonaco } = await import('./setup')

    await expect(setupMonaco('mermaid')).rejects.toThrow('core failed')
    expect(registerMermaidLanguage).not.toHaveBeenCalled()
    await setupMonaco('mermaid')
    expect(initializeMonaco).toHaveBeenCalledTimes(2)
    expect(registerMermaidLanguage).toHaveBeenCalledOnce()
  })
})
