import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../components/Toast'
import { setLocale } from '../i18n'
import { deferred, memoryLocalFile } from '../test/localFileMock'
import { maxWorkspaceFileSize, type DirectoryHandle } from '../utils/localDirectory'
import { MemoryRouter } from 'react-router-dom'
import FolderWorkspace from './FolderWorkspace'

vi.mock('@monaco-editor/react', () => ({
  default: ({ value, onChange, options }: {
    value: string; onChange: (value: string) => void; options: { ariaLabel: string }
  }) => <textarea aria-label={options.ariaLabel} value={value} onChange={(event) => onChange(event.target.value)} />,
}))

type Child = Capture<ReturnType<DirectoryHandle['values']>>
type Capture<T> = T extends AsyncIterable<infer U> ? U : never

function folder(name: string, children: Child[]) {
  const values = vi.fn(async function* () { yield* children })
  return { name, kind: 'directory' as const, values }
}

function disk(name: string, content: string | Uint8Array) {
  const file = memoryLocalFile(name, content)
  return { ...file, entry: { ...file.handle, name, kind: 'file' as const } }
}

function imported(path: string, content: string) {
  const file = new File([content], path.split('/').at(-1) ?? '')
  Object.defineProperty(file, 'webkitRelativePath', { value: path })
  return file
}

function renderWorkspace() {
  return render(<MemoryRouter initialEntries={['/folder-workspace']}><ToastProvider><FolderWorkspace /></ToastProvider></MemoryRouter>)
}

const button = (name: string) => screen.getByRole('button', { name })
const tree = (name: string) => screen.findByRole('treeitem', { name })
const click = (name: string) => fireEvent.click(button(name))
const dialog = () => screen.getByRole('dialog')
const edit = (path: string, value: string) => fireEvent.change(screen.getByRole('textbox', { name: path }), { target: { value } })

async function openFile(path: string) {
  fireEvent.click(await tree(path))
  return screen.findByRole('textbox', { name: path })
}

function pick(root: DirectoryHandle) {
  vi.stubGlobal('showDirectoryPicker', vi.fn(async () => root))
}

function downloads() {
  const create = vi.fn<(blob: Blob) => string>(() => 'blob:workspace-test')
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() }))
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  return create
}

