import type { Guide } from "../data/library";
import { saveFile } from "../services/backup";

export function guideToMarkdown(guide: Guide): string {
  const lines: string[] = [];
  lines.push(`# ${guide.title}`);
  if (guide.tags?.length) {
    lines.push("");
    lines.push(`Etiquetas: ${guide.tags.map((t) => `#${t}`).join(" ")}`);
  }
  if (guide.description.trim()) {
    lines.push("");
    lines.push(guide.description.trim());
  }
  for (const b of guide.blocks) {
    lines.push("");
    if (b.description.trim()) {
      lines.push(b.description.trim());
      lines.push("");
    }
    if (b.filename?.trim()) {
      lines.push(`**${b.filename.trim()}**`);
      lines.push("");
    }
    const fenceLang = b.language === "texto" ? "" : b.language;
    lines.push("```" + fenceLang);
    lines.push(b.code);
    lines.push("```");
  }
  lines.push("");
  return lines.join("\n");
}

export async function exportGuideMarkdown(guide: Guide) {
  const safeName = guide.title
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/gi, "-")
    .replace(/^-|-$/g, "") || "guia";
  await saveFile(
    `${safeName}.md`,
    guideToMarkdown(guide),
    guide.title,
    "text/markdown;charset=utf-8",
  );
}
