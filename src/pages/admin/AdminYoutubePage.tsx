import React, { useState } from 'react'
import { CheckCircle2, Eye, EyeOff, Link2, ListVideo, RefreshCw, Unlink, Upload } from 'lucide-react'
import { AppShell } from '../../components/AppShell'
import { Switch, Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/overlays'
import { Badge, Button, Card, FieldLabel, Input, NativeSelect, Textarea } from '../../components/ui/primitives'
import { useToast } from '../../components/ui/ToastProvider'
import { useApp } from '../../context/AppContext'
import { formatDateTime, formatDuration } from '../../lib/utils'
import {
  connectAndSyncRealYoutubeChannel,
  connectYoutubeChannel,
  disconnectYoutubeChannel,
  queueSimulatedYoutubeUpload,
  runYoutubeSync,
  updateYoutubeSyncSchedule,
} from '../../services/catalogService'

export function AdminYoutubePage() {
  const { db } = useApp()
  const { pushToast } = useToast()

  // Real YouTube Data API v3 connection state
  const [apiKey, setApiKey] = useState(db?.youtubeChannel.apiKey ?? '')
  const [showApiKey, setShowApiKey] = useState(false)
  const [liveChannelInput, setLiveChannelInput] = useState(
    db?.youtubeChannel.mode === 'live' ? db.youtubeChannel.channelHandle ?? db.youtubeChannel.channelId ?? '' : ''
  )
  const [connectingLive, setConnectingLive] = useState(false)
  const [liveError, setLiveError] = useState('')

  // Simulated OAuth / upload fallback state
  const [channelTitle, setChannelTitle] = useState(db?.youtubeChannel.channelTitle ?? 'Clearpath Tuition Official')
  const [channelHandle, setChannelHandle] = useState(db?.youtubeChannel.channelHandle ?? '@clearpathtuition')
  const [oauthEmail, setOauthEmail] = useState(db?.youtubeChannel.oauthEmail ?? 'channel-ops@clearpathtuition.edu')
  const [syncing, setSyncing] = useState(false)

  const [newYtId, setNewYtId] = useState('')
  const [newTitle, setNewTitle] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [newSubject, setNewSubject] = useState('Physics')
  const [newClass, setNewClass] = useState('Class 12')
  const [newDuration, setNewDuration] = useState('240')
  const [newInstructor, setNewInstructor] = useState('Nandini Rao')

  if (!db) return null
  const channel = db.youtubeChannel
  const playlists = channel.playlists ?? []

  const handleConnectLive = async (event: React.FormEvent) => {
    event.preventDefault()
    setLiveError('')
    setConnectingLive(true)
    try {
      const res = await connectAndSyncRealYoutubeChannel({
        apiKey,
        channelInput: liveChannelInput,
      })
      if (!res.ok || !res.data) {
        const message = res.error ?? 'Could not connect YouTube channel.'
        setLiveError(message)
        pushToast({ title: 'YouTube connection failed', description: message, tone: 'error' })
        return
      }
      pushToast({
        title: 'Live YouTube channel synced',
        description: `Imported ${res.data.videosCount} videos across ${res.data.playlistsCount} playlists in exact order.`,
        tone: 'success',
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unexpected error connecting YouTube.'
      setLiveError(message)
      pushToast({ title: 'YouTube connection failed', description: message, tone: 'error' })
    } finally {
      setConnectingLive(false)
    }
  }

  const handleConnectSimulated = async (event: React.FormEvent) => {
    event.preventDefault()
    try {
      const res = await connectYoutubeChannel({ channelTitle, channelHandle, oauthEmail })
      if (res.ok) {
        pushToast({ title: 'YouTube channel connected (simulated OAuth 2.0)', tone: 'success' })
      } else {
        pushToast({ title: 'Could not connect channel', description: res.error ?? 'Check channel details.', tone: 'error' })
      }
    } catch (error) {
      pushToast({
        title: 'Could not connect channel',
        description: error instanceof Error ? error.message : 'Unexpected error.',
        tone: 'error',
      })
    }
  }

  const handleDisconnect = async () => {
    try {
      const res = await disconnectYoutubeChannel()
      if (res.ok) {
        pushToast({ title: 'YouTube channel disconnected', tone: 'info' })
      } else {
        pushToast({ title: 'Could not disconnect channel', description: res.error ?? 'Try again.', tone: 'error' })
      }
    } catch (error) {
      pushToast({
        title: 'Could not disconnect channel',
        description: error instanceof Error ? error.message : 'Unexpected error.',
        tone: 'error',
      })
    }
  }

  const handleScheduleChange = async (autoSyncEnabled: boolean, syncIntervalMinutes: number) => {
    try {
      const res = await updateYoutubeSyncSchedule({ autoSyncEnabled, syncIntervalMinutes })
      if (!res.ok) {
        pushToast({ title: 'Could not update schedule', description: res.error ?? 'Try again.', tone: 'error' })
      }
    } catch (error) {
      pushToast({
        title: 'Could not update schedule',
        description: error instanceof Error ? error.message : 'Unexpected error.',
        tone: 'error',
      })
    }
  }

  const handleSyncNow = async () => {
    setSyncing(true)
    try {
      const res = await runYoutubeSync('manual')
      if (res.ok && res.data) {
        pushToast({ title: 'Synchronization completed', description: res.data.message, tone: 'success' })
      } else {
        pushToast({
          title: 'Synchronization failed',
          description: res.error ?? 'Check channel connection.',
          tone: 'error',
        })
      }
    } catch (error) {
      pushToast({
        title: 'Synchronization failed',
        description: error instanceof Error ? error.message : 'Unexpected sync error.',
        tone: 'error',
      })
    } finally {
      setSyncing(false)
    }
  }

  const handleQueueUpload = async (event: React.FormEvent) => {
    event.preventDefault()
    const parsedDuration = Number(newDuration)
    if (!Number.isFinite(parsedDuration) || parsedDuration < 30) {
      pushToast({ title: 'Invalid video duration', description: 'Enter at least 30 seconds.', tone: 'error' })
      return
    }
    try {
      const res = await queueSimulatedYoutubeUpload({
        youtubeVideoId: newYtId,
        title: newTitle,
        description: newDesc,
        subject: newSubject,
        classLevel: newClass,
        durationSeconds: parsedDuration,
        instructor: newInstructor,
      })
      if (!res.ok) {
        pushToast({ title: 'Could not queue upload', description: res.error ?? 'Check required fields.', tone: 'error' })
        return
      }
      setNewYtId('')
      setNewTitle('')
      setNewDesc('')
      pushToast({
        title: 'Simulated YouTube upload published',
        description: res.data?.duplicateInLibrary
          ? 'This YouTube ID already exists; Sync Now will skip duplicates.'
          : 'Click Sync Now (or wait for auto-sync) to add it automatically.',
        tone: 'success',
      })
    } catch (error) {
      pushToast({
        title: 'Could not queue upload',
        description: error instanceof Error ? error.message : 'Unexpected error.',
        tone: 'error',
      })
    }
  }

  return (
    <AppShell mode="admin" title="YouTube Integration">
      <div className="space-y-6">
        <div className="learning-page-heading" style={{ marginBottom: 0 }}>
          <div>
            <span className="learning-eyebrow">AUTOMATED SYNC</span>
            <h1>YouTube Integration & Sync</h1>
            <p>
              Connect a real YouTube channel using YouTube Data API v3 to import every playlist, exact video order, titles, descriptions, and new uploads automatically.
            </p>
          </div>
          <Button variant="primary" isLoading={syncing} onClick={handleSyncNow} className="learning-primary-button">
            <RefreshCw className="size-4" aria-hidden="true" />
            Sync Now {channel.mode === 'live' ? '(Live)' : `(${channel.pendingFeedQueue.length})`}
          </Button>
        </div>

        {/* Connected channel status banner */}
        {channel.connected && (
          <Card className="p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              {channel.channelThumbnailUrl ? (
                <img
                  src={channel.channelThumbnailUrl}
                  alt={channel.channelTitle ?? 'YouTube channel'}
                  className="size-12 rounded-full object-cover border border-[#e2e8f0] shrink-0"
                />
              ) : (
                <div className="flex size-12 items-center justify-center rounded-full bg-[#eff6ff] text-[#1d4ed8] shrink-0">
                  <ListVideo className="size-6" aria-hidden="true" />
                </div>
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold text-[#0f172a] truncate">{channel.channelTitle}</h2>
                  <Badge tone={channel.mode === 'live' ? 'green' : 'blue'}>
                    <CheckCircle2 className="size-3" aria-hidden="true" />
                    {channel.mode === 'live' ? 'Live API Connected' : 'Simulated Mode'}
                  </Badge>
                </div>
                <p className="text-xs text-[#475569] tabular-nums">
                  {channel.channelHandle} · {playlists.length} playlists · Last synced {formatDateTime(channel.lastSyncedAt)}
                  {channel.subscriberCount ? ` · ${Number(channel.subscriberCount).toLocaleString('en-IN')} subscribers` : ''}
                </p>
              </div>
            </div>
            <Button variant="secondary" size="sm" onClick={() => void handleDisconnect()}>
              <Unlink className="size-4" aria-hidden="true" />
              Disconnect
            </Button>
          </Card>
        )}

        <Tabs defaultValue="live" className="space-y-4">
          <TabsList>
            <TabsTrigger value="live">Real YouTube Channel (API v3)</TabsTrigger>
            <TabsTrigger value="simulator">Offline Test Simulator</TabsTrigger>
          </TabsList>

          <TabsContent value="live" className="space-y-6">
            <div className="grid gap-6 lg:grid-cols-2">
              <Card className="p-5 sm:p-6 space-y-4">
                <div>
                  <h2 className="text-base font-semibold text-[#0f172a]">Connect Live YouTube Channel</h2>
                  <p className="mt-1 text-xs text-[#475569] leading-relaxed">
                    Your API key is stored strictly in this browser’s local storage and calls the official YouTube Data API v3 directly. New uploads and playlist order changes sync automatically.
                  </p>
                </div>

                {liveError && (
                  <div role="alert" className="rounded-lg border border-[#fecaca] bg-[#fef2f2] p-3 text-xs text-[#991b1b]">
                    {liveError}
                  </div>
                )}

                <form onSubmit={handleConnectLive} className="space-y-4">
                  <div>
                    <FieldLabel
                      htmlFor="yt-api-key"
                      required
                      hint="Enable YouTube Data API v3 in Google Cloud Console and paste the key."
                      hintId="yt-api-key-hint"
                    >
                      YouTube Data API v3 Key
                    </FieldLabel>
                    <div className="relative mt-1.5">
                      <Input
                        id="yt-api-key"
                        type={showApiKey ? 'text' : 'password'}
                        autoComplete="off"
                        placeholder="AIzaSy…"
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        aria-describedby="yt-api-key-hint"
                        className="pr-11"
                      />
                      <button
                        type="button"
                        aria-label={showApiKey ? 'Hide API key' : 'Show API key'}
                        onClick={() => setShowApiKey((prev) => !prev)}
                        className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex size-8 items-center justify-center rounded-md text-[#475569] hover:bg-[#f1f5f9] cursor-pointer"
                      >
                        {showApiKey ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <FieldLabel
                      htmlFor="yt-channel-input"
                      required
                      hint="Paste a channel URL, @handle, or Channel ID (UC…)."
                      hintId="yt-channel-input-hint"
                    >
                      YouTube Channel URL, Handle, or ID
                    </FieldLabel>
                    <Input
                      id="yt-channel-input"
                      type="text"
                      placeholder="https://www.youtube.com/@yourchannel"
                      value={liveChannelInput}
                      onChange={(e) => setLiveChannelInput(e.target.value)}
                      aria-describedby="yt-channel-input-hint"
                      className="mt-1.5"
                    />
                  </div>

                  <Button type="submit" variant="primary" size="lg" isLoading={connectingLive} className="w-full">
                    <Link2 className="size-4" aria-hidden="true" />
                    Connect & Sync All Playlists and Videos
                  </Button>
                </form>
              </Card>

              {/* Auto-sync schedule card */}
              <Card className="p-5 sm:p-6 space-y-4">
                <div>
                  <h2 className="text-base font-semibold text-[#0f172a]">Automatic Sync Schedule</h2>
                  <p className="mt-1 text-xs text-[#475569]">
                    When enabled, newly uploaded videos and playlist updates appear automatically in the student dashboard and lesson library.
                  </p>
                </div>

                <div className="space-y-4 pt-2">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <label htmlFor="auto-sync-toggle" className="text-sm font-medium text-[#0f172a]">
                        Scheduled Automatic Sync
                      </label>
                      <p className="text-xs text-[#64748b]">Checks connected YouTube channel while open.</p>
                    </div>
                    <Switch
                      id="auto-sync-toggle"
                      checked={channel.autoSyncEnabled}
                      onCheckedChange={(checked) =>
                        void handleScheduleChange(checked, channel.syncIntervalMinutes)
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <label htmlFor="sync-interval" className="text-sm text-[#475569]">
                      Check Interval
                    </label>
                    <NativeSelect
                      id="sync-interval"
                      value={channel.syncIntervalMinutes}
                      onChange={(e) =>
                        void handleScheduleChange(channel.autoSyncEnabled, Number(e.target.value))
                      }
                      className="w-36"
                    >
                      <option value={1}>Every 1 min</option>
                      <option value={5}>Every 5 min</option>
                      <option value={15}>Every 15 min</option>
                      <option value={30}>Every 30 min</option>
                      <option value={60}>Every 60 min</option>
                    </NativeSelect>
                  </div>

                  <div className="rounded-lg border border-[#bfdbfe] bg-[#eff6ff] p-3.5 text-xs text-[#1e3a8a] leading-relaxed">
                    <strong>Playback rules:</strong> When signed in as <strong>Admin</strong>, every YouTube video plays in full without payment. Unpaid students receive the configured preview ({db.settings.previewDurationSeconds}s) before the purchase lock appears.
                  </div>
                </div>
              </Card>
            </div>

            {/* Synced Playlists in Exact YouTube Order */}
            {playlists.length > 0 && (
              <Card className="overflow-hidden">
                <div className="border-b border-[#e2e8f0] px-5 py-4">
                  <h2 className="text-base font-semibold text-[#0f172a]">
                    Synced YouTube Playlists ({playlists.length})
                  </h2>
                  <p className="text-xs text-[#64748b]">
                    Videos inside each playlist preserve their exact YouTube sequence (#1, #2, #3…).
                  </p>
                </div>
                <div className="divide-y divide-[#e2e8f0]">
                  {playlists.map((pl) => {
                    const plVideos = db.videos
                      .filter((v) => v.playlistId === pl.id && !v.isRemovedFromLibrary)
                      .sort((a, b) => (a.playlistPosition ?? 9999) - (b.playlistPosition ?? 9999))
                    return (
                      <details key={pl.id} className="group p-4 sm:px-5">
                        <summary className="flex cursor-pointer items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            {pl.thumbnailUrl && (
                              <img
                                src={pl.thumbnailUrl}
                                alt=""
                                className="h-11 w-20 rounded-md object-cover border border-[#e2e8f0] shrink-0"
                              />
                            )}
                            <div className="min-w-0">
                              <p className="font-semibold text-sm text-[#0f172a] truncate">{pl.title}</p>
                              <p className="text-xs text-[#64748b] tabular-nums">
                                {plVideos.length} videos synced
                              </p>
                            </div>
                          </div>
                          <Badge tone="blue">Ordered</Badge>
                        </summary>
                        <ol className="mt-3 space-y-1.5 pl-1">
                          {plVideos.map((v, idx) => (
                            <li
                              key={v.id}
                              className="flex items-center justify-between gap-3 rounded-lg bg-[#f8fafc] border border-[#e2e8f0] px-3 py-2 text-xs"
                            >
                              <span className="truncate text-[#0f172a]">
                                <span className="font-semibold text-[#1d4ed8] tabular-nums mr-2">
                                  #{(v.playlistPosition ?? idx) + 1}
                                </span>
                                {v.title}
                              </span>
                              <span className="tabular-nums text-[#64748b] shrink-0">
                                {formatDuration(v.durationSeconds)}
                              </span>
                            </li>
                          ))}
                        </ol>
                      </details>
                    )
                  })}
                </div>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="simulator" className="space-y-6">
            <div className="grid gap-6 lg:grid-cols-2">
              <Card className="p-5 sm:p-6 space-y-4">
                <h2 className="text-base font-semibold text-[#0f172a]">Simulated Channel Connection</h2>
                <form onSubmit={handleConnectSimulated} className="space-y-3.5">
                  <div>
                    <FieldLabel htmlFor="yt-title">Channel Name</FieldLabel>
                    <Input id="yt-title" value={channelTitle} onChange={(e) => setChannelTitle(e.target.value)} className="mt-1.5" />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <FieldLabel htmlFor="yt-handle">Handle</FieldLabel>
                      <Input id="yt-handle" value={channelHandle} onChange={(e) => setChannelHandle(e.target.value)} className="mt-1.5" />
                    </div>
                    <div>
                      <FieldLabel htmlFor="yt-email">Google Account</FieldLabel>
                      <Input id="yt-email" type="email" value={oauthEmail} onChange={(e) => setOauthEmail(e.target.value)} className="mt-1.5" />
                    </div>
                  </div>
                  <Button type="submit" variant="secondary" size="sm">
                    <Link2 className="size-4" aria-hidden="true" />
                    Use Simulated Channel
                  </Button>
                </form>
              </Card>

              <Card className="p-5 sm:p-6 space-y-4">
                <h2 className="text-base font-semibold text-[#0f172a]">Queue Simulated Upload</h2>
                <form onSubmit={handleQueueUpload} className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <FieldLabel htmlFor="sim-yt-id" required>
                        YouTube Video ID
                      </FieldLabel>
                      <Input id="sim-yt-id" placeholder="e.g. cpMathNew99" value={newYtId} onChange={(e) => setNewYtId(e.target.value)} className="mt-1.5" />
                    </div>
                    <div>
                      <FieldLabel htmlFor="sim-duration">Duration (sec)</FieldLabel>
                      <Input id="sim-duration" inputMode="numeric" value={newDuration} onChange={(e) => setNewDuration(e.target.value.replace(/\D/g, ''))} className="mt-1.5 tabular-nums" />
                    </div>
                  </div>
                  <div>
                    <FieldLabel htmlFor="sim-title" required>
                      Video Title
                    </FieldLabel>
                    <Input id="sim-title" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} className="mt-1.5" />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <FieldLabel htmlFor="sim-subject">Subject</FieldLabel>
                      <Input id="sim-subject" value={newSubject} onChange={(e) => setNewSubject(e.target.value)} className="mt-1.5" />
                    </div>
                    <div>
                      <FieldLabel htmlFor="sim-class">Class</FieldLabel>
                      <NativeSelect id="sim-class" value={newClass} onChange={(e) => setNewClass(e.target.value)} className="mt-1.5">
                        <option>Class 10</option>
                        <option>Class 11</option>
                        <option>Class 12</option>
                      </NativeSelect>
                    </div>
                    <div>
                      <FieldLabel htmlFor="sim-instructor">Instructor</FieldLabel>
                      <Input id="sim-instructor" value={newInstructor} onChange={(e) => setNewInstructor(e.target.value)} className="mt-1.5" />
                    </div>
                  </div>
                  <div>
                    <FieldLabel htmlFor="sim-desc">Description</FieldLabel>
                    <Textarea id="sim-desc" value={newDesc} onChange={(e) => setNewDesc(e.target.value)} className="mt-1.5 min-h-16" />
                  </div>
                  <Button type="submit" variant="secondary" className="w-full">
                    <Upload className="size-4" aria-hidden="true" />
                    Publish to Simulated Queue
                  </Button>
                </form>
              </Card>
            </div>
          </TabsContent>
        </Tabs>

        {/* Sync logs */}
        <Card className="overflow-hidden">
          <div className="border-b border-[#e2e8f0] px-5 py-4">
            <h2 className="text-base font-semibold text-[#0f172a]">Synchronization Logs</h2>
          </div>
          <div className="table-scroll-container">
            <table className="w-full min-w-[700px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#e2e8f0] bg-[#f8fafc] text-left text-xs font-medium text-[#475569]">
                  <th scope="col" className="px-5 py-3">Time</th>
                  <th scope="col" className="px-4 py-3">Trigger</th>
                  <th scope="col" className="px-4 py-3">Status</th>
                  <th scope="col" className="px-4 py-3 text-right">Found</th>
                  <th scope="col" className="px-4 py-3 text-right">Added</th>
                  <th scope="col" className="px-5 py-3">Summary</th>
                </tr>
              </thead>
              <tbody>
                {db.youtubeSyncLogs.map((log) => (
                  <tr key={log.id} className="border-b border-[#e2e8f0] last:border-b-0">
                    <td className="px-5 py-3 tabular-nums text-[#475569] whitespace-nowrap">
                      {formatDateTime(log.syncedAt)}
                    </td>
                    <td className="px-4 py-3 capitalize text-[#334155]">{log.trigger}</td>
                    <td className="px-4 py-3">
                      <Badge tone={log.syncStatus === 'success' ? 'green' : log.syncStatus === 'failed' ? 'red' : 'amber'}>
                        {log.syncStatus}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{log.videosFound}</td>
                    <td className="px-4 py-3 text-right tabular-nums font-medium">{log.videosAdded}</td>
                    <td className="px-5 py-3 text-[#475569]">{log.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </AppShell>
  )
}
