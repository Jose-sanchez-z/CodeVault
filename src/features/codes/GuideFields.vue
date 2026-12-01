<script setup lang="ts">
import { Plus, Trash2 } from "lucide-vue-next";
import { languages, newBlock, type Guide } from "../../data/library";
defineProps<{ draft: Guide }>();
</script>
<template>
  <label>Título<input v-model.trim="draft.title" required autofocus /></label
  ><label
    >Descripción general <small>(opcional)</small
    ><textarea v-model="draft.description" rows="2" />
  </label>
  <fieldset
    v-for="(block, index) in draft.blocks"
    :key="block.id"
    class="blockfields"
  >
    <legend>Bloque {{ index + 1 }}</legend>
    <label
      >Lenguaje<select v-model="block.language">
        <option v-for="lang in languages" :key="lang">{{ lang }}</option>
      </select></label
    ><label
      >Descripción del bloque <small>(opcional)</small
      ><input v-model="block.description" /></label
    ><label
      >Código<textarea
        v-model="block.code"
        required
        spellcheck="false"
        class="codeinput"
        rows="4"
      /></label
    ><button
      v-if="draft.blocks.length > 1"
      type="button"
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
