import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRight, BookOpen, Search } from 'lucide-react'
import { AppShell } from '../../components/AppShell'
import { LessonCard } from '../../components/LessonCard'
import { Button, EmptyState, Input, NativeSelect } from '../../components/ui/primitives'
import { useApp } from '../../context/AppContext'
import { pluralize } from '../../lib/utils'

export function VideoLibraryPage() {
  const { db, currentUser, activeEntitlement } = useApp()
  const [searchParams, setSearchParams] = useSearchParams()

  const query = searchParams.get('q') ?? ''
  const selectedSubject = searchParams.get('subject') ?? 'all'
  const selectedClass = searchParams.get('classLevel') ?? 'all'
  const selectedStatus = searchParams.get('status') ?? 'all'
  const sortOrder = searchParams.get('sort') ?? (db?.youtubeChannel.playlists?.length ? 'playlist' : 'newest')

  const updateParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams)
    if (!value || value === 'all') next.delete(key)
    else next.set(key, value)
    setSearchParams(next, { replace: true })
  }

  const clearFilters = () => {
    setSearchParams(new URLSearchParams(), { replace: true })
  }

  const unlocked = Boolean(activeEntitlement) || currentUser?.role === 'admin'

  const publishedVideos = useMemo(
    () => (db?.videos ?? []).filter((v) => !v.isRemovedFromLibrary && v.visibility === 'published'),
    [db?.videos]
  )

  const historyMap = useMemo(() => {
    const map = new Map<string, number>()
    if (!db || !currentUser) return map
    for (const item of db.watchHistory) {
      if (item.userId === currentUser.id) map.set(item.videoId, item.completionPercentage)
    }
    return map
  }, [db, currentUser])

  const savedSet = useMemo(() => {
    const set = new Set<string>()
    if (!db || !currentUser) return set
    for (const item of db.savedLessons ?? []) {
      if (item.userId === currentUser.id) set.add(item.videoId)
    }
    return set
  }, [db, currentUser])

  const subjects = useMemo(
    () => Array.from(new Set(publishedVideos.map((v) => v.subject))).sort(),
    [publishedVideos]
  )
  const classLevels = useMemo(
    () => Array.from(new Set(publishedVideos.map((v) => v.classLevel))).sort(),
    [publishedVideos]
  )

  const filteredVideos = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const list = publishedVideos.filter((video) => {
      if (selectedSubject !== 'all' && video.subject !== selectedSubject) return false
      if (selectedClass !== 'all' && video.classLevel !== selectedClass) return false
      if (selectedStatus === 'unlocked' && !unlocked) return false
      if (selectedStatus === 'locked' && unlocked) return false
      if (selectedStatus === 'completed' && (historyMap.get(video.id) ?? 0) < 100) return false
      if (needle) {
        const hay = `${video.title} ${video.subject} ${video.chapter} ${video.topic} ${video.instructor} ${video.description}`.toLowerCase()
        if (!hay.includes(needle)) return false
      }
      return true
    })

    return [...list].sort((a, b) => {
      if (sortOrder === 'playlist') {
        const aPl = a.playlistId ? 0 : 1
        const bPl = b.playlistId ? 0 : 1
        if (aPl !== bPl) return aPl - bPl
        if (a.playlistId === b.playlistId) {
          return (a.playlistPosition ?? 9999) - (b.playlistPosition ?? 9999)
        }
        return (a.playlistTitle ?? '').localeCompare(b.playlistTitle ?? '')
      }
      if (sortOrder === 'oldest') return Date.parse(a.publishedAt) - Date.parse(b.publishedAt)
      if (sortOrder === 'duration_asc') return a.durationSeconds - b.durationSeconds
      if (sortOrder === 'title') return a.title.localeCompare(b.title)
      return Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
    })
  }, [publishedVideos, query, selectedSubject, selectedClass, selectedStatus, sortOrder, unlocked, historyMap])

  const hasFilters = Boolean(query.trim()) || selectedSubject !== 'all' || selectedClass !== 'all' || selectedStatus !== 'all'

  if (!db || !currentUser) return null

  return (
    <AppShell mode="student" title="Lesson library">
      <div className="space-y-5">
        <div className="learning-page-heading" style={{ marginBottom: 0 }}>
          <div>
            <span className="learning-eyebrow">YOUR LEARNING LIBRARY</span>
            <h1>Find your next topic</h1>
            <p>Browse lessons curated in your course library.</p>
          </div>
          {!unlocked && (
            <Link to="/checkout" className="learning-primary-button">
              Unlock full library
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          )}
        </div>

        {/* Rounded pill subject filter chips matching reference repo */}
        <div className="learning-subject-filters" role="group" aria-label="Filter by subject">
          <button
            type="button"
            className={`learning-filter-chip${selectedSubject === 'all' ? ' is-active' : ''}`}
            aria-pressed={selectedSubject === 'all'}
            onClick={() => updateParam('subject', 'all')}
          >
            All lessons
          </button>
          {subjects.map((subject) => (
            <button
              key={subject}
              type="button"
              className={`learning-filter-chip${selectedSubject === subject ? ' is-active' : ''}`}
              aria-pressed={selectedSubject === subject}
              onClick={() => updateParam('subject', subject)}
            >
              {subject}
            </button>
          ))}
        </div>

        {/* Secondary search + class/status/sort controls */}
        <form
          onSubmit={(e) => e.preventDefault()}
          className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1fr))]"
        >
          <div className="relative">
            <label htmlFor="library-search" className="sr-only">
              Filter lessons by keyword
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-[#64748b]"
              aria-hidden="true"
            />
            <Input
              id="library-search"
              type="search"
              placeholder="Filter by title, chapter, or topic…"
              value={query}
              onChange={(e) => updateParam('q', e.target.value)}
              className="pl-9 bg-white"
            />
          </div>

          <NativeSelect
            aria-label="Filter by class"
            value={selectedClass}
            onChange={(e) => updateParam('classLevel', e.target.value)}
          >
            <option value="all">All Classes</option>
            {classLevels.map((lvl) => (
              <option key={lvl} value={lvl}>
                {lvl}
              </option>
            ))}
          </NativeSelect>

          <NativeSelect
            aria-label="Filter by access status"
            value={selectedStatus}
            onChange={(e) => updateParam('status', e.target.value)}
          >
            <option value="all">All Statuses</option>
            <option value="unlocked">Unlocked</option>
            <option value="locked">Preview Locked</option>
            <option value="completed">Completed</option>
          </NativeSelect>

          <NativeSelect
            aria-label="Sort lessons"
            value={sortOrder}
            onChange={(e) => updateParam('sort', e.target.value)}
          >
            <option value="playlist">Playlist Order</option>
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
            <option value="title">Title A–Z</option>
            <option value="duration_asc">Shortest First</option>
          </NativeSelect>
        </form>

        <div className="learning-results-line">
          <div className="flex items-center gap-3">
            <span className="tabular-nums font-medium">
              {pluralize(filteredVideos.length, 'lesson', 'lessons')}
            </span>
            {hasFilters && (
              <button type="button" onClick={clearFilters} className="learning-text-link text-xs">
                Clear filters
              </button>
            )}
          </div>
          <span className="learning-local-label">
            <span aria-hidden="true" />
            Saved locally on this device
          </span>
        </div>

        {publishedVideos.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="size-5" aria-hidden="true" />}
            title="No lessons in the library yet"
            description="New lessons published by your instructor will appear here automatically."
          />
        ) : filteredVideos.length === 0 ? (
          <EmptyState
            icon={<Search className="size-5" aria-hidden="true" />}
            title={query ? `No lessons match "${query}"` : 'No lessons match these filters'}
            description="Try another search or choose a different subject."
            action={
              <Button variant="secondary" onClick={clearFilters}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <div className="learning-lesson-grid">
            {filteredVideos.map((video) => (
              <LessonCard
                key={video.id}
                video={video}
                unlocked={unlocked}
                isSaved={savedSet.has(video.id)}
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
