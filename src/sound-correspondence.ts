/**
 * How the readings of the places correspond (correspondence.json), learnt from the readings of
 * every hanzi (chars.json) once at build time, for site/char-groups.ts to group a hanzi's readings
 * by: two places' initials, finals and tones go together as the lists mostly have them (四縣 s with
 * 海陸 s or sh, 四縣 陰平 with 海陸 陰平).
 *
 * - `places`: for two places, each hanzi both read one way only, in a word they share, counts its
 *   initial, final and tone in the one with those in the other. Only places with MIN_CHARS such
 *   hanzi or more (not 美濃).
 * - `tones`: for two dialects' base places, the tones of the readings of a hanzi that share words,
 *   weighed by the words shared: where `places` says nothing.
 */
import type { DialectId } from "./model.ts";
import { parseSyllable, toneOf, toneSystem } from "./phonology.ts";
import type { SiteChars } from "./site-data.ts";

/** Counts of one part: its value in one place → its value in the other → hanzi. */
export type PartCounts = Record<string, Record<string, number>>;

export interface PlaceCorrespondence {
  /** hanzi counted */
  n: number;
  /** initials ("" = none), finals, tones by name */
  I: PartCounts;
  F: PartCounts;
  T: PartCounts;
}

export interface CorrespondenceData {
  /** "d|v>d|v" (dialect and variety indexes of chars.json) → the counts, from the first to the second */
  places: Record<string, PlaceCorrespondence>;
  /** "d|tone" → "d|tone" → words shared, base places of two dialects */
  tones: PartCounts;
  /**
   * "d|v" → the place's rare syllables, "initial|final|tone" that RARE_SYLLABLE hanzi at most read so
   * (院 詔安 innˇ, the only one): readings more likely exceptions (狀聲詞, 外來語, 合音, 特殊讀法).
   */
  rare?: Record<string, string[]>;
}

/** Hanzi two places must both read one way only, sharing a word, for their correspondences to be known. */
export const MIN_CHARS = 150;
/** A syllable is rare in a place that this many hanzi at most read. */
export const RARE_SYLLABLE = 2;
/** readingParts as CorrespondenceData.rare keys it */
export const syllableKey = (p: { I: string; F: string; T: string }) => `${p.I}|${p.F}|${p.T}`;

/**
 * A reading's initial, final and tone (by name) in its place, or undefined when it is not a syllable of it.
 * 大埔 超陰平 (ˊ 35) is 陰平's 單字調, the tone 陰平 words take alone (梳 siiˊ beside sii+): 陰平 here.
 */
export function readingParts(dialect: DialectId, variety: string, reading: string): { I: string; F: string; T: string } | undefined {
  const s = parseSyllable(reading);
  const t = s && toneOf(toneSystem(dialect, variety), s);
  return s && t ? { I: s.initial, F: s.final, T: t.name === "超陰平" ? "陰平" : t.name } : undefined;
}

const bump = (m: PartCounts, a: string, b: string, n = 1) => {
  const x = (m[a] ??= {});
  x[b] = (x[b] ?? 0) + n;
};

/** The correspondences of chars.json's readings; `varietyName(d, v)`: "" for a base place. */
export function learnCorrespondence(chars: SiteChars, dialects: readonly { id: DialectId }[], varietyName: (d: number, v: number) => string): CorrespondenceData {
  const parts = new Map<string, ReturnType<typeof readingParts>>();
  const partsOf = (d: number, v: number, r: string) => {
    const k = `${d}|${v}|${r}`;
    if (!parts.has(k)) parts.set(k, readingParts(dialects[d]!.id, varietyName(d, v), r));
    return parts.get(k);
  };
  const places: Record<string, PlaceCorrespondence> = {};
  const tones: PartCounts = {};
  for (const rows of Object.values(chars)) {
    const words = rows.map(([, , , ids]) => new Set(ids));
    const shared = (i: number, j: number) => {
      const [small, big] = rows[i]![3].length < rows[j]![3].length ? [i, j] : [j, i];
      let n = 0;
      for (const id of rows[small]![3]) if (words[big]!.has(id)) n++;
      return n;
    };
    const perPlace = new Map<string, number>();
    for (const [d, v] of rows) perPlace.set(`${d}|${v}`, (perPlace.get(`${d}|${v}`) ?? 0) + 1);
    for (let i = 0; i < rows.length; i++)
      for (let j = i + 1; j < rows.length; j++) {
        const [da, va, ra] = rows[i]!;
        const [db, vb, rb] = rows[j]!;
        if (da === db && va === vb) continue;
        const pa = partsOf(da, va, ra);
        const pb = partsOf(db, vb, rb);
        if (!pa || !pb) continue;
        const n = shared(i, j);
        if (!n) continue;
        if (!va && !vb && da !== db) {
          bump(tones, `${da}|${pa.T}`, `${db}|${pb.T}`, n);
          bump(tones, `${db}|${pb.T}`, `${da}|${pa.T}`, n);
        }
        if (perPlace.get(`${da}|${va}`) !== 1 || perPlace.get(`${db}|${vb}`) !== 1) continue;
        for (const [x, y, px, py] of [[`${da}|${va}`, `${db}|${vb}`, pa, pb], [`${db}|${vb}`, `${da}|${va}`, pb, pa]] as const) {
          const m = (places[`${x}>${y}`] ??= { n: 0, I: {}, F: {}, T: {} });
          bump(m.I, px.I, py.I);
          bump(m.F, px.F, py.F);
          bump(m.T, px.T, py.T);
          m.n++;
        }
      }
  }
  for (const [k, m] of Object.entries(places)) if (m.n < MIN_CHARS) delete places[k];
  const syllables = new Map<string, Map<string, Set<string>>>();
  for (const [c, rows] of Object.entries(chars))
    for (const [d, v, r] of rows) {
      const p = partsOf(d, v, r);
      if (!p) continue;
      const m = syllables.get(`${d}|${v}`) ?? syllables.set(`${d}|${v}`, new Map()).get(`${d}|${v}`)!;
      const k = syllableKey(p);
      (m.get(k) ?? m.set(k, new Set()).get(k)!).add(c);
    }
  const rare: Record<string, string[]> = {};
  for (const [pl, m] of syllables) rare[pl] = [...m].filter(([, cs]) => cs.size <= RARE_SYLLABLE).map(([k]) => k).sort();
  return { places, tones, rare };
}
