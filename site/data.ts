/**
 * The site's data: the search index (index.json) loaded at start-up with the lookups built from it,
 * the files loaded when a page needs them, and questions about words, concepts and editions that
 * every page asks.
 */
import { getOr, pushTo } from "../src/collections.ts";
import type { DetailChunk, DetailEntry, HistoryChunk, IndexWord, OldHanzi, PackedHistoryStep, SiteIndex, YearLists } from "../src/site-data.ts";
import { makeLexicon, type LexWord, type Lexicon } from "./analyze.ts";
import type { HistoryContext } from "./history.ts";
import { UNLEVELED } from "./search.ts";

export const LEVEL_SHORT = ["基礎", "初級", "中級", "中高", "高級"];
export const UNLEVELED_NAME = "未分級";
export const UNLEVELED_TITLE = "不在認證詞彙表上的其他說法：同義說法、地方說法的同義說法、詞義說明提到的說法";
export const DOWNLOAD_PAGE = "https://elearning.hakka.gov.tw/hakka/mooc/download.php";

export let idx: SiteIndex;
export const wordsById = new Map<number, IndexWord>();
export const wordsByConcept = new Map<number, IndexWord[]>();
/** "concept index|hanzi" → certified word of another concept that an other wording was folded into */
const foldedInto = new Map<string, IndexWord>();
/** word ID → its headwords' earlier hanzi (SiteIndex.oldHanzi) */
export const oldHanzi = new Map<number, OldHanzi[]>();
/** word ID → [concept, dialect, variety] where it is a local variety's headword but not the dialect's */
export const varietyHeads = new Map<number, [number, number, number][]>();

/** A data file's URL, with the build so a new build never reads files of an older one from the cache. */
const dataUrl = (path: string) => `data/${path}?v=${__APP_BUILD__}`;

/** data/<path>: `missing` when the file is not there, else an error. */
export async function fetchData<T>(path: string, missing?: T): Promise<T> {
  const r = await fetch(dataUrl(path));
  if (r.ok) return (await r.json()) as T;
  if (missing !== undefined) return missing;
  throw new Error(`${r.status} ${path}`);
}

/** `load` with its results kept: each key is loaded once (again after a failure). */
export function cached<K, V>(load: (k: K) => Promise<V>): (k: K) => Promise<V> {
  const m = new Map<K, Promise<V>>();
  return (k) =>
    getOr(m, k, () =>
      load(k).catch((e: unknown) => {
        m.delete(k);
        throw e;
      }),
    );
}

/** Loads index.json and builds the lookups on it. */
export async function loadIndex(): Promise<void> {
  idx = await fetchData<SiteIndex>("index.json");
  for (const w of idx.words) {
    wordsById.set(w[0], w);
    for (const ci of conceptsOf(w)) pushTo(wordsByConcept, ci, w);
    for (const ci of w[7] ?? []) foldedInto.set(`${ci}|${w[1]}`, w);
  }
  for (const r of idx.oldHanzi) pushTo(oldHanzi, r[0], r);
  for (const [ci, d, mask, id, , head] of idx.varietyRows) {
    if (!head) continue;
    for (let v = 1; 1 << v <= mask; v++) if (mask & (1 << v)) pushTo(varietyHeads, id, [ci, d, v]);
  }
}

// ------------------------------------------------------------ files loaded when needed

export const loadChunk = cached((n: number) => fetchData<DetailChunk>(`concepts/${n}.json`));

export const chunkOf = (ci: number) => Math.floor(ci / idx.chunkSize);

export async function conceptDetail(ci: number): Promise<DetailEntry[]> {
  const chunk = await loadChunk(chunkOf(ci));
  return chunk[ci % idx.chunkSize] ?? [];
}

/** history/<n>.json; empty when the file is missing. */
const historyChunk = cached((n: number) => fetchData<HistoryChunk>(`history/${n}.json`, []));

/** Earlier versions of a concept's entries, in entry order. */
export async function loadHistory(ci: number): Promise<PackedHistoryStep[][]> {
  return (await historyChunk(chunkOf(ci)))[ci % idx.chunkSize]?.[1] ?? [];
}

