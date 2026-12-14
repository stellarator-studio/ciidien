/**
 * 同音詞: the words of the latest lists a dialect (a local variety: 六堆, 平鎮 …) reads alike, as its
 * list has them (latestLists: a variety with no wording of its own for a concept reads as its
 * fallback, 美濃 → 六堆 → 苗栗). Those read the same, and those whose syllables differ only in their tones
 * (the syllables alike greyed). Words written the same are 同形詞, not counted.
 *
 * Working them out takes about a second (a few on a phone), so scripts/build-homophones.ts does it at
 * build time into homophones.json, which the 同音詞群 pages and the search load when they need it (loadHomophones).
 *
 *   homophones.json  { key, words: [word ID, [dialect, places (bit 1 << variety), reading,
 *                    [IDs read the same], [[ID, reading] read so but for the tones]][]][] }
 */
import { getOr, pushTo } from "../src/collections.ts";
import { hanziLength, pinyinAlternatives, toneless } from "../src/notation.ts";
import { cachedOnce, fetchData, idx, latestLists, listBase, listSynonyms, listWordings, wordsById, type ListRow } from "./data.ts";

/** A wording of a list read so. */
export interface Reader {
  id: number;
  hanzi: string;
  reading: string;
}

/** What the word reads like at one place (several places of the dialect when they read alike). */
export interface Homophones {
  d: number;
  /** variety indices (0 = the dialect's base list) */
  places: number[];
  reading: string;
  /** read the same */
  same: Reader[];
  /** read alike but for the tones */
  tones: Reader[];
}

interface Lookup {
  exact: Map<string, Reader[]>;
  loose: Map<string, Reader[]>;
  /** word ID → its keys, `${d}|${v}|${reading}` */
  of: Map<number, string[]>;
}

let lookup: Lookup | undefined;

/** The wordings of place `v` (0 = the base list) of dialect `d` in concept `ci`, as its list has them. */
function placeRows(p: ReturnType<typeof latestLists>, ci: number, d: number, v: number): ListRow[] {
  const base = listBase(p, ci, d);
  const heads = (v ? listWordings(p, ci, d, v) : undefined) ?? (base ? [base] : []);
  return [...heads, ...listSynonyms(p, ci, d, v)];
}

/** Every reading of every wording on the latest lists, at each place: built once, when first asked. */
function build(): Lookup {
  const p = latestLists();
  const out: Lookup = { exact: new Map(), loose: new Map(), of: new Map() };
  // A word on the lists of several concepts is there more than once: one each, when asked (homophonesOf).
  for (let ci = 0; ci < p.concepts.length; ci++)
    for (let d = 0; d < idx.dialects.length; d++) {
      const places = idx.varieties[d]?.length ?? 1;
      for (let v = 0; v < places; v++)
        for (const [, , , hanzi, pinyin, id] of placeRows(p, ci, d, v)) {
          if (!pinyin) continue;
          for (const reading of pinyinAlternatives(pinyin, hanziLength(hanzi))) {
            const key = `${d}|${v}|${reading}`;
            const r = { id, hanzi, reading };
            pushTo(out.exact, key, r);
            pushTo(out.loose, `${d}|${v}|${toneless(reading)}`, r);
            pushTo(out.of, id, key);
          }
        }
    }
  return out;
}

/** The syllables of `a` the same as those of `b` (by number). */
export function sameSyllables(a: string, b: string): number[] {
  const sa = a.split(" "), sb = b.split(" ");
  return sa.flatMap((s, i) => (s === sb[i] ? [i] : []));
}

/** The word's homophones in each dialect and place it is read in; places reading alike together. */
export function homophonesOf(id: number, hanzi: string): Homophones[] {
  lookup ??= build();
  const L = lookup;
  // Each word once, and one of the words written the same (鼻 the nose, 鼻 to smell: 同形詞 of each other).
  const others = (rs: Reader[] | undefined) => {
    const seen = new Set<string>();
    return (rs ?? []).filter((r) => {
      const k = `${r.hanzi}|${r.reading}`;
      return r.id !== id && r.hanzi !== hanzi && !seen.has(k) && Boolean(seen.add(k));
    });
  };
  const found = new Map<string, Homophones>();
  for (const key of new Set(L.of.get(id))) {
    const [ds, vs] = key.split("|");
    const d = Number(ds), v = Number(vs);
    const reading = key.slice(ds!.length + vs!.length + 2);
    const same = others(L.exact.get(key));
    const sameIds = new Set(same.map((r) => r.id));
    const tones = others(L.loose.get(`${d}|${v}|${toneless(reading)}`)).filter((r) => r.reading !== reading && !sameIds.has(r.id));
    if (!same.length && !tones.length) continue;
    // Places of the dialect with the same reading and the same words together.
    const sig = `${d}|${reading}|${same.map((r) => r.hanzi).join(",")}|${tones.map((r) => `${r.hanzi}:${r.reading}`).join(",")}`;
    getOr(found, sig, () => ({ d, places: [], reading, same, tones })).places.push(v);
  }
  return [...found.values()];
}

