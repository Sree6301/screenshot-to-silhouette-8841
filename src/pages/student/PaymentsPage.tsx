import { Link, useSearchParams } from 'react-router-dom'
import { CheckCircle2, Clock, CreditCard, Lock, Printer, RotateCcw, TriangleAlert } from 'lucide-react'
import { AppShell } from '../../components/AppShell'
import { Badge, Button, buttonVariants, Card, EmptyState } from '../../components/ui/primitives'
import { useApp } from '../../context/AppContext'
import { formatCurrency, formatDate, formatDateTime, getSafeReturnPath } from '../../lib/utils'
import type { PaymentStatus } from '../../types/models'

function statusBadge(status: PaymentStatus) {
  switch (status) {
    case 'successful':
      return (
        <Badge tone="green">
          <CheckCircle2 className="size-3" aria-hidden="true" />
          Successful
        </Badge>
      )
    case 'pending':
      return (
        <Badge tone="amber">
          <Clock className="size-3" aria-hidden="true" />
          Pending
        </Badge>
      )
    case 'refunded':
      return (
        <Badge tone="blue">
          <RotateCcw className="size-3" aria-hidden="true" />
          Refunded
        </Badge>
      )
    case 'failed':
      return (
        <Badge tone="red">
          <TriangleAlert className="size-3" aria-hidden="true" />
          Failed
        </Badge>
      )
    default:
      return <Badge tone="neutral">Created</Badge>
  }
}

