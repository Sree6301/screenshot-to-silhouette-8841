import { constantTimeEqual, generateSalt, hashPassword } from '../lib/crypto'
import { readStoredSessionToken, writeStoredSessionToken } from '../lib/storage'
import { createId, isFutureTimestamp } from '../lib/utils'
import type { ApiResult, LocalDatabase, PublicUser, SessionRecord, User } from '../types/models'
import {
  appendNotification,
  commitDatabase,
  ensureDatabase,
  toPublicUser,
} from './dbStore'

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Web Browser'
  const ua = navigator.userAgent.toLowerCase()
  if (ua.includes('mobile') || ua.includes('android') || ua.includes('iphone')) {
    return 'Mobile Browser'
  }
  return 'Desktop Browser'
}

function createSessionRecord(userId: string): SessionRecord {
  const now = new Date()
  return {
    id: createId('ses'),
    token: `tok_${generateSalt(24)}`,
    userId,
    deviceLabel: detectDeviceLabel(),
    createdAt: now.toISOString(),
    lastActiveAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + SESSION_TTL_MS).toISOString(),
    revokedAt: null,
  }
}

export function resolveAuthenticatedUser(
  db: LocalDatabase,
  sessionToken?: string | null
): { user: User; session: SessionRecord } | null {
  const token = sessionToken === undefined ? readStoredSessionToken() : sessionToken
  if (!token) return null
  const session = db.sessions.find((s) => s.token === token && !s.revokedAt)
  if (!session) return null
  if (!isFutureTimestamp(session.expiresAt)) return null
  const user = db.users.find((u) => u.id === session.userId)
  if (!user) return null
  return { user, session }
}

export async function getCurrentSessionUser(): Promise<ApiResult<{ user: PublicUser; sessionId: string }>> {
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved) {
    return { ok: false, data: null, error: 'No active session.', code: 'UNAUTHORIZED' }
  }
  return {
    ok: true,
    data: { user: toPublicUser(resolved.user), sessionId: resolved.session.id },
    error: null,
  }
}

export async function signUpStudent(input: {
  fullName: string
  email: string
  password: string
  phone?: string
  grade?: string
}): Promise<ApiResult<{ user: PublicUser; verificationToken: string; sessionToken: string }>> {
  const fullName = input.fullName.trim()
  const email = input.email.trim().toLowerCase()
  const password = input.password
  const phone = (input.phone ?? '').trim()
  const grade = (input.grade ?? '').trim() || 'Class 12'

  if (fullName.length < 2) {
    return { ok: false, data: null, error: 'Enter your full name (at least 2 characters).', code: 'VALIDATION_ERROR' }
  }
  if (!EMAIL_PATTERN.test(email)) {
    return { ok: false, data: null, error: 'Enter an email address like student@example.com.', code: 'VALIDATION_ERROR' }
  }
  if (password.length < 8 || !/\d/.test(password)) {
    return {
      ok: false,
      data: null,
      error: 'Use at least 8 characters including one number.',
      code: 'VALIDATION_ERROR',
    }
  }

  const db = await ensureDatabase()
  const duplicate = db.users.some((u) => u.email.toLowerCase() === email)
  if (duplicate) {
    return {
      ok: false,
      data: null,
      error: 'An account with this email already exists. Sign in instead.',
      code: 'DUPLICATE',
    }
  }

  const salt = generateSalt(12)
  const passwordHash = await hashPassword(password, salt)
  const now = new Date().toISOString()
  const verificationToken = `vrf_${generateSalt(12)}`

  const newUser: User = {
    id: createId('usr_stu'),
    fullName,
    email,
    passwordHash,
    passwordSalt: salt,
    role: 'student',
    accountStatus: 'active',
    emailVerified: false,
    verificationToken,
    passwordResetToken: null,
    passwordResetExpiresAt: null,
    phone,
    grade,
    createdAt: now,
    lastLoginAt: now,
    suspensionReason: null,
  }

  const session = createSessionRecord(newUser.id)
  let nextDb: LocalDatabase = {
    ...db,
    users: [...db.users, newUser],
    sessions: [session, ...db.sessions],
  }

  nextDb = appendNotification(nextDb, {
    userId: newUser.id,
    audience: 'student',
    type: 'registration',
    title: 'Welcome to your learning account',
    message: 'Verify your email address from your profile or the confirmation link to finish setup.',
    linkTo: '/profile',
  })

  nextDb = appendNotification(nextDb, {
    userId: null,
    audience: 'admin',
    type: 'registration',
    title: 'New student registered',
    message: `${newUser.fullName} registered for ${newUser.grade}.`,
    linkTo: '/admin/students',
  })

  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }

  const tokenSaved = writeStoredSessionToken(session.token)
  if (!tokenSaved.ok) {
    commitDatabase(db)
    return { ok: false, data: null, error: tokenSaved.error, code: 'STORAGE_ERROR' }
  }

  return {
    ok: true,
    data: { user: toPublicUser(newUser), verificationToken, sessionToken: session.token },
    error: null,
  }
}