beforeEach(() => {
  localStorage.clear()
  setLocale('en')
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Folder workspace', () => {
  it('returns to the folder prompt after selection is cancelled or the workspace closes', async () => {
    const root = folder('project', [disk('a.txt', 'a').entry])
    const chooser = vi.fn().mockRejectedValueOnce(new DOMException('cancelled', 'AbortError')).mockResolvedValueOnce(root)
    vi.stubGlobal('showDirectoryPicker', chooser)
    renderWorkspace()
    click('Open folder')
    await waitFor(() => expect(chooser).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(button('Open folder')).toBeVisible()
    click('Open folder')
    expect(await tree('a.txt')).toBeVisible()
    click('Close workspace')
    expect(button('Open folder')).toBeVisible()
  })

  it('enumerates folders lazily, filters ignored names, and sorts directories first', async () => {
    const nestedFile = disk('same.txt', 'nested')
    const nested = folder('z-dir', [nestedFile.entry])
    pick(folder('project', [disk('same.txt', 'root').entry, folder('.git', []), nested, disk('.DS_Store', '').entry]))
    renderWorkspace()
    click('Open folder')
    const item = await tree('z-dir')
    expect(screen.getAllByRole('treeitem')).toHaveLength(2)
    expect(screen.getAllByRole('treeitem')[0]).toBe(item)
    expect(nested.values).not.toHaveBeenCalled()
    fireEvent.keyDown(item, { key: 'ArrowRight' })
    expect(await tree('z-dir/same.txt')).toBeVisible()
    expect(nested.values).toHaveBeenCalledTimes(1)
    expect(nestedFile.handle.getFile).not.toHaveBeenCalled()
    fireEvent.keyDown(item, { key: 'ArrowLeft' })
    expect(screen.queryByRole('treeitem', { name: 'z-dir/same.txt' })).toBeNull()
    fireEvent.click(item)
    await openFile('z-dir/same.txt')
    edit('z-dir/same.txt', 'edited')
    const root = await openFile('same.txt')
    expect(root).toHaveValue('root')
    fireEvent.click(screen.getByRole('tab', { name: 'z-dir/same.txt, unsaved' }))
    expect(screen.getByRole('textbox', { name: 'z-dir/same.txt' })).toHaveValue('edited')
  })

  it('keeps a large directory scrollable and moves keyboard focus beyond mounted rows', async () => {
    const getFile = vi.fn(async () => new File(['last file'], 'file-0499.txt'))
    const children = Array.from({ length: 500 }, (_, index) => ({
      kind: 'file' as const,
      name: `file-${String(index).padStart(4, '0')}.txt`,
      getFile,
      createWritable: memoryLocalFile('file.txt', '').handle.createWritable,
    }))
    pick(folder('project', children))
    renderWorkspace()
    click('Open folder')
    const first = await tree('file-0000.txt')
    expect(first).toHaveAttribute('aria-setsize', '500')
    expect(screen.getAllByRole('treeitem').length).toBeLessThan(50)
    expect(screen.queryByRole('treeitem', { name: 'file-0499.txt' })).toBeNull()
    act(() => first.focus())

    fireEvent.keyDown(first, { key: 'End' })
    const last = await tree('file-0499.txt')
    expect(last).toHaveFocus()
    expect(last).toHaveAttribute('aria-posinset', '500')
    expect(getFile).not.toHaveBeenCalled()
    const scroll = last.closest('.folder-tree-scroll')!
    fireEvent.scroll(scroll, { target: { scrollTop: 6000 } })
    expect(last).toHaveFocus()
    expect(await tree('file-0200.txt')).toBeInTheDocument()
    expect(screen.getAllByRole('treeitem').length).toBeLessThan(50)
    fireEvent.click(last)
    expect(await screen.findByRole('textbox', { name: 'file-0499.txt' })).toHaveValue('last file')
    fireEvent.keyDown(last, { key: 'Home' })
    expect(await tree('file-0000.txt')).toHaveFocus()
  })

  it('cancels, discards, and saves dirty tabs while preserving BOM', async () => {
    const file = disk('a.md', new TextEncoder().encode('\ufeffbefore'))
    pick(folder('project', [file.entry]))
    renderWorkspace()
    click('Open folder')
    await openFile('a.md')
    edit('a.md', 'new text')
    click('Close a.md')
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('textbox', { name: 'a.md' })).toHaveValue('new text')
    click('Close a.md')
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Discard and close' }))
    await openFile('a.md')
    expect(screen.getByRole('textbox', { name: 'a.md' })).toHaveValue('before')
    edit('a.md', 'saved')
    click('Close a.md')
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Save and close' }))
    await waitFor(() => expect(screen.queryByRole('tab', { name: /a\.md/ })).toBeNull())
    expect(await (await file.handle.getFile()).arrayBuffer()).toEqual(new TextEncoder().encode('\ufeffsaved').buffer)
    expect(file.close).toHaveBeenCalledTimes(1)
  })

  it('rejects external changes, keeps edits in a failed close, and allows explicit reload', async () => {
    const file = disk('a.txt', 'before')
    pick(folder('project', [file.entry]))
    renderWorkspace()
    click('Open folder')
    await openFile('a.txt')
    edit('a.txt', 'mine')
    file.setDisk('theirs')
    click('Close workspace')
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Save and close' }))
    expect(await within(dialog()).findByRole('alert')).toHaveTextContent(/modified externally|changed outside|modified outside|changed externally/i)
    expect(file.write).not.toHaveBeenCalled()
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('textbox', { name: 'a.txt' })).toHaveValue('mine')
    click('Reload file')
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Discard edits and reload' }))
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'a.txt' })).toHaveValue('theirs'))
    expect(button('Save to original file')).toBeDisabled()
  })

  it('keeps edits made during a write and rejects overlapping saves', async () => {
    const file = disk('a.txt', 'before')
    const commit = deferred<void>()
    file.close.mockImplementationOnce(async () => { await commit.promise; file.setDisk('first') })
    pick(folder('project', [file.entry]))
    renderWorkspace()
    click('Open folder')
    await openFile('a.txt')
    edit('a.txt', 'first')
    click('Save to original file')
    expect(button('Save to original file')).toBeDisabled()
    click('Save to original file')
    edit('a.txt', 'second')
    await act(async () => { commit.resolve(); await commit.promise })
    expect(file.write).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('tab', { name: 'a.txt, unsaved' })).toBeVisible()
    click('Save to original file')
    await waitFor(() => expect(screen.getByRole('tab', { name: 'a.txt' })).toBeVisible())
    expect(await (await file.handle.getFile()).text()).toBe('second')
  })

  it('imports directory files without native picker support and downloads dirty files individually', async () => {
    vi.stubGlobal('showDirectoryPicker', undefined)
    const create = downloads()
    const { container } = renderWorkspace()
    const input = container.querySelector('input[webkitdirectory]')!
    Object.defineProperty(input, 'webkitdirectory', { value: true })
    const select = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {})
    click('Open folder')
    expect(select).toHaveBeenCalledOnce()
    fireEvent.change(input, { target: { files: [imported('project/src/a.md', '\ufeffone'), imported('project/b.txt', 'two'), imported('project/node_modules/junk', '')] } })
    fireEvent.click(await tree('src'))
    await openFile('src/a.md')
    edit('src/a.md', 'exported')
    await openFile('b.txt')
    edit('b.txt', 'also export')
    expect(screen.queryByRole('button', { name: 'Save to original file' })).toBeNull()
    expect(screen.queryByRole('treeitem', { name: 'node_modules' })).toBeNull()
    click('Close workspace')
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Download copy · src/a.md' }))
    expect(within(dialog()).queryByRole('button', { name: 'Download copy · src/a.md' })).toBeNull()
    const bytes = await create.mock.calls[0][0].arrayBuffer()
    expect(bytes).toEqual(new TextEncoder().encode('\ufeffexported').buffer)
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Download copy · b.txt' }))
    expect(screen.getByRole('button', { name: 'Open folder' })).toBeVisible()
  })

  it('rejects over-limit files without reading their bytes and rejects invalid text', async () => {
    const tooBig = new File([new Uint8Array(maxWorkspaceFileSize + 1)], 'huge.txt')
    const read = vi.spyOn(tooBig, 'arrayBuffer')
    const huge = disk('huge.txt', '')
    huge.handle.getFile = vi.fn(async () => tooBig)
    const binary = disk('nul.txt', 'partial\0data')
    const invalid = disk('unknown.xyz', new Uint8Array([0xff, 0xfe]))
    pick(folder('project', [{ ...huge.entry, getFile: huge.handle.getFile }, binary.entry, invalid.entry]))
    renderWorkspace()
    click('Open folder')
    fireEvent.click(await tree('huge.txt'))
    expect(await screen.findByRole('alert')).toHaveTextContent('huge.txt (10.0 MB) exceeds the 10 MB editing limit')
    expect(read).not.toHaveBeenCalled()
    fireEvent.click(await tree('nul.txt'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Choose a UTF-8 text file')
    fireEvent.click(await tree('unknown.xyz'))
    expect(await screen.findByRole('alert')).toHaveTextContent('unknown.xyz')
    expect(screen.queryByRole('tab')).toBeNull()
  })

  it('recovers permission, refreshes the tree, and preserves tabs when paths disappear', async () => {
    const files = [disk('a.txt', 'a').entry]
    const requestPermission = vi.fn(async () => 'granted' as const)
    const root = { ...folder('project', files), requestPermission }
    root.values.mockImplementationOnce(async function* () { yield await Promise.reject(new DOMException('denied', 'NotAllowedError')) })
    pick(root)
    renderWorkspace()
    click('Open folder')
    expect(await screen.findByText(/Folder access was denied/)).toBeVisible()
    click('Grant access again')
    await openFile('a.txt')
    edit('a.txt', 'still open')
    files.splice(0, 1, disk('b.txt', 'b').entry)
    click('Refresh file tree')
    await tree('b.txt')
    expect(screen.queryByRole('treeitem', { name: 'a.txt' })).toBeNull()
    expect(screen.getByRole('textbox', { name: 'a.txt' })).toHaveValue('still open')
  })

  it('drops late reads when switching folders and starts a new session after remount', async () => {
    const file = disk('slow.txt', 'slow')
    const getFile = deferred<File>()
    const root = folder('first', [{ ...file.entry, getFile: () => getFile.promise }])
    const other = folder('second', [disk('other.txt', 'fast').entry])
    vi.stubGlobal('showDirectoryPicker', vi.fn().mockResolvedValueOnce(root).mockResolvedValueOnce(other))
    const { unmount } = renderWorkspace()
    click('Open folder')
    fireEvent.click(await tree('slow.txt'))
    click('Change folder')
    await openFile('other.txt')
    await act(async () => { getFile.resolve(new File(['slow'], 'slow.txt')); await getFile.promise })
    expect(screen.queryByRole('tab', { name: 'slow.txt' })).toBeNull()
    edit('other.txt', 'session only')
    unmount()
    renderWorkspace()
    expect(button('Open folder')).toBeVisible()
    expect(screen.queryByRole('tree')).toBeNull()
    expect([...Object.values(localStorage)]).not.toContain(expect.stringContaining('session only'))
  })

  it('points to single-file loading in Notes when both directory APIs are unavailable', () => {
    vi.stubGlobal('showDirectoryPicker', undefined)
    const { container } = renderWorkspace()
    expect(container.querySelector('input[webkitdirectory]')).not.toBeNull()
    click('Open folder')
    expect(screen.getByRole('button', { name: /Dismiss notification: This browser cannot open folders/ })).toBeVisible()
    expect(screen.getByText('You can load individual files in Notes.', { exact: false, selector: '.toast-message' })).toBeVisible()
  })
})
