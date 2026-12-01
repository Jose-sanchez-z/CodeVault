<script setup lang="ts">
import { computed, ref } from "vue";
import { Check, Copy } from "lucide-vue-next";
import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import sql from "highlight.js/lib/languages/sql";
import java from "highlight.js/lib/languages/java";
import javascript from "highlight.js/lib/languages/javascript";
import python from "highlight.js/lib/languages/python";
import json from "highlight.js/lib/languages/json";
import xml from "highlight.js/lib/languages/xml";
import "highlight.js/styles/github-dark.css";
import { copy } from "../../services/ui";
import type { Block } from "../../data/library";
for (const [key, lang] of Object.entries({
  bash,
  sql,
  java,
  javascript,
  python,
  json,
  xml,
}))
  hljs.registerLanguage(key, lang);
const props = defineProps<{ block: Block }>();
const values = ref<Record<string, string>>(Object.create(null));
const pattern = /\{\{\s*([^{}]+?)\s*\}\}/g;
const variables = computed(() =>
  Array.from(
    new Set(Array.from(props.block.code.matchAll(pattern), (m) => m[1])),
  ),
);
const code = computed(() =>
  props.block.code.replace(
    pattern,
    (original, key) => values.value[key] || original,
  ),
);
const highlighted = computed(() =>
  props.block.language === "texto"
    ? ""
    : hljs.highlight(code.value, { language: props.block.language }).value,
);
const feedback = ref("");
async function doCopy() {
  try {
    await copy(code.value);
    feedback.value = "¡Copiado!";
  } catch {
    feedback.value = "Error al copiar";
  }
  setTimeout(() => (feedback.value = ""), 1800);
}
</script>
<template>
  <article class="blockcard">
    <p v-if="block.description">{{ block.description }}</p>
    <label v-for="v in variables" :key="v"
      >{{ v }}<input v-model="values[v]" :placeholder="v"
    /></label>
    <div class="blockhead">
      <span>{{ block.language }}</span
      ><button @click="doCopy">
        <component :is="feedback === '¡Copiado!' ? Check : Copy" :size="14" />{{
          feedback || "Copiar"
        }}
      </button>
    </div>
    <pre><code v-if="block.language==='texto'">{{code}}</code><code v-else v-html="highlighted"/></pre>
  </article>
</template>
