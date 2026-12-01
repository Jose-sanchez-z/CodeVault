import localforage from "localforage";
import { shallowRef } from "vue";
import { empty, seed, schema, type Library } from "./library";
const store = localforage.createInstance({
  name: "CodeVault",
  storeName: "biblioteca",
  driver: localforage.INDEXEDDB,
});
export const library = shallowRef<Library>(empty());
function locked<T>(work: () => Promise<T>) {
  return navigator.locks.request("codevault-biblioteca", work);
}
export async function initialize() {
  await locked(async () => {
    const data = await store.getItem("v1");
    library.value =
      data === null ? await store.setItem("v1", seed()) : schema.parse(data);
  });
}
export async function change(
  edit: (db: Library) => void,
  revision = library.value.revision,
) {
  await locked(async () => {
    const db = schema.parse(await store.getItem("v1"));
    if (db.revision !== revision) {
      library.value = db;
      throw new Error(
        "La biblioteca cambió. Cierra el editor y vuelve a abrirlo.",
      );
    }
    edit(db);
    db.revision++;
    library.value = await store.setItem("v1", schema.parse(db));
  });
}
