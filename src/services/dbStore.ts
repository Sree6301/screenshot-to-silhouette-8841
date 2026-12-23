import { createSeedDatabase } from '../data/seed'
import {
  quarantineCorruptPayload,
  readLocalDatabase,
  readLocalDatabaseDetailed,
  writeLocalDatabase,
  writeStoredSessionToken,
} from '../lib/storage'
import { createId } from '../lib/utils'
import type {
  ApiResult,
  AuditLogEntry,
  LocalDatabase,
  NotificationItem,
  PublicUser,
  User,
} from '../types/models'

let initializationPromise: Promise<LocalDatabase> | null = null

export function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    accountStatus: user.accountStatus,
    emailVerified: user.emailVerified,
    phone: user.phone,
    grade: user.grade,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
    suspensionReason: user.suspensionReason,
  }
}

export async function ensureDatabase(): Promise<LocalDatabase> {
  const result = readLocalDatabaseDetailed()
  if (result.status === 'ok') return result.data
  if (result.status === 'storage_error') {
    throw new Error(`Browser local storage is unavailable: ${result.error}`)
  }

  if (!initializationPromise) {
    initializationPromise = (async () => {
      if (result.status === 'corrupt') {
        quarantineCorruptPayload(result.raw)
        throw new Error(
          `${result.reason} A backup copy was saved before recovery. Reset demo data from Settings or clear browser storage to start fresh.`
        )
      }
      const seed = await createSeedDatabase()
      const saved = writeLocalDatabase(seed)
      if (!saved.ok) {
        throw new Error(saved.error ?? 'Failed to initialize local database.')
      }
      return seed
    })().finally(() => {
      initializationPromise = null
    })
  }
  return initializationPromise
}

export function getDatabaseSnapshot(): LocalDatabase | null {
  return readLocalDatabase()
}

export async function resetLocalDatabase(): Promise<ApiResult<LocalDatabase>> {
  const seed = await createSeedDatabase()
  const saved = writeLocalDatabase(seed)
  if (!saved.ok) {
    return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  }
  const tokenCleared = writeStoredSessionToken(null)
  if (!tokenCleared.ok) {
    return { ok: false, data: seed, error: tokenCleared.error, code: 'STORAGE_ERROR' }
  }
  return { ok: true, data: seed, error: null }
}

export function commitDatabase(nextDb: LocalDatabase): { ok: boolean; error: string | null } {
  return writeLocalDatabase(nextDb)
}

export function appendNotification(
  db: LocalDatabase,
  input: Omit<NotificationItem, 'id' | 'read' | 'createdAt'>
): LocalDatabase {
  const entry: NotificationItem = {
    ...input,
    id: createId('ntf'),
    read: false,
    createdAt: new Date().toISOString(),
  }
  return {
    ...db,
    notifications: [entry, ...db.notifications],
  }
}

export function appendAuditLog(
  db: LocalDatabase,
  actor: Pick<User, 'id' | 'fullName'>,
  input: Omit<AuditLogEntry, 'id' | 'actorUserId' | 'actorName' | 'createdAt'>
): LocalDatabase {
  const entry: AuditLogEntry = {
    ...input,
    id: createId('aud'),
    actorUserId: actor.id,
    actorName: actor.fullName,
    createdAt: new Date().toISOString(),
  }
  return {
    ...db,
    auditLogs: [entry, ...db.auditLogs],
  }
}
