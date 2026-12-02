/** Client-side search over merged words. */
import { hanziLength, toneless } from "../src/notation.ts";
import type { IndexWord, SiteIndex } from "../src/site-data.ts";

export interface Indexed {
  w: IndexWord;
  level: number;
  gloss: string;
  glossParts: string[];
  /** [dialect index, " syl syl " (tones removed, one per alternative)] */
  pinyin: [number, string][];
}

export interface Hit {
  word: IndexWord;
  level: number;
  score: number;
  via: "headword" | "variant" | "pinyin" | "gloss";
}

/**
 * Expand "/" alternatives into separate readings, tones removed:
 * per-syllable ("shed/shid vud" → "shed vud", "shid vud") or, when every part
 * has `length` syllables, whole forms ("lo sid/lo siid" → "lo sid", "lo siid").
 */
export function readings(pinyin: string, length: number, limit = 16): string[] {
  const plain = toneless(pinyin).replace(/[、，,]/g, " ");
  const whole = plain.split("/");
  if (whole.length > 1 && whole.every((w) => w.trim().split(/\s+/).length === length)) {
    return whole.map((w) => ` ${w.trim()} `);
  }
  let out = [""];
  for (const s of plain.split(" ").filter(Boolean)) {
    const alts = s.split("/").filter(Boolean);
    out = out.flatMap((prefix) => alts.map((a) => (prefix ? `${prefix} ${a}` : a))).slice(0, limit);
  }
  return out.map((r) => ` ${r} `);
}

export function buildIndex(index: SiteIndex): Indexed[] {
  return index.words.map((w) => {
    const [level, , , gloss] = index.concepts[w[2]]!;
    const length = hanziLength(w[1]);
    const pinyin: [number, string][] = [];
    for (const [d, p] of w[3]) for (const r of readings(p, length)) pinyin.push([d, r]);
    return { w, level, gloss, glossParts: gloss.split(/[，、；;。．\s（）()「」]+/).filter(Boolean), pinyin };
  });
}

const HAS_LATIN = /[a-z]/i;

/** `dialects` and `levels` empty = no filter. */
export function search(items: Indexed[], query: string, levels: Set<number>, dialects: Set<number>, limit = 200): { hits: Hit[]; total: number } {
  const q = query.trim();
  if (!q) return { hits: [], total: 0 };
  const okDialect = (d: number) => dialects.size === 0 || dialects.has(d);
  const hits: Hit[] = [];
  const latin = HAS_LATIN.test(q);
  const qp = ` ${toneless(q)}`;
  for (const it of items) {
    if (levels.size && !levels.has(it.level)) continue;
    if (dialects.size && !it.w[3].some(([d]) => dialects.has(d))) continue;
    let score = Infinity;
    let via: Hit["via"] = "headword";
    if (latin) {
      for (const [d, p] of it.pinyin) {
        if (!okDialect(d)) continue;
        if (p === `${qp} `) score = Math.min(score, 0);
        else if (p.startsWith(qp)) score = Math.min(score, 1);
        else if (p.includes(qp)) score = Math.min(score, 2);
      }
      via = "pinyin";
    } else {
      const h = it.w[1];
      if (h === q) score = 0;
      else if (h.startsWith(q)) score = 2;
      else if (h.includes(q)) score = 3;
      for (const [d, alt] of it.w[4]) {
        if (!okDialect(d)) continue;
        const s = alt === q ? 1 : alt.startsWith(q) ? 2.5 : alt.includes(q) ? 3.5 : Infinity;
        if (s < score) [score, via] = [s, "variant"];
      }
      if (score === Infinity) {
        if (it.glossParts.includes(q)) [score, via] = [4, "gloss"];
        else if (it.gloss.includes(q)) [score, via] = [5, "gloss"];
      }
    }
    if (score < Infinity) hits.push({ word: it.w, level: it.level, score, via });
  }
  hits.sort((a, b) => a.score - b.score || a.level - b.level || a.word[1].length - b.word[1].length || a.word[0] - b.word[0]);
  return { hits: hits.slice(0, limit), total: hits.length };
}
