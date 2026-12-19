<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { Brain, Check, Eye, RotateCcw } from "lucide-vue-next";
import { library } from "../../data/storage";
import {
  isDue,
  loadStudy,
  rateStudyCard,
  resetStudyProgress,
  studyMap,
} from "../../data/study";
import CodeBlock from "../codes/CodeBlock.vue";
import MarkdownText from "../../components/ui/MarkdownText.vue";

const filterSection = ref("");
const filterTag = ref("");
const onlyDue = ref(true);
const revealed = ref(false);
const cardIdx = ref(0);

onMounted(() => void loadStudy());

const sections = computed(() =>
  library.value.sections.filter((s) => !s.archivedAt),
);

const allTags = computed(() => {
  const set = new Set<string>();
  for (const s of sections.value) {
    for (const g of s.guides) {
      for (const t of g.tags || []) set.add(t);
    }
  }
  return Array.from(set).sort();
});

const deck = computed(() => {
  return sections.value
    .filter((s) => !filterSection.value || s.id === filterSection.value)
    .flatMap((section) =>
      section.guides
        .filter((g) => !filterTag.value || g.tags?.includes(filterTag.value))
        .filter((g) => !onlyDue.value || isDue(g.id))
        .map((guide) => ({ section, guide })),
    );
});

const current = computed(() => deck.value[cardIdx.value] || deck.value[0]);

async function answer(knewIt: boolean) {
  if (!current.value) return;
  await rateStudyCard(current.value.guide.id, knewIt);
  revealed.value = false;
  if (!onlyDue.value) {
    cardIdx.value = (cardIdx.value + 1) % Math.max(1, deck.value.length);
  } else {
    cardIdx.value = 0;
  }
}

async function resetProgress() {
  await resetStudyProgress();
  cardIdx.value = 0;
  revealed.value = false;
}
</script>
<template>
  <div class="study-view">
    <h1>Modo estudio</h1>
    <p class="intro">
      Repasa tus comandos con tarjetas y repetición espaciada (cajas de Leitner).
    </p>

    <div class="study-filters">
      <label
        >Sección
        <select v-model="filterSection" @change="cardIdx = 0; revealed = false">
          <option value="">Todas las secciones</option>
          <option v-for="s in sections" :key="s.id" :value="s.id">
            {{ s.name }}
          </option>
        </select>
      </label>
      <label
        >Etiqueta
        <select v-model="filterTag" @change="cardIdx = 0; revealed = false">
          <option value="">Todas</option>
          <option v-for="t in allTags" :key="t" :value="t">#{{ t }}</option>
        </select>
      </label>
      <label class="checkbox due-toggle">
        <input type="checkbox" v-model="onlyDue" @change="cardIdx = 0; revealed = false" />
        Solo pendientes
      </label>
    </div>

    <div v-if="!current" class="empty study-empty">
      <Brain :size="24" />
      <span>{{
        onlyDue
          ? "¡Al día! No tienes tarjetas pendientes de repaso."
          : "No hay guías para repasar con este filtro."
      }}</span>
      <button v-if="onlyDue" class="secondary" @click="onlyDue = false">
        Ver todas
      </button>
    </div>

    <article v-else class="settings study-card">
      <div class="study-meta">
        <span class="lang">{{ current.section.name }}</span>
        <span class="meta">
          Caja {{ studyMap[current.guide.id]?.box ?? 1 }}/5 · {{ deck.length }}
          {{ deck.length === 1 ? "tarjeta" : "tarjetas" }}
        </span>
      </div>
      <h2>{{ current.guide.title }}</h2>
      <MarkdownText v-if="current.guide.description" :text="current.guide.description" />

      <div v-if="revealed" class="study-answer">
        <CodeBlock
          v-for="b in current.guide.blocks"
          :key="b.id"
          :block="b"
          :guide-id="current.guide.id"
        />
        <div class="row study-actions">
          <button class="secondary" @click="answer(false)">
            <RotateCcw :size="15" />Repasar
          </button>
          <button class="primary" @click="answer(true)">
            <Check :size="15" />Lo sabía
          </button>
        </div>
      </div>

      <div v-else class="study-reveal">
        <button class="primary" @click="revealed = true">
          <Eye :size="16" />Revelar código
        </button>
      </div>
    </article>

    <div class="study-footer">
      <button class="secondary" @click="resetProgress">
        <RotateCcw :size="14" />Reiniciar progreso de estudio
      </button>
    </div>
  </div>
</template>
<style scoped>
.study-filters {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
  align-items: end;
  margin-top: 20px;
}
.due-toggle {
  margin-bottom: 12px;
}
.study-card {
  display: grid;
  gap: 14px;
}
.study-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.study-reveal {
  padding: 28px 0 8px;
  text-align: center;
}
.study-actions {
  justify-content: center;
  margin-top: 12px;
}
.study-empty {
  margin-top: 24px;
  flex-direction: column;
}
.study-footer {
  margin-top: 16px;
}
</style>
