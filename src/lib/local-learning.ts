export interface Lesson {
  id: string;
  title: string;
  subject: string;
  chapter: string;
  durationMinutes: number | null;
  level: string;
  description: string;
  videoId: string | null;
}

export interface LocalLearningState {
  savedLessonIds: string[];
  completedLessonIds: string[];
  videoLinks: Record<string, string>;
  customLessons: Lesson[];
}

export interface LocalStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const LOCAL_LEARNING_STORAGE_KEY = "tuition-learning-local-v1";

export const SUBJECTS = ["All lessons", "Mathematics", "Physics", "Chemistry", "Biology", "English"];

export const DEMO_LESSONS: Lesson[] = [
  {
    id: "fractions-made-clear",
    title: "Fractions, made clear",
    subject: "Mathematics",
    chapter: "Numbers & operations",
    durationMinutes: 12,
    level: "Foundation",
    description: "Build confidence with equivalent fractions, visual models, and simple examples.",
    videoId: null,
  },
  {
    id: "algebra-first-steps",
    title: "Your first steps in algebra",
    subject: "Mathematics",
    chapter: "Algebra",
    durationMinutes: 18,
    level: "Foundation",
    description: "Learn how letters can stand for numbers and how to solve a simple equation.",
    videoId: null,
  },
  {
    id: "forces-motion",
    title: "Forces and motion",
    subject: "Physics",
    chapter: "Mechanics",
    durationMinutes: 16,
    level: "Core",
    description: "Explore how pushes, pulls, and changing motion fit together in everyday life.",
    videoId: null,
  },
  {
    id: "periodic-table",
    title: "A friendly guide to the periodic table",
    subject: "Chemistry",
    chapter: "Atoms & elements",
    durationMinutes: 14,
    level: "Core",
    description: "Meet the elements and discover the patterns that make the table useful.",
    videoId: null,
  },
  {
    id: "cell-basics",
    title: "Inside a living cell",
    subject: "Biology",
    chapter: "Cells",
    durationMinutes: 11,
    level: "Foundation",
    description: "Take a first look at the parts of a cell and the jobs they do.",
    videoId: null,
  },
  {
    id: "reading-for-meaning",
    title: "Reading for meaning",
    subject: "English",
    chapter: "Comprehension",
    durationMinutes: 9,
    level: "Core",
    description: "Practice finding the main idea and supporting details in a short passage.",
    videoId: null,
  },
];

export function createEmptyLearningState(): LocalLearningState {
  return {
    savedLessonIds: [],
    completedLessonIds: [],
    videoLinks: {},
    customLessons: [],
  };
}

function uniqueStrings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item): item is string => typeof item === "string"))];
}

function isValidVideoId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{11}$/.test(value);
}

function isLesson(value: unknown): value is Lesson {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record["id"] === "string" &&
    typeof record["title"] === "string" &&
    typeof record["subject"] === "string" &&
    typeof record["chapter"] === "string" &&
    (typeof record["durationMinutes"] === "number" || record["durationMinutes"] === null) &&
    typeof record["level"] === "string" &&
    typeof record["description"] === "string" &&
    (record["videoId"] === null || isValidVideoId(record["videoId"]))
  );
}

function validVideoLinks(value: unknown): Record<string, string> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  const links: Record<string, string> = {};
  for (const [lessonId, videoId] of Object.entries(value)) {
    if (isValidVideoId(videoId)) links[lessonId] = videoId;
  }
  return links;
}

export function loadLocalLearningState(storage: LocalStorageLike): LocalLearningState {
  try {
    const raw = storage.getItem(LOCAL_LEARNING_STORAGE_KEY);
    if (!raw) return createEmptyLearningState();
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return createEmptyLearningState();

    const record = parsed as Record<string, unknown>;
    const customLessons = Array.isArray(record["customLessons"])
      ? record["customLessons"].filter(isLesson)
      : [];

    return {
      savedLessonIds: uniqueStrings(record["savedLessonIds"]),
      completedLessonIds: uniqueStrings(record["completedLessonIds"]),
      videoLinks: validVideoLinks(record["videoLinks"]),
      customLessons,
    };
  } catch {
    return createEmptyLearningState();
  }
}

export function saveLocalLearningState(storage: LocalStorageLike, state: LocalLearningState): void {
  try {
    storage.setItem(LOCAL_LEARNING_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Keep the learning view usable if this browser blocks local storage or is out of space.
  }
}

export function toggleSavedLesson(state: LocalLearningState, lessonId: string): LocalLearningState {
  const isSaved = state.savedLessonIds.includes(lessonId);
  return {
    ...state,
    savedLessonIds: isSaved
      ? state.savedLessonIds.filter((id) => id !== lessonId)
      : [...state.savedLessonIds, lessonId],
  };
}

export function setLessonCompleted(
  state: LocalLearningState,
  lessonId: string,
  completed: boolean,
): LocalLearningState {
  const alreadyCompleted = state.completedLessonIds.includes(lessonId);
  if (alreadyCompleted === completed) return state;
  return {
    ...state,
    completedLessonIds: completed
      ? [...state.completedLessonIds, lessonId]
      : state.completedLessonIds.filter((id) => id !== lessonId),
  };
}

export function setLessonVideoLink(
  state: LocalLearningState,
  lessonId: string,
  videoId: string,
): LocalLearningState {
  if (!isValidVideoId(videoId)) return state;
  return { ...state, videoLinks: { ...state.videoLinks, [lessonId]: videoId } };
}

export function addCustomLesson(state: LocalLearningState, lesson: Lesson): LocalLearningState {
  return { ...state, customLessons: [lesson, ...state.customLessons] };
}

export function extractYouTubeVideoId(value: string): string | null {
  try {
    const url = new URL(value.trim());
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    let videoId: string | null = null;

    if (host === "youtu.be") {
      videoId = url.pathname.split("/").filter(Boolean)[0] ?? null;
    } else if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com") {
      const pathParts = url.pathname.split("/").filter(Boolean);
      if (url.pathname === "/watch") videoId = url.searchParams.get("v");
      else if (["embed", "shorts", "live"].includes(pathParts[0] ?? "")) videoId = pathParts[1] ?? null;
    }

    return isValidVideoId(videoId) ? videoId : null;
  } catch {
    return null;
  }
}