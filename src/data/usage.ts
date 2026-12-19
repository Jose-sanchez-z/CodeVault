import localforage from "localforage";
import { ref } from "vue";

export interface UsageEntry {
  lastUsedAt: string;
  count: number;
}

export type UsageMap = Record<string, UsageEntry>;

const USAGE_KEY = "usage:v1";
const store = localforage.createInstance({
  name: "CodeVault",
  storeName: "biblioteca",
  driver: localforage.INDEXEDDB,
});

export const usageMap = ref<UsageMap>({});
let loaded = false;

export async function loadUsage() {
  if (loaded) return;
  try {
    const raw = await store.getItem<UsageMap>(USAGE_KEY);
    usageMap.value = raw && typeof raw === "object" ? raw : {};
    loaded = true;
  } catch {
    usageMap.value = {};
  }
}

export async function recordUsage(id: string) {
  await loadUsage();
  const prev = usageMap.value[id];
  const next: UsageMap = {
    ...usageMap.value,
    [id]: {
      lastUsedAt: new Date().toISOString(),
      count: (prev?.count || 0) + 1,
    },
  };
  usageMap.value = next;
  try {
    await store.setItem(USAGE_KEY, next);
  } catch {
    /* non-fatal */
  }
}
