import { describe, it, expect, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useDiffEditor } from '../useDiffEditor'
import type { MonacoDiffEditor } from '../../types/monaco'

function createDisposable() {
  return { dispose: vi.fn() }
}

function createCodeEditor() {
  return {
    updateOptions: vi.fn(),
    getModel: vi.fn(() => ({})),
    onDidChangeModelContent: vi.fn(() => createDisposable()),
    onDidFocusEditorText: vi.fn(() => createDisposable()),
    getValue: vi.fn(() => ''),
    getPosition: vi.fn(() => ({ lineNumber: 1, column: 1 })),
    setPosition: vi.fn(),
    revealLineInCenter: vi.fn(),
  }
}

describe('useDiffEditor', () => {
  it('应在 Monaco diff 更新后刷新差异数量', () => {
    let diffChanges = [
      {
        originalStartLineNumber: 1,
        originalEndLineNumber: 1,
        modifiedStartLineNumber: 1,
        modifiedEndLineNumber: 1,
        charChanges: null,
      },
    ]
    let onDidUpdateDiff: (() => void) | null = null
    const originalEditor = createCodeEditor()
    const modifiedEditor = createCodeEditor()
    const diffEditor = {
      getOriginalEditor: vi.fn(() => originalEditor),
      getModifiedEditor: vi.fn(() => modifiedEditor),
      getLineChanges: vi.fn(() => diffChanges),
      updateOptions: vi.fn(),
      onDidUpdateDiff: vi.fn((callback: () => void) => {
        onDidUpdateDiff = callback
        return createDisposable()
      }),
    } as unknown as MonacoDiffEditor

    const { result } = renderHook(() => useDiffEditor())

    act(() => {
      result.current.handleEditorMount(diffEditor, {})
    })

    expect(result.current.getDiffCount()).toBe(1)

    diffChanges = [
      ...diffChanges,
      {
        originalStartLineNumber: 3,
        originalEndLineNumber: 3,
        modifiedStartLineNumber: 3,
        modifiedEndLineNumber: 3,
        charChanges: null,
      },
    ]

    act(() => {
      onDidUpdateDiff?.()
    })

    expect(result.current.getDiffCount()).toBe(2)
  })

  it('应同时给左右内部编辑器开启自动换行', () => {
    const originalEditor = createCodeEditor()
    const modifiedEditor = createCodeEditor()
    const diffEditor = {
      getOriginalEditor: vi.fn(() => originalEditor),
      getModifiedEditor: vi.fn(() => modifiedEditor),
      getLineChanges: vi.fn(() => []),
      updateOptions: vi.fn(),
      onDidUpdateDiff: vi.fn(() => createDisposable()),
    } as unknown as MonacoDiffEditor

    const { result } = renderHook(() => useDiffEditor())

    act(() => {
      result.current.handleEditorMount(diffEditor, {})
    })

    expect(originalEditor.updateOptions).toHaveBeenCalledWith(expect.objectContaining({
      readOnly: false,
      wordWrap: 'on',
      wrappingIndent: 'same',
    }))
    expect(modifiedEditor.updateOptions).toHaveBeenCalledWith(expect.objectContaining({
      readOnly: false,
      wordWrap: 'on',
      wrappingIndent: 'same',
    }))
  })

  it('DiffEditor 不重建时应使用最新的内容变化回调', () => {
    let originalValue = 'first'
    let originalListener: (() => void) | null = null
    const originalEditor = {
      ...createCodeEditor(),
      getValue: vi.fn(() => originalValue),
      onDidChangeModelContent: vi.fn((callback: () => void) => {
        originalListener = callback
        return createDisposable()
      }),
    }
    const modifiedEditor = createCodeEditor()
    const diffEditor = {
      getOriginalEditor: vi.fn(() => originalEditor),
      getModifiedEditor: vi.fn(() => modifiedEditor),
      getLineChanges: vi.fn(() => []),
      updateOptions: vi.fn(),
      onDidUpdateDiff: vi.fn(() => createDisposable()),
    } as unknown as MonacoDiffEditor
    const staleOriginalChange = vi.fn()
    const latestOriginalChange = vi.fn()

    const { result } = renderHook(() => useDiffEditor())

    act(() => {
      result.current.handleEditorMount(diffEditor, {
        onOriginalChange: staleOriginalChange,
      })
    })
    act(() => {
      result.current.setEditorCallbacks({
        onOriginalChange: latestOriginalChange,
      })
    })

    originalValue = 'latest'
    act(() => {
      originalListener?.()
    })

    expect(staleOriginalChange).not.toHaveBeenCalled()
    expect(latestOriginalChange).toHaveBeenCalledWith('latest')
  })

  it('应根据左右非内容区宽度修正默认分栏比例，让内容区等宽', () => {
    const originalEditor = {
      ...createCodeEditor(),
      getLayoutInfo: vi.fn(() => ({
        width: 460,
        contentWidth: 430,
      })),
    }
    const modifiedEditor = {
      ...createCodeEditor(),
      getContainerDomNode: () => ({ getBoundingClientRect: () => ({ left: 550 }) }),
      getLayoutInfo: vi.fn(() => ({
        width: 500,
        contentWidth: 450,
      })),
    }
    const updateOptions = vi.fn()
    const diffEditor = {
      getOriginalEditor: vi.fn(() => originalEditor),
      getModifiedEditor: vi.fn(() => modifiedEditor),
      getLineChanges: vi.fn(() => []),
      getContainerDomNode: vi.fn(() => ({
        getBoundingClientRect: () => ({ left: 50, width: 1014 }),
      })),
      updateOptions,
      layout: vi.fn(),
      onDidUpdateDiff: vi.fn(() => createDisposable()),
    } as unknown as MonacoDiffEditor

    const { result } = renderHook(() => useDiffEditor())

    act(() => {
      result.current.handleEditorMount(diffEditor, {})
    })

    expect(updateOptions).toHaveBeenCalledWith(expect.objectContaining({
      splitViewDefaultRatio: 0.51,
    }))
    expect(result.current.splitViewDefaultRatio).toBe(0.51)
  })

  it('切换编辑器时先释放旧组件和监听器，并只保留打开标签的视图状态', () => {
    const scrollListener = createDisposable()
    let onScroll: (() => void) | undefined
    const originalEditor = {
      ...createCodeEditor(),
      onDidScrollChange: vi.fn((callback: () => void) => {
        onScroll = callback
        return scrollListener
      }),
    }
    const viewState = { original: {}, modified: {} }
    const editor = {
      getOriginalEditor: () => originalEditor,
      getModifiedEditor: createCodeEditor,
      getLineChanges: () => [],
      onDidUpdateDiff: createDisposable,
      updateOptions: vi.fn(),
      saveViewState: () => viewState,
      restoreViewState: vi.fn(),
    }
    const diffEditor = editor as unknown as MonacoDiffEditor
    const { result, rerender } = renderHook(
      ({ tab, key }) => useDiffEditor(tab, key),
      { initialProps: { tab: 'first', key: 'first-split' } },
    )
    act(() => result.current.handleEditorMount(diffEditor, {}))
    onScroll?.()

    rerender({ tab: 'second', key: 'second-split' })
    expect(scrollListener.dispose).toHaveBeenCalledOnce()
    expect(editor.updateOptions).toHaveBeenCalledWith({
      renderGutterMenu: false,
      renderSideBySide: false,
      renderOverviewRuler: false,
    })

    rerender({ tab: 'first', key: 'first-unified' })
    act(() => result.current.handleEditorMount(diffEditor, {}))
    expect(editor.restoreViewState).toHaveBeenCalledWith(viewState)

    result.current.discardViewState('first')
    rerender({ tab: 'second', key: 'second-split' })
    editor.restoreViewState.mockClear()
    rerender({ tab: 'first', key: 'first-split' })
    act(() => result.current.handleEditorMount(diffEditor, {}))
    expect(editor.restoreViewState).not.toHaveBeenCalled()
  })
})
