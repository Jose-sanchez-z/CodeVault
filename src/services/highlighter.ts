import { createHighlighterCore, type HighlighterCore } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import darkPlus from "shiki/themes/dark-plus.mjs";
import oneDarkPro from "shiki/themes/one-dark-pro.mjs";
import monokai from "shiki/themes/monokai.mjs";
import githubDark from "shiki/themes/github-dark.mjs";
import dracula from "shiki/themes/dracula.mjs";
import nightOwl from "shiki/themes/night-owl.mjs";
import type { CodeThemeId } from "../data/prefs";
import type { Language } from "../data/library";

export interface TokenSpan {
  content: string;
  color?: string;
  fontStyle?: number;
}

export interface HighlightResult {
  lines: TokenSpan[][];
  bg: string;
  fg: string;
}

// Dynamic lazy-loaders per language so only used grammars are fetched/parsed.
const langLoaders: Partial<Record<Language, () => Promise<unknown>>> = {
  bash: () => import("shiki/langs/bash.mjs"),
  sql: () => import("shiki/langs/sql.mjs"),
  java: () => import("shiki/langs/java.mjs"),
  javascript: () => import("shiki/langs/javascript.mjs"),
  typescript: () => import("shiki/langs/typescript.mjs"),
  python: () => import("shiki/langs/python.mjs"),
  json: () => import("shiki/langs/json.mjs"),
  xml: () => import("shiki/langs/xml.mjs"),
  html: () => import("shiki/langs/html.mjs"),
  css: () => import("shiki/langs/css.mjs"),
  yaml: () => import("shiki/langs/yaml.mjs"),
  dockerfile: () => import("shiki/langs/dockerfile.mjs"),
  c: () => import("shiki/langs/c.mjs"),
  cpp: () => import("shiki/langs/cpp.mjs"),
  csharp: () => import("shiki/langs/csharp.mjs"),
  php: () => import("shiki/langs/php.mjs"),
  go: () => import("shiki/langs/go.mjs"),
  rust: () => import("shiki/langs/rust.mjs"),
  kotlin: () => import("shiki/langs/kotlin.mjs"),
  powershell: () => import("shiki/langs/powershell.mjs"),
  markdown: () => import("shiki/langs/markdown.mjs"),
  diff: () => import("shiki/langs/diff.mjs"),
};

const themeColors: Record<CodeThemeId, { bg: string; fg: string }> = {
  "dark-plus": { bg: "#1e1e1e", fg: "#d4d4d4" },
  "one-dark-pro": { bg: "#282c34", fg: "#abb2bf" },
  monokai: { bg: "#272822", fg: "#f8f8f2" },
  "github-dark": { bg: "#0d1117", fg: "#e6edf3" },
  dracula: { bg: "#282a36", fg: "#f8f8f2" },
  "night-owl": { bg: "#011627", fg: "#d6deeb" },
};

let corePromise: Promise<HighlighterCore> | null = null;
const loadedLangs = new Set<string>();
const loadingLangs = new Map<string, Promise<void>>();

function getCore(): Promise<HighlighterCore> {
  if (!corePromise) {
    corePromise = createHighlighterCore({
      themes: [darkPlus, oneDarkPro, monokai, githubDark, dracula, nightOwl],
      langs: [],
      engine: createJavaScriptRegexEngine({ forgiving: true }),
    });
  }
  return corePromise;
}

async function ensureLang(core: HighlighterCore, lang: Language): Promise<boolean> {
  if (lang === "texto") return false;
  const loader = langLoaders[lang];
  if (!loader) return false;
  if (loadedLangs.has(lang)) return true;

  let pending = loadingLangs.get(lang);
  if (!pending) {
    pending = (async () => {
      try {
        const mod = (await loader()) as { default?: unknown };
        const grammar = mod.default ?? mod;
        await core.loadLanguage(grammar as Parameters<HighlighterCore["loadLanguage"]>[0]);
        loadedLangs.add(lang);
      } catch {
        /* fallback to plain text */
      } finally {
        loadingLangs.delete(lang);
      }
    })();
    loadingLangs.set(lang, pending);
  }
  await pending;
  return loadedLangs.has(lang);
}

export function getThemeColors(theme: CodeThemeId) {
  return themeColors[theme] || themeColors["dark-plus"];
}

export function plainLines(code: string, theme: CodeThemeId): HighlightResult {
  const { bg, fg } = getThemeColors(theme);
  return {
    lines: code.split("\n").map((line) => [{ content: line }]),
    bg,
    fg,
  };
}

export async function highlightCode(
  code: string,
  language: Language,
  theme: CodeThemeId,
): Promise<HighlightResult> {
  const fallback = plainLines(code, theme);
  if (language === "texto" || !langLoaders[language]) return fallback;
  try {
    const core = await getCore();
    const ok = await ensureLang(core, language);
    if (!ok) return fallback;
    const res = core.codeToTokens(code, {
      lang: language,
      theme,
    });
    return {
      lines: res.tokens.map((line) =>
        line.map((tok) => ({
          content: tok.content,
          color: tok.color,
          fontStyle: tok.fontStyle,
        })),
      ),
      bg: res.bg || fallback.bg,
      fg: res.fg || fallback.fg,
    };
  } catch {
    return fallback;
  }
}
