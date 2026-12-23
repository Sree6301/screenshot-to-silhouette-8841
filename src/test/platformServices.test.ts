import { describe, expect, it } from 'vitest'
import { DEMO_ACCOUNTS } from '../data/seed'
import { computePaymentSignature } from '../lib/crypto'
import { getInitials, formatDuration, getSafeReturnPath, pluralize } from '../lib/utils'
import { isRealYoutubeVideoId, parseChannelIdentifier, parseIsoDurationToSeconds } from '../lib/youtubeApi'
import {
  grantManualAccess,
  markAllNotificationsRead,
  revokeStudentAccess,
  setStudentSuspension,
  updatePlatformSettings,
} from '../services/adminService'
import {
  completePasswordReset,
  requestPasswordReset,
  signInUser,
  signOutCurrentUser,
  signUpStudent,
  verifyEmailToken,
} from '../services/authService'
import {
  computeDashboardMetrics,
  createPaymentOrder,
  processPaymentRefund,
  verifyAndProcessPayment,
} from '../services/billingService'
import {
  disconnectYoutubeChannel,
  getPlaybackAuthorization,
  queueSimulatedYoutubeUpload,
  recordWatchProgress,
  runYoutubeSync,
  setVideoRemovedFromLibrary,
  toggleSavedLessonForCurrentUser,
} from '../services/catalogService'
import { ensureDatabase } from '../services/dbStore'

describe('utility formatting', () => {
  it('computes grapheme-safe initials skipping suffixes', () => {
    expect(getInitials('  Sam Lee ')).toBe('SL')
    expect(getInitials('Christopher Alexander Montgomery III')).toBe('CM')
    expect(getInitials('dana')).toBe('D')
    expect(getInitials('Priya Nair')).toBe('PN')
    expect(getInitials('')).toBe('?')
  })

  it('formats durations and plurals cleanly', () => {
    expect(formatDuration(5)).toBe('0:05')
    expect(formatDuration(184)).toBe('3:04')
    expect(formatDuration(3661)).toBe('1:01:01')
    expect(pluralize(1, 'video', 'videos')).toBe('1 video')
    expect(pluralize(3, 'video', 'videos')).toBe('3 videos')
  })

  it('parses YouTube durations, handles, channel URLs, and video IDs accurately', () => {
    expect(parseIsoDurationToSeconds('PT1H2M34S')).toBe(3754)
    expect(parseIsoDurationToSeconds('PT12M5S')).toBe(725)
    expect(parseIsoDurationToSeconds('PT45S')).toBe(45)
    expect(isRealYoutubeVideoId('dQw4w9WgXcQ')).toBe(true)
    expect(isRealYoutubeVideoId('cpMathCalc01')).toBe(false)
    expect(parseChannelIdentifier('https://www.youtube.com/@clearpath')).toEqual({
      type: 'handle',
      value: 'clearpath',
    })
    expect(parseChannelIdentifier('UC_x5XG1OV2P6uZZ5FSM9Ttw')).toEqual({
      type: 'id',
      value: 'UC_x5XG1OV2P6uZZ5FSM9Ttw',
    })
  })

  it('grants admin full playback access without requiring payment', async () => {
    await signInUser(DEMO_ACCOUNTS.admin)
    const auth = await getPlaybackAuthorization('vid_01')
    expect(auth.ok).toBe(true)
    expect(auth.data?.allowedFullAccess).toBe(true)
    expect(auth.data?.reason).toBe('admin_access')
  })

  it('prevents open redirect returnTo paths', () => {
    expect(getSafeReturnPath('https://evil.example')).toBeNull()
    expect(getSafeReturnPath('//evil.example')).toBeNull()
    expect(getSafeReturnPath('/\\evil.example')).toBeNull()
    expect(getSafeReturnPath('/watch/vid_01', { allowedPrefix: '/watch/' })).toBe('/watch/vid_01')
    expect(getSafeReturnPath('/dashboard', { allowedPrefix: '/watch/' })).toBeNull()
  })
})

