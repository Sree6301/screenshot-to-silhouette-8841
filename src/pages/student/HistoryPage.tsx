import { useState } from 'react'
import { Link } from 'react-router-dom'
import { GraduationCap, Trash2 } from 'lucide-react'
import { AppShell } from '../../components/AppShell'
import { LessonCard } from '../../components/LessonCard'
import { AlertDialog, AlertDialogContent, AlertDialogTrigger } from '../../components/ui/overlays'
import { Button, buttonVariants, EmptyState } from '../../components/ui/primitives'
import { useToast } from '../../components/ui/ToastProvider'
import { useApp } from '../../context/AppContext'
import { pluralize } from '../../lib/utils'
import { clearMyWatchHistory } from '../../services/catalogService'

export function HistoryPage() {
  const { db, currentUser, activeEntitlement } = useApp()
  const { pushToast } = useToast()
  const [clearing, setClearing] = useState(false)

  if (!db || !currentUser) return null

  const unlocked = Boolean(activeEntitlement) || currentUser.role === 'admin'
  const publishedVideos = db.videos.filter((v) => !v.isRemovedFromLibrary && v.visibility === 'published')
  const savedSet = new Set(
    (db.savedLessons ?? [])
      .filter((s) => s.userId === currentUser.id)
      .map((s) => s.videoId)
  )

  const entries = db.watchHistory
    .filter((h) => h.userId === currentUser.id)
    .map((entry) => ({
      entry,
      video: publishedVideos.find((v) => v.id === entry.videoId) ?? null,
    }))
    .filter((item): item is { entry: typeof item.entry; video: NonNullable<typeof item.video> } => Boolean(item.video))
    .sort((a, b) => Date.parse(b.entry.lastWatchedAt) - Date.parse(a.entry.lastWatchedAt))

  const completedCount = entries.filter((item) => item.entry.completionPercentage >= 100).length
  const totalMinutes = Math.round(
    entries.reduce((sum, item) => sum + item.entry.watchedSeconds, 0) / 60
  )
  const pct = publishedVideos.length > 0 ? Math.min(100, (completedCount / publishedVideos.length) * 100) : 0

  const handleClear = async () => {
    setClearing(true)
    const res = await clearMyWatchHistory()
    setClearing(false)
    if (res.ok) {
      pushToast({ title: 'Watch history cleared', tone: 'info' })
    } else {
      pushToast({ title: 'Could not clear history', description: res.error ?? undefined, tone: 'error' })
    }
  }

  return (
    <AppShell mode="student" title="My progress">
      <div className="space-y-6">
        <div className="learning-page-heading" style={{ marginBottom: 0 }}>
          <div>
            <span className="learning-eyebrow">YOUR PERSONAL MILESTONES</span>
            <h1>Your progress</h1>
            <p>A simple view of the lessons you have started and completed.</p>
          </div>
          {entries.length > 0 && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="secondary" size="sm" isLoading={clearing}>
                  <Trash2 className="size-4" aria-hidden="true" />
                  Clear history
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent
                title="Clear your watch history?"
                description={`This removes ${entries.length} watched lecture ${entries.length === 1 ? 'record' : 'records'} from your account. Your purchased library access stays active.`}
                confirmLabel="Clear History"
                onConfirm={() => void handleClear()}
              />
            </AlertDialog>
          )}
        </div>

        {/* Reference-matched milestone overview + animated meter */}
        <section className="space-y-3">
          <div className="learning-progress-overview">
            <div className="learning-progress-overview-icon">
              <GraduationCap className="size-6" aria-hidden="true" />
            </div>
            <div>
              <span className="learning-eyebrow">OVERALL COMPLETION</span>
              <h2 className="mt-1 text-lg font-semibold text-[#0f172a]">
                {completedCount === 0
                  ? 'Every journey starts somewhere.'
                  : `${pluralize(completedCount, 'lesson', 'lessons')} completed`}
              </h2>
              <p className="mt-0.5 text-sm text-[#475569]">
                {totalMinutes === 0
                  ? 'Your progress appears here as you watch lessons.'
                  : `${totalMinutes} minutes of learning tracked on this device.`}
              </p>
            </div>
            <div className="learning-progress-count">
              <strong className="block text-2xl font-bold text-[#0f172a] tabular-nums">
                {completedCount}
              </strong>
              <span className="text-xs text-[#475569]">of {publishedVideos.length} lessons</span>
            </div>
          </div>

          <div
            className="learning-progress-meter"
            role="progressbar"
            aria-label="Lesson completion"
            aria-valuemin={0}
            aria-valuemax={publishedVideos.length}
            aria-valuenow={completedCount}
          >
            <span style={{ width: `${pct}%` }} />
          </div>
        </section>

        {entries.length === 0 ? (
          <EmptyState
            icon={<GraduationCap className="size-5" aria-hidden="true" />}
            title="No watched lessons yet"
            description="Open a lesson in the library to track your learning progress automatically."
            action={
              <Link to="/library" className={buttonVariants({ variant: 'primary' })}>
                Browse lessons
              </Link>
            }
          />
        ) : (
          <section className="space-y-4">
            <div className="learning-section-heading" style={{ marginBottom: 0 }}>
              <div>
                <span className="learning-eyebrow">YOUR HISTORY</span>
                <h2>Recently watched</h2>
              </div>
            </div>
            <div className="learning-lesson-grid">
              {entries.map(({ entry, video }) => (
                <LessonCard
                  key={entry.id}
                  video={video}
                  unlocked={unlocked}
                  isSaved={savedSet.has(video.id)}
                  progressPercent={entry.completionPercentage}
                  previewSeconds={db.settings.previewDurationSeconds}
                />
              ))}
            </div>
          </section>
        )}
      </div>
    </AppShell>
  )
}
