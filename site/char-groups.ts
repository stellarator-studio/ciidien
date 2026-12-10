/**
 * The readings of one hanzi (chars.json) put together across dialects: readings that read the same
 * words make a group, one sound of the hanzi in each dialect that has it (行 hangˇ 四縣, hang 海陸,
 * hangˋ 詔安 … for 行路, 旅行; hongˇ, hong, hongˋ … for 銀行, 行頭).
 *
 * 1. Alternatives first: two readings of one dialect and place that share most of their words
 *    (≥ 2 words and ≥ ALT_SHARE of the smaller) and sound alike are the list's a/b of the same
 *    words, one sound (出 詔安 chidˊ/chudˊ; not 值 四縣 ciid/dad, each another dialects' sound).
 *    Two readings of a place that are one sound spelt two ways (`SameSound`: 大埔 梳 siiˊ, 超陰平
 *    the 單字調 of 陰平, beside sii+) go together whatever words they read.
 * 2. A place's reading that is its dialect's base reading as well (六堆 hangˇ beside 四縣 hangˇ)
 *    goes with that reading.
 * 3. Then, greedily, the two groups with the best score are joined, as long as the group they
 *    make has no two readings (alternatives apart) of the same dialect and place. Two readings
 *    score the number of words they share, weighed by how alike they sound (`ReadingSimilarity`):
 *    initials, finals and tones that correspond as the lists mostly have them (四縣 siiˋ with 海陸
 *    shiˊ: s with sh, 上聲 with 陰平 …; readingCorrespondence); two groups, the sum of their
 *    readings' scores (壞 四縣 fai goes with 海陸 fai+, 大埔 faiˋ … rather than faiˋ, which shares
 *    more words with 詔安 fai alone). Readings sharing no word stay apart.
 * 4–5. (below) Readings of a dialect change places, and one left alone joins the group it scores most with.
 * 6. With `joinApart`, groups of no common place that sound as one are joined, whatever words they
 *    read (胭 饒平 rhienˇ of 胭脂水粉 with 四縣 ienˊ, 海陸 rhanˋ … of 胭脂): a group scores, for each two
 *    of its places, their most alike readings' similarity less JOIN_THRESHOLD, and for each place
 *    JOIN_WORD for each word it reads with the group's other places; two groups are joined, best
 *    first, while the group they make scores more than the two.
 * 7. With `attachAlone` (by default as `joinApart`), a place's readings left alone that read only words a group of more places
 *    reads join that group, beside the place's reading there if any (又讀, 例外).
 * 8. With `regroupAcross`, instead of 7, the groups are rearranged across the words by how their readings
 *    correspond (char-regroup.ts).
 */
import { getOr, pushTo } from "../src/collections.ts";
import type { DialectId } from "../src/model.ts";
import { learnCorrespondence, readingParts, syllableKey, type CorrespondenceData, type PartCounts } from "../src/sound-correspondence.ts";
import { regroup } from "./char-regroup.ts";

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
/** Whether two readings of one place are one sound in two spellings or tones of one (大埔 siiˊ, sii+). */
export type SameSound = (a: CharReading, b: CharReading) => boolean;

const ALT_SHARE = 0.7;
/** Step 6: what a pair of places' similarity must pass to count for a group, and what a word shared counts. */
const JOIN_THRESHOLD = 0.4;
const JOIN_WORD = 1;
/** Alternatives sound alike: the same initial or final (SAME_PART) at least. */
const ALIKE = 0.7;

