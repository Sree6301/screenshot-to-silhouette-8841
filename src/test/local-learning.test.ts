import { describe, expect, it } from "vitest";

import {
  addCustomLesson,
  createEmptyLearningState,
  DEMO_LESSONS,
  extractYouTubeVideoId,
  loadLocalLearningState,
  LOCAL_LEARNING_STORAGE_KEY,
  saveLocalLearningState,
  setLessonCompleted,
  toggleSavedLesson,
  type LocalStorageLike,
} from "@/lib/local-learning";

function createMemoryStorage(): LocalStorageLike {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
}

describe("local learning state", () => {
  it("keeps saved lessons, completed lessons, and custom lessons after a reload", () => {
    const storage = createMemoryStorage();
    const addedLesson = {
      id: "local-test-lesson",
      title: "Local algebra lesson",
      subject: "Mathematics",
      chapter: "Added on this device",
      durationMinutes: null,
      level: "Your lesson",
      description: "A lesson link saved in this browser.",
      videoId: "dQw4w9WgXcQ",
    };
    const updated = addCustomLesson(
      setLessonCompleted(toggleSavedLesson(createEmptyLearningState(), DEMO_LESSONS[0]!.id), DEMO_LESSONS[0]!.id, true),
      addedLesson,
    );

    saveLocalLearningState(storage, updated);
    const restored = loadLocalLearningState(storage);

    expect(storage.getItem(LOCAL_LEARNING_STORAGE_KEY)).not.toBeNull();
    expect(restored.savedLessonIds).toContain(DEMO_LESSONS[0]!.id);
    expect(restored.completedLessonIds).toContain(DEMO_LESSONS[0]!.id);
    expect(restored.customLessons).toEqual([addedLesson]);
  });

  it("accepts common YouTube link formats and rejects non-video links", () => {
    expect(extractYouTubeVideoId("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeVideoId("https://youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeVideoId("https://example.com/watch?v=dQw4w9WgXcQ")).toBeNull();
  });

  it("recovers safely when stored browser data is malformed", () => {
    const storage: LocalStorageLike = {
      getItem: () => "{not valid json",
      setItem: () => undefined,
    };

    expect(loadLocalLearningState(storage)).toEqual(createEmptyLearningState());
  });
});