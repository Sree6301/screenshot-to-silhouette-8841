import { issuePlaybackToken } from '../lib/crypto'
import { createId, isFutureTimestamp } from '../lib/utils'
import { fetchFullYoutubeChannelData } from '../lib/youtubeApi'
import type {
  ApiResult,
  Category,
  Entitlement,
  LocalDatabase,
  PlaybackAuthorization,
  ThumbnailAccent,
  Video,
  VideoVisibility,
  WatchHistoryItem,
  YoutubeSyncLog,
} from '../types/models'
import { resolveAuthenticatedUser } from './authService'
import { appendAuditLog, appendNotification, commitDatabase, ensureDatabase } from './dbStore'

export function getActiveEntitlementForUser(db: LocalDatabase, userId: string): Entitlement | null {
  const matches = db.entitlements
    .filter((ent) => ent.userId === userId)
    .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0))

  return matches.find((ent) => ent.status === 'active' && isFutureTimestamp(ent.expiresAt)) ?? null
}

export async function getPlaybackAuthorization(videoId: string): Promise<ApiResult<PlaybackAuthorization>> {
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved) {
    return { ok: false, data: null, error: 'Sign in to watch tuition videos.', code: 'UNAUTHORIZED' }
  }

  const video = db.videos.find((v) => v.id === videoId)
  const issuedAt = new Date().toISOString()
  const previewLimit = db.settings.previewDurationSeconds

  if (!video) {
    const token = await issuePlaybackToken(resolved.user.id, videoId, false, issuedAt)
    return {
      ok: true,
      data: {
        allowedFullAccess: false,
        previewLimitSeconds: 0,
        reason: 'video_unavailable',
        entitlement: null,
        issuedAt,
        authorizationToken: token,
        message: 'This video is currently unavailable in the library.',
      },
      error: null,
    }
  }

  if (resolved.user.accountStatus === 'suspended') {
    const token = await issuePlaybackToken(resolved.user.id, videoId, false, issuedAt)
    return {
      ok: true,
      data: {
        allowedFullAccess: false,
        previewLimitSeconds: 0,
        reason: 'account_suspended',
        entitlement: null,
        issuedAt,
        authorizationToken: token,
        message: 'Account suspended. Contact support to restore access.',
      },
      error: null,
    }
  }

  if (resolved.user.role === 'admin') {
    const token = await issuePlaybackToken(resolved.user.id, videoId, true, issuedAt)
    return {
      ok: true,
      data: {
        allowedFullAccess: true,
        previewLimitSeconds: previewLimit,
        reason: 'admin_access',
        entitlement: null,
        issuedAt,
        authorizationToken: token,
        message: 'Administrator full preview access.',
      },
      error: null,
    }
  }

  if (video.isRemovedFromLibrary || video.visibility !== 'published') {
    const token = await issuePlaybackToken(resolved.user.id, videoId, false, issuedAt)
    return {
      ok: true,
      data: {
        allowedFullAccess: false,
        previewLimitSeconds: 0,
        reason: 'video_unavailable',
        entitlement: null,
        issuedAt,
        authorizationToken: token,
        message: 'This video is currently unavailable in the library.',
      },
      error: null,
    }
  }

  const active = getActiveEntitlementForUser(db, resolved.user.id)
  if (active) {
    const token = await issuePlaybackToken(resolved.user.id, videoId, true, issuedAt)
    return {
      ok: true,
      data: {
        allowedFullAccess: true,
        previewLimitSeconds: previewLimit,
        reason: 'active_entitlement',
        entitlement: active,
        issuedAt,
        authorizationToken: token,
        message: 'Full library access verified.',
      },
      error: null,
    }
  }

  const latest =
    db.entitlements
      .filter((e) => e.userId === resolved.user.id)
      .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0))[0] ?? null

  const reason =
    latest?.status === 'revoked'
      ? 'entitlement_revoked'
      : latest
        ? 'entitlement_expired'
        : 'no_entitlement'

  const token = await issuePlaybackToken(resolved.user.id, videoId, false, issuedAt)
  return {
    ok: true,
    data: {
      allowedFullAccess: false,
      previewLimitSeconds: previewLimit,
      reason,
      entitlement: latest,
      issuedAt,
      authorizationToken: token,
      message:
        reason === 'entitlement_revoked'
          ? `Access was revoked. Preview is limited to ${previewLimit} seconds.`
          : reason === 'entitlement_expired'
            ? `Your pass expired. Renew to continue past the ${previewLimit}-second preview.`
            : `Watch a ${previewLimit}-second preview. Purchase access to unlock the full lecture.`,
    },
    error: null,
  }
}