// ------------------------------------------------------------ names

export const dialectName = (d: number) => idx.dialects[d]?.name ?? "?";
export const dialectId = (d: number) => idx.dialects[d]!.id;
export const varietyName = (d: number, v: number) => idx.varieties[d]?.[v]?.name ?? "";
/** 「基礎」…「高級」, or 未分級. */
export const levelShort = (l: number) => (l === UNLEVELED ? UNLEVELED_NAME : (LEVEL_SHORT[l] ?? ""));
/** 「基礎級」…「高級」, or 未分級. */
export const levelName = (l: number) => (l === UNLEVELED ? UNLEVELED_NAME : (idx.levels[l] ?? "?"));

export const historyContext = (): HistoryContext => ({
  year: idx.year,
  levelName: (l) => idx.levels[l] ?? "?",
  dialectName,
  snapshots: idx.snapshots,
  editions: idx.editions,
});

// ------------------------------------------------------------ words

/** On the certified word list: some dialect, or local variety, uses it as main headword. */
export const certified = (w: IndexWord) => w[5].length > 0 || varietyHeads.has(w[0]);

/** Concepts where the word is a headword (or, when not certified, its one concept). */
export const conceptsOf = (w: IndexWord) => [w[2], ...(w[8] ?? []).map(([c]) => c)];

/**
 * The word's place in one concept: dialects using it as headword, dialects naming it in the gloss,
 * dialects where only a local variety uses it as headword (六堆「鴨胲仔」).
 */
export function roleIn(x: IndexWord, ci: number): { heads: number[]; mentioned: number[]; varieties: number[] } {
  const varieties = [...new Set((varietyHeads.get(x[0]) ?? []).filter(([c]) => c === ci).map(([, d]) => d))];
  if (x[2] === ci) return { heads: x[5], mentioned: x[6] ?? [], varieties };
  const r = x[8]?.find(([c]) => c === ci);
  return r ? { heads: r[1], mentioned: r[2], varieties } : { heads: [], mentioned: [], varieties };
}

/** Dialects whose word list has the word in the concept, as headword of the dialect or of a local variety. */
export const listedIn = (x: IndexWord, ci: number) => {
  const r = roleIn(x, ci);
  return [...new Set([...r.heads, ...r.varieties])];
};

/** Parts of speech of the word: those of the dialects listing it, in each of its concepts. */
export function posOfWord(w: IndexWord): string[] {
  const out = new Set<string>();
  for (const ci of conceptsOf(w)) {
    const pos = idx.concepts[ci]![4];
    const perDialect = Array.isArray(pos[0]);
    for (const d of listedIn(w, ci)) for (const p of (perDialect ? (pos as number[][])[d] : (pos as number[])) ?? []) out.add(idx.pos[p]!);
  }
  return [...out];
}

/** Every dialect that has the word: as headword, other wording, or gloss mention. */
export const dialectsOf = (w: IndexWord) => [...new Set([...w[5], ...w[3].map(([d]) => d), ...(w[6] ?? [])])].sort((a, b) => a - b);

/** Word of one of the concepts written with `hanzi`, or the certified word it was folded into. */
export function conceptWord(cis: number[], hanzi: string): IndexWord | undefined {
  for (const ci of cis) {
    const x = (wordsByConcept.get(ci) ?? []).find((y) => y[1] === hanzi) ?? foldedInto.get(`${ci}|${hanzi}`);
    if (x) return x;
  }
  return undefined;
}

/** The certified word of concept `ci` that dialect `d` uses as headword. */
export const headwordOf = (ci: number, d: number) => (wordsByConcept.get(ci) ?? []).find((x) => roleIn(x, ci).heads.includes(d));

/** First reading of the word in dialect `d` (the main one for headword dialects). */
export const readingIn = (w: IndexWord, d: number) => w[3].find(([x]) => x === d)?.[1] ?? "";

