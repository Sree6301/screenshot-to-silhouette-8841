import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { CheckCircle2, Info, TriangleAlert, X } from 'lucide-react'
import { cn } from '../../lib/utils'

export type ToastTone = 'info' | 'success' | 'error'

export interface ToastInput {
  id?: string
  title: string
  description?: string
  tone?: ToastTone
  actionLabel?: string
  onAction?: () => void
  persistent?: boolean
}

interface ToastEntry extends ToastInput {
  internalId: string
  tone: ToastTone
  createdAt: number
}

interface ToastContextValue {
  pushToast: (toast: ToastInput) => void
  dismissToast: (internalId: string) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastEntry[]>([])
  const [politeMessage, setPoliteMessage] = useState('')
  const [alertMessage, setAlertMessage] = useState('')
  const hoveredIdsRef = useRef<Set<string>>(new Set())

  const dismissToast = useCallback((internalId: string) => {
    setToasts((prev) => prev.filter((item) => item.internalId !== internalId))
  }, [])

  const pushToast = useCallback((input: ToastInput) => {
    const tone: ToastTone = input.tone ?? 'info'
    const entryId = input.id ?? `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const nextEntry: ToastEntry = {
      ...input,
      tone,
      internalId: entryId,
      createdAt: Date.now(),
    }

    setToasts((prev) => {
      const existingIdx = input.id ? prev.findIndex((t) => t.id === input.id) : -1
      if (existingIdx >= 0) {
        const copy = [...prev]
        copy[existingIdx] = nextEntry
        return copy
      }
      return [...prev, nextEntry]
    })

    const spoken = input.description ? `${input.title}. ${input.description}` : input.title
    if (tone === 'error') {
      setAlertMessage(spoken)
    } else {
      setPoliteMessage(spoken)
    }
  }, [])

  useEffect(() => {
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return
      const now = Date.now()
      setToasts((prev) =>
        prev.filter((item) => {
          if (item.persistent || item.onAction || item.tone === 'error') return true
          if (hoveredIdsRef.current.has(item.internalId)) return true
          return now - item.createdAt < 5000
        })
      )
    }, 500)
    return () => window.clearInterval(interval)
  }, [])

  const visibleToasts = toasts.slice(0, 3)

  return (
    <ToastContext.Provider value={{ pushToast, dismissToast }}>
      {children}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {politeMessage}
      </div>
      <div className="sr-only" role="alert" aria-live="assertive" aria-atomic="true">
        {alertMessage}
      </div>
      <div
        role="region"
        aria-label="Notifications"
        className="pointer-events-none fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-50 flex flex-col gap-2.5 w-[min(92vw,23rem)] pb-[env(safe-area-inset-bottom)] max-lg:bottom-20"
      >
        {visibleToasts.map((item) => (
          <div
            key={item.internalId}
            onMouseEnter={() => hoveredIdsRef.current.add(item.internalId)}
            onMouseLeave={() => hoveredIdsRef.current.delete(item.internalId)}
            onFocus={() => hoveredIdsRef.current.add(item.internalId)}
            onBlur={() => hoveredIdsRef.current.delete(item.internalId)}
            className={cn(
              'pointer-events-auto surface-popover rounded-xl p-3.5 flex items-start gap-3 text-sm',
              item.tone === 'error' && 'bg-[#fef2f2]'
            )}
          >
            <div className="mt-0.5 shrink-0">
              {item.tone === 'success' && <CheckCircle2 className="size-4 text-[#15803d]" aria-hidden="true" />}
              {item.tone === 'error' && <TriangleAlert className="size-4 text-[#b91c1c]" aria-hidden="true" />}
              {item.tone === 'info' && <Info className="size-4 text-[#1d4ed8]" aria-hidden="true" />}
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-medium text-[#0f172a] leading-snug">{item.title}</p>
              {item.description && (
                <p className="mt-0.5 text-xs text-[#475569] leading-relaxed">{item.description}</p>
              )}
              {item.actionLabel && item.onAction && (
                <button
                  type="button"
                  onClick={() => {
                    item.onAction?.()
                    dismissToast(item.internalId)
                  }}
                  className="mt-2 inline-flex min-h-8 items-center rounded-md border border-[#cbd5e1] bg-white px-2.5 py-1 text-xs font-medium text-[#1d4ed8] hover:bg-[#eff6ff] cursor-pointer"
                >
                  {item.actionLabel}
                </button>
              )}
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismissToast(item.internalId)}
              className="shrink-0 rounded-md p-1 text-[#64748b] hover:bg-[#f1f5f9] hover:text-[#0f172a] cursor-pointer"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within ToastProvider')
  return ctx
}
