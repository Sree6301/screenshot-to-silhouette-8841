export type UserRole = 'student' | 'admin'
export type AccountStatus = 'active' | 'suspended'
export type VideoVisibility = 'published' | 'hidden' | 'unpublished' | 'unavailable'
export type PaymentStatus = 'created' | 'pending' | 'successful' | 'failed' | 'refunded'
export type AccessType = 'monthly_subscription' | 'annual_pass' | 'manual_grant'
export type EntitlementStatus = 'active' | 'expired' | 'revoked'
export type PaymentMethod = 'upi' | 'card' | 'netbanking'
export type SyncStatus = 'success' | 'partial' | 'failed'
export type ThumbnailAccent =
  | 'blue'
  | 'slate'
  | 'emerald'
  | 'amber'
  | 'indigo'
  | 'rose'

export interface User {
  id: string
  fullName: string
  email: string
  passwordHash: string
  passwordSalt: string
  role: UserRole
  accountStatus: AccountStatus
  emailVerified: boolean
  verificationToken: string | null
  passwordResetToken: string | null
  passwordResetExpiresAt: string | null
  phone: string
  grade: string
  createdAt: string
  lastLoginAt: string | null
  suspensionReason: string | null
}

export interface PublicUser {
  id: string
  fullName: string
  email: string
  role: UserRole
  accountStatus: AccountStatus
  emailVerified: boolean
  phone: string
  grade: string
  createdAt: string
  lastLoginAt: string | null
  suspensionReason: string | null
}

export interface SessionRecord {
  id: string
  token: string
  userId: string
  deviceLabel: string
  createdAt: string
  lastActiveAt: string
  expiresAt: string
  revokedAt: string | null
}

export interface Category {
  id: string
  name: string
  description: string
  subject: string
  classLevel: string
  course: string
  chapter: string
  topic: string
  createdAt: string
}

export interface LessonSlide {
  startSecond: number
  heading: string
  subtitle: string
  bullets: string[]
  formula?: string
  diagramType: 'coordinate' | 'wave' | 'circuit' | 'molecule' | 'cell' | 'tree' | 'bars' | 'triangle'
  captionText: string
}

export interface PlaylistSummary {
  id: string
  title: string
  description: string
  itemCount: number
  thumbnailUrl: string | null
  orderIndex: number
}

export interface Video {
  id: string
  youtubeVideoId: string
  title: string
  originalYoutubeTitle: string
  description: string
  originalYoutubeDescription: string
  thumbnailAccent: ThumbnailAccent
  thumbnailCode: string
  thumbnailUrl?: string | null
  durationSeconds: number
  categoryId: string | null
  subject: string
  classLevel: string
  course: string
  chapter: string
  topic: string
  instructor: string
  publishedAt: string
  visibility: VideoVisibility
  createdAt: string
  updatedAt: string
  lastSyncedAt: string
  isRemovedFromLibrary: boolean
  previousVisibility?: VideoVisibility
  playlistId?: string | null
  playlistTitle?: string | null
  playlistPosition?: number | null
  isRealYoutube?: boolean
  lessonSlides: LessonSlide[]
}

export interface Payment {
  id: string
  userId: string
  razorpayOrderId: string
  razorpayPaymentId: string | null
  webhookEventId: string | null
  signatureExpected: string
  signatureReceived: string | null
  signatureVerified: boolean
  webhookVerified: boolean
  planType: Exclude<AccessType, 'manual_grant'>
  amount: number
  currency: string
  paymentMethod: PaymentMethod
  paymentStatus: PaymentStatus
  failureReason: string | null
  refundId: string | null
  refundStatus: 'none' | 'processed'
  refundReason: string | null
  refundedAt: string | null
  createdAt: string
  verifiedAt: string | null
}

export interface WebhookEvent {
  id: string
  eventType: 'payment.captured' | 'payment.failed' | 'refund.processed'
  razorpayOrderId: string
  razorpayPaymentId: string | null
  payloadSignature: string
  processedAt: string
}

