import React, { useMemo, useState } from 'react'
import { Ban, CheckCircle2, Eye, KeyRound, Search, ShieldOff } from 'lucide-react'
import { AppShell } from '../../components/AppShell'
import { Dialog, DialogContent } from '../../components/ui/overlays'
import { Badge, Button, Card, FieldLabel, Input, Textarea } from '../../components/ui/primitives'
import { useToast } from '../../components/ui/ToastProvider'
import { useApp } from '../../context/AppContext'
import { formatCurrency, formatDate } from '../../lib/utils'
import {
  grantManualAccess,
  revokeStudentAccess,
  setStudentSuspension,
} from '../../services/adminService'
import { getActiveEntitlementForUser } from '../../services/catalogService'
import { toPublicUser } from '../../services/dbStore'
import type { PublicUser } from '../../types/models'

export function AdminStudentsPage() {
  const { db, currentUser } = useApp()
  const { pushToast } = useToast()
  const [query, setQuery] = useState('')
  const [selectedStudent, setSelectedStudent] = useState<PublicUser | null>(null)
  const [actionMode, setActionMode] = useState<'view' | 'grant' | 'revoke' | 'suspend' | 'restore'>('view')
  const [durationDays, setDurationDays] = useState('30')
  const [reason, setReason] = useState('')

  const students = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (db?.users ?? [])
      .filter((u) => u.role === 'student')
      .map(toPublicUser)
      .filter((u) => !q || `${u.fullName} ${u.email} ${u.grade}`.toLowerCase().includes(q))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  }, [db?.users, query])

  if (!db || !currentUser) return null

  const openModal = (student: PublicUser, mode: typeof actionMode) => {
    setSelectedStudent(student)
    setActionMode(mode)
    setReason('')
    setDurationDays('30')
  }

  const handleActionSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!selectedStudent) return

    if (actionMode === 'grant') {
      const parsedDays = Number(durationDays)
      if (!Number.isFinite(parsedDays) || parsedDays < 1) {
        pushToast({ title: 'Invalid duration', description: 'Enter at least 1 day.', tone: 'error' })
        return
      }
      const res = await grantManualAccess({
        studentId: selectedStudent.id,
        durationDays: parsedDays,
        reason,
      })
      if (!res.ok) {
        pushToast({ title: 'Could not grant access', description: res.error ?? undefined, tone: 'error' })
        return
      }
      pushToast({ title: `Access granted to ${selectedStudent.fullName}`, tone: 'success' })
    } else if (actionMode === 'revoke') {
      const res = await revokeStudentAccess({ studentId: selectedStudent.id, reason })
      if (!res.ok) {
        pushToast({ title: 'Could not revoke access', description: res.error ?? undefined, tone: 'error' })
        return
      }
      pushToast({ title: `Access revoked for ${selectedStudent.fullName}`, tone: 'info' })
    } else if (actionMode === 'suspend' || actionMode === 'restore') {
      const res = await setStudentSuspension({
        studentId: selectedStudent.id,
        suspend: actionMode === 'suspend',
        reason,
      })
      if (!res.ok) {
        pushToast({ title: 'Action failed', description: res.error ?? undefined, tone: 'error' })
        return
      }
      pushToast({
        title: actionMode === 'suspend' ? `Suspended ${selectedStudent.fullName}` : `Restored ${selectedStudent.fullName}`,
        tone: 'success',
      })
    }
    setSelectedStudent(null)
  }

  const studentPayments = selectedStudent
    ? db.payments.filter((p) => p.userId === selectedStudent.id)
    : []
  const studentEntitlement = selectedStudent
    ? getActiveEntitlementForUser(db, selectedStudent.id)
    : null

  return (
    <AppShell mode="admin" title="Student Management">
      <div className="space-y-6">
        <div className="learning-page-heading" style={{ marginBottom: 0 }}>
          <div>
            <span className="learning-eyebrow">DIRECTORY & ACCESS</span>
            <h1>Students</h1>
            <p>
              Inspect accounts, review payment history, suspend or restore access, and grant entitlements with an audit record.
            </p>
          </div>
        </div>

        <Card className="p-4">
          <div className="relative max-w-md">
            <label htmlFor="admin-student-search" className="sr-only">
              Search students
            </label>
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-[#64748b]" aria-hidden="true" />
            <Input
              id="admin-student-search"
              type="search"
              placeholder="Search name, email, or class…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-9"
            />
          </div>
        </Card>

        <Card className="overflow-hidden">
          <div className="table-scroll-container">
            <table className="w-full min-w-[820px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#e2e8f0] bg-[#f8fafc] text-left text-xs font-medium text-[#475569]">
                  <th scope="col" className="px-5 py-3">Student</th>
                  <th scope="col" className="px-4 py-3">Class</th>
                  <th scope="col" className="px-4 py-3">Account</th>
                  <th scope="col" className="px-4 py-3">Library Access</th>
                  <th scope="col" className="px-4 py-3 text-right">Joined</th>
                  <th scope="col" className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {students.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-[#64748b]">
                      No students match "{query}".
                    </td>
                  </tr>
                ) : (
                  students.map((student) => {
                    const active = getActiveEntitlementForUser(db, student.id)
                    return (
                      <tr key={student.id} className="border-b border-[#e2e8f0] last:border-b-0">
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-[#0f172a]">{student.fullName}</p>
                          <p className="text-xs text-[#64748b]">{student.email}</p>
                        </td>
                        <td className="px-4 py-3.5 text-[#334155]">{student.grade}</td>
                        <td className="px-4 py-3.5">
                          {student.accountStatus === 'active' ? (
                            <Badge tone="green">Active</Badge>
                          ) : (
                            <Badge tone="red">Suspended</Badge>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          {active ? (
                            <div>
                              <Badge tone="blue">Unlocked</Badge>
                              <p className="mt-1 text-[11px] text-[#64748b] tabular-nums">
                                Until {formatDate(active.expiresAt)}
                              </p>
                            </div>
                          ) : (
                            <Badge tone="neutral">Preview Only</Badge>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right tabular-nums text-[#475569] whitespace-nowrap">
                          {formatDate(student.createdAt)}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button variant="ghost" size="icon" aria-label={`View ${student.fullName}`} onClick={() => openModal(student, 'view')}>
                              <Eye className="size-4" aria-hidden="true" />
                            </Button>
                            {active ? (
                              <Button variant="ghost" size="icon" aria-label={`Revoke access for ${student.fullName}`} onClick={() => openModal(student, 'revoke')}>
                                <ShieldOff className="size-4 text-[#b45309]" aria-hidden="true" />
                              </Button>
                            ) : (
                              <Button variant="ghost" size="icon" aria-label={`Grant access to ${student.fullName}`} onClick={() => openModal(student, 'grant')}>
                                <KeyRound className="size-4 text-[#1d4ed8]" aria-hidden="true" />
                              </Button>
                            )}
                            {student.accountStatus === 'active' ? (
                              <Button variant="ghost" size="icon" aria-label={`Suspend ${student.fullName}`} onClick={() => openModal(student, 'suspend')}>
                                <Ban className="size-4 text-[#b91c1c]" aria-hidden="true" />
                              </Button>
                            ) : (
                              <Button variant="ghost" size="icon" aria-label={`Restore ${student.fullName}`} onClick={() => openModal(student, 'restore')}>
                                <CheckCircle2 className="size-4 text-[#15803d]" aria-hidden="true" />
                              </Button>
                            )}
                          </div>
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

      <Dialog open={Boolean(selectedStudent)} onOpenChange={(open) => !open && setSelectedStudent(null)}>
        <DialogContent
          title={
            actionMode === 'view'
              ? selectedStudent?.fullName ?? 'Student Details'
              : actionMode === 'grant'
                ? 'Grant Manual Access'
                : actionMode === 'revoke'
                  ? 'Revoke Library Access'
                  : actionMode === 'suspend'
                    ? 'Suspend Student Account'
                    : 'Restore Student Account'
          }
          description={selectedStudent?.email}
          preventOutsideClose={actionMode !== 'view'}
        >
          {selectedStudent && actionMode === 'view' && (
            <div className="space-y-4 text-sm">
              <dl className="grid grid-cols-2 gap-3 rounded-lg bg-[#f8fafc] border border-[#e2e8f0] p-3.5">
                <div>
                  <dt className="text-xs text-[#64748b]">Class</dt>
                  <dd className="font-medium text-[#0f172a]">{selectedStudent.grade}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[#64748b]">Email Verified</dt>
                  <dd className="font-medium text-[#0f172a]">{selectedStudent.emailVerified ? 'Yes' : 'Pending'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[#64748b]">Phone</dt>
                  <dd className="font-medium text-[#0f172a]">{selectedStudent.phone || 'Not provided'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[#64748b]">Access</dt>
                  <dd className="font-medium text-[#0f172a]">
                    {studentEntitlement ? `Active until ${formatDate(studentEntitlement.expiresAt)}` : 'Preview only'}
                  </dd>
                </div>
              </dl>

              {selectedStudent.suspensionReason && (
                <div className="rounded-lg border border-[#fecaca] bg-[#fef2f2] p-3 text-xs text-[#991b1b]">
                  Suspension reason: {selectedStudent.suspensionReason}
                </div>
              )}

              <div>
                <h3 className="font-semibold text-[#0f172a] mb-2">Payment History ({studentPayments.length})</h3>
                {studentPayments.length === 0 ? (
                  <p className="text-xs text-[#64748b]">No payment attempts recorded yet.</p>
                ) : (
                  <ul className="divide-y divide-[#e2e8f0] rounded-lg border border-[#e2e8f0]">
                    {studentPayments.map((p) => (
                      <li key={p.id} className="flex items-center justify-between px-3 py-2 text-xs">
                        <span className="tabular-nums text-[#0f172a]">{p.razorpayOrderId}</span>
                        <span className="capitalize text-[#475569]">{p.paymentStatus}</span>
                        <span className="font-medium tabular-nums">{formatCurrency(p.amount)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button variant="secondary" onClick={() => setSelectedStudent(null)}>
                  Close
                </Button>
              </div>
            </div>
          )}

          {selectedStudent && actionMode !== 'view' && (
            <form onSubmit={handleActionSubmit} className="space-y-4">
              {actionMode === 'grant' && (
                <div>
                  <FieldLabel htmlFor="grant-days" required>
                    Duration (Days)
                  </FieldLabel>
                  <Input
                    id="grant-days"
                    inputMode="numeric"
                    value={durationDays}
                    onChange={(e) => setDurationDays(e.target.value.replace(/\D/g, ''))}
                    className="mt-1.5 tabular-nums w-32"
                  />
                </div>
              )}
              <div>
                <FieldLabel htmlFor="audit-reason" required={actionMode !== 'restore'} hint="Recorded permanently in the admin audit log.">
                  Audit Reason
                </FieldLabel>
                <Textarea
                  id="audit-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Enter reason for this account action…"
                  className="mt-1.5"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <Button variant="secondary" onClick={() => setSelectedStudent(null)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant={actionMode === 'suspend' || actionMode === 'revoke' ? 'danger' : 'primary'}
                >
                  {actionMode === 'grant'
                    ? 'Grant Access'
                    : actionMode === 'revoke'
                      ? 'Revoke Access'
                      : actionMode === 'suspend'
                        ? 'Suspend Account'
                        : 'Restore Account'}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </AppShell>
  )
}
