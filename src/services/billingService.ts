import { computePaymentSignature, constantTimeEqual } from '../lib/crypto'
import { createId, isFutureTimestamp } from '../lib/utils'
import type {
  AccessType,
  ApiResult,
  Entitlement,
  LocalDatabase,
  Payment,
  PaymentMethod,
  WebhookEvent,
} from '../types/models'
import { resolveAuthenticatedUser } from './authService'
import { appendAuditLog, appendNotification, commitDatabase, ensureDatabase } from './dbStore'

export async function createPaymentOrder(input: {
  planType: Exclude<AccessType, 'manual_grant'>
  paymentMethod: PaymentMethod
}): Promise<ApiResult<Payment>> {
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved) {
    return { ok: false, data: null, error: 'Sign in to purchase access.', code: 'UNAUTHORIZED' }
  }
  if (resolved.user.accountStatus === 'suspended') {
    return { ok: false, data: null, error: 'Suspended accounts cannot complete purchases.', code: 'SUSPENDED' }
  }

  const amount =
    input.planType === 'annual_pass'
      ? db.settings.annualPriceInr
      : db.settings.monthlyPriceInr

  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, data: null, error: 'Plan pricing is misconfigured. Contact administrator.', code: 'VALIDATION_ERROR' }
  }

  const razorpayOrderId = `order_${createId('rzp').slice(4)}`
  const provisionalPaymentId = `pay_${createId('rzp').slice(4)}`
  const expectedSig = await computePaymentSignature(
    razorpayOrderId,
    provisionalPaymentId,
    amount,
    resolved.user.id
  )

  const payment: Payment = {
    id: createId('pmt'),
    userId: resolved.user.id,
    razorpayOrderId,
    razorpayPaymentId: provisionalPaymentId,
    webhookEventId: null,
    signatureExpected: expectedSig,
    signatureReceived: null,
    signatureVerified: false,
    webhookVerified: false,
    planType: input.planType,
    amount,
    currency: 'INR',
    paymentMethod: input.paymentMethod,
    paymentStatus: 'created',
    failureReason: null,
    refundId: null,
    refundStatus: 'none',
    refundReason: null,
    refundedAt: null,
    createdAt: new Date().toISOString(),
    verifiedAt: null,
  }

  const nextDb: LocalDatabase = {
    ...db,
    payments: [payment, ...db.payments],
  }
  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  return { ok: true, data: payment, error: null }
}

/**
 * Simulates the full backend Razorpay verification sequence:
 * 1. Validate webhook event ID presence when webhook verification is enabled
 * 2. Check webhook idempotency (prevent duplicate processing of settled orders/events)
 * 3. Verify payment signature in constant time
 * 4. Activate or extend student entitlement ONLY after verified capture
 */