export async function recordWatchProgress(input: {
  videoId: string
  watchedSeconds: number
}): Promise<ApiResult<WatchHistoryItem>> {
  if (!Number.isFinite(input.watchedSeconds) || input.watchedSeconds < 0) {
    return { ok: false, data: null, error: 'Invalid playback timestamp.', code: 'VALIDATION_ERROR' }
  }
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved) {
    return { ok: false, data: null, error: 'Sign in required.', code: 'UNAUTHORIZED' }
  }
  if (resolved.user.accountStatus === 'suspended') {
    return { ok: false, data: null, error: 'Account is suspended.', code: 'SUSPENDED' }
  }
  const video = db.videos.find((v) => v.id === input.videoId)
  if (!video || (resolved.user.role !== 'admin' && (video.isRemovedFromLibrary || video.visibility !== 'published'))) {
    return { ok: false, data: null, error: 'Video unavailable.', code: 'NOT_FOUND' }
  }

  const active = resolved.user.role === 'admin' || Boolean(getActiveEntitlementForUser(db, resolved.user.id))
  const maxAllowedSeconds = active
    ? video.durationSeconds
    : Math.min(video.durationSeconds, db.settings.previewDurationSeconds)
  const clampedSeconds = Math.max(0, Math.min(maxAllowedSeconds, Math.floor(input.watchedSeconds)))
  const pct = video.durationSeconds > 0 ? Math.min(100, Math.round((clampedSeconds / video.durationSeconds) * 100)) : 0
  const now = new Date().toISOString()

  const existing = db.watchHistory.find(
    (item) => item.userId === resolved.user.id && item.videoId === input.videoId
  )

  const record: WatchHistoryItem = existing
    ? {
        ...existing,
        watchedSeconds: clampedSeconds,
        completionPercentage: pct,
        lastWatchedAt: now,
      }
    : {
        id: createId('wh'),
        userId: resolved.user.id,
        videoId: input.videoId,
        watchedSeconds: clampedSeconds,
        completionPercentage: pct,
        lastWatchedAt: now,
      }

  const nextDb: LocalDatabase = {
    ...db,
    watchHistory: existing
      ? db.watchHistory.map((item) => (item.id === existing.id ? record : item))
      : [record, ...db.watchHistory],
  }
  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  return { ok: true, data: record, error: null }
}

export async function clearMyWatchHistory(): Promise<ApiResult<null>> {
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved) return { ok: false, data: null, error: 'Sign in required.', code: 'UNAUTHORIZED' }
  const nextDb: LocalDatabase = {
    ...db,
    watchHistory: db.watchHistory.filter((item) => item.userId !== resolved.user.id),
  }
  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  return { ok: true, data: null, error: null }
}

export async function toggleSavedLessonForCurrentUser(videoId: string): Promise<ApiResult<{ saved: boolean }>> {
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved) return { ok: false, data: null, error: 'Sign in to save lessons.', code: 'UNAUTHORIZED' }
  if (resolved.user.accountStatus === 'suspended') {
    return { ok: false, data: null, error: 'Suspended accounts cannot modify saved lessons.', code: 'SUSPENDED' }
  }

  const list = db.savedLessons ?? []
  const exists = list.some((s) => s.userId === resolved.user.id && s.videoId === videoId)

  if (!exists) {
    const video = db.videos.find((v) => v.id === videoId)
    if (!video || (resolved.user.role !== 'admin' && (video.isRemovedFromLibrary || video.visibility !== 'published'))) {
      return { ok: false, data: null, error: 'This lesson is unavailable to save.', code: 'NOT_FOUND' }
    }
  }

  const nextSaved = exists
    ? list.filter((s) => !(s.userId === resolved.user.id && s.videoId === videoId))
    : [{ userId: resolved.user.id, videoId, savedAt: new Date().toISOString() }, ...list]

  const saved = commitDatabase({ ...db, savedLessons: nextSaved })
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  return { ok: true, data: { saved: !exists }, error: null }
}

