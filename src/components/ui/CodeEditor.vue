<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, watch } from "vue";
import { EditorState, Compartment } from "@codemirror/state";
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  drawSelection,
} from "@codemirror/view";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands";
import {
  bracketMatching,
  indentOnInput,
  syntaxHighlighting,
  HighlightStyle,
  type LanguageDescription,
} from "@codemirror/language";
import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { tags as t } from "@lezer/highlight";
import { CODE_FONTS, prefs } from "../../data/prefs";
import { getThemeColors } from "../../services/highlighter";
import type { Language } from "../../data/library";

const props = defineProps<{
  modelValue: string;
  language: Language;
  ariaLabel?: string;
}>();
const emit = defineEmits<{ "update:modelValue": [value: string] }>();

const host = ref<HTMLElement>();
let view: EditorView | null = null;
const langComp = new Compartment();
const themeComp = new Compartment();
const linesComp = new Compartment();

function buildTheme() {
  const c = getThemeColors(prefs.codeTheme);
  const fontDef = CODE_FONTS.find((f) => f.id === prefs.codeFont) || CODE_FONTS[0];
  return EditorView.theme(
    {
      "&": {
        backgroundColor: c.bg,
        color: c.fg,
        borderRadius: "7px",
        border: "1px solid #343a44",
        fontSize: `${prefs.fontSize}px`,
        fontFamily: fontDef.family,
        fontVariantLigatures: prefs.ligatures ? "normal" : "none",
        minHeight: "110px",
        maxHeight: "340px",
      },
      ".cm-scroller": {
        overflow: "auto",
        fontFamily: fontDef.family,
        lineHeight: "1.6",
      },
      ".cm-content": {
        padding: "10px 10px",
        caretColor: "#61e6b4",
      },
      ".cm-gutters": {
        backgroundColor: c.bg,
        color: "#6e7681",
        borderRight: "1px solid rgba(255,255,255,0.08)",
      },
      ".cm-activeLine": {
        backgroundColor: "rgba(255,255,255,0.04)",
      },
      ".cm-selectionBackground, ::selection": {
        backgroundColor: "rgba(97, 230, 180, 0.24) !important",
      },
      "&.cm-focused": {
        outline: "2px solid #61e6b4",
        outlineOffset: "1px",
      },
    },
    { dark: true },
  );
}

const highlightStyle = HighlightStyle.define([
  { tag: t.keyword, color: "#c586c0" },
  { tag: [t.name, t.deleted, t.character, t.macroName], color: "#e06c75" },
  { tag: [t.function(t.variableName), t.labelName], color: "#dcdcaa" },
  { tag: [t.color, t.constant(t.name), t.standard(t.name)], color: "#569cd6" },
  { tag: [t.definition(t.name), t.separator], color: "#d4d4d4" },
  { tag: [t.typeName, t.className, t.number, t.changed], color: "#4ec9b0" },
  { tag: [t.operator, t.operatorKeyword, t.url, t.regexp], color: "#d4d4d4" },
  { tag: [t.comment, t.meta], color: "#6a9955", fontStyle: "italic" },
  { tag: [t.string, t.inserted], color: "#ce9178" },
  { tag: t.bool, color: "#569cd6" },
]);

const langAliases: Partial<Record<Language, string>> = {
  bash: "bash",
  sql: "sql",
  java: "java",
  javascript: "javascript",
  typescript: "typescript",
  python: "python",
  json: "json",
  xml: "xml",
  html: "html",
  css: "css",
  yaml: "yaml",
  dockerfile: "dockerfile",
  c: "c",
  cpp: "c++",
  csharp: "c#",
  php: "php",
  go: "go",
  rust: "rust",
  kotlin: "kotlin",
  powershell: "powershell",
  markdown: "markdown",
  diff: "diff",
};

let languageDataPromise: Promise<readonly LanguageDescription[]> | null = null;

// Defer the (large) language-data catalog until an editor actually needs it.
function getLanguageData(): Promise<readonly LanguageDescription[]> {
  if (!languageDataPromise) {
    languageDataPromise = import("@codemirror/language-data").then(
      (m) => m.languages,
    );
  }
  return languageDataPromise;
}

async function loadLangExtension(lang: Language) {
  if (lang === "texto") return [];
  const target = langAliases[lang] || lang;
  let cmLanguages: readonly LanguageDescription[];
  try {
    cmLanguages = await getLanguageData();
  } catch {
    return [];
  }
  const desc = cmLanguages.find(
    (d) =>
      d.name.toLowerCase() === target ||
      d.alias.some((a) => a.toLowerCase() === target),
  );
  if (!desc) return [];
  try {
    return await desc.load();
  } catch {
    return [];
  }
}

onMounted(() => {
  if (!host.value) return;
  const state = EditorState.create({
    doc: props.modelValue,
    extensions: [
      history(),
      drawSelection(),
      highlightActiveLine(),
      indentOnInput(),
      bracketMatching(),
      closeBrackets(),
      syntaxHighlighting(highlightStyle),
      keymap.of([
        indentWithTab,
        ...closeBracketsKeymap,
        ...defaultKeymap,
        ...historyKeymap,
      ]),
      EditorView.contentAttributes.of({
        "aria-label": props.ariaLabel || "Código",
        spellcheck: "false",
        autocapitalize: "off",
        autocomplete: "off",
        autocorrect: "off",
      }),
      EditorView.updateListener.of((u) => {
        if (u.docChanged) {
          emit("update:modelValue", u.state.doc.toString());
        }
      }),
      linesComp.of(prefs.lineNumbers ? lineNumbers() : []),
      themeComp.of([buildTheme(), prefs.lineWrap ? EditorView.lineWrapping : []]),
      langComp.of([]),
    ],
  });
  view = new EditorView({ state, parent: host.value });
  void applyLanguage(props.language);
});

let langSeq = 0;
async function applyLanguage(lang: Language) {
  const seq = ++langSeq;
  const ext = await loadLangExtension(lang);
  if (view && seq === langSeq) {
    view.dispatch({ effects: langComp.reconfigure(ext) });
  }
}

watch(
  () => props.modelValue,
  (val) => {
    if (view && view.state.doc.toString() !== val) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: val },
      });
    }
  },
);

watch(() => props.language, (lang) => {
  void applyLanguage(lang);
});

watch(
  () => [
    prefs.codeTheme,
    prefs.codeFont,
    prefs.fontSize,
    prefs.lineWrap,
    prefs.ligatures,
    prefs.lineNumbers,
  ],
  () => {
    if (!view) return;
    view.dispatch({
      effects: [
        themeComp.reconfigure([
          buildTheme(),
          prefs.lineWrap ? EditorView.lineWrapping : [],
        ]),
        linesComp.reconfigure(prefs.lineNumbers ? lineNumbers() : []),
      ],
    });
  },
);

onBeforeUnmount(() => {
  view?.destroy();
  view = null;
});
</script>
<template>
  <div ref="host" class="cm-host" />
</template>
<style scoped>
.cm-host {
  margin-top: 6px;
}
</style>
