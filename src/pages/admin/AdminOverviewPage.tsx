import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  IndianRupee,
  PlaySquare,
  RefreshCw,
  UserCheck,
  Users,
} from 'lucide-react'
import { AppShell } from '../../components/AppShell'
import { Badge, Button, Card } from '../../components/ui/primitives'
import { useToast } from '../../components/ui/ToastProvider'
import { useApp } from '../../context/AppContext'
import { formatCurrency, formatDate, formatRelativeOrDate } from '../../lib/utils'
import { computeDashboardMetrics } from '../../services/billingService'
import { runYoutubeSync } from '../../services/catalogService'

export function AdminOverviewPage() {
  const { db } = useApp()
  const { pushToast } = useToast()
  const [syncing, setSyncing] = useState(false)

  if (!db) return null
  const metrics = computeDashboardMetrics(db)

  const handleSyncNow = async () => {
    setSyncing(true)
    const res = await runYoutubeSync('manual')
    setSyncing(false)
    if (res.ok && res.data) {
      pushToast({ title: 'YouTube sync completed', description: res.data.message, tone: 'success' })
    } else {
      pushToast({ title: 'YouTube sync failed', description: res.error ?? 'Check channel connection.', tone: 'error' })
    }
  }

  return (
    <AppShell mode="admin" title="Admin Overview">
      <div className="space-y-6">
        <div className="learning-page-heading" style={{ marginBottom: 0 }}>
          <div>
            <span className="learning-eyebrow">ADMIN CONSOLE</span>
            <h1>Platform Overview</h1>
            <p>
              Monitor student registrations, verified payments, revenue, and YouTube synchronization.
            </p>
          </div>
          <Button variant="primary" size="sm" isLoading={syncing} onClick={handleSyncNow} className="learning-primary-button">
            <RefreshCw className="size-4" aria-hidden="true" />
            Sync Now
          </Button>
        </div>

        {/* KPI cards */}
        <section aria-label="Key platform statistics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Card className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-[#475569]">
              <span>Total Registered Students</span>
              <Users className="size-4 text-[#64748b]" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold text-[#0f172a] tabular-nums">{metrics.totalStudents}</p>
            <p className="mt-1 text-xs text-[#64748b]">Active student directory</p>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-[#475569]">
              <span>Active Paid Students</span>
              <UserCheck className="size-4 text-[#15803d]" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold text-[#0f172a] tabular-nums">{metrics.activePaidStudents}</p>
            <p className="mt-1 text-xs text-[#64748b]">Verified active entitlements</p>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-[#475569]">
              <span>Total Videos</span>
              <PlaySquare className="size-4 text-[#1d4ed8]" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold text-[#0f172a] tabular-nums">{metrics.totalVideos}</p>
            <p className="mt-1 text-xs text-[#64748b] tabular-nums">
              {metrics.publishedVideosCount} published · {db.youtubeChannel.pendingFeedQueue.length} pending sync
            </p>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-[#475569]">
              <span>Total Successful Payments</span>
              <CreditCard className="size-4 text-[#15803d]" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold text-[#0f172a] tabular-nums">{metrics.totalSuccessfulPayments}</p>
            <p className="mt-1 text-xs text-[#64748b] tabular-nums">
              {formatCurrency(metrics.totalRevenue)} cumulative revenue
            </p>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-[#475569]">
              <span>Monthly Revenue (30 days)</span>
              <IndianRupee className="size-4 text-[#1d4ed8]" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold text-[#0f172a] tabular-nums">
              {formatCurrency(metrics.monthlyRevenue)}
            </p>
            <p className="mt-1 text-xs text-[#64748b]">Verified captured orders</p>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-[#475569]">
              <span>Failed Transactions</span>
              <AlertTriangle className="size-4 text-[#b91c1c]" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold text-[#0f172a] tabular-nums">{metrics.failedTransactionsCount}</p>
            <p className="mt-1 text-xs text-[#64748b] tabular-nums">
              {metrics.refundedPaymentsCount} refunded · {metrics.pendingPaymentsCount} pending
            </p>
          </Card>
        </section>

        {/* Chart + Sync Status */}
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_1fr]">
          <Card className="p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-[#0f172a]">Monthly Revenue Trend</h2>
                <p className="text-xs text-[#64748b]">Verified Razorpay captures over the last 4 months</p>
              </div>
              <Link to="/admin/payments" className="text-xs font-medium text-[#1d4ed8] hover:underline">
                View Transactions
              </Link>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.monthlySeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="month" tick={{ fill: '#475569', fontSize: 12 }} axisLine={{ stroke: '#cbd5e1' }} tickLine={false} />
                  <YAxis
                    tick={{ fill: '#475569', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `₹${v}`}
                  />
                  <Tooltip
                    formatter={(value) => [formatCurrency(Number(value ?? 0)), 'Revenue']}
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      border: '1px solid #cbd5e1',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="revenue" fill="#1d4ed8" radius={[4, 4, 0, 0]} maxBarSize={56} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-[#0f172a]">YouTube Channel Sync</h2>
                {db.youtubeChannel.connected ? (
                  <Badge tone="green">
                    <CheckCircle2 className="size-3" aria-hidden="true" />
                    Connected
                  </Badge>
                ) : (
                  <Badge tone="red">Disconnected</Badge>
                )}
              </div>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-[#475569]">Channel</dt>
                  <dd className="font-medium text-[#0f172a] truncate">{db.youtubeChannel.channelTitle ?? 'None'}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#475569]">Last Sync</dt>
                  <dd className="text-[#0f172a] tabular-nums">
                    {formatRelativeOrDate(db.youtubeChannel.lastSyncedAt)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#475569]">Auto-Sync</dt>
                  <dd className="text-[#0f172a]">
                    {db.youtubeChannel.autoSyncEnabled
                      ? `Every ${db.youtubeChannel.syncIntervalMinutes}m`
                      : 'Paused'}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#475569]">New Uploads Queued</dt>
                  <dd className="font-semibold text-[#1d4ed8] tabular-nums">
                    {db.youtubeChannel.pendingFeedQueue.length}
                  </dd>
                </div>
              </dl>
            </div>
            <Link to="/admin/youtube" className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#cbd5e1] bg-white px-4 py-2 text-sm font-medium text-[#0f172a] hover:bg-[#f1f5f9]">
              Manage YouTube Integration
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </Card>
        </div>

        {/* Recently registered students */}
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#e2e8f0] px-5 py-4">
            <h2 className="text-base font-semibold text-[#0f172a]">Recently Registered Students</h2>
            <Link to="/admin/students" className="text-xs font-medium text-[#1d4ed8] hover:underline">
              View All Students
            </Link>
          </div>
          <div className="table-scroll-container">
            <table className="w-full min-w-[600px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#e2e8f0] bg-[#f8fafc] text-left text-xs font-medium text-[#475569]">
                  <th scope="col" className="px-5 py-3">Student</th>
                  <th scope="col" className="px-4 py-3">Class</th>
                  <th scope="col" className="px-4 py-3">Account</th>
                  <th scope="col" className="px-5 py-3 text-right">Registered</th>
                </tr>
              </thead>
              <tbody>
                {metrics.recentStudents.map((student) => (
                  <tr key={student.id} className="border-b border-[#e2e8f0] last:border-b-0">
                    <td className="px-5 py-3">
                      <p className="font-medium text-[#0f172a]">{student.fullName}</p>
                      <p className="text-xs text-[#64748b]">{student.email}</p>
                    </td>
                    <td className="px-4 py-3 text-[#475569]">{student.grade}</td>
                    <td className="px-4 py-3">
                      {student.accountStatus === 'active' ? (
                        <Badge tone="green">Active</Badge>
                      ) : (
                        <Badge tone="red">Suspended</Badge>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right text-[#475569] tabular-nums whitespace-nowrap">
                      {formatDate(student.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </AppShell>
  )
}