/** For tests: build again from the index now in use. */
export function resetHomophones() {
  lookup = undefined;
}

type PackedGroup = [d: number, places: number, reading: string, same: number[], tones: [number, string][]];
export type PackedHomophones = [id: number, groups: PackedGroup[]][];

/** Every word's homophones, as homophones.json has them. */
export function packHomophones(): PackedHomophones {
  const out: PackedHomophones = [];
  for (const w of idx.words) {
    const hs = homophonesOf(w[0], w[1]);
    if (hs.length)
      out.push([w[0], hs.map((h): PackedGroup => [h.d, h.places.reduce((m, v) => m | (1 << v), 0), h.reading, h.same.map((r) => r.id), h.tones.map((r) => [r.id, r.reading])])]);
  }
  return out;
}

/** homophones.json as loaded (loadHomophones). */
export interface SoundIndex {
  /** a word's homophones (none for a word without) */
  of(id: number): Homophones[];
  /** the IDs of the words dialect `d` reads `reading` (one or more; none when no word read so has homophones) */
  readers(d: number, reading: string): number[];
  /** the readings of dialect `d` alike but for the tones of `reading`, it left out */
  toneMates(d: number, reading: string): string[];
  /** the readings of the dialects (as [d, reading]) that `q` is, its tones left out or not */
  find(q: string): [number, string][];
}

/**
 * homophones.json: a word's homophones by its ID, each word's turned into Homophones only when asked
 * for (a page wants one of them); the words read alike by their reading (同音詞群), indexed when first asked for.
 */
export const loadHomophones = cachedOnce(async (): Promise<SoundIndex> => {
  const { words } = await fetchData<{ words: PackedHomophones }>("homophones.json");
  const packed = new Map(words);
  const reader = (id: number, reading: string): Reader[] => {
    const w = wordsById.get(id);
    return w ? [{ id, hanzi: w[1], reading }] : [];
  };
  let byReading: Map<string, Set<number>> | undefined;
  let byToneless: Map<string, Set<string>> | undefined;
  const index = () => {
    if (byReading) return;
    byReading = new Map();
    byToneless = new Map();
    const add = (d: number, reading: string, id: number) => {
      const k = `${d}|${reading}`;
      getOr(byReading!, k, () => new Set()).add(id);
      getOr(byToneless!, `${d}|${toneless(reading)}`, () => new Set()).add(reading);
    };
    for (const [id, gs] of words)
      for (const [d, , reading, same, tones] of gs) {
        add(d, reading, id);
        for (const x of same) add(d, reading, x);
        for (const [x, r] of tones) add(d, r, x);
      }
  };
  return {
    of: (id) =>
      (packed.get(id) ?? []).map(([d, mask, reading, same, tones]) => ({
        d,
        places: Array.from({ length: 32 - Math.clz32(mask) }, (_, v) => v).filter((v) => mask & (1 << v)),
        reading,
        same: same.flatMap((x) => reader(x, reading)),
        tones: tones.flatMap(([x, r]) => reader(x, r)),
      })),
    readers: (d, reading) => (index(), [...(byReading!.get(`${d}|${reading}`) ?? [])]),
    toneMates: (d, reading) => (index(), [...(byToneless!.get(`${d}|${toneless(reading)}`) ?? [])].filter((r) => r !== reading).sort()),
    find: (q) => {
      index();
      const t = toneless(q);
      const out: [number, string][] = [];
      for (let d = 0; d < idx.dialects.length; d++)
        for (const r of byToneless!.get(`${d}|${t}`) ?? []) if (r === q || t === q) out.push([d, r]);
      return out;
    },
  };
});