describe('authentication and password security', () => {
  it('registers a student with hashed password, verifies email, and rejects duplicates', async () => {
    const signup = await signUpStudent({
      fullName: 'Neha Verma',
      email: 'neha@example.com',
      password: 'Password123',
      grade: 'Class 12',
    })
    expect(signup.ok).toBe(true)
    expect(signup.data?.user.emailVerified).toBe(false)

    const db = await ensureDatabase()
    const stored = db.users.find((u) => u.email === 'neha@example.com')
    expect(stored).toBeDefined()
    expect(stored?.passwordHash).not.toBe('Password123')
    expect(stored?.passwordSalt.length).toBeGreaterThan(8)

    const duplicate = await signUpStudent({
      fullName: 'Neha Duplicate',
      email: 'neha@example.com',
      password: 'Password123',
    })
    expect(duplicate.ok).toBe(false)
    expect(duplicate.code).toBe('DUPLICATE')

    const verified = await verifyEmailToken(signup.data!.verificationToken)
    expect(verified.ok).toBe(true)
    expect(verified.data?.emailVerified).toBe(true)
  })

  it('supports password reset and invalidates old sessions', async () => {
    const login = await signInUser(DEMO_ACCOUNTS.freeStudent)
    expect(login.ok).toBe(true)

    const resetReq = await requestPasswordReset(DEMO_ACCOUNTS.freeStudent.email)
    expect(resetReq.ok).toBe(true)
    expect(resetReq.data?.resetToken).toBeTruthy()

    const resetDone = await completePasswordReset({
      resetToken: resetReq.data!.resetToken!,
      newPassword: 'NewPassword9',
    })
    expect(resetDone.ok).toBe(true)

    const oldAuth = await getPlaybackAuthorization('vid_01')
    expect(oldAuth.ok).toBe(false)
    expect(oldAuth.code).toBe('UNAUTHORIZED')

    const newLogin = await signInUser({
      email: DEMO_ACCOUNTS.freeStudent.email,
      password: 'NewPassword9',
    })
    expect(newLogin.ok).toBe(true)
  })
})

