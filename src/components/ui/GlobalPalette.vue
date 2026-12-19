<script setup lang="ts">
import { ref, computed, watch, nextTick } from "vue";
import {
  Search,
  Copy,
  CornerDownLeft,
  Star,
  Clock3,
  FileCode2,
  FolderClosed,
  Link2,
  X,
} from "lucide-vue-next";
import Overlay from "./Overlay.vue";
import { library, vault } from "../../data/storage";
import { usageMap, recordUsage } from "../../data/usage";
import { fuzzyScore, scoreGuide } from "../../utils/fuzzySearch";
import { applyVariables, extractVariables } from "../../utils/variables";
import { getSavedVar, saveVar } from "../../data/prefs";
import { copy } from "../../services/ui";
import type { Guide, LinkItem, Section } from "../../data/library";

const emit = defineEmits<{
  close: [];
  openGuide: [sectionId: string, guideId: string];
  openSection: [sectionId: string];
  openList: [listId: string];
  notice: [msg: string];
}>();

const query = ref("");
const inputRef = ref<HTMLInputElement>();
const activeIdx = ref(0);

// When Enter is pressed on a guide whose first block has variables, open mini var form first.
const varPrompt = ref<{
  guide: Guide;
  section: Section;
  vars: ReturnType<typeof extractVariables>;
  values: Record<string, string>;
}>();

type PaletteItem =
  | {
      kind: "guide";
      id: string;
      title: string;
      subtitle: string;
      score: number;
      section: Section;
      guide: Guide;
    }
  | {
      kind: "section";
      id: string;
      title: string;
      subtitle: string;
      score: number;
      section: Section;
    }
  | {
      kind: "link";
      id: string;
      title: string;
      subtitle: string;
      score: number;
      listId: string;
      link: LinkItem;
    };

const sections = computed(() =>
  library.value.sections.filter((s) => !s.archivedAt),
);
const protectedIds = computed(() => new Set(vault.value?.protectedLists || []));
// Protected lists are NEVER indexed!
const publicLists = computed(() =>
  library.value.lists.filter((l) => !l.archivedAt && !protectedIds.value.has(l.id)),
);

const allGuides = computed(() =>
  sections.value.flatMap((section) =>
    section.guides.map((guide) => ({ section, guide })),
  ),
);

const recentItems = computed<PaletteItem[]>(() => {
  return allGuides.value
    .filter(({ guide }) => !!usageMap.value[guide.id])
    .sort((a, b) =>
      (usageMap.value[b.guide.id]?.lastUsedAt || "").localeCompare(
        usageMap.value[a.guide.id]?.lastUsedAt || "",
      ),
    )
    .slice(0, 6)
    .map(({ section, guide }) => ({
      kind: "guide",
      id: guide.id,
      title: guide.title,
      subtitle: `${section.name} · usado ${usageMap.value[guide.id].count}x`,
      score: 100,
      section,
      guide,
    }));
});

const favoriteItems = computed<PaletteItem[]>(() => {
  const gs: PaletteItem[] = allGuides.value
    .filter(({ guide }) => guide.favorite)
    .map(({ section, guide }) => ({
      kind: "guide",
      id: guide.id,
      title: guide.title,
      subtitle: section.name,
      score: 90,
      section,
      guide,
    }));
  const ls: PaletteItem[] = publicLists.value.flatMap((l) =>
    l.links
      .filter((item) => item.favorite)
      .map((item) => ({
        kind: "link",
        id: item.id,
        title: item.title,
        subtitle: l.name,
        score: 80,
        listId: l.id,
        link: item,
      })),
  );
  return [...gs, ...ls].slice(0, 8);
});

