import React, { useEffect, useRef, useState } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { Link, NavLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import {
  Activity,
  Bell,
  Bookmark,
  BookOpen,
  ChartNoAxesColumn,
  CreditCard,
  Home,
  LayoutDashboard,
  LibraryBig,
  LogOut,
  Menu,
  PlaySquare,
  RefreshCw,
  Search,
  Settings,
  Shield,
  User,
  Users,
  X,
} from 'lucide-react'
import { useApp } from '../context/AppContext'
import { cn, getInitials } from '../lib/utils'
import { signOutCurrentUser } from '../services/authService'
import { RegionErrorBoundary } from './ErrorBoundary'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/overlays'

interface NavItem {
  to: string
  label: string
  icon: React.ComponentType<{ className?: string }>
  end?: boolean
  badge?: number
}

export function AppShell({
  mode,
  title,
  children,
}: {
  mode: 'student' | 'admin'
  title: string
  children: React.ReactNode
}) {
  const { db, currentUser, activeEntitlement } = useApp()
  const [drawerOpenPath, setDrawerOpenPath] = useState<string | null>(null)
  const [searchDraft, setSearchDraft] = useState('')
  const searchInputRef = useRef<HTMLInputElement | null>(null)
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()

  const mobileMenuOpen = drawerOpenPath === location.pathname
  const platformName = db?.settings.platformName ?? 'Clearpath Tuition'
  const shortBrand = platformName.split(' ')[0] || 'Tuition'

  const publishedVideoIds = new Set(
    (db?.videos ?? [])
      .filter((v) => !v.isRemovedFromLibrary && v.visibility === 'published')
      .map((v) => v.id)
  )
  const savedCount = new Set(
    (db?.savedLessons ?? [])
      .filter((s) => s.userId === currentUser?.id && publishedVideoIds.has(s.videoId))
      .map((s) => s.videoId)
  ).size
  const unreadCount = (db?.notifications ?? []).filter((n) => {
    if (n.read) return false
    if (mode === 'admin') return n.audience === 'admin'
    return n.audience === 'student' && n.userId === currentUser?.id
  }).length

  const studentNav: NavItem[] = [
    { to: '/dashboard', label: 'Home', icon: Home },
    { to: '/library', label: 'Lesson library', icon: LibraryBig },
    { to: '/saved', label: 'Saved lessons', icon: Bookmark, badge: savedCount },
    { to: '/history', label: 'My progress', icon: ChartNoAxesColumn },
    { to: '/payments', label: 'Payments', icon: CreditCard },
    { to: '/notifications', label: 'Notifications', icon: Bell, badge: unreadCount },
    { to: '/profile', label: 'Profile', icon: User },
  ]

  const mobileBottomNav: NavItem[] = [
    { to: '/dashboard', label: 'Home', icon: Home },
    { to: '/library', label: 'Library', icon: LibraryBig },
    { to: '/saved', label: 'Saved', icon: Bookmark },
    { to: '/history', label: 'Progress', icon: ChartNoAxesColumn },
  ]

  const adminNav: NavItem[] = [
    { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/admin/videos', label: 'Videos', icon: PlaySquare },
    { to: '/admin/youtube', label: 'YouTube Sync', icon: RefreshCw },
    { to: '/admin/students', label: 'Students', icon: Users },
    { to: '/admin/payments', label: 'Payments', icon: CreditCard },
    { to: '/admin/audit', label: 'Audit Logs', icon: Activity, badge: unreadCount },
    { to: '/admin/settings', label: 'Settings', icon: Settings },
  ]

  const navItems = mode === 'admin' ? adminNav : studentNav

  useEffect(() => {
    document.title = `${title} · ${platformName}`
  }, [title, platformName])

  const libraryQuery = location.pathname === '/library' ? searchParams.get('q') ?? '' : null
  // Sync topbar query only when the URL search query `q` itself changes.
  useEffect(() => {
    if (libraryQuery !== null) {
      setSearchDraft(libraryQuery)
    }
  }, [libraryQuery])

  // Close mobile Radix drawer automatically when crossing to desktop breakpoint.
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(min-width: 768px)')
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) setDrawerOpenPath(null)
    }
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  // Global Cmd/Ctrl + K search shortcut (ignores editable inputs).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchInputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const handleGlobalSearchSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    const trimmed = searchDraft.trim()
    navigate(trimmed ? `/library?q=${encodeURIComponent(trimmed)}` : '/library')
  }

  const handleLogout = async () => {
    await signOutCurrentUser()
    navigate('/login')
  }

  const sidebarContent = (showClosePadding = false) => (
    <div className="flex h-full flex-col">
      <Link
        to={mode === 'admin' ? '/admin' : '/dashboard'}
        className={cn('learning-wordmark', showClosePadding && 'pr-12')}
        translate="no"
      >
        <span className="learning-wordmark-title">{shortBrand}</span>
        <span className="learning-wordmark-caption">LEARNING PLATFORM</span>
      </Link>

      <div className="learning-nav-label">
        {mode === 'admin' ? 'ADMIN CONSOLE' : 'STUDENT SPACE'}
      </div>

      <nav aria-label={mode === 'admin' ? 'Admin navigation' : 'Student navigation'} className="learning-nav">
        {navItems.map((item) => {
          const Icon = item.icon
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn('learning-nav-button', isActive && 'is-active')
              }
            >
              <Icon aria-hidden="true" />
              <span className="truncate">{item.label}</span>
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span className="learning-nav-count">
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              )}
            </NavLink>
          )
        })}

        {currentUser?.role === 'admin' && (
          <div className="mt-4 pt-3 border-t border-[#e2e8f0]">
            <Link
              to={mode === 'admin' ? '/dashboard' : '/admin'}
              className="learning-nav-button"
            >
              <Shield aria-hidden="true" />
              <span>{mode === 'admin' ? 'Student view' : 'Admin console'}</span>
            </Link>
          </div>
        )}
      </nav>

      <div className="learning-sidebar-note">
        <div className="learning-sidebar-note-icon">
          <BookOpen aria-hidden="true" />
        </div>
        <div>
          <strong>{mode === 'admin' ? 'Local admin sandbox' : activeEntitlement ? 'Full access active' : 'Your space, your pace'}</strong>
          <span>
            {mode === 'admin'
              ? 'All data is stored locally in this browser.'
              : activeEntitlement
                ? 'All lectures unlocked on this device.'
                : `${db?.settings.previewDurationSeconds ?? 5}s preview before purchase.`}
          </span>
        </div>
      </div>
    </div>
  )

  return (
    <div className={cn('learning-shell', mode === 'student' && 'learning-shell--has-mobile-nav')}>
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>

      <aside className="no-print learning-sidebar" aria-label={mode === 'admin' ? 'Admin sidebar' : 'Student sidebar'}>
        {sidebarContent(false)}
      </aside>

      {/* Mobile slide-over drawer (Radix Dialog) for secondary pages and Admin navigation */}
      <DialogPrimitive.Root
        open={mobileMenuOpen}
        onOpenChange={(open) => setDrawerOpenPath(open ? location.pathname : null)}
      >
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="no-print fixed inset-0 z-40 bg-slate-950/40 md:hidden" />
          <DialogPrimitive.Content
            aria-describedby={undefined}
            className="no-print dialog-scroll overflow-y-auto fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col bg-white p-5 shadow-xl h-dvh md:hidden"
          >
            <DialogPrimitive.Title className="sr-only">
              {mode === 'admin' ? 'Admin navigation menu' : 'Student navigation menu'}
            </DialogPrimitive.Title>
            <DialogPrimitive.Close asChild>
              <button
                type="button"
                aria-label="Close navigation menu"
                className="absolute right-3 top-3 inline-flex size-10 items-center justify-center rounded-lg text-[#475569] hover:bg-[#f1f5f9] cursor-pointer"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </DialogPrimitive.Close>
            {sidebarContent(true)}
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      <div className="learning-main">
        <header className="no-print learning-topbar">
          <div className="flex items-center gap-2 md:hidden">
            <button
              type="button"
              aria-expanded={mobileMenuOpen}
              onClick={() => setDrawerOpenPath(location.pathname)}
              aria-label="Open navigation menu"
              className="inline-flex size-10 items-center justify-center rounded-lg text-[#334155] hover:bg-[#f1f5f9] cursor-pointer shrink-0"
            >
              <Menu className="size-5" aria-hidden="true" />
            </button>
            <Link to={mode === 'admin' ? '/admin' : '/dashboard'} className="learning-mobile-wordmark" translate="no">
              <span className="learning-wordmark-title">{shortBrand}</span>
              <span className="learning-wordmark-caption">LEARNING</span>
            </Link>
          </div>

          <form onSubmit={handleGlobalSearchSubmit} className="learning-search" role="search">
            <Search aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="search"
              enterKeyHint="search"
              aria-label="Search lessons"
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
              placeholder="Search lessons, subjects..."
            />
            <kbd className="hidden sm:inline-block" aria-hidden="true">
              ⌘ K
            </kbd>
          </form>

          <div className="flex items-center gap-2 ml-auto shrink-0">
            <Link
              to={mode === 'admin' ? '/admin/audit?tab=notifications' : '/notifications'}
              aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
              className="relative inline-flex size-9 items-center justify-center rounded-full text-[#475569] hover:bg-[#f1f5f9]"
            >
              <Bell className="size-4.5" aria-hidden="true" />
              {unreadCount > 0 && (
                <span className="absolute right-0.5 top-0.5 flex min-w-4 h-4 px-1 items-center justify-center rounded-full bg-[#1d4ed8] text-[10px] font-semibold text-white tabular-nums">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </Link>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className="learning-profile" aria-label="Open account menu">
                  <span className="learning-avatar">
                    {getInitials(currentUser?.fullName ?? 'Student')}
                  </span>
                  <span className="learning-profile-copy">
                    <strong>{currentUser?.fullName ?? 'Student'}</strong>
                    <span>{currentUser?.role === 'admin' ? 'Administrator' : activeEntitlement ? 'Active pass' : 'Preview access'}</span>
                  </span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <div className="px-3 py-2">
                  <p className="text-sm font-medium text-[#0f172a] truncate">{currentUser?.fullName}</p>
                  <p className="text-xs text-[#475569] truncate">{currentUser?.email}</p>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => navigate('/profile')}>
                  <User className="size-4 text-[#475569]" aria-hidden="true" />
                  Profile Settings
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => navigate('/payments')}>
                  <CreditCard className="size-4 text-[#475569]" aria-hidden="true" />
                  Payments & Receipts
                </DropdownMenuItem>
                {currentUser?.role === 'admin' && (
                  <DropdownMenuItem onSelect={() => navigate(mode === 'admin' ? '/dashboard' : '/admin')}>
                    <Shield className="size-4 text-[#475569]" aria-hidden="true" />
                    {mode === 'admin' ? 'Switch to Student View' : 'Switch to Admin Console'}
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => void handleLogout()} className="text-[#b91c1c] data-[highlighted]:bg-[#fef2f2]">
                  <LogOut className="size-4" aria-hidden="true" />
                  Log Out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="learning-content focus:outline-none">
          <div className="flex-1">
            <RegionErrorBoundary regionName={title}>{children}</RegionErrorBoundary>
          </div>

          <footer className="no-print learning-footer">
            <span>{platformName}</span>
            <span>Local prototype · All data stays in this browser</span>
          </footer>
        </main>
      </div>

      {mode === 'student' && (
        <nav className="no-print learning-mobile-nav" aria-label="Student mobile navigation">
          {mobileBottomNav.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn('learning-nav-button is-compact', isActive && 'is-active')
                }
              >
                <Icon aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            )
          })}
        </nav>
      )}
    </div>
  )
}
