<script setup lang="ts">
import type { LinkItem } from "../../data/library";
defineProps<{ draft: LinkItem }>();
</script>
<template>
  <label>Título<input v-model.trim="draft.title" required autofocus /></label
  ><label
    >URL<input
      v-model.trim="draft.url"
      type="url"
      pattern="https?://.+"
      placeholder="https://..."
      required /></label
  ><label>Nota <small>(opcional)</small><textarea v-model="draft.note" /></label
  ><label class="checkbox"
    ><input v-model="draft.showFavicon" type="checkbox" />Mostrar favicon /
    vista previa visual</label
  >
</template>
