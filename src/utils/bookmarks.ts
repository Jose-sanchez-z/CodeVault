// Netscape HTML bookmarks parser (Chrome/Firefox export) with strict http(s) validation.

export interface ParsedBookmark {
  title: string;
  url: string;
  note: string;
}

export function parseBookmarksHtml(html: string): ParsedBookmark[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");
  const anchors = Array.from(doc.querySelectorAll("a[href]"));
  const seen = new Set<string>();
  const out: ParsedBookmark[] = [];

  for (const a of anchors) {
    const rawHref = (a.getAttribute("href") || "").trim();
    if (!/^https?:\/\//i.test(rawHref)) continue;
    let validUrl = "";
    try {
      const parsed = new URL(rawHref);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") continue;
      validUrl = parsed.toString();
    } catch {
      continue;
    }
    if (seen.has(validUrl)) continue;
    seen.add(validUrl);
    const title = (a.textContent || "").trim() || new URL(validUrl).hostname;
    out.push({ title, url: validUrl, note: "" });
  }
  return out;
}
