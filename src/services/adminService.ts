import { createId } from '../lib/utils'
import type { ApiResult, Entitlement, LocalDatabase, PlatformSettings, PublicUser } from '../types/models'
import { resolveAuthenticatedUser } from './authService'
import { appendAuditLog, appendNotification, commitDatabase, ensureDatabase, toPublicUser } from './dbStore'

export async function setStudentSuspension(input: {
  studentId: string
  suspend: boolean
  reason: string
}): Promise<ApiResult<PublicUser>> {
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved || resolved.user.role !== 'admin') {
    return { ok: false, data: null, error: 'Administrator access required.', code: 'FORBIDDEN' }
  }
  if (input.studentId === resolved.user.id) {
    return { ok: false, data: null, error: 'You cannot suspend your own administrator account.', code: 'VALIDATION_ERROR' }
  }
  const target = db.users.find((u) => u.id === input.studentId)
  if (!target) return { ok: false, data: null, error: 'Student account not found.', code: 'NOT_FOUND' }

  const cleanReason = input.reason.trim()
  if (input.suspend && !cleanReason) {
    return { ok: false, data: null, error: 'Enter a reason before suspending this account.', code: 'VALIDATION_ERROR' }
  }

  const updated = {
    ...target,
    accountStatus: input.suspend ? ('suspended' as const) : ('active' as const),
    suspensionReason: input.suspend ? cleanReason : null,
  }
  const nowIso = new Date().toISOString()

  let nextDb: LocalDatabase = {
    ...db,
    users: db.users.map((u) => (u.id === target.id ? updated : u)),
    sessions: input.suspend
      ? db.sessions.map((s) => (s.userId === target.id && !s.revokedAt ? { ...s, revokedAt: nowIso } : s))
      : db.sessions,
  }
  nextDb = appendAuditLog(nextDb, resolved.user, {
    action: input.suspend ? 'user.suspended' : 'user.restored',
    targetType: 'user',
    targetId: target.id,
    summary: `${input.suspend ? 'Suspended' : 'Restored'} ${target.fullName}`,
    details: input.suspend ? `Reason: ${cleanReason}` : 'Account access restored by administrator.',
  })

  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  return { ok: true, data: toPublicUser(updated), error: null }
}

export async function grantManualAccess(input: {
  studentId: string
  durationDays: number
  reason: string
}): Promise<ApiResult<Entitlement>> {
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved || resolved.user.role !== 'admin') {
    return { ok: false, data: null, error: 'Administrator access required.', code: 'FORBIDDEN' }
  }
  const student = db.users.find((u) => u.id === input.studentId && u.role === 'student')
  if (!student) return { ok: false, data: null, error: 'Student account not found.', code: 'NOT_FOUND' }
  const reason = input.reason.trim()
  if (!reason) return { ok: false, data: null, error: 'Enter a reason for the manual access grant.', code: 'VALIDATION_ERROR' }
  if (!Number.isFinite(input.durationDays) || input.durationDays < 1 || input.durationDays > 730) {
    return {
      ok: false,
      data: null,
      error: 'Grant duration must be between 1 and 730 days.',
      code: 'VALIDATION_ERROR',
    }
  }

  const days = Math.round(input.durationDays)
  const now = new Date()
  const nowIso = now.toISOString()
  const expiresAt = new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString()

  const entitlement: Entitlement = {
    id: createId('ent'),
    userId: student.id,
    accessType: 'manual_grant',
    status: 'active',
    startsAt: nowIso,
    expiresAt,
    sourcePaymentId: null,
    grantedByAdminId: resolved.user.id,
    reason,
    createdAt: nowIso,
    updatedAt: nowIso,
  }

  let nextDb: LocalDatabase = {
    ...db,
    entitlements: [
      entitlement,
      ...db.entitlements.map((e) =>
        e.userId === student.id && e.status === 'active'
          ? { ...e, status: 'expired' as const, updatedAt: nowIso }
          : e
      ),
    ],
  }
  nextDb = appendNotification(nextDb, {
    userId: student.id,
    audience: 'student',
    type: 'access_activated',
    title: 'Library access granted',
    message: `An administrator granted you full video access for ${days} days.`,
    linkTo: '/library',
  })
  nextDb = appendAuditLog(nextDb, resolved.user, {
    action: 'entitlement.manual_grant',
    targetType: 'entitlement',
    targetId: entitlement.id,
    summary: `Granted ${days}-day access to ${student.fullName}`,
    details: `Reason: ${reason}`,
  })

  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  return { ok: true, data: entitlement, error: null }
}