const results = computed<PaletteItem[]>(() => {
  const q = query.value.trim();
  if (!q) {
    // Combine unique recent + favorites for keyboard navigation
    const map = new Map<string, PaletteItem>();
    for (const item of [...recentItems.value, ...favoriteItems.value]) {
      if (!map.has(item.id)) map.set(item.id, item);
    }
    return Array.from(map.values());
  }

  const out: PaletteItem[] = [];
  for (const s of sections.value) {
    const sc = fuzzyScore(s.name, q) * 1.8;
    if (sc > 0) {
      out.push({
        kind: "section",
        id: s.id,
        title: s.name,
        subtitle: `${s.guides.length} guías`,
        score: sc,
        section: s,
      });
    }
    for (const g of s.guides) {
      const gs = scoreGuide(g, s.name, q);
      if (gs > 0) {
        out.push({
          kind: "guide",
          id: g.id,
          title: g.title,
          subtitle: `${s.name} · ${g.blocks[0].language}`,
          score: gs,
          section: s,
          guide: g,
        });
      }
    }
  }
  for (const l of publicLists.value) {
    for (const item of l.links) {
      const sc = Math.max(
        fuzzyScore(item.title, q) * 2.4,
        fuzzyScore(item.url, q) * 1.2,
        fuzzyScore(item.note, q) * 1.0,
        ...(item.tags || []).map((t) => fuzzyScore(t, q) * 2.0),
      );
      if (sc > 0) {
        out.push({
          kind: "link",
          id: item.id,
          title: item.title,
          subtitle: l.name,
          score: sc,
          listId: l.id,
          link: item,
        });
      }
    }
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 20);
});

watch(results, () => {
  activeIdx.value = 0;
});

watch(varPrompt, (v) => {
  if (!v) nextTick(() => inputRef.value?.focus());
});

async function copyGuideFirstBlock(
  guide: Guide,
  section: Section,
  values?: Record<string, string>,
) {
  const first = guide.blocks[0];
  if (!first) return;
  const vars = extractVariables(first.code);
  if (vars.length && !values) {
    const initial: Record<string, string> = {};
    for (const v of vars) {
      const saved = getSavedVar(v.name);
      initial[v.name] =
        saved && (!v.options.length || v.options.includes(saved))
          ? saved
          : v.defaultValue || "";
    }
    varPrompt.value = { guide, section, vars, values: initial };
    return;
  }
  const finalCode = values ? applyVariables(first.code, values) : first.code;
  try {
    await copy(finalCode);
    await recordUsage(guide.id);
    emit("notice", `Copiado: ${guide.title}`);
    emit("close");
  } catch {
    emit("notice", "No se pudo copiar al portapapeles.");
  }
}

function submitVarPrompt() {
  const p = varPrompt.value;
  if (!p) return;
  for (const v of p.vars) {
    if (p.values[v.name]) saveVar(v.name, p.values[v.name]);
  }
  void copyGuideFirstBlock(p.guide, p.section, p.values);
}

async function activate(item: PaletteItem, shift = false) {
  if (item.kind === "guide") {
    if (shift) {
      emit("openGuide", item.section.id, item.guide.id);
      emit("close");
    } else {
      await copyGuideFirstBlock(item.guide, item.section);
    }
  } else if (item.kind === "section") {
    emit("openSection", item.section.id);
    emit("close");
  } else {
    try {
      await copy(item.link.url);
      emit("notice", `URL copiada: ${item.link.title}`);
    } catch {
      emit("openList", item.listId);
    }
    emit("close");
  }
}

