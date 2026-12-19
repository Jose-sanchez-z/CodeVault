import localforage from "localforage";
import { shallowRef } from "vue";
import { empty, seed, schema, type Library } from "./library";
import { checkReferences, vaultSchema, type Vault } from "./vault";
const store = localforage.createInstance({
  name: "CodeVault",
  storeName: "biblioteca",
  driver: localforage.INDEXEDDB,
});
export const library = shallowRef<Library>(empty()),
  vault = shallowRef<Vault | null>(null);
const channel =
  typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel("codevault-private-changes")
    : null;
const locked = <T>(work: () => Promise<T>) =>
  navigator.locks.request("codevault-biblioteca", work);
async function read() {
  const [db, encrypted] = await Promise.all([
    store.getItem("v1"),
    store.getItem("vault:v1"),
  ]);
  if (db === null && encrypted !== null)
    throw Error("Falta la biblioteca asociada a la bóveda.");
  const data =
    db === null ? await store.setItem("v1", seed()) : schema.parse(db);
  const privateData = encrypted === null ? null : vaultSchema.parse(encrypted);
  if (privateData) checkReferences(privateData, data);
  return { data, privateData };
}
export const snapshot = () => locked(read);
export async function initialize() {
  await locked(async () => {
    const s = await read();
    // Persist schema migrations (v1 -> v2) so future reads don't depend on
    // re-running defaults on every load.
    const raw = await store.getItem<{ version?: number }>("v1");
    if (raw && raw.version !== s.data.version) {
      await store.setItem("v1", s.data);
    }
    library.value = s.data;
    vault.value = s.privateData;
  });
}
if (channel)
  channel.onmessage = () => {
    window.dispatchEvent(new Event("vault-invalidated"));
    void initialize();
  };
async function writePair(
  data: Library,
  privateData: Vault | null,
  guard: () => void,
) {
  // localforage exposes single-key writes. Both keys must commit in the same
  // existing object store before a public link can be considered protected.
  await store.ready();
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.open("CodeVault");
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result,
        tx = db.transaction("biblioteca", "readwrite"),
        table = tx.objectStore("biblioteca");
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error || Error("Transacción cancelada."));
      };
      try {
        guard();
        table.put(data, "v1");
        if (privateData) table.put(privateData, "vault:v1");
        else table.delete("vault:v1");
      } catch {
        tx.abort();
      }
    };
  });
}
export async function updatePair(
  edit: (s: {
    data: Library;
    privateData: Vault | null;
  }) => void | Promise<void>,
  revision: number,
  guard = () => {},
) {
  await locked(async () => {
    const s = await read();
    if (s.data.revision !== revision) {
      library.value = s.data;
      vault.value = s.privateData;
      throw Error("La biblioteca cambió. Cierra el editor y vuelve a abrirlo.");
    }
    await edit(s);
    guard();
    s.data.revision++;
    const data = schema.parse(s.data);
    if (s.privateData) checkReferences(s.privateData, data);
    await writePair(data, s.privateData, guard);
    library.value = data;
    vault.value = s.privateData;
    channel?.postMessage("changed");
  });
}
export async function change(
  edit: (db: Library) => void,
  revision = library.value.revision,
) {
  await locked(async () => {
    const s = await read();
    if (s.data.revision !== revision) {
      library.value = s.data;
      vault.value = s.privateData;
      throw Error("La biblioteca cambió. Cierra el editor y vuelve a abrirlo.");
    }
    edit(s.data);
    s.data.revision++;
    const data = schema.parse(s.data);
    if (s.privateData) checkReferences(s.privateData, data);
    library.value = await store.setItem("v1", data);
  });
}