export async function revokeStudentAccess(input: {
  studentId: string
  reason: string
}): Promise<ApiResult<null>> {
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved || resolved.user.role !== 'admin') {
    return { ok: false, data: null, error: 'Administrator access required.', code: 'FORBIDDEN' }
  }
  const student = db.users.find((u) => u.id === input.studentId)
  if (!student) return { ok: false, data: null, error: 'Student account not found.', code: 'NOT_FOUND' }
  const reason = input.reason.trim()
  if (!reason) return { ok: false, data: null, error: 'Enter a reason before revoking access.', code: 'VALIDATION_ERROR' }

  const activeCount = db.entitlements.filter((e) => e.userId === student.id && e.status === 'active').length
  if (activeCount === 0) {
    return { ok: false, data: null, error: 'No active entitlement found for this student.', code: 'NOT_FOUND' }
  }

  const nowIso = new Date().toISOString()
  let nextDb: LocalDatabase = {
    ...db,
    entitlements: db.entitlements.map((e) =>
      e.userId === student.id && e.status === 'active'
        ? { ...e, status: 'revoked' as const, reason, updatedAt: nowIso }
        : e
    ),
  }
  nextDb = appendAuditLog(nextDb, resolved.user, {
    action: 'entitlement.revoked',
    targetType: 'user',
    targetId: student.id,
    summary: `Revoked active access for ${student.fullName}`,
    details: `Reason: ${reason}`,
  })
  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  return { ok: true, data: null, error: null }
}

export async function updatePlatformSettings(
  patch: Omit<PlatformSettings, 'updatedAt'>
): Promise<ApiResult<PlatformSettings>> {
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved || resolved.user.role !== 'admin') {
    return { ok: false, data: null, error: 'Administrator access required.', code: 'FORBIDDEN' }
  }
  if (!patch.platformName.trim()) {
    return { ok: false, data: null, error: 'Enter a platform name.', code: 'VALIDATION_ERROR' }
  }
  if (
    !Number.isFinite(patch.previewDurationSeconds) ||
    patch.previewDurationSeconds < 1 ||
    patch.previewDurationSeconds > 120
  ) {
    return {
      ok: false,
      data: null,
      error: 'Preview duration must be between 1 and 120 seconds.',
      code: 'VALIDATION_ERROR',
    }
  }
  if (
    !Number.isFinite(patch.monthlyPriceInr) ||
    patch.monthlyPriceInr < 1 ||
    patch.monthlyPriceInr > 1_000_000 ||
    !Number.isFinite(patch.annualPriceInr) ||
    patch.annualPriceInr < 1 ||
    patch.annualPriceInr > 1_000_000
  ) {
    return { ok: false, data: null, error: 'Pricing must be between ₹1 and ₹10,00,000.', code: 'VALIDATION_ERROR' }
  }

  const monogram = patch.logoMonogram.trim().toUpperCase().slice(0, 3)
  if (!monogram) {
    return { ok: false, data: null, error: 'Enter a 1–3 character brand monogram.', code: 'VALIDATION_ERROR' }
  }

  const nextSettings: PlatformSettings = {
    ...patch,
    platformName: patch.platformName.trim(),
    platformTagline: patch.platformTagline.trim(),
    logoMonogram: monogram,
    previewDurationSeconds: Math.round(patch.previewDurationSeconds),
    monthlyPriceInr: Math.round(patch.monthlyPriceInr),
    annualPriceInr: Math.round(patch.annualPriceInr),
    updatedAt: new Date().toISOString(),
  }

  let nextDb: LocalDatabase = { ...db, settings: nextSettings }
  nextDb = appendAuditLog(nextDb, resolved.user, {
    action: 'settings.updated',
    targetType: 'settings',
    targetId: 'platform',
    summary: 'Updated platform settings',
    details: `Preview ${nextSettings.previewDurationSeconds}s · Monthly ₹${nextSettings.monthlyPriceInr} · Annual ₹${nextSettings.annualPriceInr}.`,
  })
  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  return { ok: true, data: nextSettings, error: null }
}

export async function markNotificationRead(notificationId: string): Promise<ApiResult<null>> {
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved) return { ok: false, data: null, error: 'Sign in required.', code: 'UNAUTHORIZED' }
  const target = db.notifications.find((n) => n.id === notificationId)
  if (!target) return { ok: false, data: null, error: 'Notification not found.', code: 'NOT_FOUND' }
  if (target.audience === 'admin' && resolved.user.role !== 'admin') {
    return { ok: false, data: null, error: 'Administrator access required.', code: 'FORBIDDEN' }
  }
  if (target.audience === 'student' && target.userId !== resolved.user.id) {
    return { ok: false, data: null, error: 'Cannot modify another user notification.', code: 'FORBIDDEN' }
  }

  const nextDb: LocalDatabase = {
    ...db,
    notifications: db.notifications.map((n) => (n.id === notificationId ? { ...n, read: true } : n)),
  }
  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  return { ok: true, data: null, error: null }
}

export async function markAllNotificationsRead(audience: 'student' | 'admin'): Promise<ApiResult<null>> {
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved) return { ok: false, data: null, error: 'Sign in required.', code: 'UNAUTHORIZED' }
  if (audience === 'admin' && resolved.user.role !== 'admin') {
    return { ok: false, data: null, error: 'Administrator access required.', code: 'FORBIDDEN' }
  }

  const nextDb: LocalDatabase = {
    ...db,
    notifications: db.notifications.map((n) => {
      if (audience === 'admin' && n.audience === 'admin') return { ...n, read: true }
      if (audience === 'student' && n.audience === 'student' && n.userId === resolved.user.id) {
        return { ...n, read: true }
      }
      return n
    }),
  }
  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  return { ok: true, data: null, error: null }
}