export async function updateVideoDetails(input: {
  videoId: string
  title: string
  description: string
  categoryId: string | null
  visibility: VideoVisibility
}): Promise<ApiResult<Video>> {
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved || resolved.user.role !== 'admin') {
    return { ok: false, data: null, error: 'Administrator access required.', code: 'FORBIDDEN' }
  }
  const target = db.videos.find((v) => v.id === input.videoId)
  if (!target) return { ok: false, data: null, error: 'Video not found.', code: 'NOT_FOUND' }
  const title = input.title.trim()
  if (!title) return { ok: false, data: null, error: 'Enter a video title.', code: 'VALIDATION_ERROR' }

  let category: Category | null = null
  if (input.categoryId) {
    category = db.categories.find((c) => c.id === input.categoryId) ?? null
    if (!category) {
      return { ok: false, data: null, error: 'Selected category no longer exists.', code: 'NOT_FOUND' }
    }
  }

  const updated: Video = {
    ...target,
    title,
    description: input.description.trim(),
    categoryId: category?.id ?? null,
    subject: category?.subject ?? target.subject,
    classLevel: category?.classLevel ?? target.classLevel,
    course: category?.course ?? target.course,
    chapter: category?.chapter ?? target.chapter,
    topic: category?.topic ?? target.topic,
    visibility: input.visibility,
    updatedAt: new Date().toISOString(),
  }

  let nextDb: LocalDatabase = {
    ...db,
    videos: db.videos.map((v) => (v.id === target.id ? updated : v)),
  }
  nextDb = appendAuditLog(nextDb, resolved.user, {
    action: 'video.updated',
    targetType: 'video',
    targetId: target.id,
    summary: `Updated video "${updated.title}"`,
    details: `Visibility set to ${updated.visibility}${category ? `, category ${category.name}` : ''}.`,
  })
  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  return { ok: true, data: updated, error: null }
}

export async function refreshVideoMetadataFromYoutube(videoId: string): Promise<ApiResult<Video>> {
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved || resolved.user.role !== 'admin') {
    return { ok: false, data: null, error: 'Administrator access required.', code: 'FORBIDDEN' }
  }
  if (!db.youtubeChannel.connected) {
    return { ok: false, data: null, error: 'Connect a YouTube channel before refreshing metadata.', code: 'VALIDATION_ERROR' }
  }
  const target = db.videos.find((v) => v.id === videoId)
  if (!target) return { ok: false, data: null, error: 'Video not found.', code: 'NOT_FOUND' }
  const now = new Date().toISOString()
  const updated: Video = {
    ...target,
    title: target.originalYoutubeTitle,
    description: target.originalYoutubeDescription,
    lastSyncedAt: now,
    updatedAt: now,
  }
  let nextDb: LocalDatabase = {
    ...db,
    videos: db.videos.map((v) => (v.id === videoId ? updated : v)),
  }
  nextDb = appendAuditLog(nextDb, resolved.user, {
    action: 'video.metadata_refreshed',
    targetType: 'video',
    targetId: videoId,
    summary: `Refreshed YouTube metadata for "${updated.title}"`,
    details: `Restored original cached metadata for YouTube ID ${updated.youtubeVideoId}.`,
  })
  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  return { ok: true, data: updated, error: null }
}

export async function setVideoRemovedFromLibrary(videoId: string, removed: boolean): Promise<ApiResult<Video>> {
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved || resolved.user.role !== 'admin') {
    return { ok: false, data: null, error: 'Administrator access required.', code: 'FORBIDDEN' }
  }
  const target = db.videos.find((v) => v.id === videoId)
  if (!target) return { ok: false, data: null, error: 'Video not found.', code: 'NOT_FOUND' }
  const updated: Video = removed
    ? {
        ...target,
        previousVisibility: target.visibility === 'unavailable' ? 'published' : target.visibility,
        isRemovedFromLibrary: true,
        visibility: 'unavailable',
        updatedAt: new Date().toISOString(),
      }
    : {
        ...target,
        isRemovedFromLibrary: false,
        visibility: target.previousVisibility ?? 'published',
        previousVisibility: undefined,
        updatedAt: new Date().toISOString(),
      }

  let nextDb: LocalDatabase = {
    ...db,
    videos: db.videos.map((v) => (v.id === videoId ? updated : v)),
  }
  nextDb = appendAuditLog(nextDb, resolved.user, {
    action: removed ? 'video.removed' : 'video.restored',
    targetType: 'video',
    targetId: videoId,
    summary: removed
      ? `Removed "${updated.title}" from active library`
      : `Restored "${updated.title}" to active library`,
    details: 'Original YouTube video remains untouched.',
  })
  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  return { ok: true, data: updated, error: null }
}