export function PaymentsPage() {
  const { db, currentUser, activeEntitlement } = useApp()
  const [searchParams, setSearchParams] = useSearchParams()

  if (!db || !currentUser) return null

  const receiptOrderId = searchParams.get('receipt')
  const returnTo = getSafeReturnPath(searchParams.get('returnTo'), { allowedPrefix: '/watch/' })

  const myPayments = db.payments
    .filter((p) => p.userId === currentUser.id)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

  const receiptPayment = receiptOrderId
    ? myPayments.find((p) => p.razorpayOrderId === receiptOrderId) ?? null
    : null

  return (
    <AppShell mode="student" title="Payments">
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-[-0.015em] text-[#0f172a]">
              Payments and Access
            </h1>
            <p className="mt-1 text-sm text-[#475569]">
              Track your current subscription entitlement, verified transaction IDs, and refund status.
            </p>
          </div>
          <Link to="/checkout" className={buttonVariants({ variant: 'primary' })}>
            {activeEntitlement ? 'Renew or Extend Pass' : 'Purchase Access'}
          </Link>
        </div>

        {/* Persistent confirmation receipt card */}
        {receiptPayment && (
          <Card className="p-5 sm:p-6 border-[#bbf7d0] bg-[#f0fdf4]/60">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold text-[#0f172a]">
                    Order Receipt: {receiptPayment.razorpayOrderId}
                  </h2>
                  {statusBadge(receiptPayment.paymentStatus)}
                </div>
                <p className="text-sm text-[#334155]">
                  {receiptPayment.paymentStatus === 'successful'
                    ? 'Payment signature and webhook verified. Full library access is now active.'
                    : receiptPayment.paymentStatus === 'pending'
                      ? 'Order is awaiting webhook confirmation. Access remains locked until verified.'
                      : 'This payment was not completed. Access remains unchanged.'}
                </p>
                <p className="text-xs text-[#475569] tabular-nums">
                  Payment ID: {receiptPayment.razorpayPaymentId ?? 'Not issued'} · Amount: {formatCurrency(receiptPayment.amount)} · {formatDateTime(receiptPayment.createdAt)}
                </p>
              </div>
              <div className="no-print flex flex-wrap items-center gap-2">
                {returnTo && receiptPayment.paymentStatus === 'successful' && (
                  <Link to={returnTo} className={buttonVariants({ variant: 'primary', size: 'sm' })}>
                    Resume Lecture
                  </Link>
                )}
                <Button variant="secondary" size="sm" onClick={() => window.print()}>
                  <Printer className="size-4" aria-hidden="true" />
                  Print Receipt
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSearchParams(new URLSearchParams(), { replace: true })}
                >
                  Dismiss
                </Button>
              </div>
            </div>
          </Card>
        )}

        {/* Current entitlement status */}
        <Card className="p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-[#eff6ff] text-[#1d4ed8]">
              {activeEntitlement ? <CheckCircle2 className="size-5" aria-hidden="true" /> : <Lock className="size-5" aria-hidden="true" />}
            </div>
            <div>
              <p className="text-sm font-semibold text-[#0f172a]">
                {activeEntitlement
                  ? activeEntitlement.accessType === 'annual_pass'
                    ? 'Annual Pass Active'
                    : activeEntitlement.accessType === 'manual_grant'
                      ? 'Administrator Grant Active'
                      : 'Monthly Subscription Active'
                  : 'No Active Paid Pass'}
              </p>
              <p className="mt-0.5 text-sm text-[#475569]">
                {activeEntitlement
                  ? `Valid from ${formatDate(activeEntitlement.startsAt)} through ${formatDate(activeEntitlement.expiresAt)}.`
                  : `You currently have ${db.settings.previewDurationSeconds}-second preview access per lecture.`}
              </p>
            </div>
          </div>
          {activeEntitlement && <Badge tone="green">Unlocked</Badge>}
        </Card>

        {/* Transaction history table */}
        <Card className="overflow-hidden">
          <div className="border-b border-[#e2e8f0] px-5 py-4">
            <h2 className="text-base font-semibold text-[#0f172a]">Transaction History</h2>
          </div>

          {myPayments.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<CreditCard className="size-5" aria-hidden="true" />}
                title="No payments yet"
                description="Completed, failed, and refunded transactions will appear here once you attempt a purchase."
                action={
                  <Link to="/checkout" className={buttonVariants({ variant: 'primary' })}>
                    View Plans
                  </Link>
                }
              />
            </div>
          ) : (
            <div className="table-scroll-container">
              <table className="w-full min-w-[680px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#e2e8f0] bg-[#f8fafc] text-left text-xs font-medium text-[#475569]">
                    <th scope="col" className="px-5 py-3">Order ID</th>
                    <th scope="col" className="px-4 py-3">Plan</th>
                    <th scope="col" className="px-4 py-3">Method</th>
                    <th scope="col" className="px-4 py-3">Status</th>
                    <th scope="col" className="px-4 py-3 text-right">Amount</th>
                    <th scope="col" className="px-4 py-3 text-right">Date</th>
                    <th scope="col" className="px-5 py-3 text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody>
                  {myPayments.map((payment) => (
                    <tr key={payment.id} className="border-b border-[#e2e8f0] last:border-b-0">
                      <td className="px-5 py-3.5">
                        <p className="font-medium text-[#0f172a] tabular-nums">{payment.razorpayOrderId}</p>
                        <p className="text-xs text-[#64748b] tabular-nums">
                          {payment.razorpayPaymentId ?? 'Pending payment ID'}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-[#334155]">
                        {payment.planType === 'annual_pass' ? 'Annual Pass' : 'Monthly'}
                      </td>
                      <td className="px-4 py-3.5 uppercase text-xs font-medium text-[#475569]">
                        {payment.paymentMethod}
                      </td>
                      <td className="px-4 py-3.5">
                        {statusBadge(payment.paymentStatus)}
                        {payment.refundId && (
                          <p className="mt-1 text-[11px] text-[#475569] tabular-nums">Refund: {payment.refundId}</p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right font-medium text-[#0f172a] tabular-nums">
                        {formatCurrency(payment.amount)}
                      </td>
                      <td className="px-4 py-3.5 text-right text-[#475569] tabular-nums whitespace-nowrap">
                        {formatDate(payment.createdAt)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setSearchParams({ receipt: payment.razorpayOrderId }, { replace: true })
                          }
                        >
                          View
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  )
}