function onKeydown(e: KeyboardEvent) {
  if (varPrompt.value) return;
  if (e.key === "ArrowDown") {
    e.preventDefault();
    if (results.value.length)
      activeIdx.value = (activeIdx.value + 1) % results.value.length;
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    if (results.value.length)
      activeIdx.value =
        (activeIdx.value - 1 + results.value.length) % results.value.length;
  } else if (e.key === "Enter") {
    const item = results.value[activeIdx.value];
    if (item) {
      e.preventDefault();
      void activate(item, e.shiftKey);
    }
  }
}
</script>
<template>
  <Overlay title="Paleta de comandos" @close="emit('close')">
    <div v-if="varPrompt" class="palette-vars">
      <h3>{{ varPrompt.guide.title }}</h3>
      <p class="muted" style="font-size: 13px; margin: 4px 0 12px">
        Completa las variables para copiar el primer bloque.
      </p>
      <form @submit.prevent="submitVarPrompt">
        <label v-for="v in varPrompt.vars" :key="v.name">
          {{ v.name }}
          <select v-if="v.options.length" v-model="varPrompt.values[v.name]">
            <option v-for="opt in v.options" :key="opt" :value="opt">
              {{ opt }}
            </option>
          </select>
          <input
            v-else
            v-model="varPrompt.values[v.name]"
            :placeholder="v.defaultValue || v.name"
            autofocus
          />
        </label>
        <footer>
          <button
            type="button"
            class="secondary"
            @click="varPrompt = undefined"
          >
            Volver
          </button>
          <button class="primary"><Copy :size="15" />Copiar</button>
        </footer>
      </form>
    </div>

    <div v-else class="palette" @keydown="onKeydown">
      <div class="search palette-search">
        <Search :size="17" />
        <input
          ref="inputRef"
          v-model="query"
          autofocus
          aria-label="Buscar en la paleta global"
          placeholder="Buscar guías, código, etiquetas o links públicos…"
        />
        <button
          v-if="query"
          type="button"
          aria-label="Limpiar"
          @click="query = ''"
        >
          <X :size="15" />
        </button>
      </div>

      <p class="palette-hint">
        <kbd>Enter</kbd> copiar bloque · <kbd>Mayús+Enter</kbd> abrir guía
      </p>

      <div v-if="!query.trim()" class="palette-empty-sections">
        <template v-if="recentItems.length">
          <div class="palette-group-label">
            <Clock3 :size="13" />Usados recientemente
          </div>
          <button
            v-for="item in recentItems"
            :key="'r-' + item.id"
            type="button"
            class="palette-item"
            :class="{ active: results[activeIdx]?.id === item.id }"
            @click="activate(item, $event.shiftKey)"
          >
            <FileCode2 :size="16" />
            <span class="pi-body">
              <strong>{{ item.title }}</strong>
              <small>{{ item.subtitle }}</small>
            </span>
            <CornerDownLeft :size="14" class="pi-icon" />
          </button>
        </template>

        <template v-if="favoriteItems.length">
          <div class="palette-group-label">
            <Star :size="13" />Favoritos
          </div>
          <button
            v-for="item in favoriteItems"
            :key="'f-' + item.id"
            type="button"
            class="palette-item"
            :class="{ active: results[activeIdx]?.id === item.id }"
            @click="activate(item, $event.shiftKey)"
          >
            <component
              :is="item.kind === 'link' ? Link2 : FileCode2"
              :size="16"
            />
            <span class="pi-body">
              <strong>{{ item.title }}</strong>
              <small>{{ item.subtitle }}</small>
            </span>
          </button>
        </template>

        <p v-if="!recentItems.length && !favoriteItems.length" class="empty">
          Empieza a escribir para buscar en toda tu biblioteca pública.
        </p>
      </div>

      <div v-else class="palette-results">
        <button
          v-for="(item, idx) in results"
          :key="item.kind + '-' + item.id"
          type="button"
          class="palette-item"
          :class="{ active: idx === activeIdx }"
          @mouseenter="activeIdx = idx"
          @click="activate(item, $event.shiftKey)"
        >
          <component
            :is="
              item.kind === 'section'
                ? FolderClosed
                : item.kind === 'link'
                  ? Link2
                  : FileCode2
            "
            :size="16"
          />
          <span class="pi-body">
            <strong>{{ item.title }}</strong>
            <small>{{ item.subtitle }}</small>
          </span>
          <span class="pi-kind">{{
            item.kind === "guide"
              ? "copiar"
              : item.kind === "section"
                ? "sección"
                : "url"
          }}</span>
        </button>
        <p v-if="!results.length" class="empty">Sin coincidencias.</p>
      </div>
    </div>
  </Overlay>
</template>
<style scoped>
.palette-search {
  margin-top: 0;
}
.palette-hint {
  font-size: 11px;
  color: var(--sub);
  margin: 8px 0 12px;
}
.palette-group-label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-family: var(--mono);
  color: var(--sub);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  margin: 12px 0 6px;
}
.palette-results,
.palette-empty-sections {
  max-height: 55dvh;
  overflow-y: auto;
  display: grid;
  gap: 4px;
}
.palette-item {
  width: 100%;
  justify-content: flex-start;
  text-align: left;
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: transparent;
  gap: 10px;
}
.palette-item:hover,
.palette-item.active {
  background: #1a2623;
  border-color: #2d473e;
}
.pi-body {
  flex: 1;
  min-width: 0;
  display: grid;
}
.pi-body strong {
  font-size: 14px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pi-body small {
  font-size: 11px;
  color: var(--sub);
}
.pi-kind {
  font-size: 10px;
  font-family: var(--mono);
  color: var(--sub);
  border: 1px solid var(--line);
  border-radius: 4px;
  padding: 2px 6px;
}
.pi-icon {
  color: var(--sub);
}
</style>
