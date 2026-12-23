import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { RequireAdmin, RequireAuth } from './components/RouteGuards'
import { Skeleton } from './components/ui/primitives'
import { ToastProvider } from './components/ui/ToastProvider'
import { AppProvider } from './context/AppContext'
import { ForgotPasswordPage, LoginPage, SignUpPage, VerifyEmailPage } from './pages/auth/AuthPages'
import { CheckoutPage } from './pages/student/CheckoutPage'
import { HistoryPage } from './pages/student/HistoryPage'
import { NotificationsPage } from './pages/student/NotificationsPage'
import { PaymentsPage } from './pages/student/PaymentsPage'
import { ProfilePage } from './pages/student/ProfilePage'
import { SavedLessonsPage } from './pages/student/SavedLessonsPage'
import { StudentDashboardPage } from './pages/student/StudentDashboardPage'
import { VideoLibraryPage } from './pages/student/VideoLibraryPage'
import { WatchPage } from './pages/student/WatchPage'

const AdminOverviewPage = lazy(() =>
  import('./pages/admin/AdminOverviewPage').then((m) => ({ default: m.AdminOverviewPage }))
)
const AdminVideosPage = lazy(() =>
  import('./pages/admin/AdminVideosPage').then((m) => ({ default: m.AdminVideosPage }))
)
const AdminYoutubePage = lazy(() =>
  import('./pages/admin/AdminYoutubePage').then((m) => ({ default: m.AdminYoutubePage }))
)
const AdminStudentsPage = lazy(() =>
  import('./pages/admin/AdminStudentsPage').then((m) => ({ default: m.AdminStudentsPage }))
)
const AdminPaymentsPage = lazy(() =>
  import('./pages/admin/AdminPaymentsPage').then((m) => ({ default: m.AdminPaymentsPage }))
)
const AdminAuditPage = lazy(() =>
  import('./pages/admin/AdminAuditPage').then((m) => ({ default: m.AdminAuditPage }))
)
const AdminSettingsPage = lazy(() =>
  import('./pages/admin/AdminSettingsPage').then((m) => ({ default: m.AdminSettingsPage }))
)

function AdminRouteFallback() {
  return (
    <div className="min-h-dvh bg-[#f8fafc] p-6">
      <div className="mx-auto max-w-6xl space-y-4">
        <Skeleton className="h-10 w-64" />
        <div className="grid gap-4 sm:grid-cols-3">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
        <Skeleton className="h-72 w-full" />
      </div>
    </div>
  )
}

export function App() {
  return (
    <AppProvider>
      <ToastProvider>
        <BrowserRouter basename={import.meta.env.BASE_URL}>
          <Suspense fallback={<AdminRouteFallback />}>
            <Routes>
              {/* Public Auth Routes */}
              <Route path="/login" element={<LoginPage />} />
              <Route path="/signup" element={<SignUpPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/verify-email" element={<VerifyEmailPage />} />

              {/* Student Protected Routes */}
              <Route path="/dashboard" element={<RequireAuth><StudentDashboardPage /></RequireAuth>} />
              <Route path="/library" element={<RequireAuth><VideoLibraryPage /></RequireAuth>} />
              <Route path="/saved" element={<RequireAuth><SavedLessonsPage /></RequireAuth>} />
              <Route path="/watch/:videoId" element={<RequireAuth><WatchPage /></RequireAuth>} />
              <Route path="/checkout" element={<RequireAuth><CheckoutPage /></RequireAuth>} />
              <Route path="/history" element={<RequireAuth><HistoryPage /></RequireAuth>} />
              <Route path="/payments" element={<RequireAuth><PaymentsPage /></RequireAuth>} />
              <Route path="/notifications" element={<RequireAuth><NotificationsPage /></RequireAuth>} />
              <Route path="/profile" element={<RequireAuth><ProfilePage /></RequireAuth>} />

              {/* Admin Protected Routes (code-split) */}
              <Route path="/admin" element={<RequireAdmin><AdminOverviewPage /></RequireAdmin>} />
              <Route path="/admin/videos" element={<RequireAdmin><AdminVideosPage /></RequireAdmin>} />
              <Route path="/admin/youtube" element={<RequireAdmin><AdminYoutubePage /></RequireAdmin>} />
              <Route path="/admin/students" element={<RequireAdmin><AdminStudentsPage /></RequireAdmin>} />
              <Route path="/admin/payments" element={<RequireAdmin><AdminPaymentsPage /></RequireAdmin>} />
              <Route path="/admin/audit" element={<RequireAdmin><AdminAuditPage /></RequireAdmin>} />
              <Route path="/admin/settings" element={<RequireAdmin><AdminSettingsPage /></RequireAdmin>} />

              {/* Default fallback */}
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </ToastProvider>
    </AppProvider>
  )
}

export default App
