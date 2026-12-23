import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  ChartNoAxesColumn,
  Check,
  Code2,
  FlaskConical,
  GraduationCap,
  Lock,
  Video as VideoIcon,
} from 'lucide-react'
import { formatDuration } from '../lib/utils'
import { toggleSavedLessonForCurrentUser } from '../services/catalogService'
import type { Video } from '../types/models'
import { useToast } from './ui/ToastProvider'

function lessonArtClass(subject: string): string {
  switch (subject) {
    case 'Mathematics':
      return 'lesson-art--math'
    case 'Physics':
      return 'lesson-art--physics'
    case 'Chemistry':
      return 'lesson-art--chemistry'
    case 'Biology':
      return 'lesson-art--biology'
    case 'Computer Science':
      return 'lesson-art--cs'
    default:
      return 'lesson-art--english'
  }
}

export function LessonArtThumb({
  subject,
  durationSeconds,
  thumbnailUrl,
  orderNumber,
  className,
}: {
  subject: string
  durationSeconds: number
  thumbnailUrl?: string | null
  orderNumber?: number | null
  className?: string
}) {
  return (
    <div className={`lesson-art ${lessonArtClass(subject)} ${className ?? ''}`}>
      {thumbnailUrl ? (
        <img
          src={thumbnailUrl}
          alt=""
          loading="lazy"
          className="lesson-art-photo"
        />
      ) : (
        <SubjectArtIcon subject={subject} />
      )}
      <span className="lesson-art-subject">
        {orderNumber ? `#${orderNumber} · ` : ''}
        {subject}
      </span>
      <span className="lesson-art-duration">{formatDuration(durationSeconds)}</span>
    </div>
  )
}

function SubjectArtIcon({ subject }: { subject: string }) {
  if (subject === 'Mathematics') return <ChartNoAxesColumn aria-hidden="true" />
  if (subject === 'Physics') return <VideoIcon aria-hidden="true" />
  if (subject === 'Chemistry') return <FlaskConical aria-hidden="true" />
  if (subject === 'Biology') return <GraduationCap aria-hidden="true" />
  if (subject === 'Computer Science') return <Code2 aria-hidden="true" />
  return <BookOpen aria-hidden="true" />
}

export function LessonCard({
  video,
  unlocked,
  isSaved,
  progressPercent = 0,
  previewSeconds = 5,
}: {
  video: Video
  unlocked: boolean
  isSaved: boolean
  progressPercent?: number
  previewSeconds?: number
}) {
  const { pushToast } = useToast()
  const isCompleted = progressPercent >= 100

  const handleToggleSave = async () => {
    try {
      const res = await toggleSavedLessonForCurrentUser(video.id)
      if (!res.ok) {
        pushToast({
          title: 'Could not update saved lessons',
          description: res.error ?? 'Please try again.',
          tone: 'error',
        })
      }
    } catch (error) {
      pushToast({
        title: 'Could not update saved lessons',
        description: error instanceof Error ? error.message : 'Unexpected storage error.',
        tone: 'error',
      })
    }
  }

  return (
    <article className="learning-lesson-card">
      <Link
        to={`/watch/${video.id}`}
        tabIndex={-1}
        aria-hidden="true"
        className={`lesson-art ${lessonArtClass(video.subject)}`}
      >
        {video.thumbnailUrl ? (
          <img
            src={video.thumbnailUrl}
            alt=""
            loading="lazy"
            className="lesson-art-photo"
          />
        ) : (
          <SubjectArtIcon subject={video.subject} />
        )}
        <span className="lesson-art-subject">
          {video.playlistPosition !== null && video.playlistPosition !== undefined
            ? `#${video.playlistPosition + 1} · `
            : ''}
          {video.subject}
        </span>
        <span className="lesson-art-duration">{formatDuration(video.durationSeconds)}</span>
        {isCompleted ? (
          <span className="lesson-art-completed">
            <Check className="size-3" aria-hidden="true" />
            Completed
          </span>
        ) : !unlocked ? (
          <span className="lesson-art-completed" style={{ color: 'oklch(0.45 0.12 72)' }}>
            <Lock className="size-3" aria-hidden="true" />
            {previewSeconds}s preview
          </span>
        ) : null}
        {progressPercent > 0 && progressPercent < 100 && (
          <div className="absolute inset-x-0 bottom-0 h-1 bg-white/60" aria-hidden="true">
            <div className="h-full bg-[#1d4ed8]" style={{ width: `${Math.min(100, progressPercent)}%` }} />
          </div>
        )}
      </Link>

      <div className="learning-lesson-card-body">
        <div className="learning-lesson-meta">
          <span className="truncate">
            {video.classLevel} · {video.chapter}
          </span>
          <button
            type="button"
            className={`learning-save-button${isSaved ? ' is-saved' : ''}`}
            onClick={() => void handleToggleSave()}
            aria-label={`Save ${video.title}`}
            aria-pressed={isSaved}
          >
            <Bookmark className="size-4" fill={isSaved ? 'currentColor' : 'none'} aria-hidden="true" />
          </button>
        </div>

        <Link to={`/watch/${video.id}`} className="learning-lesson-title line-clamp-2">
          {video.title}
        </Link>
        <p className="line-clamp-2">{video.description}</p>

        <div className="learning-lesson-card-footer">
          <span className={unlocked ? 'learning-ready-tag' : 'learning-preview-tag'}>
            {unlocked ? 'Unlocked' : 'Preview available'}
          </span>
          <Link
            to={`/watch/${video.id}`}
            tabIndex={-1}
            aria-hidden="true"
            className="learning-card-open"
          >
            Open lesson
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </article>
  )
}