export async function saveCategory(input: {
  id?: string
  name: string
  description: string
  subject: string
  classLevel: string
  course: string
  chapter: string
  topic: string
}): Promise<ApiResult<Category>> {
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved || resolved.user.role !== 'admin') {
    return { ok: false, data: null, error: 'Administrator access required.', code: 'FORBIDDEN' }
  }
  const name = input.name.trim()
  if (!name) return { ok: false, data: null, error: 'Enter a category name.', code: 'VALIDATION_ERROR' }

  const existing = input.id ? db.categories.find((c) => c.id === input.id) : undefined
  const category: Category = existing
    ? {
        ...existing,
        name,
        description: input.description.trim(),
        subject: input.subject.trim() || 'General',
        classLevel: input.classLevel.trim() || 'Class 12',
        course: input.course.trim() || 'Core Track',
        chapter: input.chapter.trim() || 'Overview',
        topic: input.topic.trim() || name,
      }
    : {
        id: createId('cat'),
        name,
        description: input.description.trim(),
        subject: input.subject.trim() || 'General',
        classLevel: input.classLevel.trim() || 'Class 12',
        course: input.course.trim() || 'Core Track',
        chapter: input.chapter.trim() || 'Overview',
        topic: input.topic.trim() || name,
        createdAt: new Date().toISOString(),
      }

  const now = new Date().toISOString()
  let nextDb: LocalDatabase = {
    ...db,
    categories: existing
      ? db.categories.map((c) => (c.id === existing.id ? category : c))
      : [category, ...db.categories],
    videos: existing
      ? db.videos.map((v) =>
          v.categoryId === category.id
            ? {
                ...v,
                subject: category.subject,
                classLevel: category.classLevel,
                course: category.course,
                chapter: category.chapter,
                topic: category.topic,
                updatedAt: now,
              }
            : v
        )
      : db.videos,
  }
  nextDb = appendAuditLog(nextDb, resolved.user, {
    action: existing ? 'category.updated' : 'category.created',
    targetType: 'category',
    targetId: category.id,
    summary: `${existing ? 'Updated' : 'Created'} category "${category.name}"`,
    details: `${category.subject} · ${category.classLevel} · ${category.chapter}`,
  })
  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  return { ok: true, data: category, error: null }
}

export async function deleteCategory(categoryId: string): Promise<ApiResult<null>> {
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved || resolved.user.role !== 'admin') {
    return { ok: false, data: null, error: 'Administrator access required.', code: 'FORBIDDEN' }
  }
  const target = db.categories.find((c) => c.id === categoryId)
  if (!target) return { ok: false, data: null, error: 'Category not found.', code: 'NOT_FOUND' }
  let nextDb: LocalDatabase = {
    ...db,
    categories: db.categories.filter((c) => c.id !== categoryId),
    videos: db.videos.map((v) => (v.categoryId === categoryId ? { ...v, categoryId: null } : v)),
  }
  nextDb = appendAuditLog(nextDb, resolved.user, {
    action: 'category.deleted',
    targetType: 'category',
    targetId: categoryId,
    summary: `Deleted category "${target.name}"`,
    details: 'Assigned videos were kept uncategorized.',
  })
  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  return { ok: true, data: null, error: null }
}

export async function connectYoutubeChannel(input: {
  channelTitle: string
  channelHandle: string
  oauthEmail: string
}): Promise<ApiResult<LocalDatabase['youtubeChannel']>> {
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved || resolved.user.role !== 'admin') {
    return { ok: false, data: null, error: 'Administrator access required.', code: 'FORBIDDEN' }
  }
  const title = input.channelTitle.trim()
  const handleInput = input.channelHandle.trim()
  if (!title) return { ok: false, data: null, error: 'Enter a channel name.', code: 'VALIDATION_ERROR' }
  if (!handleInput) return { ok: false, data: null, error: 'Enter a channel handle.', code: 'VALIDATION_ERROR' }

  const now = new Date().toISOString()
  const channelId = `UC_${handleInput.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12) || 'channel'}_demo`
  const nextChannel = {
    ...db.youtubeChannel,
    connected: true,
    channelId,
    channelTitle: title,
    channelHandle: handleInput.startsWith('@') ? handleInput : `@${handleInput}`,
    uploadsPlaylistId: `UU_${channelId.slice(3)}`,
    oauthEmail: input.oauthEmail.trim() || resolved.user.email,
    oauthStatus: 'connected' as const,
    lastConnectedAt: now,
  }
  let nextDb: LocalDatabase = { ...db, youtubeChannel: nextChannel }
  nextDb = appendAuditLog(nextDb, resolved.user, {
    action: 'youtube.connected',
    targetType: 'youtube',
    targetId: channelId,
    summary: `Connected YouTube channel ${nextChannel.channelTitle}`,
    details: `Simulated Google OAuth 2.0 connection for ${nextChannel.oauthEmail}.`,
  })
  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  return { ok: true, data: nextChannel, error: null }
}

export async function disconnectYoutubeChannel(): Promise<ApiResult<LocalDatabase['youtubeChannel']>> {
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved || resolved.user.role !== 'admin') {
    return { ok: false, data: null, error: 'Administrator access required.', code: 'FORBIDDEN' }
  }
  const nextChannel = {
    ...db.youtubeChannel,
    connected: false,
    oauthStatus: 'disconnected' as const,
    autoSyncEnabled: false,
  }
  let nextDb: LocalDatabase = { ...db, youtubeChannel: nextChannel }
  nextDb = appendAuditLog(nextDb, resolved.user, {
    action: 'youtube.disconnected',
    targetType: 'youtube',
    targetId: db.youtubeChannel.channelId ?? 'channel',
    summary: 'Disconnected YouTube channel',
    details: 'Existing synced library records remain available.',
  })
  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  return { ok: true, data: nextChannel, error: null }
}

