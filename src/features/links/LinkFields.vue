<script setup lang="ts">
import { Star } from "lucide-vue-next";
import type { LinkItem } from "../../data/library";
import TagsEditor from "../../components/ui/TagsEditor.vue";
defineProps<{ draft: LinkItem }>();
</script>
<template>
  <label>Título<input v-model.trim="draft.title" required autofocus /></label>
  <label
    >URL<input
      v-model.trim="draft.url"
      type="url"
      pattern="https?://.+"
      placeholder="https://..."
      required
  /></label>
  <label>Nota <small>(opcional)</small><textarea v-model="draft.note" /></label>
  <label
    >Etiquetas <small>(opcional)</small>
    <TagsEditor v-model="draft.tags" />
  </label>
  <button
    type="button"
    class="secondary favorite-toggle"
    :aria-pressed="draft.favorite"
    :aria-label="
      draft.favorite ? 'Quitar enlace de favoritos' : 'Marcar enlace como favorito'
    "
    @click="draft.favorite = !draft.favorite"
  >
    <Star
      :size="15"
      :fill="draft.favorite ? '#edc77f' : 'none'"
      :color="draft.favorite ? '#edc77f' : 'currentColor'"
    />
    {{ draft.favorite ? "En favoritos" : "Marcar como favorito" }}
  </button>
  <label class="checkbox"
    ><input v-model="draft.showFavicon" type="checkbox" />Mostrar favicon /
    vista previa visual</label
  >
</template>
<style scoped>
.favorite-toggle {
  margin-bottom: 10px;
}
</style>
