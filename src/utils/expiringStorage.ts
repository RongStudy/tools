const DAY_IN_MS = 24 * 60 * 60 * 1000
export const TWO_DAYS_IN_MS = 2 * DAY_IN_MS
export const DEFAULT_DRAFT_RETENTION_DAYS = 2
export const MAX_DRAFT_RETENTION_DAYS = 365
export const DRAFT_SETTINGS_KEY = 'dev-tools:draft-retention-days'
export const DRAFT_AUTOSAVE_DISABLED_EVENT = 'draft-autosave-disabled'

type DraftSettings = {
  enabled: boolean
  days: number
}

type ExpiringStoragePayload<T> = {
  value: T
  expiresAt: number
}

export const getLocalStorage = (): Storage | null => {
  if (typeof window === 'undefined') return null

  try {
    return window.localStorage
  } catch {
    return null
  }
}

export const isValidRetentionDays = (days: number) => (
  Number.isInteger(days) && days >= 1 && days <= MAX_DRAFT_RETENTION_DAYS
)

export const getDraftSettings = (): DraftSettings => {
  const defaults = { enabled: true, days: DEFAULT_DRAFT_RETENTION_DAYS }
  try {
    const raw = getLocalStorage()?.getItem(DRAFT_SETTINGS_KEY)
    if (!raw) return defaults
    // Earlier versions stored only the retention period under this key.
    const saved = JSON.parse(raw) as Partial<DraftSettings> | number | null
    const days = typeof saved === 'number' ? saved : saved?.days
    return {
      enabled: typeof saved === 'number' || saved?.enabled !== false,
      days: typeof days === 'number' && isValidRetentionDays(days) ? days : defaults.days,
    }
  } catch {
    return defaults
  }
}

export const getDraftRetentionDays = (): number => getDraftSettings().days

export const setDraftSettings = (settings: DraftSettings): boolean => {
  if (!isValidRetentionDays(settings.days)) return false
  const storage = getLocalStorage()
  if (!storage) return false
  try {
    storage.setItem(DRAFT_SETTINGS_KEY, JSON.stringify(settings))
  } catch {
    return false
  }
  if (!settings.enabled) window.dispatchEvent(new Event(DRAFT_AUTOSAVE_DISABLED_EVENT))
  return true
}

export const removeExpiringStorage = (key: string): boolean => {
  const storage = getLocalStorage()
  if (!storage) return false
  try {
    storage.removeItem(key)
    return true
  } catch {
    return false
  }
}

export type SnapshotVersion = { serialized: string; expiresAt: number }

/** Storage events carry the removed value for both local snapshots and IndexedDB references. */
export function isExpiredSnapshot(serialized: string | null) {
  if (!serialized) return false
  try {
    const expiresAt = JSON.parse(serialized)?.expiresAt
    return typeof expiresAt === 'number' && expiresAt <= Date.now()
  } catch {
    return false
  }
}

/** null means absent/expired. undefined leaves the caller's version intact on an unchanged or unreadable entry. */
export const readExpiringStorageSnapshot = <T>(
  key: string, known?: SnapshotVersion | null,
): (SnapshotVersion & { value: T }) | null | undefined => {
  const storage = getLocalStorage()
  if (!storage) return

  let rawValue: string | null
  try {
    rawValue = storage.getItem(key)
  } catch {
    return
  }
  if (!rawValue) return null
  if (known && known.expiresAt > Date.now() && rawValue === known.serialized) return

  try {
    const payload = JSON.parse(rawValue) as Partial<ExpiringStoragePayload<T>>
    if (typeof payload.expiresAt !== 'number' || payload.expiresAt <= Date.now()) {
      storage.removeItem(key)
      return null
    }

    return { serialized: rawValue, expiresAt: payload.expiresAt, value: payload.value as T }
  } catch {
    removeExpiringStorage(key)
    return null
  }
}

export const readExpiringStorage = <T>(key: string): T | null => readExpiringStorageSnapshot<T>(key)?.value ?? null

/** Replace a legacy payload without extending its retention or overwriting a newer draft. */
export const rewriteExpiringStorageSnapshot = (key: string, previous: string, value: unknown) => {
  const storage = getLocalStorage()
  try {
    if (storage?.getItem(key) !== previous) return
    const payload = JSON.parse(previous) as ExpiringStoragePayload<unknown>
    const next = JSON.stringify({ ...payload, value })
    if (next !== previous) storage.setItem(key, next)
    return next
  } catch {
    return undefined
  }
}

export const serializeSnapshot = <T>(value: T, ttlMs = getDraftRetentionDays() * DAY_IN_MS): SnapshotVersion => {
  const expiresAt = Date.now() + ttlMs
  return { serialized: JSON.stringify({ value, expiresAt }), expiresAt }
}

export const writeExpiringStorage = <T>(key: string, value: T, ttlMs?: number) => {
  const storage = getLocalStorage()
  if (!storage) return false

  try {
    storage.setItem(key, serializeSnapshot(value, ttlMs).serialized)
    return true
  } catch {
    return false
  }
}
