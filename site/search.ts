/** Client-side search over merged words. */
import { hanziLength, toneless } from "../src/notation.ts";
import type { IndexWord, SiteIndex } from "../src/site-data.ts";

export interface Indexed {
  w: IndexWord;
  /** lowest level of the word's concepts for certified words; -1 for synonyms, local wordings and gloss mentions */
  level: number;
  /** levels of every concept where it is a headword (empty when not certified) */
  levels: number[];
  /** dialects having the word in any role */
  dialects: number[];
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
  // " / " separates whole-form alternatives written in parentheses in the source.
  if (pinyin.includes(" / ")) return pinyin.split(" / ").flatMap((p) => readings(p, length, limit)).slice(0, limit);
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
  // Headwords of a local variety only (六堆「鴨胲仔」) are on the certified list too.
  const varietyHeads = new Set((index.varietyRows ?? []).filter((r) => r[5]).map((r) => r[3]));
  return index.words.map((w) => {
    const certified = w[5].length > 0 || varietyHeads.has(w[0]);
    const concepts = [w[2], ...(w[8] ?? []).map(([c]) => c)].map((c) => index.concepts[c]!);
    const levels = certified ? [...new Set(concepts.map(([l]) => l))] : [];
    const gloss = [...new Set(concepts.map(([, , , g]) => g))].join("\n");
    const length = hanziLength(w[1]);
    const pinyin: [number, string][] = [];
    for (const [d, p] of w[3]) for (const r of readings(p, length)) pinyin.push([d, r]);
    const dialects = [...new Set([...w[3].map(([d]) => d), ...(w[6] ?? []), ...(w[8] ?? []).flatMap(([, , m]) => m)])];
    // Only certified words are found by their gloss: the others share it with their headword.
    const glossText = certified ? gloss : "";
    return { w, level: certified ? Math.min(...levels) : -1, levels, dialects, gloss: glossText, glossParts: glossText.split(/[，、；;。．\s（）()「」]+/).filter(Boolean), pinyin };
  });
}

const HAS_LATIN = /[a-z]/i;

/** Level filter value for words not on the certified list (they have no level of their own). */
export const UNLEVELED = -1;

/** `dialects` and `levels` empty = no filter; `levels` may include UNLEVELED. */
export function search(items: Indexed[], query: string, levels: Set<number>, dialects: Set<number>, limit = 200): { hits: Hit[]; total: number } {
  const q = query.trim();
  if (!q) return { hits: [], total: 0 };
  const okDialect = (d: number) => dialects.size === 0 || dialects.has(d);
  const hits: Hit[] = [];
  const latin = HAS_LATIN.test(q);
  const qp = ` ${toneless(q)}`;
  for (const it of items) {
    if (levels.size && !(it.levels.length ? it.levels.some((l) => levels.has(l)) : levels.has(UNLEVELED))) continue;
    if (dialects.size && !it.dialects.some((d) => dialects.has(d))) continue;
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
  // Certified words first among equal scores; level -1 (not certified) sorts after them.
  const rank = (l: number) => (l < 0 ? 99 : l);
  hits.sort((a, b) => a.score - b.score || rank(a.level) - rank(b.level) || a.word[1].length - b.word[1].length || a.word[0] - b.word[0]);
  return { hits: hits.slice(0, limit), total: hits.length };
}
