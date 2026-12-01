<script setup lang="ts">
import { ArchiveRestore, Archive } from "lucide-vue-next";
import { library } from "../../data/storage";
import { symbols } from "../../services/ui";
defineEmits<{ restore: [key: "sections" | "lists", id: string] }>();
</script>
<template>
  <h1>Archivados</h1>
  <p class="intro">
    Restaura colecciones para volver a verlas en tu biblioteca.
  </p>
  <section v-for="k in ['sections', 'lists'] as const" :key="k">
    <h2>{{ k === "sections" ? "Secciones de código" : "Listas de links" }}</h2>
    <div v-if="!library[k].some((x) => x.archivedAt)" class="empty">
      <Archive />Sin colecciones archivadas
    </div>
    <div
      v-for="item in library[k].filter((x) => x.archivedAt)"
      :key="item.id"
      class="archiveitem"
    >
      <component :is="symbols[item.icon]" /><strong>{{ item.name }}</strong
      ><button class="secondary" @click="$emit('restore', k, item.id)">
        <ArchiveRestore :size="16" />Restaurar
      </button>
    </div>
  </section>
</template>
