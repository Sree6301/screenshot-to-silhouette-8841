import type { PlaylistSummary, ThumbnailAccent, Video } from '../types/models'

const YT_API_BASE = 'https://www.googleapis.com/youtube/v3'
const REAL_YT_ID_REGEX = /^[A-Za-z0-9_-]{11}$/

export function isRealYoutubeVideoId(id: string | null | undefined): boolean {
  return typeof id === 'string' && REAL_YT_ID_REGEX.test(id)
}

export function parseIsoDurationToSeconds(iso: string | null | undefined): number {
  if (!iso) return 0
  const match = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i)
  if (!match) return 0
  const hours = Number(match[1] ?? 0)
  const minutes = Number(match[2] ?? 0)
  const seconds = Number(match[3] ?? 0)
  return hours * 3600 + minutes * 60 + seconds
}

export interface ParsedChannelIdentifier {
  type: 'id' | 'handle' | 'query'
  value: string
}

export function parseChannelIdentifier(rawInput: string): ParsedChannelIdentifier | null {
  const trimmed = rawInput.trim()
  if (!trimmed) return null

  if (/^UC[A-Za-z0-9_-]{20,}$/.test(trimmed)) {
    return { type: 'id', value: trimmed }
  }
  if (trimmed.startsWith('@') && trimmed.length > 1) {
    return { type: 'handle', value: trimmed.slice(1) }
  }

  try {
    const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`)
    const host = url.hostname.toLowerCase().replace(/^www\./, '')
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      const parts = url.pathname.split('/').filter(Boolean)
      if (parts[0] === 'channel' && parts[1]) {
        return { type: 'id', value: parts[1] }
      }
      if (parts[0]?.startsWith('@')) {
        return { type: 'handle', value: parts[0].slice(1) }
      }
      if ((parts[0] === 'c' || parts[0] === 'user') && parts[1]) {
        return { type: 'query', value: parts[1] }
      }
      if (parts[0] && !['watch', 'playlist', 'results', 'feed'].includes(parts[0])) {
        return { type: 'handle', value: parts[0] }
      }
    }
  } catch {
    // Plain text fallback handled below.
  }

  return { type: 'query', value: trimmed }
}

interface YoutubeApiErrorPayload {
  error?: { message?: string; errors?: Array<{ reason?: string; message?: string }> }
}

async function fetchYoutubeJson<T>(endpoint: string, params: Record<string, string>): Promise<T> {
  const url = new URL(`${YT_API_BASE}/${endpoint}`)
  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value)
  }

  let response: Response
  try {
    response = await fetch(url.toString())
  } catch {
    throw new Error('Could not reach YouTube Data API. Check your internet connection and retry.')
  }

  if (!response.ok) {
    let reason = ''
    let message = ''
    try {
      const payload = (await response.json()) as YoutubeApiErrorPayload
      message = payload.error?.message ?? ''
      reason = payload.error?.errors?.[0]?.reason ?? ''
    } catch {
      // Ignore JSON error body parse failure.
    }

    if (reason === 'quotaExceeded') {
      throw new Error('YouTube Data API daily quota exceeded for this API key.')
    }
    if (response.status === 400 || response.status === 403) {
      throw new Error(message || 'YouTube API key was rejected or lacks YouTube Data API v3 access.')
    }
    throw new Error(message || `YouTube API returned HTTP ${response.status}.`)
  }

  return (await response.json()) as T
}

interface YtThumbnailSet {
  maxres?: { url: string }
  high?: { url: string }
  medium?: { url: string }
  default?: { url: string }
}

function bestThumbnail(thumbs: YtThumbnailSet | undefined): string | null {
  return thumbs?.high?.url ?? thumbs?.medium?.url ?? thumbs?.maxres?.url ?? thumbs?.default?.url ?? null
}

function pickAccentFromIndex(index: number): ThumbnailAccent {
  const accents: ThumbnailAccent[] = ['blue', 'indigo', 'emerald', 'amber', 'slate', 'rose']
  return accents[index % accents.length]
}

export interface LiveYoutubeSyncPayload {
  channel: {
    channelId: string
    channelTitle: string
    channelHandle: string
    channelThumbnailUrl: string | null
    subscriberCount: string | null
    videoCount: string | null
    uploadsPlaylistId: string
  }
  playlists: PlaylistSummary[]
  videos: Video[]
}

export async function fetchFullYoutubeChannelData(input: {
  apiKey: string
  channelInput: string
}): Promise<LiveYoutubeSyncPayload> {
  const apiKey = input.apiKey.trim()
  if (!apiKey) {
    throw new Error('Enter your YouTube Data API v3 key.')
  }
  const parsed = parseChannelIdentifier(input.channelInput)
  if (!parsed) {
    throw new Error('Enter a YouTube channel URL, @handle, or Channel ID (UC…).')
  }

  type ChannelsResponse = {
    items?: Array<{
      id: string
      snippet: {
        title: string
        customUrl?: string
        thumbnails?: YtThumbnailSet
      }
      contentDetails?: { relatedPlaylists?: { uploads?: string } }
      statistics?: { subscriberCount?: string; videoCount?: string }
    }>
  }

  let channelData: ChannelsResponse | null = null
  if (parsed.type === 'id') {
    channelData = await fetchYoutubeJson<ChannelsResponse>('channels', {
      part: 'snippet,contentDetails,statistics',
      id: parsed.value,
      key: apiKey,
    })
  } else if (parsed.type === 'handle') {
    channelData = await fetchYoutubeJson<ChannelsResponse>('channels', {
      part: 'snippet,contentDetails,statistics',
      forHandle: parsed.value,
      key: apiKey,
    })
  }

  if (!channelData?.items?.length) {
    const searchData = await fetchYoutubeJson<{
      items?: Array<{ snippet?: { channelId?: string }; id?: { channelId?: string } }>
    }>('search', {
      part: 'snippet',
      type: 'channel',
      q: parsed.value,
      maxResults: '1',
      key: apiKey,
    })
    const foundId = searchData.items?.[0]?.id?.channelId ?? searchData.items?.[0]?.snippet?.channelId
    if (!foundId) {
      throw new Error('No public YouTube channel matched that handle, URL, or ID.')
    }
    channelData = await fetchYoutubeJson<ChannelsResponse>('channels', {
      part: 'snippet,contentDetails,statistics',
      id: foundId,
      key: apiKey,
    })
  }

  const ch = channelData.items?.[0]
  if (!ch) {
    throw new Error('Channel details could not be retrieved from YouTube.')
  }
  const uploadsPlaylistId = ch.contentDetails?.relatedPlaylists?.uploads
  if (!uploadsPlaylistId) {
    throw new Error('Uploads playlist is unavailable for this YouTube channel.')
  }

  // 1. Fetch all public playlists in channel order.
  const playlists: PlaylistSummary[] = []
  let playlistPageToken = ''
  for (let page = 0; page < 5; page++) {
    const plResp = await fetchYoutubeJson<{
      nextPageToken?: string
      items?: Array<{
        id: string
        snippet: { title: string; description?: string; thumbnails?: YtThumbnailSet }
        contentDetails?: { itemCount?: number }
      }>
    }>('playlists', {
      part: 'snippet,contentDetails',
      channelId: ch.id,
      maxResults: '50',
      pageToken: playlistPageToken,
      key: apiKey,
    })
    for (const item of plResp.items ?? []) {
      playlists.push({
        id: item.id,
        title: item.snippet.title || 'Untitled Playlist',
        description: item.snippet.description ?? '',
        itemCount: item.contentDetails?.itemCount ?? 0,
        thumbnailUrl: bestThumbnail(item.snippet.thumbnails),
        orderIndex: playlists.length,
      })
    }
    if (!plResp.nextPageToken) break
    playlistPageToken = plResp.nextPageToken
  }

  // 2. Fetch playlist items preserving EXACT YouTube playlist order.
  const videoPlaylistMeta = new Map<
    string,
    { playlistId: string | null; playlistTitle: string | null; playlistPosition: number | null; orderSeen: number }
  >()
  const orderedVideoIds: string[] = []
  const seenIds = new Set<string>()

  const collectPlaylistItems = async (playlistId: string, playlistTitle: string | null, isCustomPlaylist: boolean) => {
    let pageToken = ''
    let pos = 0
    for (let page = 0; page < 6; page++) {
      const resp = await fetchYoutubeJson<{
        nextPageToken?: string
        items?: Array<{
          snippet?: { title?: string; position?: number; resourceId?: { videoId?: string } }
          contentDetails?: { videoId?: string; videoPublishedAt?: string }
        }>
      }>('playlistItems', {
        part: 'snippet,contentDetails',
        playlistId,
        maxResults: '50',
        pageToken,
        key: apiKey,
      })

      for (const item of resp.items ?? []) {
        const vidId = item.contentDetails?.videoId ?? item.snippet?.resourceId?.videoId
        const title = item.snippet?.title ?? ''
        if (!vidId || !isRealYoutubeVideoId(vidId)) continue
        if (title === 'Deleted video' || title === 'Private video') continue

        const exactPosition = typeof item.snippet?.position === 'number' ? item.snippet.position : pos
        pos += 1

        if (!seenIds.has(vidId)) {
          seenIds.add(vidId)
          orderedVideoIds.push(vidId)
          videoPlaylistMeta.set(vidId, {
            playlistId: isCustomPlaylist ? playlistId : null,
            playlistTitle: isCustomPlaylist ? playlistTitle : 'Channel Uploads',
            playlistPosition: exactPosition,
            orderSeen: orderedVideoIds.length - 1,
          })
        } else if (isCustomPlaylist && !videoPlaylistMeta.get(vidId)?.playlistId) {
          videoPlaylistMeta.set(vidId, {
            playlistId,
            playlistTitle,
            playlistPosition: exactPosition,
            orderSeen: videoPlaylistMeta.get(vidId)!.orderSeen,
          })
        }
      }

      if (!resp.nextPageToken) break
      pageToken = resp.nextPageToken
    }
  }

  for (const pl of playlists) {
    await collectPlaylistItems(pl.id, pl.title, true)
  }
  await collectPlaylistItems(uploadsPlaylistId, 'Channel Uploads', false)

  if (orderedVideoIds.length === 0) {
    return {
      channel: {
        channelId: ch.id,
        channelTitle: ch.snippet.title,
        channelHandle: ch.snippet.customUrl || `@${ch.id.slice(0, 8)}`,
        channelThumbnailUrl: bestThumbnail(ch.snippet.thumbnails),
        subscriberCount: ch.statistics?.subscriberCount ?? null,
        videoCount: ch.statistics?.videoCount ?? null,
        uploadsPlaylistId,
      },
      playlists,
      videos: [],
    }
  }

  // 3. Batch fetch full video details (title, description, duration, thumbnail, privacy).
  const nowIso = new Date().toISOString()
  const detailsById = new Map<
    string,
    {
      title: string
      description: string
      publishedAt: string
      durationSeconds: number
      thumbnailUrl: string | null
      privacyStatus: string
      channelTitle: string
    }
  >()

  for (let i = 0; i < orderedVideoIds.length; i += 50) {
    const batch = orderedVideoIds.slice(i, i + 50)
    const resp = await fetchYoutubeJson<{
      items?: Array<{
        id: string
        snippet?: {
          title?: string
          description?: string
          publishedAt?: string
          channelTitle?: string
          thumbnails?: YtThumbnailSet
        }
        contentDetails?: { duration?: string }
        status?: { privacyStatus?: string }
      }>
    }>('videos', {
      part: 'snippet,contentDetails,status',
      id: batch.join(','),
      key: apiKey,
    })

    for (const v of resp.items ?? []) {
      const privacy = v.status?.privacyStatus ?? 'public'
      if (privacy === 'private') continue
      detailsById.set(v.id, {
        title: v.snippet?.title ?? 'Untitled Video',
        description: v.snippet?.description ?? '',
        publishedAt: v.snippet?.publishedAt ?? nowIso,
        durationSeconds: Math.max(1, parseIsoDurationToSeconds(v.contentDetails?.duration)),
        thumbnailUrl: bestThumbnail(v.snippet?.thumbnails),
        privacyStatus: privacy,
        channelTitle: v.snippet?.channelTitle ?? ch.snippet.title,
      })
    }
  }

  const videos: Video[] = []
  orderedVideoIds.forEach((vidId, idx) => {
    const detail = detailsById.get(vidId)
    if (!detail) return
    const meta = videoPlaylistMeta.get(vidId)
    const plLabel = meta?.playlistTitle ?? 'Channel Uploads'
    videos.push({
      id: `yt_${vidId}`,
      youtubeVideoId: vidId,
      title: detail.title,
      originalYoutubeTitle: detail.title,
      description: detail.description || `Lesson synced from ${detail.channelTitle}.`,
      originalYoutubeDescription: detail.description || `Lesson synced from ${detail.channelTitle}.`,
      thumbnailAccent: pickAccentFromIndex(idx),
      thumbnailCode: meta?.playlistPosition !== null && meta?.playlistPosition !== undefined
        ? `#${meta.playlistPosition + 1}`
        : 'YT',
      thumbnailUrl: detail.thumbnailUrl,
      durationSeconds: detail.durationSeconds,
      categoryId: null,
      subject: plLabel,
      classLevel: 'Course Lesson',
      course: ch.snippet.title,
      chapter: plLabel,
      topic: detail.title,
      instructor: detail.channelTitle,
      publishedAt: detail.publishedAt,
      visibility: 'published',
      createdAt: nowIso,
      updatedAt: nowIso,
      lastSyncedAt: nowIso,
      isRemovedFromLibrary: false,
      playlistId: meta?.playlistId ?? null,
      playlistTitle: plLabel,
      playlistPosition: meta?.playlistPosition ?? null,
      isRealYoutube: true,
      lessonSlides: [
        {
          startSecond: 0,
          heading: detail.title,
          subtitle: plLabel,
          bullets: [detail.description.slice(0, 120) || 'Watch this video lesson in full.'],
          diagramType: 'coordinate',
          captionText: detail.title,
        },
      ],
    })
  })

  return {
    channel: {
      channelId: ch.id,
      channelTitle: ch.snippet.title,
      channelHandle: ch.snippet.customUrl || ch.snippet.title,
      channelThumbnailUrl: bestThumbnail(ch.snippet.thumbnails),
      subscriberCount: ch.statistics?.subscriberCount ?? null,
      videoCount: ch.statistics?.videoCount ?? null,
      uploadsPlaylistId,
    },
    playlists,
    videos,
  }
}
