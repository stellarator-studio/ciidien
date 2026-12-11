/** Client-side search over merged words. */
import { getOr, pushTo } from "../src/collections.ts";
import { hanziLength, pinyinAlternatives, toneless } from "../src/notation.ts";
import type { IndexWord, SiteIndex } from "../src/site-data.ts";

/** Level filter value for words not on the certified list (they have no level of their own). */
export const UNLEVELED = -1;
/** The level of the words this site adds (SiteIndex.extraWords): on no list, after UNLEVELED. */
export const SUPPLEMENT = -2;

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
  /** the notes under its concepts' meanings (SiteIndex.conceptNotes): found by, after the gloss */
  notes: string;
  /** [dialect index, " syl syl " (tones removed, one per alternative)] */
  pinyin: [number, string][];
  /** [dialect index, hanzi]: the headword's earlier hanzi (SiteIndex.oldHanzi) */
  old: [number, string][];
}

export interface Hit {
  word: IndexWord;
  level: number;
  score: number;
  via: "headword" | "variant" | "old" | "pinyin" | "gloss";
  /** for `old`: the earlier hanzi that matched; for `variant`: the other wording that did */
  old?: string;
  /** found by the query as written now (Searcher's `rewrite`): 鼻公 for 濞公 */
  rewritten?: string;
}

/**
 * The readings of a romanisation for search (pinyinAlternatives, `length` = the hanzi count), tones
 * removed, each with a space before and after.
 */
export function readings(pinyin: string, length: number, limit = 16): string[] {
  const plain = /[、，,]/.test(pinyin) ? pinyin.replace(/[、，,]/g, " ") : pinyin;
  // Most readings have no alternatives (the search index is built from some 40,000 of them at
  // start-up, so this path is kept cheap).
  if (!plain.includes("/")) return [` ${toneless(plain)} `];
  return pinyinAlternatives(plain, length, limit)
    .slice(0, limit)
    .map((r) => ` ${toneless(r)} `);
}

/**
 * The search index in batches of `size` words, so it can be built a little at a time while the
 * browser is idle instead of in one long task at start-up.
 */
export function* indexBatches(index: SiteIndex, size = 500): Generator<Indexed[]> {
  // Headwords of a local variety only (六堆「鴨胲仔」) are on the certified list too, and wordings in
  // （） beside a headword (屁（屁卵）), with the level of the concepts they are in.
  const varietyHeads = new Set(index.varietyRows.filter((r) => r[5]).map((r) => r[3]));
  const synonymConcepts = new Map<number, number[]>();
  for (const [ci, , , id] of index.synonymRows) pushTo(synonymConcepts, id, ci);
  const old = new Map<number, [number, string][]>();
  for (const [id, hanzi, ds] of index.oldHanzi) for (const d of ds) pushTo(old, id, [d, hanzi]);
  const notesOf = new Map<number, string>();
  for (const [ci, , text] of index.conceptNotes ?? []) notesOf.set(ci, notesOf.has(ci) ? `${notesOf.get(ci)}\n${text}` : text);
  // The site's homographs (槓 of 「兩槓𣛮」) have a gloss of their own.
  const ownGloss = new Map(index.mentionGlosses);
  const partsOf = new Map<string, string[]>();
  const parts = (gloss: string) => getOr(partsOf, gloss, () => gloss.split(/[，、；;。．\s（）()「」]+/).filter(Boolean));
  const item = (w: IndexWord): Indexed => {
    const certified = w[5].length > 0 || varietyHeads.has(w[0]) || synonymConcepts.has(w[0]);
    const concepts = [...new Set([w[2], ...(w[8] ?? []).map(([c]) => c), ...(synonymConcepts.get(w[0]) ?? [])])].map((c) => index.concepts[c]!);
    const levels = certified ? [...new Set(concepts.map(([l]) => l))] : [];
    const gloss = ownGloss.get(w[0]) ?? [...new Set(concepts.map(([, , , g]) => g))].join("\n");
    const length = hanziLength(w[1]);
    const pinyin: [number, string][] = [];
    for (const [d, p] of w[3]) for (const r of readings(p, length)) pinyin.push([d, r]);
    const dialects = [...new Set([...w[3].map(([d]) => d), ...(w[6] ?? []), ...(w[8] ?? []).flatMap(([, , m]) => m)])];
    // Only certified words are found by their gloss: the others share it with their headword.
    const glossText = certified ? gloss : "";
    const notes = certified ? [...new Set([w[2], ...(w[8] ?? []).map(([c]) => c)])].map((c) => notesOf.get(c) ?? "").join("\n") : "";
    return { w, level: certified ? Math.min(...levels) : UNLEVELED, levels, dialects, gloss: glossText, glossParts: parts(glossText), notes, pinyin, old: old.get(w[0]) ?? [] };
  };
  for (let i = 0; i < index.words.length; i += size) yield index.words.slice(i, i + size).map(item);
}

