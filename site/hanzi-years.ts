/**
 * 歷年用字: the hanzi the editions swapped for others (hanzi.json), every year together: a row for
 * two hanzi, whichever way they changed, and the rows sharing a hanzi (撩 ⇄ 鐐; 剮 → 剾, 拷 → 剾) a group.
 */
import { getOr, pushTo } from "../src/collections.ts";
import type { HanziYear } from "../src/site-data.ts";

export interface HanziPair {
  /** as last changed: `from` → `to` */
  from: string;
  to: string;
  /** changed both ways, in different years or words */
  both: boolean;
  /** edition → its changes: one, or one each way */
  years: Map<number, HanziYear[]>;
}

const changes = (p: HanziPair) => [...p.years.values()].flat();
const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
/** Back and forth first, then the most often changed, then the most words. */
const byPair = (a: HanziPair, b: HanziPair) => {
  const words = (p: HanziPair) => sum(changes(p).map((r) => r[3].length));
  return Number(b.both) - Number(a.both) || changes(b).length - changes(a).length || words(b) - words(a);
};

/**
 * The groups, by their first pair: hanzi changed back and forth before the others, then those changed
 * in the most years, then those of most words; in a group its pairs the same way. `hanzi`: only the group having it.
 */
export function hanziGroups(rows: HanziYear[], hanzi?: string): HanziPair[][] {
  const ofPair = new Map<string, HanziYear[]>();
  for (const r of rows) pushTo(ofPair, [r[1], r[2]].sort().join(""), r);
  const pairs = [...ofPair.values()].map((rs): HanziPair => {
    // The latest change names the pair, of one year's two the one of more words.
    const last = rs.reduce((a, b) => (b[0] > a[0] || (b[0] === a[0] && b[3].length > a[3].length) ? b : a));
    const years = new Map<number, HanziYear[]>();
    for (const r of rs) pushTo(years, r[0], r);
    return { from: last[1], to: last[2], both: rs.some((r) => r[1] !== last[1]), years };
  });

  /** hanzi → another of its group, up to the one that stands for it */
  const up = new Map<string, string>();
  const root = (c: string): string => {
    const u = up.get(c);
    return u === undefined ? c : root(u);
  };
  for (const p of pairs) {
    const [a, b] = [root(p.from), root(p.to)];
    if (a !== b) up.set(a, b);
  }
  const groups = new Map<string, HanziPair[]>();
  for (const p of pairs) getOr(groups, root(p.from), () => []).push(p);

  return [...groups.values()]
    .filter((g) => hanzi === undefined || g.some((p) => p.from === hanzi || p.to === hanzi))
    .map((g) => g.sort(byPair))
    .sort((a, b) => byPair(a[0]!, b[0]!));
}

/**
 * The hanzi a variant writing has instead of its word's, each once, in order (否性地（歹性地）: 否, 歹;
 * 燥燥（焦焦）: 燥, 焦; 阿腦（安哢）: 阿腦, 安哢).
 */
export function variantHanzi(word: string, variant: string): [string, string] {
  const a = [...word];
  const b = [...variant];
  const from: string[] = [];
  const to: string[] = [];
  a.forEach((c, i) => {
    if (c === b[i]) return;
    if (!from.includes(c)) from.push(c);
    if (b[i] !== undefined && !to.includes(b[i]!)) to.push(b[i]!);
  });
  return [from.join(""), to.join("")];
}
