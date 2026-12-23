import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Captions,
  FastForward,
  Lock,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Settings2,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { cn, formatCurrency, formatDuration } from '../lib/utils'
import type { PlaybackAuthorization, Video } from '../types/models'
import { Button, buttonVariants } from './ui/primitives'

interface CaptionTrack {
  languageCode: string
  languageName?: string
  displayName?: string
}

interface YTPlayerInstance {
  getCurrentTime: () => number
  getDuration: () => number
  pauseVideo: () => void
  playVideo: () => void
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void
  mute: () => void
  unMute: () => void
  isMuted: () => boolean
  setPlaybackRate: (rate: number) => void
  getAvailableQualityLevels: () => string[]
  setPlaybackQuality: (quality: string) => void
  getOption: (module: string, option: string) => unknown
  setOption: (module: string, option: string, value: unknown) => void
  destroy: () => void
}

interface YTGlobal {
  Player: new (
    elementId: string,
    config: {
      videoId: string
      host?: string
      playerVars?: Record<string, string | number>
      events?: {
        onReady?: () => void
        onStateChange?: (event: { data: number }) => void
      }
    }
  ) => YTPlayerInstance
}

declare global {
  interface Window {
    YT?: YTGlobal
    onYouTubeIframeAPIReady?: () => void
  }
}

const QUALITY_LABELS: Record<string, string> = {
  auto: 'Auto',
  highres: '4K',
  hd2160: '2160p',
  hd1440: '1440p',
  hd1080: '1080p',
  hd720: '720p',
  large: '480p',
  medium: '360p',
  small: '240p',
  tiny: '144p',
}

let ytApiPromise: Promise<YTGlobal> | null = null

function loadEmbedPlayerApi(): Promise<YTGlobal> {
  if (typeof window === 'undefined') return Promise.reject(new Error('Window unavailable'))
  if (window.YT?.Player) return Promise.resolve(window.YT)
  if (ytApiPromise) return ytApiPromise

  ytApiPromise = new Promise<YTGlobal>((resolve, reject) => {
    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]')
    const previousCallback = window.onYouTubeIframeAPIReady

    window.onYouTubeIframeAPIReady = () => {
      previousCallback?.()
      if (window.YT?.Player) resolve(window.YT)
      else reject(new Error('Video player API failed to initialize.'))
    }

    if (!existing) {
      const script = document.createElement('script')
      script.src = 'https://www.youtube.com/iframe_api'
      script.async = true
      script.onerror = () => {
        ytApiPromise = null
        reject(new Error('Could not load video player. Check your connection.'))
      }
      document.head.appendChild(script)
    }
  })
  return ytApiPromise
}