export function groupReadings(
  rows: CharReading[],
  similarity: ReadingSimilarity = () => 1,
  sameSound: SameSound = () => false,
  joinApart = false,
  attachAlone = joinApart,
  regroupAcross = false,
): CharGroup[] {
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
      if (a === b) continue;
      if ((s >= 2 && s >= ALT_SHARE * Math.min(sets[i]!.size, sets[j]!.size) && similarity(rows[i]!, rows[j]!) >= ALIKE) || sameSound(rows[i]!, rows[j]!))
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

  // 4. Joined best first, a reading can take a place's seat in a group that another reading of the
  // place reads more of (話: 饒平 va, of 毋敢話 only, before vaˊ of 話著, 勸話, 話, 毋敢話): two readings of
  // a dialect in different groups change places where the groups then score more and share more
  // words, not by the readings' likeness alone (格: 詔安 reads 性格, 及格 gaˊ too, so gaˊ goes with
  // giedˋ, geˊ of 破格 with gagˋ). Only the dialects'
  // own readings: a place's (六堆, 卓蘭 …) go by step 2. Readings with an alternative in their group stay.
  const pairScore = (i: number, j: number) => (key(i) === key(j) ? 0 : shared(i, j) * similarity(rows[i]!, rows[j]!));
  const pairWords = (i: number, j: number) => (key(i) === key(j) ? 0 : shared(i, j));
  const groupOf = new Map<number, number[]>();
  for (const is of members.values()) for (const i of is) groupOf.set(i, is);
  const alone = (i: number) => groupOf.get(i)!.filter((j) => key(j) === key(i)).length === 1;
  const sumIn = (f: (i: number, j: number) => number, i: number, g: number[], without: number) => g.reduce((s, j) => (j === without ? s : s + f(i, j)), 0);
  /** what changing i (in gi) and j (in gj) over gains: in score, and in words shared (both must grow) */
  const gain = (f: (i: number, j: number) => number, i: number, gi: number[], j: number, gj: number[]) =>
    sumIn(f, j, gi, i) - sumIn(f, i, gi, i) + sumIn(f, i, gj, j) - sumIn(f, j, gj, j);
  for (let changed = true, rounds = 0; changed && rounds < 10; rounds++) {
    changed = false;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const gi = groupOf.get(i)!;
        const gj = groupOf.get(j)!;
        if (i === j || rows[i]![1] || gi === gj || key(i) !== key(j) || !alone(i) || !alone(j)) continue;
        if (gain(pairScore, i, gi, j, gj) <= 1e-9 || gain(pairWords, i, gi, j, gj) <= 0) continue;
        gi[gi.indexOf(i)] = j;
        gj[gj.indexOf(j)] = i;
        groupOf.set(i, gj);
        groupOf.set(j, gi);
        changed = true;
      }
  }
  // 5. A reading that a change left alone joins the group it scores most with, as in step 3 (支 詔安 giˇ,
  // its seat taken by zhiˇ of 支票, 支出, with 四縣 giˊ and 大埔 gi+ of 支, 鐵支路).
  for (const g of new Set(groupOf.values())) {
    if (g.length !== 1) continue;
    const i = g[0]!;
    let best: [number, number[]] | undefined;
    for (const h of new Set(groupOf.values())) {
      if (h === g || !h.length || h.some((j) => key(j) === key(i))) continue;
      const x = sumIn(pairScore, i, h, -1);
      if (x > 1e-9 && (!best || x > best[0])) best = [x, h];
    }
    if (!best) continue;
    best[1].push(i);
    g.length = 0;
    groupOf.set(i, best[1]);
  }

  let groups = [...members.values()].filter((is) => is.length);

  // 6. groups that sound as one, joined
  if (joinApart) {
    const score = (g: number[]) => {
      const byPlace = new Map<string, number[]>();
      for (const i of g) pushTo(byPlace, key(i), i);
      const ps = [...byPlace.values()];
      let s = 0;
      for (let a = 0; a < ps.length; a++) {
        for (let b = a + 1; b < ps.length; b++) {
          let best = 0;
          for (const i of ps[a]!) for (const j of ps[b]!) best = Math.max(best, similarity(rows[i]!, rows[j]!));
          s += best - JOIN_THRESHOLD;
        }
        const others = new Set<number>();
        for (let b = 0; b < ps.length; b++) if (b !== a) for (const j of ps[b]!) for (const id of sets[j]!) others.add(id);
        const mine = new Set<number>();
        for (const i of ps[a]!) for (const id of sets[i]!) if (others.has(id)) mine.add(id);
        s += JOIN_WORD * mine.size;
      }
      return s;
    };
    const apart = (g: number[], h: number[]) => !g.some((i) => h.some((j) => key(i) === key(j)));
    for (;;) {
      let best: [number, number, number] | undefined;
      for (let a = 0; a < groups.length; a++)
        for (let b = a + 1; b < groups.length; b++) {
          if (!apart(groups[a]!, groups[b]!)) continue;
          const gain = score([...groups[a]!, ...groups[b]!]) - score(groups[a]!) - score(groups[b]!);
          if (gain > 1e-9 && (!best || gain > best[0])) best = [gain, a, b];
        }
      if (!best) break;
      const [, a, b] = best;
      groups = groups.flatMap((g, k) => (k === a ? [[...g, ...groups[b]!]] : k === b ? [] : [g]));
    }

  }

  if (regroupAcross) {
    // 8. (char-regroup.ts) instead of 7
    const at = new Map(rows.map((r, i) => [r, i]));
    groups = regroup(groups.map((g) => g.map((i) => rows[i]!)), similarity).map((g) => g.map((r) => at.get(r)!));
  } else if (attachAlone) {
    // 7. A place's readings left alone whose words a group of more places all reads join it, as another
    // reading of the place there if it has one (掰 饒平 beˇ of 掰禾頭 beside baiˇ; 胭 饒平 rhanˇ of 胭脂水粉).
    const placesOf = (g: number[]) => new Set(g.map(key));
    const wordsOf = (g: number[]) => new Set(g.flatMap((i) => [...sets[i]!]));
    for (;;) {
      const lone = groups.findIndex((g) => {
        if (placesOf(g).size !== 1) return false;
        const w = wordsOf(g);
        return groups.some((h) => h !== g && placesOf(h).size > 1 && [...w].every((id) => wordsOf(h).has(id)));
      });
      if (lone < 0) break;
      const w = wordsOf(groups[lone]!);
      let best: [number, number] | undefined;
      groups.forEach((h, k) => {
        if (k === lone || placesOf(h).size < 2) return;
        const wh = wordsOf(h);
        if (![...w].every((id) => wh.has(id))) return;
        if (!best || wh.size > best[0]) best = [wh.size, k];
      });
      const k = best![1];
      groups = groups.flatMap((g, i) => (i === k ? [[...g, ...groups[lone]!]] : i === lone ? [] : [g]));
    }
  }

  return groups
    .map((is) => ({ ...asGroup(is.map((i) => rows[i]!)), first: Math.min(...is) }))
    .sort((a, b) => b.words.length - a.words.length || a.first - b.first)
    .map(({ readings, words }) => ({ readings, words }));
}

