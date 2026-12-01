<script setup lang="ts">
import { ref } from "vue";
import {
  MoreHorizontal,
  ArrowUpRight,
  Archive,
  Pencil,
  Trash2,
  FileCode2,
  Link2,
} from "lucide-vue-next";
import type { Section, List } from "../../data/library";
import { symbols } from "../../services/ui";
defineProps<{ item: Section | List }>();
defineEmits<{ open: []; edit: []; archive: []; remove: [] }>();
const menu = ref<HTMLDetailsElement>();
function close() {
  if (menu.value) menu.value.open = false;
}
</script>
<template>
  <article class="collection" :data-color="item.color">
    <button class="collectionopen" @click="$emit('open')">
      <span class="tile"><component :is="symbols[item.icon]" :size="25" /></span
      ><strong>{{ item.name }}</strong
      ><span class="cardcount"
        ><FileCode2 v-if="'guides' in item" :size="14" /><Link2
          v-else
          :size="14"
        />{{
          "guides" in item
            ? item.guides.length +
              " " +
              (item.guides.length === 1 ? "guía" : "guías")
            : item.links.length +
              (item.links.length === 1 ? " enlace" : " enlaces")
        }}</span
      ><ArrowUpRight class="arr" :size="18" />
    </button>
    <details
      ref="menu"
      class="kebab"
      @focusout="!menu?.contains($event.relatedTarget as Node) && close()"
      @keydown.esc="close"
    >
      <summary :aria-label="'Opciones de ' + item.name">
        <MoreHorizontal :size="19" />
      </summary>
      <div class="menu" @click="close">
        <button @click="$emit('edit')"><Pencil />Editar</button
        ><button @click="$emit('archive')"><Archive />Archivar</button
        ><button v-if="'links' in item" @click="$emit('remove')">
          <Trash2 />Eliminar
        </button>
      </div>
    </details>
  </article>
</template>
