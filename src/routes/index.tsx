import { createFileRoute } from "@tanstack/react-router";
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  Check,
  ChartNoAxesColumn,
  Clock3,
  GraduationCap,
  Home,
  LibraryBig,
  Play,
  Plus,
  Search,
  Video,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  addCustomLesson,
  createEmptyLearningState,
  DEMO_LESSONS,
  extractYouTubeVideoId,
  loadLocalLearningState,
  LOCAL_LEARNING_STORAGE_KEY,
  saveLocalLearningState,
  setLessonCompleted,
  setLessonVideoLink,
  SUBJECTS,
  toggleSavedLesson,
  type Lesson,
  type LocalLearningState,
} from "@/lib/local-learning";

const learningSearchSchema = z.object({
  view: z.string().default("home").catch("home"),
  q: z.string().default("").catch(""),
  subject: z.string().default("All lessons").catch("All lessons"),
});

type LearningView = "home" | "library" | "saved" | "progress";

export const Route = createFileRoute("/")({
  validateSearch: learningSearchSchema,
  head: () => ({
    meta: [
      { title: "Student Learning | Tuition Learning Platform" },
      {
        name: "description",
        content: "Browse tuition lessons, save topics for later, and keep your learning progress close.",
      },
      { property: "og:title", content: "Student Learning | Tuition Learning Platform" },
      {
        property: "og:description",
        content: "A welcoming home for tuition lessons, saved topics, and learning progress.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LearningHome,
});

function normalizeView(value: string): LearningView {
  if (value === "library" || value === "saved" || value === "progress") return value;
  return "home";
}

function normalizeSubject(value: string): string {
  return SUBJECTS.includes(value) ? value : "All lessons";
}

function lessonArtClass(subject: string): string {
  switch (subject) {
    case "Mathematics":
      return "lesson-art--math";
    case "Physics":
      return "lesson-art--physics";
    case "Chemistry":
      return "lesson-art--chemistry";
    case "Biology":
      return "lesson-art--biology";
    default:
      return "lesson-art--english";
  }
}

function SubjectIcon({ subject }: { subject: string }) {
  if (subject === "Mathematics") return <ChartNoAxesColumn aria-hidden="true" />;
  if (subject === "Physics") return <Video aria-hidden="true" />;
  if (subject === "Chemistry") return <BookOpen aria-hidden="true" />;
  if (subject === "Biology") return <GraduationCap aria-hidden="true" />;
  return <BookOpen aria-hidden="true" />;
}

function LearningHome() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const activeView = normalizeView(search.view);
  const searchText = search.q;
  const selectedSubject = normalizeSubject(search.subject);

  const [learning, setLearning] = useState<LocalLearningState>(createEmptyLearningState);
  const [isHydrated, setIsHydrated] = useState(false);
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [editingLessonId, setEditingLessonId] = useState<string | null>(null);
  const [lessonTitle, setLessonTitle] = useState("");
  const [lessonSubject, setLessonSubject] = useState("Mathematics");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [formError, setFormError] = useState("");

  useEffect(() => {
    setLearning(loadLocalLearningState(window.localStorage));
    setIsHydrated(true);
  }, []);

  useEffect(() => {
    if (isHydrated) {
      saveLocalLearningState(window.localStorage, learning);
    }
  }, [isHydrated, learning]);

  const lessons = [...learning.customLessons, ...DEMO_LESSONS];
  const completedCount = learning.completedLessonIds.filter((id) => lessons.some((lesson) => lesson.id === id)).length;
  const savedCount = learning.savedLessonIds.filter((id) => lessons.some((lesson) => lesson.id === id)).length;
  const completedMinutes = lessons
    .filter((lesson) => learning.completedLessonIds.includes(lesson.id))
    .reduce((total, lesson) => total + (lesson.durationMinutes ?? 0), 0);
  const selectedLesson = selectedLessonId
    ? lessons.find((lesson) => lesson.id === selectedLessonId) ?? null
    : null;
  const selectedVideoId = selectedLesson
    ? learning.videoLinks[selectedLesson.id] ?? selectedLesson.videoId
    : null;

  const viewLabels: Record<LearningView, { title: string; description: string }> = {
    home: { title: "Your learning home", description: "A little progress, one lesson at a time." },
    library: { title: "Lesson library", description: "Find a topic that fits your next study session." },
    saved: { title: "Saved lessons", description: "Your personal list of topics to come back to." },
    progress: { title: "Your progress", description: "A simple view of the learning you have completed." },
  };

  const visibleLessons = lessons.filter((lesson) => {
    if (activeView === "saved" && !learning.savedLessonIds.includes(lesson.id)) return false;
    if (activeView === "progress" && !learning.completedLessonIds.includes(lesson.id)) return false;
    if (selectedSubject !== "All lessons" && lesson.subject !== selectedSubject) return false;
    const normalizedQuery = searchText.trim().toLowerCase();
    if (
      normalizedQuery &&
      !`${lesson.title} ${lesson.subject} ${lesson.chapter}`.toLowerCase().includes(normalizedQuery)
    ) {
      return false;
    }
    return true;
  });

  function changeView(view: LearningView) {
    void navigate({ search: (previous) => ({ ...previous, view }) });
  }

  function updateSearch(value: string) {
    void navigate({
      search: (previous) => ({ ...previous, view: value ? "library" : previous.view, q: value }),
      replace: true,
    });
  }

  function updateSubject(value: string) {
    void navigate({ search: (previous) => ({ ...previous, subject: value }), replace: true });
  }

  function openAddLesson() {
    setEditingLessonId(null);
    setLessonTitle("");
    setLessonSubject("Mathematics");
    setYoutubeUrl("");
    setFormError("");
    setAddDialogOpen(true);
  }

  function openConnectVideo(lesson: Lesson) {
    setSelectedLessonId(null);
    setEditingLessonId(lesson.id);
    setLessonTitle(lesson.title);
    setLessonSubject(lesson.subject);
    setYoutubeUrl("");
    setFormError("");
    setAddDialogOpen(true);
  }

  function submitLesson(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const videoId = extractYouTubeVideoId(youtubeUrl);
    if (!videoId) {
      setFormError("Enter a valid YouTube video link to continue.");
      return;
    }

    if (editingLessonId) {
      setLearning((previous) => setLessonVideoLink(previous, editingLessonId, videoId));
    } else {
      const newLesson: Lesson = {
        id: `local-${Date.now().toString(36)}`,
        title: lessonTitle.trim(),
        subject: lessonSubject,
        chapter: "Added on this device",
        durationMinutes: null,
        level: "Your lesson",
        description: "A lesson link saved in this browser.",
        videoId,
      };
      setLearning((previous) => addCustomLesson(previous, newLesson));
      void navigate({ search: (previous) => ({ ...previous, view: "library", q: "", subject: "All lessons" }) });
    }

    setAddDialogOpen(false);
  }

  function toggleSaved(lessonId: string) {
    setLearning((previous) => toggleSavedLesson(previous, lessonId));
  }

  function toggleCompleted(lessonId: string) {
    const isComplete = learning.completedLessonIds.includes(lessonId);
    setLearning((previous) => setLessonCompleted(previous, lessonId, !isComplete));
  }

  const pageCopy = viewLabels[activeView];

  return (
    <div className="learning-shell">
      <aside className="learning-sidebar" aria-label="Student navigation">
        <div className="learning-wordmark">
          <span className="learning-wordmark-title">Tuition</span>
          <span className="learning-wordmark-caption">LEARNING PLATFORM</span>
        </div>

        <div className="learning-nav-label">STUDENT SPACE</div>
        <nav className="learning-nav">
          <NavButton active={activeView === "home"} icon={<Home aria-hidden="true" />} onClick={() => changeView("home")}>
            Home
          </NavButton>
          <NavButton active={activeView === "library"} icon={<LibraryBig aria-hidden="true" />} onClick={() => changeView("library")}>
            Lesson library
          </NavButton>
          <NavButton active={activeView === "saved"} icon={<Bookmark aria-hidden="true" />} onClick={() => changeView("saved")}>
            Saved lessons
            {savedCount > 0 && <span className="learning-nav-count">{savedCount}</span>}
          </NavButton>
          <NavButton active={activeView === "progress"} icon={<ChartNoAxesColumn aria-hidden="true" />} onClick={() => changeView("progress")}>
            My progress
          </NavButton>
        </nav>

        <div className="learning-sidebar-note">
          <div className="learning-sidebar-note-icon"><BookOpen aria-hidden="true" /></div>
          <div>
            <strong>Your space, your pace</strong>
            <span>Progress is saved on this device.</span>
          </div>
        </div>
      </aside>

      <div className="learning-main">
        <header className="learning-topbar">
          <div className="learning-mobile-wordmark">
            <span className="learning-wordmark-title">Tuition</span>
            <span className="learning-wordmark-caption">LEARNING</span>
          </div>
          <label className="learning-search">
            <Search aria-hidden="true" />
            <Input
              aria-label="Search lessons"
              value={searchText}
              onChange={(event) => updateSearch(event.currentTarget.value)}
              placeholder="Search lessons, subjects..."
            />
            <kbd>⌘ K</kbd>
          </label>
          <div className="learning-profile" aria-label="Student profile">
            <div className="learning-avatar">S</div>
            <div className="learning-profile-copy"><strong>Student</strong><span>My learning space</span></div>
          </div>
        </header>

        <main className="learning-content">
          <div className="learning-page-heading">
            <div>
              <span className="learning-eyebrow">A PLACE TO KEEP GROWING</span>
              <h1>{activeView === "home" ? "Welcome back" : pageCopy.title}</h1>
              <p>{activeView === "home" ? "Your next idea is one lesson away." : pageCopy.description}</p>
            </div>
            <Button className="learning-primary-button" onClick={() => changeView("library")}>
              Browse lessons <ArrowRight aria-hidden="true" />
            </Button>
          </div>

          {activeView === "home" && (
            <>
              <section className="learning-welcome-card" aria-label="Learning introduction">
                <div className="learning-welcome-copy">
                  <span className="learning-welcome-kicker">A GOOD DAY TO LEARN</span>
                  <h2>Make room for something new.</h2>
                  <p>Choose a topic, take it at your own pace, and keep the lessons you love close by.</p>
                  <Button className="learning-welcome-button" onClick={() => changeView("library")}>
                    Explore the library <ArrowRight aria-hidden="true" />
                  </Button>
                </div>
                <div className="learning-welcome-illustration" aria-hidden="true">
                  <div className="learning-illustration-card learning-illustration-card--back"><span>KEEP GOING</span><div className="learning-illustration-lines"><i /><i /><i /></div></div>
                  <div className="learning-illustration-card learning-illustration-card--front"><div className="learning-illustration-book"><BookOpen /></div><strong>One lesson<br />at a time.</strong><span>YOUR LEARNING JOURNEY</span></div>
                </div>
              </section>

              <section className="learning-stat-grid" aria-label="Learning summary">
                <StatCard label="Lessons completed" value={String(completedCount)} detail="Small steps add up" icon={<Check aria-hidden="true" />} tone="blue" />
                <StatCard label="Time invested" value={`${completedMinutes} min`} detail="From completed lessons" icon={<Clock3 aria-hidden="true" />} tone="sage" />
                <StatCard label="Saved for later" value={String(savedCount)} detail="Ready when you are" icon={<Bookmark aria-hidden="true" />} tone="sand" />
              </section>

              <section className="learning-section learning-continue-section">
                <div className="learning-section-heading">
                  <div><span className="learning-eyebrow">PICK UP ANYTIME</span><h2>Continue learning</h2></div>
                  <button className="learning-text-link" onClick={() => changeView("progress")}>View progress <ArrowRight aria-hidden="true" /></button>
                </div>
                {completedCount > 0 ? (
                  <div className="learning-progress-callout">
                    <div className="learning-progress-icon"><GraduationCap aria-hidden="true" /></div>
                    <div className="learning-progress-callout-copy"><strong>You have completed {completedCount} {completedCount === 1 ? "lesson" : "lessons"}.</strong><span>Choose your next topic whenever you are ready.</span></div>
                    <Button variant="outline" onClick={() => changeView("library")}>Find another lesson</Button>
                  </div>
                ) : (
                  <div className="learning-empty-callout">
                    <div className="learning-empty-icon"><Play aria-hidden="true" /></div>
                    <div><strong>Your first lesson is waiting.</strong><span>Browse the library and start with a topic that interests you.</span></div>
                    <Button variant="outline" onClick={() => changeView("library")}>Choose a lesson</Button>
                  </div>
                )}
              </section>

              <section className="learning-section">
                <div className="learning-section-heading">
                  <div><span className="learning-eyebrow">A FEW IDEAS TO START</span><h2>Explore lessons</h2></div>
                  <button className="learning-text-link" onClick={() => changeView("library")}>See all lessons <ArrowRight aria-hidden="true" /></button>
                </div>
                <LessonGrid
                  lessons={lessons.slice(0, 3)}
                  learning={learning}
                  onOpen={setSelectedLessonId}
                  onToggleSaved={toggleSaved}
                />
              </section>
            </>
          )}

          {activeView === "library" && (
            <section className="learning-section learning-library-section">
              <div className="learning-library-toolbar">
                <div><span className="learning-eyebrow">YOUR LEARNING LIBRARY</span><h2>Find your next topic</h2></div>
                <Button className="learning-primary-button" onClick={openAddLesson}><Plus aria-hidden="true" /> Add a lesson</Button>
              </div>
              <div className="learning-subject-filters" aria-label="Filter by subject">
                {SUBJECTS.map((subject) => (
                  <button
                    className={`learning-filter-chip${selectedSubject === subject ? " is-active" : ""}`}
                    aria-pressed={selectedSubject === subject}
                    key={subject}
                    onClick={() => updateSubject(subject)}
                  >
                    {subject}
                  </button>
                ))}
              </div>
              <div className="learning-results-line">
                <span>{visibleLessons.length} {visibleLessons.length === 1 ? "lesson" : "lessons"}</span>
                <span className="learning-local-label"><span /> Saved locally on this device</span>
              </div>
              {visibleLessons.length > 0 ? (
                <LessonGrid lessons={visibleLessons} learning={learning} onOpen={setSelectedLessonId} onToggleSaved={toggleSaved} />
              ) : (
                <EmptyState
                  title={activeView === "saved" ? "No saved lessons yet" : activeView === "progress" ? "No completed lessons yet" : "No lessons found"}
                  description={activeView === "saved" ? "Save a lesson from the library and it will be waiting here." : activeView === "progress" ? "Mark a lesson complete when you finish it to see it here." : "Try another search or choose a different subject."}
                  actionLabel={activeView === "saved" || activeView === "progress" ? "Browse lessons" : "Clear filters"}
                  onAction={() => {
                    if (activeView === "saved" || activeView === "progress") changeView("library");
                    else {
                      updateSearch("");
                      updateSubject("All lessons");
                    }
                  }}
                />
              )}
              <p className="learning-demo-note">Sample topics are included to preview the library. Add your own YouTube lesson links to play a video.</p>
            </section>
          )}

          {activeView === "saved" && (
            <section className="learning-section learning-list-section">
              <div className="learning-library-toolbar"><div><span className="learning-eyebrow">YOUR BOOKMARKS</span><h2>Saved for another day</h2></div></div>
              {visibleLessons.length > 0 ? (
                <LessonGrid lessons={visibleLessons} learning={learning} onOpen={setSelectedLessonId} onToggleSaved={toggleSaved} />
              ) : (
                <EmptyState title="No saved lessons yet" description="Tap the bookmark on any lesson and it will be easy to find here." actionLabel="Browse lessons" onAction={() => changeView("library")} />
              )}
            </section>
          )}

          {activeView === "progress" && (
            <section className="learning-section learning-progress-page">
              <div className="learning-progress-overview">
                <div className="learning-progress-overview-icon"><GraduationCap aria-hidden="true" /></div>
                <div><span className="learning-eyebrow">YOUR PERSONAL MILESTONES</span><h2>{completedCount === 0 ? "Every journey starts somewhere." : `${completedCount} ${completedCount === 1 ? "lesson" : "lessons"} completed`}</h2><p>{completedCount === 0 ? "Your progress will appear here as you complete lessons." : `You have marked ${completedMinutes} minutes of learning complete.`}</p></div>
                <div className="learning-progress-count"><strong>{completedCount}</strong><span>of {lessons.length} lessons</span></div>
              </div>
              <div className="learning-progress-meter" role="progressbar" aria-label="Lesson completion" aria-valuemin={0} aria-valuemax={lessons.length} aria-valuenow={completedCount}><span style={{ width: `${lessons.length ? Math.min((completedCount / lessons.length) * 100, 100) : 0}%` }} /></div>
              {visibleLessons.length > 0 ? (
                <div className="learning-section learning-completed-list">
                  <div className="learning-section-heading"><div><span className="learning-eyebrow">YOUR HISTORY</span><h2>Completed lessons</h2></div></div>
                  <LessonGrid lessons={visibleLessons} learning={learning} onOpen={setSelectedLessonId} onToggleSaved={toggleSaved} />
                </div>
              ) : (
                <EmptyState title="No completed lessons yet" description="Open a lesson and mark it complete to keep a local record of your progress." actionLabel="Browse lessons" onAction={() => changeView("library")} />
              )}
            </section>
          )}

          <footer className="learning-footer">
            <span>Tuition Learning Platform</span>
            <span>Local prototype · Your activity stays in this browser</span>
          </footer>
        </main>
      </div>

      <nav className="learning-mobile-nav" aria-label="Student navigation">
        <NavButton compact active={activeView === "home"} icon={<Home aria-hidden="true" />} onClick={() => changeView("home")}>Home</NavButton>
        <NavButton compact active={activeView === "library"} icon={<LibraryBig aria-hidden="true" />} onClick={() => changeView("library")}>Library</NavButton>
        <NavButton compact active={activeView === "saved"} icon={<Bookmark aria-hidden="true" />} onClick={() => changeView("saved")}>Saved</NavButton>
        <NavButton compact active={activeView === "progress"} icon={<ChartNoAxesColumn aria-hidden="true" />} onClick={() => changeView("progress")}>Progress</NavButton>
      </nav>

      <Dialog open={selectedLesson !== null} onOpenChange={(open) => !open && setSelectedLessonId(null)}>
        {selectedLesson && (
          <DialogContent className="learning-dialog-content">
            <DialogHeader>
              <span className="learning-dialog-eyebrow">{selectedLesson.subject} · {selectedLesson.chapter}</span>
              <DialogTitle>{selectedLesson.title}</DialogTitle>
              <DialogDescription>{selectedLesson.description}</DialogDescription>
            </DialogHeader>
            {selectedVideoId ? (
              <div className="learning-video-frame">
                <iframe
                  src={`https://www.youtube-nocookie.com/embed/${selectedVideoId}?rel=0`}
                  title={selectedLesson.title}
                  loading="lazy"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              </div>
            ) : (
              <div className="learning-video-placeholder">
                <div className={`lesson-art ${lessonArtClass(selectedLesson.subject)}`}><SubjectIcon subject={selectedLesson.subject} /></div>
                <div><strong>This sample lesson is ready for a video link.</strong><span>Connect a YouTube video saved on this device to preview the lesson here.</span></div>
                <Button variant="outline" onClick={() => openConnectVideo(selectedLesson)}>Add YouTube link</Button>
              </div>
            )}
            <DialogFooter className="learning-dialog-footer">
              <Button variant="outline" onClick={() => toggleSaved(selectedLesson.id)}>
                <Bookmark aria-hidden="true" /> {learning.savedLessonIds.includes(selectedLesson.id) ? "Remove saved" : "Save for later"}
              </Button>
              <Button className="learning-primary-button" onClick={() => toggleCompleted(selectedLesson.id)}>
                <Check aria-hidden="true" /> {learning.completedLessonIds.includes(selectedLesson.id) ? "Mark as not complete" : "Mark as complete"}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
        <DialogContent className="learning-dialog-content learning-form-dialog">
          <DialogHeader>
            <span className="learning-dialog-eyebrow">SAVED ONLY IN THIS BROWSER</span>
            <DialogTitle>{editingLessonId ? "Connect a video" : "Add a lesson"}</DialogTitle>
            <DialogDescription>{editingLessonId ? "Add a YouTube link for this sample lesson." : "Add a lesson and its YouTube link to your local library."}</DialogDescription>
          </DialogHeader>
          <form className="learning-lesson-form" onSubmit={submitLesson}>
            {!editingLessonId && (
              <>
                <label className="learning-form-field"><span>Lesson title</span><Input value={lessonTitle} onChange={(event) => setLessonTitle(event.currentTarget.value)} placeholder="e.g. Introduction to geometry" required maxLength={100} /></label>
                <label className="learning-form-field"><span>Subject</span>
                  <Select value={lessonSubject} onValueChange={setLessonSubject}>
                    <SelectTrigger aria-label="Lesson subject"><SelectValue /></SelectTrigger>
                    <SelectContent>{SUBJECTS.filter((subject) => subject !== "All lessons").map((subject) => <SelectItem key={subject} value={subject}>{subject}</SelectItem>)}</SelectContent>
                  </Select>
                </label>
              </>
            )}
            <label className="learning-form-field"><span>YouTube video link</span><Input value={youtubeUrl} onChange={(event) => setYoutubeUrl(event.currentTarget.value)} placeholder="https://www.youtube.com/watch?v=..." inputMode="url" required /></label>
            {formError && <p className="learning-form-error" role="alert">{formError}</p>}
            <p className="learning-form-note">This demo stores the link in this browser only. Video playback uses YouTube’s embedded player.</p>
            <DialogFooter><Button type="submit" className="learning-primary-button">{editingLessonId ? "Save video link" : "Add to my library"}</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function NavButton({
  active,
  icon,
  onClick,
  children,
  compact = false,
}: {
  active: boolean;
  icon: React.ReactNode;
  onClick: () => void;
  children: React.ReactNode;
  compact?: boolean;
}) {
  return (
    <button className={`learning-nav-button${active ? " is-active" : ""}${compact ? " is-compact" : ""}`} aria-current={active ? "page" : undefined} onClick={onClick}>
      {icon}<span>{children}</span>
    </button>
  );
}

function StatCard({
  label,
  value,
  detail,
  icon,
  tone,
}: {
  label: string;
  value: string;
  detail: string;
  icon: React.ReactNode;
  tone: "blue" | "sage" | "sand";
}) {
  return (
    <article className="learning-stat-card">
      <div className={`learning-stat-icon learning-stat-icon--${tone}`}>{icon}</div>
      <span className="learning-stat-label">{label}</span>
      <strong className="learning-stat-value">{value}</strong>
      <span className="learning-stat-detail">{detail}</span>
    </article>
  );
}

function LessonGrid({
  lessons,
  learning,
  onOpen,
  onToggleSaved,
}: {
  lessons: Lesson[];
  learning: LocalLearningState;
  onOpen: (lessonId: string) => void;
  onToggleSaved: (lessonId: string) => void;
}) {
  return (
    <div className="learning-lesson-grid">
      {lessons.map((lesson) => {
        const isSaved = learning.savedLessonIds.includes(lesson.id);
        const isCompleted = learning.completedLessonIds.includes(lesson.id);
        const videoId = learning.videoLinks[lesson.id] ?? lesson.videoId;
        return (
          <article className="learning-lesson-card" key={lesson.id}>
            <button className={`lesson-art ${lessonArtClass(lesson.subject)}`} onClick={() => onOpen(lesson.id)} aria-label={`Open ${lesson.title}`}>
              <SubjectIcon subject={lesson.subject} />
              <span className="lesson-art-subject">{lesson.subject}</span>
              <span className="lesson-art-duration">{lesson.durationMinutes ? `${lesson.durationMinutes} min` : "Video"}</span>
              {isCompleted && <span className="lesson-art-completed"><Check aria-hidden="true" /> Completed</span>}
            </button>
            <div className="learning-lesson-card-body">
              <div className="learning-lesson-meta"><span>{lesson.chapter}</span><button className={`learning-save-button${isSaved ? " is-saved" : ""}`} onClick={() => onToggleSaved(lesson.id)} aria-label={`${isSaved ? "Remove saved" : "Save"} ${lesson.title}`} aria-pressed={isSaved}><Bookmark aria-hidden="true" /></button></div>
              <button className="learning-lesson-title" onClick={() => onOpen(lesson.id)}>{lesson.title}</button>
              <p>{lesson.description}</p>
              <div className="learning-lesson-card-footer">
                <span className={videoId ? "learning-ready-tag" : "learning-demo-tag"}>{videoId ? "Video linked" : "Sample lesson"}</span>
                <button className="learning-card-open" onClick={() => onOpen(lesson.id)}>{videoId ? "Open lesson" : "View details"}<ArrowRight aria-hidden="true" /></button>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}

function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <div className="learning-empty-state">
      <div className="learning-empty-state-icon"><BookOpen aria-hidden="true" /></div>
      <strong>{title}</strong>
      <p>{description}</p>
      <Button variant="outline" onClick={onAction}>{actionLabel} <ArrowRight aria-hidden="true" /></Button>
    </div>
  );
}