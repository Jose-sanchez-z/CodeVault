<script setup lang="ts">
import { ref } from "vue";
import { Download } from "lucide-vue-next";
import Overlay from "../../components/ui/Overlay.vue";
import {
  STARTER_PACKS,
  buildSectionFromPack,
  type StarterPack,
} from "../../data/starterPacks";
import { library, change } from "../../data/storage";
import { symbols } from "../../services/ui";

const emit = defineEmits<{ close: []; notice: [msg: string] }>();
const confirmPack = ref<StarterPack>();
const busy = ref(false);

async function doImport(pack: StarterPack) {
  if (busy.value) return;
  busy.value = true;
  try {
    const newSec = buildSectionFromPack(pack);
    await change((db) => {
      db.sections.push(newSec);
    }, library.value.revision);
    confirmPack.value = undefined;
    emit("notice", `Paquete «${pack.name}» importado (${pack.guides.length} guías)`);
  } catch (e) {
    emit("notice", e instanceof Error ? e.message : "No se pudo importar.");
  } finally {
    busy.value = false;
  }
}

function choose(pack: StarterPack) {
  const exists = library.value.sections.some(
    (s) => s.name.toLocaleLowerCase() === pack.name.toLocaleLowerCase(),
  );
  if (exists) {
    confirmPack.value = pack;
  } else {
    void doImport(pack);
  }
}
</script>
<template>
  <Overlay
    :title="confirmPack ? 'Sección existente' : 'Paquetes de inicio'"
    @close="confirmPack ? (confirmPack = undefined) : emit('close')"
  >
    <template v-if="confirmPack">
      <p>
        Ya existe una sección llamada «{{ confirmPack.name }}». ¿Deseas crear
        una nueva copia con IDs independientes sin sobrescribir la existente?
      </p>
      <footer>
        <button class="secondary" @click="confirmPack = undefined">
          Cancelar
        </button>
        <button
          class="primary"
          :disabled="busy"
          @click="doImport(confirmPack)"
        >
          Importar copia
        </button>
      </footer>
    </template>
    <template v-else>
      <p class="muted" style="font-size: 13px; margin-bottom: 14px">
        Importa colecciones listas para usar (6 guías con variables por paquete).
      </p>
      <div class="packs-grid">
        <article
          v-for="pack in STARTER_PACKS"
          :key="pack.id"
          class="pack-card"
          :data-color="pack.color"
        >
          <div class="pack-head">
            <span class="tile pack-tile">
              <component :is="symbols[pack.icon]" :size="18" />
            </span>
            <div>
              <strong>{{ pack.name }}</strong>
              <small>{{ pack.guides.length }} guías</small>
            </div>
          </div>
          <p>{{ pack.summary }}</p>
          <button
            type="button"
            class="secondary"
            :disabled="busy"
            @click="choose(pack)"
          >
            <Download :size="14" />Importar
          </button>
        </article>
      </div>
      <footer>
        <button class="secondary" @click="emit('close')">Cerrar</button>
      </footer>
    </template>
  </Overlay>
</template>
<style scoped>
.packs-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 10px;
}
.pack-card {
  background: #0e1115;
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 12px;
  display: grid;
  gap: 8px;
}
.pack-head {
  display: flex;
  align-items: center;
  gap: 10px;
}
.pack-head small {
  display: block;
  color: var(--sub);
  font-size: 11px;
}
.pack-tile {
  width: 34px;
  height: 34px;
}
.pack-card p {
  font-size: 12px;
  color: var(--sub);
  margin: 0;
}
</style>
