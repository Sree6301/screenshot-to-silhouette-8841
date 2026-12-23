import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Ban,
  Captions,
  FastForward,
  Lock,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Settings2,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { cn, formatCurrency, formatDuration } from '../lib/utils'
import type { LessonSlide, PlaybackAuthorization, Video } from '../types/models'
import { buttonVariants, Button } from './ui/primitives'

interface LessonPlayerProps {
  video: Video
  authorization: PlaybackAuthorization
  initialSeconds: number
  monthlyPriceInr: number
  annualPriceInr: number
  onProgress: (watchedSeconds: number) => void
  onTimeUpdate?: (currentSecond: number) => void
}

function getActiveSlide(slides: LessonSlide[], second: number): { slide: LessonSlide; index: number } {
  if (slides.length === 0) {
    return {
      index: 0,
      slide: {
        startSecond: 0,
        heading: 'Lesson Overview',
        subtitle: 'Structured walkthrough',
        bullets: ['Review the core theorem and worked steps below.'],
        diagramType: 'coordinate',
        captionText: 'Lesson playback started.',
      },
    }
  }
  let chosen = 0
  for (let i = 0; i < slides.length; i++) {
    if (second >= slides[i].startSecond) chosen = i
  }
  return { slide: slides[chosen], index: chosen }
}

function drawSlideCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  video: Video,
  slide: LessonSlide,
  currentSecond: number,
  isLockedOverlay: boolean
) {
  ctx.clearRect(0, 0, width, height)
  ctx.fillStyle = '#f8fafc'
  ctx.fillRect(0, 0, width, height)

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)'
  ctx.lineWidth = 1
  const gridStep = Math.max(24, Math.round(width / 28))
  for (let x = gridStep; x < width; x += gridStep) {
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, height)
    ctx.stroke()
  }
  for (let y = gridStep; y < height; y += gridStep) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(width, y)
    ctx.stroke()
  }

  ctx.fillStyle = '#1d4ed8'
  ctx.fillRect(0, 0, width, 6)

  const padX = width * 0.055
  const padY = height * 0.09

  ctx.fillStyle = '#1e40af'
  ctx.font = `600 ${Math.max(12, Math.round(width * 0.0145))}px Inter, system-ui, sans-serif`
  ctx.fillText(`${video.subject.toUpperCase()}  ·  ${video.classLevel.toUpperCase()}  ·  ${video.chapter.toUpperCase()}`, padX, padY)

  ctx.fillStyle = '#0f172a'
  ctx.font = `700 ${Math.max(20, Math.round(width * 0.031))}px Inter, system-ui, sans-serif`
  ctx.fillText(slide.heading, padX, padY + height * 0.095, width * 0.56)

  ctx.fillStyle = '#475569'
  ctx.font = `400 ${Math.max(13, Math.round(width * 0.018))}px Inter, system-ui, sans-serif`
  ctx.fillText(slide.subtitle, padX, padY + height * 0.155, width * 0.56)

  const elapsedInSlide = Math.max(0, currentSecond - slide.startSecond)
  const bulletStartY = padY + height * 0.255
  const bulletGap = height * 0.11
  slide.bullets.forEach((bullet, idx) => {
    const revealAlpha = isLockedOverlay ? 1 : Math.min(1, Math.max(0.28, (elapsedInSlide - idx * 0.9 + 1.2) / 1.1))
    ctx.save()
    ctx.globalAlpha = revealAlpha
    ctx.fillStyle = '#1d4ed8'
    ctx.beginPath()
    ctx.arc(padX + 6, bulletStartY + idx * bulletGap - 5, 4.5, 0, Math.PI * 2)
    ctx.fill()

    ctx.fillStyle = '#1e293b'
    ctx.font = `500 ${Math.max(13, Math.round(width * 0.019))}px Inter, system-ui, sans-serif`
    ctx.fillText(bullet, padX + 22, bulletStartY + idx * bulletGap, width * 0.52)
    ctx.restore()
  })

  if (slide.formula) {
    const boxY = height * 0.67
    const boxW = width * 0.54
    const boxH = height * 0.15
    ctx.fillStyle = '#eff6ff'
    ctx.strokeStyle = '#bfdbfe'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.roundRect(padX, boxY, boxW, boxH, 10)
    ctx.fill()
    ctx.stroke()

    ctx.fillStyle = '#1e3a8a'
    ctx.font = `600 ${Math.max(14, Math.round(width * 0.021))}px Inter, system-ui, sans-serif`
    ctx.fillText(slide.formula, padX + 20, boxY + boxH * 0.58, boxW - 40)
  }

  const dx = width * 0.635
  const dy = height * 0.14
  const dw = width * 0.31
  const dh = height * 0.68
  ctx.fillStyle = '#ffffff'
  ctx.strokeStyle = '#cbd5e1'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.roundRect(dx, dy, dw, dh, 12)
  ctx.fill()
  ctx.stroke()

  const cx = dx + dw / 2
  const cy = dy + dh / 2
  const phase = currentSecond * 1.1

  ctx.save()
  ctx.strokeStyle = '#1d4ed8'
  ctx.fillStyle = 'rgba(29, 78, 216, 0.12)'
  ctx.lineWidth = 2.6

  if (slide.diagramType === 'wave') {
    ctx.strokeStyle = '#cbd5e1'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.moveTo(dx + 20, cy)
    ctx.lineTo(dx + dw - 20, cy)
    ctx.stroke()

    ctx.strokeStyle = '#1d4ed8'
    ctx.lineWidth = 2.8
    ctx.beginPath()
    for (let i = 0; i <= 60; i++) {
      const t = i / 60
      const px = dx + 22 + t * (dw - 44)
      const py = cy + Math.sin(t * Math.PI * 3 + phase) * (dh * 0.24)
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.stroke()
  } else if (slide.diagramType === 'circuit') {
    const pad = dw * 0.16
    ctx.strokeRect(dx + pad, dy + dh * 0.24, dw - pad * 2, dh * 0.52)
    ctx.beginPath()
    ctx.moveTo(cx, dy + dh * 0.24)
    ctx.lineTo(cx, dy + dh * 0.76)
    ctx.stroke()
    const pulseX = dx + pad + ((currentSecond * 38) % (dw - pad * 2))
    ctx.fillStyle = '#1d4ed8'
    ctx.beginPath()
    ctx.arc(pulseX, dy + dh * 0.24, 5.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.arc(cx, cy, 16, 0, Math.PI * 2)
    ctx.fillStyle = '#eff6ff'
    ctx.fill()
    ctx.stroke()
  } else if (slide.diagramType === 'tree') {
    const topY = dy + dh * 0.22
    const midY = dy + dh * 0.5
    const botY = dy + dh * 0.76
    ctx.strokeStyle = '#64748b'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(cx, topY)
    ctx.lineTo(cx - dw * 0.24, midY)
    ctx.moveTo(cx, topY)
    ctx.lineTo(cx + dw * 0.24, midY)
    ctx.moveTo(cx - dw * 0.24, midY)
    ctx.lineTo(cx - dw * 0.34, botY)
    ctx.moveTo(cx - dw * 0.24, midY)
    ctx.lineTo(cx - dw * 0.12, botY)
    ctx.moveTo(cx + dw * 0.24, midY)
    ctx.lineTo(cx + dw * 0.34, botY)
    ctx.stroke()
    const nodes = [
      [cx, topY, '50'],
      [cx - dw * 0.24, midY, '30'],
      [cx + dw * 0.24, midY, '70'],
      [cx - dw * 0.34, botY, '20'],
      [cx - dw * 0.12, botY, '40'],
      [cx + dw * 0.34, botY, '85'],
    ] as const
    const activeNode = Math.floor(currentSecond) % nodes.length
    nodes.forEach(([nx, ny, label], i) => {
      ctx.beginPath()
      ctx.arc(nx, ny, 16, 0, Math.PI * 2)
      ctx.fillStyle = i === activeNode ? '#1d4ed8' : '#eff6ff'
      ctx.fill()
      ctx.strokeStyle = '#1d4ed8'
      ctx.stroke()
      ctx.fillStyle = i === activeNode ? '#ffffff' : '#1e3a8a'
      ctx.font = '600 12px Inter, system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(label, nx, ny)
    })
    ctx.textAlign = 'start'
    ctx.textBaseline = 'alphabetic'
  } else {
    const leftX = dx + dw * 0.14
    const rightX = dx + dw * 0.86
    const baseY = dy + dh * 0.78
    ctx.strokeStyle = '#94a3b8'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(leftX, baseY)
    ctx.lineTo(rightX, baseY)
    ctx.moveTo(leftX + 12, dy + dh * 0.16)
    ctx.lineTo(leftX + 12, baseY + 12)
    ctx.stroke()

    const fillStop = Math.min(1, 0.35 + ((currentSecond % 12) / 12) * 0.65)
    ctx.fillStyle = 'rgba(29, 78, 216, 0.18)'
    ctx.beginPath()
    const startX = leftX + 20
    const span = (rightX - startX - 8) * fillStop
    ctx.moveTo(startX, baseY)
    for (let i = 0; i <= 24; i++) {
      const t = i / 24
      const x = startX + t * span
      const y = baseY - Math.sin(t * Math.PI * 0.85) * (dh * 0.44) - t * 18
      ctx.lineTo(x, y)
    }
    ctx.lineTo(startX + span, baseY)
    ctx.closePath()
    ctx.fill()

    ctx.strokeStyle = '#1d4ed8'
    ctx.lineWidth = 2.6
    ctx.beginPath()
    for (let i = 0; i <= 30; i++) {
      const t = i / 30
      const x = startX + t * (rightX - startX - 8)
      const y = baseY - Math.sin(t * Math.PI * 0.85) * (dh * 0.44) - t * 18
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()
  }
  ctx.restore()

  ctx.fillStyle = '#64748b'
  ctx.font = `500 ${Math.max(11, Math.round(width * 0.0135))}px Inter, system-ui, sans-serif`
  ctx.fillText(`Instructor: ${video.instructor}`, padX, height * 0.91)
}

export function LessonPlayer({
  video,
  authorization,
  initialSeconds,
  monthlyPriceInr,
  annualPriceInr,
  onProgress,
  onTimeUpdate,
}: LessonPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const rafRef = useRef<number | null>(null)
  const lastTickRef = useRef<number | null>(null)

  const isHardBlocked =
    authorization.reason === 'video_unavailable' ||
    authorization.reason === 'account_suspended'

  const previewLimit = useMemo(() => {
    if (authorization.allowedFullAccess) return video.durationSeconds
    if (isHardBlocked || !Number.isFinite(authorization.previewLimitSeconds)) return 0
    return Math.min(video.durationSeconds, Math.max(0, authorization.previewLimitSeconds))
  }, [authorization.allowedFullAccess, authorization.previewLimitSeconds, isHardBlocked, video.durationSeconds])

  // Captured once per mount — parent keys LessonPlayer by `${video.id}:${authorization.allowedFullAccess}`.
  const startingSecond = authorization.allowedFullAccess
    ? Math.max(0, Math.min(video.durationSeconds, initialSeconds))
    : 0

  const currentSecondRef = useRef<number>(startingSecond)
  const lastReportedRef = useRef<number>(Math.floor(startingSecond))

  const [currentSecond, setCurrentSecond] = useState(startingSecond)
  const [isPlaying, setIsPlaying] = useState(false)
  const [isMuted, setIsMuted] = useState(false)
  const [showCaptions, setShowCaptions] = useState(true)
  const [playbackRate, setPlaybackRate] = useState(1)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [canvasUnavailable, setCanvasUnavailable] = useState(false)
  const [fullscreenError, setFullscreenError] = useState<string | null>(null)
  const [resizeVersion, setResizeVersion] = useState(0)
  const [previewLocked, setPreviewLocked] = useState(false)
  const [quality, setQuality] = useState('auto')
  const [isFastHolding, setIsFastHolding] = useState(false)
  const holdTimerRef = useRef<number | null>(null)
  const isHoldingRef = useRef(false)
  const prevRateRef = useRef(1)

  const activeSlideInfo = useMemo(
    () => getActiveSlide(video.lessonSlides, currentSecond),
    [video.lessonSlides, currentSecond]
  )

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const observer = new ResizeObserver(() => {
      setResizeVersion((v) => v + 1)
    })
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || isHardBlocked) return
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      setCanvasUnavailable(true)
      return
    }
    setCanvasUnavailable(false)
    const rect = canvas.getBoundingClientRect()
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const width = Math.max(640, Math.round(rect.width || 960))
    const height = Math.max(360, Math.round(rect.height || 540))
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    drawSlideCanvas(ctx, width, height, video, activeSlideInfo.slide, currentSecond, previewLocked)
  }, [video, activeSlideInfo.slide, currentSecond, previewLocked, isHardBlocked, resizeVersion])

  // Side-effect-free animation loop strictly enforcing previewLimit.
  useEffect(() => {
    if (!isPlaying || isHardBlocked) {
      lastTickRef.current = null
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
      return
    }

    const tick = (timestamp: number) => {
      if (lastTickRef.current === null) {
        lastTickRef.current = timestamp
      }
      const deltaSeconds = ((timestamp - lastTickRef.current) / 1000) * playbackRate
      lastTickRef.current = timestamp

      const next = currentSecondRef.current + deltaSeconds
      if (!authorization.allowedFullAccess && next >= previewLimit) {
        currentSecondRef.current = previewLimit
        setCurrentSecond(previewLimit)
        setIsPlaying(false)
        setPreviewLocked(true)
        onProgress(previewLimit)
        onTimeUpdate?.(previewLimit)
        return
      }
      if (next >= video.durationSeconds) {
        currentSecondRef.current = video.durationSeconds
        setCurrentSecond(video.durationSeconds)
        setIsPlaying(false)
        onProgress(video.durationSeconds)
        onTimeUpdate?.(video.durationSeconds)
        return
      }

      currentSecondRef.current = next
      setCurrentSecond(next)
      const whole = Math.floor(next)
      if (whole - lastReportedRef.current >= 3) {
        lastReportedRef.current = whole
        onProgress(whole)
      }
      onTimeUpdate?.(next)

      rafRef.current = requestAnimationFrame(tick)
    }

    rafRef.current = requestAnimationFrame(tick)
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    }
  }, [isPlaying, isHardBlocked, playbackRate, authorization.allowedFullAccess, previewLimit, video.durationSeconds, onProgress, onTimeUpdate])

  const seekTo = useCallback(
    (target: number) => {
      if (isHardBlocked) return
      const safe = Math.max(0, Math.min(previewLimit, target))
      currentSecondRef.current = safe
      lastReportedRef.current = Math.floor(safe)
      setCurrentSecond(safe)
      if (!authorization.allowedFullAccess && safe >= previewLimit) {
        setIsPlaying(false)
        setPreviewLocked(true)
      } else {
        setPreviewLocked(false)
      }
      onProgress(Math.floor(safe))
      onTimeUpdate?.(safe)
    },
    [isHardBlocked, previewLimit, authorization.allowedFullAccess, onProgress, onTimeUpdate]
  )

  const togglePlay = useCallback(() => {
    if (isHardBlocked) return
    if (!authorization.allowedFullAccess && currentSecondRef.current >= previewLimit) {
      setPreviewLocked(true)
      return
    }
    if (currentSecondRef.current >= video.durationSeconds) {
      currentSecondRef.current = 0
      lastReportedRef.current = 0
      setCurrentSecond(0)
    }
    setIsPlaying((prev) => !prev)
  }, [isHardBlocked, authorization.allowedFullAccess, previewLimit, video.durationSeconds])

  const replayPreview = () => {
    if (isHardBlocked) return
    currentSecondRef.current = 0
    lastReportedRef.current = 0
    setCurrentSecond(0)
    setPreviewLocked(false)
    setIsPlaying(true)
  }

  const handleHoldStart = () => {
    if (isHardBlocked || previewLocked) return
    isHoldingRef.current = false
    holdTimerRef.current = window.setTimeout(() => {
      isHoldingRef.current = true
      prevRateRef.current = playbackRate
      setIsFastHolding(true)
      setPlaybackRate(2)
      setIsPlaying(true)
    }, 280)
  }

  const handleHoldEnd = (isClickRelease: boolean) => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current)
      holdTimerRef.current = null
    }
    if (isHoldingRef.current) {
      isHoldingRef.current = false
      setIsFastHolding(false)
      setPlaybackRate(prevRateRef.current)
      return
    }
    if (isClickRelease) togglePlay()
  }

  const toggleFullscreen = async () => {
    const el = containerRef.current
    if (!el) return
    setFullscreenError(null)
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen()
      } else {
        await document.exitFullscreen()
      }
    } catch {
      setFullscreenError('Fullscreen is unavailable in this browser context.')
    }
  }

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [])

  // Keyboard shortcuts ignore editable inputs and native interactive buttons/links.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          target.closest('button, a, [role="button"]'))
      ) {
        return
      }
      if (!containerRef.current?.contains(document.activeElement)) return
      if (event.code === 'Space') {
        event.preventDefault()
        togglePlay()
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        seekTo(currentSecondRef.current + 10)
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        seekTo(currentSecondRef.current - 10)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [togglePlay, seekTo])

  const remainingPreview = Math.max(0, Math.ceil(previewLimit - currentSecond))
  const progressPct = Math.min(100, (currentSecond / Math.max(1, video.durationSeconds)) * 100)
  const previewGatePct = Math.min(100, (previewLimit / Math.max(1, video.durationSeconds)) * 100)

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      aria-label={`Lesson player: ${video.title}`}
      className="overflow-hidden rounded-xl border border-[#cbd5e1] bg-[#0f172a] shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1d4ed8]"
    >
      <div className={cn('relative w-full bg-[#f8fafc]', previewLocked ? 'min-h-[360px] sm:aspect-video' : 'aspect-video')}>
        {!isHardBlocked && !canvasUnavailable && (
          <canvas
            ref={canvasRef}
            className={cn('block h-full w-full', previewLocked && 'opacity-25')}
            aria-hidden="true"
          />
        )}

        {(isHardBlocked || canvasUnavailable) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#f8fafc] p-6 text-center">
            <div className="mb-3 flex size-11 items-center justify-center rounded-xl border border-[#fecaca] bg-[#fef2f2] text-[#b91c1c]">
              <Ban className="size-5" aria-hidden="true" />
            </div>
            <h2 className="text-base font-semibold text-[#0f172a]">
              {authorization.reason === 'account_suspended'
                ? 'Playback blocked for suspended account'
                : canvasUnavailable
                  ? 'Could not initialize lesson display'
                  : 'Lecture unavailable'}
            </h2>
            <p className="mt-1 max-w-md text-sm text-[#475569]">{authorization.message}</p>
          </div>
        )}

        {!isHardBlocked && !canvasUnavailable && (
          <>
            <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2">
              {authorization.allowedFullAccess ? (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-[#bbf7d0] bg-white/95 px-2.5 py-1 text-xs font-medium text-[#166534] shadow-xs">
                  <ShieldCheck className="size-3.5" aria-hidden="true" />
                  Full Access Verified
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-[#fde68a] bg-white/95 px-2.5 py-1 text-xs font-medium text-[#92400e] shadow-xs tabular-nums">
                  <Lock className="size-3.5" aria-hidden="true" />
                  {previewLocked ? 'Preview ended' : `${remainingPreview}s free preview left`}
                </span>
              )}
              {isFastHolding && (
                <span className="inline-flex items-center gap-1 rounded-md bg-[#0f172a]/85 px-2.5 py-1 text-xs font-semibold text-white">
                  <FastForward className="size-3.5" aria-hidden="true" />
                  2× Speed
                </span>
              )}
            </div>

            {!previewLocked && (
              <div
                role="button"
                tabIndex={0}
                onPointerDown={handleHoldStart}
                onPointerUp={() => handleHoldEnd(true)}
                onPointerLeave={() => handleHoldEnd(false)}
                onPointerCancel={() => handleHoldEnd(false)}
                onKeyDown={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault()
                    togglePlay()
                  }
                }}
                aria-label={isPlaying ? 'Pause lesson or hold for 2x speed' : 'Start lesson or hold for 2x speed'}
                className={cn(
                  'absolute inset-0 flex items-center justify-center transition-colors duration-150 cursor-pointer',
                  !isPlaying ? 'bg-slate-900/10 hover:bg-slate-900/15' : 'bg-transparent'
                )}
              >
                {!isPlaying && (
                  <span className="flex size-16 items-center justify-center rounded-full bg-[#1d4ed8] text-white shadow-lg">
                    <Play className="size-7 ml-1" fill="currentColor" aria-hidden="true" />
                  </span>
                )}
              </div>
            )}

            {showCaptions && !previewLocked && (
              <div className="pointer-events-none absolute inset-x-4 bottom-4 flex justify-center">
                <p className="max-w-[68ch] rounded-md bg-[#0f172a]/85 px-3 py-1.5 text-center text-xs sm:text-sm text-white leading-snug">
                  {activeSlideInfo.slide.captionText}
                </p>
              </div>
            )}

            {previewLocked && (
              <div
                role="region"
                aria-label="Purchase required to continue watching"
                className="absolute inset-0 flex items-start sm:items-center justify-center overflow-y-auto bg-white/95 p-4 sm:p-6"
              >
                <div className="my-auto w-full max-w-md text-center">
                  <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-xl bg-[#eff6ff] text-[#1d4ed8] border border-[#bfdbfe]">
                    <Lock className="size-6" aria-hidden="true" />
                  </div>
                  <h2 className="text-lg sm:text-xl font-semibold text-[#0f172a] text-balance">
                    Your {previewLimit}-second preview has ended
                  </h2>
                  <p className="mt-1.5 text-sm text-[#475569] text-pretty">
                    Purchase a subscription or annual pass to unlock this complete lecture and every video in the library.
                  </p>

                  <div className="mt-4 grid grid-cols-2 gap-2.5 text-left">
                    <div className="rounded-lg border border-[#e2e8f0] bg-[#f8fafc] p-3">
                      <p className="text-xs font-medium text-[#475569]">Monthly Plan</p>
                      <p className="mt-0.5 text-lg font-bold text-[#0f172a] tabular-nums">
                        {formatCurrency(monthlyPriceInr)}
                      </p>
                      <p className="text-[11px] text-[#64748b]">30-day access</p>
                    </div>
                    <div className="rounded-lg border border-[#bfdbfe] bg-[#eff6ff] p-3">
                      <p className="text-xs font-medium text-[#1e40af]">Annual Pass</p>
                      <p className="mt-0.5 text-lg font-bold text-[#0f172a] tabular-nums">
                        {formatCurrency(annualPriceInr)}
                      </p>
                      <p className="text-[11px] text-[#1e40af]">365-day full access</p>
                    </div>
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                    <Link
                      to={`/checkout?returnTo=${encodeURIComponent(`/watch/${video.id}`)}`}
                      className={buttonVariants({ variant: 'primary', size: 'md' })}
                    >
                      Purchase Access
                    </Link>
                    <Button variant="secondary" size="md" onClick={replayPreview}>
                      <RotateCcw className="size-4" aria-hidden="true" />
                      Replay Preview
                    </Button>
                  </div>
                  <p className="mt-3 text-[11px] text-[#64748b]">
                    Simulated Razorpay checkout · Verification runs locally before unlocking.
                  </p>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Responsive control bar with dedicated non-overlapping seek row */}
      <div className="bg-[#0f172a] px-3 py-2.5 sm:px-4 text-white space-y-1.5">
        <div className="relative flex h-6 items-center">
          <input
            type="range"
            min={0}
            max={video.durationSeconds}
            step={1}
            disabled={isHardBlocked}
            value={Math.min(video.durationSeconds, Math.floor(currentSecond))}
            aria-label="Seek video timeline"
            aria-valuetext={`${formatDuration(currentSecond)} of ${formatDuration(video.durationSeconds)}`}
            onChange={(event) => seekTo(Number(event.target.value))}
            className="peer relative z-10 h-6 w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
          />
          <div className="pointer-events-none absolute inset-x-0 h-2 rounded-full bg-slate-700 overflow-hidden peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#60a5fa]">
            {!authorization.allowedFullAccess && previewLimit > 0 && (
              <div
                className="absolute left-0 top-0 h-full bg-amber-400/50"
                style={{ width: `${previewGatePct}%` }}
                aria-hidden="true"
              />
            )}
            <div
              className="absolute left-0 top-0 h-full bg-[#3b82f6]"
              style={{ width: `${progressPct}%` }}
              aria-hidden="true"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              disabled={isHardBlocked}
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="inline-flex size-9 items-center justify-center rounded-md hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              {isPlaying ? <Pause className="size-4" aria-hidden="true" /> : <Play className="size-4" aria-hidden="true" />}
            </button>
            <button
              type="button"
              disabled={isHardBlocked}
              onClick={() => seekTo(currentSecondRef.current - 10)}
              aria-label="Rewind 10 seconds"
              className="inline-flex size-9 items-center justify-center rounded-md hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <SkipBack className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={isHardBlocked}
              onClick={() => seekTo(currentSecondRef.current + 10)}
              aria-label="Skip forward 10 seconds"
              className="inline-flex size-9 items-center justify-center rounded-md hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <SkipForward className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setIsMuted((m) => !m)}
              aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
              className="inline-flex size-9 items-center justify-center rounded-md hover:bg-slate-800 cursor-pointer"
            >
              {isMuted ? <VolumeX className="size-4" aria-hidden="true" /> : <Volume2 className="size-4" aria-hidden="true" />}
            </button>
            <span className="ml-1 text-xs text-slate-200 tabular-nums whitespace-nowrap">
              {formatDuration(currentSecond)} / {formatDuration(video.durationSeconds)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <label className="sr-only" htmlFor="lesson-quality">
              Video quality
            </label>
            <div className="relative flex items-center">
              <Settings2 className="pointer-events-none absolute left-2 size-3.5 text-slate-300" aria-hidden="true" />
              <select
                id="lesson-quality"
                value={quality}
                onChange={(e) => setQuality(e.target.value)}
                className="h-8 rounded-md border border-slate-600 bg-slate-800 pl-7 pr-2 text-xs text-white cursor-pointer"
              >
                <option value="auto">Auto</option>
                <option value="1080p">1080p</option>
                <option value="720p">720p</option>
                <option value="480p">480p</option>
              </select>
            </div>
            <label className="sr-only" htmlFor="playback-rate">
              Playback speed
            </label>
            <select
              id="playback-rate"
              value={playbackRate}
              onChange={(event) => setPlaybackRate(Number(event.target.value))}
              className="h-8 rounded-md border border-slate-600 bg-slate-800 px-2 text-xs text-white cursor-pointer"
            >
              {[0.75, 1, 1.25, 1.5, 2].map((rate) => (
                <option key={rate} value={rate}>
                  {rate}×
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setShowCaptions((c) => !c)}
              aria-pressed={showCaptions}
              aria-label="Toggle captions"
              className={cn(
                'inline-flex size-9 items-center justify-center rounded-md cursor-pointer',
                showCaptions ? 'bg-[#1d4ed8] text-white' : 'text-slate-300 hover:bg-slate-800'
              )}
            >
              <Captions className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              className="inline-flex size-9 items-center justify-center rounded-md hover:bg-slate-800 cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize2 className="size-4" aria-hidden="true" />
              ) : (
                <Maximize2 className="size-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
        {fullscreenError && (
          <p role="status" className="text-[11px] text-amber-300 pt-0.5">
            {fullscreenError}
          </p>
        )}
      </div>
    </div>
  )
}
