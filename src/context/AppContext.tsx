import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { DB_UPDATED_EVENT, STORAGE_KEY } from '../lib/storage'
import { resolveAuthenticatedUser } from '../services/authService'
import { getActiveEntitlementForUser, runYoutubeSync } from '../services/catalogService'
import { ensureDatabase, getDatabaseSnapshot, toPublicUser } from '../services/dbStore'
import type { Entitlement, LocalDatabase, PublicUser } from '../types/models'

interface AppContextValue {
  db: LocalDatabase | null
  currentUser: PublicUser | null
  activeEntitlement: Entitlement | null
  isReady: boolean
  loadError: string | null
  refresh: () => void
  retryLoad: () => void
}

const AppContext = createContext<AppContextValue | null>(null)

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<LocalDatabase | null>(null)
  const [isReady, setIsReady] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const lastAutoSyncRef = useRef<number>(0)

  const refresh = useCallback(() => {
    const snapshot = getDatabaseSnapshot()
    if (snapshot) {
      setDb(snapshot)
    }
  }, [])

  const retryLoad = useCallback(() => {
    setLoadError(null)
    setIsReady(false)
    setLoadAttempt((n) => n + 1)
  }, [])

  useEffect(() => {
    let mounted = true
    ensureDatabase()
      .then((loaded) => {
        if (!mounted) return
        setDb(loaded)
        setLoadError(null)
        setIsReady(true)
      })
      .catch((error: unknown) => {
        if (!mounted) return
        setLoadError(error instanceof Error ? error.message : 'Unable to load local platform database.')
        setIsReady(true)
      })

    const handleDbUpdated = () => refresh()
    const handleStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY || event.key === null) {
        refresh()
      }
    }

    window.addEventListener(DB_UPDATED_EVENT, handleDbUpdated)
    window.addEventListener('storage', handleStorage)
    return () => {
      mounted = false
      window.removeEventListener(DB_UPDATED_EVENT, handleDbUpdated)
      window.removeEventListener('storage', handleStorage)
    }
  }, [refresh, loadAttempt])

  const value = useMemo<AppContextValue>(() => {
    if (!db) {
      return { db: null, currentUser: null, activeEntitlement: null, isReady, loadError, refresh, retryLoad }
    }
    const resolved = resolveAuthenticatedUser(db)
    const currentUser = resolved ? toPublicUser(resolved.user) : null
    const activeEntitlement =
      resolved && resolved.user.accountStatus === 'active'
        ? getActiveEntitlementForUser(db, resolved.user.id)
        : null

    return {
      db,
      currentUser,
      activeEntitlement,
      isReady,
      loadError,
      refresh,
      retryLoad,
    }
  }, [db, isReady, loadError, refresh, retryLoad])

  // Scheduled automatic YouTube synchronization runner (admin sessions only in local sandbox).
  useEffect(() => {
    const channel = value.db?.youtubeChannel
    if (!channel?.connected || !channel.autoSyncEnabled) return
    if (value.currentUser?.role !== 'admin') return
    if (lastAutoSyncRef.current === 0) {
      const parsedLast = channel.lastSyncedAt ? Date.parse(channel.lastSyncedAt) : NaN
      lastAutoSyncRef.current = Number.isFinite(parsedLast) ? parsedLast : Date.now()
    }
    const intervalMs = Math.max(60_000, channel.syncIntervalMinutes * 60_000)
    const timer = window.setInterval(() => {
      const now = Date.now()
      if (now - lastAutoSyncRef.current >= intervalMs) {
        lastAutoSyncRef.current = now
        runYoutubeSync('scheduled').catch(() => {
          // Sync errors are recorded in youtubeSyncLogs and admin alerts.
        })
      }
    }, 30_000)
    return () => window.clearInterval(timer)
  }, [
    value.db?.youtubeChannel.connected,
    value.db?.youtubeChannel.autoSyncEnabled,
    value.db?.youtubeChannel.syncIntervalMinutes,
    value.db?.youtubeChannel.lastSyncedAt,
    value.currentUser?.role,
  ])

  if (loadError) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-[#f8fafc] p-6">
        <div role="alert" className="surface-card max-w-md w-full p-6 text-center space-y-3">
          <h1 className="text-lg font-semibold text-[#0f172a]">Could not initialize local data</h1>
          <p className="text-sm text-[#475569]">{loadError}</p>
          <button
            type="button"
            onClick={retryLoad}
            className="inline-flex min-h-10 items-center justify-center rounded-lg bg-[#1d4ed8] px-4 text-sm font-medium text-white hover:bg-[#1e40af] cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used within AppProvider')
  return ctx
}