/** readings as a group: in dialect and variety order, a place's most used first; the words most read first */
function asGroup(rs: CharReading[]): CharGroup {
  const readings = [...rs].sort((a, b) => a[0] - b[0] || a[1] - b[1] || b[3].length - a[3].length);
  const count = new Map<number, number>();
  for (const r of readings) for (const id of new Set(r[3])) count.set(id, (count.get(id) ?? 0) + 1);
  // Map keeps first-seen order; the sort is stable.
  const words = [...count].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  return { readings, words };
}

/**
 * A correction of the grouping by hand (char-group-fixes.ts), readings named "place reading" (詔安 suˇ,
 * 饒平・卓蘭 lenˋ): `reading` goes to the group of `to`, or `alone`, or is in the group of `also` as well;
 * `odd`: it is an exception there (特殊).
 */
export interface GroupFix {
  reading: string;
  to?: string;
  alone?: true;
  also?: string;
  odd?: true;
}

/** `groups` corrected by `fixes` (readings named by `name`), and the readings the fixes call exceptions. Fixes of readings not there are passed over. */
export function applyGroupFixes(groups: CharGroup[], fixes: readonly GroupFix[], name: (r: CharReading) => string): { groups: CharGroup[]; odd: Set<CharReading> } {
  const gs = groups.map((g) => [...g.readings]);
  const odd = new Set<CharReading>();
  const find = (n: string) => {
    for (const g of gs) for (const r of g) if (name(r) === n) return [g, r] as const;
    return undefined;
  };
  for (const f of fixes) {
    const at = find(f.reading);
    if (!at) continue;
    const [from, r] = at;
    if (f.odd) odd.add(r);
    if (f.alone || f.to) {
      const to = f.to ? find(f.to)?.[0] : undefined;
      if (f.to && !to) continue;
      if (to === from) continue;
      from.splice(from.indexOf(r), 1);
      if (to) to.push(r);
      else gs.push([r]);
    } else if (f.also) {
      const to = find(f.also)?.[0];
      if (to && !to.includes(r)) to.push(r);
    }
  }
  return { groups: gs.filter((g) => g.length).map(asGroup), odd };
}