describe('backend-enforced 5-second preview and Razorpay verification', () => {
  it('enforces 5s preview lock and clamps watch progress for unpaid students', async () => {
    await signInUser(DEMO_ACCOUNTS.freeStudent)
    const auth = await getPlaybackAuthorization('vid_01')
    expect(auth.ok).toBe(true)
    expect(auth.data?.allowedFullAccess).toBe(false)
    expect(auth.data?.previewLimitSeconds).toBe(5)

    const progress = await recordWatchProgress({ videoId: 'vid_01', watchedSeconds: 120 })
    expect(progress.ok).toBe(true)
    expect(progress.data?.watchedSeconds).toBe(5)
  })

  it('toggles saved lessons locally per authenticated student', async () => {
    await signInUser(DEMO_ACCOUNTS.freeStudent)
    const removed = await toggleSavedLessonForCurrentUser('vid_01')
    expect(removed.ok).toBe(true)
    expect(removed.data?.saved).toBe(false)

    const added = await toggleSavedLessonForCurrentUser('vid_03')
    expect(added.ok).toBe(true)
    expect(added.data?.saved).toBe(true)

    const db = await ensureDatabase()
    expect(db.savedLessons.some((s) => s.userId === 'usr_stu_aarav' && s.videoId === 'vid_03')).toBe(true)
    expect(db.savedLessons.some((s) => s.userId === 'usr_stu_aarav' && s.videoId === 'vid_01')).toBe(false)
  })

  it('rejects tampered signatures and failed payments without unlocking content', async () => {
    await signInUser(DEMO_ACCOUNTS.freeStudent)
    const order = await createPaymentOrder({
      planType: 'annual_pass',
      paymentMethod: 'upi',
    })
    expect(order.ok).toBe(true)

    const tampered = await verifyAndProcessPayment({
      orderId: order.data!.razorpayOrderId,
      paymentId: order.data!.razorpayPaymentId!,
      receivedSignature: 'invalid_tampered_signature',
      webhookEventId: 'evt_tampered_1',
      outcome: 'captured',
    })
    expect(tampered.ok).toBe(false)
    expect(tampered.code).toBe('PAYMENT_FAILED')

    const stillLocked = await getPlaybackAuthorization('vid_01')
    expect(stillLocked.data?.allowedFullAccess).toBe(false)
  })

  it('activates entitlement on valid signature + webhook and prevents duplicate webhook processing', async () => {
    await signInUser(DEMO_ACCOUNTS.freeStudent)
    const order = await createPaymentOrder({
      planType: 'annual_pass',
      paymentMethod: 'card',
    })
    expect(order.ok).toBe(true)

    const validSig = await computePaymentSignature(
      order.data!.razorpayOrderId,
      order.data!.razorpayPaymentId!,
      order.data!.amount,
      order.data!.userId
    )

    const first = await verifyAndProcessPayment({
      orderId: order.data!.razorpayOrderId,
      paymentId: order.data!.razorpayPaymentId!,
      receivedSignature: validSig,
      webhookEventId: 'evt_valid_100',
      outcome: 'captured',
    })
    expect(first.ok).toBe(true)
    expect(first.data?.duplicatePrevented).toBe(false)
    expect(first.data?.entitlement?.status).toBe('active')

    const unlocked = await getPlaybackAuthorization('vid_01')
    expect(unlocked.data?.allowedFullAccess).toBe(true)

    const replay = await verifyAndProcessPayment({
      orderId: order.data!.razorpayOrderId,
      paymentId: order.data!.razorpayPaymentId!,
      receivedSignature: validSig,
      webhookEventId: 'evt_valid_100',
      outcome: 'captured',
    })
    expect(replay.ok).toBe(true)
    expect(replay.data?.duplicatePrevented).toBe(true)
  })

  it('keeps access locked when payment is pending webhook confirmation', async () => {
    await signInUser(DEMO_ACCOUNTS.freeStudent)
    const order = await createPaymentOrder({
      planType: 'monthly_subscription',
      paymentMethod: 'netbanking',
    })
    const validSig = await computePaymentSignature(
      order.data!.razorpayOrderId,
      order.data!.razorpayPaymentId!,
      order.data!.amount,
      order.data!.userId
    )
    const pending = await verifyAndProcessPayment({
      orderId: order.data!.razorpayOrderId,
      paymentId: order.data!.razorpayPaymentId!,
      receivedSignature: validSig,
      webhookEventId: 'evt_pending_1',
      outcome: 'pending',
    })
    expect(pending.ok).toBe(true)
    expect(pending.data?.entitlement).toBeNull()

    const locked = await getPlaybackAuthorization('vid_01')
    expect(locked.data?.allowedFullAccess).toBe(false)
  })
})

