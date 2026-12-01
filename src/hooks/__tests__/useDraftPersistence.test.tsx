import { StrictMode, useState } from 'react'
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDraftPersistence } from '../useDraftPersistence'
import { readExpiringStorage, setDraftSettings, writeExpiringStorage } from '../../utils/expiringStorage'

const { showToast } = vi.hoisted(() => ({ showToast: vi.fn() }))
vi.mock('../../components/toastContext', () => ({ useToast: () => ({ showToast }) }))
beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); showToast.mockClear() })
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

const notifyDraftChange = () => window.dispatchEvent(Object.assign(new Event('storage'), {
  key: 'draft', storageArea: localStorage, newValue: localStorage.getItem('draft'),
}))

const useSyncedDraft = (initialValue = 'default') => {
  const [value, setValue] = useState(initialValue)
  const [initialSnapshot] = useState(() => localStorage.getItem('draft'))
  useDraftPersistence('draft', value, value, {
    initialSnapshot,
    restore: (saved) => { if (typeof saved === 'string') setValue(saved) },
  })
  return { value, setValue }
}

describe('draft persistence', () => {
  it('applies the latest saved draft from a storage event without writing it again', () => {
    const { result, unmount } = renderHook(() => useSyncedDraft(), { wrapper: StrictMode })
    act(() => { vi.advanceTimersByTime(600) })
    expect(localStorage.getItem('draft')).toBeNull()

    act(() => {
      writeExpiringStorage('draft', 'from another tab')
      notifyDraftChange()
    })
    expect(result.current.value).toBe('from another tab')
    const saved = localStorage.getItem('draft')
    act(() => { vi.advanceTimersByTime(600); window.dispatchEvent(new Event('pagehide')) })
    unmount()
    expect(localStorage.getItem('draft')).toBe(saved)
  })

  it('reads the latest snapshot on focus or visibility changes when storage events were missed', () => {
    writeExpiringStorage('draft', 'initial')
    const { result } = renderHook(() => useSyncedDraft('initial'))
    act(() => {
      writeExpiringStorage('draft', 'on focus')
      window.dispatchEvent(new Event('focus'))
    })
    expect(result.current.value).toBe('on focus')
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    act(() => {
      writeExpiringStorage('draft', 'on return')
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(result.current.value).toBe('on return')
  })

  it('keeps pending local edits and adopts subsequent saves after they have been flushed', () => {
    const { result } = renderHook(() => useSyncedDraft())
    act(() => result.current.setValue('local edit'))
    act(() => {
      writeExpiringStorage('draft', 'remote edit')
      notifyDraftChange()
      window.dispatchEvent(new Event('focus'))
    })
    expect(result.current.value).toBe('local edit')
    act(() => { window.dispatchEvent(new Event('pagehide')) })
    expect(readExpiringStorage('draft')).toBe('local edit')
    act(() => {
      writeExpiringStorage('draft', 'new remote edit')
      notifyDraftChange()
    })
    expect(result.current.value).toBe('new remote edit')
  })

  it('preserves the open document when another tab clears the saved draft', () => {
    writeExpiringStorage('draft', 'initial')
    const { result } = renderHook(() => useSyncedDraft('initial'))
    act(() => result.current.setValue('pending edit'))
    act(() => {
      localStorage.removeItem('draft')
      notifyDraftChange()
      vi.advanceTimersByTime(600)
    })
    expect(result.current.value).toBe('pending edit')
    expect(localStorage.getItem('draft')).toBeNull()
  })

  it('does not discard a pending edit when reading an expired snapshot on focus', () => {
    writeExpiringStorage('draft', 'initial', 10)
    const { result } = renderHook(() => useSyncedDraft('initial'))
    act(() => result.current.setValue('pending edit'))
    act(() => {
      vi.advanceTimersByTime(10)
      window.dispatchEvent(new Event('focus'))
      vi.advanceTimersByTime(590)
    })
    expect(readExpiringStorage('draft')).toBe('pending edit')
  })

  it('uses the latest retention setting when a pending draft is automatically saved', () => {
    const { unmount } = renderHook(() => useDraftPersistence('draft', 'content'))
    setDraftSettings({ enabled: true, days: 30 })
    act(() => { vi.advanceTimersByTime(600) })
    expect(JSON.parse(localStorage.getItem('draft')!).expiresAt).toBe(Date.now() + 30 * 24 * 60 * 60 * 1000)
    unmount()
  })

  it('coalesces rapid edits and writes the latest value after idle', () => {
    const { rerender, unmount } = renderHook(({ value }) => useDraftPersistence('draft', value), { initialProps: { value: 'first' } })
    rerender({ value: 'second' })
    act(() => { vi.advanceTimersByTime(599) })
    expect(readExpiringStorage('draft')).toBeNull()
    act(() => { vi.advanceTimersByTime(1) })
    expect(readExpiringStorage('draft')).toBe('second')
    unmount()
  })

  it('cancels queued saves and skips writes while autosave is disabled', () => {
    writeExpiringStorage('draft', 'previously saved')
    const { rerender, unmount } = renderHook(({ value }) => useDraftPersistence('draft', value), { initialProps: { value: 'pending' } })
    setDraftSettings({ enabled: false, days: 2 })
    rerender({ value: 'private edit' })
    act(() => {
      vi.advanceTimersByTime(600)
      window.dispatchEvent(new Event('pagehide'))
    })
    unmount()
    expect(readExpiringStorage('draft')).toBe('previously saved')
  })

  it('clears only this draft and resumes on a new edit, even if a preview finishes later', () => {
    writeExpiringStorage('draft', 'previously saved')
    writeExpiringStorage('another-draft', 'keep')
    const { result, rerender, unmount } = renderHook(({ value, revision }) => useDraftPersistence('draft', value, revision), {
      initialProps: { value: 'pending', revision: 1 },
    })
    act(() => result.current())
    rerender({ value: 'preview finished', revision: 1 })
    act(() => {
      vi.advanceTimersByTime(600)
      window.dispatchEvent(new Event('pagehide'))
    })
    expect(localStorage.getItem('draft')).toBeNull()
    expect(readExpiringStorage('another-draft')).toBe('keep')
    rerender({ value: 'new edit', revision: 2 })
    unmount()
    expect(readExpiringStorage('draft')).toBe('new edit')
  })
  it('flushes on pagehide, visibility hidden and unmount, including StrictMode', () => {
    const { rerender, unmount } = renderHook(({ value }) => useDraftPersistence('draft', value), {
      initialProps: { value: 'first' }, wrapper: ({ children }) => <StrictMode>{children}</StrictMode>,
    })
    rerender({ value: 'second' })
    act(() => { window.dispatchEvent(new Event('pagehide')) })
    expect(readExpiringStorage('draft')).toBe('second')
    rerender({ value: 'third' })
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(readExpiringStorage('draft')).toBe('third')
    rerender({ value: 'last' })
    unmount()
    expect(readExpiringStorage('draft')).toBe('last')
  })
  it('reports quota failure once and retries the unsaved latest draft', () => {
    // Native jsdom Storage uses a Proxy; the test fallback stores methods on the instance.
    const storageTarget = Object.hasOwn(localStorage, 'setItem') ? localStorage : Storage.prototype
    const setItem = vi.spyOn(storageTarget, 'setItem').mockImplementation(() => { throw new DOMException('Full', 'QuotaExceededError') })
    const { rerender, unmount } = renderHook(({ value }) => useDraftPersistence('draft', value), { initialProps: { value: 'first' } })
    act(() => { vi.advanceTimersByTime(600) })
    rerender({ value: 'second' })
    act(() => { vi.advanceTimersByTime(600) })
    expect(showToast).toHaveBeenCalledTimes(1)
    setItem.mockRestore()
    act(() => { window.dispatchEvent(new Event('pagehide')) })
    expect(readExpiringStorage('draft')).toBe('second')
    unmount()
  })
})
