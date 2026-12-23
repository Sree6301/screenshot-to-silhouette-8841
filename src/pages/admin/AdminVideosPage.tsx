import React, { useMemo, useState } from 'react'
import { FolderPlus, Pencil, RefreshCw, Search, Trash2 } from 'lucide-react'
import { AppShell } from '../../components/AppShell'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTrigger,
  Dialog,
  DialogContent,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '../../components/ui/overlays'
import { Badge, Button, Card, FieldLabel, Input, NativeSelect, Textarea } from '../../components/ui/primitives'
import { useToast } from '../../components/ui/ToastProvider'
import { useApp } from '../../context/AppContext'
import { formatDate, formatDuration } from '../../lib/utils'
import {
  deleteCategory,
  refreshVideoMetadataFromYoutube,
  saveCategory,
  setVideoRemovedFromLibrary,
  updateVideoDetails,
} from '../../services/catalogService'
import type { Category, Video, VideoVisibility } from '../../types/models'

export function AdminVideosPage() {
  const { db } = useApp()
  const { pushToast } = useToast()

  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'hidden' | 'unpublished' | 'removed'>('all')
  const [editingVideo, setEditingVideo] = useState<Video | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editDesc, setEditDesc] = useState('')
  const [editCatId, setEditCatId] = useState('')
  const [editVisibility, setEditVisibility] = useState<VideoVisibility>('published')

  const [catDialogOpen, setCatDialogOpen] = useState(false)
  const [editingCat, setEditingCat] = useState<Category | null>(null)
  const [catName, setCatName] = useState('')
  const [catDesc, setCatDesc] = useState('')
  const [catSubject, setCatSubject] = useState('Mathematics')
  const [catClass, setCatClass] = useState('Class 12')
  const [catCourse, setCatCourse] = useState('')
  const [catChapter, setCatChapter] = useState('')
  const [catTopic, setCatTopic] = useState('')

  const filteredVideos = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (db?.videos ?? []).filter((v) => {
      if (statusFilter === 'removed' && !v.isRemovedFromLibrary) return false
      if (statusFilter !== 'removed' && statusFilter !== 'all' && (v.isRemovedFromLibrary || v.visibility !== statusFilter)) {
        return false
      }
      if (q) {
        const hay = `${v.title} ${v.youtubeVideoId} ${v.subject} ${v.chapter}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [db?.videos, query, statusFilter])

  if (!db) return null

  const openEditVideo = (video: Video) => {
    setEditingVideo(video)
    setEditTitle(video.title)
    setEditDesc(video.description)
    setEditCatId(video.categoryId ?? '')
    setEditVisibility(video.visibility)
  }

  const handleSaveVideo = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!editingVideo) return
    const res = await updateVideoDetails({
      videoId: editingVideo.id,
      title: editTitle,
      description: editDesc,
      categoryId: editCatId || null,
      visibility: editVisibility,
    })
    if (!res.ok) {
      pushToast({ title: 'Could not update video', description: res.error ?? undefined, tone: 'error' })
      return
    }
    setEditingVideo(null)
    pushToast({ title: 'Video updated', tone: 'success' })
  }

  const handleRefreshMeta = async (videoId: string) => {
    const res = await refreshVideoMetadataFromYoutube(videoId)
    if (res.ok) {
      pushToast({ title: 'Metadata refreshed from YouTube record', tone: 'success' })
    } else {
      pushToast({ title: 'Could not refresh metadata', description: res.error ?? 'Check channel connection.', tone: 'error' })
    }
  }

  const handleRemoveVideo = async (video: Video) => {
    const res = await setVideoRemovedFromLibrary(video.id, true)
    if (res.ok) {
      pushToast({
        title: `Removed "${video.title}"`,
        description: 'Original YouTube video was not deleted.',
        tone: 'info',
        actionLabel: 'Undo',
        onAction: () => {
          void setVideoRemovedFromLibrary(video.id, false)
        },
        persistent: true,
      })
    }
  }

  const openNewCategory = () => {
    setEditingCat(null)
    setCatName('')
    setCatDesc('')
    setCatSubject('Mathematics')
    setCatClass('Class 12')
    setCatCourse('')
    setCatChapter('')
    setCatTopic('')
    setCatDialogOpen(true)
  }

  const openEditCategory = (cat: Category) => {
    setEditingCat(cat)
    setCatName(cat.name)
    setCatDesc(cat.description)
    setCatSubject(cat.subject)
    setCatClass(cat.classLevel)
    setCatCourse(cat.course)
    setCatChapter(cat.chapter)
    setCatTopic(cat.topic)
    setCatDialogOpen(true)
  }

  const handleSaveCategory = async (event: React.FormEvent) => {
    event.preventDefault()
    const res = await saveCategory({
      id: editingCat?.id,
      name: catName,
      description: catDesc,
      subject: catSubject,
      classLevel: catClass,
      course: catCourse,
      chapter: catChapter,
      topic: catTopic,
    })
    if (!res.ok) {
      pushToast({ title: 'Could not save category', description: res.error ?? undefined, tone: 'error' })
      return
    }
    setCatDialogOpen(false)
    pushToast({ title: editingCat ? 'Category updated' : 'Category created', tone: 'success' })
  }

  return (
    <AppShell mode="admin" title="Video Management">
      <div className="space-y-6">
        <div className="learning-page-heading" style={{ marginBottom: 0 }}>
          <div>
            <span className="learning-eyebrow">CONTENT LIBRARY</span>
            <h1>Videos & Categories</h1>
            <p>
              Edit platform metadata, organize subjects and chapters, and control student visibility.
            </p>
          </div>
        </div>

        <Tabs defaultValue="videos" className="space-y-4">
          <TabsList>
            <TabsTrigger value="videos">Synced Videos ({db.videos.length})</TabsTrigger>
            <TabsTrigger value="categories">Categories ({db.categories.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="videos" className="space-y-4">
            <Card className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <label htmlFor="admin-video-search" className="sr-only">
                  Search videos
                </label>
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-[#64748b]" aria-hidden="true" />
                <Input
                  id="admin-video-search"
                  type="search"
                  placeholder="Search title, YouTube ID, or subject…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="pl-9"
                />
              </div>
              <NativeSelect
                aria-label="Filter by visibility"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                className="sm:w-48"
              >
                <option value="all">All Videos</option>
                <option value="published">Published</option>
                <option value="unpublished">Unpublished</option>
                <option value="hidden">Hidden</option>
                <option value="removed">Removed from Library</option>
              </NativeSelect>
            </Card>

            <Card className="overflow-hidden">
              <div className="table-scroll-container">
                <table className="w-full min-w-[820px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#e2e8f0] bg-[#f8fafc] text-left text-xs font-medium text-[#475569]">
                      <th scope="col" className="px-5 py-3">Video</th>
                      <th scope="col" className="px-4 py-3">Category</th>
                      <th scope="col" className="px-4 py-3">Status</th>
                      <th scope="col" className="px-4 py-3 text-right">Duration</th>
                      <th scope="col" className="px-4 py-3 text-right">Published</th>
                      <th scope="col" className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredVideos.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-5 py-10 text-center text-sm text-[#64748b]">
                          No videos match the current filter.
                        </td>
                      </tr>
                    ) : (
                      filteredVideos.map((video) => (
                        <tr key={video.id} className="border-b border-[#e2e8f0] last:border-b-0">
                          <td className="px-5 py-3.5 max-w-xs">
                            <p className="font-medium text-[#0f172a] truncate" title={video.title}>
                              {video.title}
                            </p>
                            <p className="text-xs text-[#64748b] tabular-nums">
                              YouTube ID: {video.youtubeVideoId}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 text-[#334155]">
                            <p className="font-medium">{video.subject}</p>
                            <p className="text-xs text-[#64748b]">{video.classLevel} · {video.chapter}</p>
                          </td>
                          <td className="px-4 py-3.5">
                            {video.isRemovedFromLibrary ? (
                              <Badge tone="red">Removed</Badge>
                            ) : video.visibility === 'published' ? (
                              <Badge tone="green">Published</Badge>
                            ) : video.visibility === 'hidden' ? (
                              <Badge tone="amber">Hidden</Badge>
                            ) : (
                              <Badge tone="neutral">Unpublished</Badge>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-right tabular-nums text-[#475569]">
                            {formatDuration(video.durationSeconds)}
                          </td>
                          <td className="px-4 py-3.5 text-right tabular-nums text-[#475569] whitespace-nowrap">
                            {formatDate(video.publishedAt)}
                          </td>
                          <td className="px-5 py-3.5">
                            <div className="flex items-center justify-end gap-1">
                              <Button variant="ghost" size="icon" aria-label={`Edit ${video.title}`} onClick={() => openEditVideo(video)}>
                                <Pencil className="size-4" aria-hidden="true" />
                              </Button>
                              <Button variant="ghost" size="icon" aria-label={`Refresh metadata for ${video.title}`} onClick={() => void handleRefreshMeta(video.id)}>
                                <RefreshCw className="size-4" aria-hidden="true" />
                              </Button>
                              {video.isRemovedFromLibrary ? (
                                <Button variant="secondary" size="sm" onClick={() => void setVideoRemovedFromLibrary(video.id, false)}>
                                  Restore
                                </Button>
                              ) : (
                                <AlertDialog>
                                  <AlertDialogTrigger asChild>
                                    <Button variant="ghost" size="icon" aria-label={`Remove ${video.title} from library`}>
                                      <Trash2 className="size-4 text-[#b91c1c]" aria-hidden="true" />
                                    </Button>
                                  </AlertDialogTrigger>
                                  <AlertDialogContent
                                    title={`Remove "${video.title}"?`}
                                    description="This hides the record from the active platform library. It does NOT delete the original YouTube video."
                                    confirmLabel="Remove From Library"
                                    onConfirm={() => void handleRemoveVideo(video)}
                                  />
                                </AlertDialog>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          </TabsContent>

          <TabsContent value="categories" className="space-y-4">
            <div className="flex justify-end">
              <Button variant="primary" size="sm" onClick={openNewCategory}>
                <FolderPlus className="size-4" aria-hidden="true" />
                Create Category
              </Button>
            </div>
            <Card className="overflow-hidden">
              <div className="table-scroll-container">
                <table className="w-full min-w-[700px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#e2e8f0] bg-[#f8fafc] text-left text-xs font-medium text-[#475569]">
                      <th scope="col" className="px-5 py-3">Category</th>
                      <th scope="col" className="px-4 py-3">Subject & Class</th>
                      <th scope="col" className="px-4 py-3">Course / Chapter</th>
                      <th scope="col" className="px-4 py-3 text-right">Videos</th>
                      <th scope="col" className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {db.categories.map((cat) => {
                      const count = db.videos.filter((v) => v.categoryId === cat.id && !v.isRemovedFromLibrary).length
                      return (
                        <tr key={cat.id} className="border-b border-[#e2e8f0] last:border-b-0">
                          <td className="px-5 py-3">
                            <p className="font-medium text-[#0f172a]">{cat.name}</p>
                            <p className="text-xs text-[#64748b] truncate max-w-xs">{cat.description}</p>
                          </td>
                          <td className="px-4 py-3 text-[#334155]">
                            {cat.subject} · {cat.classLevel}
                          </td>
                          <td className="px-4 py-3 text-[#475569]">
                            {cat.course} / {cat.chapter}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-[#0f172a]">{count}</td>
                          <td className="px-5 py-3">
                            <div className="flex items-center justify-end gap-1">
                              <Button variant="ghost" size="icon" aria-label={`Edit ${cat.name}`} onClick={() => openEditCategory(cat)}>
                                <Pencil className="size-4" aria-hidden="true" />
                              </Button>
                              <AlertDialog>
                                <AlertDialogTrigger asChild>
                                  <Button variant="ghost" size="icon" aria-label={`Delete ${cat.name}`}>
                                    <Trash2 className="size-4 text-[#b91c1c]" aria-hidden="true" />
                                  </Button>
                                </AlertDialogTrigger>
                                <AlertDialogContent
                                  title={`Delete category "${cat.name}"?`}
                                  description="Assigned videos will remain in the library as uncategorized."
                                  confirmLabel="Delete Category"
                                  onConfirm={() => void deleteCategory(cat.id)}
                                />
                              </AlertDialog>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      {/* Edit video dialog */}
      <Dialog open={Boolean(editingVideo)} onOpenChange={(open) => !open && setEditingVideo(null)}>
        <DialogContent title="Edit Video Details" description="Changes affect display metadata only and never modify YouTube." preventOutsideClose>
          <form onSubmit={handleSaveVideo} className="space-y-4">
            <div>
              <FieldLabel htmlFor="edit-v-title" required>
                Display Title
              </FieldLabel>
              <Input id="edit-v-title" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} className="mt-1.5" />
            </div>
            <div>
              <FieldLabel htmlFor="edit-v-desc">Description</FieldLabel>
              <Textarea id="edit-v-desc" value={editDesc} onChange={(e) => setEditDesc(e.target.value)} className="mt-1.5" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="edit-v-cat">Category</FieldLabel>
                <NativeSelect id="edit-v-cat" value={editCatId} onChange={(e) => setEditCatId(e.target.value)} className="mt-1.5">
                  <option value="">Uncategorized</option>
                  {db.categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div>
                <FieldLabel htmlFor="edit-v-vis">Visibility</FieldLabel>
                <NativeSelect
                  id="edit-v-vis"
                  value={editVisibility}
                  onChange={(e) => setEditVisibility(e.target.value as VideoVisibility)}
                  className="mt-1.5"
                >
                  <option value="published">Published</option>
                  <option value="unpublished">Unpublished</option>
                  <option value="hidden">Hidden</option>
                  {editingVideo?.isRemovedFromLibrary && <option value="unavailable">Unavailable (Removed)</option>}
                </NativeSelect>
              </div>
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="secondary" onClick={() => setEditingVideo(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary">
                Save Changes
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create/Edit category dialog */}
      <Dialog open={catDialogOpen} onOpenChange={setCatDialogOpen}>
        <DialogContent title={editingCat ? 'Edit Category' : 'Create Category'} preventOutsideClose>
          <form onSubmit={handleSaveCategory} className="space-y-3.5">
            <div>
              <FieldLabel htmlFor="cat-name" required>
                Category Name
              </FieldLabel>
              <Input id="cat-name" value={catName} onChange={(e) => setCatName(e.target.value)} className="mt-1.5" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="cat-subject">Subject</FieldLabel>
                <Input id="cat-subject" value={catSubject} onChange={(e) => setCatSubject(e.target.value)} className="mt-1.5" />
              </div>
              <div>
                <FieldLabel htmlFor="cat-class">Class</FieldLabel>
                <Input id="cat-class" value={catClass} onChange={(e) => setCatClass(e.target.value)} className="mt-1.5" />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="cat-course">Course</FieldLabel>
                <Input id="cat-course" value={catCourse} onChange={(e) => setCatCourse(e.target.value)} className="mt-1.5" />
              </div>
              <div>
                <FieldLabel htmlFor="cat-chapter">Chapter</FieldLabel>
                <Input id="cat-chapter" value={catChapter} onChange={(e) => setCatChapter(e.target.value)} className="mt-1.5" />
              </div>
            </div>
            <div>
              <FieldLabel htmlFor="cat-topic">Topic</FieldLabel>
              <Input id="cat-topic" value={catTopic} onChange={(e) => setCatTopic(e.target.value)} className="mt-1.5" />
            </div>
            <div>
              <FieldLabel htmlFor="cat-desc">Description</FieldLabel>
              <Textarea id="cat-desc" value={catDesc} onChange={(e) => setCatDesc(e.target.value)} className="mt-1.5" />
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="secondary" onClick={() => setCatDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary">
                {editingCat ? 'Save Category' : 'Create Category'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </AppShell>
  )
}
