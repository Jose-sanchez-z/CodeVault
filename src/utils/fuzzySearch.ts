// Pure fuzzy matcher & scorer without external libraries.

export function normalize(s: string): string {
  return s
    .toLocaleLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Returns a positive match score (> 0) or 0 if no match.
 * Exact substring scores highest, followed by ordered subsequence matching.
 */
export function fuzzyScore(text: string, query: string): number {
  const q = normalize(query.trim());
  if (!q) return 0;
  const t = normalize(text);
  if (!t) return 0;

  if (t === q) return 100;
  const idx = t.indexOf(q);
  if (idx !== -1) {
    // Earlier match & word boundary bonus
    const boundary = idx === 0 || /[\s/_.:-]/.test(t[idx - 1]) ? 12 : 0;
    return 60 + boundary + Math.max(0, 15 - idx);
  }

  // Multi-token AND match
  const tokens = q.split(/\s+/).filter(Boolean);
  if (tokens.length > 1) {
    let total = 0;
    for (const tok of tokens) {
      const s = fuzzyScore(t, tok);
      if (!s) return 0;
      total += s;
    }
    return total / tokens.length;
  }

  // Ordered subsequence match
  let qi = 0;
  let score = 0;
  let consecutive = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      consecutive++;
      score += 1 + consecutive * 1.5;
      qi++;
    } else {
      consecutive = 0;
    }
  }
  if (qi < q.length) return 0;
  return Math.min(45, score * (q.length / Math.max(q.length, t.length * 0.4)));
}

export function scoreGuide(
  guide: {
    title: string;
    description: string;
    tags?: string[];
    blocks: { code: string; description: string; filename?: string }[];
  },
  sectionName: string,
  query: string,
): number {
  const titleScore = fuzzyScore(guide.title, query) * 3.0;
  const tagScore = Math.max(
    0,
    ...(guide.tags || []).map((tag) => fuzzyScore(tag, query)),
  ) * 2.2;
  const secScore = fuzzyScore(sectionName, query) * 1.6;
  const descScore = fuzzyScore(guide.description, query) * 1.4;
  const codeScore = Math.max(
    0,
    ...guide.blocks.map((b) =>
      Math.max(
        fuzzyScore(b.code, query),
        fuzzyScore(b.description, query) * 1.1,
        fuzzyScore(b.filename || "", query) * 1.5,
      ),
    ),
  ) * 1.0;

  const best = Math.max(titleScore, tagScore, secScore, descScore, codeScore);
  if (!best) return 0;
  // Combine slightly so matches across multiple fields rank higher
  const bonus =
    (titleScore ? 5 : 0) +
    (tagScore ? 3 : 0) +
    (descScore ? 2 : 0) +
    (codeScore ? 1 : 0);
  return best + bonus;
}
