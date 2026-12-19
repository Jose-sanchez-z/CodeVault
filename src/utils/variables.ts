// VS Code-style variable parser for code blocks:
//   {{nombre}}
//   {{nombre:valor_por_defecto}}
//   {{nombre|opcion1|opcion2|opcion3}}

export interface TemplateVar {
  name: string;
  defaultValue: string;
  options: string[];
}

export const VAR_PATTERN = /\{\{\s*([^{}]+?)\s*\}\}/g;

export function parseVarToken(rawToken: string): TemplateVar {
  const token = rawToken.trim();
  const pipeIdx = token.indexOf("|");
  const colonIdx = token.indexOf(":");

  if (pipeIdx !== -1 && (colonIdx === -1 || pipeIdx < colonIdx)) {
    const parts = token.split("|").map((p) => p.trim());
    const name = parts[0];
    const options = parts.slice(1).filter(Boolean);
    return { name, defaultValue: options[0] ?? "", options };
  }
  if (colonIdx !== -1) {
    const name = token.slice(0, colonIdx).trim();
    const defaultValue = token.slice(colonIdx + 1).trim();
    return { name, defaultValue, options: [] };
  }
  return { name: token, defaultValue: "", options: [] };
}

export function extractVariables(code: string): TemplateVar[] {
  const map = new Map<string, TemplateVar>();
  for (const match of code.matchAll(VAR_PATTERN)) {
    const parsed = parseVarToken(match[1]);
    if (!parsed.name) continue;
    const prev = map.get(parsed.name);
    if (!prev) {
      map.set(parsed.name, parsed);
    } else {
      // Keep richer definition if the same variable appears again with options/default
      if (!prev.options.length && parsed.options.length) {
        map.set(parsed.name, parsed);
      } else if (!prev.defaultValue && parsed.defaultValue) {
        map.set(parsed.name, { ...prev, defaultValue: parsed.defaultValue });
      }
    }
  }
  return Array.from(map.values());
}

export function applyVariables(
  code: string,
  values: Record<string, string>,
): string {
  return code.replace(VAR_PATTERN, (original, rawToken: string) => {
    const { name, defaultValue } = parseVarToken(rawToken);
    if (name in values && values[name] !== "") return values[name];
    if (defaultValue !== "") return defaultValue;
    return original;
  });
}
