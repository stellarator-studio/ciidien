/**
 * Cross-dialect merging.
 *
 * - Concept: entries of one year with the same (level, code) — the same meaning in every dialect.
 * - Word: within a concept, one written form (hanzi) and every dialect that has it:
 *   as main headword, as another wording of the entry (（）synonym, 【】local wording),
 *   or named only in the gloss (亦可說「…」). A variant writing in （） (異寫, Form.variantOf) is
 *   no word of its own: it is the one it is beside. Only main headwords are on the certified
 *   word list; the other words carry no level or category of their own.
 *
 * Word IDs (data/ids.tsv) are keyed by `wordKey`.
 */
import { pushTo } from "./collections.ts";
import { textSimilarity } from "./link.ts";
import { compareCodes, DIALECTS, headHanzi, type DialectId, type Entry, type Level } from "./model.ts";
import { hanziLength } from "./notation.ts";
import { formatTsv, parseTsv } from "./tsv.ts";

export interface Word {
  key: string;
  hanzi: string;
  /** dialects using it as main headword, in DIALECTS order; empty = not on the certified list */
  dialects: DialectId[];
  /** dialects having it as another wording of their entry (synonym, local variety) */
  alternates: DialectId[];
  /** dialects naming it only in the gloss: no reading */
  mentionedBy: DialectId[];
}

export interface Concept {
  key: string;
  year: number;
  level: Level;
  code: string;
  /** one entry per dialect, in DIALECTS order */
  entries: Entry[];
  words: Word[];
}

export const conceptKey = (e: Pick<Entry, "year" | "level" | "code">) => `${e.year}:${e.level}:${e.code}`;
export const wordKey = (concept: string, hanzi: string) => `${concept}:${hanzi}`;

const dialectOrder = new Map(DIALECTS.map((d, i) => [d.id, i]));

/**
 * The entries of one place (level and code) by word. Mostly one; but 107 and 108 number each dialect
 * on its own (中高級 11-63: 四縣 頂分人, 海陸 頂香火), and a list may use a code twice (112 饒平 中級 5-33:
 * 蚊仔 and 生命). Together are entries with the same main hanzi or a gloss alike, or that went on to
 * the same later concept (`later`: one of it, if any).
 */
export function splitByWord(entries: Entry[], later: (e: Entry) => unknown): Entry[][] {
  const same = (a: Entry, b: Entry) =>
    headHanzi(a) === headHanzi(b) || textSimilarity(a.gloss, b.gloss) >= 0.4 || (later(a) !== undefined && later(a) === later(b));
  const groups: Entry[][] = [];
  for (const e of entries) {
    const mine = groups.filter((g) => g.some((x) => same(x, e)));
    const all = [...mine.flat(), e];
    const at = mine.length ? groups.indexOf(mine[0]!) : groups.length;
    groups[at] = entries.filter((x) => all.includes(x));
    for (const g of mine.slice(1)) groups.splice(groups.indexOf(g), 1);
  }
  return groups;
}

export function groupConcepts(entries: Entry[]): Concept[] {
  const byKey = new Map<string, Entry[]>();
  for (const e of entries) pushTo(byKey, conceptKey(e), e);
  const concepts: Concept[] = [];
  for (const [key, list] of byKey) {
    list.sort((a, b) => dialectOrder.get(a.dialect)! - dialectOrder.get(b.dialect)!);
    const words: Word[] = [];
    const word = (hanzi: string) => {
      let w = words.find((x) => x.hanzi === hanzi);
      if (!w) {
        w = { key: wordKey(key, hanzi), hanzi, dialects: [], alternates: [], mentionedBy: [] };
        words.push(w);
      }
      return w;
    };
    const add = (list: DialectId[], d: DialectId) => list.includes(d) || list.push(d);
    for (const e of list) add(word(headHanzi(e)).dialects, e.dialect);
    for (const e of list) {
      const head = headHanzi(e);
      // A variant writing (異寫, Form.variantOf) is the word it is beside, not a word of its own.
      for (const f of e.forms) if (f.hanzi !== head && !f.variantOf && hanziLength(f.hanzi) > 0) add(word(f.hanzi).alternates, e.dialect);
    }
    for (const e of list) {
      const known = new Set(e.forms.map((f) => f.hanzi));
      for (const hanzi of e.mentions ?? []) if (!known.has(hanzi)) add(word(hanzi).mentionedBy, e.dialect);
    }
    const first = list[0]!;
    concepts.push({ key, year: first.year, level: first.level, code: first.code, entries: list, words });
  }
  return concepts.sort((a, b) => a.year - b.year || a.level - b.level || compareCodes(a.code, b.code));
}

// ------------------------------------------------------------ ids.tsv

export interface IdRow {
  id: number;
  key: string;
}

export function parseIds(text: string): IdRow[] {
  return parseTsv<"id" | "word">(text).map((r) => ({ id: Number(r.id), key: r.word }));
}

export function formatIds(rows: IdRow[]): string {
  return formatTsv(["id", "word"], [...rows].sort((a, b) => a.id - b.id).map((r) => ({ id: r.id, word: r.key })));
}

/** Give every word without an ID the next free number, in concept order. Returns the number assigned. */
export function assignWordIds(concepts: Concept[], rows: IdRow[]): number {
  const known = new Set(rows.map((r) => r.key));
  let next = rows.reduce((m, r) => Math.max(m, r.id), 0) + 1;
  let added = 0;
  for (const c of concepts) {
    for (const w of c.words) {
      if (known.has(w.key)) continue;
      rows.push({ id: next++, key: w.key });
      known.add(w.key);
      added++;
    }
  }
  return added;
}
