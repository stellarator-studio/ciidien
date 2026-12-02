/**
 * Cross-dialect merging.
 *
 * - Concept: entries of one year with the same (level, code) — the same meaning in every dialect.
 * - Word: within a concept, one written form (hanzi) and every dialect that has it:
 *   as main headword, as another wording of the entry (（）synonym, 【】local wording),
 *   or named only in the gloss (亦可說「…」). Only main headwords are on the certified
 *   word list; the other words carry no level or category of their own.
 *
 * Word IDs (data/ids.tsv) are keyed by `wordKey`.
 */
import { DIALECTS, type DialectId, type Entry, type Level } from "./model.ts";
import { hanziLength } from "./notation.ts";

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

/** On the certified word list: some dialect uses it as main headword. */
export const isCertified = (w: Word) => w.dialects.length > 0;

export interface Concept {
  key: string;
  year: number;
  level: Level;
  code: string;
  /** one entry per dialect, in DIALECTS order */
  entries: Entry[];
  words: Word[];
}

export const headHanzi = (e: Entry) => e.forms[0]?.hanzi ?? e.raw.headword;
export const conceptKey = (e: Pick<Entry, "year" | "level" | "code">) => `${e.year}:${e.level}:${e.code}`;
export const wordKey = (concept: string, hanzi: string) => `${concept}:${hanzi}`;

/** Sort key for 客委會 codes like "12-3" or "2-1762-ha". */
export function compareCodes(a: string, b: string): number {
  const pa = a.split("-");
  const pb = b.split("-");
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? "";
    const y = pb[i] ?? "";
    const nx = Number(x);
    const ny = Number(y);
    const d = x !== "" && y !== "" && !Number.isNaN(nx) && !Number.isNaN(ny) ? nx - ny : x.localeCompare(y);
    if (d) return d;
  }
  return 0;
}

const dialectOrder = new Map(DIALECTS.map((d, i) => [d.id, i]));

export function groupConcepts(entries: Entry[]): Concept[] {
  const byKey = new Map<string, Entry[]>();
  for (const e of entries) {
    const k = conceptKey(e);
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k)!.push(e);
  }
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
      for (const f of e.forms) if (f.hanzi !== head && hanziLength(f.hanzi) > 0) add(word(f.hanzi).alternates, e.dialect);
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
  return text
    .split("\n")
    .slice(1)
    .filter(Boolean)
    .map((line) => {
      const [id, key] = line.split("\t");
      return { id: Number(id), key: key! };
    });
}

export function formatIds(rows: IdRow[]): string {
  return ["id\tword", ...[...rows].sort((a, b) => a.id - b.id).map((r) => `${r.id}\t${r.key}`)].join("\n") + "\n";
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
