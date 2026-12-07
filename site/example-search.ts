/**
 * Full-text search over the example sentences (examples.json): the hanzi of the Hakka text, or
 * the words of its Mandarin translation. A query with 「…」 matches its parts in order with one to
 * twelve hanzi between, as text analysis does (「緊…緊…」 finds 「若妹緊大緊靚」).
 */
import type { SiteExample } from "../src/site-data.ts";

const ELLIPSIS = "…";
/** What a pattern's 「…」 stands for: one to twelve hanzi, as in text analysis (site/analyze.ts). */
const GAP = /^[\p{Script=Han}\u{E000}-\u{F8FF}]{1,12}$/u;

/** A query as matched: 「...」 and 「⋯」 typed for 「…」, a 「…」 at either end left out. */
export const normalizeQuery = (q: string) => q.trim().replace(/\.{2,}|⋯+|…+/g, ELLIPSIS).replace(/^…+|…+$/g, "");

/**
 * Where `q` is in `text` (UTF-16 [start, end) ranges, in order): every occurrence; for a pattern
 * (「緊…緊」) its parts, in order, each gap one to twelve hanzi.
 */
export function matchRanges(text: string, q: string): [number, number][] {
  const parts = q.split(ELLIPSIS).filter(Boolean);
  if (!parts.length) return [];
  const out: [number, number][] = [];
  let at = 0;
  for (;;) {
    const start = text.indexOf(parts[0]!, at);
    if (start < 0) return out;
    const found: [number, number][] = [[start, start + parts[0]!.length]];
    for (const p of parts.slice(1)) {
      const prevEnd = found.at(-1)![1];
      // The nearest is the only one: a later one has the same gap and more.
      const i = text.indexOf(p, prevEnd + 1);
      if (i < 0 || !GAP.test(text.slice(prevEnd, i))) break;
      found.push([i, i + p.length]);
    }
    if (found.length === parts.length) {
      out.push(...found);
      at = found.at(-1)![1];
    } else at = start + 1;
  }
}

/** Whether `text` has `q` (as matchRanges). */
export const contains = (text: string, q: string) => matchRanges(text, q).length > 0;

export interface ExampleHit {
  example: SiteExample;
  /** where the query is in the text, and in the translation */
  inText: [number, number][];
  inTranslation: [number, number][];
}

/** The ranges of several searches of one text as one list: in order, those overlapping joined. */
function joinRanges(rs: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const [a, b] of rs.sort((x, y) => x[0] - y[0])) {
    const last = out.at(-1);
    if (last && a < last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

export interface ExampleFilter {
  /** level of a concept */
  levelOf: (ci: number) => number;
  /** empty = no filter */
  levels: Set<number>;
  dialects: Set<number>;
}

/**
 * Examples having the query, those with it in the Hakka text first, then those with it only in the
 * translation; each part by level, then in concept order. `rewritten`: the query as written now
 * (site/old-hanzi.ts), looked for in the Hakka text too (頓着 finds 頓著).
 */
export function searchExamples(examples: SiteExample[], query: string, f: ExampleFilter, rewritten: string[] = []): ExampleHit[] {
  const q = normalizeQuery(query);
  if (!q) return [];
  const qs = [q, ...rewritten.map(normalizeQuery)];
  const dialectMask = [...f.dialects].reduce((m, d) => m | (1 << d), 0);
  const inText: ExampleHit[] = [];
  const inTranslation: ExampleHit[] = [];
  for (const x of examples) {
    if (dialectMask && !(x[1] & dialectMask)) continue;
    if (f.levels.size && !f.levels.has(f.levelOf(x[0]))) continue;
    const t = qs.length > 1 ? joinRanges(qs.flatMap((s) => matchRanges(x[2], s))) : matchRanges(x[2], q);
    const tr = matchRanges(x[3], q);
    if (t.length) inText.push({ example: x, inText: t, inTranslation: tr });
    else if (tr.length) inTranslation.push({ example: x, inText: t, inTranslation: tr });
  }
  // Stable: concept order within a level.
  const byLevel = (a: ExampleHit, b: ExampleHit) => f.levelOf(a.example[0]) - f.levelOf(b.example[0]);
  return [...inText.sort(byLevel), ...inTranslation.sort(byLevel)];
}

/** Dialect indices of an example's dialect bits. */
export const dialectsOfBits = (bits: number) => [...Array(31).keys()].filter((d) => bits & (1 << d));
