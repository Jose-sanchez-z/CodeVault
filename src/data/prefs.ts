import { reactive, watch } from "vue";

const PREFIX = "codevault.prefs.";

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* localStorage may be unavailable or full */
  }
}

export const CODE_THEMES = [
  { id: "dark-plus", label: "Dark+ (VS Code)", bg: "#1e1e1e", fg: "#d4d4d4" },
  { id: "one-dark-pro", label: "One Dark Pro", bg: "#282c34", fg: "#abb2bf" },
  { id: "monokai", label: "Monokai", bg: "#272822", fg: "#f8f8f2" },
  { id: "github-dark", label: "GitHub Dark", bg: "#0d1117", fg: "#e6edf3" },
  { id: "dracula", label: "Dracula", bg: "#282a36", fg: "#f8f8f2" },
  { id: "night-owl", label: "Night Owl", bg: "#011627", fg: "#d6deeb" },
] as const;

export type CodeThemeId = (typeof CODE_THEMES)[number]["id"];

export const CODE_FONTS = [
  { id: "jetbrains", label: "JetBrains Mono", family: "'JetBrains Mono', ui-monospace, monospace" },
  { id: "fira", label: "Fira Code", family: "'Fira Code', ui-monospace, monospace" },
  { id: "system", label: "Sistema (monoespaciada)", family: "ui-monospace, SFMono-Regular, Consolas, monospace" },
] as const;

export type CodeFontId = (typeof CODE_FONTS)[number]["id"];

export const AUTO_LOCK_OPTIONS = [
  { value: 1, label: "1 minuto" },
  { value: 2, label: "2 minutos" },
  { value: 5, label: "5 minutos" },
  { value: 15, label: "15 minutos" },
  { value: 0, label: "Nunca" },
] as const;

export interface Prefs {
  codeTheme: CodeThemeId;
  codeFont: CodeFontId;
  fontSize: number;
  lineWrap: boolean;
  lineNumbers: boolean;
  ligatures: boolean;
  showFavicons: boolean;
  vaultAutoLockMinutes: number;
  lastBackupAt: string | null;
}

const defaults: Prefs = {
  codeTheme: "dark-plus",
  codeFont: "jetbrains",
  fontSize: 14,
  lineWrap: false,
  lineNumbers: true,
  ligatures: true,
  showFavicons: false,
  vaultAutoLockMinutes: 5,
  lastBackupAt: null,
};

export const prefs = reactive<Prefs>({
  codeTheme: readJson<CodeThemeId>("codeTheme", defaults.codeTheme),
  codeFont: readJson<CodeFontId>("codeFont", defaults.codeFont),
  fontSize: readJson<number>("fontSize", defaults.fontSize),
  lineWrap: readJson<boolean>("lineWrap", defaults.lineWrap),
  lineNumbers: readJson<boolean>("lineNumbers", defaults.lineNumbers),
  ligatures: readJson<boolean>("ligatures", defaults.ligatures),
  showFavicons: readJson<boolean>("showFavicons", defaults.showFavicons),
  vaultAutoLockMinutes: readJson<number>(
    "vaultAutoLockMinutes",
    defaults.vaultAutoLockMinutes,
  ),
  lastBackupAt: readJson<string | null>("lastBackupAt", defaults.lastBackupAt),
});

for (const key of Object.keys(defaults) as (keyof Prefs)[]) {
  watch(
    () => prefs[key],
    (val) => writeJson(key, val),
  );
}

// Remember last variable values by variable name (Fase 4.2)
const VAR_PREFIX = "codevault.prefs.var.";
export function getSavedVar(name: string): string {
  try {
    return localStorage.getItem(VAR_PREFIX + name) ?? "";
  } catch {
    return "";
  }
}
export function saveVar(name: string, value: string) {
  try {
    if (value) localStorage.setItem(VAR_PREFIX + name, value);
    else localStorage.removeItem(VAR_PREFIX + name);
  } catch {
    /* ignore */
  }
}
export function clearSavedVar(name: string) {
  try {
    localStorage.removeItem(VAR_PREFIX + name);
  } catch {
    /* ignore */
  }
}
