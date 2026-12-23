import type { LocalDatabase } from '../types/models'

export const STORAGE_KEY = 'clearpath_tuition_db_v1'
export const SESSION_STORAGE_KEY = 'clearpath_tuition_session_token_v1'
export const SCHEMA_VERSION = 1

export const DB_UPDATED_EVENT = 'clearpath:db-updated'

export type ReadDatabaseResult =
  | { status: 'ok'; data: LocalDatabase }
  | { status: 'missing' }
  | { status: 'corrupt'; raw: string; reason: string }
  | { status: 'storage_error'; error: string }

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export function isValidLocalDatabase(value: unknown): value is LocalDatabase {
  if (!isRecord(value)) return false
  if (value.schemaVersion !== SCHEMA_VERSION) return false
  const requiredArrays = [
    'users',
    'sessions',
    'categories',
    'videos',
    'payments',
    'webhookEvents',
    'entitlements',
    'watchHistory',
    'youtubeSyncLogs',
    'notifications',
    'auditLogs',
  ]
  if (!requiredArrays.every((key) => Array.isArray(value[key]))) return false
  if (value.savedLessons !== undefined && value.savedLessons !== null && !Array.isArray(value.savedLessons)) return false

  const yt = value.youtubeChannel
  if (!isRecord(yt) || typeof yt.connected !== 'boolean' || !Array.isArray(yt.pendingFeedQueue)) {
    return false
  }

  const settings = value.settings
  if (
    !isRecord(settings) ||
    typeof settings.platformName !== 'string' ||
    typeof settings.previewDurationSeconds !== 'number' ||
    !Number.isFinite(settings.previewDurationSeconds) ||
    typeof settings.monthlyPriceInr !== 'number' ||
    !Number.isFinite(settings.monthlyPriceInr) ||
    typeof settings.annualPriceInr !== 'number' ||
    !Number.isFinite(settings.annualPriceInr) ||
    !isRecord(settings.emailNotifications)
  ) {
    return false
  }

  return true
}

export function readLocalDatabaseDetailed(): ReadDatabaseResult {
  let raw: string | null = null
  try {
    raw = window.localStorage.getItem(STORAGE_KEY)
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'Local storage read denied.'
    return { status: 'storage_error', error: detail }
  }
  if (!raw) return { status: 'missing' }

  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isValidLocalDatabase(parsed)) {
      return { status: 'corrupt', raw, reason: 'Saved database schema did not match expected structure.' }
    }
    const normalized: LocalDatabase = {
      ...parsed,
      savedLessons: Array.isArray(parsed.savedLessons) ? parsed.savedLessons : [],
      youtubeChannel: {
        ...parsed.youtubeChannel,
        playlists: Array.isArray(parsed.youtubeChannel.playlists) ? parsed.youtubeChannel.playlists : [],
      },
    }
    return { status: 'ok', data: normalized }
  } catch {
    return { status: 'corrupt', raw, reason: 'Saved database JSON could not be parsed.' }
  }
}

export function readLocalDatabase(): LocalDatabase | null {
  const result = readLocalDatabaseDetailed()
  return result.status === 'ok' ? result.data : null
}

export function quarantineCorruptPayload(raw: string): void {
  try {
    const backupKey = `${STORAGE_KEY}_corrupt_${Date.now()}`
    window.localStorage.setItem(backupKey, raw)
  } catch {
    // Best-effort backup when storage is available.
  }
}

export function writeLocalDatabase(db: LocalDatabase): { ok: boolean; error: string | null } {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db))
  } catch (error) {
    const detail = error instanceof Error ? error.message : ''
    return {
      ok: false,
      error: detail
        ? `Could not save local data: ${detail}`
        : 'Browser local storage is full or unavailable. Free up space and retry.',
    }
  }

  try {
    window.dispatchEvent(new CustomEvent(DB_UPDATED_EVENT))
  } catch {
    // Persistence already succeeded; avoid reporting a false write failure.
  }

  return { ok: true, error: null }
}

export function readStoredSessionToken(): string | null {
  try {
    return window.localStorage.getItem(SESSION_STORAGE_KEY)
  } catch {
    return null
  }
}

export function writeStoredSessionToken(token: string | null): { ok: boolean; error: string | null } {
  try {
    if (!token) {
      window.localStorage.removeItem(SESSION_STORAGE_KEY)
    } else {
      window.localStorage.setItem(SESSION_STORAGE_KEY, token)
    }
    return { ok: true, error: null }
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'Session storage unavailable.'
    return { ok: false, error: `Could not update local session token: ${detail}` }
  }
}
