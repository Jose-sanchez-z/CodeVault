<script setup lang="ts">
import { ref, watch } from "vue";
import {
  Link2,
  ExternalLink,
  Copy,
  Pencil,
  Trash2,
  Star,
} from "lucide-vue-next";
import type { LinkItem } from "../../data/library";
import { prefs } from "../../data/prefs";
import { getFavicon } from "../../data/favicons";
import { copy } from "../../services/ui";

const props = defineProps<{ link: LinkItem }>();
const emit = defineEmits<{
  edit: [];
  remove: [];
  toggleFavorite: [];
  notice: [msg: string];
}>();

const faviconSrc = ref<string | null>(null);

watch(
  () => [props.link.url, props.link.showFavicon, prefs.showFavicons],
  async () => {
    faviconSrc.value = null;
    if (!prefs.showFavicons || !props.link.showFavicon) return;
    faviconSrc.value = await getFavicon(props.link.url);
  },
  { immediate: true },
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
    <div class="row link-head">
      <img
        v-if="prefs.showFavicons && link.showFavicon && faviconSrc"
        alt=""
        width="24"
        height="24"
        :src="faviconSrc"
        @error="faviconSrc = null"
      />
      <Link2 v-else />
      <h3>{{ link.title }}</h3>
      <button
        type="button"
        class="iconbtn fav-btn"
        :aria-label="
          link.favorite ? 'Quitar enlace de favoritos' : 'Marcar enlace como favorito'
        "
        @click="$emit('toggleFavorite')"
      >
        <Star
          :size="15"
          :fill="link.favorite ? '#edc77f' : 'none'"
          :color="link.favorite ? '#edc77f' : 'currentColor'"
        />
      </button>
    </div>
    <small>{{ link.url }}</small>
    <p v-if="link.note">{{ link.note }}</p>
    <div v-if="link.tags?.length" class="link-tags">
      <span v-for="t in link.tags" :key="t" class="tag-pill">#{{ t }}</span>
    </div>
    <div class="row">
      <a :href="link.url" target="_blank" rel="noopener noreferrer">
        <ExternalLink :size="15" />Abrir enlace
      </a>
      <button @click="copyUrl"><Copy :size="15" />Copiar URL</button>
      <button aria-label="Editar enlace" @click="$emit('edit')">
        <Pencil :size="15" />
      </button>
      <button aria-label="Eliminar enlace" @click="$emit('remove')">
        <Trash2 :size="15" />
      </button>
    </div>
  </article>
</template>
<style scoped>
.link-head {
  align-items: center;
}
.fav-btn {
  margin-left: auto;
  padding: 5px;
}
.link-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-bottom: 12px;
}
.tag-pill {
  font-size: 11px;
  font-family: var(--mono);
  color: var(--accent);
  background: rgba(238, 192, 129, 0.08);
  border: 1px solid rgba(238, 192, 129, 0.25);
  border-radius: 99px;
  padding: 1px 7px;
}
</style>
