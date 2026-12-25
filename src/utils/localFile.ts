import { t } from '../i18n'

const MB = 1024 * 1024
export const localTextFileLimits = {
  scratch: 10 * MB,
  diff: 5 * MB,
  markdown: 2 * MB,
} as const

export type LocalFileHandle = {
  getFile: () => Promise<File>
  queryPermission?: (options: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>
  requestPermission?: (options: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>
  createWritable: (options?: FileSystemCreateWritableOptions & { mode?: 'exclusive' }) => Promise<{
    write: (content: Uint8Array<ArrayBuffer>) => Promise<void>
    close: () => Promise<void>
    abort: () => Promise<void>
  }>
}

type FilePickerOptions = {
  types: { accept: Record<string, string[]> }[]
}

type FilePickerWindow = Window & { showOpenFilePicker?: (options?: FilePickerOptions) => Promise<LocalFileHandle[]> }
type FileDropItem = DataTransferItem & { getAsFileSystemHandle?: () => Promise<FileSystemHandle | null> }

export const supportsFileWriteback = () => typeof (window as FilePickerWindow).showOpenFilePicker === 'function'

export class LocalFileError extends Error {
  constructor(public readonly code: 'conflict' | 'size' | 'binary', message: string) {
    super(message)
    this.name = 'LocalFileError'
  }
}

export type LoadedTextFile = {
  name: string
  content: string
}

export const hasUtf8Bom = (bytes: Uint8Array) => bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf

export type OpenLocalFile = LoadedTextFile & {
  handle: LocalFileHandle
  bytes: Uint8Array
  hasBom: boolean
}

function checkLocalTextFileSize(file: File, maxBytes: number) {
  if (file.size > maxBytes) {
    throw new LocalFileError('size', t('文件 {name} 超过 {limit} MB 导入上限', { name: file.name, limit: maxBytes / MB }))
  }
}

export const readLocalTextFile = async (file: File, maxBytes: number) => {
  checkLocalTextFileSize(file, maxBytes)
  return file.text()
}

export const readLocalFile = async (handle: LocalFileHandle, maxBytes: number): Promise<LoadedTextFile | OpenLocalFile> => {
  const file = await handle.getFile()
  checkLocalTextFileSize(file, maxBytes)
  const bytes = new Uint8Array(await file.arrayBuffer())
  let content: string
  try {
    content = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return { name: file.name, content: new TextDecoder().decode(bytes) }
  }
  if (content.includes('\0')) return { name: file.name, content }
  return { handle, name: file.name, content, bytes, hasBom: hasUtf8Bom(bytes) }
}

export const openLocalFile = async (maxBytes: number, options?: FilePickerOptions) => {
  const [handle] = await (window as FilePickerWindow).showOpenFilePicker!(options)
  return readLocalFile(handle, maxBytes)
}

export const getDroppedFileHandle = async (item?: DataTransferItem) => {
  try {
    const handle = await (item as FileDropItem | undefined)?.getAsFileSystemHandle?.()
    if (handle?.kind === 'file' && typeof (handle as FileSystemFileHandle).createWritable === 'function') {
      return handle as FileSystemFileHandle
    }
  } catch {
    // Some browsers expose the dropped file without granting access to its handle.
  }
  return null
}

export const writeLocalFile = async (opened: OpenLocalFile, content: string) => {
  if (opened.content === content) return opened
  const writable = await opened.handle.createWritable({ mode: 'exclusive' }).catch((error: unknown) => {
    if (fileErrorName(error) === 'NoModificationAllowedError') {
      throw new LocalFileError('conflict', t("正在保存文件，请完成后重试"))
    }
    throw error
  })
  const checkBaseline = async () => {
    if (!await fileBytesMatch(await opened.handle.getFile(), opened)) {
      throw new LocalFileError('conflict', t("文件已在外部修改，请重新加载后再保存"))
    }
  }
  try {
    await checkBaseline()
    const bytes = new TextEncoder().encode(`${opened.hasBom ? '\ufeff' : ''}${content}`)
    await writable.write(bytes)
    // Native editors and browsers without exclusive locks can still change the file while we stage it.
    await checkBaseline()
    await writable.close()
    return { ...opened, content, bytes }
  } catch (error) {
    await writable.abort().catch(() => {})
    throw error
  }
}

export const fileErrorName = (error: unknown) => typeof error === 'object' && error !== null && 'name' in error ? error.name : undefined

export const isFilePickerCancelled = (error: unknown) => fileErrorName(error) === 'AbortError'

export type LocalSourceStatus = 'changed' | 'missing' | 'permission' | 'reselect'

export const localSourceStatus = (error: unknown): LocalSourceStatus | undefined => {
  const name = fileErrorName(error)
  if (name === 'NotFoundError') return 'missing'
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'permission'
}

export const localSourceStatusLabel = (status?: LocalSourceStatus) => {
  switch (status) {
    case 'changed': return t('文件已在外部修改')
    case 'missing': return t('文件不存在')
    case 'permission': return t('需要重新授权')
    case 'reselect': return t('需要重新选择文件')
  }
}

export async function fileBytesMatch(file: File, baseline: OpenLocalFile) {
  if (file.size !== baseline.bytes.length) return false
  const bytes = new Uint8Array(await file.arrayBuffer())
  return bytes.length === baseline.bytes.length && bytes.every((byte, index) => byte === baseline.bytes[index])
}

export const localFileErrorMessage = (error: unknown, action: 'load' | 'save') => {
  if (error instanceof LocalFileError) return error.message
  const status = localSourceStatus(error)
  if (status === 'missing') return t('文件不存在')
  if (status === 'permission') {
    return t("文件访问未获授权，请重新选择文件并允许访问")
  }
  return action === 'load' ? t("加载文件失败，请重试") : t("保存原文件失败，请重试")
}
