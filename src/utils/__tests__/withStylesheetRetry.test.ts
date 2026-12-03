import { afterEach, describe, expect, it, vi } from 'vitest'
import { withStylesheetRetry } from '../withStylesheetRetry'

const addStyle = (name: string) => {
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = `/${name}.css`
  link.crossOrigin = 'anonymous'
  document.head.append(link)
  return link
}

afterEach(() => {
  document.head.querySelectorAll('link[rel="stylesheet"]').forEach((link) => link.remove())
})

describe('withStylesheetRetry', () => {
  it('等待失败的样式全部恢复，再重新加载模块', async () => {
    const unrelated = addStyle('other-tool')
    let rejectImport!: (reason: Error) => void
    const importer = vi.fn()
      .mockImplementationOnce(() => {
        addStyle('editor-base')
        addStyle('editor-controls')
        return new Promise((_, reject) => { rejectImport = reject })
      })
      .mockResolvedValue({ editor: true })
    const load = withStylesheetRetry(importer)

    const failed = expect(load()).rejects.toThrow('stylesheet failed')
    const initialStyles = [...document.head.querySelectorAll('link')]
    initialStyles[0].dispatchEvent(new Event('error'))
    initialStyles[1].dispatchEvent(new Event('error'))
    rejectImport(new Error('stylesheet failed'))
    await Promise.resolve()
    initialStyles[2].dispatchEvent(new Event('error'))
    await failed

    const retry = load()
    expect(load()).toBe(retry)
    const replacements = [...document.head.querySelectorAll('link')].filter((link) => !initialStyles.includes(link))
    expect(replacements.map((link) => link.getAttribute('href'))).toEqual(['/editor-base.css', '/editor-controls.css'])
    expect(replacements.every((link) => link.crossOrigin === 'anonymous')).toBe(true)
    replacements[0].dispatchEvent(new Event('load'))
    expect(importer).toHaveBeenCalledTimes(1)
    replacements[1].dispatchEvent(new Event('load'))
    await expect(retry).resolves.toEqual({ editor: true })
    expect(importer).toHaveBeenCalledTimes(2)
    expect(unrelated.isConnected).toBe(true)
    expect(initialStyles.slice(1).every((link) => !link.isConnected)).toBe(true)
  })

  it('重复失败时仅重试仍缺失的样式', async () => {
    let rejectImport!: (reason: Error) => void
    const importer = vi.fn()
      .mockImplementationOnce(() => {
        addStyle('markdown')
        addStyle('math')
        return new Promise((_, reject) => { rejectImport = reject })
      })
      .mockResolvedValue('ready')
    const load = withStylesheetRetry(importer)
    const failed = expect(load()).rejects.toThrow('offline')
    const initial = [...document.head.querySelectorAll('link')]
    initial.forEach((link) => link.dispatchEvent(new Event('error')))
    rejectImport(new Error('offline'))
    await failed

    const failedAgain = expect(load()).rejects.toThrow('math.css')
    const firstRetryLinks = [...document.head.querySelectorAll('link')].filter((link) => !initial.includes(link))
    firstRetryLinks[1].dispatchEvent(new Event('error'))
    firstRetryLinks[0].dispatchEvent(new Event('load'))
    await failedAgain

    const retry = load()
    const styles = document.head.querySelectorAll('link')
    expect(styles).toHaveLength(3)
    expect(styles[2].getAttribute('href')).toBe('/math.css')
    styles[2].dispatchEvent(new Event('load'))
    await expect(retry).resolves.toBe('ready')
    expect(document.head.querySelectorAll('link')).toHaveLength(2)
  })
})
