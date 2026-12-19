<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { Check, Copy, RotateCcw, Terminal } from "lucide-vue-next";
import { copy } from "../../services/ui";
import {
  highlightCode,
  plainLines,
  type HighlightResult,
} from "../../services/highlighter";
import {
  CODE_FONTS,
  clearSavedVar,
  getSavedVar,
  prefs,
  saveVar,
} from "../../data/prefs";
import { recordUsage } from "../../data/usage";
import { applyVariables, extractVariables } from "../../utils/variables";
import type { Block } from "../../data/library";
import MarkdownText from "../../components/ui/MarkdownText.vue";

const props = defineProps<{ block: Block; guideId?: string }>();

const variables = computed(() => extractVariables(props.block.code));
const values = ref<Record<string, string>>(Object.create(null));

// Pre-fill saved values (or defaults) whenever variables change.
watch(
  variables,
  (vars) => {
    const next: Record<string, string> = Object.create(null);
    for (const v of vars) {
      if (v.name in values.value && values.value[v.name] !== "") {
        next[v.name] = values.value[v.name];
      } else {
        const saved = getSavedVar(v.name);
        if (saved && (!v.options.length || v.options.includes(saved))) {
          next[v.name] = saved;
        } else {
          next[v.name] = v.defaultValue || "";
        }
      }
    }
    values.value = next;
  },
  { immediate: true },
);

function onVarInput(name: string, val: string) {
  values.value = { ...values.value, [name]: val };
  saveVar(name, val);
}

function resetVars() {
  const next: Record<string, string> = Object.create(null);
  for (const v of variables.value) {
    clearSavedVar(v.name);
    next[v.name] = v.defaultValue || "";
  }
  values.value = next;
}

const resolvedCode = computed(() =>
  applyVariables(props.block.code, values.value),
);

const isTerminal = computed(() => props.block.kind === "terminal");
const isDiff = computed(() => props.block.language === "diff");

const result = ref<HighlightResult>(
  plainLines(resolvedCode.value, prefs.codeTheme),
);

let hlSeq = 0;
watch(
  [resolvedCode, () => props.block.language, () => prefs.codeTheme],
  async ([code, lang, theme]) => {
    const seq = ++hlSeq;
    const immediate = plainLines(code, theme);
    if (!result.value.lines.length) result.value = immediate;
    const rendered = await highlightCode(code, lang, theme);
    if (seq === hlSeq) result.value = rendered;
  },
  { immediate: true },
);

const fontStyle = computed(() => {
  const def = CODE_FONTS.find((f) => f.id === prefs.codeFont) || CODE_FONTS[0];
  return {
    fontFamily: def.family,
    fontSize: `${prefs.fontSize}px`,
    fontVariantLigatures: prefs.ligatures ? "normal" : "none",
  };
});

// Click line numbers to select & highlight lines for copying.
const selectedLines = ref<Set<number>>(new Set());
watch(
  () => props.block.id,
  () => (selectedLines.value = new Set()),
);

function toggleLine(idx: number) {
  const next = new Set(selectedLines.value);
  if (next.has(idx)) next.delete(idx);
  else next.add(idx);
  selectedLines.value = next;
}

function diffClass(lineTokens: { content: string }[]) {
  if (!isDiff.value) return "";
  const full = lineTokens.map((t) => t.content).join("");
  if (full.startsWith("+") && !full.startsWith("+++")) return "diff-add";
  if (full.startsWith("-") && !full.startsWith("---")) return "diff-del";
  if (full.startsWith("@@")) return "diff-hunk";
  return "";
}

const rawLines = computed(() => resolvedCode.value.split("\n"));
const feedback = ref("");
const copiedLine = ref(-1);

async function doCopy() {
  try {
    const text = selectedLines.value.size
      ? Array.from(selectedLines.value)
          .sort((a, b) => a - b)
          .map((i) => rawLines.value[i] ?? "")
          .join("\n")
      : resolvedCode.value;
    await copy(text);
    if (props.guideId) void recordUsage(props.guideId);
    feedback.value = "¡Copiado!";
  } catch {
    feedback.value = "Error al copiar";
  }
  setTimeout(() => (feedback.value = ""), 1800);
}

