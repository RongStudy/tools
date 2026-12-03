import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { t, useLocale } from '../i18n'
import { directoryErrorMessage, type DirectoryEntry, type DirectoryWorkspace } from '../utils/localDirectory'

type FileEntry = Extract<DirectoryEntry, { kind: 'file' }>
type Listing = { entries?: DirectoryEntry[]; error?: unknown }
type Row = { entry: DirectoryEntry; parent: string; level: number }
type Props = {
  workspace: DirectoryWorkspace
  activePath?: string
  onOpen: (entry: FileEntry) => void
  onReadError: (error: unknown) => void
  hidden: boolean
  refresh: number
}

export default function DirectoryTree({ workspace, activePath, onOpen, onReadError, hidden, refresh }: Props) {
  useLocale()
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const expandedRef = useRef(expanded)
  const [listings, setListings] = useState(new Map<string, Listing>())
  const requests = useRef(new Map<string, symbol>())
  const root = useRef<HTMLDivElement>(null)
  const [focusedPath, setFocusedPath] = useState('')
  const errorHandler = useRef(onReadError)
  errorHandler.current = onReadError

  const load = useCallback(async function load(path: string, list: DirectoryWorkspace['list'], rescan = false) {
    const request = Symbol()
    const current = requests.current
    current.set(path, request)
    setListings((previous) => new Map(previous).set(path, {}))
    try {
      const entries = await list()
      if (current.get(path) !== request) return
      if (rescan && !path) {
        setListings(new Map([[path, { entries }]]))
      } else {
        setListings((previous) => new Map(previous).set(path, { entries }))
      }
      if (rescan) {
        for (const child of entries) {
          if (child.kind === 'directory' && expandedRef.current.has(child.path)) void load(child.path, child.list, true)
        }
      }
    } catch (error) {
      if (current.get(path) === request) {
        setListings((previous) => new Map(previous).set(path, { error }))
        errorHandler.current(error)
      }
    } finally {
      if (current.get(path) === request) current.delete(path)
    }
  }, [])

  useEffect(() => {
    const current = requests.current
    void load('', workspace.list, true)
    return () => current.clear()
  }, [workspace, refresh, load])

  const rows: Row[] = []
  const visit = (parent: string, level: number) => {
    for (const entry of listings.get(parent)?.entries ?? []) {
      rows.push({ entry, parent, level })
      if (entry.kind === 'directory' && expanded.has(entry.path)) visit(entry.path, level + 1)
    }
  }
  visit('', 1)
  const tabPath = rows.some(({ entry }) => entry.path === focusedPath) ? focusedPath : rows[0]?.entry.path

  function toggle(entry: Extract<DirectoryEntry, { kind: 'directory' }>, open: boolean) {
    const next = new Set(expandedRef.current)
    if (open) {
      next.add(entry.path)
      const listing = listings.get(entry.path)
      if (!listing?.entries && !requests.current.has(entry.path)) void load(entry.path, entry.list)
    } else {
      next.delete(entry.path)
    }
    expandedRef.current = next
    setExpanded(next)
  }

  function focus(path: string | undefined) {
    if (!path) return
    const row = Array.from(root.current?.querySelectorAll<HTMLButtonElement>('[role="treeitem"]') ?? [])
      .find((item) => item.dataset.path === path)
    row?.focus()
  }

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const { entry, parent } = rows[index]
    switch (event.key) {
      case 'ArrowDown': focus(rows[index + 1]?.entry.path); break
      case 'ArrowUp': focus(rows[index - 1]?.entry.path); break
      case 'Home': focus(rows[0]?.entry.path); break
      case 'End': focus(rows.at(-1)?.entry.path); break
      case 'ArrowRight':
        if (entry.kind === 'directory') {
          if (expanded.has(entry.path)) {
            if (rows[index + 1]?.parent === entry.path) focus(rows[index + 1].entry.path)
          } else toggle(entry, true)
        }
        break
      case 'ArrowLeft':
        if (entry.kind === 'directory' && expanded.has(entry.path)) toggle(entry, false)
        else focus(parent)
        break
      default: return
    }
    event.preventDefault()
  }

  const rootListing = listings.get('')
  const status = (listing?: Listing) => (
    listing?.error ? directoryErrorMessage(listing.error, 'load')
      : !listing?.entries ? t('正在读取目录…')
        : listing.entries.length === 0 ? t('没有可显示的文件') : ''
  )

  return (
    <div className="folder-tree-scroll" hidden={hidden}>
      <div ref={root} role="tree" aria-label={t('文件树')} aria-busy={!rootListing?.entries && !rootListing?.error}
        aria-describedby={rootListing?.entries?.length ? undefined : 'folder-tree-tree-status'}>
        {rows.map(({ entry, level }, index) => {
          const directory = entry.kind === 'directory'
          const open = directory && expanded.has(entry.path)
          const hint = open ? status(listings.get(entry.path)) : ''
          return (
            <div key={entry.path} role="presentation">
              <button type="button" role="treeitem" className="folder-tree-row" data-path={entry.path} title={entry.path}
                aria-label={entry.path} aria-level={level} aria-expanded={directory ? open : undefined}
                aria-selected={directory ? undefined : activePath === entry.path} tabIndex={tabPath === entry.path ? 0 : -1}
                aria-describedby={hint ? `folder-tree-node-${index}` : undefined}
                style={{ paddingInlineStart: `${8 + Math.min(level - 1, 12) * 12}px` }}
                onFocus={() => setFocusedPath(entry.path)}
                onKeyDown={(event) => navigate(event, index)}
                onClick={() => entry.kind === 'directory' ? toggle(entry, !open) : onOpen(entry)}>
                <span className="folder-tree-glyph" aria-hidden="true">{directory ? open ? '▾' : '▸' : '·'}</span>
                <span className="folder-tree-name">{entry.name}</span>
              </button>
              {hint && <div className="folder-tree-hint" id={`folder-tree-node-${index}`} role="status">{hint}</div>}
            </div>
          )
        })}
      </div>
      {status(rootListing) && <div id="folder-tree-tree-status" className="folder-tree-hint" role="status">{status(rootListing)}</div>}
    </div>
  )
}
