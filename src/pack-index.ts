/**
 * index.json as stored: the concepts, words and list rows of SiteIndex by column instead of by row
 * (alike values side by side compress better, and parse as a few long arrays), with the numbers that
 * go up row by row as differences and the pinyin of the list rows, which is always one of the word's
 * readings, as its place there. About 30% smaller to download.
 */
import type { IndexConcept, IndexWord, SiteIndex, SynonymRow, VarietyRow } from "./site-data.ts";

/** One column per field. */
type Columns = unknown[][];

export interface PackedIndex extends Omit<SiteIndex, "concepts" | "words" | "varietyRows" | "synonymRows"> {
  concepts: Columns;
  /** IndexWord's fields; readings and alternative hanzi as "0ngiagˋ|1ngiag" (dialect index, text), 0 for a field left out */
  words: Columns;
  /** the rows' fields; the word as its place in `words`, the pinyin as its place in the word's readings */
  varietyRows: Columns;
  synonymRows: Columns;
}

const columns = (rows: readonly (readonly unknown[])[], n: number): Columns => Array.from({ length: n }, (_, i) => rows.map((r) => r[i] ?? 0));

const differences = (xs: number[]) => xs.map((x, i) => x - (xs[i - 1] ?? 0));
function sums(ds: number[]): number[] {
  let x = 0;
  return ds.map((d) => (x += d));
}

const packTexts = (texts: [number, string][]) => texts.map(([d, s]) => d + s).join("|");
/** Of some 54,000 readings at start-up, so without the arrays `split` makes. */
function unpackTexts(s: string): [number, string][] {
  const out: [number, string][] = [];
  for (let i = 0; i < s.length; ) {
    const end = s.indexOf("|", i);
    const to = end < 0 ? s.length : end;
    out.push([s.charCodeAt(i) - 48, s.slice(i + 1, to)]);
    i = to + 1;
  }
  return out;
}

export function packIndex(index: SiteIndex): PackedIndex {
  if (index.dialects.length > 10) throw new Error("packIndex: a dialect index is one digit");
  const words = columns(index.words, 9);
  words[0] = differences(index.words.map((w) => w[0]));
  words[2] = differences(index.words.map((w) => w[2]));
  words[3] = index.words.map((w) => packTexts(w[3]));
  words[4] = index.words.map((w) => packTexts(w[4]));
  const place = new Map(index.words.map((w, i) => [w[0], i]));
  const packRows = (rows: (VarietyRow | SynonymRow)[], n: number): Columns => {
    const cols = columns(rows, n);
    const at = rows.map((r) => place.get(r[3])!);
    cols[0] = differences(rows.map((r) => r[0]));
    cols[3] = differences(at);
    cols[4] = rows.map(([, d, , id, pinyin], i) => {
      const k = index.words[at[i]!]?.[3].findIndex(([x, p]) => x === d && p === pinyin) ?? -1;
      if (k < 0) throw new Error(`packIndex: ${pinyin} is not a reading of word ${id}`);
      return k;
    });
    return cols;
  };
  return { ...index, concepts: columns(index.concepts, 5), words, varietyRows: packRows(index.varietyRows, 6), synonymRows: packRows(index.synonymRows, 5) };
}

export function unpackIndex(packed: PackedIndex): SiteIndex {
  const [ids, hanzi, concepts, readings, others, ...rest] = packed.words as [number[], string[], number[], string[], string[], ...unknown[][]];
  const conceptOf = sums(concepts);
  const words = sums(ids).map((id, i) => {
    const w: unknown[] = [id, hanzi[i], conceptOf[i], unpackTexts(readings[i]!), unpackTexts(others[i]!)];
    for (const c of rest) {
      if (!c[i]) break;
      w.push(c[i]);
    }
    return w as unknown as IndexWord;
  });
  const unpackRows = <R>([cis, ds, bits, at, reading, ...more]: Columns): R[] => {
    const ci = sums(cis as number[]);
    return sums(at as number[]).map((a, i) => {
      const w = words[a]!;
      return [ci[i], ds![i], bits![i], w[0], w[3][reading![i] as number]![1], ...more.map((c) => c[i])] as R;
    });
  };
  const [levels, codes, categories, glosses, pos] = packed.concepts as [number[], string[], number[], string[], IndexConcept[4][]];
  return {
    ...packed,
    concepts: levels.map((l, i) => [l, codes[i]!, categories[i]!, glosses[i]!, pos[i]!]),
    words,
    varietyRows: unpackRows<VarietyRow>(packed.varietyRows),
    synonymRows: unpackRows<SynonymRow>(packed.synonymRows),
  };
}
