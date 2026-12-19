<script setup lang="ts">
import { computed } from "vue";
import MarkdownIt from "markdown-it";

const props = defineProps<{ text: string }>();

const md = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: true,
  typographer: false,
});

// Ensure links open safely in a new tab with rel="noopener noreferrer"
const defaultRender =
  md.renderer.rules.link_open ||
  function (tokens, idx, options, _env, self) {
    return self.renderToken(tokens, idx, options);
  };
md.renderer.rules.link_open = function (tokens, idx, options, env, self) {
  const href = String(tokens[idx].attrGet("href") || "");
  if (!/^https?:\/\//i.test(href) && !href.startsWith("#")) {
    tokens[idx].attrSet("href", "#");
  }
  tokens[idx].attrSet("target", "_blank");
  tokens[idx].attrSet("rel", "noopener noreferrer");
  return defaultRender(tokens, idx, options, env, self);
};

const rendered = computed(() =>
  props.text.trim() ? md.render(props.text) : "",
);
</script>
<template>
  <div v-if="rendered" class="md-text" v-html="rendered" />
</template>
<style scoped>
.md-text {
  font-size: 14px;
  line-height: 1.6;
  color: #b7c0bc;
  overflow-wrap: anywhere;
}
.md-text :deep(p + p) {
  margin-top: 8px;
}
.md-text :deep(code) {
  font-family: var(--mono);
  font-size: 0.9em;
  background: #1b2029;
  padding: 1px 5px;
  border-radius: 4px;
  color: var(--accent);
}
.md-text :deep(ul),
.md-text :deep(ol) {
  padding-left: 20px;
  margin: 6px 0;
}
.md-text :deep(a) {
  display: inline;
  color: var(--accent);
  text-decoration: underline;
}
.md-text :deep(strong) {
  color: var(--text);
}
.md-text :deep(blockquote) {
  border-left: 3px solid var(--accent);
  padding-left: 10px;
  margin: 6px 0;
  color: var(--sub);
}
</style>
