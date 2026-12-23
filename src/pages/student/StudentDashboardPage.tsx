import { Link } from 'react-router-dom'
import { ArrowRight, Bookmark, BookOpen, Check, Clock3, GraduationCap, Play } from 'lucide-react'
import { AppShell } from '../../components/AppShell'
import { LessonCard } from '../../components/LessonCard'
import { buttonVariants } from '../../components/ui/primitives'
import { useApp } from '../../context/AppContext'

export function StudentDashboardPage() {
  const { db, currentUser, activeEntitlement } = useApp()
  if (!db || !currentUser) return null

  const publishedVideos = db.videos
    .filter((v) => !v.isRemovedFromLibrary && v.visibility === 'published')
    .sort((a, b) => {
      if (Boolean(a.isRealYoutube) !== Boolean(b.isRealYoutube)) {
        return a.isRealYoutube ? -1 : 1
      }
      if (a.playlistId && b.playlistId && a.playlistId === b.playlistId) {
        return (a.playlistPosition ?? 9999) - (b.playlistPosition ?? 9999)
      }
      return Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
    })

  const historyMap = new Map(
    db.watchHistory
      .filter((h) => h.userId === currentUser.id)
      .map((h) => [h.videoId, h])
  )
  const savedSet = new Set(
    (db.savedLessons ?? [])
      .filter((s) => s.userId === currentUser.id)
      .map((s) => s.videoId)
  )

  const unlocked = Boolean(activeEntitlement) || currentUser.role === 'admin'
  const publishedIds = new Set(publishedVideos.map((v) => v.id))
  const completedVideos = publishedVideos.filter((v) => (historyMap.get(v.id)?.completionPercentage ?? 0) >= 100)
  const completedMinutes = Math.round(
    Array.from(historyMap.values())
      .filter((item) => publishedIds.has(item.videoId))
      .reduce((total, item) => total + item.watchedSeconds, 0) / 60
  )
  const savedCount = publishedVideos.filter((v) => savedSet.has(v.id)).length
  const firstName = currentUser.fullName.split(' ')[0]

  const exploreLessons = publishedVideos.slice(0, 6)

  return (
    <AppShell mode="student" title="Home">
      <div className="learning-page-heading">
        <div>
          <span className="learning-eyebrow">A PLACE TO KEEP GROWING</span>
          <h1>Welcome back, {firstName}</h1>
          <p>
            {unlocked
              ? 'Your full tuition library is unlocked. Pick up where you left off.'
              : `Preview any lecture for ${db.settings.previewDurationSeconds} seconds, then unlock full access anytime.`}
          </p>
        </div>
        <Link to="/library" className="learning-primary-button">
          Browse lessons
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </div>

      {/* Signature Welcome Hero Card with Dual Tilted CSS Card Illustration */}
      <section className="learning-welcome-card" aria-label="Learning introduction">
        <div className="learning-welcome-copy">
          <span className="learning-welcome-kicker">
            {unlocked ? 'FULL LIBRARY ACTIVE' : 'A GOOD DAY TO LEARN'}
          </span>
          <h2>Make room for something new.</h2>
          <p>
            Choose a topic, take it at your own pace, and keep the lessons you want to revisit close by.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Link to="/library" className="learning-welcome-button">
              Explore the library
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
            {!unlocked && (
              <Link
                to="/checkout"
                className="learning-welcome-button"
                style={{ backgroundColor: 'oklch(0.5 0.17 255)', color: '#ffffff', borderColor: 'transparent' }}
              >
                Unlock full access
              </Link>
            )}
          </div>
        </div>

        <div className="learning-welcome-illustration" aria-hidden="true">
          <div className="learning-illustration-card learning-illustration-card--back">
            <span>KEEP GOING</span>
            <div className="learning-illustration-lines">
              <i />
              <i />
              <i />
            </div>
          </div>
          <div className="learning-illustration-card learning-illustration-card--front">
            <div className="learning-illustration-book">
              <BookOpen className="size-5" />
            </div>
            <strong>
              One lesson
              <br />
              at a time.
            </strong>
            <span>YOUR LEARNING JOURNEY</span>
          </div>
        </div>
      </section>

      {/* 3-Column Learning Summary Stat Grid */}
      <section className="learning-stat-grid" aria-label="Learning summary">
        <article className="learning-stat-card">
          <div className="learning-stat-icon learning-stat-icon--blue">
            <Check aria-hidden="true" />
          </div>
          <span className="learning-stat-label">Lessons completed</span>
          <strong className="learning-stat-value">{completedVideos.length}</strong>
          <span className="learning-stat-detail">
            of {publishedVideos.length} published lectures
          </span>
        </article>

        <article className="learning-stat-card">
          <div className="learning-stat-icon learning-stat-icon--sage">
            <Clock3 aria-hidden="true" />
          </div>
          <span className="learning-stat-label">Time invested</span>
          <strong className="learning-stat-value">{completedMinutes} min</strong>
          <span className="learning-stat-detail">Tracked automatically as you watch</span>
        </article>

        <article className="learning-stat-card">
          <div className="learning-stat-icon learning-stat-icon--sand">
            <Bookmark aria-hidden="true" />
          </div>
          <span className="learning-stat-label">Saved for later</span>
          <strong className="learning-stat-value">{savedCount}</strong>
          <span className="learning-stat-detail">Ready when you are</span>
        </article>
      </section>

      {/* Continue learning callout */}
      <section className="learning-section">
        <div className="learning-section-heading">
          <div>
            <span className="learning-eyebrow">PICK UP ANYTIME</span>
            <h2>Continue learning</h2>
          </div>
          <Link to="/history" className="learning-text-link">
            View progress
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>

        {completedVideos.length > 0 ? (
          <div className="learning-progress-callout">
            <div className="learning-progress-icon">
              <GraduationCap className="size-5" aria-hidden="true" />
            </div>
            <div>
              <strong>
                You have completed {completedVideos.length}{' '}
                {completedVideos.length === 1 ? 'lesson' : 'lessons'}.
              </strong>
              <span>Choose your next topic whenever you are ready.</span>
            </div>
            <Link to="/library" className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
              Find another lesson
            </Link>
          </div>
        ) : (
          <div className="learning-empty-callout">
            <div className="learning-empty-icon">
              <Play className="size-5" aria-hidden="true" />
            </div>
            <div>
              <strong>Your next lesson is waiting.</strong>
              <span>Browse the library and start with a topic that interests you.</span>
            </div>
            <Link to="/library" className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
              Choose a lesson
            </Link>
          </div>
        )}
      </section>

      {/* Explore lessons grid */}
      <section className="learning-section">
        <div className="learning-section-heading">
          <div>
            <span className="learning-eyebrow">A FEW IDEAS TO START</span>
            <h2>Explore lessons</h2>
          </div>
          <Link to="/library" className="learning-text-link">
            See all lessons
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="learning-lesson-grid">
          {exploreLessons.map((video) => (
            <LessonCard
              key={video.id}
              video={video}
              unlocked={unlocked}
              isSaved={savedSet.has(video.id)}
              progressPercent={historyMap.get(video.id)?.completionPercentage ?? 0}
              previewSeconds={db.settings.previewDurationSeconds}
            />
          ))}
        </div>
      </section>
    </AppShell>
  )
}