export function YoutubePreviewPlayer({
  video,
  authorization,
  initialSeconds,
  monthlyPriceInr,
  annualPriceInr,
  onProgress,
}: {
  video: Video
  authorization: PlaybackAuthorization
  initialSeconds: number
  monthlyPriceInr: number
  annualPriceInr: number
  onProgress: (watchedSeconds: number) => void
}) {
  const reactId = useId().replace(/:/g, '')
  const elementId = `lesson-embed-${reactId}`
  const containerRef = useRef<HTMLDivElement | null>(null)
  const playerRef = useRef<YTPlayerInstance | null>(null)
  const lastReportedRef = useRef<number>(Math.floor(initialSeconds))
  const holdTimerRef = useRef<number | null>(null)
  const isHolding2xRef = useRef(false)
  const previousRateRef = useRef(1)

  const [ready, setReady] = useState(false)
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentSecond, setCurrentSecond] = useState(authorization.allowedFullAccess ? Math.floor(initialSeconds) : 0)
  const [duration, setDuration] = useState(video.durationSeconds)
  const [isMuted, setIsMuted] = useState(false)
  const [playbackRate, setPlaybackRate] = useState(1)
  const [isFastHolding, setIsFastHolding] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [previewLocked, setPreviewLocked] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [availableQualities, setAvailableQualities] = useState<string[]>(['auto'])
  const [selectedQuality, setSelectedQuality] = useState('auto')
  const [captionTracks, setCaptionTracks] = useState<CaptionTrack[]>([])
  const [selectedCaption, setSelectedCaption] = useState('off')
  const [skipFeedback, setSkipFeedback] = useState<string | null>(null)

  const previewLimit = authorization.allowedFullAccess
    ? Math.max(duration, video.durationSeconds)
    : Math.max(1, authorization.previewLimitSeconds)

  useEffect(() => {
    let active = true
    let pollTimer: number | null = null

    loadEmbedPlayerApi()
      .then((YT) => {
        if (!active) return
        const startAt = authorization.allowedFullAccess ? Math.max(0, Math.floor(initialSeconds)) : 0
        playerRef.current = new YT.Player(elementId, {
          videoId: video.youtubeVideoId,
          host: 'https://www.youtube-nocookie.com',
          playerVars: {
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            controls: 0,
            disablekb: 1,
            fs: 0,
            iv_load_policy: 3,
            cc_load_policy: 0,
            start: startAt,
          },
          events: {
            onReady: () => {
              if (!active) return
              setReady(true)
              const player = playerRef.current
              if (player) {
                try {
                  const realDur = player.getDuration()
                  if (Number.isFinite(realDur) && realDur > 0) setDuration(realDur)
                } catch {
                  // Fallback to stored duration.
                }
                try {
                  const levels = player.getAvailableQualityLevels?.() ?? []
                  if (Array.isArray(levels) && levels.length > 0) {
                    setAvailableQualities(['auto', ...levels.filter((q) => q !== 'auto')])
                  }
                } catch {
                  // Keep auto only.
                }
              }

              pollTimer = window.setInterval(() => {
                const p = playerRef.current
                if (!p || typeof p.getCurrentTime !== 'function') return
                const current = p.getCurrentTime()
                if (!Number.isFinite(current)) return
                setCurrentSecond(current)

                try {
                  const rawTracks = p.getOption('captions', 'tracklist')
                  if (Array.isArray(rawTracks) && rawTracks.length > 0) {
                    const parsed = rawTracks
                      .filter((t): t is CaptionTrack => Boolean(t && typeof t === 'object' && 'languageCode' in t))
                    if (parsed.length > 0) setCaptionTracks(parsed)
                  }
                } catch {
                  // Caption tracks appear after playback starts if available.
                }

                try {
                  const levels = p.getAvailableQualityLevels?.() ?? []
                  if (Array.isArray(levels) && levels.length > 0) {
                    setAvailableQualities((prev) =>
                      prev.length === levels.length + 1 ? prev : ['auto', ...levels.filter((q) => q !== 'auto')]
                    )
                  }
                } catch {
                  // Ignore quality polling error.
                }

                if (!authorization.allowedFullAccess && current >= previewLimit) {
                  p.pauseVideo()
                  p.seekTo(previewLimit, true)
                  setIsPlaying(false)
                  setPreviewLocked(true)
                  onProgress(previewLimit)
                  return
                }

                const whole = Math.floor(current)
                if (whole - lastReportedRef.current >= 4) {
                  lastReportedRef.current = whole
                  onProgress(whole)
                }
              }, 200)
            },
            onStateChange: (event) => {
              if (!active) return
              // 1 = playing, 2 = paused, 0 = ended
              setIsPlaying(event.data === 1)
            },
          },
        })
      })
      .catch((error: unknown) => {
        if (!active) return
        setLoadError(error instanceof Error ? error.message : 'Unable to load video player.')
      })

    return () => {
      active = false
      if (pollTimer !== null) window.clearInterval(pollTimer)
      if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current)
      try {
        playerRef.current?.destroy()
      } catch {
        // Ignore teardown issues.
      }
      playerRef.current = null
    }
  }, [elementId, video.youtubeVideoId, authorization.allowedFullAccess, previewLimit, initialSeconds, onProgress])

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])

  const flashSkip = (text: string) => {
    setSkipFeedback(text)
    window.setTimeout(() => setSkipFeedback(null), 550)
  }

  const togglePlay = () => {
    const p = playerRef.current
    if (!p || !ready || previewLocked) return
    if (isPlaying) {
      p.pauseVideo()
      setIsPlaying(false)
    } else {
      if (!authorization.allowedFullAccess && currentSecond >= previewLimit) {
        setPreviewLocked(true)
        return
      }
      p.playVideo()
      setIsPlaying(true)
    }
  }

  const seekTo = (target: number) => {
    const p = playerRef.current
    if (!p || !ready) return
    const safe = Math.max(0, Math.min(previewLimit, target))
    p.seekTo(safe, true)
    setCurrentSecond(safe)
    if (!authorization.allowedFullAccess && safe >= previewLimit) {
      p.pauseVideo()
      setIsPlaying(false)
      setPreviewLocked(true)
    } else {
      setPreviewLocked(false)
    }
    onProgress(Math.floor(safe))
  }

  const skipBy = (delta: number) => {
    seekTo(currentSecond + delta)
    flashSkip(delta > 0 ? `+${delta}s` : `${delta}s`)
  }

  const changeSpeed = (rate: number) => {
    setPlaybackRate(rate)
    try {
      playerRef.current?.setPlaybackRate(rate)
    } catch {
      // Ignore if unsupported.
    }
  }

  const changeQuality = (quality: string) => {
    setSelectedQuality(quality)
    try {
      playerRef.current?.setPlaybackQuality(quality)
    } catch {
      // Ignore if unsupported.
    }
  }

  const changeCaption = (langCode: string) => {
    setSelectedCaption(langCode)
    const p = playerRef.current
    if (!p) return
    try {
      if (langCode === 'off') {
        p.setOption('captions', 'track', {})
      } else {
        p.setOption('captions', 'track', { languageCode: langCode })
      }
    } catch {
      // Ignore if unavailable.
    }
  }

  const toggleMute = () => {
    const p = playerRef.current
    if (!p) return
    if (isMuted) {
      p.unMute()
      setIsMuted(false)
    } else {
      p.mute()
      setIsMuted(true)
    }
  }

  const toggleFullscreen = async () => {
    const el = containerRef.current
    if (!el) return
    try {
      if (!document.fullscreenElement) await el.requestFullscreen()
      else await document.exitFullscreen()
    } catch {
      // Ignore fullscreen denial.
    }
  }

  // Long press anywhere on the player surface -> 2x speed while held!
  const handlePointerDown = () => {
    if (previewLocked || !ready) return
    isHolding2xRef.current = false
    holdTimerRef.current = window.setTimeout(() => {
      isHolding2xRef.current = true
      previousRateRef.current = playbackRate
      setIsFastHolding(true)
      try {
        playerRef.current?.setPlaybackRate(2)
        if (!isPlaying) playerRef.current?.playVideo()
      } catch {
        // Ignore.
      }
    }, 280)
  }

  const handlePointerUpOrLeave = (isClickRelease: boolean) => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current)
      holdTimerRef.current = null
    }
    if (isHolding2xRef.current) {
      isHolding2xRef.current = false
      setIsFastHolding(false)
      try {
        playerRef.current?.setPlaybackRate(previousRateRef.current)
      } catch {
        // Ignore.
      }
      return
    }
    if (isClickRelease) {
      togglePlay()
    }
  }

  const handleReplayPreview = () => {
    setPreviewLocked(false)
    seekTo(0)
    try {
      playerRef.current?.playVideo()
      setIsPlaying(true)
    } catch {
      // Ignore.
    }
  }

  const progressPct = Math.min(100, (currentSecond / Math.max(1, duration)) * 100)
  const previewGatePct = Math.min(100, (previewLimit / Math.max(1, duration)) * 100)
  const secondsLeft = Math.max(0, Math.ceil(previewLimit - currentSecond))

  return (
    <div
      ref={containerRef}
      className="overflow-hidden rounded-xl border border-[#cbd5e1] bg-[#0f172a] shadow-sm select-none"
    >
      <div className="relative aspect-video w-full bg-[#0f172a]">
        {loadError ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#f8fafc] p-6 text-center">
            <p className="text-sm font-semibold text-[#0f172a]">Video could not be loaded</p>
            <p className="mt-1 text-xs text-[#475569]">{loadError}</p>
          </div>
        ) : (
          <>
            <div id={elementId} className={cn('h-full w-full pointer-events-none', previewLocked && 'invisible')} />
            {/* Original custom interactive overlay capturing clicks, taps, and long-press 2x */}
            {!previewLocked && (
              <div
                role="button"
                tabIndex={0}
                aria-label={isPlaying ? 'Pause video or hold for 2x speed' : 'Play video or hold for 2x speed'}
                onPointerDown={handlePointerDown}
                onPointerUp={() => handlePointerUpOrLeave(true)}
                onPointerLeave={() => handlePointerUpOrLeave(false)}
                onPointerCancel={() => handlePointerUpOrLeave(false)}
                onKeyDown={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault()
                    togglePlay()
                  } else if (e.key === 'ArrowRight') {
                    e.preventDefault()
                    skipBy(10)
                  } else if (e.key === 'ArrowLeft') {
                    e.preventDefault()
                    skipBy(-10)
                  }
                }}
                className="absolute inset-0 flex items-center justify-center bg-transparent cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#60a5fa]"
              >
                {!isPlaying && (
                  <span className="flex size-16 items-center justify-center rounded-full bg-[#1d4ed8]/95 text-white shadow-lg transition-transform duration-150 hover:scale-105">
                    <Play className="size-7 ml-1" fill="currentColor" aria-hidden="true" />
                  </span>
                )}
              </div>
            )}
          </>
        )}

        {/* Top status chip (no external brand names) */}
        <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2">
          {!authorization.allowedFullAccess && (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-[#fde68a] bg-white/95 px-2.5 py-1 text-xs font-medium text-[#92400e] shadow-xs tabular-nums">
              <Lock className="size-3.5" aria-hidden="true" />
              {previewLocked ? 'Preview ended' : `${secondsLeft}s preview left`}
            </span>
          )}
          {isFastHolding && (
            <span className="inline-flex items-center gap-1 rounded-md bg-[#0f172a]/85 px-2.5 py-1 text-xs font-semibold text-white">
              <FastForward className="size-3.5" aria-hidden="true" />
              2× Speed
            </span>
          )}
          {skipFeedback && (
            <span className="rounded-md bg-[#0f172a]/85 px-2.5 py-1 text-xs font-semibold text-white tabular-nums">
              {skipFeedback}
            </span>
          )}
        </div>

        {/* Payment lock overlay after preview limit */}
        {previewLocked && (
          <div
            role="region"
            aria-label="Purchase required to continue watching"
            className="absolute inset-0 flex items-start sm:items-center justify-center overflow-y-auto bg-white/96 p-4 sm:p-6"
          >
            <div className="my-auto w-full max-w-md text-center">
              <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-xl bg-[#eff6ff] text-[#1d4ed8] border border-[#bfdbfe]">
                <Lock className="size-6" aria-hidden="true" />
              </div>
              <h2 className="text-lg sm:text-xl font-semibold text-[#0f172a]">
                Your {previewLimit}-second preview has ended
              </h2>
              <p className="mt-1.5 text-sm text-[#475569]">
                Purchase access to watch this complete lesson and unlock every course video.
              </p>
              <div className="mt-4 grid grid-cols-2 gap-2.5 text-left">
                <div className="rounded-lg border border-[#e2e8f0] bg-[#f8fafc] p-3">
                  <p className="text-xs font-medium text-[#475569]">Monthly Plan</p>
                  <p className="mt-0.5 text-lg font-bold text-[#0f172a] tabular-nums">
                    {formatCurrency(monthlyPriceInr)}
                  </p>
                </div>
                <div className="rounded-lg border border-[#bfdbfe] bg-[#eff6ff] p-3">
                  <p className="text-xs font-medium text-[#1e40af]">Annual Pass</p>
                  <p className="mt-0.5 text-lg font-bold text-[#0f172a] tabular-nums">
                    {formatCurrency(annualPriceInr)}
                  </p>
                </div>
              </div>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <Link
                  to={`/checkout?returnTo=${encodeURIComponent(`/watch/${video.id}`)}`}
                  className={buttonVariants({ variant: 'primary', size: 'md' })}
                >
                  Purchase Access
                </Link>
                <Button variant="secondary" size="md" onClick={handleReplayPreview}>
                  <RotateCcw className="size-4" aria-hidden="true" />
                  Replay Preview
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Original website custom control bar */}
      <div className="bg-[#0f172a] px-3 py-2.5 sm:px-4 text-white space-y-1.5">
        <div className="relative flex h-6 items-center">
          <input
            type="range"
            min={0}
            max={Math.max(1, Math.floor(duration))}
            step={1}
            value={Math.min(Math.floor(duration), Math.floor(currentSecond))}
            aria-label="Seek video timeline"
            aria-valuetext={`${formatDuration(currentSecond)} of ${formatDuration(duration)}`}
            onChange={(e) => seekTo(Number(e.target.value))}
            className="peer relative z-10 h-6 w-full cursor-pointer opacity-0"
          />
          <div className="pointer-events-none absolute inset-x-0 h-2 rounded-full bg-slate-700 overflow-hidden peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#60a5fa]">
            {!authorization.allowedFullAccess && (
              <div
                className="absolute left-0 top-0 h-full bg-amber-400/50"
                style={{ width: `${previewGatePct}%` }}
                aria-hidden="true"
              />
            )}
            <div
              className="absolute left-0 top-0 h-full bg-[#3b82f6] transition-[width] duration-100"
              style={{ width: `${progressPct}%` }}
              aria-hidden="true"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="inline-flex size-9 items-center justify-center rounded-md hover:bg-slate-800 cursor-pointer"
            >
              {isPlaying ? <Pause className="size-4" aria-hidden="true" /> : <Play className="size-4" aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={() => skipBy(-10)}
              aria-label="Backward 10 seconds"
              className="inline-flex size-9 items-center justify-center rounded-md hover:bg-slate-800 cursor-pointer"
            >
              <SkipBack className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => skipBy(10)}
              aria-label="Forward 10 seconds"
              className="inline-flex size-9 items-center justify-center rounded-md hover:bg-slate-800 cursor-pointer"
            >
              <SkipForward className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
              className="inline-flex size-9 items-center justify-center rounded-md hover:bg-slate-800 cursor-pointer"
            >
              {isMuted ? <VolumeX className="size-4" aria-hidden="true" /> : <Volume2 className="size-4" aria-hidden="true" />}
            </button>
            <span className="ml-1 text-xs text-slate-200 tabular-nums whitespace-nowrap">
              {formatDuration(currentSecond)} / {formatDuration(duration)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Quality Selector */}
            <label className="sr-only" htmlFor={`${elementId}-quality`}>
              Video quality
            </label>
            <div className="relative flex items-center">
              <Settings2 className="pointer-events-none absolute left-2 size-3.5 text-slate-300" aria-hidden="true" />
              <select
                id={`${elementId}-quality`}
                value={selectedQuality}
                onChange={(e) => changeQuality(e.target.value)}
                className="h-8 rounded-md border border-slate-600 bg-slate-800 pl-7 pr-2 text-xs text-white cursor-pointer"
              >
                {availableQualities.map((q) => (
                  <option key={q} value={q}>
                    {QUALITY_LABELS[q] ?? q}
                  </option>
                ))}
              </select>
            </div>

            {/* Captions Language Selector */}
            <label className="sr-only" htmlFor={`${elementId}-captions`}>
              Captions language
            </label>
            <div className="relative flex items-center">
              <Captions className="pointer-events-none absolute left-2 size-3.5 text-slate-300" aria-hidden="true" />
              <select
                id={`${elementId}-captions`}
                value={selectedCaption}
                onChange={(e) => changeCaption(e.target.value)}
                className="h-8 rounded-md border border-slate-600 bg-slate-800 pl-7 pr-2 text-xs text-white cursor-pointer"
              >
                <option value="off">CC Off</option>
                {captionTracks.length === 0 ? (
                  <option value="en">English (Auto)</option>
                ) : (
                  captionTracks.map((track) => (
                    <option key={track.languageCode} value={track.languageCode}>
                      {track.displayName || track.languageName || track.languageCode.toUpperCase()}
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* Playback Speed Selector */}
            <label className="sr-only" htmlFor={`${elementId}-speed`}>
              Playback speed
            </label>
            <select
              id={`${elementId}-speed`}
              value={isFastHolding ? 2 : playbackRate}
              onChange={(e) => changeSpeed(Number(e.target.value))}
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
              onClick={() => void toggleFullscreen()}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              className="inline-flex size-9 items-center justify-center rounded-md hover:bg-slate-800 cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="size-4" aria-hidden="true" /> : <Maximize2 className="size-4" aria-hidden="true" />}
            </button>
          </div>
        </div>
        <p className="text-[11px] text-slate-400">
          Tip: Press and hold on the video for 2× speed · Use left/right arrow keys to skip 10s
        </p>
      </div>
    </div>
  )
}