export interface Entitlement {
  id: string
  userId: string
  accessType: AccessType
  status: EntitlementStatus
  startsAt: string
  expiresAt: string
  sourcePaymentId: string | null
  grantedByAdminId: string | null
  reason: string | null
  createdAt: string
  updatedAt: string
}

export interface WatchHistoryItem {
  id: string
  userId: string
  videoId: string
  watchedSeconds: number
  completionPercentage: number
  lastWatchedAt: string
}

export interface SavedLessonItem {
  userId: string
  videoId: string
  savedAt: string
}

export interface YoutubeSyncLog {
  id: string
  syncStatus: SyncStatus
  trigger: 'scheduled' | 'manual'
  videosFound: number
  videosAdded: number
  duplicatesSkipped: number
  message: string
  syncedAt: string
}

export interface YoutubeChannelState {
  connected: boolean
  mode?: 'live' | 'simulated'
  apiKey?: string | null
  channelId: string | null
  channelTitle: string | null
  channelHandle: string | null
  channelThumbnailUrl?: string | null
  subscriberCount?: string | null
  videoCount?: string | null
  uploadsPlaylistId: string | null
  oauthEmail: string | null
  oauthStatus: 'disconnected' | 'connected' | 'expired'
  lastConnectedAt: string | null
  lastSyncedAt: string | null
  autoSyncEnabled: boolean
  syncIntervalMinutes: number
  playlists: PlaylistSummary[]
  pendingFeedQueue: Video[]
}

export interface NotificationItem {
  id: string
  userId: string | null
  audience: 'student' | 'admin'
  type:
    | 'registration'
    | 'payment_success'
    | 'payment_failed'
    | 'access_activated'
    | 'subscription_expiring'
    | 'new_video'
    | 'sync_failure'
    | 'refund'
  title: string
  message: string
  read: boolean
  linkTo: string
  createdAt: string
}

export interface AuditLogEntry {
  id: string
  actorUserId: string
  actorName: string
  action: string
  targetType: 'user' | 'video' | 'category' | 'payment' | 'entitlement' | 'settings' | 'youtube'
  targetId: string
  summary: string
  details: string
  createdAt: string
}

export interface PlatformSettings {
  platformName: string
  platformTagline: string
  logoMonogram: string
  supportEmail: string
  previewDurationSeconds: number
  monthlyPriceInr: number
  annualPriceInr: number
  razorpayKeyId: string
  webhookVerificationEnabled: boolean
  autoSyncDefaultEnabled: boolean
  emailNotifications: {
    registrationConfirmation: boolean
    paymentReceipts: boolean
    expiryReminders: boolean
    newVideoAlerts: boolean
    adminSyncFailureAlerts: boolean
  }
  updatedAt: string
}

export interface LocalDatabase {
  schemaVersion: number
  users: User[]
  sessions: SessionRecord[]
  categories: Category[]
  videos: Video[]
  payments: Payment[]
  webhookEvents: WebhookEvent[]
  entitlements: Entitlement[]
  watchHistory: WatchHistoryItem[]
  savedLessons: SavedLessonItem[]
  youtubeSyncLogs: YoutubeSyncLog[]
  youtubeChannel: YoutubeChannelState
  notifications: NotificationItem[]
  auditLogs: AuditLogEntry[]
  settings: PlatformSettings
}

export interface PlaybackAuthorization {
  allowedFullAccess: boolean
  previewLimitSeconds: number
  reason: 'active_entitlement' | 'admin_access' | 'no_entitlement' | 'entitlement_expired' | 'entitlement_revoked' | 'account_suspended' | 'video_unavailable'
  entitlement: Entitlement | null
  issuedAt: string
  authorizationToken: string
  message: string
}

export interface ApiResult<T> {
  ok: boolean
  data: T | null
  error: string | null
  code?:
    | 'VALIDATION_ERROR'
    | 'UNAUTHORIZED'
    | 'FORBIDDEN'
    | 'NOT_FOUND'
    | 'CONFLICT'
    | 'DUPLICATE'
    | 'PAYMENT_FAILED'
    | 'SUSPENDED'
    | 'STORAGE_ERROR'
}
