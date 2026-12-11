import { t } from '../i18n'
import { fileErrorName, hasUtf8Bom, LocalFileError, type LocalFileHandle, type OpenLocalFile } from './localFile'
import { formatByteSize } from './textMetrics'

type DirectoryOptions = { mode: 'readwrite' }
export type DirectoryHandle = {
  name: string
  kind: 'directory'
  isSameEntry?: (other: DirectoryHandle) => Promise<boolean>
  values: () => AsyncIterableIterator<DirectoryHandle | (LocalFileHandle & { name: string; kind: 'file' })>
  queryPermission?: (options: DirectoryOptions) => Promise<PermissionState>
  requestPermission?: (options: DirectoryOptions) => Promise<PermissionState>
}
type DirectoryPickerWindow = Window & {
  showDirectoryPicker?: (options: DirectoryOptions) => Promise<DirectoryHandle>
}

export type DirectoryEntry = { name: string; path: string } & (
  | { kind: 'directory'; list: () => Promise<DirectoryEntry[]> }
  | { kind: 'file'; getFile: () => Promise<File>; handle?: LocalFileHandle }
)
export type DirectoryWorkspace = {
  name: string
  list: () => Promise<DirectoryEntry[]>
  handle?: DirectoryHandle
}
export type WorkspaceText = { content: string; hasBom: boolean; disk?: OpenLocalFile }

const ignoredNames = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'coverage', '.DS_Store', '.idea', '.vscode'])
const binaryExtension = /\.(?:avif|bmp|class|docx?|eot|exe|gif|gz|ico|jar|jpeg|jpg|mov|mp[34]|otf|pdf|png|rar|so|sqlite3?|tar|ttf|wasm|web[mp]|woff2?|xlsx?|zip)$/i
const nonTextControls = /[^\P{Cc}\t\n\r\f]/u
export const maxWorkspaceFileSize = 10 * 1024 * 1024

const sortEntries = (entries: DirectoryEntry[]) => entries.sort((first, second) => (
  first.kind === second.kind ? first.name.localeCompare(second.name) : first.kind === 'directory' ? -1 : 1
))

export const canPickDirectory = () => window.isSecureContext !== false && typeof (window as DirectoryPickerWindow).showDirectoryPicker === 'function'

export async function pickDirectory(): Promise<DirectoryWorkspace> {
  const handle = await (window as DirectoryPickerWindow).showDirectoryPicker!({ mode: 'readwrite' })
  return workspaceFromHandle(handle)
}

export function workspaceFromHandle(handle: DirectoryHandle): DirectoryWorkspace {
  return { name: handle.name, handle, list: () => listDirectory(handle, '') }
}

async function listDirectory(handle: DirectoryHandle, parent: string) {
  const entries: DirectoryEntry[] = []
  for await (const child of handle.values()) {
    if (ignoredNames.has(child.name)) continue
    const path = parent ? `${parent}/${child.name}` : child.name
    entries.push(child.kind === 'directory'
      ? { kind: 'directory', name: child.name, path, list: () => listDirectory(child, path) }
      : { kind: 'file', name: child.name, path, handle: child, getFile: () => child.getFile() })
  }
  return sortEntries(entries)
}

export function importDirectory(files: Iterable<File>): DirectoryWorkspace | undefined {
  const index = new Map<string, Map<string, DirectoryEntry>>([['', new Map()]])
  let name: string | undefined
  for (const file of files) {
    const [root, ...parts] = file.webkitRelativePath.split('/')
    if (!root || !parts.length || parts.some((part) => !part || part === '.' || part === '..')) continue
    name ??= root
    if (root !== name || parts.some((part) => ignoredNames.has(part))) continue
    let parent = ''
    parts.forEach((part, position) => {
      const path = parent ? `${parent}/${part}` : part
      const children = index.get(parent)!
      if (position === parts.length - 1) {
        children.set(part, { kind: 'file', name: part, path, getFile: async () => file })
      } else if (!index.has(path)) {
        index.set(path, new Map())
        children.set(part, { kind: 'directory', name: part, path, list: async () => sortEntries([...index.get(path)!.values()]) })
      }
      parent = path
    })
  }
  if (name) return { name, list: async () => sortEntries([...index.get('')!.values()]) }
}

export async function findWorkspaceFile(workspace: DirectoryWorkspace, path: string) {
  let directory: Pick<DirectoryWorkspace, 'list'> = workspace
  for (const name of path.split('/')) {
    const entry = (await directory.list()).find((child) => child.name === name)
    if (!entry) return
    if (entry.path === path) return entry.kind === 'file' ? entry : undefined
    if (entry.kind === 'file') return
    directory = entry
  }
}

export function checkWorkspaceFileSize(name: string, size: number) {
  if (size > maxWorkspaceFileSize) {
    throw new LocalFileError('size', t('文件 {name}（{size}）超过 10 MB 编辑上限', { name, size: formatByteSize(size) }))
  }
}

export async function readWorkspaceFile(entry: Extract<DirectoryEntry, { kind: 'file' }>): Promise<WorkspaceText> {
  const file = await entry.getFile()
  checkWorkspaceFileSize(entry.name, file.size)
  const binaryError = () => new LocalFileError('binary', t('无法打开 {name}。请选择 UTF-8 文本文件。', { name: entry.name }))
  if (binaryExtension.test(entry.name) || /^(?:image\/(?!svg\+xml)|audio\/|video\/)/.test(file.type)) throw binaryError()
  const bytes = new Uint8Array(await file.arrayBuffer())
  let content: string
  try {
    content = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw binaryError()
  }
  if (nonTextControls.test(content)) throw binaryError()
  const hasBom = hasUtf8Bom(bytes)
  return {
    content,
    hasBom,
    disk: entry.handle ? { name: entry.name, handle: entry.handle, content, bytes, hasBom } : undefined,
  }
}

export function isDirectoryPermissionError(error: unknown) {
  return ['NotAllowedError', 'SecurityError'].includes(String(fileErrorName(error)))
}

export function directoryErrorMessage(error: unknown, action: 'load' | 'save') {
  if (error instanceof LocalFileError) return error.message
  if (isDirectoryPermissionError(error)) return t('目录访问未获授权，请重新授权或打开文件夹')
  if (fileErrorName(error) === 'NotFoundError') return t('文件或文件夹已移动或删除，请刷新文件树')
  return action === 'load' ? t('读取目录或文件失败，请重试') : t('保存原文件失败，请重试')
}