export async function signInUser(input: {
  email: string
  password: string
}): Promise<ApiResult<{ user: PublicUser; sessionToken: string }>> {
  const email = input.email.trim().toLowerCase()
  if (!EMAIL_PATTERN.test(email)) {
    return { ok: false, data: null, error: 'Enter your account email address.', code: 'VALIDATION_ERROR' }
  }
  if (!input.password) {
    return { ok: false, data: null, error: 'Enter your password.', code: 'VALIDATION_ERROR' }
  }

  const db = await ensureDatabase()
  const user = db.users.find((u) => u.email.toLowerCase() === email)
  if (!user) {
    return { ok: false, data: null, error: 'Email or password does not match our records.', code: 'UNAUTHORIZED' }
  }

  const computedHash = await hashPassword(input.password, user.passwordSalt)
  if (!constantTimeEqual(computedHash, user.passwordHash)) {
    return { ok: false, data: null, error: 'Email or password does not match our records.', code: 'UNAUTHORIZED' }
  }

  if (user.accountStatus === 'suspended') {
    return {
      ok: false,
      data: null,
      error: user.suspensionReason
        ? `Account suspended: ${user.suspensionReason}`
        : 'This account has been suspended by an administrator.',
      code: 'SUSPENDED',
    }
  }

  const session = createSessionRecord(user.id)
  const now = new Date().toISOString()
  const nextDb: LocalDatabase = {
    ...db,
    users: db.users.map((u) => (u.id === user.id ? { ...u, lastLoginAt: now } : u)),
    sessions: [session, ...db.sessions],
  }

  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }

  const tokenSaved = writeStoredSessionToken(session.token)
  if (!tokenSaved.ok) {
    commitDatabase(db)
    return { ok: false, data: null, error: tokenSaved.error, code: 'STORAGE_ERROR' }
  }

  return {
    ok: true,
    data: { user: toPublicUser({ ...user, lastLoginAt: now }), sessionToken: session.token },
    error: null,
  }
}

export async function signOutCurrentUser(): Promise<ApiResult<null>> {
  const token = readStoredSessionToken()
  const db = await ensureDatabase()
  if (token) {
    const now = new Date().toISOString()
    const nextDb: LocalDatabase = {
      ...db,
      sessions: db.sessions.map((s) => (s.token === token ? { ...s, revokedAt: now } : s)),
    }
    const saved = commitDatabase(nextDb)
    if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  }
  const cleared = writeStoredSessionToken(null)
  if (!cleared.ok) return { ok: false, data: null, error: cleared.error, code: 'STORAGE_ERROR' }
  return { ok: true, data: null, error: null }
}

export async function verifyEmailToken(token: string): Promise<ApiResult<PublicUser>> {
  const clean = token.trim()
  if (!clean) {
    return { ok: false, data: null, error: 'Verification code is missing.', code: 'VALIDATION_ERROR' }
  }
  const db = await ensureDatabase()
  const user = db.users.find((u) => u.verificationToken === clean)
  if (!user) {
    return { ok: false, data: null, error: 'Verification link expired or already used.', code: 'NOT_FOUND' }
  }
  const updated: User = { ...user, emailVerified: true, verificationToken: null }
  const nextDb: LocalDatabase = {
    ...db,
    users: db.users.map((u) => (u.id === user.id ? updated : u)),
  }
  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  return { ok: true, data: toPublicUser(updated), error: null }
}

export async function requestPasswordReset(emailInput: string): Promise<ApiResult<{ resetToken: string | null }>> {
  const email = emailInput.trim().toLowerCase()
  if (!EMAIL_PATTERN.test(email)) {
    return { ok: false, data: null, error: 'Enter an email address like name@example.com.', code: 'VALIDATION_ERROR' }
  }
  const db = await ensureDatabase()
  const user = db.users.find((u) => u.email.toLowerCase() === email)
  if (!user) {
    return { ok: true, data: { resetToken: null }, error: null }
  }
  const resetToken = `rst_${generateSalt(10)}`
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString()
  const nextDb: LocalDatabase = {
    ...db,
    users: db.users.map((u) =>
      u.id === user.id ? { ...u, passwordResetToken: resetToken, passwordResetExpiresAt: expiresAt } : u
    ),
  }
  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  return { ok: true, data: { resetToken }, error: null }
}