export async function verifyAndProcessPayment(input: {
  orderId: string
  paymentId: string
  receivedSignature: string
  webhookEventId: string
  outcome: 'captured' | 'failed' | 'pending'
  failureReason?: string
}): Promise<ApiResult<{ payment: Payment; entitlement: Entitlement | null; duplicatePrevented: boolean }>> {
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved) {
    return { ok: false, data: null, error: 'Sign in required to verify payment.', code: 'UNAUTHORIZED' }
  }

  const payment = db.payments.find((p) => p.razorpayOrderId === input.orderId)
  if (!payment) {
    return { ok: false, data: null, error: 'Payment order not found.', code: 'NOT_FOUND' }
  }
  if (payment.userId !== resolved.user.id && resolved.user.role !== 'admin') {
    return { ok: false, data: null, error: 'Order belongs to another account.', code: 'FORBIDDEN' }
  }

  const eventId = input.webhookEventId.trim()
  if (db.settings.webhookVerificationEnabled && input.outcome !== 'pending' && !eventId) {
    return {
      ok: false,
      data: null,
      error: 'Webhook event ID is missing; payment cannot be processed.',
      code: 'VALIDATION_ERROR',
    }
  }

  const duplicateEvent = eventId ? db.webhookEvents.some((evt) => evt.id === eventId) : false
  if (duplicateEvent || payment.paymentStatus === 'successful' || payment.paymentStatus === 'refunded') {
    const existingEnt = db.entitlements.find((e) => e.sourcePaymentId === payment.id) ?? null
    return {
      ok: true,
      data: { payment, entitlement: existingEnt, duplicatePrevented: true },
      error: null,
    }
  }

  const now = new Date()
  const nowIso = now.toISOString()
  const expectedSig = await computePaymentSignature(
    payment.razorpayOrderId,
    input.paymentId,
    payment.amount,
    payment.userId
  )
  const signatureMatches = constantTimeEqual(expectedSig, input.receivedSignature)

  if (input.outcome === 'pending') {
    const updatedPayment: Payment = {
      ...payment,
      razorpayPaymentId: input.paymentId,
      signatureReceived: input.receivedSignature,
      signatureVerified: signatureMatches,
      webhookVerified: false,
      paymentStatus: 'pending',
      failureReason: null,
    }
    const nextDb: LocalDatabase = {
      ...db,
      payments: db.payments.map((p) => (p.id === payment.id ? updatedPayment : p)),
    }
    const saved = commitDatabase(nextDb)
    if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
    return {
      ok: true,
      data: { payment: updatedPayment, entitlement: null, duplicatePrevented: false },
      error: null,
    }
  }

  if (input.outcome === 'failed' || !signatureMatches) {
    const isTampered = input.outcome === 'captured' && !signatureMatches
    const failureReason = isTampered
      ? 'Signature verification failed. Content remains locked.'
      : input.failureReason?.trim() || 'Payment declined by issuing bank.'

    const recordWebhook = Boolean(eventId) && !isTampered
    const updatedPayment: Payment = {
      ...payment,
      razorpayPaymentId: input.paymentId,
      webhookEventId: recordWebhook ? eventId : null,
      signatureReceived: input.receivedSignature,
      signatureVerified: false,
      webhookVerified: recordWebhook && db.settings.webhookVerificationEnabled,
      paymentStatus: 'failed',
      failureReason,
    }

    let nextDb: LocalDatabase = {
      ...db,
      payments: db.payments.map((p) => (p.id === payment.id ? updatedPayment : p)),
    }

    if (recordWebhook) {
      const webhookEvent: WebhookEvent = {
        id: eventId,
        eventType: 'payment.failed',
        razorpayOrderId: payment.razorpayOrderId,
        razorpayPaymentId: input.paymentId,
        payloadSignature: input.receivedSignature,
        processedAt: nowIso,
      }
      nextDb = { ...nextDb, webhookEvents: [webhookEvent, ...db.webhookEvents] }
    }

    nextDb = appendNotification(nextDb, {
      userId: payment.userId,
      audience: 'student',
      type: 'payment_failed',
      title: isTampered ? 'Payment verification rejected' : 'Payment failed',
      message: `${failureReason} Order ${payment.razorpayOrderId} did not unlock access.`,
      linkTo: '/payments',
    })
    nextDb = appendNotification(nextDb, {
      userId: null,
      audience: 'admin',
      type: 'payment_failed',
      title: isTampered ? 'Invalid payment signature rejected' : 'Failed payment recorded',
      message: `Order ${payment.razorpayOrderId} failed: ${failureReason}`,
      linkTo: '/admin/payments',
    })
    const saved = commitDatabase(nextDb)
    if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
    return {
      ok: false,
      data: { payment: updatedPayment, entitlement: null, duplicatePrevented: false },
      error: failureReason,
      code: 'PAYMENT_FAILED',
    }
  }

  const webhookVerified = db.settings.webhookVerificationEnabled && Boolean(eventId)
  const updatedPayment: Payment = {
    ...payment,
    razorpayPaymentId: input.paymentId,
    webhookEventId: eventId || null,
    signatureReceived: input.receivedSignature,
    signatureVerified: true,
    webhookVerified,
    paymentStatus: 'successful',
    failureReason: null,
    verifiedAt: nowIso,
  }

  const existingActive = db.entitlements
    .filter((e) => e.userId === payment.userId && e.status === 'active' && isFutureTimestamp(e.expiresAt))
    .sort((a, b) => Date.parse(b.expiresAt) - Date.parse(a.expiresAt))[0]

  const durationDays = payment.planType === 'annual_pass' ? 365 : 30
  const baseMs = existingActive ? Math.max(now.getTime(), Date.parse(existingActive.expiresAt)) : now.getTime()
  const expiresAt = new Date(baseMs + durationDays * 24 * 60 * 60 * 1000).toISOString()

  const entitlement: Entitlement = {
    id: createId('ent'),
    userId: payment.userId,
    accessType: payment.planType,
    status: 'active',
    startsAt: nowIso,
    expiresAt,
    sourcePaymentId: payment.id,
    grantedByAdminId: null,
    reason: existingActive
      ? `Extended via verified Razorpay ${payment.planType === 'annual_pass' ? 'annual pass' : 'monthly subscription'}`
      : `Verified Razorpay ${payment.planType === 'annual_pass' ? 'annual pass' : 'monthly subscription'} payment`,
    createdAt: nowIso,
    updatedAt: nowIso,
  }

  let nextDb: LocalDatabase = {
    ...db,
    payments: db.payments.map((p) => (p.id === payment.id ? updatedPayment : p)),
    entitlements: [
      entitlement,
      ...db.entitlements.map((e) =>
        e.userId === payment.userId && e.status === 'active'
          ? { ...e, status: 'expired' as const, updatedAt: nowIso }
          : e
      ),
    ],
  }

  if (eventId) {
    const webhookEvent: WebhookEvent = {
      id: eventId,
      eventType: 'payment.captured',
      razorpayOrderId: payment.razorpayOrderId,
      razorpayPaymentId: input.paymentId,
      payloadSignature: input.receivedSignature,
      processedAt: nowIso,
    }
    nextDb = { ...nextDb, webhookEvents: [webhookEvent, ...db.webhookEvents] }
  }

  const payer = db.users.find((u) => u.id === payment.userId)
  nextDb = appendNotification(nextDb, {
    userId: payment.userId,
    audience: 'student',
    type: 'access_activated',
    title: 'Full library access activated',
    message: `Payment ${input.paymentId} verified. All tuition videos are now unlocked.`,
    linkTo: '/library',
  })
  nextDb = appendNotification(nextDb, {
    userId: null,
    audience: 'admin',
    type: 'payment_success',
    title: 'New verified payment',
    message: `${payer?.fullName ?? 'Student'} completed order ${payment.razorpayOrderId} (₹${payment.amount}).`,
    linkTo: '/admin/payments',
  })

  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  return {
    ok: true,
    data: { payment: updatedPayment, entitlement, duplicatePrevented: false },
    error: null,
  }
}

