import { Link } from 'react-router-dom'
import { Bell, CheckCheck } from 'lucide-react'
import { AppShell } from '../../components/AppShell'
import { Badge, Button, Card, EmptyState } from '../../components/ui/primitives'
import { useApp } from '../../context/AppContext'
import { formatRelativeOrDate } from '../../lib/utils'
import { markAllNotificationsRead, markNotificationRead } from '../../services/adminService'

export function NotificationsPage() {
  const { db, currentUser } = useApp()

  if (!db || !currentUser) return null

  const items = db.notifications
    .filter((n) => n.audience === 'student' && n.userId === currentUser.id)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

  const unreadCount = items.filter((n) => !n.read).length

  return (
    <AppShell mode="student" title="Notifications">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-[-0.015em] text-[#0f172a]">Notifications</h1>
            <p className="mt-1 text-sm text-[#475569]">
              Payment receipts, access updates, and newly synced lecture alerts.
            </p>
          </div>
          {unreadCount > 0 && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void markAllNotificationsRead('student')}
            >
              <CheckCheck className="size-4" aria-hidden="true" />
              Mark All Read
            </Button>
          )}
        </div>

        {items.length === 0 ? (
          <EmptyState
            icon={<Bell className="size-5" aria-hidden="true" />}
            title="You are all caught up"
            description="Notifications for payments, new uploads, and account updates will appear here."
          />
        ) : (
          <Card className="divide-y divide-[#e2e8f0] overflow-hidden">
            {items.map((item) => (
              <div
                key={item.id}
                className={`p-4 sm:p-5 flex items-start justify-between gap-4 ${item.read ? 'bg-white' : 'bg-[#eff6ff]/50'}`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold text-[#0f172a]">{item.title}</h2>
                    {!item.read && <Badge tone="blue">Unread</Badge>}
                  </div>
                  <p className="text-sm text-[#475569] text-pretty">{item.message}</p>
                  <p className="text-xs text-[#64748b]">{formatRelativeOrDate(item.createdAt)}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Link
                    to={item.linkTo}
                    onClick={() => void markNotificationRead(item.id)}
                    className="text-xs font-medium text-[#1d4ed8] hover:underline whitespace-nowrap"
                  >
                    Open
                  </Link>
                  {!item.read && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void markNotificationRead(item.id)}
                    >
                      Mark Read
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </Card>
        )}
      </div>
    </AppShell>
  )
}
