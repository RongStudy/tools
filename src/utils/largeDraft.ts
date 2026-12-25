import { getDraftSettings, getLocalStorage, isExpiredSnapshot, type SnapshotVersion } from './expiringStorage'

// Keep references separate so older versions cannot migrate them as ordinary documents.
export const largeDraftKey = (key: string) => key + ':indexedDB'
// A superseded reference must never be restored, even if the small draft expires
// before the background delete commits. Retain a retry signal across reloads.
// Its removal is housekeeping, like removing an expired snapshot.
const RETIRED = '{"expiresAt":0}'
export function activeLargeDraftReference(key: string) {
  const raw = window.localStorage.getItem(largeDraftKey(key))
  return raw === RETIRED ? null : raw
}

export type LargeDraft = SnapshotVersion & { id: string }

async function transaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('dev-tools:large-drafts', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('drafts').createIndex('expiresAt', 'expiresAt')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => {
      request.onsuccess = () => request.result.close()
      reject(new Error('Draft database blocked'))
    }
  })
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('drafts', mode)
      const store = tx.objectStore('drafts')
      if (mode === 'readwrite') {
        // Sweep abandoned writes without reading their large values.
        const expired = store.index('expiresAt').openKeyCursor(IDBKeyRange.upperBound(Date.now()))
        expired.onsuccess = () => {
          const cursor = expired.result
          if (!cursor) return
          store.delete(cursor.primaryKey)
          cursor.continue()
        }
      }
      const result = run(store)
      tx.oncomplete = () => resolve(result.result)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

function deleteRecord(key: string, id: string) {
  return transaction('readwrite', (store) => store.delete([key, id]))
}

function discard(key: string, id: string) {
  // Explicit clearing and the expiry sweep also remove abandoned versions.
  void deleteRecord(key, id).catch(() => {})
}

export function parseLargeDraftReference(serialized: string): LargeDraft | null {
  try {
    const { id, expiresAt } = JSON.parse(serialized)
    if (typeof id === 'string' && typeof expiresAt === 'number' && Number.isFinite(expiresAt)) {
      return { id, expiresAt, serialized }
    }
  } catch {
    // A malformed reference can still be explicitly cleared.
  }
  return null
}

export function largeDraftReference(key: string): LargeDraft | null {
  const serialized = activeLargeDraftReference(key)
  if (serialized === null) return null
  const reference = parseLargeDraftReference(serialized)
  if (!reference) throw new Error('Invalid draft reference')
  return reference
}

/** Expired and superseded versions no longer need a readable reference. */
export function retireLargeDraft(key: string, expected?: string) {
  const storage = window.localStorage
  const name = largeDraftKey(key)
  const serialized = storage.getItem(name)
  if (serialized === null || (expected !== undefined && serialized !== expected)) return
  if (expected !== undefined) {
    storage.removeItem(name)
    const reference = parseLargeDraftReference(serialized)
    if (reference) discard(key, reference.id)
    return
  }
  storage.setItem(name, RETIRED)
  void clearLargeDraft(key, RETIRED)?.catch(() => {
    // Keep RETIRED so the next save or explicit clear retries cleanup.
  })
}

/**
 * Clear every version of this tool, including bodies left by interrupted cleanup.
 * Keep the visible draft until commit so an aborted delete can be retried.
 */
export function clearLargeDraft(key: string, serialized: string | null) {
  const storage = window.localStorage
  const name = largeDraftKey(key)
  const removeReference = () => {
    if (serialized !== null && storage.getItem(name) === serialized) storage.removeItem(name)
  }
  if (typeof globalThis.indexedDB?.open !== 'function') {
    if (serialized === RETIRED || (serialized && parseLargeDraftReference(serialized))) {
      return Promise.reject(new Error('Draft storage unavailable'))
    }
    return removeReference()
  }
  return transaction('readwrite', (store) => {
    // IDs are strings. The nested array sorts after all strings for this key.
    const deletion = store.delete(IDBKeyRange.bound([key], [key, []]))
    deletion.addEventListener('success', () => {
      // A different reference may have been published while this request waited.
      const current = storage.getItem(name)
      if (current !== serialized && current !== null) store.transaction.abort()
    })
    return deletion
  }).then(removeReference)
}

export function isCurrentLargeDraft(key: string, reference: LargeDraft) {
  try {
    const storage = getLocalStorage()
    return storage && !storage.getItem(key) && storage.getItem(largeDraftKey(key)) === reference.serialized
  } catch {
    return false
  }
}

export async function loadLargeDraft(key: string, reference: LargeDraft): Promise<unknown> {
  const record = await transaction<{ serialized: string; expiresAt: number } | undefined>(
    'readonly', (store) => store.get([key, reference.id]),
  )
  if (!record || record.expiresAt !== reference.expiresAt || record.expiresAt <= Date.now()) {
    throw new Error('Draft unavailable')
  }
  const payload = JSON.parse(record.serialized)
  if (payload?.expiresAt !== record.expiresAt || !Object.hasOwn(payload, 'value')) throw new Error('Invalid draft')
  return payload.value
}

/** Publish only committed records, and only if neither the editor nor another tab has moved on. */
export async function saveLargeDraft(key: string, snapshot: SnapshotVersion, current: () => boolean) {
  const storage = window.localStorage
  const previous = storage.getItem(key)
  const old = largeDraftReference(key)
  const previousReference = storage.getItem(largeDraftKey(key))
  const id = Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16).padStart(8, '0')).join('')
  const { expiresAt } = snapshot
  const serialized = JSON.stringify({ id, expiresAt })
  await transaction('readwrite', (store) => store.add(snapshot, [key, id]))
  const unchanged = (before: string | null, after: string | null) =>
    after === before || (after === null && isExpiredSnapshot(before))
  // Publish under an IndexedDB transaction so a concurrent range delete either
  // sees our reference or removes the body before we can point to it.
  let published = false
  try {
    await transaction('readonly', (store) => {
      const check = store.getKey([key, id])
      check.onsuccess = () => {
        try {
          if (!check.result || !current() || !getDraftSettings().enabled || expiresAt <= Date.now()
            || !unchanged(previous, storage.getItem(key)) || !unchanged(old?.serialized ?? null, activeLargeDraftReference(key))) return
          storage.setItem(largeDraftKey(key), serialized)
          if (previous !== null) storage.removeItem(key)
          published = true
        } catch {
          // Readers prefer the local copy. Roll back only our own reference.
          if (storage.getItem(largeDraftKey(key)) === serialized) {
            if (previousReference) storage.setItem(largeDraftKey(key), previousReference)
            else storage.removeItem(largeDraftKey(key))
          }
        }
      }
      return check
    })
  } finally {
    if (!published) discard(key, id)
  }
  if (!published) return null
  if (old) discard(key, old.id)
  return { serialized, expiresAt }
}