export async function processPaymentRefund(input: {
  paymentId: string
  reason: string
  revokeEntitlement: boolean
}): Promise<ApiResult<Payment>> {
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved || resolved.user.role !== 'admin') {
    return { ok: false, data: null, error: 'Administrator access required.', code: 'FORBIDDEN' }
  }
  const payment = db.payments.find((p) => p.id === input.paymentId)
  if (!payment) return { ok: false, data: null, error: 'Payment record not found.', code: 'NOT_FOUND' }
  if (payment.paymentStatus !== 'successful') {
    return {
      ok: false,
      data: null,
      error: 'Only successful payments can be refunded.',
      code: 'VALIDATION_ERROR',
    }
  }
  const reason = input.reason.trim()
  if (!reason) {
    return { ok: false, data: null, error: 'Enter a refund reason for the audit record.', code: 'VALIDATION_ERROR' }
  }

  const nowIso = new Date().toISOString()
  const refundId = `rfnd_${createId('rzp').slice(4)}`
  const webhookEventId = `evt_rfnd_${createId('wh').slice(3)}`
  const updatedPayment: Payment = {
    ...payment,
    paymentStatus: 'refunded',
    refundId,
    refundStatus: 'processed',
    refundReason: reason,
    refundedAt: nowIso,
  }

  const webhookEvent: WebhookEvent = {
    id: webhookEventId,
    eventType: 'refund.processed',
    razorpayOrderId: payment.razorpayOrderId,
    razorpayPaymentId: payment.razorpayPaymentId,
    payloadSignature: payment.signatureExpected,
    processedAt: nowIso,
  }

  let nextDb: LocalDatabase = {
    ...db,
    payments: db.payments.map((p) => (p.id === payment.id ? updatedPayment : p)),
    webhookEvents: [webhookEvent, ...db.webhookEvents],
    entitlements: input.revokeEntitlement
      ? db.entitlements.map((e) =>
          e.sourcePaymentId === payment.id && e.status === 'active'
            ? { ...e, status: 'revoked' as const, reason: `Revoked after refund ${refundId}`, updatedAt: nowIso }
            : e
        )
      : db.entitlements,
  }

  const payer = db.users.find((u) => u.id === payment.userId)
  nextDb = appendNotification(nextDb, {
    userId: payment.userId,
    audience: 'student',
    type: 'refund',
    title: 'Refund processed',
    message: `Refund ${refundId} for ₹${payment.amount} was processed.${input.revokeEntitlement ? ' Associated library access was revoked.' : ''}`,
    linkTo: '/payments',
  })

  nextDb = appendAuditLog(nextDb, resolved.user, {
    action: 'refund.processed',
    targetType: 'payment',
    targetId: payment.id,
    summary: `Processed refund for ${payer?.fullName ?? 'student'}`,
    details: `Refund ${refundId} (₹${payment.amount}). Reason: ${reason}. Revoked access: ${input.revokeEntitlement ? 'Yes' : 'No'}.`,
  })

  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  return { ok: true, data: updatedPayment, error: null }
}

