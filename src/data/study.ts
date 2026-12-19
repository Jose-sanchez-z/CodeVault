import localforage from "localforage";
import { ref } from "vue";

export interface StudyCardState {
  box: 1 | 2 | 3 | 4 | 5;
  nextDueAt: string;
  lastReviewedAt: string;
}

export type StudyMap = Record<string, StudyCardState>;

const STUDY_KEY = "study:v1";
const store = localforage.createInstance({
  name: "CodeVault",
  storeName: "biblioteca",
  driver: localforage.INDEXEDDB,
});

// Leitner intervals in days: box 1 -> 0 (immediate/tomorrow), box 2 -> 2, box 3 -> 5, box 4 -> 10, box 5 -> 21
const INTERVAL_DAYS = [0, 1, 2, 5, 10, 21] as const;

export const studyMap = ref<StudyMap>({});
let loaded = false;

export async function loadStudy() {
  if (loaded) return;
  try {
    const raw = await store.getItem<StudyMap>(STUDY_KEY);
    studyMap.value = raw && typeof raw === "object" ? raw : {};
    loaded = true;
  } catch {
    studyMap.value = {};
  }
}

export async function rateStudyCard(guideId: string, knewIt: boolean) {
  await loadStudy();
  const current = studyMap.value[guideId]?.box ?? 1;
  const nextBox = (
    knewIt ? Math.min(5, current + 1) : 1
  ) as 1 | 2 | 3 | 4 | 5;
  const nowDate = new Date();
  const dueDate = new Date(
    nowDate.getTime() + INTERVAL_DAYS[nextBox] * 24 * 60 * 60 * 1000,
  );
  const next: StudyMap = {
    ...studyMap.value,
    [guideId]: {
      box: nextBox,
      lastReviewedAt: nowDate.toISOString(),
      nextDueAt: dueDate.toISOString(),
    },
  };
  studyMap.value = next;
  try {
    await store.setItem(STUDY_KEY, next);
  } catch {
    /* non-fatal */
  }
}

export function isDue(guideId: string): boolean {
  const entry = studyMap.value[guideId];
  if (!entry) return true;
  return new Date(entry.nextDueAt).getTime() <= Date.now();
}

export async function resetStudyProgress() {
  studyMap.value = {};
  try {
    await store.setItem(STUDY_KEY, {});
  } catch {
    /* non-fatal */
  }
}
