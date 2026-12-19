import localforage from "localforage";

const FAVICONS_KEY = "favicons:v1";
const store = localforage.createInstance({
  name: "CodeVault",
  storeName: "biblioteca",
  driver: localforage.INDEXEDDB,
});

let cache: Record<string, string> | null = null;
const inflight = new Map<string, Promise<string | null>>();

async function loadCache() {
  if (cache) return cache;
  try {
    const raw = await store.getItem<Record<string, string>>(FAVICONS_KEY);
    cache = raw && typeof raw === "object" ? raw : {};
  } catch {
    cache = {};
  }
  return cache;
}

async function saveCache() {
  if (!cache) return;
  try {
    await store.setItem(FAVICONS_KEY, cache);
  } catch {
    /* ignore */
  }
}

export async function getFavicon(urlStr: string): Promise<string | null> {
  let host = "";
  try {
    host = new URL(urlStr).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (!host) return null;

  const map = await loadCache();
  if (host in map) return map[host] || null;

  const existing = inflight.get(host);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const endpoint = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`;
      const res = await fetch(endpoint);
      if (!res.ok) return null;
      const blob = await res.blob();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
      map[host] = dataUrl;
      await saveCache();
      return dataUrl;
    } catch {
      return null;
    } finally {
      inflight.delete(host);
    }
  })();

  inflight.set(host, promise);
  return promise;
}
