import { Link } from 'react-router-dom'
import { ArrowRight, Bookmark } from 'lucide-react'
import { AppShell } from '../../components/AppShell'
import { LessonCard } from '../../components/LessonCard'
import { buttonVariants, EmptyState } from '../../components/ui/primitives'
import { useApp } from '../../context/AppContext'

export function SavedLessonsPage() {
  const { db, currentUser, activeEntitlement } = useApp()
  if (!db || !currentUser) return null

  const unlocked = Boolean(activeEntitlement) || currentUser.role === 'admin'
  const savedItems = (db.savedLessons ?? []).filter((s) => s.userId === currentUser.id)
  const savedIds = new Set(savedItems.map((s) => s.videoId))
  const savedOrder = new Map(savedItems.map((s) => [s.videoId, Date.parse(s.savedAt) || 0]))

  const historyMap = new Map(
    db.watchHistory
      .filter((h) => h.userId === currentUser.id)
      .map((h) => [h.videoId, h.completionPercentage])
  )

  const videos = db.videos
    .filter((v) => !v.isRemovedFromLibrary && v.visibility === 'published' && savedIds.has(v.id))
    .sort((a, b) => (savedOrder.get(b.id) ?? 0) - (savedOrder.get(a.id) ?? 0))

  return (
    <AppShell mode="student" title="Saved lessons">
      <div className="space-y-6">
        <div className="learning-page-heading" style={{ marginBottom: 0 }}>
          <div>
            <span className="learning-eyebrow">YOUR BOOKMARKS</span>
            <h1>Saved for another day</h1>
            <p>Your personal list of topics to come back to anytime.</p>
          </div>
          <Link to="/library" className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
            Browse library
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>

        {videos.length === 0 ? (
          <EmptyState
            icon={<Bookmark className="size-5" aria-hidden="true" />}
            title="No saved lessons yet"
            description="Tap the bookmark icon on any lesson card and it will be easy to find here."
            action={
              <Link to="/library" className={buttonVariants({ variant: 'primary' })}>
                Browse lessons
              </Link>
            }
          />
        ) : (
          <div className="learning-lesson-grid">
            {videos.map((video) => (
              <LessonCard
                key={video.id}
                video={video}
                unlocked={unlocked}
                isSaved
                progressPercent={historyMap.get(video.id) ?? 0}
                previewSeconds={db.settings.previewDurationSeconds}
              />
            ))}
          </div>
        )}
      </div>
    </AppShell>
  )
}
