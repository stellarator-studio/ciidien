/**
 * Cross-dialect merging.
 *
 * - Concept: entries of one year with the same (level, code) — the same meaning in every dialect.
 * - Word: within a concept, the dialects whose main headword is written with the same hanzi.
 *
 * Word IDs (data/ids.tsv) are keyed by `wordKey`.
 */
import { DIALECTS, type DialectId, type Entry, type Level } from "./model.ts";

export interface Word {
  key: string;
  hanzi: string;
  /** dialects in DIALECTS order */
  dialects: DialectId[];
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
    for (const e of list) {
      const hanzi = headHanzi(e);
      let w = words.find((x) => x.hanzi === hanzi);
      if (!w) {
        w = { key: wordKey(key, hanzi), hanzi, dialects: [] };
        words.push(w);
      }
      w.dialects.push(e.dialect);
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
