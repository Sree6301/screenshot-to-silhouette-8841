import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

const currencyFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})

const numberFormatter = new Intl.NumberFormat('en-IN')

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

const dateTimeFormatter = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

const pluralRules = new Intl.PluralRules('en-IN')

export function formatCurrency(amountInr: number): string {
  return currencyFormatter.format(amountInr)
}

export function formatNumber(value: number): string {
  return numberFormatter.format(value)
}

export function formatDate(isoString: string | null | undefined): string {
  if (!isoString) return 'Not available'
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return 'Not available'
  return dateFormatter.format(date)
}

export function formatDateTime(isoString: string | null | undefined): string {
  if (!isoString) return 'Not available'
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return 'Not available'
  return dateTimeFormatter.format(date)
}

export function formatRelativeOrDate(isoString: string | null | undefined): string {
  if (!isoString) return 'Never'
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return 'Never'
  const diffMs = Math.max(0, Date.now() - date.getTime())
  const diffMinutes = Math.floor(diffMs / 60_000)
  if (diffMinutes < 1) return 'Just now'
  if (diffMinutes < 60) return `${diffMinutes}m ago`
  const diffHours = Math.floor(diffMinutes / 60)
  if (diffHours < 24) return `${diffHours}h ago`
  const diffDays = Math.floor(diffHours / 24)
  if (diffDays <= 7) return `${diffDays}d ago`
  return dateFormatter.format(date)
}

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const seconds = safe % 60
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

export function pluralize(count: number, singular: string, plural: string): string {
  return `${formatNumber(count)} ${pluralRules.select(count) === 'one' ? singular : plural}`
}

const SKIPPED_SUFFIXES = new Set(['jr', 'jr.', 'sr', 'sr.', 'ii', 'iii', 'iv'])

export function getInitials(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) return '?'
  const words = trimmed
    .split(/\s+/)
    .filter((word) => !SKIPPED_SUFFIXES.has(word.toLowerCase()))
  if (words.length === 0) return '?'

  const segmenter =
    typeof Intl.Segmenter === 'function'
      ? new Intl.Segmenter('en', { granularity: 'grapheme' })
      : null

  const firstGrapheme = (word: string) => {
    if (segmenter) {
      const next = segmenter.segment(word)[Symbol.iterator]().next()
      return next.value?.segment ?? ''
    }
    return Array.from(word)[0] ?? ''
  }

  const first = firstGrapheme(words[0])
  if (words.length === 1) return first.toUpperCase()
  const last = firstGrapheme(words[words.length - 1])
  return `${first}${last}`.toUpperCase()
}

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 14)}`
}

export function isFutureTimestamp(isoString: string | null | undefined): boolean {
  if (!isoString) return false
  const ms = Date.parse(isoString)
  return Number.isFinite(ms) && ms > Date.now()
}

export function getSafeReturnPath(
  raw: string | null | undefined,
  options?: { allowedPrefix?: string; disallowPaths?: string[] }
): string | null {
  if (!raw) return null
  if (raw.includes('\\') || /[\u0000-\u001f\u007f]/.test(raw)) return null
  if (!raw.startsWith('/') || raw.startsWith('//')) return null
  try {
    const base = typeof window !== 'undefined' ? window.location.origin : 'https://local.invalid'
    const parsed = new URL(raw, base)
    if (parsed.origin !== base) return null
    const normalized = `${parsed.pathname}${parsed.search}${parsed.hash}`
    if (options?.allowedPrefix && !parsed.pathname.startsWith(options.allowedPrefix)) return null
    if (options?.disallowPaths?.includes(parsed.pathname)) return null
    return normalized
  } catch {
    return null
  }
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number | boolean | null | undefined>>): void {
  const escapeCell = (value: string | number | boolean | null | undefined): string => {
    const raw = value === null || value === undefined ? '' : String(value)
    // Prefix formula-leading characters to mitigate CSV injection in spreadsheet apps.
    const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw
    return `"${safe.replace(/"/g, '""')}"`
  }

  const lines = [headers.map(escapeCell).join(','), ...rows.map((row) => row.map(escapeCell).join(','))]
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