export async function updateYoutubeSyncSchedule(input: {
  autoSyncEnabled: boolean
  syncIntervalMinutes: number
}): Promise<ApiResult<LocalDatabase['youtubeChannel']>> {
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved || resolved.user.role !== 'admin') {
    return { ok: false, data: null, error: 'Administrator access required.', code: 'FORBIDDEN' }
  }
  if (!Number.isFinite(input.syncIntervalMinutes) || input.syncIntervalMinutes < 1 || input.syncIntervalMinutes > 1440) {
    return {
      ok: false,
      data: null,
      error: 'Sync interval must be between 1 and 1440 minutes.',
      code: 'VALIDATION_ERROR',
    }
  }
  const nextChannel = {
    ...db.youtubeChannel,
    autoSyncEnabled: input.autoSyncEnabled,
    syncIntervalMinutes: Math.round(input.syncIntervalMinutes),
  }
  const saved = commitDatabase({ ...db, youtubeChannel: nextChannel })
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  return { ok: true, data: nextChannel, error: null }
}

export async function queueSimulatedYoutubeUpload(input: {
  youtubeVideoId: string
  title: string
  description: string
  subject: string
  classLevel: string
  durationSeconds: number
  instructor: string
  thumbnailAccent?: ThumbnailAccent
}): Promise<ApiResult<{ queued: boolean; duplicateInLibrary: boolean }>> {
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved || resolved.user.role !== 'admin') {
    return { ok: false, data: null, error: 'Administrator access required.', code: 'FORBIDDEN' }
  }
  const ytId = input.youtubeVideoId.trim()
  const title = input.title.trim()
  const subject = input.subject.trim()
  const classLevel = input.classLevel.trim()
  if (!ytId) return { ok: false, data: null, error: 'Enter a YouTube video ID.', code: 'VALIDATION_ERROR' }
  if (!title) return { ok: false, data: null, error: 'Enter a video title.', code: 'VALIDATION_ERROR' }
  if (!subject) return { ok: false, data: null, error: 'Enter a subject.', code: 'VALIDATION_ERROR' }
  if (!Number.isFinite(input.durationSeconds) || input.durationSeconds < 30 || input.durationSeconds > 14400) {
    return {
      ok: false,
      data: null,
      error: 'Duration must be between 30 and 14400 seconds.',
      code: 'VALIDATION_ERROR',
    }
  }

  const duplicateInLibrary = db.videos.some((v) => v.youtubeVideoId === ytId)
  const matchingCategory = db.categories.find(
    (c) => c.subject.toLowerCase() === subject.toLowerCase() && c.classLevel === classLevel
  )
  const now = new Date().toISOString()

  const queuedVideo: Video = {
    id: createId('vid_yt'),
    youtubeVideoId: ytId,
    title,
    originalYoutubeTitle: title,
    description: input.description.trim() || `Newly published lecture covering ${title}.`,
    originalYoutubeDescription: input.description.trim() || `Newly published lecture covering ${title}.`,
    thumbnailAccent: input.thumbnailAccent ?? 'blue',
    thumbnailCode: `${subject.slice(0, 4).toUpperCase()} · ${classLevel.replace('Class ', '')}`,
    durationSeconds: Math.floor(input.durationSeconds),
    categoryId: matchingCategory?.id ?? null,
    subject,
    classLevel: classLevel || 'Class 12',
    course: matchingCategory?.course ?? 'Auto-Synced Uploads',
    chapter: matchingCategory?.chapter ?? 'New Upload',
    topic: matchingCategory?.topic ?? title,
    instructor: input.instructor.trim() || 'Clearpath Faculty',
    publishedAt: now,
    visibility: 'published',
    createdAt: now,
    updatedAt: now,
    lastSyncedAt: now,
    isRemovedFromLibrary: false,
    lessonSlides: [
      {
        startSecond: 0,
        heading: title,
        subtitle: `${subject} · ${classLevel || 'Class 12'}`,
        bullets: [
          'Automatically retrieved from connected YouTube uploads playlist',
          'Deduplicated by unique YouTube video ID',
          'Assign or refine categories from Admin Video Management',
        ],
        formula: `YouTube ID: ${ytId}`,
        diagramType: 'coordinate',
        captionText: `Welcome to ${title}. This lecture was imported through automated channel synchronization.`,
      },
    ],
  }

  const nextDb: LocalDatabase = {
    ...db,
    youtubeChannel: {
      ...db.youtubeChannel,
      pendingFeedQueue: [queuedVideo, ...db.youtubeChannel.pendingFeedQueue],
    },
  }
  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  return { ok: true, data: { queued: true, duplicateInLibrary }, error: null }
}

