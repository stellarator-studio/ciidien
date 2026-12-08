/**
 * The readings of one hanzi (chars.json) put together across dialects: readings that read the same
 * words make a group, one sound of the hanzi in each dialect that has it (行 hangˇ 四縣, hang 海陸,
 * hangˋ 詔安 … for 行路, 旅行; hongˇ, hong, hongˋ … for 銀行, 行頭).
 *
 * 1. Alternatives first: two readings of one dialect and place that share most of their words
 *    (≥ 2 words and ≥ ALT_SHARE of the smaller) and sound alike are the list's a/b of the same
 *    words, one sound (出 詔安 chidˊ/chudˊ; not 值 四縣 ciid/dad, each another dialects' sound).
 * 2. A place's reading that is its dialect's base reading as well (六堆 hangˇ beside 四縣 hangˇ)
 *    goes with that reading.
 * 3. Then, greedily, the two groups with the best score are joined, as long as the group they
 *    make has no two readings (alternatives apart) of the same dialect and place. Two readings
 *    score the number of words they share, weighed by how alike they sound (`ReadingSimilarity`):
 *    the same letters once the dialects' spellings are put alike, and tones that correspond as the
 *    lists mostly have them (四縣 上聲 with 海陸 上聲, not 陽去); two groups, the sum of their
 *    readings' scores (壞 四縣 fai goes with 海陸 fai+, 大埔 faiˋ … rather than faiˋ, which shares
 *    more words with 詔安 fai alone). Readings sharing no word stay apart.
 */
import { getOr, pushTo } from "../src/collections.ts";
import type { DialectId } from "../src/model.ts";
import { parseSyllable, toneOf, toneSystem } from "../src/phonology.ts";

/** One reading of chars.json: [dialect index, variety index (0 = base), reading, word IDs]. */
export type CharReading = [number, number, string, number[]];

export interface CharGroup {
  /** the group's readings, in dialect and variety order, a place's most used first */
  readings: CharReading[];
  /** the words read so, those read so in the most of the group's readings first, then in list order */
  words: number[];
}

/** How alike two readings of different places sound, as a weight for the words they share (0–1]. */
export type ReadingSimilarity = (a: CharReading, b: CharReading) => number;

const ALT_SHARE = 0.7;
/** Alternatives sound alike: the same initial or final (SAME_PART) at least. */
const ALIKE = 0.7;

export function groupReadings(rows: CharReading[], similarity: ReadingSimilarity = () => 1): CharGroup[] {
  const n = rows.length;
  const key = (i: number) => `${rows[i]![0]}|${rows[i]![1]}`;
  const parent = rows.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  /** per group (by its root): its places */
  const places = rows.map((_, i) => new Set([key(i)]));
  const fits = (a: number, b: number) => ![...places[b]!].some((k) => places[a]!.has(k));
  const union = (a: number, b: number) => {
    parent[b] = a;
    for (const k of places[b]!) places[a]!.add(k);
  };
  const sets = rows.map((r) => new Set(r[3]));
  const shared = (i: number, j: number) => {
    let s = 0;
    for (const id of sets[i]!) if (sets[j]!.has(id)) s++;
    return s;
  };

  // 1. alternatives: the same place, so joined without the place check
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      if (key(i) !== key(j)) continue;
      const s = shared(i, j);
      const a = find(i);
      const b = find(j);
      if (a !== b && s >= 2 && s >= ALT_SHARE * Math.min(sets[i]!.size, sets[j]!.size) && similarity(rows[i]!, rows[j]!) >= ALIKE)
        union(a, b);
    }

  // 2. a place reading as its base
  for (let i = 0; i < n; i++) {
    const [d, v, r] = rows[i]!;
    if (!v) continue;
    const base = rows.findIndex(([d2, v2, r2]) => d2 === d && v2 === 0 && r2 === r);
    if (base >= 0 && find(base) !== find(i) && fits(find(base), find(i))) union(find(base), find(i));
  }

  // 3. groups joined best first; a group's score with another is the sum of its readings' scores
  // with the other's, so a reading goes where most of a group reads its words, not where one
  // reading of the group happens to.
  const score = new Map<number, Map<number, number>>();
  const add = (a: number, b: number, x: number) => {
    const m = getOr(score, a, () => new Map<number, number>());
    m.set(b, (m.get(b) ?? 0) + x);
  };
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      if (key(i) === key(j)) continue;
      const s = shared(i, j);
      if (!s) continue;
      const a = find(i);
      const b = find(j);
      if (a === b) continue;
      const x = s * similarity(rows[i]!, rows[j]!);
      add(a, b, x);
      add(b, a, x);
    }
  for (;;) {
    let best: [number, number, number] | undefined;
    for (const [a, m] of score)
      for (const [b, x] of m) if (a < b && fits(a, b) && (!best || x > best[0])) best = [x, a, b];
    if (!best) break;
    const [, a, b] = best;
    union(a, b);
    // b's scores go to a
    for (const [c, x] of score.get(b) ?? []) {
      score.get(c)!.delete(b);
      if (c === a) continue;
      add(a, c, x);
      add(c, a, x);
    }
    score.delete(b);
    score.get(a)?.delete(b);
  }

  const members = new Map<number, number[]>();
  for (let i = 0; i < n; i++) pushTo(members, find(i), i);
  return [...members.values()]
    .map((is) => {
      const readings = is.map((i) => rows[i]!).sort((a, b) => a[0] - b[0] || a[1] - b[1] || b[3].length - a[3].length);
      const count = new Map<number, number>();
      for (const r of readings) for (const id of new Set(r[3])) count.set(id, (count.get(id) ?? 0) + 1);
      // Map keeps first-seen order; the sort is stable.
      const words = [...count].sort((a, b) => b[1] - a[1]).map(([id]) => id);
      return { readings, words, first: Math.min(...is) };
    })
    .sort((a, b) => b.words.length - a.words.length || a.first - b.first)
    .map(({ readings, words }) => ({ readings, words }));
}

