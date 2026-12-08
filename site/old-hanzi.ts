/**
 * Earlier hanzi one by one (濞 → 鼻), from the words the lists write with other hanzi than before
 * (SiteIndex.oldHanzi): for the 單字 pages and 字卡, and to look up a query as it is written now.
 */
import { getOr, pushTo } from "../src/collections.ts";
import type { SiteIndex } from "../src/site-data.ts";

/** A hanzi written for another: the other one, the words (IDs) that changed so, and the latest year one did. */
export interface HanziChange {
  hanzi: string;
  words: number[];
  year: number;
}

export interface OldHanziTable {
  /** earlier hanzi → what is written now; most words first */
  now: Map<string, HanziChange[]>;
  /** present hanzi → what was written before; most words first */
  before: Map<string, HanziChange[]>;
  /** hanzi the latest lists write in some word or wording */
  inUse: Set<string>;
  /** others the latest examples write (型) */
  inExamples: Set<string>;
}

export function oldHanziTable(index: Pick<SiteIndex, "words" | "oldHanzi" | "extraWords"> & Partial<Pick<SiteIndex, "exampleHanzi">>): OldHanziTable {
  const hanziOf = new Map(index.words.map((w) => [w[0], w[1]]));
  const pairs = new Map<string, { old: string; now: string; words: Set<number>; year: number }>();
  for (const [id, hanzi, , years, another] of index.oldHanzi) {
    if (another) continue;
    const a = [...hanzi];
    const b = [...(hanziOf.get(id) ?? "")];
    if (a.length !== b.length) continue;
    a.forEach((old, i) => {
      const now = b[i]!;
      if (old === now) return;
      const p = getOr(pairs, `${old}${now}`, () => ({ old, now, words: new Set<number>(), year: 0 }));
      p.words.add(id);
      p.year = Math.max(p.year, ...years);
    });
  }
  const now = new Map<string, HanziChange[]>();
  const before = new Map<string, HanziChange[]>();
  // Stable: pairs of as many words stay in word order.
  for (const p of [...pairs.values()].sort((x, y) => y.words.size - x.words.size)) {
    pushTo(now, p.old, { hanzi: p.now, words: [...p.words], year: p.year });
    pushTo(before, p.now, { hanzi: p.old, words: [...p.words], year: p.year });
  }
  const inUse = new Set<string>();
  for (const w of index.words) for (const h of [w[1], ...w[4].map(([, x]) => x)]) for (const c of h) inUse.add(c);
  for (const [, h] of index.extraWords ?? []) for (const c of h) inUse.add(c);
  return { now, before, inUse, inExamples: new Set(index.exampleHanzi) };
}

/**
 * What is written now for an earlier hanzi as a rule, without what only a few words have instead:
 * 着 is 著 (94 words), not 到 (達到).
 */
export function presentHanzi(t: OldHanziTable, old: string): HanziChange[] {
  const all = t.now.get(old) ?? [];
  return all.filter((x) => x.words.length * 10 > all[0]!.words.length);
}

/** Words that must have changed for a hanzi by itself, with no other hanzi to tell the word by, to be taken as the present one. */
export const RULE_WORDS = 3;
const MAX_REWRITES = 8;

/**
 * The query as written now: its hanzi the lists no longer write replaced by those written instead
 * (流濞血 → 流鼻血); a hanzi with several gives each. Hanzi still in use stay: 成 became 誠 in some
 * words only. A hanzi alone has no other hanzi to tell the right words by, so only for one that
 * changed in several (着 → 著, not 坊 → 房, of 藥坊 only). None when nothing changes.
 */
export function rewriteQuery(t: OldHanziTable, query: string): string[] {
  const q = query.trim();
  const hs = [...q];
  let out = [""];
  for (const c of hs) {
    const news = t.inUse.has(c) ? [] : presentHanzi(t, c).filter((x) => hs.length > 1 || x.words.length >= RULE_WORDS).map((x) => x.hanzi);
    out = out.flatMap((s) => (news.length ? news : [c]).map((n) => s + n)).slice(0, MAX_REWRITES);
  }
  return out.filter((s) => s !== q);
}
