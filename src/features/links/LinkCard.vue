<script setup lang="ts">
import { ref, watch, computed } from "vue";
import { Link2, ExternalLink, Copy, Pencil, Trash2 } from "lucide-vue-next";
import type { LinkItem } from "../../data/library";
import { copy } from "../../services/ui";
const props = defineProps<{ link: LinkItem }>();
const emit = defineEmits<{ edit: []; remove: []; notice: [msg: string] }>();
const failed = ref(false);
const domain = computed(() =>
  encodeURIComponent(new URL(props.link.url).hostname),
);
watch(
  () => [props.link.url, props.link.showFavicon],
  () => (failed.value = false),
);
async function copyUrl() {
  try {
    await copy(props.link.url);
    emit("notice", "¡URL copiada!");
  } catch {
    emit("notice", "Error al copiar la URL");
  }
}
</script>
<template>
  <article class="linkcard">
    <div class="row">
      <img
        v-if="link.showFavicon && !failed"
        alt=""
        width="24"
        height="24"
        :src="'https://www.google.com/s2/favicons?domain=' + domain + '&sz=64'"
        @error="failed = true"
      /><Link2 v-else />
      <h3>{{ link.title }}</h3>
    </div>
    <small>{{ link.url }}</small>
    <p>{{ link.note }}</p>
    <div class="row">
      <a :href="link.url" target="_blank" rel="noopener noreferrer"
        ><ExternalLink :size="15" />Abrir enlace</a
      ><button @click="copyUrl"><Copy :size="15" />Copiar URL</button
      ><button aria-label="Editar enlace" @click="$emit('edit')">
        <Pencil :size="15" /></button
      ><button aria-label="Eliminar enlace" @click="$emit('remove')">
        <Trash2 :size="15" />
      </button>
    </div>
  </article>
</template>
