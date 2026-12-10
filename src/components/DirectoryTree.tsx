import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { t, useLocale } from '../i18n'
import { directoryErrorMessage, type DirectoryEntry, type DirectoryWorkspace } from '../utils/localDirectory'

type FileEntry = Extract<DirectoryEntry, { kind: 'file' }>
type Listing = { entries?: DirectoryEntry[]; error?: unknown }
type Row = {
  entry: DirectoryEntry
  parent: string
  level: number
  position: number
  siblings: number
  start: number
  end: number
  hasHint: boolean
}
type Props = {
  workspace: DirectoryWorkspace
  activePath?: string
  onOpen: (entry: FileEntry) => void
  onReadError: (error: unknown) => void
  hidden: boolean
  refresh: number
}

const coarsePointer = '(pointer: coarse)'
const scrollPadding = 8
const overscan = 6

function firstRowEndingAfter(rows: Row[], offset: number) {
  let start = 0
  let end = rows.length
  while (start < end) {
    const middle = Math.floor((start + end) / 2)
    if (rows[middle].end <= offset) start = middle + 1
    else end = middle
  }
  return start
}

export default function DirectoryTree({ workspace, activePath, onOpen, onReadError, hidden, refresh }: Props) {
  useLocale()
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const expandedRef = useRef(expanded)
  const [listings, setListings] = useState(new Map<string, Listing>())
  const requests = useRef(new Map<string, symbol>())
  const scroll = useRef<HTMLDivElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const [focusedPath, setFocusedPath] = useState('')
  const focusRequest = useRef<string>(undefined)
  const refreshFocus = useRef<string>(undefined)
  const [viewport, setViewport] = useState({ top: 0, height: 600, rowHeight: 30 })
  const errorHandler = useRef(onReadError)
  errorHandler.current = onReadError

  const rememberTreeFocus = useCallback(() => {
    const focused = document.activeElement
    if (focused instanceof HTMLButtonElement && root.current?.contains(focused)) {
      refreshFocus.current = focused.dataset.path
    }
  }, [])

  const load = useCallback(async function load(path: string, list: DirectoryWorkspace['list'], rescan = false) {
    const request = Symbol()
    const current = requests.current
    current.set(path, request)
    if (!rescan) setListings((previous) => new Map(previous).set(path, {}))
    try {
      const entries = await list()
      if (current.get(path) !== request) return
      if (rescan) {
        rememberTreeFocus()
        const directories = entries.filter((child): child is Extract<DirectoryEntry, { kind: 'directory' }> =>
          child.kind === 'directory' && expandedRef.current.has(child.path))
        const retained = new Set(directories.map((child) => child.path))
        const prefix = path ? path + '/' : ''
        const shouldDrop = (key: string) => key.startsWith(prefix) && key !== path
          && !retained.has(prefix + key.slice(prefix.length).split('/')[0])
        for (const key of current.keys()) {
          if (shouldDrop(key)) current.delete(key)
        }
        setListings((previous) => {
          const next = new Map(previous)
          for (const key of next.keys()) {
            if (shouldDrop(key)) next.delete(key)
          }
          next.set(path, { entries })
          return next
        })
        for (const directory of directories) void load(directory.path, directory.list, true)
      } else {
        setListings((previous) => new Map(previous).set(path, { entries }))
      }
    } catch (error) {
      if (current.get(path) === request) {
        rememberTreeFocus()
        setListings((previous) => new Map(previous).set(path, { error }))
        errorHandler.current(error)
      }
    } finally {
      if (current.get(path) === request) current.delete(path)
    }
  }, [rememberTreeFocus])

  useEffect(() => {
    const current = requests.current
    void load('', workspace.list, true)
    return () => current.clear()
  }, [workspace, refresh, load])

  const { rows, byPath, total } = useMemo(() => {
    const rows: Row[] = []
    const byPath = new Map<string, number>()
    let total = 0
    const visit = (parent: string, level: number) => {
      const entries = listings.get(parent)?.entries ?? []
      entries.forEach((entry, index) => {
        const open = entry.kind === 'directory' && expanded.has(entry.path)
        const hasHint = open && !listings.get(entry.path)?.entries?.length
        const start = total
        // A status message gets room to wrap without changing row offsets on resize.
        total += hasHint ? 3 : 1
        byPath.set(entry.path, rows.length)
        rows.push({ entry, parent, level, position: index + 1, siblings: entries.length, start, end: total, hasHint })
        if (open) visit(entry.path, level + 1)
      })
    }
    visit('', 1)
    return { rows, byPath, total }
  }, [expanded, listings])

  useLayoutEffect(() => {
    const element = scroll.current!
    const media = window.matchMedia?.(coarsePointer)
    function measure() {
      const height = element.clientHeight - scrollPadding
      const top = element.scrollTop
      const rowHeight = media?.matches ? 44 : 30
      setViewport((previous) => {
        const visibleHeight = height > 0 ? height : previous.height
        return previous.top === top && previous.height === visibleHeight && previous.rowHeight === rowHeight
          ? previous : { top, height: visibleHeight, rowHeight }
      })
    }
    measure()
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure)
    observer?.observe(element)
    media?.addEventListener('change', measure)
    return () => { observer?.disconnect(); media?.removeEventListener('change', measure) }
  }, [])

  useLayoutEffect(() => {
    const path = focusRequest.current
    if (!path) return
    focusRequest.current = undefined
    const row = root.current?.querySelector<HTMLButtonElement>('[tabindex="0"]')
    if (row?.dataset.path === path) row.focus({ preventScroll: true })
  })

  const { height, rowHeight } = viewport
  const top = Math.min(viewport.top, Math.max(0, total * rowHeight - height)) / rowHeight
  const first = firstRowEndingAfter(rows, Math.max(0, top - overscan))
  const last = firstRowEndingAfter(rows, top + height / rowHeight + overscan)
  const focusedIndex = byPath.get(focusedPath)
  const tabIndex = focusedIndex ?? firstRowEndingAfter(rows, top)
  const visibleRows = rows.slice(first, last + 1)
  // Keep the roving tab stop mounted even when a mouse or touch scroll moves it offscreen.
  if (focusedIndex !== undefined && focusedIndex < first) visibleRows.unshift(rows[focusedIndex])
  if (focusedIndex !== undefined && focusedIndex > last) visibleRows.push(rows[focusedIndex])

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

  const focus = useCallback((index: number | undefined) => {
    const row = index === undefined ? undefined : rows[index]
    const element = scroll.current
    if (!row || !element) return
    const rowTop = row.start * rowHeight
    const rowBottom = rowTop + rowHeight
    if (rowTop < element.scrollTop) element.scrollTop = rowTop
    else if (rowBottom > element.scrollTop + height) element.scrollTop = rowBottom - height
    focusRequest.current = row.entry.path
    setFocusedPath(row.entry.path)
    setViewport((previous) => ({ ...previous, top: element.scrollTop }))
  }, [rows, rowHeight, height])

  useLayoutEffect(() => {
    const lost = refreshFocus.current
    refreshFocus.current = undefined
    if (!lost || document.activeElement !== document.body || hidden) return
    if (!rows.length) {
      scroll.current?.focus({ preventScroll: true })
      return
    }
    let nearest = lost
    while (nearest && !byPath.has(nearest)) {
      nearest = nearest.slice(0, Math.max(0, nearest.lastIndexOf('/')))
    }
    focus(byPath.get(nearest) ?? tabIndex)
  }, [byPath, focus, hidden, rows.length, tabIndex])

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const { entry, parent } = rows[index]
    switch (event.key) {
      case 'ArrowDown': focus(index + 1); break
      case 'ArrowUp': focus(index - 1); break
      case 'Home': focus(0); break
      case 'End': focus(rows.length - 1); break
      case 'ArrowRight':
        if (entry.kind === 'directory') {
          if (expanded.has(entry.path)) {
            if (rows[index + 1]?.parent === entry.path) focus(index + 1)
          } else toggle(entry, true)
        }
        break
      case 'ArrowLeft':
        if (entry.kind === 'directory' && expanded.has(entry.path)) toggle(entry, false)
        else focus(byPath.get(parent))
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
    <div ref={scroll} className="folder-tree-scroll" tabIndex={-1} hidden={hidden} onScroll={(event) => {
      const top = event.currentTarget.scrollTop
      setViewport((previous) => previous.top === top ? previous : { ...previous, top })
    }}>
      {rows.length > 0 && <div ref={root} className="folder-tree-items" role="tree" aria-label={t('文件树')}
        style={{ height: total * rowHeight }}>
        {visibleRows.map(({ entry, level, position, siblings, start, hasHint }) => {
          const index = byPath.get(entry.path)!
          const directory = entry.kind === 'directory'
          const open = directory && expanded.has(entry.path)
          const hint = hasHint ? status(listings.get(entry.path)) : ''
          return (
            <div key={entry.path} className="folder-tree-item" role="presentation" style={{ top: start * rowHeight }}>
              <button type="button" role="treeitem" className="folder-tree-row" data-path={entry.path} title={entry.path}
                aria-label={entry.path} aria-level={level} aria-posinset={position} aria-setsize={siblings}
                aria-expanded={directory ? open : undefined}
                aria-selected={directory ? undefined : activePath === entry.path} tabIndex={tabIndex === index ? 0 : -1}
                aria-describedby={hint ? `folder-tree-node-${index}` : undefined}
                style={{ height: rowHeight, paddingInlineStart: `${8 + Math.min(level - 1, 12) * 12}px` }}
                onFocus={() => setFocusedPath(entry.path)}
                onKeyDown={(event) => navigate(event, index)}
                onClick={(event) => {
                  event.currentTarget.focus({ preventScroll: true })
                  if (entry.kind === 'directory') toggle(entry, !open)
                  else onOpen(entry)
                }}>
                <span className="folder-tree-glyph" aria-hidden="true">{directory ? open ? '▾' : '▸' : '·'}</span>
                <span className="folder-tree-name">{entry.name}</span>
              </button>
              {hint && <div className="folder-tree-hint folder-tree-item-hint" style={{ maxHeight: rowHeight * 2 }}
                id={`folder-tree-node-${index}`} role="status" title={hint}>{hint}</div>}
            </div>
          )
        })}
      </div>}
      {!rows.length && <div className="folder-tree-hint" role="status">{status(rootListing)}</div>}
    </div>
  )
}