// ------------------------------------------------------------ how alike readings sound

/** Spellings put alike across dialects: 海陸 zh ch sh, 四縣 j q x before i, rh, 詔安 bb, ii. */
const INITIAL_ALIKE: Record<string, string> = { zh: "z", ch: "c", sh: "s", j: "z", q: "c", x: "s", rh: "", bb: "v" };

/** Weights: the same letters, the same initial or final, neither; a tone pairing the lists seldom have. */
const SAME_LETTERS = 1;
const SAME_PART = 0.7;
const OTHER_LETTERS = 0.4;
const RARE_TONES = 0.3;
/** Below this share of a tone's pairings in the other dialect, a pairing is rare. */
const RARE_SHARE = 0.05;

/**
 * Similarity of readings from the readings of every hanzi: letters as spelt, tones by how often the
 * lists pair them between two dialects (the readings of a hanzi in the base places that share
 * words, weighed by the words shared).
 */
export function readingSimilarity(
  chars: Record<string, CharReading[]>,
  dialects: { id: DialectId }[],
  varietyName: (d: number, v: number) => string,
): ReadingSimilarity {
  const parsed = new Map<string, { letters: string; initial: string; final: string; tone: string } | null>();
  const parts = ([d, v, r]: CharReading) =>
    getOr(parsed, `${d}|${v}|${r}`, () => {
      const s = parseSyllable(r);
      const t = s && toneOf(toneSystem(dialects[d]!.id, varietyName(d, v)), s);
      if (!t) return null;
      const initial = INITIAL_ALIKE[s.initial] ?? s.initial;
      const final = s.final.replace(/^ii/, "i");
      return { letters: initial + final, initial, final, tone: `${d}|${t.name}` };
    });

  // tone of a dialect → tone of another → words shared
  const pairings = new Map<string, Map<string, number>>();
  const totals = new Map<string, number>();
  const pair = (ta: string, tb: string, db: number, n: number) => {
    const m = getOr(pairings, ta, () => new Map<string, number>());
    m.set(tb, (m.get(tb) ?? 0) + n);
    const tk = `${ta}>${db}`;
    totals.set(tk, (totals.get(tk) ?? 0) + n);
  };
  for (const rows of Object.values(chars)) {
    const base = rows.flatMap((r) => {
      const tone = r[1] ? undefined : parts(r)?.tone;
      return tone ? [{ d: r[0], tone, ids: r[3] }] : [];
    });
    base.forEach((b, i) => {
      if (!i) return;
      const ids = new Set(b.ids);
      for (const a of base.slice(0, i)) {
        const n = a.d === b.d ? 0 : a.ids.reduce((k, id) => (ids.has(id) ? k + 1 : k), 0);
        if (!n) continue;
        pair(a.tone, b.tone, b.d, n);
        pair(b.tone, a.tone, a.d, n);
      }
    });
  }
  const share = (ta: string, tb: string, db: number) => (pairings.get(ta)?.get(tb) ?? 0) / (totals.get(`${ta}>${db}`) || 1);

  return (a, b) => {
    const pa = parts(a);
    const pb = parts(b);
    if (!pa || !pb) return 1;
    const letters = pa.letters === pb.letters ? SAME_LETTERS : pa.initial === pb.initial || pa.final === pb.final ? SAME_PART : OTHER_LETTERS;
    // Places of one dialect: no pairings counted, tones not weighed.
    const rare = a[0] !== b[0] && Math.max(share(pa.tone, pb.tone, b[0]), share(pb.tone, pa.tone, a[0])) < RARE_SHARE;
    return letters * (rare ? RARE_TONES : 1);
  };
}
