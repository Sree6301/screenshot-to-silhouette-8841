import React, { useMemo, useState } from 'react'
import { CheckCircle2, Clock, Download, RotateCcw, Search, TriangleAlert } from 'lucide-react'
import { AppShell } from '../../components/AppShell'
import { Dialog, DialogContent } from '../../components/ui/overlays'
import { Badge, Button, Card, FieldLabel, Input, NativeSelect, Textarea } from '../../components/ui/primitives'
import { useToast } from '../../components/ui/ToastProvider'
import { useApp } from '../../context/AppContext'
import { downloadCsv, formatCurrency, formatDateTime } from '../../lib/utils'
import { processPaymentRefund } from '../../services/billingService'
import type { Payment, PaymentStatus } from '../../types/models'

function renderPaymentBadge(status: PaymentStatus) {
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

export function AdminPaymentsPage() {
  const { db } = useApp()
  const { pushToast } = useToast()
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentStatus>('all')
  const [refundTarget, setRefundTarget] = useState<Payment | null>(null)
  const [refundReason, setRefundReason] = useState('')
  const [revokeAccess, setRevokeAccess] = useState(true)

  const userMap = useMemo(() => {
    const map = new Map<string, { fullName: string; email: string }>()
    for (const u of db?.users ?? []) {
      map.set(u.id, { fullName: u.fullName, email: u.email })
    }
    return map
  }, [db?.users])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (db?.payments ?? [])
      .filter((p) => (statusFilter === 'all' ? true : p.paymentStatus === statusFilter))
      .filter((p) => {
        if (!q) return true
        const u = userMap.get(p.userId)
        return `${p.razorpayOrderId} ${p.razorpayPaymentId ?? ''} ${u?.fullName ?? ''} ${u?.email ?? ''}`
          .toLowerCase()
          .includes(q)
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  }, [db?.payments, query, statusFilter, userMap])

  if (!db) return null

  const handleExportCsv = () => {
    const headers = [
      'Order ID',
      'Payment ID',
      'Student Name',
      'Student Email',
      'Plan',
      'Method',
      'Amount (INR)',
      'Status',
      'Signature Verified',
      'Webhook Verified',
      'Refund ID',
      'Created At',
    ]
    const rows = filtered.map((p) => {
      const student = userMap.get(p.userId)
      return [
        p.razorpayOrderId,
        p.razorpayPaymentId ?? '',
        student?.fullName ?? 'Unknown',
        student?.email ?? '',
        p.planType,
        p.paymentMethod,
        p.amount,
        p.paymentStatus,
        p.signatureVerified,
        p.webhookVerified,
        p.refundId ?? '',
        p.createdAt,
      ]
    })
    downloadCsv('clearpath-payments-report.csv', headers, rows)
    pushToast({ title: `Exported ${filtered.length} transactions to CSV`, tone: 'success' })
  }

  const handleRefundSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!refundTarget) return
    const res = await processPaymentRefund({
      paymentId: refundTarget.id,
      reason: refundReason,
      revokeEntitlement: revokeAccess,
    })
    if (!res.ok) {
      pushToast({ title: 'Refund failed', description: res.error ?? undefined, tone: 'error' })
      return
    }
    setRefundTarget(null)
    setRefundReason('')
    pushToast({ title: 'Refund processed', description: `Order ${refundTarget.razorpayOrderId} refunded.`, tone: 'success' })
  }

  return (
    <AppShell mode="admin" title="Payment Management">
      <div className="space-y-6">
        <div className="learning-page-heading" style={{ marginBottom: 0 }}>
          <div>
            <span className="learning-eyebrow">REVENUE & LEDGER</span>
            <h1>Transactions & Refunds</h1>
            <p>
              Monitor verified Razorpay orders, webhook status, failed attempts, and process refunds.
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={handleExportCsv} disabled={filtered.length === 0}>
            <Download className="size-4" aria-hidden="true" />
            Export CSV
          </Button>
        </div>

        <Card className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <label htmlFor="admin-payment-search" className="sr-only">
              Search transactions
            </label>
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-[#64748b]" aria-hidden="true" />
            <Input
              id="admin-payment-search"
              type="search"
              placeholder="Search order ID, payment ID, or student…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-9"
            />
          </div>
          <NativeSelect
            aria-label="Filter payment status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="sm:w-48"
          >
            <option value="all">All Statuses</option>
            <option value="successful">Successful</option>
            <option value="pending">Pending</option>
            <option value="failed">Failed</option>
            <option value="refunded">Refunded</option>
          </NativeSelect>
        </Card>

        <Card className="overflow-hidden">
          <div className="table-scroll-container">
            <table className="w-full min-w-[860px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#e2e8f0] bg-[#f8fafc] text-left text-xs font-medium text-[#475569]">
                  <th scope="col" className="px-5 py-3">Order / Payment ID</th>
                  <th scope="col" className="px-4 py-3">Student</th>
                  <th scope="col" className="px-4 py-3">Verification</th>
                  <th scope="col" className="px-4 py-3">Status</th>
                  <th scope="col" className="px-4 py-3 text-right">Amount</th>
                  <th scope="col" className="px-4 py-3 text-right">Date</th>
                  <th scope="col" className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center text-[#64748b]">
                      No transactions match the current filter.
                    </td>
                  </tr>
                ) : (
                  filtered.map((payment) => {
                    const student = userMap.get(payment.userId)
                    return (
                      <tr key={payment.id} className="border-b border-[#e2e8f0] last:border-b-0">
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-[#0f172a] tabular-nums">{payment.razorpayOrderId}</p>
                          <p className="text-xs text-[#64748b] tabular-nums">
                            {payment.razorpayPaymentId ?? 'Pending ID'} · {payment.paymentMethod.toUpperCase()}
                          </p>
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-medium text-[#0f172a]">{student?.fullName ?? 'Unknown'}</p>
                          <p className="text-xs text-[#64748b]">{student?.email}</p>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-[#475569]">
                          <p>Sig: {payment.signatureVerified ? 'Verified' : 'Unverified'}</p>
                          <p>Webhook: {payment.webhookVerified ? 'Verified' : 'Pending'}</p>
                        </td>
                        <td className="px-4 py-3.5">
                          {renderPaymentBadge(payment.paymentStatus)}
                          {payment.refundId && (
                            <p className="mt-1 text-[11px] text-[#475569] tabular-nums">{payment.refundId}</p>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right font-medium text-[#0f172a] tabular-nums">
                          {formatCurrency(payment.amount)}
                        </td>
                        <td className="px-4 py-3.5 text-right text-xs text-[#475569] tabular-nums whitespace-nowrap">
                          {formatDateTime(payment.createdAt)}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          {payment.paymentStatus === 'successful' ? (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => {
                                setRefundTarget(payment)
                                setRefundReason('')
                                setRevokeAccess(true)
                              }}
                            >
                              Refund
                            </Button>
                          ) : (
                            <span className="text-xs text-[#64748b]">No action</span>
                          )}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <Dialog open={Boolean(refundTarget)} onOpenChange={(open) => !open && setRefundTarget(null)}>
        <DialogContent
          title="Process Payment Refund"
          description={
            refundTarget
              ? `Order ${refundTarget.razorpayOrderId} · ${formatCurrency(refundTarget.amount)}`
              : ''
          }
          preventOutsideClose
        >
          <form onSubmit={handleRefundSubmit} className="space-y-4">
            <div>
              <FieldLabel htmlFor="refund-reason" required hint="Stored in the payment record and admin audit log.">
                Refund Reason
              </FieldLabel>
              <Textarea
                id="refund-reason"
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="Duplicate charge, withdrawal request, etc."
                className="mt-1.5"
              />
            </div>
            <label className="flex items-start gap-2.5 text-sm text-[#334155] cursor-pointer">
              <input
                type="checkbox"
                checked={revokeAccess}
                onChange={(e) => setRevokeAccess(e.target.checked)}
                className="mt-1 size-4 accent-[#1d4ed8]"
              />
              <span>Revoke student library entitlement associated with this payment</span>
            </label>
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="secondary" onClick={() => setRefundTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="danger">
                Issue Refund
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </AppShell>
  )
}
