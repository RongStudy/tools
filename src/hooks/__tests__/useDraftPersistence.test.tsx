import { StrictMode, useState } from 'react'
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as largeDraft from '../../utils/largeDraft'
import { deferred } from '../../test/localFileMock'
import { useDraftPersistence } from '../useDraftPersistence'
import { readExpiringStorage, setDraftSettings, writeExpiringStorage } from '../../utils/expiringStorage'

const { showToast } = vi.hoisted(() => ({ showToast: vi.fn() }))
vi.mock('../../components/toastContext', () => ({ useToast: () => ({ showToast }) }))
beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); showToast.mockClear() })
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

const notifyDraftChange = () => window.dispatchEvent(Object.assign(new Event('storage'), {
  key: 'draft', storageArea: localStorage, newValue: localStorage.getItem('draft'),
}))

const useSyncedDraft = (initialValue = 'default') => {
  const [value, setValue] = useState(initialValue)
  const [initialSnapshot] = useState(() => localStorage.getItem('draft'))
  const clear = useDraftPersistence('draft', value, value, {
    initialSnapshot,
    restore: (saved) => { if (typeof saved === 'string') setValue(saved) },
  })
  return { value, setValue, clear }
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
    const leave = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
    expect(leave()).toBe(false)
    act(() => { window.dispatchEvent(new Event('pagehide')) })
    expect(localStorage.getItem('draft')).toBeNull()
    act(() => {
      writeExpiringStorage('draft', 'another edit')
      notifyDraftChange()
      window.dispatchEvent(new Event('focus'))
    })
    expect(result.current.value).toBe('pending edit')
    expect(readExpiringStorage('draft')).toBe('another edit')
    act(() => result.current.setValue('resumed'))
    act(() => vi.advanceTimersByTime(600))
    expect(readExpiringStorage('draft')).toBe('resumed')
    expect(leave()).toBe(true)
  })

  it('protects an in-flight save after another tab clears its reference', async () => {
    vi.stubGlobal('indexedDB', {})
    const pending = deferred<null>()
    const save = vi.spyOn(largeDraft, 'saveLargeDraft').mockReturnValueOnce(pending.promise)
    const { result } = renderHook(() => useSyncedDraft())
    const key = largeDraft.largeDraftKey('draft')
    const oldValue = JSON.stringify({ id: 'old', expiresAt: Date.now() + 10000 })
    localStorage.setItem(key, oldValue)
    const target = Object.hasOwn(localStorage, 'setItem') ? localStorage : Storage.prototype
    vi.spyOn(target, 'setItem').mockImplementationOnce(() => { throw new DOMException('Full', 'QuotaExceededError') })
    act(() => result.current.setValue('overflow'))
    act(() => vi.advanceTimersByTime(600))
    act(() => {
      localStorage.removeItem(key)
      window.dispatchEvent(Object.assign(new Event('storage'), { key, oldValue, newValue: null, storageArea: localStorage }))
    })
    expect(save.mock.calls[0][2]()).toBe(false)
    await act(async () => pending.resolve(null))
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false)
    expect(localStorage.getItem('draft')).toBeNull()
    act(() => result.current.clear())
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true)
  })

  it.each(['draft', 'draft:indexedDB'])('keeps pending edits when another tab expires %s', (key) => {
    const oldValue = JSON.stringify({ id: 'old', value: 'saved', expiresAt: Date.now() + 10 })
    const { result } = renderHook(() => useSyncedDraft('saved'))
    act(() => result.current.setValue('pending'))
    act(() => {
      vi.advanceTimersByTime(10)
      window.dispatchEvent(Object.assign(new Event('storage'), { key, storageArea: localStorage, oldValue, newValue: null }))
      vi.advanceTimersByTime(590)
    })
    expect(readExpiringStorage('draft')).toBe('pending')
  })

  it('does not renew an unchanged file binding or postpone a pending text edit', () => {
    const document = (text: string) => ({ panes: [{ fileName: 'a.txt', content: '' }, { content: text }] })
    const initial = document('saved')
    writeExpiringStorage('draft', initial, 10000)
    const snapshot = localStorage.getItem('draft')
    const { rerender } = renderHook((value) => useDraftPersistence('draft', value, value, {
      initialSnapshot: snapshot, restore: vi.fn(),
    }), { initialProps: initial })
    rerender(document('saved'))
    act(() => vi.advanceTimersByTime(600))
    expect(localStorage.getItem('draft')).toBe(snapshot)
    rerender(document('edited'))
    act(() => vi.advanceTimersByTime(500))
    rerender(document('edited'))
    act(() => vi.advanceTimersByTime(100))
    expect(readExpiringStorage('draft')).toEqual(document('edited'))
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
  it('skips parsing unchanged snapshots but still expires them on focus', () => {
    writeExpiringStorage('draft', 'initial', 10)
    const { result } = renderHook(() => useSyncedDraft('initial'))
    const snapshot = localStorage.getItem('draft')
    const parse = vi.spyOn(JSON, 'parse')
    act(() => { window.dispatchEvent(new Event('focus')) })
    expect(parse).not.toHaveBeenCalledWith(snapshot)
    act(() => { vi.advanceTimersByTime(10); window.dispatchEvent(new Event('focus')) })
    expect(localStorage.getItem('draft')).toBeNull()
    expect(result.current.value).toBe('initial')
  })

  it('warns before leaving only if flushing the latest edit fails', () => {
    const target = Object.hasOwn(localStorage, 'setItem') ? localStorage : Storage.prototype
    const setItem = vi.spyOn(target, 'setItem').mockImplementation(() => { throw new DOMException('Full', 'QuotaExceededError') })
    const { result } = renderHook(() => useSyncedDraft(), { wrapper: StrictMode })
    const leave = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
    expect(leave()).toBe(true)
    act(() => result.current.setValue('unsaved'))
    expect(leave()).toBe(false)
    act(() => result.current.setValue('newest'))
    expect(leave()).toBe(false)
    expect(showToast).toHaveBeenCalledOnce()
    setItem.mockRestore()
    expect(leave()).toBe(true)
    expect(readExpiringStorage('draft')).toBe('newest')
    expect(leave()).toBe(true)
  })

  it('keeps a pending edit when a remote removal cannot be checked', () => {
    writeExpiringStorage('draft', 'saved')
    const { result } = renderHook(() => useSyncedDraft('saved'))
    act(() => result.current.setValue('pending'))
    const target = Object.hasOwn(localStorage, 'getItem') ? localStorage : Storage.prototype
    const getItem = vi.spyOn(target, 'getItem').mockImplementation(() => { throw new DOMException('Denied', 'SecurityError') })
    act(() => {
      window.dispatchEvent(Object.assign(new Event('storage'), { key: 'draft', storageArea: localStorage, newValue: null }))
    })
    getItem.mockRestore()
    act(() => { vi.advanceTimersByTime(600) })
    expect(readExpiringStorage('draft')).toBe('pending')
  })

  it.each(['edit', 'clear', 'disable'] as const)('invalidates an unfinished IndexedDB save on %s', async (action) => {
    vi.stubGlobal('indexedDB', {})
    const target = Object.hasOwn(localStorage, 'setItem') ? localStorage : Storage.prototype
    const save = vi.spyOn(largeDraft, 'saveLargeDraft')
    const pending = deferred<null>()
    save.mockReturnValueOnce(pending.promise)
    const { result } = renderHook(() => useSyncedDraft())
    const write = vi.spyOn(target, 'setItem').mockImplementationOnce(() => { throw new DOMException('Full', 'QuotaExceededError') })
    act(() => result.current.setValue('overflow'))
    act(() => vi.advanceTimersByTime(600))
    expect(save).toHaveBeenCalledOnce()
    const isCurrent = save.mock.calls[0][2]
    expect(isCurrent()).toBe(true)
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false)
    expect(write).toHaveBeenCalledOnce()
    act(() => {
      if (action === 'edit') result.current.setValue('newer')
      else if (action === 'clear') result.current.clear()
      else setDraftSettings({ enabled: false, days: 2 })
    })
    expect(isCurrent()).toBe(false)
    await act(async () => pending.resolve(null))
    act(() => vi.advanceTimersByTime(600))
    expect(readExpiringStorage('draft')).toBe(action === 'edit' ? 'newer' : null)
    expect(showToast).not.toHaveBeenCalledWith(expect.anything(), 'error')
  })

  it.each(['edit', 'clear', 'unmount', 'remote'] as const)('ignores a slow IndexedDB restore after %s', async (action) => {
    const pending = deferred<string>()
    const load = vi.spyOn(largeDraft, 'loadLargeDraft').mockReturnValueOnce(pending.promise)
    const deletion = deferred<void>()
    if (action === 'clear') vi.spyOn(largeDraft, 'clearLargeDraft').mockReturnValueOnce(deletion.promise)
    const { result, unmount } = renderHook(() => useSyncedDraft())
    localStorage.setItem(largeDraft.largeDraftKey('draft'), JSON.stringify({ id: 'remote', expiresAt: Date.now() + 1000 }))
    act(() => { window.dispatchEvent(new Event('focus')); window.dispatchEvent(new Event('pageshow')) })
    expect(load).toHaveBeenCalledOnce()
    act(() => {
      if (action === 'edit') result.current.setValue('newer')
      else if (action === 'clear') result.current.clear()
      else if (action === 'unmount') unmount()
      else {
        writeExpiringStorage('draft', 'newer')
        notifyDraftChange()
      }
    })
    await act(async () => pending.resolve('stale'))
    expect(result.current.value).toBe(action === 'edit' || action === 'remote' ? 'newer' : 'default')
    if (action === 'clear') {
      expect(showToast).not.toHaveBeenCalled()
      localStorage.removeItem(largeDraft.largeDraftKey('draft'))
      await act(async () => deletion.resolve())
      expect(showToast).toHaveBeenCalledOnce()
    }
    expect(showToast).not.toHaveBeenCalledWith(expect.anything(), 'error')
  })

  it('does not overwrite the saved draft with an earlier pending edit when clearing fails', async () => {
    writeExpiringStorage('draft', 'original')
    const deletion = deferred<void>()
    vi.spyOn(largeDraft, 'clearLargeDraft').mockReturnValueOnce(deletion.promise)
    const { result } = renderHook(() => useSyncedDraft('original'))
    act(() => result.current.setValue('unsaved'))
    act(() => result.current.clear())
    await act(async () => deletion.reject(new Error('aborted')))
    act(() => vi.advanceTimersByTime(1000))
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false)
    expect(result.current.value).toBe('unsaved')
    expect(readExpiringStorage('draft')).toBe('original')
    act(() => result.current.clear())
    expect(localStorage.getItem('draft')).toBeNull()
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true)
  })

  it('does not clear another tab’s newer local save when a deletion finishes', async () => {
    writeExpiringStorage('draft', 'old')
    const deletion = deferred<void>()
    vi.spyOn(largeDraft, 'clearLargeDraft').mockReturnValueOnce(deletion.promise)
    const { result } = renderHook(() => useSyncedDraft('old'))
    act(() => result.current.clear())
    act(() => {
      writeExpiringStorage('draft', 'new')
      notifyDraftChange()
    })
    await act(async () => deletion.resolve())
    expect(result.current.value).toBe('new')
    expect(readExpiringStorage('draft')).toBe('new')
  })

  it.each(['commit', 'abort'])('keeps edits made while clearing an IndexedDB draft on %s', async (outcome) => {
    const deletion = deferred<void>()
    const clear = vi.spyOn(largeDraft, 'clearLargeDraft').mockReturnValueOnce(deletion.promise)
    const { result } = renderHook(() => useSyncedDraft())
    const key = largeDraft.largeDraftKey('draft')
    const reference = JSON.stringify({ id: 'old', expiresAt: Date.now() + 10000 })
    localStorage.setItem(key, reference)
    act(() => { result.current.clear(); result.current.clear() })
    expect(clear).toHaveBeenCalledOnce()
    act(() => result.current.setValue('new text'))
    act(() => vi.advanceTimersByTime(650))
    expect(localStorage.getItem(key)).toBe(reference)
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false)
    await act(async () => {
      if (outcome === 'commit') {
        localStorage.removeItem(key)
        deletion.resolve()
      } else deletion.reject(new Error('aborted'))
    })
    act(() => vi.advanceTimersByTime(600))
    expect(readExpiringStorage('draft')).toBe('new text')
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true)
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
