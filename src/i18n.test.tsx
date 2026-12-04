import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useState } from 'react'
import AppShell from './components/AppShell'
import ToolLayout from './components/ToolLayout'
import { getLocale, LOCALE_STORAGE_KEY, setLocale, t, useLocale } from './i18n'
import { tools } from './tools/registry'

afterEach(() => { cleanup(); vi.restoreAllMocks(); setLocale('zh') })

const Workspace = () => {
  useLocale()
  const [text, setText] = useState('用户输入 / user content')
  return <ToolLayout title={t('JSON格式化')}><textarea aria-label="draft" value={text} onChange={(event) => setText(event.target.value)} /></ToolLayout>
}

describe('interface language', () => {
  // jsdom exposes Storage via a Proxy. The fallback in test/setup.ts uses own methods.
  const storageMethodOwner = (method: 'getItem' | 'setItem') =>
    Object.hasOwn(localStorage, method) ? localStorage : Storage.prototype

  it('switches titles, navigation and dialogs immediately, persists selection and preserves drafts', async () => {
    setLocale('en')
    render(<MemoryRouter><AppShell tools={tools}><Workspace /></AppShell></MemoryRouter>)
    expect(screen.getByRole('heading', { name: 'JSON Format' })).toBeInTheDocument()
    expect(document.querySelector('.tool-layout-title p')).toBeNull()
    expect(screen.getByRole('link', { name: 'Notes' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Folders' })).toHaveAttribute('href', '/folder-workspace')
    expect(screen.getByRole('link', { name: 'Codec' })).toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox', { name: 'draft' }), { target: { value: '订单编号 ABC-123' } })
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
    fireEvent.click(await screen.findByRole('radio', { name: '中文' }))
    expect(screen.getByRole('heading', { name: 'JSON格式化' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '便签' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '文件夹' })).toHaveAttribute('href', '/folder-workspace')
    expect(screen.getByRole('link', { name: '转码' })).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: '设置' })).toBeInTheDocument()
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('zh')
    expect(document.documentElement.lang).toBe('zh-CN')
    expect(screen.getByRole('textbox', { name: 'draft' })).toHaveValue('订单编号 ABC-123')
    fireEvent.click(screen.getByRole('radio', { name: 'English' }))
    expect(screen.getByRole('heading', { name: 'JSON Format' })).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Settings' })).toBeInTheDocument()
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('en')
    expect(document.documentElement.lang).toBe('en')
    expect(screen.getByRole('textbox', { name: 'draft' })).toHaveValue('订单编号 ABC-123')
  })

  it('finds tools by English and Chinese names in English mode', async () => {
    setLocale('en')
    render(<MemoryRouter><AppShell tools={tools}><Workspace /></AppShell></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: 'Search tools' }))
    fireEvent.change(await screen.findByRole('searchbox'), { target: { value: 'Code Diff' } })
    expect(screen.getByRole('button', { name: 'Diff' })).toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '代码对比' } })
    expect(screen.getByRole('button', { name: 'Diff' })).toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Encode / Decode' } })
    expect(screen.getByRole('button', { name: 'Codec' })).toBeInTheDocument()
    for (const query of ['Folder Workspace', '文件夹工作区']) {
      fireEvent.change(screen.getByRole('searchbox'), { target: { value: query } })
      expect(screen.getByRole('button', { name: /^Folders/ })).toBeInTheDocument()
    }
  })

  it('interpolates parameters literally and switches even when persistence is blocked', () => {
    vi.spyOn(storageMethodOwner('setItem'), 'setItem').mockImplementation(() => { throw new Error('storage blocked') })
    setLocale('en')
    expect(getLocale()).toBe('en')
    expect(t('关闭 {value0}', { value0: '$& {value0} 订单' })).toBe('Close $& {value0} 订单')
    expect(t('a user-supplied value')).toBe('a user-supplied value')
    setLocale('zh')
    expect(t('关闭 {value0}', { value0: '订单' })).toBe('关闭 订单')
  })

  it('defaults to English with empty, invalid or unavailable storage and restores Chinese', async () => {
    localStorage.removeItem(LOCALE_STORAGE_KEY)
    vi.resetModules()
    expect((await import('./i18n')).getLocale()).toBe('en')
    localStorage.setItem(LOCALE_STORAGE_KEY, 'invalid')
    vi.resetModules()
    expect((await import('./i18n')).getLocale()).toBe('en')
    localStorage.setItem(LOCALE_STORAGE_KEY, 'zh')
    vi.resetModules()
    expect((await import('./i18n')).getLocale()).toBe('zh')
    vi.spyOn(storageMethodOwner('getItem'), 'getItem').mockImplementation(() => { throw new Error('storage blocked') })
    vi.resetModules()
    expect((await import('./i18n')).getLocale()).toBe('en')
  })
})
