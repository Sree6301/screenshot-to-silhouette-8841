import React, { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  Building2,
  CheckCircle2,
  CreditCard,
  Lock,
  ShieldCheck,
  Smartphone,
  TriangleAlert,
} from 'lucide-react'
import { AppShell } from '../../components/AppShell'
import { Dialog, DialogContent } from '../../components/ui/overlays'
import { Badge, Button, buttonVariants, Card, FieldLabel, Input } from '../../components/ui/primitives'
import { useToast } from '../../components/ui/ToastProvider'
import { useApp } from '../../context/AppContext'
import { computePaymentSignature } from '../../lib/crypto'
import { createId, formatCurrency, getSafeReturnPath } from '../../lib/utils'
import { createPaymentOrder, verifyAndProcessPayment } from '../../services/billingService'
import type { AccessType, Payment, PaymentMethod } from '../../types/models'

export function CheckoutPage() {
  const { db, currentUser, activeEntitlement } = useApp()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { pushToast } = useToast()

  const returnTo = getSafeReturnPath(searchParams.get('returnTo'), { allowedPrefix: '/watch/' })
  const mountedRef = useRef(true)
  const delayTimerRef = useRef<number | null>(null)
  const [planType, setPlanType] = useState<Exclude<AccessType, 'manual_grant'>>('annual_pass')
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi')
  const [upiId, setUpiId] = useState('student@okhdfcbank')
  const [cardLast4, setCardLast4] = useState('4242')
  const [bankName, setBankName] = useState('HDFC Bank')
  const [creatingOrder, setCreatingOrder] = useState(false)
  const [activeOrder, setActiveOrder] = useState<Payment | null>(null)
  const [verifying, setVerifying] = useState(false)
  const [checkoutError, setCheckoutError] = useState('')
  const [verificationStep, setVerificationStep] = useState<string>('')

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (delayTimerRef.current !== null) window.clearTimeout(delayTimerRef.current)
    }
  }, [])

  if (!db || !currentUser) return null

  const amount =
    planType === 'annual_pass'
      ? db.settings.annualPriceInr
      : db.settings.monthlyPriceInr

  const handleCreateOrder = async (event: React.FormEvent) => {
    event.preventDefault()
    setCheckoutError('')
    setCreatingOrder(true)
    try {
      const res = await createPaymentOrder({ planType, paymentMethod })
      if (!mountedRef.current) return
      if (!res.ok || !res.data) {
        setCheckoutError(res.error ?? 'Could not create payment order.')
        return
      }
      setActiveOrder(res.data)
    } catch (error) {
      if (!mountedRef.current) return
      setCheckoutError(error instanceof Error ? error.message : 'Could not create payment order.')
    } finally {
      if (mountedRef.current) setCreatingOrder(false)
    }
  }

  const runVerificationOutcome = async (outcome: 'captured' | 'failed' | 'pending' | 'tampered') => {
    if (!activeOrder) return
    if (!activeOrder.razorpayPaymentId) {
      setCheckoutError('Order payment reference is missing. Cancel and create a new order.')
      return
    }
    setVerifying(true)
    setCheckoutError('')
    setVerificationStep('Step 1 of 3: Checking payment signature')

    try {
      const paymentId = activeOrder.razorpayPaymentId
      const webhookEventId = `evt_${createId('wh').slice(4)}`

      const validSignature = await computePaymentSignature(
        activeOrder.razorpayOrderId,
        paymentId,
        activeOrder.amount,
        activeOrder.userId
      )
      const submittedSignature = outcome === 'tampered' ? `${validSignature.slice(0, -4)}0000` : validSignature

      await new Promise<void>((resolve) => {
        delayTimerRef.current = window.setTimeout(() => {
          delayTimerRef.current = null
          resolve()
        }, 250)
      })
      if (!mountedRef.current) return
      setVerificationStep('Step 2 of 3: Verifying webhook event idempotency')

      const res = await verifyAndProcessPayment({
        orderId: activeOrder.razorpayOrderId,
        paymentId,
        receivedSignature: submittedSignature,
        webhookEventId,
        outcome: outcome === 'tampered' ? 'captured' : outcome,
        failureReason:
          outcome === 'failed'
            ? 'Bank declined the payment request. No funds were charged.'
            : undefined,
      })
      if (!mountedRef.current) return

      if (outcome === 'pending' && res.ok) {
        setActiveOrder(null)
        pushToast({
          title: 'Payment marked pending',
          description: 'Access remains locked until the verified webhook confirms capture.',
          tone: 'info',
        })
        navigate(`/payments?receipt=${encodeURIComponent(activeOrder.razorpayOrderId)}`)
        return
      }

      if (!res.ok || !res.data) {
        setActiveOrder(null)
        setCheckoutError(res.error ?? 'Payment verification failed. Access remains locked.')
        pushToast({
          title: 'Payment failed',
          description: res.error ?? 'Your video library remains locked.',
          tone: 'error',
        })
        return
      }

      if (res.data.duplicatePrevented && res.data.payment.paymentStatus !== 'successful') {
        setActiveOrder(null)
        setCheckoutError(`Order ${activeOrder.razorpayOrderId} is already in status "${res.data.payment.paymentStatus}".`)
        return
      }

      setActiveOrder(null)
      pushToast({
        title: res.data.duplicatePrevented
          ? 'Order already processed'
          : 'Payment verified and access unlocked',
        description: `Order ${activeOrder.razorpayOrderId} is confirmed.`,
        tone: 'success',
      })

      if (returnTo) {
        navigate(`/payments?receipt=${encodeURIComponent(activeOrder.razorpayOrderId)}&returnTo=${encodeURIComponent(returnTo)}`)
      } else {
        navigate(`/payments?receipt=${encodeURIComponent(activeOrder.razorpayOrderId)}`)
      }
    } catch (error) {
      if (!mountedRef.current) return
      setActiveOrder(null)
      const message = error instanceof Error ? error.message : 'Unexpected verification error.'
      setCheckoutError(message)
      pushToast({ title: 'Payment verification error', description: message, tone: 'error' })
    } finally {
      if (mountedRef.current) {
        setVerificationStep('')
        setVerifying(false)
      }
    }
  }

  return (
    <AppShell mode="student" title="Purchase Access">
      <div className="mx-auto max-w-4xl space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.015em] text-[#0f172a]">
            Unlock Full Video Library
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            One verified payment unlocks every lecture across all subjects and future auto-synced uploads.
          </p>
        </div>

        {activeEntitlement && (
          <div className="rounded-xl border border-[#bbf7d0] bg-[#f0fdf4] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm text-[#166534]">
              <CheckCircle2 className="size-5 shrink-0" aria-hidden="true" />
              <span>You already have active full library access. Purchasing again will start a fresh term.</span>
            </div>
            <Link to="/library" className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
              Open Library
            </Link>
          </div>
        )}

        {checkoutError && (
          <div role="alert" className="rounded-xl border border-[#fecaca] bg-[#fef2f2] p-4 flex items-start gap-3 text-sm text-[#991b1b]">
            <TriangleAlert className="size-5 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-medium">Access was not unlocked</p>
              <p className="mt-0.5">{checkoutError}</p>
            </div>
          </div>
        )}

        <form onSubmit={handleCreateOrder} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-6">
            {/* Step 1: Plan selection */}
            <Card className="p-5 sm:p-6">
              <fieldset>
                <legend className="text-base font-semibold text-[#0f172a]">1. Choose Access Plan</legend>
                <div className="mt-4 space-y-3">
                  <label
                    className={`flex items-start justify-between gap-4 rounded-xl border p-4 cursor-pointer transition-colors duration-150 ${
                      planType === 'annual_pass'
                        ? 'border-[#1d4ed8] bg-[#eff6ff]'
                        : 'border-[#e2e8f0] bg-white hover:bg-[#f8fafc]'
                    }`}
                  >
                    <span className="flex items-start gap-3">
                      <input
                        type="radio"
                        name="planType"
                        value="annual_pass"
                        checked={planType === 'annual_pass'}
                        onChange={() => setPlanType('annual_pass')}
                        className="mt-1 size-4 accent-[#1d4ed8]"
                      />
                      <span>
                        <span className="flex items-center gap-2 font-semibold text-[#0f172a]">
                          Annual Pass
                          <Badge tone="blue">Best Value</Badge>
                        </span>
                        <span className="mt-1 block text-xs text-[#475569]">
                          365 days of unlimited access to all subjects, new synced videos, and progress history.
                        </span>
                      </span>
                    </span>
                    <span className="text-right shrink-0">
                      <span className="block text-lg font-bold text-[#0f172a] tabular-nums">
                        {formatCurrency(db.settings.annualPriceInr)}
                      </span>
                      <span className="text-xs text-[#64748b]">one-time</span>
                    </span>
                  </label>

                  <label
                    className={`flex items-start justify-between gap-4 rounded-xl border p-4 cursor-pointer transition-colors duration-150 ${
                      planType === 'monthly_subscription'
                        ? 'border-[#1d4ed8] bg-[#eff6ff]'
                        : 'border-[#e2e8f0] bg-white hover:bg-[#f8fafc]'
                    }`}
                  >
                    <span className="flex items-start gap-3">
                      <input
                        type="radio"
                        name="planType"
                        value="monthly_subscription"
                        checked={planType === 'monthly_subscription'}
                        onChange={() => setPlanType('monthly_subscription')}
                        className="mt-1 size-4 accent-[#1d4ed8]"
                      />
                      <span>
                        <span className="font-semibold text-[#0f172a]">Monthly Subscription</span>
                        <span className="mt-1 block text-xs text-[#475569]">
                          30 days of full library access with no repeat payments during the active month.
                        </span>
                      </span>
                    </span>
                    <span className="text-right shrink-0">
                      <span className="block text-lg font-bold text-[#0f172a] tabular-nums">
                        {formatCurrency(db.settings.monthlyPriceInr)}
                      </span>
                      <span className="text-xs text-[#64748b]">/ month</span>
                    </span>
                  </label>
                </div>
              </fieldset>
            </Card>

            {/* Step 2: Payment method */}
            <Card className="p-5 sm:p-6">
              <fieldset>
                <legend className="text-base font-semibold text-[#0f172a]">2. Payment Method (Razorpay Sandbox)</legend>
                <div className="mt-4 space-y-2.5">
                  {[
                    { value: 'upi' as const, label: 'UPI', desc: 'GPay, PhonePe, Paytm, or BHIM', icon: Smartphone },
                    { value: 'card' as const, label: 'Debit / Credit Card', desc: 'Visa, Mastercard, RuPay', icon: CreditCard },
                    { value: 'netbanking' as const, label: 'Netbanking', desc: 'Major Indian banks', icon: Building2 },
                  ].map((option) => {
                    const Icon = option.icon
                    return (
                      <label
                        key={option.value}
                        className={`flex items-center gap-3 rounded-xl border p-3.5 cursor-pointer ${
                          paymentMethod === option.value
                            ? 'border-[#1d4ed8] bg-[#eff6ff]'
                            : 'border-[#e2e8f0] bg-white hover:bg-[#f8fafc]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="paymentMethod"
                          value={option.value}
                          checked={paymentMethod === option.value}
                          onChange={() => setPaymentMethod(option.value)}
                          className="size-4 accent-[#1d4ed8]"
                        />
                        <Icon className="size-4 text-[#475569] shrink-0" aria-hidden="true" />
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-[#0f172a]">{option.label}</span>
                          <span className="block text-xs text-[#64748b]">{option.desc}</span>
                        </span>
                      </label>
                    )
                  })}
                </div>

                <div className="mt-4 max-w-sm">
                  {paymentMethod === 'upi' && (
                    <div>
                      <FieldLabel htmlFor="upi-id" hint="Simulated address, never charged.">
                        UPI ID
                      </FieldLabel>
                      <Input
                        id="upi-id"
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value)}
                        className="mt-1.5"
                        placeholder="name@okbank"
                      />
                    </div>
                  )}
                  {paymentMethod === 'card' && (
                    <div>
                      <FieldLabel htmlFor="card-last4" hint="Enter any 4 demo digits. Real cards are never collected here.">
                        Test Card Ending Digits
                      </FieldLabel>
                      <Input
                        id="card-last4"
                        inputMode="numeric"
                        value={cardLast4}
                        onChange={(e) => setCardLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        className="mt-1.5 w-32 tabular-nums"
                      />
                    </div>
                  )}
                  {paymentMethod === 'netbanking' && (
                    <div>
                      <FieldLabel htmlFor="bank-select">Select Bank</FieldLabel>
                      <select
                        id="bank-select"
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                        className="mt-1.5 w-full min-h-10 rounded-lg border border-[#94a3b8] bg-white px-3 py-2 text-sm text-[#0f172a]"
                      >
                        <option>HDFC Bank</option>
                        <option>ICICI Bank</option>
                        <option>State Bank of India</option>
                        <option>Axis Bank</option>
                      </select>
                    </div>
                  )}
                </div>
              </fieldset>
            </Card>
          </div>

          {/* Order summary */}
          <div className="space-y-4">
            <Card className="p-5 sm:p-6 sticky top-20">
              <h2 className="text-base font-semibold text-[#0f172a]">Order Summary</h2>
              <dl className="mt-4 space-y-2.5 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-[#475569]">Plan</dt>
                  <dd className="font-medium text-[#0f172a]">
                    {planType === 'annual_pass' ? 'Annual Pass (365 days)' : 'Monthly (30 days)'}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[#475569]">Account</dt>
                  <dd className="truncate font-medium text-[#0f172a]">{currentUser.email}</dd>
                </div>
                <div className="flex justify-between gap-3 border-t border-[#e2e8f0] pt-3 text-base">
                  <dt className="font-semibold text-[#0f172a]">Total Payable</dt>
                  <dd className="font-bold text-[#0f172a] tabular-nums">{formatCurrency(amount)}</dd>
                </div>
              </dl>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                isLoading={creatingOrder}
                className="mt-5 w-full"
              >
                <Lock className="size-4" aria-hidden="true" />
                Proceed to Razorpay
              </Button>

              <div className="mt-4 rounded-lg bg-[#f8fafc] border border-[#e2e8f0] p-3 text-xs text-[#475569] space-y-1.5">
                <p className="flex items-center gap-1.5 font-medium text-[#0f172a]">
                  <ShieldCheck className="size-4 text-[#15803d] shrink-0" aria-hidden="true" />
                  Verification pipeline
                </p>
                <p>
                  Key ID: <code className="text-[11px]">{db.settings.razorpayKeyId}</code>
                </p>
                <p>
                  Access activates only after order creation, SHA-256 signature verification, and webhook idempotency confirmation.
                </p>
              </div>
            </Card>
          </div>
        </form>
      </div>

      {/* Simulated Razorpay checkout gateway modal */}
      <Dialog open={Boolean(activeOrder)} onOpenChange={(open) => !open && !verifying && setActiveOrder(null)}>
        <DialogContent
          title="Simulated Razorpay Checkout"
          description={
            activeOrder
              ? `Order ${activeOrder.razorpayOrderId} · ${formatCurrency(activeOrder.amount)} via ${activeOrder.paymentMethod.toUpperCase()}`
              : ''
          }
          preventOutsideClose
        >
          {activeOrder && (
            <div className="space-y-4">
              <div className="rounded-lg border border-[#e2e8f0] bg-[#f8fafc] p-3.5 text-xs text-[#475569] space-y-1">
                <p>
                  <span className="font-medium text-[#0f172a]">Student:</span> {currentUser.fullName} ({currentUser.email})
                </p>
                <p className="tabular-nums">
                  <span className="font-medium text-[#0f172a]">Payment ID:</span> {activeOrder.razorpayPaymentId}
                </p>
                <p>
                  Choose an outcome below to test the full verification and entitlement state machine locally.
                </p>
              </div>

              {verificationStep && (
                <p role="status" className="text-xs font-medium text-[#1e40af]">
                  {verificationStep}
                </p>
              )}

              <div className="space-y-2.5">
                <Button
                  variant="primary"
                  size="lg"
                  isLoading={verifying}
                  onClick={() => runVerificationOutcome('captured')}
                  className="w-full"
                >
                  Complete Payment (Verified Capture)
                </Button>
                <Button
                  variant="secondary"
                  size="md"
                  isLoading={verifying}
                  onClick={() => runVerificationOutcome('pending')}
                  className="w-full"
                >
                  Simulate Pending Webhook (Stays Locked)
                </Button>
                <Button
                  variant="secondary"
                  size="md"
                  isLoading={verifying}
                  onClick={() => runVerificationOutcome('tampered')}
                  className="w-full"
                >
                  Simulate Invalid Signature (Rejected)
                </Button>
                <Button
                  variant="danger"
                  size="md"
                  isLoading={verifying}
                  onClick={() => runVerificationOutcome('failed')}
                  className="w-full"
                >
                  Simulate Bank Failure (No Unlock)
                </Button>
              </div>

              <div className="flex justify-end pt-2">
                <Button variant="ghost" size="sm" onClick={() => setActiveOrder(null)} disabled={verifying}>
                  Cancel Checkout
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </AppShell>
  )
}
