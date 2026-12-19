<script setup lang="ts">
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-vue-next";
import { blockKinds, languages, newBlock, type Guide } from "../../data/library";
import CodeEditor from "../../components/ui/CodeEditor.vue";
import TagsEditor from "../../components/ui/TagsEditor.vue";

const props = defineProps<{ draft: Guide }>();

function moveBlock(index: number, delta: -1 | 1) {
  const target = index + delta;
  if (target < 0 || target >= props.draft.blocks.length) return;
  const arr = props.draft.blocks;
  const [item] = arr.splice(index, 1);
  arr.splice(target, 0, item);
}
</script>
<template>
  <label>Título<input v-model.trim="draft.title" required autofocus /></label>
  <label
    >Descripción general <small>(opcional, admite Markdown)</small>
    <textarea v-model="draft.description" rows="2" />
  </label>
  <label
    >Etiquetas <small>(opcional)</small>
    <TagsEditor v-model="draft.tags" />
  </label>
  <label class="checkbox">
    <input type="checkbox" v-model="draft.favorite" />Marcar como favorita
  </label>
  <fieldset
    v-for="(block, index) in draft.blocks"
    :key="block.id"
    class="blockfields"
  >
    <legend class="block-legend">
      <span>Bloque {{ index + 1 }}</span>
      <span class="block-order">
        <button
          type="button"
          class="iconbtn"
          aria-label="Subir bloque"
          :disabled="index === 0"
          @click="moveBlock(index, -1)"
        >
          <ArrowUp :size="13" />
        </button>
        <button
          type="button"
          class="iconbtn"
          aria-label="Bajar bloque"
          :disabled="index === draft.blocks.length - 1"
          @click="moveBlock(index, 1)"
        >
          <ArrowDown :size="13" />
        </button>
      </span>
    </legend>
    <div class="block-meta-grid">
      <label
        >Tipo
        <select v-model="block.kind">
          <option v-for="k in blockKinds" :key="k" :value="k">
            {{ k === "code" ? "Código" : "Terminal ($)" }}
          </option>
        </select>
      </label>
      <label
        >Lenguaje
        <select v-model="block.language">
          <option v-for="lang in languages" :key="lang">{{ lang }}</option>
        </select>
      </label>
    </div>
    <label
      >Nombre de archivo <small>(opcional)</small>
      <input v-model="block.filename" placeholder="ej. main.ts o docker-compose.yml" />
    </label>
    <label
      >Descripción del bloque <small>(opcional, admite Markdown)</small>
      <input v-model="block.description" />
    </label>
    <div class="editor-field">
      <span class="editor-field-label">Código</span>
      <CodeEditor
        v-model="block.code"
        :language="block.language"
        aria-label="Código"
      />
    </div>
    <button
      v-if="draft.blocks.length > 1"
      type="button"
      class="secondary"
      style="margin-top: 10px"
      @click="draft.blocks.splice(index, 1)"
    >
      <Trash2 :size="14" />Quitar bloque
    </button>
  </fieldset>
  <button
    type="button"
    class="secondary"
    @click="draft.blocks.push(newBlock())"
  >
    <Plus :size="16" />Añadir otro bloque de código
  </button>
</template>
<style scoped>
.block-legend {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  gap: 8px;
}
.block-order {
  display: inline-flex;
  gap: 4px;
}
.block-meta-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.editor-field {
  margin-bottom: 12px;
}
.editor-field-label {
  display: block;
  font-size: 13px;
  font-weight: 560;
}
</style>