async function copySingleLine(idx: number) {
  try {
    // Terminal copy excludes the "$" prompt because "$" is rendered separately.
    await copy(rawLines.value[idx] ?? "");
    if (props.guideId) void recordUsage(props.guideId);
    copiedLine.value = idx;
    setTimeout(() => {
      if (copiedLine.value === idx) copiedLine.value = -1;
    }, 1500);
  } catch {
    /* ignore */
  }
}

function tokenStyle(tok: { color?: string; fontStyle?: number }) {
  const style: Record<string, string> = {};
  if (tok.color) style.color = tok.color;
  if (tok.fontStyle) {
    if (tok.fontStyle & 1) style.fontStyle = "italic";
    if (tok.fontStyle & 2) style.fontWeight = "bold";
    if (tok.fontStyle & 4) style.textDecoration = "underline";
  }
  return style;
}
</script>
<template>
  <article
    class="blockcard vscode-frame"
    :data-theme="prefs.codeTheme"
    :style="{ '--code-bg': result.bg, '--code-fg': result.fg }"
  >
    <div v-if="block.description" class="block-desc">
      <MarkdownText :text="block.description" />
    </div>

    <div v-if="variables.length" class="vars-panel">
      <div class="vars-head">
        <span>Variables</span>
        <button
          type="button"
          class="vars-reset"
          aria-label="Restablecer variables"
          @click="resetVars"
        >
          <RotateCcw :size="12" />Restablecer
        </button>
      </div>
      <div class="vars-grid">
        <label v-for="v in variables" :key="v.name">
          {{ v.name }}
          <select
            v-if="v.options.length"
            :value="values[v.name]"
            @change="
              onVarInput(v.name, ($event.target as HTMLSelectElement).value)
            "
          >
            <option v-for="opt in v.options" :key="opt" :value="opt">
              {{ opt }}
            </option>
          </select>
          <input
            v-else
            :value="values[v.name]"
            :placeholder="v.defaultValue || v.name"
            @input="
              onVarInput(v.name, ($event.target as HTMLInputElement).value)
            "
          />
        </label>
      </div>
    </div>

    <div class="editor-chrome">
      <div class="editor-titlebar">
        <div class="window-dots" aria-hidden="true">
          <i class="dot-red" />
          <i class="dot-yellow" />
          <i class="dot-green" />
        </div>
        <span class="editor-file">
          <Terminal v-if="isTerminal" :size="13" />
          {{ block.filename || (isTerminal ? "terminal" : block.language) }}
        </span>
        <span class="editor-lang">{{ block.language }}</span>
        <button type="button" class="copy-btn" @click="doCopy">
          <component
            :is="feedback === '¡Copiado!' ? Check : Copy"
            :size="13"
          />
          {{
            feedback ||
            (selectedLines.size
              ? `Copiar (${selectedLines.size})`
              : "Copiar")
          }}
        </button>
      </div>

      <pre
        class="editor-pre"
        :class="{ 'is-wrap': prefs.lineWrap }"
        :style="fontStyle"
      ><code class="editor-code"><span
        v-for="(tokens, idx) in result.lines"
        :key="idx"
        class="code-line"
        :class="[
          diffClass(tokens),
          { 'line-selected': selectedLines.has(idx) },
        ]"
      ><button
        v-if="prefs.lineNumbers && !isTerminal"
        type="button"
        class="line-num"
        :aria-label="'Seleccionar línea ' + (idx + 1)"
        :aria-pressed="selectedLines.has(idx)"
        @click="toggleLine(idx)"
      >{{ idx + 1 }}</button><span
        v-if="isTerminal"
        class="term-prompt"
        aria-hidden="true"
      >$</span><span class="line-text"><template v-if="tokens.length"><span
          v-for="(tok, ti) in tokens"
          :key="ti"
          :style="tokenStyle(tok)"
        >{{ tok.content }}</span></template><template v-else>&#10;</template></span><button
        v-if="isTerminal && (rawLines[idx] ?? '').trim()"
        type="button"
        class="line-copy-btn"
        :aria-label="'Copiar línea ' + (idx + 1)"
        @click="copySingleLine(idx)"
      ><component :is="copiedLine === idx ? Check : Copy" :size="12" /></button></span></code></pre>
    </div>
  </article>