export async function connectAndSyncRealYoutubeChannel(input: {
  apiKey: string
  channelInput: string
}): Promise<ApiResult<{ syncLog: YoutubeSyncLog; playlistsCount: number; videosCount: number }>> {
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved || resolved.user.role !== 'admin') {
    return { ok: false, data: null, error: 'Administrator access required.', code: 'FORBIDDEN' }
  }

  let liveData
  try {
    liveData = await fetchFullYoutubeChannelData(input)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to connect to YouTube Data API.'
    return { ok: false, data: null, error: message, code: 'VALIDATION_ERROR' }
  }

  const now = new Date().toISOString()
  const existingByYtId = new Map(db.videos.map((v) => [v.youtubeVideoId, v]))
  const mergedLiveVideos: Video[] = []
  let addedCount = 0
  let updatedCount = 0

  for (const incoming of liveData.videos) {
    const existing = existingByYtId.get(incoming.youtubeVideoId)
    if (!existing) {
      mergedLiveVideos.push(incoming)
      addedCount += 1
    } else {
      mergedLiveVideos.push({
        ...existing,
        originalYoutubeTitle: incoming.originalYoutubeTitle,
        originalYoutubeDescription: incoming.originalYoutubeDescription,
        thumbnailUrl: incoming.thumbnailUrl,
        durationSeconds: incoming.durationSeconds,
        playlistId: incoming.playlistId,
        playlistTitle: incoming.playlistTitle,
        playlistPosition: incoming.playlistPosition,
        subject: incoming.playlistTitle ?? existing.subject,
        chapter: incoming.playlistTitle ?? existing.chapter,
        isRealYoutube: true,
        lastSyncedAt: now,
        updatedAt: now,
      })
      existingByYtId.delete(incoming.youtubeVideoId)
      updatedCount += 1
    }
  }

  // Keep existing demo/other videos so history & tests stay intact.
  const remainingExisting = db.videos.filter((v) => existingByYtId.has(v.youtubeVideoId))
  const nextVideos = [...mergedLiveVideos, ...remainingExisting]

  const log: YoutubeSyncLog = {
    id: createId('sync'),
    syncStatus: 'success',
    trigger: 'manual',
    videosFound: liveData.videos.length,
    videosAdded: addedCount,
    duplicatesSkipped: updatedCount,
    message: `Connected "${liveData.channel.channelTitle}". Synced ${liveData.playlists.length} playlists and ${liveData.videos.length} videos (${addedCount} new, ${updatedCount} updated in playlist order).`,
    syncedAt: now,
  }

  let nextDb: LocalDatabase = {
    ...db,
    videos: nextVideos,
    youtubeSyncLogs: [log, ...db.youtubeSyncLogs],
    youtubeChannel: {
      ...db.youtubeChannel,
      connected: true,
      mode: 'live',
      apiKey: input.apiKey.trim(),
      channelId: liveData.channel.channelId,
      channelTitle: liveData.channel.channelTitle,
      channelHandle: liveData.channel.channelHandle,
      channelThumbnailUrl: liveData.channel.channelThumbnailUrl,
      subscriberCount: liveData.channel.subscriberCount,
      videoCount: liveData.channel.videoCount,
      uploadsPlaylistId: liveData.channel.uploadsPlaylistId,
      oauthEmail: resolved.user.email,
      oauthStatus: 'connected',
      lastConnectedAt: now,
      lastSyncedAt: now,
      playlists: liveData.playlists,
      pendingFeedQueue: [],
    },
  }

  if (addedCount > 0 && db.settings.emailNotifications.newVideoAlerts) {
    const firstNew = mergedLiveVideos.find((v) => !db.videos.some((old) => old.youtubeVideoId === v.youtubeVideoId)) ?? mergedLiveVideos[0]
    for (const student of db.users.filter((u) => u.role === 'student' && u.accountStatus === 'active')) {
      nextDb = appendNotification(nextDb, {
        userId: student.id,
        audience: 'student',
        type: 'new_video',
        title: addedCount === 1 ? `New lesson: ${firstNew.title}` : `${addedCount} new lessons added`,
        message: `New course lessons are now available in your library.`,
        linkTo: firstNew ? `/watch/${firstNew.id}` : '/library',
      })
    }
  }

  nextDb = appendAuditLog(nextDb, resolved.user, {
    action: 'youtube.live_connected',
    targetType: 'youtube',
    targetId: liveData.channel.channelId,
    summary: `Connected live YouTube channel "${liveData.channel.channelTitle}"`,
    details: log.message,
  })

  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  return {
    ok: true,
    data: { syncLog: log, playlistsCount: liveData.playlists.length, videosCount: liveData.videos.length },
    error: null,
  }
}