describe('RBAC, YouTube sync deduplication, refunds, and audit logs', () => {
  it('blocks student accounts from calling admin-only actions', async () => {
    await signInUser(DEMO_ACCOUNTS.freeStudent)
    expect((await runYoutubeSync('manual')).code).toBe('FORBIDDEN')
    expect((await grantManualAccess({ studentId: 'usr_stu_aarav', durationDays: 30, reason: 'Bypass' })).code).toBe('FORBIDDEN')
    expect((await setStudentSuspension({ studentId: 'usr_stu_meera', suspend: true, reason: 'Bad' })).code).toBe('FORBIDDEN')
    expect((await setVideoRemovedFromLibrary('vid_01', true)).code).toBe('FORBIDDEN')
    expect((await processPaymentRefund({ paymentId: 'pmt_01', reason: 'Bad', revokeEntitlement: true })).code).toBe('FORBIDDEN')
    const db = await ensureDatabase()
    expect((await updatePlatformSettings({ ...db.settings, previewDurationSeconds: 99 })).code).toBe('FORBIDDEN')
    expect((await markAllNotificationsRead('admin')).code).toBe('FORBIDDEN')
  })

  it('rejects NaN numeric inputs and blank webhook event IDs', async () => {
    await signInUser(DEMO_ACCOUNTS.admin)
    const db = await ensureDatabase()
    expect((await updatePlatformSettings({ ...db.settings, previewDurationSeconds: Number.NaN })).code).toBe('VALIDATION_ERROR')
    expect((await updatePlatformSettings({ ...db.settings, monthlyPriceInr: Number.POSITIVE_INFINITY })).code).toBe('VALIDATION_ERROR')
    expect((await grantManualAccess({ studentId: 'usr_stu_aarav', durationDays: 0, reason: 'Zero days' })).code).toBe('VALIDATION_ERROR')

    await signInUser(DEMO_ACCOUNTS.freeStudent)
    const order = await createPaymentOrder({ planType: 'monthly_subscription', paymentMethod: 'upi' })
    const validSig = await computePaymentSignature(
      order.data!.razorpayOrderId,
      order.data!.razorpayPaymentId!,
      order.data!.amount,
      order.data!.userId
    )
    const missingWebhook = await verifyAndProcessPayment({
      orderId: order.data!.razorpayOrderId,
      paymentId: order.data!.razorpayPaymentId!,
      receivedSignature: validSig,
      webhookEventId: '   ',
      outcome: 'captured',
    })
    expect(missingWebhook.ok).toBe(false)
    expect(missingWebhook.code).toBe('VALIDATION_ERROR')
  })

  it('syncs new uploads automatically and prevents duplicate YouTube video IDs', async () => {
    await signInUser(DEMO_ACCOUNTS.admin)
    const initialSync = await runYoutubeSync('manual')
    expect(initialSync.ok).toBe(true)
    expect(initialSync.data?.videosAdded).toBe(2)

    // Queue one duplicate ID and one unique ID.
    await queueSimulatedYoutubeUpload({
      youtubeVideoId: 'cpMathCalc01',
      title: 'Duplicate Upload Test',
      description: 'Should be skipped',
      subject: 'Mathematics',
      classLevel: 'Class 12',
      durationSeconds: 180,
      instructor: 'Faculty',
    })
    await queueSimulatedYoutubeUpload({
      youtubeVideoId: 'cpUnique999',
      title: 'Wave Optics Interference',
      description: 'Fresh upload',
      subject: 'Physics',
      classLevel: 'Class 12',
      durationSeconds: 200,
      instructor: 'Nandini Rao',
    })

    const secondSync = await runYoutubeSync('manual')
    expect(secondSync.ok).toBe(true)
    expect(secondSync.data?.videosAdded).toBe(1)

    const db = await ensureDatabase()
    const matches = db.videos.filter((v) => v.youtubeVideoId === 'cpMathCalc01')
    expect(matches).toHaveLength(1)
    expect(db.videos.some((v) => v.youtubeVideoId === 'cpUnique999')).toBe(true)

    await disconnectYoutubeChannel()
    const failedSync = await runYoutubeSync('manual')
    expect(failedSync.ok).toBe(false)
    expect(failedSync.data?.syncStatus).toBe('failed')
  })

  it('processes refunds, revokes entitlements, and writes audit records', async () => {
    await signInUser(DEMO_ACCOUNTS.admin)
    const refund = await processPaymentRefund({
      paymentId: 'pmt_01',
      reason: 'Student transferred batch',
      revokeEntitlement: true,
    })
    expect(refund.ok).toBe(true)
    expect(refund.data?.paymentStatus).toBe('refunded')

    await signOutCurrentUser()
    await signInUser(DEMO_ACCOUNTS.paidStudent)
    const playback = await getPlaybackAuthorization('vid_01')
    expect(playback.data?.allowedFullAccess).toBe(false)
    expect(playback.data?.reason).toBe('entitlement_revoked')

    await signInUser(DEMO_ACCOUNTS.admin)
    const granted = await grantManualAccess({
      studentId: 'usr_stu_aarav',
      durationDays: 14,
      reason: 'Scholarship access',
    })
    expect(granted.ok).toBe(true)

    const revoked = await revokeStudentAccess({
      studentId: 'usr_stu_aarav',
      reason: 'Trial completed',
    })
    expect(revoked.ok).toBe(true)

    const db = await ensureDatabase()
    const metrics = computeDashboardMetrics(db)
    expect(metrics.refundedPaymentsCount).toBeGreaterThanOrEqual(2)
    expect(db.auditLogs.some((a) => a.action === 'refund.processed')).toBe(true)
    expect(db.auditLogs.some((a) => a.action === 'entitlement.manual_grant')).toBe(true)
    expect(db.auditLogs.some((a) => a.action === 'entitlement.revoked')).toBe(true)
  })
})