</template>
<style scoped>
.vscode-frame {
  background: var(--code-bg, var(--panel));
  border: 1px solid var(--line);
  border-radius: 12px;
  overflow: hidden;
  margin-bottom: 16px;
}
.block-desc {
  padding: 12px 14px 4px;
}
.vars-panel {
  padding: 10px 14px 12px;
  border-bottom: 1px solid var(--line);
}
.vars-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 11px;
  font-family: var(--mono);
  color: var(--sub);
  margin-bottom: 8px;
}
.vars-reset {
  font-size: 11px;
  color: var(--accent);
  padding: 2px 6px;
  gap: 4px;
}
.vars-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  gap: 8px;
}
.vars-grid label {
  margin-bottom: 0;
  font-size: 12px;
}
.editor-chrome {
  background: var(--code-bg, #1e1e1e);
  color: var(--code-fg, #d4d4d4);
}
.editor-titlebar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  background: rgba(0, 0, 0, 0.28);
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 12px;
  font-family: var(--mono);
}
.window-dots {
  display: flex;
  gap: 6px;
  flex: none;
}
.window-dots i {
  display: block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
}
.dot-red {
  background: #ff5f56;
}
.dot-yellow {
  background: #ffbd2e;
}
.dot-green {
  background: #27c93f;
}
.editor-file {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: #cbd5e1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.editor-lang {
  margin-left: auto;
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--sub);
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 4px;
  padding: 1px 6px;
}
.copy-btn {
  font-size: 11px;
  padding: 4px 9px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.07);
  border: 1px solid rgba(255, 255, 255, 0.12);
  color: #e2e8f0;
  gap: 5px;
}
.copy-btn:hover {
  background: rgba(97, 230, 180, 0.18);
  border-color: var(--accent);
}
.editor-pre {
  margin: 0;
  padding: 12px 0;
  overflow-x: auto;
  background: var(--code-bg, #1e1e1e);
  color: var(--code-fg, #d4d4d4);
  line-height: 1.65;
  -webkit-overflow-scrolling: touch;
}
.editor-code {
  display: table;
  width: 100%;
  min-width: max-content;
}
.editor-pre.is-wrap .editor-code {
  display: block;
  min-width: 0;
}
.code-line {
  display: flex;
  align-items: stretch;
  padding: 0 12px;
  min-height: 1.65em;
}
.code-line.line-selected {
  background: rgba(97, 230, 180, 0.14);
}
.code-line.diff-add {
  background: rgba(46, 160, 67, 0.22);
}
.code-line.diff-del {
  background: rgba(248, 81, 73, 0.22);
}
.code-line.diff-hunk {
  background: rgba(88, 166, 255, 0.14);
}
.line-num {
  flex: none;
  width: 2.5em;
  text-align: right;
  justify-content: flex-end;
  padding: 0 10px 0 0;
  color: #6e7681;
  user-select: none;
  font-size: 0.85em;
  font-family: inherit;
}
.line-num:hover,
.line-selected .line-num {
  color: var(--accent);
}
.term-prompt {
  flex: none;
  padding-right: 10px;
  color: #61e6b4;
  user-select: none;
  font-weight: 700;
}
.line-text {
  flex: 1;
  white-space: pre;
}
.editor-pre.is-wrap .line-text {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.line-copy-btn {
  flex: none;
  margin-left: 10px;
  padding: 2px 6px;
  color: #94a3b8;
  opacity: 0.8;
  border-radius: 4px;
}
.line-copy-btn:hover {
  opacity: 1;
  background: rgba(255, 255, 255, 0.1);
}
</style>