// ------------------------------------------------------------ how alike readings sound

/** Spellings put alike across dialects: 海陸 zh ch sh, 四縣 j q x before i, rh, 詔安 bb, ii. */
const INITIAL_ALIKE: Record<string, string> = { zh: "z", ch: "c", sh: "s", j: "z", q: "c", x: "s", rh: "", bb: "v" };

/** Weights where the correspondences are not known: the same letters, the same initial or final, neither; a tone pairing the lists seldom have. */
const SAME_LETTERS = 1;
const SAME_PART = 0.7;
const OTHER_LETTERS = 0.4;
const RARE_TONES = 0.3;
/** Below this share of a tone's pairings in the other dialect, a pairing is rare. */
const RARE_SHARE = 0.05;

/** A correspondence score this high or higher is as regular as any: similarity 1. */
const REGULAR = 0.6;
/** The least similarity of two readings of different places whose correspondences are known. */
const FLOOR = 0.05;
/** Below this, a reading corresponds to none of its group's (special readings, contractions, errors). */
const IRREGULAR = 0.12;
/**
 * …and a rare syllable of its place, under this (院 詔安 innˇ, 刺 詔安 cagˋ, 垃 平鎮 la): of the readings
 * judged exceptions on the 單字分組判斷 page, 7 of 12 against 5 (.work/notes/sounds.md §7, 12-11).
 */
const IRREGULAR_RARE = 0.2;

/** How readings of the places correspond (readingCorrespondence). */
export interface ReadingCorrespondence {
  /** how alike two readings sound, the weight groupReadings gives the words they share */
  similarity: ReadingSimilarity;
  /**
   * Whether reading `r` of a group corresponds to the group's readings of other places as their
   * initials, finals and tones mostly do: false where it is far from all of them (院 詔安 innˇ beside
   * 四縣 ien, 海陸 rhanˇ …), undefined where that is not known.
   */
  regular: (r: CharReading, group: CharReading[]) => boolean | undefined;
  /** the score `regular` weighs (0–1), undefined where not known */
  regularity: (r: CharReading, group: CharReading[]) => number | undefined;
  /** whether the reading is a syllable few hanzi of its place read (CorrespondenceData.rare) */
  rareSyllable: (r: CharReading) => boolean;
  /** readings of one place with the same initial, final and tone (readingParts: 大埔 超陰平 is 陰平) */
  sameSound: SameSound;
}

/**
 * How readings correspond, by the correspondences learnt at build time (src/sound-correspondence.ts,
 * correspondence.json). Two readings of places whose correspondences are known score, for each of
 * initial, final and tone, sqrt(P(b | a) · P(a | b)), the three parts' geometric mean: high where
 * the parts go together as they mostly do, whatever their letters (四縣 siiˋ and 海陸 shiˊ), low where
 * they seldom do. Other places (美濃) fall back to letters as spelt, and tones by how often the
 * lists pair them between two dialects. Readings of one place (alternatives) are always compared by
 * their letters.
 */
