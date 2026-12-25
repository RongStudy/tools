import { afterEach, describe, expect, it, vi } from 'vitest'
import { memoryLocalFile } from '../test/localFileMock'
import { LocalFileError, localFileErrorMessage, openLocalFile, readLocalTextFile, writeLocalFile } from './localFile'

afterEach(() => vi.unstubAllGlobals())

const open = async (disk: ReturnType<typeof memoryLocalFile>) => {
  vi.stubGlobal('showOpenFilePicker', vi.fn(async () => [disk.handle]))
  return openLocalFile(10 * 1024 * 1024)
}

const openWritable = async (disk: ReturnType<typeof memoryLocalFile>) => {
  const file = await open(disk)
  if (!('handle' in file)) throw new Error('Expected a file with a writeback handle')
  return file
}

describe('localFile', () => {
  it('保留 UTF-8 BOM、中文和换行，未修改时不打开写入流', async () => {
    const disk = memoryLocalFile('bom.txt', '\ufeff原文\r\n')
    const opened = await openWritable(disk)
    expect(opened.content).toBe('原文\r\n')
    await writeLocalFile(opened, opened.content)
    expect(disk.handle.createWritable).not.toHaveBeenCalled()
    const saved = await writeLocalFile(opened, '修改😀\r\n')
    expect([...disk.bytes]).toEqual([...new TextEncoder().encode('\ufeff修改😀\r\n')])
    expect(opened.content).toBe('原文\r\n')
    expect(saved.content).toBe('修改😀\r\n')
    await writeLocalFile(saved, '再改一次\r\n')
    expect(disk.text).toBe('再改一次\r\n')
  })

  it.each([
    ['GBK', [0xd6, 0xd0]],
    ['UTF-16', [0xff, 0xfe, 0x61, 0x00]],
    ['二进制', [0x61, 0x00, 0x62]],
  ])('%s 允许加载但不提供写回句柄', async (_name, bytes) => {
    const disk = memoryLocalFile('unsupported.txt', new Uint8Array(bytes))
    const loaded = await open(disk)
    expect(loaded).toEqual({ name: 'unsupported.txt', content: new TextDecoder().decode(new Uint8Array(bytes)) })
    expect(disk.handle.createWritable).not.toHaveBeenCalled()
    expect([...disk.bytes]).toEqual(bytes)
  })

  it('按字节识别外部改动，包括 BOM 变化，并取消提交', async () => {
    const disk = memoryLocalFile('note.txt', '原文')
    const opened = await openWritable(disk)
    disk.setDisk('\ufeff原文')
    await expect(writeLocalFile(opened, '修改')).rejects.toMatchObject({ code: 'conflict' })
    expect(disk.abort).toHaveBeenCalledOnce()
    expect(disk.close).not.toHaveBeenCalled()
    expect(disk.write).not.toHaveBeenCalled()
    expect([...disk.bytes]).toEqual([...new TextEncoder().encode('\ufeff原文')])
  })

  it('requests an exclusive writer and aborts if the disk changes while staging bytes', async () => {
    const disk = memoryLocalFile('note.txt', 'before')
    const opened = await openWritable(disk)
    disk.write.mockImplementationOnce(async () => { disk.setDisk('remote') })

    await expect(writeLocalFile(opened, 'local')).rejects.toMatchObject({ code: 'conflict' })
    expect(disk.handle.createWritable).toHaveBeenCalledWith(expect.objectContaining({ mode: 'exclusive' }))
    expect(disk.abort).toHaveBeenCalledOnce()
    expect(disk.close).not.toHaveBeenCalled()
    expect(disk.text).toBe('remote')
  })

  it.each(['write', 'close'] as const)('%s 失败时保留磁盘和保存基线，允许重试', async (operation) => {
    const disk = memoryLocalFile('note.txt', '原文')
    const opened = await openWritable(disk)
    disk[operation].mockRejectedValueOnce(new Error('disk failure'))
    await expect(writeLocalFile(opened, '修改')).rejects.toThrow('disk failure')
    expect(disk.text).toBe('原文')
    expect(opened.content).toBe('原文')
    expect(disk.abort).toHaveBeenCalledOnce()
    await writeLocalFile(opened, '重试')
    expect(disk.text).toBe('重试')
  })

  it('在读取正文前拒绝超限的文件，允许恰好等于上限', async () => {
    const limit = 2 * 1024 * 1024
    const file = new File([], 'large.md')
    const bytes = vi.spyOn(file, 'arrayBuffer').mockResolvedValue(new ArrayBuffer(0))
    const text = vi.spyOn(file, 'text').mockResolvedValue('内容')
    const handle = { ...memoryLocalFile(file.name, '').handle, getFile: async () => file }
    vi.stubGlobal('showOpenFilePicker', vi.fn(async () => [handle]))

    Object.defineProperty(file, 'size', { value: limit + 1, configurable: true })
    await expect(openLocalFile(limit)).rejects.toMatchObject({ code: 'size', message: '文件 large.md 超过 2 MB 导入上限' })
    await expect(readLocalTextFile(file, limit)).rejects.toMatchObject({ code: 'size' })
    expect(bytes).not.toHaveBeenCalled()
    expect(text).not.toHaveBeenCalled()

    Object.defineProperty(file, 'size', { value: limit })
    await expect(openLocalFile(limit)).resolves.toMatchObject({ name: 'large.md' })
    await expect(readLocalTextFile(file, limit)).resolves.toBe('内容')
    expect(bytes).toHaveBeenCalledOnce()
    expect(text).toHaveBeenCalledOnce()
  })

  it('明确区分权限、冲突和其他错误', () => {
    expect(localFileErrorMessage(new DOMException('denied', 'NotAllowedError'), 'save')).toContain('未获授权')
    expect(localFileErrorMessage(new LocalFileError('conflict', '冲突提示'), 'save')).toBe('冲突提示')
    expect(localFileErrorMessage(new Error('disk full'), 'save')).toBe('保存原文件失败，请重试')
  })
})
