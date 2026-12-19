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
  Brain,
  ChevronDown,
  ChevronRight,
  Clock3,
  CopyPlus,
  Download,
  FileCode2,
  FolderClosed,
  FolderInput,
  FolderOpen,
  Grid2X2,
  History,
  Home,
  Layers3,
  Link2,
  Package,
  Plus,
  Search,
  Settings2,
  Pencil,
  Star,
  X,
} from "lucide-vue-next";
import NavMenu from "./components/layout/NavMenu.vue";
import HeroArt from "./components/layout/HeroArt.vue";
import Overlay from "./components/ui/Overlay.vue";
import GlobalPalette from "./components/ui/GlobalPalette.vue";
import MarkdownText from "./components/ui/MarkdownText.vue";
import CollectionFields from "./components/ui/CollectionFields.vue";
import CollectionCard from "./components/ui/CollectionCard.vue";
import GuideFields from "./features/codes/GuideFields.vue";
import CodeBlock from "./features/codes/CodeBlock.vue";
import LinkFields from "./features/links/LinkFields.vue";
import LinkCard from "./features/links/LinkCard.vue";
import ArchiveView from "./features/archive/ArchiveView.vue";
import SettingsView from "./features/settings/SettingsView.vue";
import VaultSpace from "./features/vault/VaultSpace.vue";
import StudyView from "./features/study/StudyView.vue";
import StarterPacksModal from "./features/study/StarterPacksModal.vue";
import { lock, generation } from "./features/vault/session";
import { vault, library, initialize, change } from "./data/storage";
import { loadUsage, usageMap } from "./data/usage";
import {
  collection,
  newGuide,
  uid,
  now,
  matches,
  type Collection,
  type List,
  type Guide,
  type GuideHistoryEntry,
  type LinkItem,
  type Library,
} from "./data/library";
import { exportGuideMarkdown } from "./utils/markdownExport";
import { symbols } from "./services/ui";

const router = useRouter(),
  route = useRoute();
const page = computed(() => String(route.name || "codes"));
const isLinks = computed(() => page.value === "links");
const world = computed(() => (isLinks.value ? "Links" : "Códigos"));
const labels: Record<string, string> = {
  codes: "Códigos",
  links: "Links",
  study: "Estudio",
  vault: "Bóveda de Contraseñas",
  archive: "Archivados",
  settings: "Respaldo y ajustes",
};
const navIcons = {
  codes: Braces,
  links: Link2,
  study: Brain,
  vault: LockKeyhole,
  archive: Archive,
  settings: Settings2,
};
const activeIcon = computed(
  () => navIcons[page.value as keyof typeof navIcons] || Braces,
);

const drawer = ref(false),
  paletteOpen = ref(false),
  showPacks = ref(false),
  showHistory = ref(false),
  showMove = ref(false),
  moveTargetId = ref(""),
  restoreCandidate = ref<GuideHistoryEntry>(),
  activeTag = ref(""),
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
    activeTag.value = "";
    showHistory.value = false;
    showMove.value = false;
    restoreCandidate.value = undefined;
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

const allGuideTags = computed(() => {
  const set = new Set<string>();
  const scope = section.value ? [section.value] : sections.value;
  for (const s of scope) {
    for (const g of s.guides) {
      for (const t of g.tags || []) set.add(t);
    }
  }
  return Array.from(set).sort();
});

const allLinkTags = computed(() => {
  const set = new Set<string>();
  for (const l of list.value?.links || []) {
    for (const t of l.tags || []) set.add(t);
  }
  return Array.from(set).sort();
});

const favoriteGuides = computed(() =>
  sections.value.flatMap((owner) =>
    owner.guides.filter((g) => g.favorite).map((g) => ({ owner, g })),
  ),
);

const favoriteLinks = computed(() =>
  lists.value.flatMap((owner) =>
    owner.links.filter((l) => l.favorite).map((l) => ({ owner, l })),
  ),
);

const recentlyUsedGuides = computed(() =>
  sections.value
    .flatMap((owner) => owner.guides.map((g) => ({ owner, g })))
    .filter(({ g }) => !!usageMap.value[g.id])
    .sort((a, b) =>
      (usageMap.value[b.g.id]?.lastUsedAt || "").localeCompare(
        usageMap.value[a.g.id]?.lastUsedAt || "",
      ),
    )
    .slice(0, 5),
);

