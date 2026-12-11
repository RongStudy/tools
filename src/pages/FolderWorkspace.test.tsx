import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../components/Toast'
import { setLocale } from '../i18n'
import { deferred, memoryLocalFile } from '../test/localFileMock'
import { maxWorkspaceFileSize, type DirectoryHandle } from '../utils/localDirectory'
import { MemoryRouter } from 'react-router'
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
    const getFile = vi.fn(async () => new File(['last file'], 'file-4999.txt'))
    const children = Array.from({ length: 5000 }, (_, index) => ({
      kind: 'file' as const,
      name: `file-${String(index).padStart(4, '0')}.txt`,
      getFile,
      createWritable: memoryLocalFile('file.txt', '').handle.createWritable,
    }))
    pick(folder('project', children))
    renderWorkspace()
    click('Open folder')
    const first = await tree('file-0000.txt')
    expect(first).toHaveAttribute('aria-setsize', '5000')
    expect(screen.getAllByRole('treeitem').length).toBeLessThan(50)
    expect(screen.queryByRole('treeitem', { name: 'file-4999.txt' })).toBeNull()
    act(() => first.focus())

    fireEvent.keyDown(first, { key: 'End' })
    const last = await tree('file-4999.txt')
    expect(last).toHaveFocus()
    expect(last).toHaveAttribute('aria-posinset', '5000')
    expect(getFile).not.toHaveBeenCalled()
    const scroll = last.closest('.folder-tree-scroll')!
    fireEvent.scroll(scroll, { target: { scrollTop: 6000 } })
    expect(last).toHaveFocus()
    expect(await tree('file-0200.txt')).toBeInTheDocument()
    expect(screen.getAllByRole('treeitem').length).toBeLessThan(50)
    fireEvent.click(last)
    expect(await screen.findByRole('textbox', { name: 'file-4999.txt' })).toHaveValue('last file')
    fireEvent.keyDown(last, { key: 'Home' })
    expect(await tree('file-0000.txt')).toHaveFocus()
  })

  it('keeps nested paths and keyboard focus through a refresh, then focuses a surviving parent', async () => {
    const children = [disk('old.txt', 'old').entry]
    const deep = folder('deep', children)
    const inner = folder('inner', [deep])
    const outer = folder('outer', [inner])
    pick(folder('project', [outer]))
    renderWorkspace()
    click('Open folder')
    for (const path of ['outer', 'outer/inner', 'outer/inner/deep']) {
      const row = await tree(path)
      fireEvent.keyDown(row, { key: 'ArrowRight' })
    }
    const old = await tree('outer/inner/deep/old.txt')
    expect(old).toHaveAttribute('aria-level', '4')
    expect(old.style.paddingInlineStart).toBe('44px')
    await act(async () => { old.focus() })

    click('Refresh file tree')
    await waitFor(() => expect(deep.values).toHaveBeenCalledTimes(2))
    expect(old).toHaveFocus()

    children.splice(0, 1, disk('new.txt', 'new').entry)
    click('Refresh file tree')
    await tree('outer/inner/deep/new.txt')
    expect(screen.queryByRole('treeitem', { name: 'outer/inner/deep/old.txt' })).toBeNull()
    const parent = await tree('outer/inner/deep')
    expect(parent).toHaveAttribute('aria-expanded', 'true')
    expect(parent).toHaveFocus()
    fireEvent.keyDown(parent, { key: 'ArrowRight' })
    expect(await tree('outer/inner/deep/new.txt')).toHaveFocus()
  })

  it('ignores older listings during refresh and keeps rapid expansion and collapse consistent', async () => {
    const firstList = deferred<void>()
    const slow = folder('slow', [disk('fresh.txt', 'fresh').entry])
    slow.values.mockImplementationOnce(async function* () {
      await firstList.promise
      yield disk('stale.txt', 'stale').entry
    })
    pick(folder('project', [slow]))
    renderWorkspace()
    click('Open folder')
    const row = await tree('slow')
    fireEvent.click(row)
    fireEvent.click(row)
    fireEvent.click(row)
    expect(slow.values).toHaveBeenCalledOnce()
    expect(row).toHaveAttribute('aria-expanded', 'true')

    click('Refresh file tree')
    await tree('slow/fresh.txt')
    await act(async () => { firstList.resolve(); await firstList.promise })
    expect(screen.queryByRole('treeitem', { name: 'slow/stale.txt' })).toBeNull()
    fireEvent.click(row)
    expect(screen.queryByRole('treeitem', { name: 'slow/fresh.txt' })).toBeNull()
    fireEvent.click(row)
    expect(await tree('slow/fresh.txt')).toBeVisible()
    expect(slow.values).toHaveBeenCalledTimes(2)
  })

  it('does not apply a directory scan from a replaced workspace', async () => {
    const scan = deferred<void>()
    const slow = folder('slow', [])
    slow.values.mockImplementationOnce(async function* () {
      await scan.promise
      yield disk('stale.txt', 'stale').entry
    })
    vi.stubGlobal('showDirectoryPicker', vi.fn()
      .mockResolvedValueOnce(folder('first', [slow]))
      .mockResolvedValueOnce(folder('second', [disk('new.txt', 'new').entry])))
    renderWorkspace()
    click('Open folder')
    fireEvent.click(await tree('slow'))
    click('Change folder')
    expect(await tree('new.txt')).toBeVisible()
    await act(async () => { scan.resolve(); await scan.promise })
    expect(screen.getAllByRole('treeitem').map((row) => row.getAttribute('aria-label'))).toEqual(['new.txt'])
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

  it('closes a dirty background tab without changing the active file', async () => {
    const first = disk('a.txt', 'first')
    pick(folder('project', [first.entry, disk('b.txt', 'second').entry, disk('c.txt', 'third').entry]))
    renderWorkspace()
    click('Open folder')
    await openFile('a.txt')
    edit('a.txt', 'changed')
    await openFile('b.txt')
    await openFile('c.txt')
    click('Close b.txt')
    expect(screen.queryByRole('tab', { name: 'b.txt' })).toBeNull()
    click('Close a.txt')
    expect(within(dialog()).getByText('a.txt')).toBeVisible()
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Save and close' }))
    await waitFor(() => expect(screen.queryByRole('tab', { name: /a\.txt/ })).toBeNull())
    expect(screen.getByRole('tab', { name: 'c.txt', selected: true })).toBeVisible()
    expect(await (await first.handle.getFile()).text()).toBe('changed')
  })

  it('previews edited Markdown and restores the source editor with its draft', async () => {
    pick(folder('project', [disk('README.MD', '# Disk text').entry, disk('b.txt', 'second').entry]))
    renderWorkspace()
    click('Open folder')
    await openFile('README.MD')
    const draft = '# Edited title\n\n| A | B |\n| - | - |\n| 1 | 2 |'
    edit('README.MD', draft)
    click('Preview')
    const preview = screen.getByRole('region', { name: 'Markdown preview' })
    expect(await within(preview).findByRole('heading', { name: 'Edited title' })).toBeVisible()
    expect(within(preview).getByRole('table')).toBeVisible()
    expect(screen.queryByRole('textbox', { name: 'README.MD' })).toBeNull()
    await openFile('b.txt')
    expect(screen.queryByRole('button', { name: 'Preview' })).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: 'README.MD, unsaved' }))
    expect(await screen.findByRole('heading', { name: 'Edited title' })).toBeVisible()
    click('Source')
    expect(screen.getByRole('textbox', { name: 'README.MD' })).toHaveValue(draft)
  })

  it('opens encoded relative Markdown links and focuses their anchors without navigating away', async () => {
    const contents = '# Start\n\n[Section](#start)\n\n[Guide](../docs/User%20Guide.md#配置-说明-3)'
    const guide = disk('User Guide.md', '# 配置 说明\n\n# 配置 说明-1\n\n# 配置 说明\n\n## 配置 说明')
    const docs = folder('docs', [guide.entry])
    pick(folder('project', [folder('src', [disk('README.md', contents).entry]), docs]))
    renderWorkspace()
    click('Open folder')
    fireEvent.click(await tree('src'))
    await openFile('src/README.md')
    edit('src/README.md', `${contents}\n\nLocal draft`)
    click('Preview')

    expect(fireEvent.click(await screen.findByRole('link', { name: 'Section' }))).toBe(false)
    expect(screen.getByRole('heading', { name: 'Start' })).toHaveFocus()
    expect(fireEvent.click(screen.getByRole('link', { name: 'Guide' }))).toBe(false)
    const section = await screen.findByRole('heading', { level: 2, name: '配置 说明' })
    await waitFor(() => expect(section).toHaveFocus())
    expect(screen.getByRole('tab', { name: 'docs/User Guide.md', selected: true })).toBeVisible()
    expect(docs.values).toHaveBeenCalledOnce()

    fireEvent.click(screen.getByRole('tab', { name: 'src/README.md, unsaved' }))
    expect(await screen.findByText('Local draft')).toBeVisible()
  })

  it('reports unavailable workspace links and still opens files from an imported snapshot', async () => {
    vi.stubGlobal('showDirectoryPicker', undefined)
    renderWorkspace()
    fireEvent.change(screen.getByLabelText('Choose local folder'), { target: { files: [
      imported('project/README.md', '[Missing](missing.md)\n\n[Outside](../outside.md)\n\n[Notes](docs/notes.txt)'),
      imported('project/docs/notes.txt', 'Local notes'),
    ] } })
    await openFile('README.md')
    click('Preview')
    expect(fireEvent.click(await screen.findByRole('link', { name: 'Missing' }))).toBe(false)
    expect(await screen.findByRole('button', { name: 'Dismiss notification: Cannot open workspace link: missing.md' })).toBeVisible()
    expect(fireEvent.click(screen.getByRole('link', { name: 'Outside' }))).toBe(false)
    expect(await screen.findByRole('button', { name: 'Dismiss notification: Cannot open workspace link: ../outside.md' })).toBeVisible()
    expect(fireEvent.click(screen.getByRole('link', { name: 'Notes' }))).toBe(false)
    expect(await screen.findByRole('textbox', { name: 'docs/notes.txt' })).toHaveValue('Local notes')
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

  it('reimports snapshots from tab actions and restores paths without saving file bodies', async () => {
    vi.stubGlobal('showDirectoryPicker', undefined)
    renderWorkspace()
    const input = screen.getByLabelText('Choose local folder')
    fireEvent.change(input, { target: { files: [imported('project/a.txt', 'first'), imported('project/b.txt', 'second')] } })
    await openFile('a.txt')
    await openFile('b.txt')
    const saved = localStorage.getItem('dev-tools:folder-workspace:tabs')!
    expect(saved).toContain('a.txt')
    expect(saved).not.toContain('first')
    click('Import folder again · b.txt')
    fireEvent.change(input, { target: { files: [imported('project/a.txt', 'updated')] } })
    await screen.findByRole('tab', { name: 'b.txt' })
    expect(await screen.findByText('File is absent from the imported folder snapshot', { selector: '.document-tab-file-status' })).toBeVisible()
    fireEvent.click(screen.getByRole('tab', { name: 'a.txt' }))
    expect(screen.getByRole('textbox', { name: 'a.txt' })).toHaveValue('updated')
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
