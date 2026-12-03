<script setup lang="ts">
import {
  computed,
  ref,
  onMounted,
  onUnmounted,
  watch,
  nextTick,
  toRaw,
} from "vue";
import { useRouter, useRoute } from "vue-router";
import { App as NativeApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import {
  LockKeyhole,
  Archive,
  ArrowLeft,
  Braces,
  ChevronDown,
  ChevronRight,
  Clock3,
  FileCode2,
  FolderClosed,
  FolderOpen,
  Grid2X2,
  Home,
  Layers3,
  Link2,
  Plus,
  Search,
  Settings2,
  Pencil,
  X,
} from "lucide-vue-next";
import NavMenu from "./components/layout/NavMenu.vue";
import HeroArt from "./components/layout/HeroArt.vue";
import Overlay from "./components/ui/Overlay.vue";
import CollectionFields from "./components/ui/CollectionFields.vue";
import CollectionCard from "./components/ui/CollectionCard.vue";
import GuideFields from "./features/codes/GuideFields.vue";
import CodeBlock from "./features/codes/CodeBlock.vue";
import LinkFields from "./features/links/LinkFields.vue";
import LinkCard from "./features/links/LinkCard.vue";
import ArchiveView from "./features/archive/ArchiveView.vue";
import SettingsView from "./features/settings/SettingsView.vue";
import VaultSpace from "./features/vault/VaultSpace.vue";
import { lock, generation } from "./features/vault/session";
import { vault, library, initialize, change } from "./data/storage";
import {
  collection,
  newGuide,
  uid,
  now,
  matches,
  type Collection,
  type List,
  type Guide,
  type LinkItem,
  type Library,
} from "./data/library";
import { symbols } from "./services/ui";
const router = useRouter(),
  route = useRoute();
const page = computed(() => String(route.name || "codes"));
const isLinks = computed(() => page.value === "links");
const world = computed(() => (isLinks.value ? "Links" : "Códigos"));
const labels: Record<string, string> = {
  codes: "Códigos",
  links: "Links",
  vault: "Bóveda de Contraseñas",
  archive: "Archivados",
  settings: "Respaldo y ajustes",
};
const navIcons = {
  codes: Braces,
  links: Link2,
  vault: LockKeyhole,
  archive: Archive,
  settings: Settings2,
};
const activeIcon = computed(
  () => navIcons[page.value as keyof typeof navIcons] || Braces,
);
const drawer = ref(false),
  ready = ref(false),
  fatal = ref(""),
  message = ref(""),
  query = ref(""),
  search = ref<HTMLInputElement>();
let timer: ReturnType<typeof setTimeout>;
function notice(msg: string) {
  message.value = msg;
  clearTimeout(timer);
  timer = setTimeout(() => (message.value = ""), 4200);
}
const last: Record<string, string> = { codes: "/codigos", links: "/links" };
watch(
  () => route.fullPath,
  (path) => {
    if (page.value in last) last[page.value] = path;
    query.value = "";
    window.scrollTo(0, 0);
  },
);
function go(destination: string) {
  drawer.value = false;
  router.push(last[destination] || { name: destination });
}
const sections = computed(() =>
  library.value.sections.filter((x) => !x.archivedAt),
);
const lists = computed(() => library.value.lists.filter((x) => !x.archivedAt));
const section = computed(() =>
  sections.value.find((x) => x.id === route.params.collection),
);
const list = computed(() =>
  lists.value.find((x) => x.id === route.params.collection),
);
const current = computed(() => (isLinks.value ? list.value : section.value));
const guide = computed(() =>
  section.value?.guides.find((x) => x.id === route.params.item),
);
const guideCount = computed(
  () => section.value?.guides.length ?? totalGuides.value,
);
const term = computed(() => query.value.trim().toLocaleLowerCase());
const collections = computed(() =>
  (isLinks.value ? lists.value : sections.value).filter((x) =>
    x.name.toLocaleLowerCase().includes(term.value),
  ),
);
const guideRows = computed(() =>
  sections.value
    .flatMap((owner) => owner.guides.map((g) => ({ owner, g })))
    .filter(
      ({ owner, g }) =>
        (!current.value || current.value.id === owner.id) &&
        (!term.value ||
          matches(g, term.value) ||
          owner.name.toLocaleLowerCase().includes(term.value)),
    )
    .sort((a, b) => b.g.updatedAt.localeCompare(a.g.updatedAt)),
);
const totalGuides = computed(() =>
  sections.value.reduce((n, s) => n + s.guides.length, 0),
);
function open(id: string, item?: string) {
  router.push({
    name: page.value,
    params: { collection: id, ...(item ? { item } : {}) },
  });
}
function home() {
  router.push({ name: page.value, params: { collection: "", item: "" } });
}
function back() {
  if (drawer.value) drawer.value = false;
  else if (editor.value || confirm.value) close();
  else if (guide.value) open(section.value!.id);
  else if (current.value) home();
  else if (page.value !== "codes") go("codes");
  else NativeApp.exitApp();
}
function key(e: KeyboardEvent) {
  if (
    (e.metaKey || e.ctrlKey) &&
    e.key.toLowerCase() === "k" &&
    search.value &&
    !editor.value &&
    !drawer.value &&
    !confirm.value
  ) {
    e.preventDefault();
    search.value.focus();
  }
}
function onHidden() {
  if (document.hidden) lock();
}
watch(() => route.fullPath, lock, { flush: "sync" });
function invalidate() {
  lock();
  editor.value = undefined;
  confirm.value = undefined;
}
document.addEventListener("visibilitychange", onHidden);
window.addEventListener("pagehide", lock);
window.addEventListener("vault-invalidated", invalidate);
onUnmounted(() => {
  document.removeEventListener("visibilitychange", onHidden);
  window.removeEventListener("pagehide", lock);
  window.removeEventListener("vault-invalidated", invalidate);
  lock();
});
onMounted(async () => {
  if (Capacitor.isNativePlatform())
    await NativeApp.addListener("appStateChange", ({ isActive }) => {
      if (!isActive) lock();
    });
  try {
    await initialize();
    ready.value = true;
    await router.isReady();
    await nextTick();
    if (route.params.collection && !current.value) home();
    else if (route.params.item && !guide.value && section.value)
      open(section.value.id);
  } catch {
    fatal.value =
      "No se pudo abrir IndexedDB. Comprueba el almacenamiento del navegador y vuelve a cargar.";
  }
  window.addEventListener("keydown", key);
  if (Capacitor.isNativePlatform())
    await NativeApp.addListener("backButton", back);
});
onUnmounted(() => window.removeEventListener("keydown", key));
type Editor =
  | { type: "collection"; draft: Collection }
  | { type: "guide"; draft: Guide }
  | { type: "link"; draft: LinkItem };
const editor = ref<Editor>(),
  existing = ref(false),
  revision = ref(0),
  saving = ref(false),
  error = ref("");
const confirm = ref<{
  title: string;
  text: string;
  action: string;
  edit: (db: Library) => void;
}>();
function close() {
  if (saving.value) return;
  editor.value = undefined;
  confirm.value = undefined;
  error.value = "";
}
function edit(value: Editor, exists = false) {
  revision.value = library.value.revision;
  editor.value = structuredClone(toRaw(value));
  existing.value = exists;
  error.value = "";
}
function editGroup(item?: Collection) {
  edit(
    { type: "collection", draft: item || collection(isLinks.value) },
    !!item,
  );
}
function editGuide(item?: Guide) {
  edit({ type: "guide", draft: item || newGuide() }, !!item);
}
function editLink(item?: LinkItem) {
  edit(
    {
      type: "link",
      draft: item || {
        id: uid(),
        title: "",
        url: "",
        note: "",
        showFavicon: true,
      },
    },
    !!item,
  );
}
function upsert<T extends { id: string }>(items: T[], item: T) {
  const i = items.findIndex((x) => x.id === item.id);
  if (i === -1) items.push(item);
  else items[i] = item;
}
async function apply(fn: (db: Library) => void, rev: number, msg: string) {
  if (saving.value) return;
  saving.value = true;
  try {
    await change(fn, rev);
    saving.value = false;
    close();
    notice(msg);
  } catch (e) {
    error.value =
      e instanceof Error && !("issues" in e)
        ? e.message
        : "Comprueba los campos obligatorios y el contenido de los bloques.";
    if (!editor.value && !confirm.value) notice(error.value);
  } finally {
    saving.value = false;
  }
}
function save() {
  const e = editor.value;
  if (!e) return;
  apply(
    (db) => {
      if (e.type === "collection") {
        const fields = { ...e.draft, updatedAt: now() };
        if (isLinks.value) {
          const original = db.lists.find((x) => x.id === fields.id);
          upsert(db.lists, { ...fields, links: original?.links || [] });
        } else {
          const original = db.sections.find((x) => x.id === fields.id);
          upsert(db.sections, { ...fields, guides: original?.guides || [] });
        }
      } else if (e.type === "guide") {
        const parent = db.sections.find((x) => x.id === section.value!.id)!;
        parent.updatedAt = now();
        upsert(parent.guides, { ...e.draft, updatedAt: now() });
      } else {
        const parent = db.lists.find((x) => x.id === list.value!.id)!;
        parent.updatedAt = now();
        upsert(parent.links, e.draft);
      }
    },
    revision.value,
    "Cambios guardados",
  );
}
function archive(k: "sections" | "lists", id: string, restore = false) {
  apply(
    (db) => {
      const item = db[k].find((x) => x.id === id)!;
      item.archivedAt = restore ? null : now();
      item.updatedAt = now();
    },
    library.value.revision,
    restore ? "Colección restaurada" : "Colección archivada",
  );
}
function ask(
  title: string,
  text: string,
  action: string,
  edit: (db: Library) => void,
) {
  revision.value = library.value.revision;
  error.value = "";
  confirm.value = { title, text, action, edit };
}
function removeList(item: List) {
  ask(
    "Eliminar lista",
    `Se eliminará «${item.name}» con sus ${item.links.length} enlaces.`,
    "Eliminar",
    (db) => {
      db.lists = db.lists.filter((x) => x.id !== item.id);
    },
  );
}
function removeLink(item: LinkItem) {
  ask("Eliminar enlace", `Se eliminará «${item.title}».`, "Eliminar", (db) => {
    const l = db.lists.find((x) => x.id === list.value!.id)!;
    l.links = l.links.filter((x) => x.id !== item.id);
    l.updatedAt = now();
  });
}
const editorTitle = computed(() =>
  editor.value?.type === "collection"
    ? (existing.value ? "Editar " : "Nueva ") +
      (isLinks.value ? "lista" : "sección")
    : (existing.value ? "Editar " : "") +
      (editor.value?.type === "guide"
        ? existing.value
          ? "guía"
          : "Nueva guía"
        : existing.value
          ? "enlace"
          : "Nuevo enlace"),
);
</script>
<template>
  <div class="shell" :class="{ linkworld: isLinks }">
    <aside class="sidebar"><NavMenu :active="page" @go="go" /></aside>
    <div class="workspace">
      <header class="top">
        <div class="crumb">
          <Home :size="15" /><span>Mi espacio</span
          ><ChevronRight :size="13" /><b>{{ labels[page] }}</b>
        </div>
        <div class="mobilebrand"><Layers3 />CodeVault</div>
        <button class="context" @click="drawer = true">
          <component :is="activeIcon" :size="16" />{{ labels[page]
          }}<ChevronDown :size="14" />
        </button>
      </header>
      <main>
        <div v-if="fatal" role="alert">{{ fatal }}</div>
        <div v-else-if="!ready">Abriendo biblioteca…</div>
        <VaultSpace
          v-else-if="
            page === 'vault' ||
            (isLinks &&
              list &&
              (vault?.protectedLists.includes(list.id) ||
                route.query.proteger === '1'))
          "
          :key="route.fullPath + generation"
          :list="isLinks ? list : undefined"
          @exit="home"
          @notice="notice"
        />
        <template v-else-if="page === 'codes' || isLinks">
          <template v-if="!current"
            ><div class="hero">
              <div class="herotext">
                <div class="eyebrow">
                  <span class="statusdot" /> BIBLIOTECA PERSONAL
                </div>
                <h1>
                  {{ isLinks ? "Organizador de" : "Biblioteca de" }}
                  <em>{{ isLinks ? "links" : "código" }}</em>
                </h1>
                <p>
                  {{
                    isLinks
                      ? "Tus enlaces y recursos, organizados por lista."
                      : "Tus snippets, comandos y guías en un solo lugar."
                  }}
                </p>
                <button class="primary" @click="editGroup()">
                  <Plus :size="17" />{{
                    isLinks ? "Nueva lista" : "Nueva sección"
                  }}
                </button>
              </div>
              <HeroArt />
            </div>
            <div class="search">
              <Search :size="18" /><input
                ref="search"
                v-model="query"
                :aria-label="isLinks ? 'Buscar listas' : 'Buscar en códigos'"
                :placeholder="
                  isLinks
                    ? 'Buscar listas…'
                    : 'Buscar secciones, guías o código…'
                "
              /><button
                v-if="query"
                aria-label="Limpiar búsqueda"
                @click="query = ''"
              >
                <X :size="16" /></button
              ><kbd v-else>Ctrl K</kbd>
            </div>
            <section>
              <div class="sectionhead">
                <h2>
                  <Grid2X2 />{{ isLinks ? "Mis listas" : "Mis secciones" }}
                  <small>{{ collections.length }}</small>
                </h2>
              </div>
              <div class="cardgrid">
                <CollectionCard
                  v-for="item in collections"
                  :key="item.id"
                  :item="item"
                  :secured="isLinks && vault?.protectedLists.includes(item.id)"
                  @protect="
                    router.push({
                      name: 'links',
                      params: { collection: item.id },
                      query: { proteger: '1' },
                    })
                  "
                  @open="open(item.id)"
                  @edit="editGroup(item)"
                  @archive="archive(isLinks ? 'lists' : 'sections', item.id)"
                  @remove="removeList(item as List)"
                />
              </div>
              <div v-if="!collections.length" class="empty">
                <FolderOpen />{{
                  term
                    ? "Sin coincidencias"
                    : isLinks
                      ? "Crea tu primera lista de links"
                      : "Crea tu primera sección"
                }}
              </div>
            </section></template
          >
          <template v-else
            ><button class="back" @click="guide ? open(current.id) : home()">
              <ArrowLeft :size="16" />{{ guide ? current.name : world }}
            </button>
            <div class="detailhead">
              <span class="tile" :data-color="current.color"
                ><component :is="symbols[current.icon]"
              /></span>
              <div>
                <h1>{{ guide?.title || current.name }}</h1>
                <p>{{ guide?.description }}</p>
              </div>
            </div>
            <button
              class="primary"
              @click="
                guide ? editGuide(guide) : isLinks ? editLink() : editGuide()
              "
            >
              <component :is="guide ? Pencil : Plus" :size="16" />{{
                guide ? "Editar guía" : isLinks ? "Nuevo enlace" : "Nueva guía"
              }}
            </button></template
          >
          <section v-if="!isLinks && !guide">
            <div class="sectionhead">
              <h2>
                <Clock3 />{{
                  current
                    ? "Guías"
                    : term
                      ? "Guías encontradas"
                      : "Guías recientes"
                }}
              </h2>
              <span class="muted meta"
                >{{ guideCount }}
                {{ guideCount === 1 ? "guía" : "guías" }}</span
              >
            </div>
            <div class="rows">
              <button
                v-for="{ g, owner } in guideRows"
                :key="g.id"
                class="guiderow"
                @click="open(owner.id, g.id)"
              >
                <span class="rowicon" :data-color="owner.color"
                  ><FileCode2 :size="21" /></span
                ><span class="rowbody"
                  ><strong>{{ g.title }}</strong
                  ><small
                    ><FolderClosed :size="12" />{{ owner.name }}<i />{{
                      g.blocks.length
                    }}
                    {{ g.blocks.length === 1 ? "bloque" : "bloques" }}</small
                  ></span
                ><span class="lang">{{ g.blocks[0].language }}</span
                ><ChevronRight :size="16" />
              </button>
            </div>
            <div v-if="!guideRows.length" class="empty">
              <FileCode2 />{{
                term
                  ? "Ninguna guía coincide con la búsqueda"
                  : "Aún no hay guías"
              }}
            </div>
          </section>
          <section v-if="guide">
            <CodeBlock v-for="b in guide.blocks" :key="b.id" :block="b" />
          </section>
          <section v-if="isLinks && list">
            <LinkCard
              v-for="l in list.links"
              :key="l.id"
              :link="l"
              @edit="editLink(l)"
              @remove="removeLink(l)"
              @notice="notice"
            />
            <div v-if="!list.links.length" class="empty">
              <Link2 />Aún no hay enlaces en esta lista
            </div>
          </section> </template
        ><ArchiveView
          v-else-if="page === 'archive'"
          @restore="(k, id) => archive(k, id, true)"
        /><SettingsView v-else @notice="notice" />
      </main>
    </div>
  </div>
  <Overlay v-if="drawer" drawer title="Mi espacio" @close="drawer = false"
    ><NavMenu :active="page" @go="go"
  /></Overlay>
  <Overlay v-if="editor" :title="editorTitle" @close="close"
    ><form @submit.prevent="save">
      <CollectionFields
        v-if="editor.type === 'collection'"
        :draft="editor.draft"
      /><GuideFields
        v-else-if="editor.type === 'guide'"
        :draft="editor.draft"
      /><LinkFields v-else :draft="editor.draft" />
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <footer>
        <button type="button" class="secondary" @click="close">Cancelar</button
        ><button class="primary" :disabled="saving">Guardar</button>
      </footer>
    </form></Overlay
  >
  <Overlay v-if="confirm" :title="confirm.title" @close="close"
    ><p>{{ confirm.text }}</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <footer>
      <button class="secondary" @click="close">Cancelar</button
      ><button
        class="primary"
        :disabled="saving"
        @click="apply(confirm.edit, revision, 'Biblioteca actualizada')"
      >
        {{ confirm.action }}
      </button>
    </footer></Overlay
  >
  <div v-if="message" role="status" class="toast">{{ message }}</div>
</template>