const guideRows = computed(() =>
  sections.value
    .flatMap((owner) => owner.guides.map((g) => ({ owner, g })))
    .filter(
      ({ owner, g }) =>
        (!current.value || current.value.id === owner.id) &&
        (!activeTag.value || g.tags?.includes(activeTag.value)) &&
        (!term.value ||
          matches(g, term.value) ||
          owner.name.toLocaleLowerCase().includes(term.value)),
    )
    .sort((a, b) => b.g.updatedAt.localeCompare(a.g.updatedAt)),
);

const visibleLinks = computed(() => {
  if (!list.value) return [];
  return [...list.value.links]
    .filter((l) => !activeTag.value || l.tags?.includes(activeTag.value))
    .sort((a, b) => Number(b.favorite) - Number(a.favorite));
});

const totalGuides = computed(() =>
  sections.value.reduce((n, s) => n + s.guides.length, 0),
);

function open(id: string, item?: string) {
  router.push({
    name: page.value,
    params: { collection: id, ...(item ? { item } : {}) },
  });
}
function openGuideDirect(sectionId: string, guideId: string) {
  router.push({
    name: "codes",
    params: { collection: sectionId, item: guideId },
  });
}
function openSectionDirect(sectionId: string) {
  router.push({ name: "codes", params: { collection: sectionId } });
}
function openListDirect(listId: string) {
  router.push({ name: "links", params: { collection: listId } });
}
function home() {
  router.push({ name: page.value, params: { collection: "", item: "" } });
}
function back() {
  if (paletteOpen.value) paletteOpen.value = false;
  else if (drawer.value) drawer.value = false;
  else if (showHistory.value || showMove.value || restoreCandidate.value) {
    showHistory.value = false;
    showMove.value = false;
    restoreCandidate.value = undefined;
  } else if (editor.value || confirm.value) close();
  else if (guide.value) open(section.value!.id);
  else if (current.value) home();
  else if (page.value !== "codes") go("codes");
  else NativeApp.exitApp();
}
function key(e: KeyboardEvent) {
  if (
    (e.metaKey || e.ctrlKey) &&
    e.key.toLowerCase() === "k" &&
    !editor.value &&
    !drawer.value &&
    !confirm.value &&
    !showHistory.value &&
    !showMove.value
  ) {
    e.preventDefault();
    paletteOpen.value = !paletteOpen.value;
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
    await Promise.all([initialize(), loadUsage()]);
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
        tags: [],
        favorite: false,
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

function guideContentChanged(prev: Guide, next: Guide): boolean {
  return (
    prev.title !== next.title ||
    prev.description !== next.description ||
    JSON.stringify(prev.blocks) !== JSON.stringify(next.blocks)
  );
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
        const original = parent.guides.find((x) => x.id === e.draft.id);
        let history = [...(original?.history || [])];
        if (original && guideContentChanged(original, e.draft)) {
          history = [
            {
              at: now(),
              title: original.title,
              description: original.description,
              blocks: structuredClone(toRaw(original.blocks)),
            },
            ...history,
          ].slice(0, 10);
        }
        parent.updatedAt = now();
        upsert(parent.guides, { ...e.draft, history, updatedAt: now() });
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

function toggleGuideFavorite(ownerId: string, g: Guide) {
  apply(
    (db) => {
      const parent = db.sections.find((x) => x.id === ownerId)!;
      const item = parent.guides.find((x) => x.id === g.id)!;
      item.favorite = !item.favorite;
    },
    library.value.revision,
    g.favorite ? "Quitado de favoritos" : "Añadido a favoritos",
  );
}

function toggleLinkFavorite(l: LinkItem) {
  apply(
    (db) => {
      const parent = db.lists.find((x) => x.id === list.value!.id)!;
      const item = parent.links.find((x) => x.id === l.id)!;
      item.favorite = !item.favorite;
    },
    library.value.revision,
    l.favorite ? "Quitado de favoritos" : "Añadido a favoritos",
  );
}

function duplicateGuide() {
  if (!guide.value || !section.value) return;
  const src = toRaw(guide.value);
  const copyId = uid();
  apply(
    (db) => {
      const parent = db.sections.find((x) => x.id === section.value!.id)!;
      parent.guides.push({
        id: copyId,
        title: src.title + " (copia)",
        description: src.description,
        tags: [...(src.tags || [])],
        favorite: false,
        history: [],
        updatedAt: now(),
        blocks: src.blocks.map((b) => ({ ...toRaw(b), id: uid() })),
      });
      parent.updatedAt = now();
    },
    library.value.revision,
    "Guía duplicada",
  );
}

function openMoveModal() {
  if (!section.value) return;
  const other = sections.value.find((s) => s.id !== section.value!.id);
  moveTargetId.value = other?.id || "";
  showMove.value = true;
}

async function moveGuide() {
  if (!guide.value || !section.value || !moveTargetId.value) return;
  const srcSecId = section.value.id;
  const dstSecId = moveTargetId.value;
  const gId = guide.value.id;
  try {
    await change((db) => {
      const src = db.sections.find((x) => x.id === srcSecId)!;
      const dst = db.sections.find((x) => x.id === dstSecId)!;
      const idx = src.guides.findIndex((x) => x.id === gId);
      if (idx === -1) return;
      const [item] = src.guides.splice(idx, 1);
      item.updatedAt = now();
      dst.guides.push(item);
      src.updatedAt = now();
      dst.updatedAt = now();
    }, library.value.revision);
    showMove.value = false;
    notice("Guía movida");
    await router.replace({
      name: "codes",
      params: { collection: dstSecId, item: gId },
    });
  } catch (e) {
    notice(e instanceof Error ? e.message : "No se pudo mover la guía.");
  }
}

async function restoreVersion() {
  const ver = restoreCandidate.value;
  if (!ver || !guide.value || !section.value) return;
  const secId = section.value.id;
  const gId = guide.value.id;
  try {
    await change((db) => {
      const parent = db.sections.find((x) => x.id === secId)!;
      const item = parent.guides.find((x) => x.id === gId)!;
      const currentSnap: GuideHistoryEntry = {
        at: now(),
        title: item.title,
        description: item.description,
        blocks: structuredClone(toRaw(item.blocks)),
      };
      item.title = ver.title;
      item.description = ver.description;
      item.blocks = ver.blocks.map((b) => ({ ...toRaw(b), id: uid() }));
      item.history = [currentSnap, ...(item.history || [])].slice(0, 10);
      item.updatedAt = now();
      parent.updatedAt = now();
    }, library.value.revision);
    restoreCandidate.value = undefined;
    showHistory.value = false;
    notice("Versión restaurada");
  } catch (e) {
    notice(e instanceof Error ? e.message : "No se pudo restaurar.");
  }
}

async function doExportMarkdown() {
  if (!guide.value) return;
  try {
    await exportGuideMarkdown(guide.value);
    notice("Markdown exportado");
  } catch {
    notice("No se pudo exportar Markdown.");
  }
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
function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleString("es");
  } catch {
    return iso;
  }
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
          <Home :size="15" /><span>Mi espacio</span>
          <ChevronRight :size="13" /><b>{{ labels[page] }}</b>
        </div>
        <div class="mobilebrand"><Layers3 />CodeVault</div>
        <div class="top-actions">
          <button
            type="button"
            class="iconbtn"
            aria-label="Abrir búsqueda rápida"
            @click="paletteOpen = true"
          >
            <Search :size="16" />
          </button>
          <button class="context" @click="drawer = true">
            <component :is="activeIcon" :size="16" />{{ labels[page] }}
            <ChevronDown :size="14" />
          </button>
        </div>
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
        <StudyView v-else-if="page === 'study'" />
        <template v-else-if="page === 'codes' || isLinks">
          <template v-if="!current">
            <div class="hero">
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
              <Search :size="18" />
              <input
                ref="search"
                v-model="query"
                :aria-label="isLinks ? 'Buscar listas' : 'Buscar en códigos'"
                :placeholder="
                  isLinks
                    ? 'Buscar listas…'
                    : 'Buscar secciones, guías o código…'
                "
              />
              <button
                v-if="query"
                aria-label="Limpiar búsqueda"
                @click="query = ''"
              >
                <X :size="16" />
              </button>
              <kbd v-else @click="paletteOpen = true" style="cursor: pointer"
                >Ctrl K</kbd
              >
            </div>

            <!-- Favorites pinned view (Fase 4.3) -->
            <section v-if="!isLinks && !term && favoriteGuides.length">
              <div class="sectionhead">
                <h2><Star :size="18" />Favoritos</h2>
              </div>
              <div class="rows">
                <a
                  v-for="{ g, owner } in favoriteGuides"
                  :key="'fav-' + g.id"
                  class="guiderow"
                  :href="'#/codigos/' + owner.id + '/' + g.id"
                  @click.prevent="open(owner.id, g.id)"
                >
                  <span class="rowicon" :data-color="owner.color">
                    <Star :size="18" fill="#edc77f" color="#edc77f" />
                  </span>
                  <span class="rowbody">
                    <strong>{{ g.title }}</strong>
                    <small>
                      <FolderClosed :size="12" />{{ owner.name }}
                    </small>
                  </span>
                  <span class="lang">{{ g.blocks[0].language }}</span>
                  <ChevronRight :size="16" />
                </a>
              </div>
            </section>

            <!-- Favorite links pinned view -->
            <section v-if="isLinks && !term && favoriteLinks.length">
              <div class="sectionhead">
                <h2><Star :size="18" />Favoritos</h2>
              </div>
              <div class="rows">
                <a
                  v-for="{ l, owner } in favoriteLinks"
                  :key="'fav-link-' + l.id"
                  class="guiderow"
                  :href="'#/links/' + owner.id"
                  @click.prevent="open(owner.id)"
                >
                  <span class="rowicon" :data-color="owner.color">
                    <Star :size="18" fill="#edc77f" color="#edc77f" />
                  </span>
                  <span class="rowbody">
                    <strong>{{ l.title }}</strong>
                    <small>
                      <FolderClosed :size="12" />{{ owner.name }}
                    </small>
                  </span>
                  <ChevronRight :size="16" />
                </a>
              </div>
            </section>

            <!-- Recently used from usage:v1 (Fase 4.3) -->
            <section v-if="!isLinks && !term && recentlyUsedGuides.length">
              <div class="sectionhead">
                <h2><Clock3 :size="18" />Usados recientemente</h2>
              </div>
              <div class="rows">
                <a
                  v-for="{ g, owner } in recentlyUsedGuides"
                  :key="'rec-' + g.id"
                  class="guiderow"
                  :href="'#/codigos/' + owner.id + '/' + g.id"
                  @click.prevent="open(owner.id, g.id)"
                >
                  <span class="rowicon" :data-color="owner.color">
                    <FileCode2 :size="20" />
                  </span>
                  <span class="rowbody">
                    <strong>{{ g.title }}</strong>
                    <small>
                      <FolderClosed :size="12" />{{ owner.name }}
                      <i />{{ usageMap[g.id]?.count }}x
                    </small>
                  </span>
                  <span class="lang">{{ g.blocks[0].language }}</span>
                  <ChevronRight :size="16" />
                </a>
              </div>
            </section>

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
              <div v-if="!collections.length" class="empty empty-col">
                <FolderOpen />
                <span>{{
                  term
                    ? "Sin coincidencias"
                    : isLinks
                      ? "Crea tu primera lista de links"
                      : "Crea tu primera sección"
                }}</span>
                <button
                  v-if="!term && !isLinks"
                  type="button"
                  class="secondary"
                  @click="showPacks = true"
                >
                  <Package :size="15" />Importar paquetes de inicio
                </button>
              </div>
            </section>
          </template>

          <template v-else>
            <button class="back" @click="guide ? open(current.id) : home()">
              <ArrowLeft :size="16" />{{ guide ? current.name : world }}
            </button>
            <div class="detailhead">
              <span class="tile" :data-color="current.color">
                <component :is="symbols[current.icon]" />
              </span>
              <div style="flex: 1; min-width: 0">
                <h1>{{ guide?.title || current.name }}</h1>
                <MarkdownText
                  v-if="guide?.description"
                  :text="guide.description"
                  style="margin-top: 6px"
                />
                <div v-if="guide?.tags?.length" class="guide-tags">
                  <span v-for="t in guide.tags" :key="t" class="tag-pill"
                    >#{{ t }}</span
                  >
                </div>
              </div>
            </div>
            <div class="row guide-toolbar">
              <button
                class="primary"
                @click="
                  guide ? editGuide(guide) : isLinks ? editLink() : editGuide()
                "
              >
                <component :is="guide ? Pencil : Plus" :size="16" />{{
                  guide ? "Editar guía" : isLinks ? "Nuevo enlace" : "Nueva guía"
                }}
              </button>
              <template v-if="guide && section">
                <button
                  type="button"
                  class="secondary"
                  :aria-label="
                    guide.favorite ? 'Quitar de favoritos' : 'Añadir a favoritos'
                  "
                  @click="toggleGuideFavorite(section.id, guide)"
                >
                  <Star
                    :size="15"
                    :fill="guide.favorite ? '#edc77f' : 'none'"
                    :color="guide.favorite ? '#edc77f' : 'currentColor'"
                  />
                  {{ guide.favorite ? "Favorita" : "Favorito" }}
                </button>
                <button
                  type="button"
                  class="secondary"
                  @click="duplicateGuide"
                >
                  <CopyPlus :size="15" />Duplicar
                </button>
                <button
                  v-if="sections.length > 1"
                  type="button"
                  class="secondary"
                  @click="openMoveModal"
                >
                  <FolderInput :size="15" />Mover
                </button>
                <button
                  type="button"
                  class="secondary"
                  @click="showHistory = true"
                >
                  <History :size="15" />Historial ({{
                    guide.history?.length || 0
                  }})
                </button>
                <button
                  type="button"
                  class="secondary"
                  @click="doExportMarkdown"
                >
                  <Download :size="15" />Markdown
                </button>
              </template>
            </div>
          </template>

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

            <!-- Tag filter chips (Fase 4.3) -->
            <div v-if="allGuideTags.length" class="tag-filter-bar">
              <button
                type="button"
                class="tag-filter-chip"
                :class="{ active: !activeTag }"
                @click="activeTag = ''"
              >
                Todas
              </button>
              <button
                v-for="t in allGuideTags"
                :key="t"
                type="button"
                class="tag-filter-chip"
                :class="{ active: activeTag === t }"
                @click="activeTag = activeTag === t ? '' : t"
              >
                #{{ t }}
              </button>
            </div>

            <div class="rows">
              <button
                v-for="{ g, owner } in guideRows"
                :key="g.id"
                class="guiderow"
                @click="open(owner.id, g.id)"
              >
                <span class="rowicon" :data-color="owner.color">
                  <FileCode2 :size="21" />
                </span>
                <span class="rowbody">
                  <strong>
                    <Star
                      v-if="g.favorite"
                      :size="13"
                      fill="#edc77f"
                      color="#edc77f"
                      style="display: inline; margin-right: 4px"
                    />{{ g.title }}
                  </strong>
                  <small>
                    <FolderClosed :size="12" />{{ owner.name }}<i />{{
                      g.blocks.length
                    }}
                    {{ g.blocks.length === 1 ? "bloque" : "bloques" }}
                    <template v-if="g.tags?.length">
                      <i />{{ g.tags.map((t) => "#" + t).join(" ") }}
                    </template>
                  </small>
                </span>
                <span class="lang">{{ g.blocks[0].language }}</span>
                <ChevronRight :size="16" />
              </button>
            </div>
            <div v-if="!guideRows.length" class="empty">
              <FileCode2 />{{
                term || activeTag
                  ? "Ninguna guía coincide con el filtro"
                  : "Aún no hay guías"
              }}
            </div>
          </section>

          <section v-if="guide">
            <CodeBlock
              v-for="b in guide.blocks"
              :key="b.id"
              :block="b"
              :guide-id="guide.id"
            />
          </section>

          <section v-if="isLinks && list">
            <div v-if="allLinkTags.length" class="tag-filter-bar">
              <button
                type="button"
                class="tag-filter-chip"
                :class="{ active: !activeTag }"
                @click="activeTag = ''"
              >
                Todas
              </button>
              <button
                v-for="t in allLinkTags"
                :key="t"
                type="button"
                class="tag-filter-chip"
                :class="{ active: activeTag === t }"
                @click="activeTag = activeTag === t ? '' : t"
              >
                #{{ t }}
              </button>
            </div>
            <LinkCard
              v-for="l in visibleLinks"
              :key="l.id"
              :link="l"
              @edit="editLink(l)"
              @remove="removeLink(l)"
              @toggle-favorite="toggleLinkFavorite(l)"
              @notice="notice"
            />
            <div v-if="!visibleLinks.length" class="empty">
              <Link2 />Aún no hay enlaces en esta lista
            </div>
          </section>
        </template>
        <ArchiveView
          v-else-if="page === 'archive'"
          @restore="(k, id) => archive(k, id, true)"
        />
        <SettingsView v-else @notice="notice" />
      </main>
    </div>
  </div>

  <Overlay v-if="drawer" drawer title="Mi espacio" @close="drawer = false">
    <NavMenu :active="page" @go="go" />
  </Overlay>

  <GlobalPalette
    v-if="paletteOpen"
    @close="paletteOpen = false"
    @open-guide="openGuideDirect"
    @open-section="openSectionDirect"
    @open-list="openListDirect"
    @notice="notice"
  />

  <StarterPacksModal
    v-if="showPacks"
    @close="showPacks = false"
    @notice="notice"
  />

  <Overlay
    v-if="showMove && guide && section"
    title="Mover guía a otra sección"
    @close="showMove = false"
  >
    <form @submit.prevent="moveGuide">
      <label
        >Sección destino
        <select v-model="moveTargetId" required>
          <option
            v-for="s in sections.filter((x) => x.id !== section?.id)"
            :key="s.id"
            :value="s.id"
          >
            {{ s.name }}
          </option>
        </select>
      </label>
      <footer>
        <button type="button" class="secondary" @click="showMove = false">
          Cancelar
        </button>
        <button class="primary">Mover guía</button>
      </footer>
    </form>
  </Overlay>

  <Overlay
    v-if="showHistory && guide"
    title="Historial de versiones"
    @close="showHistory = false"
  >
    <p v-if="!guide.history?.length" class="muted">
      Aún no hay versiones anteriores guardadas. Se guarda una versión
      automáticamente al editar el contenido.
    </p>
    <div v-else class="history-entries">
      <article
        v-for="(ver, idx) in guide.history"
        :key="idx"
        class="history-item"
      >
        <div>
          <strong>{{ ver.title }}</strong>
          <small class="muted" style="display: block"
            >{{ formatDate(ver.at) }} · {{ ver.blocks.length }}
            {{ ver.blocks.length === 1 ? "bloque" : "bloques" }}</small
          >
        </div>
        <button
          type="button"
          class="secondary"
          @click="restoreCandidate = ver"
        >
          Restaurar
        </button>
      </article>
    </div>
    <footer>
      <button class="secondary" @click="showHistory = false">Cerrar</button>
    </footer>
  </Overlay>

  <Overlay
    v-if="restoreCandidate"
    title="Confirmar restauración"
    @close="restoreCandidate = undefined"
  >
    <p>
      ¿Restaurar la versión «{{ restoreCandidate.title }}» del
      {{ formatDate(restoreCandidate.at) }}? La versión actual quedará guardada
      en el historial.
    </p>
    <footer>
      <button class="secondary" @click="restoreCandidate = undefined">
        Cancelar
      </button>
      <button class="primary" @click="restoreVersion">Restaurar</button>
    </footer>
  </Overlay>

  <Overlay v-if="editor" :title="editorTitle" @close="close">
    <form @submit.prevent="save">
      <CollectionFields
        v-if="editor.type === 'collection'"
        :draft="editor.draft"
      />
      <GuideFields v-else-if="editor.type === 'guide'" :draft="editor.draft" />
      <LinkFields v-else :draft="editor.draft" />
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <footer>
        <button type="button" class="secondary" @click="close">Cancelar</button>
        <button class="primary" :disabled="saving">Guardar</button>
      </footer>
    </form>
  </Overlay>

  <Overlay v-if="confirm" :title="confirm.title" @close="close">
    <p>{{ confirm.text }}</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <footer>
      <button class="secondary" @click="close">Cancelar</button>
      <button
        class="primary"
        :disabled="saving"
        @click="apply(confirm.edit, revision, 'Biblioteca actualizada')"
      >
        {{ confirm.action }}
      </button>
    </footer>
  </Overlay>

  <div v-if="message" role="status" class="toast">{{ message }}</div>
</template>
<style scoped>
.top-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.guide-toolbar {
  margin-top: 8px;
}
.guide-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}
.tag-pill {
  font-size: 11px;
  font-family: var(--mono);
  color: var(--accent);
  background: #152720;
  border: 1px solid #284438;
  border-radius: 99px;
  padding: 2px 8px;
}
.tag-filter-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 12px;
}
.tag-filter-chip {
  font-size: 12px;
  font-family: var(--mono);
  padding: 4px 10px;
  border-radius: 99px;
  border: 1px solid var(--line);
  background: #13161c;
  color: var(--sub);
}
.tag-filter-chip.active {
  border-color: var(--accent);
  color: var(--accent);
  background: #152720;
}
.empty-col {
  flex-direction: column;
}
.history-entries {
  display: grid;
  gap: 8px;
  max-height: 55dvh;
  overflow-y: auto;
}
.history-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid var(--line);
  background: #0e1115;
}
</style>
