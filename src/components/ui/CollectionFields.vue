<script setup lang="ts">
import { colors, icons, type Collection } from "../../data/library";
import { symbols } from "../../services/ui";
defineProps<{ draft: Collection }>();
</script>
<template>
  <label
    >Nombre<input
      v-model.trim="draft.name"
      required
      autofocus
      placeholder="Nombre de la colección"
  /></label>
  <fieldset>
    <legend>Icono</legend>
    <div class="choices">
      <button
        v-for="i in icons"
        :key="i"
        type="button"
        :aria-label="i"
        :aria-pressed="draft.icon === i"
        @click="draft.icon = i"
      >
        <component :is="symbols[i]" :size="20" />
      </button>
    </div>
  </fieldset>
  <fieldset>
    <legend>Color</legend>
    <div class="choices">
      <button
        v-for="c in colors"
        :key="c"
        type="button"
        :aria-label="c"
        :aria-pressed="draft.color === c"
        :data-color="c"
        @click="draft.color = c"
      >
        <span class="swatch" />
      </button>
    </div>
  </fieldset>
</template>
