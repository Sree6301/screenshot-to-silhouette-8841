import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Bookmark, CheckCircle2, Info, Lock, ShieldCheck } from 'lucide-react'
import { AppShell } from '../../components/AppShell'
import { LessonPlayer } from '../../components/LessonPlayer'
import { LessonArtThumb } from '../../components/LessonCard'
import { YoutubePreviewPlayer } from '../../components/YoutubePreviewPlayer'
import { Badge, Button, buttonVariants, Card, EmptyState, Skeleton } from '../../components/ui/primitives'
import { useToast } from '../../components/ui/ToastProvider'
import { useApp } from '../../context/AppContext'
import { formatDate, formatDuration } from '../../lib/utils'
import { isRealYoutubeVideoId } from '../../lib/youtubeApi'
import {
  getPlaybackAuthorization,
  recordWatchProgress,
  toggleSavedLessonForCurrentUser,
} from '../../services/catalogService'
import type { PlaybackAuthorization } from '../../types/models'

export function WatchPage() {
  const { videoId = '' } = useParams()
  const { db, currentUser, activeEntitlement } = useApp()
  const { pushToast } = useToast()
  const [authorization, setAuthorization] = useState<PlaybackAuthorization | null>(null)
  const [progressError, setProgressError] = useState<string | null>(null)

  const video = db?.videos.find((v) => v.id === videoId) ?? null
  const watchEntry = db?.watchHistory.find(
    (h) => h.userId === currentUser?.id && h.videoId === videoId
  )
  const isAdmin = currentUser?.role === 'admin'
  const hasLibraryAccess = Boolean(activeEntitlement) || isAdmin
  const isSaved = (db?.savedLessons ?? []).some(
    (s) => s.userId === currentUser?.id && s.videoId === videoId
  )

  useEffect(() => {
    let active = true
    getPlaybackAuthorization(videoId).then((res) => {
      if (!active) return
      setAuthorization(res.data)
    })
    return () => {
      active = false
    }
  }, [videoId, activeEntitlement?.id, activeEntitlement?.status, currentUser?.id, db?.settings.previewDurationSeconds])

  const handleProgress = useCallback(
    (watchedSeconds: number) => {
      void recordWatchProgress({ videoId, watchedSeconds })
        .then((res) => {
          if (!res.ok) setProgressError(res.error ?? 'Could not save watch progress.')
          else setProgressError(null)
        })
        .catch(() => {
          setProgressError('Could not save watch progress.')
        })
    },
    [videoId]
  )

  if (!db || !currentUser) return null

  const hiddenFromStudent = !video || (!isAdmin && (video.isRemovedFromLibrary || video.visibility !== 'published'))
  if (hiddenFromStudent) {
    return (
      <AppShell mode="student" title="Video Not Found">
        <EmptyState
          icon={<Lock className="size-5" aria-hidden="true" />}
          title="This lecture is unavailable"
          description="It may have been unpublished or removed from the active library by an administrator."
          action={
            <Link to="/library" className={buttonVariants({ variant: 'primary' })}>
              Back to Library
            </Link>
          }
        />
      </AppShell>
    )
  }

  const isRealYt = Boolean(video.isRealYoutube) || isRealYoutubeVideoId(video.youtubeVideoId)

  const related = db.videos
    .filter((v) => v.id !== video.id && !v.isRemovedFromLibrary && v.visibility === 'published')
    .sort((a, b) => {
      if (video.playlistId) {
        const aSame = a.playlistId === video.playlistId ? 0 : 1
        const bSame = b.playlistId === video.playlistId ? 0 : 1
        if (aSame !== bSame) return aSame - bSame
        if (aSame === 0 && bSame === 0) {
          return (a.playlistPosition ?? 9999) - (b.playlistPosition ?? 9999)
        }
      }
      return Number(b.subject === video.subject) - Number(a.subject === video.subject)
    })
    .slice(0, 8)

  const authReady = authorization !== null
  const unlockedForThisVideo = Boolean(authorization?.allowedFullAccess)

  return (
    <AppShell mode="student" title={video.title}>
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-3">
          <Link
            to="/library"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#475569] hover:text-[#0f172a]"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back to Library
          </Link>
          {authorization && (
            unlockedForThisVideo ? (
              <Badge tone="green">
                <ShieldCheck className="size-3.5" aria-hidden="true" />
                Unlocked
              </Badge>
            ) : (
              <Badge tone="amber">
                <Lock className="size-3.5" aria-hidden="true" />
                {authorization.previewLimitSeconds}s Preview
              </Badge>
            )
          )}
        </div>

        {progressError && (
          <div role="status" className="rounded-lg border border-[#fde68a] bg-[#fffbeb] px-3 py-2 text-xs text-[#92400e]">
            {progressError}
          </div>
        )}

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0 space-y-5">
            {!authReady ? (
              <Skeleton className="aspect-video w-full rounded-xl" />
            ) : isRealYt && authorization.reason !== 'video_unavailable' && authorization.reason !== 'account_suspended' ? (
              <YoutubePreviewPlayer
                key={`yt:${video.id}:${authorization.allowedFullAccess}:${authorization.reason}`}
                video={video}
                authorization={authorization}
                initialSeconds={watchEntry?.watchedSeconds ?? 0}
                monthlyPriceInr={db.settings.monthlyPriceInr}
                annualPriceInr={db.settings.annualPriceInr}
                onProgress={handleProgress}
              />
            ) : (
              <LessonPlayer
                key={`${video.id}:${authorization.allowedFullAccess}:${authorization.reason}`}
                video={video}
                authorization={authorization}
                initialSeconds={watchEntry?.watchedSeconds ?? 0}
                monthlyPriceInr={db.settings.monthlyPriceInr}
                annualPriceInr={db.settings.annualPriceInr}
                onProgress={handleProgress}
              />
            )}

            <Card className="p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#1e40af]">
                    {video.subject} · {video.classLevel} · {video.chapter}
                  </p>
                  <h1 className="mt-1 text-xl sm:text-2xl font-semibold text-[#0f172a] leading-snug text-balance">
                    {video.title}
                  </h1>
                  <p className="mt-1 text-xs text-[#64748b]">
                    Instructor: {video.instructor} · Published {formatDate(video.publishedAt)} · {formatDuration(video.durationSeconds)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-pressed={isSaved}
                    onClick={() => {
                      void toggleSavedLessonForCurrentUser(video.id)
                        .then((res) => {
                          if (!res.ok) {
                            pushToast({ title: 'Could not save lesson', description: res.error ?? 'Try again.', tone: 'error' })
                          }
                        })
                        .catch(() => {
                          pushToast({ title: 'Could not save lesson', tone: 'error' })
                        })
                    }}
                  >
                    <Bookmark className="size-4" fill={isSaved ? 'currentColor' : 'none'} aria-hidden="true" />
                    Save for later
                  </Button>
                  {!hasLibraryAccess && (
                    <Link
                      to={`/checkout?returnTo=${encodeURIComponent(`/watch/${video.id}`)}`}
                      className={buttonVariants({ variant: 'primary', size: 'sm' })}
                    >
                      Purchase Access
                    </Link>
                  )}
                </div>
              </div>

              <p className="text-sm text-[#334155] leading-relaxed max-w-[68ch] text-pretty">
                {video.description}
              </p>

              <div className="border-t border-[#e2e8f0] pt-4">
                <h2 className="text-sm font-semibold text-[#0f172a] mb-2.5">Lesson Outline</h2>
                <ul className="space-y-2">
                  {video.lessonSlides.map((slide) => (
                    <li
                      key={`${video.id}-${slide.startSecond}`}
                      className="flex items-start justify-between gap-3 rounded-lg bg-[#f8fafc] border border-[#e2e8f0] px-3 py-2 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-[#0f172a]">{slide.heading}</p>
                        <p className="text-xs text-[#475569]">{slide.subtitle}</p>
                      </div>
                      <span className="shrink-0 text-xs font-medium text-[#64748b] tabular-nums">
                        {formatDuration(slide.startSecond)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <details className="rounded-lg border border-[#e2e8f0] bg-[#f8fafc] p-3.5 text-xs text-[#475569]">
                <summary className="flex cursor-pointer items-center gap-2 font-medium text-[#0f172a]">
                  <Info className="size-4 text-[#1d4ed8] shrink-0" aria-hidden="true" />
                  Playback authorization and privacy note
                </summary>
                <p className="mt-2 leading-relaxed">
                  Preview limits and full access are verified inside the platform authorization check (token:{' '}
                  <code className="text-[11px] bg-white px-1 py-0.5 rounded border border-[#e2e8f0]">
                    {authorization?.authorizationToken ?? 'pending'}
                  </code>
                  ). No direct external watch links or download controls are shown. For strict DRM protection and 100% unbranded native HLS streaming with multi-language WebVTT captions, connect self-hosted video or a dedicated streaming provider.
                </p>
              </details>
            </Card>
          </div>

          <aside className="space-y-3">
            <h2 className="text-sm font-semibold text-[#0f172a]">
              {video.playlistTitle ? `In series: ${video.playlistTitle}` : 'Up Next'}
            </h2>
            <div className="space-y-3">
              {related.map((item) => {
                const progress = db.watchHistory.find(
                  (h) => h.userId === currentUser.id && h.videoId === item.id
                )
                return (
                  <Link
                    key={item.id}
                    to={`/watch/${item.id}`}
                    className="group surface-card block overflow-hidden hover:border-[#cbd5e1] transition-colors duration-150"
                  >
                    <LessonArtThumb
                      subject={item.subject}
                      durationSeconds={item.durationSeconds}
                      thumbnailUrl={item.thumbnailUrl}
                      orderNumber={item.playlistPosition !== null && item.playlistPosition !== undefined ? item.playlistPosition + 1 : null}
                      className="h-[108px]"
                    />
                    <div className="p-3">
                      <p className="text-sm font-semibold text-[#0f172a] line-clamp-2 group-hover:text-[#1d4ed8]">
                        {item.title}
                      </p>
                      <div className="mt-1.5 flex items-center justify-between text-xs text-[#64748b]">
                        <span>{hasLibraryAccess ? 'Unlocked' : 'Preview'}</span>
                        {progress && progress.completionPercentage >= 100 && (
                          <span className="inline-flex items-center gap-1 text-[#166534]">
                            <CheckCircle2 className="size-3" aria-hidden="true" />
                            Done
                          </span>
                        )}
                      </div>
                    </div>
                  </Link>
                )
              })}
            </div>
          </aside>
        </div>
      </div>
    </AppShell>
  )
}