export async function runYoutubeSync(trigger: 'manual' | 'scheduled' = 'manual'): Promise<ApiResult<YoutubeSyncLog>> {
  const db = await ensureDatabase()
  const resolved = resolveAuthenticatedUser(db)
  if (!resolved || resolved.user.role !== 'admin') {
    return { ok: false, data: null, error: 'Administrator access required.', code: 'FORBIDDEN' }
  }

  const now = new Date().toISOString()

  // Live YouTube Data API v3 sync when connected in live mode.
  if (db.youtubeChannel.connected && db.youtubeChannel.mode === 'live' && db.youtubeChannel.apiKey && db.youtubeChannel.channelId) {
    try {
      const liveData = await fetchFullYoutubeChannelData({
        apiKey: db.youtubeChannel.apiKey,
        channelInput: db.youtubeChannel.channelId,
      })

      const existingByYtId = new Map(db.videos.map((v) => [v.youtubeVideoId, v]))
      const mergedLiveVideos: Video[] = []
      let addedCount = 0
      let updatedCount = 0
      let firstNewVideo: Video | null = null

      for (const incoming of liveData.videos) {
        const existing = existingByYtId.get(incoming.youtubeVideoId)
        if (!existing) {
          mergedLiveVideos.push(incoming)
          addedCount += 1
          if (!firstNewVideo) firstNewVideo = incoming
        } else {
          mergedLiveVideos.push({
            ...existing,
            originalYoutubeTitle: incoming.originalYoutubeTitle,
            originalYoutubeDescription: incoming.originalYoutubeDescription,
            thumbnailUrl: incoming.thumbnailUrl,
            durationSeconds: incoming.durationSeconds,
            playlistId: incoming.playlistId,
            playlistTitle: incoming.playlistTitle,
            playlistPosition: incoming.playlistPosition,
            subject: incoming.playlistTitle ?? existing.subject,
            chapter: incoming.playlistTitle ?? existing.chapter,
            isRealYoutube: true,
            lastSyncedAt: now,
            updatedAt: now,
          })
          existingByYtId.delete(incoming.youtubeVideoId)
          updatedCount += 1
        }
      }

      const remaining = db.videos.filter((v) => existingByYtId.has(v.youtubeVideoId))
      const log: YoutubeSyncLog = {
        id: createId('sync'),
        syncStatus: 'success',
        trigger,
        videosFound: liveData.videos.length,
        videosAdded: addedCount,
        duplicatesSkipped: updatedCount,
        message:
          addedCount > 0
            ? `Added ${addedCount} new ${addedCount === 1 ? 'upload' : 'uploads'} across ${liveData.playlists.length} playlists (${updatedCount} updated).`
            : `All ${liveData.videos.length} videos across ${liveData.playlists.length} playlists are up to date.`,
        syncedAt: now,
      }

      let nextDb: LocalDatabase = {
        ...db,
        videos: [...mergedLiveVideos, ...remaining],
        youtubeSyncLogs: [log, ...db.youtubeSyncLogs],
        youtubeChannel: {
          ...db.youtubeChannel,
          channelTitle: liveData.channel.channelTitle,
          channelHandle: liveData.channel.channelHandle,
          channelThumbnailUrl: liveData.channel.channelThumbnailUrl,
          subscriberCount: liveData.channel.subscriberCount,
          videoCount: liveData.channel.videoCount,
          playlists: liveData.playlists,
          lastSyncedAt: now,
        },
      }

      if (addedCount > 0 && firstNewVideo && db.settings.emailNotifications.newVideoAlerts) {
        for (const student of db.users.filter((u) => u.role === 'student' && u.accountStatus === 'active')) {
          nextDb = appendNotification(nextDb, {
            userId: student.id,
            audience: 'student',
            type: 'new_video',
            title: addedCount === 1 ? `New lesson: ${firstNewVideo.title}` : `${addedCount} new lessons added`,
            message: 'New course lessons are now available in your library.',
            linkTo: `/watch/${firstNewVideo.id}`,
          })
        }
      }

      nextDb = appendAuditLog(nextDb, resolved.user, {
        action: trigger === 'manual' ? 'youtube.sync_manual' : 'youtube.sync_scheduled',
        targetType: 'youtube',
        targetId: db.youtubeChannel.channelId,
        summary: `Ran live ${trigger} YouTube sync`,
        details: log.message,
      })

      const saved = commitDatabase(nextDb)
      if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
      return { ok: true, data: log, error: null }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Live YouTube sync failed.'
      const failedLog: YoutubeSyncLog = {
        id: createId('sync'),
        syncStatus: 'failed',
        trigger,
        videosFound: 0,
        videosAdded: 0,
        duplicatesSkipped: 0,
        message,
        syncedAt: now,
      }
      let nextDb: LocalDatabase = { ...db, youtubeSyncLogs: [failedLog, ...db.youtubeSyncLogs] }
      nextDb = appendNotification(nextDb, {
        userId: null,
        audience: 'admin',
        type: 'sync_failure',
        title: 'Live YouTube sync failed',
        message,
        linkTo: '/admin/youtube',
      })
      commitDatabase(nextDb)
      return { ok: false, data: failedLog, error: message }
    }
  }
  if (!db.youtubeChannel.connected) {
    const failedLog: YoutubeSyncLog = {
      id: createId('sync'),
      syncStatus: 'failed',
      trigger,
      videosFound: 0,
      videosAdded: 0,
      duplicatesSkipped: 0,
      message: 'Sync failed: No YouTube channel is currently connected.',
      syncedAt: now,
    }
    let nextDb: LocalDatabase = {
      ...db,
      youtubeSyncLogs: [failedLog, ...db.youtubeSyncLogs],
    }
    nextDb = appendNotification(nextDb, {
      userId: null,
      audience: 'admin',
      type: 'sync_failure',
      title: 'YouTube synchronization failed',
      message: failedLog.message,
      linkTo: '/admin/youtube',
    })
    const saved = commitDatabase(nextDb)
    if (!saved.ok) {
      return { ok: false, data: failedLog, error: saved.error ?? failedLog.message, code: 'STORAGE_ERROR' }
    }
    return { ok: false, data: failedLog, error: failedLog.message }
  }

  const existingIds = new Set(db.videos.map((v) => v.youtubeVideoId))
  const candidates = db.youtubeChannel.pendingFeedQueue
  const addedVideos: Video[] = []
  let duplicatesSkipped = 0

  for (const item of candidates) {
    if (existingIds.has(item.youtubeVideoId)) {
      duplicatesSkipped += 1
      continue
    }
    existingIds.add(item.youtubeVideoId)
    addedVideos.push({ ...item, lastSyncedAt: now, updatedAt: now })
  }

  const log: YoutubeSyncLog = {
    id: createId('sync'),
    syncStatus: 'success',
    trigger,
    videosFound: candidates.length,
    videosAdded: addedVideos.length,
    duplicatesSkipped,
    message:
      addedVideos.length > 0
        ? `Added ${addedVideos.length} new ${addedVideos.length === 1 ? 'video' : 'videos'}${duplicatesSkipped > 0 ? ` and skipped ${duplicatesSkipped} duplicate ${duplicatesSkipped === 1 ? 'entry' : 'entries'}` : ''}.`
        : duplicatesSkipped > 0
          ? `No new uploads added. Skipped ${duplicatesSkipped} duplicate ${duplicatesSkipped === 1 ? 'ID' : 'IDs'} already in the library.`
          : 'Library is already up to date with the uploads playlist.',
    syncedAt: now,
  }

  let nextDb: LocalDatabase = {
    ...db,
    videos: [...addedVideos, ...db.videos],
    youtubeSyncLogs: [log, ...db.youtubeSyncLogs],
    youtubeChannel: {
      ...db.youtubeChannel,
      lastSyncedAt: now,
      pendingFeedQueue: [],
    },
  }

  if (addedVideos.length > 0 && db.settings.emailNotifications.newVideoAlerts) {
    for (const student of db.users.filter((u) => u.role === 'student' && u.accountStatus === 'active')) {
      nextDb = appendNotification(nextDb, {
        userId: student.id,
        audience: 'student',
        type: 'new_video',
        title: `New lesson: ${addedVideos[0].title}`,
        message:
          addedVideos.length === 1
            ? 'A new lesson was added to your course library.'
            : `${addedVideos.length} new lessons were added to your course library.`,
        linkTo: `/watch/${addedVideos[0].id}`,
      })
    }
  }

  nextDb = appendAuditLog(nextDb, resolved.user, {
    action: trigger === 'manual' ? 'youtube.sync_manual' : 'youtube.sync_scheduled',
    targetType: 'youtube',
    targetId: db.youtubeChannel.channelId ?? 'channel',
    summary: `Ran ${trigger} YouTube sync`,
    details: log.message,
  })

  const saved = commitDatabase(nextDb)
  if (!saved.ok) return { ok: false, data: null, error: saved.error, code: 'STORAGE_ERROR' }
  return { ok: true, data: log, error: null }
}