/** Main reading of each dialect of a word (readingIn), in the order of its readings. */
export const mainReadings = (w: IndexWord): [number, string][] => [...new Set(w[3].map(([d]) => d))].map((d) => [d, readingIn(w, d)]);

/**
 * Main reading of the word in dialect `d` in concept `ci`: for a concept merged in from elsewhere
 * (field 8) that concept's own, not the first one of the merged word (中高級「攪」gauˋ, 初級 giauˊ).
 */
function mainReadingIn(w: IndexWord, ci: number, d: number): string {
  const r = w[2] === ci ? undefined : w[8]?.find(([c]) => c === ci)?.[3]?.find(([x]) => x === d);
  return r ? r[1] : readingIn(w, d);
}

/** Gloss of the word's own concept. */
export const glossOf = (w: IndexWord) => idx.concepts[w[2]]![3];

/** Levels of every concept where the word is a headword of the dialects (empty = every dialect). */
export const levelsIn = (w: IndexWord, ds: Set<number>) =>
  [...new Set(conceptsOf(w).filter((ci) => listedIn(w, ci).some((d) => ds.size === 0 || ds.has(d))).map((ci) => idx.concepts[ci]![0]))].sort(
    (a, b) => a - b,
  );

/**
 * Lowest level of the word as a headword of the dialects (empty = every dialect); UNLEVELED when
 * those dialects have it only as another wording; undefined when they do not have it.
 */
export function levelIn(w: IndexWord, ds: Set<number>): number | undefined {
  const levels = levelsIn(w, ds);
  if (levels.length) return levels[0];
  return dialectsOf(w).some((d) => ds.size === 0 || ds.has(d)) ? UNLEVELED : undefined;
}

const lexicons = new Map<string, Lexicon>();

/** The words of the dialects `ds` (empty = every dialect) for text analysis, each at its level there. */
export function lexiconFor(ds: Set<number>): Lexicon {
  return getOr(lexicons, [...ds].sort((a, b) => a - b).join(","), () => {
    const words: LexWord[] = idx.words.flatMap((w) => {
      const level = levelIn(w, ds);
      return level === undefined ? [] : [{ id: w[0], hanzi: w[1], level }];
    });
    // Earlier hanzi of headwords (濞 for 鼻), in the dialects that wrote them so: the word as it is now.
    for (const [id, hanzi, olds] of idx.oldHanzi) {
      const w = wordsById.get(id);
      const mine = ds.size ? olds.filter((d) => ds.has(d)) : olds;
      const level = w && mine.length ? levelIn(w, new Set(mine)) : undefined;
      if (level !== undefined) words.push({ id, hanzi, level, old: true });
    }
    return makeLexicon(words);
  });
}

// ------------------------------------------------------------ editions

/**
 * The 詞表 pages' years: editions (years shown and compared as one, 110・111 and 113・114), each by
 * its last year, newest first.
 */
export const listYears = () => [...new Set([idx.year, ...idx.editions.map((e) => e.at(-1)!)])].sort((a, b) => b - a);
/** The years of the edition under year `y` (its last). */
const editionYearsOf = (y: number) => idx.editions.find((e) => e.at(-1) === y) ?? [y];
/** The edition year `y` is in, by its last year. */
export const editionOf = (y: number) => idx.editions.find((e) => e.includes(y))?.at(-1) ?? y;
/** 113・114 */
export const editionLabel = (y: number) => editionYearsOf(y).join("・");
/** Snapshots of the edition under year `y`. */
export const editionSnapshots = (y: number) => idx.snapshots.filter(([x]) => editionYearsOf(y).includes(x));
/** Levels whose lists the edition under year `y` published. */
export const publishedLevels = (y: number) =>
  y === idx.year ? idx.levels.map((_, l) => l) : [...new Set(editionSnapshots(y).flatMap(([, ls]) => ls))].sort((a, b) => a - b);
/** The year of the edition under `y` that published level `l`'s lists (110 for 110・111's 初級). */
export const listYear = (y: number, l: number) => editionSnapshots(y).find(([, ls]) => ls.includes(l))?.[0] ?? y;
/**
 * 異動紀錄 pages: one for every edition (years published as one, 110 and 111, 113 and 114) with an
 * earlier one, under its last year.
 */
