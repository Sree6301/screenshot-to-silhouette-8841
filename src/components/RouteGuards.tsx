import React from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { ShieldAlert } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { buttonVariants, Skeleton } from './ui/primitives'

function RouteLoading() {
  return (
    <div className="min-h-dvh bg-[#f8fafc] p-6">
      <div className="mx-auto max-w-5xl space-y-4">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-44 w-full" />
        <div className="grid gap-4 sm:grid-cols-3">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      </div>
    </div>
  )
}

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { isReady, currentUser } = useApp()
  const location = useLocation()

  if (!isReady) return <RouteLoading />
  if (!currentUser) {
    const returnTo = encodeURIComponent(`${location.pathname}${location.search}`)
    return <Navigate to={`/login?returnTo=${returnTo}`} replace />
  }
  return <>{children}</>
}

export function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { isReady, currentUser } = useApp()
  const location = useLocation()

  if (!isReady) return <RouteLoading />
  if (!currentUser) {
    const returnTo = encodeURIComponent(`${location.pathname}${location.search}`)
    return <Navigate to={`/login?returnTo=${returnTo}`} replace />
  }
  if (currentUser.role !== 'admin') {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-[#f8fafc] px-4 py-12">
        <div className="surface-card max-w-md w-full p-6 text-center">
          <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-xl bg-[#fef2f2] text-[#b91c1c] border border-[#fecaca]">
            <ShieldAlert className="size-6" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-semibold text-[#0f172a]">Administrator access required</h1>
          <p className="mt-2 text-sm text-[#475569] text-pretty">
            You are signed in as {currentUser.email} (student role). Ask a platform administrator to grant admin permissions if you need access to this console.
          </p>
          <div className="mt-5 flex items-center justify-center gap-3">
            <Link to="/dashboard" className={buttonVariants({ variant: 'primary' })}>
              Back to Dashboard
            </Link>
          </div>
        </div>
      </div>
    )
  }
  return <>{children}</>
}