export function computeDashboardMetrics(db: LocalDatabase) {
  const students = db.users.filter((u) => u.role === 'student')
  const activeStudentIds = new Set(
    students.filter((u) => u.accountStatus === 'active').map((u) => u.id)
  )
  const activePaidStudentIds = new Set(
    db.entitlements
      .filter((e) => e.status === 'active' && isFutureTimestamp(e.expiresAt) && activeStudentIds.has(e.userId))
      .map((e) => e.userId)
  )

  const successfulPayments = db.payments.filter((p) => p.paymentStatus === 'successful')
  const failedPayments = db.payments.filter((p) => p.paymentStatus === 'failed')
  const refundedPayments = db.payments.filter((p) => p.paymentStatus === 'refunded')
  const pendingPayments = db.payments.filter((p) => p.paymentStatus === 'pending')

  const nowMs = Date.now()
  const thirtyDaysAgo = nowMs - 30 * 24 * 60 * 60 * 1000
  const monthlyRevenue = successfulPayments
    .filter((p) => {
      const t = Date.parse(p.createdAt)
      return Number.isFinite(t) && t >= thirtyDaysAgo
    })
    .reduce((sum, p) => sum + p.amount, 0)

  const totalRevenue = successfulPayments.reduce((sum, p) => sum + p.amount, 0)
  const publishedVideos = db.videos.filter((v) => !v.isRemovedFromLibrary && v.visibility === 'published')

  const monthlySeries: Array<{ month: string; revenue: number; payments: number }> = []
  const nowDate = new Date()
  for (let i = 3; i >= 0; i--) {
    const start = new Date(nowDate.getFullYear(), nowDate.getMonth() - i, 1)
    const end = new Date(nowDate.getFullYear(), nowDate.getMonth() - i + 1, 1)
    const label = start.toLocaleDateString('en-IN', { month: 'short' })
    const inMonth = successfulPayments.filter((p) => {
      const t = Date.parse(p.createdAt)
      return Number.isFinite(t) && t >= start.getTime() && t < end.getTime()
    })
    monthlySeries.push({
      month: label,
      revenue: inMonth.reduce((sum, p) => sum + p.amount, 0),
      payments: inMonth.length,
    })
  }

  return {
    totalStudents: students.length,
    activePaidStudents: activePaidStudentIds.size,
    totalVideos: db.videos.filter((v) => !v.isRemovedFromLibrary).length,
    publishedVideosCount: publishedVideos.length,
    totalSuccessfulPayments: successfulPayments.length,
    failedTransactionsCount: failedPayments.length,
    refundedPaymentsCount: refundedPayments.length,
    pendingPaymentsCount: pendingPayments.length,
    monthlyRevenue,
    totalRevenue,
    monthlySeries,
    recentStudents: [...students]
      .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0))
      .slice(0, 5),
    recentPayments: [...db.payments]
      .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0))
      .slice(0, 5),
  }
}