export const changeYears = () => idx.editions.slice(1).map((e) => e.at(-1)!);
/** Earlier years with word lists, oldest first. */
export const pastYears = () => idx.snapshots.map(([y]) => y).filter((y) => y < idx.year);

// ------------------------------------------------------------ word lists

/** A row of a year's list: [concept index, dialect, lists (bits, as in VarietyRow), hanzi, pinyin, latest word ID (0 = none)] */
export type ListRow = [number, number, number, string, string, number];

/**
 * A year's word lists, the latest (from index.json) or an earlier one (years/<year>.json, unpacked),
 * with each entry's rows by "concept|dialect": bit 0 the dialect's base list, bit v the wordings of
 * local variety v in 【】.
 */
export interface YearListsData {
  year: number;
  sources: YearLists["sources"];
  categories: string[];
  /** [level, code, category index, gloss] */
  concepts: [number, string, number, string][];
  byEntry: Map<string, ListRow[]>;
}

const addListRow = (byEntry: Map<string, ListRow[]>, row: ListRow) => pushTo(byEntry, `${row[0]}|${row[1]}`, row);

let latestListsData: YearListsData | undefined;

/** The latest year's lists: each dialect's headword and the local varieties' wordings (VarietyRow). */
export function latestLists(): YearListsData {
  if (latestListsData) return latestListsData;
  const byEntry = new Map<string, ListRow[]>();
  idx.concepts.forEach((_, ci) =>
    idx.dialects.forEach((__, d) => {
      const w = headwordOf(ci, d);
      if (w) addListRow(byEntry, [ci, d, 1, w[1], mainReadingIn(w, ci, d), w[0]]);
    }),
  );
  for (const [ci, d, bits, id, pinyin] of idx.varietyRows) {
    const w = wordsById.get(id);
    if (w) addListRow(byEntry, [ci, d, bits, w[1], pinyin, id]);
  }
  const concepts = idx.concepts.map(([l, code, cat, gloss]): [number, string, number, string] => [l, code, cat, gloss]);
  latestListsData = { year: idx.year, sources: idx.sources, categories: idx.categories, concepts, byEntry };
  return latestListsData;
}

/** An earlier year's lists, with what years/<year>.json leaves out (PackedYearRow) filled in. */
export const loadPastLists = cached(async (y: number): Promise<YearListsData> => {
  const data = await fetchData<YearLists>(`years/${y}.json`);
  const byEntry = new Map<string, ListRow[]>();
  const concepts = data.concepts.map(([level, code, cat, gloss, latest, rows], ci): [number, string, number, string] => {
    let prevId = 0;
    for (const packed of rows) {
      const [d, id = prevId, bits = 1, hanzi = null, pinyin = null] = typeof packed === "number" ? [packed] : packed;
      prevId = id;
      const w = wordsById.get(id);
      addListRow(byEntry, [ci, d, bits, hanzi ?? w?.[1] ?? "", pinyin ?? (w ? readingIn(w, d) : ""), id]);
    }
    return [level, code, cat, gloss ?? idx.concepts[latest]?.[3] ?? ""];
  });
  return { year: data.year, sources: data.sources, categories: data.categories, concepts, byEntry };
});

/** Wordings of local variety `v` (> 0), its fallback included; undefined = the base headword. */
export function listWordings(p: YearListsData, ci: number, d: number, v: number): ListRow[] | undefined {
  const rows = p.byEntry.get(`${ci}|${d}`) ?? [];
  for (let k = v, n = 0; k && n < 5; k = idx.varieties[d]?.[k]?.fallback ?? 0, n++) {
    const mine = rows.filter((r) => r[2] & (1 << k));
    if (mine.length) return mine;
  }
  return undefined;
}

/** The row of the dialect's base list. */
export const listBase = (p: YearListsData, ci: number, d: number) => p.byEntry.get(`${ci}|${d}`)?.find((r) => r[2] & 1);