const HAS_LATIN = /[a-z]/i;

/** `dialects` and `levels` empty = no filter; `levels` may include UNLEVELED. */
export function search(items: Indexed[], query: string, levels: Set<number>, dialects: Set<number>, limit = 200): { hits: Hit[]; total: number } {
  const { hits, total } = searchAll(items, query, levels, dialects);
  return { hits: hits.slice(0, limit), total };
}

/** Every hit, ranked, with the items they came from (a narrower query searches only those). */
function searchAll(items: Indexed[], query: string, levels: Set<number>, dialects: Set<number>): { hits: Hit[]; total: number; matched: Indexed[] } {
  const q = query.trim();
  if (!q) return { hits: [], total: 0, matched: [] };
  const okDialect = (d: number) => dialects.size === 0 || dialects.has(d);
  const hits: Hit[] = [];
  const matched: Indexed[] = [];
  const latin = HAS_LATIN.test(q);
  const qp = ` ${toneless(q)}`;
  for (const it of items) {
    if (levels.size && !(it.levels.length ? it.levels.some((l) => levels.has(l)) : levels.has(UNLEVELED))) continue;
    if (dialects.size && !it.dialects.some((d) => dialects.has(d))) continue;
    let score = Infinity;
    let via: Hit["via"] = "headword";
    let oldHit: string | undefined;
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
        if (s < score) [score, via, oldHit] = [s, "variant", alt];
      }
      // Earlier hanzi of the headword (濞 for 鼻): just after its other wordings.
      for (const [d, old] of it.old) {
        if (!okDialect(d)) continue;
        const s = old === q ? 1.5 : old.startsWith(q) ? 2.75 : old.includes(q) ? 3.75 : Infinity;
        if (s < score) [score, via, oldHit] = [s, "old", old];
      }
      if (score === Infinity) {
        if (it.glossParts.includes(q)) [score, via] = [4, "gloss"];
        else if (it.gloss.includes(q)) [score, via] = [5, "gloss"];
        else if (it.notes.includes(q)) [score, via] = [6, "gloss"];
      }
    }
    if (score < Infinity) {
      hits.push({ word: it.w, level: it.level, score, via, ...(via === "old" || via === "variant" ? { old: oldHit } : {}) });
      matched.push(it);
    }
  }
  // Certified words first among equal scores; level -1 (not certified) sorts after them.
  const rank = (l: number) => (l < 0 ? 99 : l);
  hits.sort((a, b) => a.score - b.score || rank(a.level) - rank(b.level) || a.word[1].length - b.word[1].length || a.word[0] - b.word[0]);
  return { hits, total: hits.length, matched };
}

/** What a query is matched as: toneless with a leading space for pinyin, as typed for hanzi. */
const queryKey = (q: string) => {
  const t = q.trim();
  return HAS_LATIN.test(t) ? `p ${toneless(t)}` : `h${t}`;
};

/**
 * Search as the user types. Every rule matches a substring of the query's key (headword, other
 * wording, earlier hanzi, gloss or toneless reading containing it), so when the key only grows,
 * with the same filters, the new hits are among the previous ones and only those are searched again.
 *
 * After them, what the query finds as written now (`rewrite`, site/old-hanzi.ts) and not as typed,
 * by hanzi only: its gloss is Mandarin, whose hanzi did not change. These are searched for in full.
 */
export class Searcher {
  private last?: { key: string; filters: string; matched: Indexed[] };

  constructor(
    private readonly items: Indexed[],
    private readonly rewrite: (q: string) => string[] = () => [],
  ) {}

  search(query: string, levels: Set<number>, dialects: Set<number>): { hits: Hit[]; total: number } {
    const key = queryKey(query);
    const filters = `${[...levels].sort()}|${[...dialects].sort()}`;
    const prev = this.last;
    const pool = prev && prev.filters === filters && key.startsWith(prev.key) ? prev.matched : this.items;
    const res = searchAll(pool, query, levels, dialects);
    this.last = query.trim() ? { key, filters, matched: res.matched } : undefined;
    const seen = new Set(res.hits.map((h) => h.word[0]));
    const more: Hit[] = [];
    for (const rewritten of this.rewrite(query)) {
      for (const h of searchAll(this.items, rewritten, levels, dialects).hits) {
        if (h.via === "gloss" || seen.has(h.word[0])) continue;
        seen.add(h.word[0]);
        more.push({ ...h, rewritten });
      }
    }
    return { hits: [...res.hits, ...more], total: res.total + more.length };
  }
}
