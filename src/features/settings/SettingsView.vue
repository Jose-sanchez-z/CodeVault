<script setup lang="ts">
import { ref } from "vue";
import { Download, Upload, Trash2 } from "lucide-vue-next";
import { library } from "../../data/storage";
import { schema, type Library } from "../../data/library";
import { exportLibrary } from "../../services/backup";
const emit = defineEmits<{
  replace: [db: Library];
  clear: [];
  notice: [msg: string];
}>();
const file = ref<HTMLInputElement>();
async function read() {
  try {
    const input = file.value?.files?.[0];
    if (input) emit("replace", schema.parse(JSON.parse(await input.text())));
  } catch {
    emit("notice", "Respaldo inválido. Revisa el formato y la versión.");
  } finally {
    if (file.value) file.value.value = "";
  }
}
async function download() {
  try {
    await exportLibrary(library.value);
  } catch {
    emit("notice", "No se pudo exportar el respaldo.");
  }
}
</script>
<template>
  <h1>Respaldo y ajustes</h1>
  <p class="intro">Administra los datos guardados en este dispositivo.</p>
  <section class="settings">
    <h2>Respaldo completo</h2>
    <p>
      El archivo JSON incluye secciones, guías, listas y elementos archivados.
    </p>
    <div class="row">
      <button class="primary" @click="download">
        <Download />Exportar JSON</button
      ><button class="secondary" @click="file?.click()">
        <Upload />Importar JSON</button
      ><input
        ref="file"
        type="file"
        accept=".json,application/json"
        hidden
        @change="read"
      />
    </div>
  </section>
  <section class="settings">
    <h2>Limpiar biblioteca</h2>
    <p>Elimina todas las colecciones de este dispositivo.</p>
    <button class="danger" @click="$emit('clear')">
      <Trash2 />Limpiar datos
    </button>
  </section>
</template>