export async function completePasswordReset(input: {
  resetToken: string
  newPassword: string
}): Promise<ApiResult<null>> {
  if (input.newPassword.length < 8 || !/\d/.test(input.newPassword)) {
    return { ok: false, data: null, error: 'Use at least 8 characters including one number.', code: 'VALIDATION_ERROR' }
  }
  const db = await ensureDatabase()
  const user = db.users.find((u) => u.passwordResetToken === input.resetToken.trim())
  if (!user || !isFutureTimestamp(user.passwordResetExpiresAt)) {
    return { ok: false, data: null, error: 'Reset token expired or not recognized.', code: 'NOT_FOUND' }
  }
  const salt = generateSalt(12)
  const passwordHash = await hashPassword(input.newPassword, salt)
  const now = new Date().toISOString()
  const nextDb: LocalDatabase = {
    ...db,
    users: db.users.map((u) =>
      u.id === user.id
        ? {
            ...u,
            passwordHash,
            passwordSalt: salt,
            passwordResetToken: null,
            passwordResetExpiresAt: null,
          }
        : u
    ),
    sessions: db.sessions.map((s) => (s.userId === user.id && !s.revokedAt ? { ...s, revokedAt: now } : s)),
  }
  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  return { ok: true, data: null, error: null }
}

export async function updateProfile(input: {
  fullName: string
  phone: string
  grade: string
}): Promise<ApiResult<PublicUser>> {
  const fullName = input.fullName.trim()
  if (fullName.length < 2) {
    return { ok: false, data: null, error: 'Enter your full name.', code: 'VALIDATION_ERROR' }
  }
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved) return { ok: false, data: null, error: 'Sign in to update your profile.', code: 'UNAUTHORIZED' }
  const updated: User = {
    ...resolved.user,
    fullName,
    phone: input.phone.trim(),
    grade: input.grade.trim(),
  }
  const nextDb: LocalDatabase = {
    ...db,
    users: db.users.map((u) => (u.id === resolved.user.id ? updated : u)),
  }
  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  return { ok: true, data: toPublicUser(updated), error: null }
}

export async function changePassword(input: {
  currentPassword: string
  newPassword: string
}): Promise<ApiResult<null>> {
  if (input.newPassword.length < 8 || !/\d/.test(input.newPassword)) {
    return { ok: false, data: null, error: 'Use at least 8 characters including one number.', code: 'VALIDATION_ERROR' }
  }
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved) return { ok: false, data: null, error: 'Sign in to change your password.', code: 'UNAUTHORIZED' }
  const matches = constantTimeEqual(
    await hashPassword(input.currentPassword, resolved.user.passwordSalt),
    resolved.user.passwordHash
  )
  if (!matches) {
    return { ok: false, data: null, error: 'Current password does not match.', code: 'UNAUTHORIZED' }
  }
  const salt = generateSalt(12)
  const passwordHash = await hashPassword(input.newPassword, salt)
  const now = new Date().toISOString()
  const nextDb: LocalDatabase = {
    ...db,
    users: db.users.map((u) => (u.id === resolved.user.id ? { ...u, passwordHash, passwordSalt: salt } : u)),
    sessions: db.sessions.map((s) =>
      s.userId === resolved.user.id && s.id !== resolved.session.id && !s.revokedAt
        ? { ...s, revokedAt: now }
        : s
    ),
  }
  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  return { ok: true, data: null, error: null }
}

export async function listMySessions(): Promise<ApiResult<Array<Omit<SessionRecord, 'token'> & { isCurrent: boolean }>>> {
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved) return { ok: false, data: null, error: 'Sign in required.', code: 'UNAUTHORIZED' }
  const list = db.sessions
    .filter((s) => s.userId === resolved.user.id && !s.revokedAt && isFutureTimestamp(s.expiresAt))
    .map(({ token, ...rest }) => ({
      ...rest,
      isCurrent: token === resolved.session.token,
    }))
  return { ok: true, data: list, error: null }
}

export async function revokeSessionById(sessionId: string): Promise<ApiResult<null>> {
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved) return { ok: false, data: null, error: 'Sign in required.', code: 'UNAUTHORIZED' }
  const target = db.sessions.find((s) => s.id === sessionId && s.userId === resolved.user.id)
  if (!target) return { ok: false, data: null, error: 'Session not found.', code: 'NOT_FOUND' }
  const now = new Date().toISOString()
  const nextDb: LocalDatabase = {
    ...db,
    sessions: db.sessions.map((s) => (s.id === sessionId ? { ...s, revokedAt: now } : s)),
  }
  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  if (target.token === resolved.session.token) {
    const cleared = writeStoredSessionToken(null)
    if (!cleared.ok) return { ok: false, data: null, error: cleared.error, code: 'STORAGE_ERROR' }
  }
  return { ok: true, data: null, error: null }
}

export async function requestVerificationTokenForCurrentUser(): Promise<ApiResult<{ verificationToken: string }>> {
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved) return { ok: false, data: null, error: 'Sign in required.', code: 'UNAUTHORIZED' }
  const token = resolved.user.verificationToken ?? `vrf_${generateSalt(12)}`
  const nextDb: LocalDatabase = {
    ...db,
    users: db.users.map((u) => (u.id === resolved.user.id ? { ...u, verificationToken: token } : u)),
  }
  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  return { ok: true, data: { verificationToken: token }, error: null }
}