export function readingCorrespondence(
  data: CorrespondenceData,
  dialects: readonly { id: DialectId }[],
  varietyName: (d: number, v: number) => string,
): ReadingCorrespondence {
  type Parts = { letters: string; initial: string; final: string; tone: string; I: string; F: string; T: string };
  const parsed = new Map<string, Parts | null>();
  const parts = ([d, v, r]: CharReading) =>
    getOr(parsed, `${d}|${v}|${r}`, () => {
      const p = readingParts(dialects[d]!.id, varietyName(d, v), r);
      if (!p) return null;
      const initial = INITIAL_ALIKE[p.I] ?? p.I;
      const final = p.F.replace(/^ii/, "i");
      return { letters: initial + final, initial, final, tone: `${d}|${p.T}`, ...p };
    });
  const place = ([d, v]: CharReading) => `${d}|${v}`;

  // the fallback: a dialect's tone with another's, against all its pairings with that dialect
  const totals = new Map<string, number>();
  for (const [ta, m] of Object.entries(data.tones))
    for (const [tb, n] of Object.entries(m)) {
      const k = `${ta}>${tb.split("|")[0]}`;
      totals.set(k, (totals.get(k) ?? 0) + n);
    }
  const share = (ta: string, tb: string, db: number) => (data.tones[ta]?.[tb] ?? 0) / (totals.get(`${ta}>${db}`) || 1);

  /** P(b | a), smoothed; a value never met: no evidence either way */
  const prob = (m: PartCounts, a: string, b: string) => {
    const x = m[a];
    if (!x) return 0.5;
    let total = 0;
    for (const n of Object.values(x)) total += n;
    return ((x[b] ?? 0) + 0.5) / (total + 1);
  };
  /** the correspondence score of readings of two places, undefined where it is not known */
  const correspondence = (a: CharReading, b: CharReading): number | undefined => {
    const ab = data.places[`${place(a)}>${place(b)}`];
    const ba = data.places[`${place(b)}>${place(a)}`];
    if (!ab || !ba) return undefined;
    const pa = parts(a);
    const pb = parts(b);
    if (!pa || !pb) return undefined;
    const part = (k: "I" | "F" | "T") => Math.sqrt(prob(ab[k], pa[k], pb[k]) * prob(ba[k], pb[k], pa[k]));
    return Math.cbrt(part("I") * part("F") * part("T"));
  };

  const similarity: ReadingSimilarity = (a, b) => {
    const pa = parts(a);
    const pb = parts(b);
    if (!pa || !pb) return 1;
    if (place(a) !== place(b)) {
      const c = correspondence(a, b);
      if (c !== undefined) return Math.max(FLOOR, Math.min(1, c / REGULAR));
    }
    const letters = pa.letters === pb.letters ? SAME_LETTERS : pa.initial === pb.initial || pa.final === pb.final ? SAME_PART : OTHER_LETTERS;
    // Places of one dialect: no pairings counted, tones not weighed.
    const rare = a[0] !== b[0] && Math.max(share(pa.tone, pb.tone, b[0]), share(pb.tone, pa.tone, a[0])) < RARE_SHARE;
    return letters * (rare ? RARE_TONES : 1);
  };

  const shares = (a: CharReading, b: CharReading) => {
    const ids = new Set(a[3]);
    return b[3].reduce((k, id) => (ids.has(id) ? k + 1 : k), 0);
  };
  const regularity = (r: CharReading, group: CharReading[]) => {
    // the scores with the group's readings of other places, weighed by the words shared
    let sum = 0;
    let weight = 0;
    for (const o of group) {
      if (o === r || place(o) === place(r)) continue;
      const n = shares(r, o);
      const c = n ? correspondence(r, o) : undefined;
      if (c === undefined) continue;
      sum += Math.log(Math.max(c, 1e-3)) * n;
      weight += n;
    }
    return weight ? Math.exp(sum / weight) : undefined;
  };
  const rare = new Map(Object.entries(data.rare ?? {}).map(([pl, ks]) => [pl, new Set(ks)]));
  const rareSyllable = (r: CharReading) => {
    const p = parts(r);
    return !!p && !!rare.get(place(r))?.has(syllableKey(p));
  };
  const regular = (r: CharReading, group: CharReading[]) => {
    const x = regularity(r, group);
    return x === undefined ? undefined : x >= (rareSyllable(r) ? IRREGULAR_RARE : IRREGULAR);
  };

  const sameSound: SameSound = (a, b) => {
    if (place(a) !== place(b) || a[2] === b[2]) return false;
    const pa = parts(a);
    const pb = parts(b);
    return !!pa && !!pb && pa.I === pb.I && pa.F === pb.F && pa.T === pb.T;
  };

  return { similarity, regular, regularity, rareSyllable, sameSound };
}

/** How alike readings sound, the correspondences learnt from `chars` (scripts and tests; the site loads them learnt). */
export const readingSimilarity = (
  chars: Record<string, CharReading[]>,
  dialects: readonly { id: DialectId }[],
  varietyName: (d: number, v: number) => string,
): ReadingSimilarity => readingCorrespondence(learnCorrespondence(chars, dialects, varietyName), dialects, varietyName).similarity;
