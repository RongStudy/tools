import type { LocalFileHandle } from './localFile'
import type { DirectoryHandle } from './localDirectory'
import { getDraftRetentionDays } from './expiringStorage'

type Handle = LocalFileHandle | DirectoryHandle

async function accessHandleStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  if (!globalThis.indexedDB) return
  let database: IDBDatabase | undefined
  try {
    database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('dev-tools:local-file-handles', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('handles')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const connection = database
    return await new Promise<T>((resolve, reject) => {
      const transaction = connection.transaction('handles', mode)
      const request = run(transaction.objectStore('handles'))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onabort = () => reject(transaction.error)
    })
  } catch {
    // Storage and structured cloning of file handles are optional browser capabilities.
    return undefined
  } finally {
    database?.close()
  }
}

type StoredHandle<T extends Handle> = { handle: T; expiresAt: number }

export const readLocalHandle = async <T extends Handle>(key: string) => {
  const saved = await accessHandleStore<StoredHandle<T>>('readonly', (store) => store.get(key))
  if (!saved?.handle || saved.expiresAt <= Date.now()) {
    if (saved) void forgetLocalHandle(key)
    return undefined
  }
  return saved.handle
}
export const storeLocalHandle = (key: string, handle: Handle) => accessHandleStore('readwrite', (store) => {
  const cursor = store.openCursor()
  cursor.onsuccess = () => {
    const current = cursor.result
    if (!current) return
    const value = current.value as Partial<StoredHandle<Handle>>
    if (!value.handle || typeof value.expiresAt !== 'number' || value.expiresAt <= Date.now()) current.delete()
    current.continue()
  }
  return store.put({ handle, expiresAt: Date.now() + getDraftRetentionDays() * 24 * 60 * 60 * 1000 }, key)
})
export const forgetLocalHandle = (key: string) => accessHandleStore('readwrite', (store) => store.delete(key))
