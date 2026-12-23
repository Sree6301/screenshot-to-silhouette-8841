import { useSearchParams } from 'react-router-dom'
import { CheckCheck } from 'lucide-react'
import { AppShell } from '../../components/AppShell'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/overlays'
import { Badge, Button, Card } from '../../components/ui/primitives'
import { useApp } from '../../context/AppContext'
import { formatDateTime } from '../../lib/utils'
import { markAllNotificationsRead, markNotificationRead } from '../../services/adminService'

export function AdminAuditPage() {
  const { db } = useApp()
  const [searchParams, setSearchParams] = useSearchParams()
  if (!db) return null

  const activeTab = searchParams.get('tab') === 'notifications' ? 'notifications' : 'audit'
  const adminNotifications = db.notifications
    .filter((n) => n.audience === 'admin')
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  const unread = adminNotifications.filter((n) => !n.read).length

  return (
    <AppShell mode="admin" title="Audit Logs">
      <div className="space-y-6">
        <div className="learning-page-heading" style={{ marginBottom: 0 }}>
          <div>
            <span className="learning-eyebrow">SECURITY & ACTIVITY</span>
            <h1>Audit Logs & Alerts</h1>
            <p>
              Review administrative changes, access overrides, refunds, and operational notifications.
            </p>
          </div>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={(value) => {
            const next = new URLSearchParams(searchParams)
            if (value === 'notifications') next.set('tab', 'notifications')
            else next.delete('tab')
            setSearchParams(next, { replace: true })
          }}
          className="space-y-4"
        >
          <TabsList>
            <TabsTrigger value="audit">Activity Logs ({db.auditLogs.length})</TabsTrigger>
            <TabsTrigger value="notifications">
              Admin Alerts {unread > 0 ? `(${unread})` : ''}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="audit">
            <Card className="overflow-hidden">
              <div className="table-scroll-container">
                <table className="w-full min-w-[740px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#e2e8f0] bg-[#f8fafc] text-left text-xs font-medium text-[#475569]">
                      <th scope="col" className="px-5 py-3">Timestamp</th>
                      <th scope="col" className="px-4 py-3">Actor</th>
                      <th scope="col" className="px-4 py-3">Action</th>
                      <th scope="col" className="px-5 py-3">Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {db.auditLogs.map((entry) => (
                      <tr key={entry.id} className="border-b border-[#e2e8f0] last:border-b-0">
                        <td className="px-5 py-3 text-xs text-[#475569] tabular-nums whitespace-nowrap">
                          {formatDateTime(entry.createdAt)}
                        </td>
                        <td className="px-4 py-3 font-medium text-[#0f172a] whitespace-nowrap">{entry.actorName}</td>
                        <td className="px-4 py-3">
                          <Badge tone="neutral">{entry.action}</Badge>
                        </td>
                        <td className="px-5 py-3">
                          <p className="font-medium text-[#0f172a]">{entry.summary}</p>
                          <p className="text-xs text-[#64748b]">{entry.details}</p>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </TabsContent>

          <TabsContent value="notifications" className="space-y-3">
            {unread > 0 && (
              <div className="flex justify-end">
                <Button variant="secondary" size="sm" onClick={() => void markAllNotificationsRead('admin')}>
                  <CheckCheck className="size-4" aria-hidden="true" />
                  Mark All Read
                </Button>
              </div>
            )}
            <Card className="divide-y divide-[#e2e8f0] overflow-hidden">
              {adminNotifications.map((item) => (
                <div
                  key={item.id}
                  className={`p-4 flex items-start justify-between gap-4 ${item.read ? 'bg-white' : 'bg-[#eff6ff]/50'}`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-[#0f172a]">{item.title}</p>
                      {!item.read && <Badge tone="blue">Unread</Badge>}
                    </div>
                    <p className="mt-1 text-sm text-[#475569]">{item.message}</p>
                    <p className="mt-1 text-xs text-[#64748b]">{formatDateTime(item.createdAt)}</p>
                  </div>
                  {!item.read && (
                    <Button variant="ghost" size="sm" onClick={() => void markNotificationRead(item.id)}>
                      Mark Read
                    </Button>
                  )}
                </div>
              ))}
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </AppShell>
  )
}
