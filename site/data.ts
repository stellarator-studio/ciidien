/**
 * The site's data: the search index (index.json) loaded at start-up with the lookups built from it,
 * the files loaded when a page needs them, and questions about words, concepts and editions that
 * every page asks.
 */
import { fixChars, type CharFixes } from "../src/char-fixes.ts";
import { getOr, pushTo } from "../src/collections.ts";
import { unpackIndex, type PackedIndex } from "../src/pack-index.ts";
import { SYNONYM_BIT, type DetailChunk, type ExtraWord, type DetailEntry, type HistoryBranch, type HistoryChunk, type IndexWord, type OldHanzi, type PackedHistoryStep, type SiteExample, type SiteHanziNote, type SiteHomographRow, type SiteIndex, type SiteReadingLabels, type YearLists } from "../src/site-data.ts";
import { makeLexicon, type HomographRule, type LexWord, type Lexicon } from "./analyze.ts";
import type { HistoryContext } from "./history.ts";
import { BASE } from "./html.ts";
import { oldHanziTable, type OldHanziTable } from "./old-hanzi.ts";
import { SUPPLEMENT, UNLEVELED } from "./search.ts";

import { LEVEL_SHORT } from "../src/model.ts";
export { LEVEL_SHORT };
export const UNLEVELED_NAME = "未分級";
export const UNLEVELED_TITLE = "不在認證詞彙表上的其他說法：地方說法【】裡的同義說法、詞義說明提到的說法";
export const SUPPLEMENT_NAME = "本站補充";
export const SUPPLEMENT_TITLE = "不在認證詞彙表上：本站依例句補充的詞，原資料沒有讀音和詞義";
export const DOWNLOAD_PAGE = "https://elearning.hakka.gov.tw/hakka/mooc/download.php";

export let idx: SiteIndex;
export const wordsById = new Map<number, IndexWord>();
export const wordsByConcept = new Map<number, IndexWord[]>();
/** concept index → the words of other concepts that are another wording there too (IndexWord's also in) */
export const wordsAlsoIn = new Map<number, IndexWord[]>();
/** the words this site adds (SiteIndex.extraWords), by ID */
export const extraWords = new Map<number, ExtraWord>();
export const RELATED_NAME = "相關詞";
export const RELATED_TITLE = "不在認證詞彙表上：詞義說明裡提到的相關說法，原資料沒有讀音";
/** the related words that are no word of the lists (SiteIndex.relatedWords): ID → hanzi */
export const relatedWords = new Map<number, string>();
/** concept index → its related words (SiteIndex.related): [dialect index, word ID] */
export const relatedByConcept = new Map<number, [number, number][]>();
/** word ID → the concepts naming it as a related word: [concept index, dialect index] */
export const relatedOf = new Map<number, [number, number][]>();
/** "concept index|dialect index" → the notes under the meaning (SiteIndex.conceptNotes) */
export const conceptNotes = new Map<string, string[]>();
/** the site's homographs (SiteIndex.siteHomographs): word ID → its dialects */
export const siteHomographs = new Map<number, SiteHomographRow[]>();
/** the same by the word whose page shows them and the concept, "word ID|concept": a homograph folded into a word of another concept, that word's */
const homographAt = new Map<string, SiteHomographRow[]>();
/** The rows of a homograph of the site's word `id` shows for concept `ci` (its own, or one folded into it). */
export const homographRows = (id: number, ci: number) => homographAt.get(`${id}|${ci}`);
const homographIdAt = new Map<string, number>();
/** "concept|text" (or "concept|\u0001translation") of an example of a homograph of the site's → the word showing it */
const exampleHomograph = new Map<string, number>();
/** The site's homograph an example of concept `ci` is of (打胎 稻麥含苞 of 4-1-54), by its text or else its translation. */
export const homographOfExample = (ci: number, text: string, translation = "") =>
  exampleHomograph.get(`${ci}|${text}`) ?? (translation ? exampleHomograph.get(`${ci}|\u0001${translation}`) : undefined);
/** "concept|meaning" → the site's homographs of the concept meaning it, a dialect's written its way (基礎級 3-28 探望: 看, 饒平詔安 䀴) */
const sameSense = new Map<string, number[]>();
/** "homograph ID|concept" → its key in sameSense */
const senseAt = new Map<string, string>();
/** A homograph's meaning as one with another dialect's: its gloss without the examples it quotes (。如「…」) and the full stop. */
const senseKey = (gloss: string) => gloss.split(/。(?:如|例)「/)[0]!.replace(/[。\s]+$/, "");
/** The site's homographs of concept `ci` meaning what homograph `id` there does, written otherwise in other dialects (看 探望: 饒平詔安 䀴 探望). */
export const senseSiblings = (id: number, ci: number): number[] => (sameSense.get(senseAt.get(`${id}|${ci}`) ?? "") ?? []).filter((x) => x !== id);
/** The hanzi of a word of any kind (the lists', the site's, a related one). */
export const hanziOfId = (id: number) => wordsById.get(id)?.[1] ?? extraWords.get(id)?.[1] ?? relatedWords.get(id);
/** "concept index|hanzi" → certified word of another concept that an other wording was folded into */
const foldedInto = new Map<string, IndexWord>();
/** word ID → its earlier hanzi (SiteIndex.oldHanzi) */
export const oldHanzi = new Map<number, OldHanzi[]>();
/** word ID → its gloss when not its concept's (SiteIndex.mentionGlosses) */
const mentionGlosses = new Map<number, string>();
/** hanzi → what the lists' 備註 say of it (SiteIndex.hanziNotes) */
export const hanziNotes = new Map<string, SiteHanziNote[]>();
/** "dialect index|variety|hanzi|pinyin" → the site's note on that reading (SiteIndex.annotations) */
const annotations = new Map<string, string>();
/** The site's note on a reading of the latest lists (data/mapping/annotations.tsv), if any. */
export const annotationOf = (d: number, variety: string, hanzi: string, pinyin: string) => annotations.get(`${d}|${variety}|${hanzi}|${pinyin}`);
/** "dialect index|variety|hanzi|pinyin" → what the lists' 備註 say of that reading (SiteIndex.readingLabels) */
const readingLabelsBy = new Map<string, SiteReadingLabels>();
/** What the lists' 備註 say of a reading (本讀, 口語, 又讀: src/entry-notes.ts), if anything. */
export const readingLabelsOf = (d: number, variety: string, hanzi: string, pinyin: string) => readingLabelsBy.get(`${d}|${variety}|${hanzi}|${pinyin}`);
let byHanzi: Map<string, IndexWord[]> | undefined;
/** The words written each way, by level, those without one last: built when first asked for. */
export function wordsByHanzi(): Map<string, IndexWord[]> {
  if (!byHanzi) {
    byHanzi = new Map();
    for (const w of idx.words) pushTo(byHanzi, w[1], w);
    const rank = (w: IndexWord) => levelsIn(w, new Set())[0] ?? 99;
    for (const ws of byHanzi.values()) if (ws.length > 1) ws.sort((a, b) => rank(a) - rank(b) || a[0] - b[0]);
  }
  return byHanzi;
}
let hanziTable: OldHanziTable | undefined;
/** Earlier hanzi one by one (濞 → 鼻): built when first asked for. */
export const hanziChanges = () => (hanziTable ??= oldHanziTable(idx));
let fixes: CharFixes | undefined;
/** 造字 and 注音符號 of the source files → the hanzi instead (SiteIndex.charFixes). */
export const charFixes = () => (fixes ??= new Map(idx.charFixes));
/** What is searched for a query: 造字, 相容漢字 and 注音符號 as the hanzi they stand for, trimmed. */
export const searchedAs = (query: string) => fixChars(query, charFixes()).trim() || query.trim();
/** word ID → [concept, dialect, variety] where it is a local variety's headword but not the dialect's */
export const varietyHeads = new Map<number, [number, number, number][]>();
/** word ID → [concept, dialect, lists (bits as in SynonymRow)] where it is in （） beside a headword */
export const synonymHeads = new Map<number, [number, number, number][]>();
/** word ID → [concept, dialect, lists (bits as in SynonymRow), hanzi]: its variant writings in （） (異寫, SiteIndex.variants) */
export const variantsOf = new Map<number, [number, number, number, string][]>();
/** "word ID|dialect|pinyin" → lists reading it so (bits as in SynonymRow), of the rows of varietyRows and synonymRows */
const readingLists = new Map<string, number>();

/** A data file's URL, with the build so a new build never reads files of an older one from the cache. */
export const dataUrl = (path: string) => `${BASE}data/${path}?v=${__APP_BUILD__}`;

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

/** `cached` for what there is one of. */
export function cachedOnce<V>(load: () => Promise<V>): () => Promise<V> {
  const get = cached((_: 0) => load());
  return () => get(0);
}

/**
 * A concept's entries as word `w`'s page has them: of a homograph of the site's (槓 of 「兩槓𣛮」), its dialects with its
 * gloss, its examples and, where given, its reading and parts of speech (the source's gloss kept for 資料來源, DetailEntry);
 * of another word, without the dialects whose headword there is another word written the same (槓 of 詔安), nor the examples
 * the site's homographs written the same have (打胎 稻麥含苞).
 */
export function entriesFor(w: IndexWord, ci: number, detail: DetailEntry[]): DetailEntry[] {
  const rows = homographRows(w[0], ci);
  if (!rows) {
    const others = (wordsByConcept.get(ci) ?? []).filter((x) => x[1] === w[1] && homographRows(x[0], ci));
    return detail
      .filter((e) => {
        const head = headwordOf(ci, e[0]);
        return !head || head === w || head[1] !== w[1];
      })
      .map((e) => {
        const taken = new Set(others.flatMap((x) => homographRows(x[0], ci)!.filter(([d]) => d === e[0]).flatMap((r) => r[3])));
        return taken.size ? withExamples(e, (_, i) => !taken.has(i)) : e;
      });
  }
  // With the dialects of the homographs meaning the same, written otherwise (饒平詔安 䀴 on 看 探望's page).
  const all = [
    ...rows.map((r) => [r, w[1]] as const),
    ...senseSiblings(w[0], ci).flatMap((s) => (homographRows(s, ci) ?? []).filter(([d]) => !rows.some(([x]) => x === d)).map((r) => [r, wordsById.get(s)![1]] as const)),
  ];
  return detail.flatMap((e): DetailEntry[] => {
    const [r, hanzi] = all.find(([[d]]) => d === e[0]) ?? [];
    if (!r) return [];
    const x = withExamples(e, (_, i) => r[3].includes(i));
    if (r[1]) x[1] = e[1].map((f) => (f[0] === hanzi ? [f[0], r[1], f[2], f[3]] : f));
    x[2] = r[2];
    if (r[4]) x[4] = r[4];
    x[8] = e[8] ?? e[2];
    return [x];
  });
}

/** The concepts the site's homographs are split from (打胎 of 4-1-54). */
const splitConcepts = (() => {
  let s: Set<number> | undefined;
  return () => (s ??= new Set([...homographAt.keys()].map((k) => Number(k.split("|")[1]))));
})();

/**
 * The site's homographs of concept `ci` on dialect d's list beside `heads` (written as one of them, not one of them): 打胎
 * 稻麥含苞 beside 打胎 墮胎. The latest list's row of the entry lists them as meanings of it (site/pages/lists.ts).
 */
export const homographsIn = (ci: number, d: number, heads: { hanzi: string; id: number }[]): IndexWord[] =>
  splitConcepts().has(ci)
    ? (wordsByConcept.get(ci) ?? []).filter(
        (w) => homographRows(w[0], ci)?.some(([x]) => x === d) && heads.some((h) => h.hanzi === w[1]) && !heads.some((h) => h.id === w[0]),
      )
    : [];

/** An entry showing only the examples `keep` keeps (DetailEntry[9]; the rest stay, for their recordings' numbers). */
function withExamples(e: DetailEntry, keep: (x: DetailEntry[3][number], i: number) => boolean): DetailEntry {
  const x = [...e] as DetailEntry;
  x[7] = e[7] ?? null;
  x[8] = e[8] ?? null;
  x[9] = e[3].flatMap((y, i) => (keep(y, i) ? [i] : []));
  return x;
}

/** Loads index.json and builds the lookups on it. */
export async function loadIndex(): Promise<void> {
  useIndex(unpackIndex(await fetchData<PackedIndex>("index.json")));
}

/** The index the lookups are built on: index.json as loaded, or as a build script reads it (scripts/build-word-uses.ts). */
export function useIndex(index: SiteIndex) {
  idx = index;
  for (const w of idx.words) {
    wordsById.set(w[0], w);
    for (const ci of conceptsOf(w)) pushTo(wordsByConcept, ci, w);
    for (const ci of w[7] ?? []) {
      foldedInto.set(`${ci}|${w[1]}`, w);
      pushTo(wordsAlsoIn, ci, w);
    }
  }
  for (const r of idx.oldHanzi) pushTo(oldHanzi, r[0], r);
  for (const [id, g] of idx.mentionGlosses) mentionGlosses.set(id, g);
  for (const r of idx.hanziNotes) pushTo(hanziNotes, r[0], r);
  for (const [d, v, h, p, note] of idx.annotations ?? []) annotations.set(`${d}|${v}|${h}|${p}`, note);
  for (const r of idx.readingLabels ?? []) readingLabelsBy.set(`${r[0]}|${r[1]}|${r[2]}|${r[3]}`, r);
  for (const x of idx.extraWords ?? []) extraWords.set(x[0], x);
  for (const [id, hanzi] of idx.relatedWords ?? []) relatedWords.set(id, hanzi);
  for (const [id, rows, ci, into, exs] of idx.siteHomographs ?? []) {
    siteHomographs.set(id, rows);
    for (const [text, translation] of exs) {
      exampleHomograph.set(`${ci}|${text}`, into ?? id);
      if (translation) exampleHomograph.set(`${ci}|\u0001${translation}`, into ?? id);
    }
    homographAt.set(`${into ?? id}|${ci}`, rows);
    homographIdAt.set(`${into ?? id}|${ci}`, id);
    // (not folded into another word: null in index.json)
    if ((into ?? null) === null && rows[0]) {
      const k = `${ci}|${senseKey(rows[0][2])}`;
      senseAt.set(`${id}|${ci}`, k);
      pushTo(sameSense, k, id);
    }
  }
  for (const [ci, d, text] of idx.conceptNotes ?? []) conceptNotes.set(`${ci}|${d}`, text.split("\n"));
  for (const [ci, d, id] of idx.related ?? []) {
    pushTo(relatedByConcept, ci, [d, id]);
    pushTo(relatedOf, id, [ci, d]);
  }
  for (const [ci, d, mask, id, , head] of idx.varietyRows) {
    if (!head) continue;
    for (let v = 1; 1 << v <= mask; v++) if (mask & (1 << v)) pushTo(varietyHeads, id, [ci, d, v]);
  }
  for (const [ci, d, bits, id] of idx.synonymRows) pushTo(synonymHeads, id, [ci, d, bits]);
  for (const [ci, d, bits, id, hanzi] of idx.variants ?? []) pushTo(variantsOf, id, [ci, d, bits, hanzi]);
  for (const [, d, bits, id, pinyin] of [...idx.varietyRows, ...idx.synonymRows]) {
    const k = `${id}|${d}|${pinyin}`;
    readingLists.set(k, (readingLists.get(k) ?? 0) | bits);
  }
}

// ------------------------------------------------------------ files loaded when needed

export const loadChunk = cached((n: number) => fetchData<DetailChunk>(`concepts/${n}.json`));

/**
 * How many of the latest year's examples of each dialect use each word (uses.json,
 * scripts/build-word-uses.ts): by dialect index, word ID → examples.
 */
export const loadUses = cachedOnce(async () => {
  const { dialects } = await fetchData<{ dialects: number[][] }>("uses.json");
  return dialects.map((steps) => {
    const m = new Map<number, number>();
    for (let i = 0, id = 0; i < steps.length; i += 2) m.set((id += steps[i]!), steps[i + 1]!);
    return m;
  });
});

/** Every example sentence (examples.json): for the example search and the pages of the site's own words. */
export const loadExamples = cachedOnce(() => fetchData<SiteExample[]>("examples.json"));

export const chunkOf = (ci: number) => Math.floor(ci / idx.chunkSize);

export async function conceptDetail(ci: number): Promise<DetailEntry[]> {
  const chunk = await loadChunk(chunkOf(ci));
  return chunk[ci % idx.chunkSize] ?? [];
}

/** history/<n>.json; empty when the file is missing. */
const historyChunk = cached((n: number) => fetchData<HistoryChunk>(`history/${n}.json`, []));

/** Earlier versions of a concept's entries, in entry order, and what was split off from them. */
export async function loadHistory(ci: number): Promise<{ steps: PackedHistoryStep[][]; branches: HistoryBranch[] }> {
  const [, steps = [], branches = []] = (await historyChunk(chunkOf(ci)))[ci % idx.chunkSize] ?? [];
  return { steps, branches };
}

// ------------------------------------------------------------ names

export const dialectName = (d: number) => idx.dialects[d]?.name ?? "?";
export const dialectId = (d: number) => idx.dialects[d]!.id;
export const varietyName = (d: number, v: number) => idx.varieties[d]?.[v]?.name ?? "";
/** 「基礎」…「高級」, or 未分級, 本站補充. */
export const levelShort = (l: number) => (l === UNLEVELED ? UNLEVELED_NAME : l === SUPPLEMENT ? SUPPLEMENT_NAME : (LEVEL_SHORT[l] ?? ""));
/** 「基礎級」…「高級」, or 未分級, 本站補充. */
export const levelName = (l: number) => (l === UNLEVELED ? UNLEVELED_NAME : l === SUPPLEMENT ? SUPPLEMENT_NAME : (idx.levels[l] ?? "?"));

export const historyContext = (): HistoryContext => ({
  year: idx.year,
  levelName: (l) => idx.levels[l] ?? "?",
  dialectName,
  snapshots: idx.snapshots,
  editions: idx.editions,
});

// ------------------------------------------------------------ words

/**
 * On the certified word list: some dialect, or local variety, uses it as main headword, or has it
 * in （） beside the headword (屁（屁卵）).
 */
export const certified = (w: IndexWord) => w[5].length > 0 || varietyHeads.has(w[0]) || synonymHeads.has(w[0]);

/** Concepts where the word is a headword (or, when not certified, its one concept). */
export const conceptsOf = (w: IndexWord) => [w[2], ...(w[8] ?? []).map(([c]) => c)];

/** Whether concept `ci` has the word, as headword or another wording. */
export const inConcept = (w: IndexWord, ci: number) => conceptsOf(w).includes(ci) || !!w[7]?.includes(ci);

/** conceptsOf, and the concepts where the word is in （） beside a headword. */
const listedConcepts = (w: IndexWord) => [...new Set([...conceptsOf(w), ...(synonymHeads.get(w[0]) ?? []).map(([c]) => c)])];

/**
 * The word's place in one concept: dialects using it as headword, dialects naming it in the gloss,
 * dialects where only a local variety uses it as headword (六堆「鴨胲仔」), dialects having it in
 * （） beside the headword (屁（屁卵）).
 */
export function roleIn(x: IndexWord, ci: number): { heads: number[]; mentioned: number[]; varieties: number[]; synonyms: number[] } {
  const varieties = [...new Set((varietyHeads.get(x[0]) ?? []).filter(([c]) => c === ci).map(([, d]) => d))];
  const synonyms = [...new Set((synonymHeads.get(x[0]) ?? []).filter(([c]) => c === ci).map(([, d]) => d))];
  if (x[2] === ci) return { heads: x[5], mentioned: x[6] ?? [], varieties, synonyms };
  const r = x[8]?.find(([c]) => c === ci);
  return r ? { heads: r[1], mentioned: r[2], varieties, synonyms } : { heads: [], mentioned: [], varieties, synonyms };
}

/**
 * Dialects whose word list has the word in the concept: as headword of the dialect or of a local
 * variety, or in （） beside the headword.
 */
export const listedIn = (x: IndexWord, ci: number) => {
  const r = roleIn(x, ci);
  return [...new Set([...r.heads, ...r.varieties, ...r.synonyms])];
};

/** Parts of speech of the word: those of the dialects listing it, in each of its concepts (a homograph of the site's: its own, where given). */
export function posOfWord(w: IndexWord): string[] {
  const out = new Set<string>();
  for (const ci of listedConcepts(w)) for (const d of listedIn(w, ci)) for (const p of posIn(ci, d, w)) out.add(p);
  return [...out];
}

/** Parts of speech of dialect d's entry of concept ci; of the site's homograph `w` (作當 抵押), its own where given. */
export function posIn(ci: number, d: number, w?: IndexWord): string[] {
  const own = w && homographRows(w[0], ci)?.find(([x]) => x === d)?.[4];
  if (own) return own;
  const pos = idx.concepts[ci]![4];
  return ((Array.isArray(pos[0]) ? (pos as number[][])[d] : (pos as number[])) ?? []).map((p) => idx.pos[p]!);
}

/** Every dialect that has the word: as headword, other wording, or gloss mention. */
export const dialectsOf = (w: IndexWord) => [...new Set([...w[5], ...w[3].map(([d]) => d), ...(w[6] ?? [])])].sort((a, b) => a - b);

/** Word of one of the concepts written with `hanzi`, or the certified word it was folded into. */
export function conceptWord(cis: number[], hanzi: string, of?: number): IndexWord | undefined {
  // On a homograph's page, another dialect's homograph of the same meaning (饒平 䀴 探望 on 看 探望's).
  if (of !== undefined)
    for (const ci of cis)
      for (const s of senseSiblings(of, ci)) if (wordsById.get(s)?.[1] === hanzi) return wordsById.get(s);
  for (const ci of cis) {
    const x = (wordsByConcept.get(ci) ?? []).find((y) => y[1] === hanzi) ?? foldedInto.get(`${ci}|${hanzi}`);
    if (x) return x;
  }
  return undefined;
}

/** The certified word of concept `ci` that dialect `d` uses as headword. */
export const headwordOf = (ci: number, d: number) => (wordsByConcept.get(ci) ?? []).find((x) => roleIn(x, ci).heads.includes(d));

/** The words a related word of no list is the related word of (上想 for 下想): the headwords where glosses name it. */
export const relatedHeads = (id: number): IndexWord[] => [
  ...new Map((relatedOf.get(id) ?? []).flatMap(([ci, d]) => (headwordOf(ci, d) ? [[headwordOf(ci, d)![0], headwordOf(ci, d)!] as const] : []))).values(),
];

/** First reading of the word in dialect `d` (the main one for headword dialects). */
export const readingIn = (w: IndexWord, d: number) => w[3].find(([x]) => x === d)?.[1] ?? "";

/** Main reading of each dialect of a word (readingIn), in the order of its readings. */
export const mainReadings = (w: IndexWord): [number, string][] => [...new Set(w[3].map(([d]) => d))].map((d) => [d, readingIn(w, d)]);

/**
 * Whose reading the main reading `p` of the word in dialect `d` is, as Form.variety: the local
 * varieties when only they read the word so (饒平「倒大雨」 do^ tai vu^: 平鎮), "" = the base.
 */
export function readingPlaces(w: IndexWord, d: number, p: string): string {
  if (conceptsOf(w).some((ci) => roleIn(w, ci).heads.includes(d) && mainReadingIn(w, ci, d) === p)) return "";
  const lists = readingLists.get(`${w[0]}|${d}|${p}`) ?? 0;
  if (lists & 1) return "";
  return (idx.varieties[d] ?? []).filter((_, v) => lists & (1 << v)).map((v) => v.name).join("、");
}

/**
 * Main reading of the word in dialect `d` in concept `ci`: for a concept merged in from elsewhere
 * (field 8) that concept's own, not the first one of the merged word (中高級「攪」gauˋ, 初級 giauˊ).
 */
function mainReadingIn(w: IndexWord, ci: number, d: number): string {
  const r = w[2] === ci ? undefined : w[8]?.find(([c]) => c === ci)?.[3]?.find(([x]) => x === d);
  return r ? r[1] : readingIn(w, d);
}

/** The word's gloss: that of its own concept, or what is said of it there. */
export const glossOf = (w: IndexWord) => mentionGlosses.get(w[0]) ?? idx.concepts[w[2]]![3];

/** The gloss of the site's homograph word `w` shows for concept `ci` (its own, or that of one folded into it). */
export const homographGloss = (w: IndexWord, ci: number) => mentionGlosses.get(homographIdAt.get(`${w[0]}|${ci}`) ?? w[0]) ?? glossOf(w);

/** Levels of every concept where the word is on the list of the dialects (empty = every dialect). */
export function levelsIn(w: IndexWord, ds: Set<number>): number[] {
  // Most words are headwords in one concept only (the home page asks this of every word).
  if (!w[8] && !varietyHeads.has(w[0]) && !synonymHeads.has(w[0])) return w[5].some((d) => ds.size === 0 || ds.has(d)) ? [idx.concepts[w[2]]![0]] : [];
  return [...new Set(listedConcepts(w).filter((ci) => listedIn(w, ci).some((d) => ds.size === 0 || ds.has(d))).map((ci) => idx.concepts[ci]![0]))].sort(
    (a, b) => a - b,
  );
}

/**
 * Lowest level of the word as a headword of the dialects (empty = every dialect); UNLEVELED when
 * those dialects have it only as another wording; undefined when they do not have it.
 */
function levelIn(w: IndexWord, ds: Set<number>): number | undefined {
  const levels = levelsIn(w, ds);
  if (levels.length) return levels[0];
  const has = (d: number) => ds.size === 0 || ds.has(d);
  // The dialects of dialectsOf, without listing them (asked of every word for the text analysis).
  return w[3].some(([d]) => has(d)) || w[5].some(has) || w[6]?.some(has) ? UNLEVELED : undefined;
}

/** hanzi → when it is which of the words written so (data/mapping/homographs.tsv), in order. */
let rules: Map<string, HomographRule[]> | undefined;
export function homographRules(): Map<string, HomographRule[]> {
  if (rules) return rules;
  const m = new Map<string, HomographRule[]>();
  const re = (s?: string) => (s ? new RegExp(s, "u") : undefined);
  for (const [id, before, after, translation] of idx.homographs ?? []) {
    const w = wordsById.get(id);
    if (w) pushTo(m, w[1].replaceAll("…", ""), { id, before: re(before), after: re(after), translation: re(translation) });
  }
  return (rules = m);
}

const lexicons = new Map<string, Lexicon>();

/** levelIn of no dialect: the dialect does not have the word. */
const NONE = -9;
let wordLevels: Int8Array[] | undefined;
/**
 * levelIn of every word (idx.words order) in each dialect, worked out once in one pass: a lexicon
 * for several dialects takes for each word the lowest level of theirs, UNLEVELED if none has one,
 * as levelIn of the dialects together would.
 */
function levelsByDialect(): Int8Array[] {
  if (wordLevels) return wordLevels;
  const out = idx.dialects.map(() => new Int8Array(idx.words.length).fill(NONE));
  const lower = (d: number, i: number, level: number) => {
    const ls = out[d];
    if (ls && (ls[i] === NONE || level < ls[i]!)) ls[i] = level;
  };
  idx.words.forEach((w, i) => {
    // as levelsIn, for every dialect at once
    if (!w[8] && !varietyHeads.has(w[0]) && !synonymHeads.has(w[0])) for (const d of w[5]) lower(d, i, idx.concepts[w[2]]![0]);
    else for (const ci of listedConcepts(w)) for (const d of listedIn(w, ci)) lower(d, i, idx.concepts[ci]![0]);
    for (const d of [...w[3].map(([x]) => x), ...w[5], ...(w[6] ?? [])]) if (out[d]?.[i] === NONE) out[d]![i] = UNLEVELED;
  });
  return (wordLevels = out);
}

/** The words of the dialects `ds` (empty = every dialect) for text analysis, each at its level there, the site's own words included. */
export function lexiconFor(ds: Set<number>): Lexicon {
  return getOr(lexicons, [...ds].sort((a, b) => a - b).join(","), () => {
    const byDialect = levelsByDialect();
    const chosen = ds.size ? byDialect.filter((_, d) => ds.has(d)) : byDialect;
    const words: LexWord[] = [];
    idx.words.forEach((w, i) => {
      let level = NONE;
      for (const ls of chosen) {
        const l = ls[i]!;
        if (l === NONE) continue;
        if (level === NONE || (l >= 0 && (level < 0 || l < level))) level = l;
      }
      if (level !== NONE) words.push({ id: w[0], hanzi: w[1], level });
    });
    // Earlier hanzi of words (濞 for 鼻), in the dialects that wrote them so: the word as it is now.
    for (const [id, hanzi, olds] of idx.oldHanzi) {
      const w = wordsById.get(id);
      const mine = ds.size ? olds.filter((d) => ds.has(d)) : olds;
      const level = w && mine.length ? levelIn(w, new Set(mine)) : undefined;
      if (level !== undefined) words.push({ id, hanzi, level, old: true });
    }
    // Those other dialects still write (饒平 已, 異 before), when every dialect chosen changed them.
    for (const [id, hanzi, olds] of idx.dialectOldHanzi) {
      const level = ds.size && [...ds].every((d) => olds.includes(d)) ? levelIn(wordsById.get(id)!, ds) : undefined;
      if (level !== undefined) words.push({ id, hanzi, level, old: true });
    }
    // Variant writings (歹性地 for 否性地), in the dialects that write them so: the word, at its level there.
    const variantIds = new Set((idx.variants ?? []).map((v) => v[3]));
    const listed = new Set(words.filter((x) => variantIds.has(x.id)).map((x) => `${x.id}\t${x.hanzi}`));
    for (const [, d, , id, hanzi] of idx.variants ?? []) {
      const w = wordsById.get(id);
      const level = w && (!ds.size || ds.has(d)) ? levelIn(w, new Set([d])) : undefined;
      if (level !== undefined && !listed.has(`${id}\t${hanzi}`)) {
        listed.add(`${id}\t${hanzi}`);
        words.push({ id, hanzi, level });
      }
    }
    // Words this site adds, in their dialects.
    for (const [id, hanzi, eds] of idx.extraWords ?? []) if (!ds.size || eds.some((d) => ds.has(d))) words.push({ id, hanzi, level: SUPPLEMENT });
    // Related words of no list (下想 of 上想), in the dialects whose glosses name them: as the site's own words.
    for (const [id, hanzi] of relatedWords) if (!ds.size || (relatedOf.get(id) ?? []).some(([, d]) => ds.has(d))) words.push({ id, hanzi, level: SUPPLEMENT });
    // Phrases with a set split; one kept whole is a word of other dialects' lists that these use too (平常時, on 大埔's).
    const cuts = idx.cuts ?? [];
    const whole = new Set(cuts.filter((c) => !c.includes("|")));
    const mine = new Set(words.filter((w) => whole.has(w.hanzi)).map((w) => w.hanzi));
    for (const w of idx.words) if (whole.has(w[1]) && !mine.has(w[1])) words.push({ id: w[0], hanzi: w[1], level: levelIn(w, new Set())! });
    return makeLexicon(words, cuts);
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
/** Years of the data on the site: 「115」, 「113–115」 or 「111、113–115」. */
export function yearRange(): string {
  const ys = [...pastYears(), idx.year];
  const runs: number[][] = [];
  for (const y of ys) {
    const last = runs.at(-1);
    if (last && y === last.at(-1)! + 1) last.push(y);
    else runs.push([y]);
  }
  return runs.map((r) => (r.length > 1 ? `${r[0]}–${r.at(-1)}` : `${r[0]}`)).join("、");
}

// ------------------------------------------------------------ word lists

/** A row of a year's list: [concept index, dialect, lists (bits, as in VarietyRow), hanzi, pinyin, latest word ID (0 = none)] */
export type ListRow = [number, number, number, string, string, number];

/**
 * A year's word lists, the latest (from index.json) or an earlier one (years/<year>.json, unpacked),
 * with each entry's rows by "concept|dialect": bit 0 the dialect's base list, bit v the wordings of
 * local variety v in 【】; with SYNONYM_BIT, the wordings in （） beside the headword of those lists.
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
  for (const [ci, d, bits, id, pinyin] of idx.synonymRows) {
    const w = wordsById.get(id);
    if (w) addListRow(byEntry, [ci, d, bits | SYNONYM_BIT, w[1], pinyin, id]);
  }
  // Variant writings (否性地（歹性地）), with the reading of the word they are written for.
  for (const [ci, d, bits, id, hanzi] of idx.variants ?? []) {
    const w = wordsById.get(id);
    if (w) addListRow(byEntry, [ci, d, bits | SYNONYM_BIT, hanzi, mainReadingIn(w, ci, d), id]);
  }
  const concepts = idx.concepts.map(([l, code, cat, gloss]): [number, string, number, string] => [l, code, cat, gloss]);
  // Glosses the site says otherwise: the lists as the source has them, the concept's meaning and the readings; not where the
  // site splits off a homograph (打胎 稻麥含苞, 槓 of 「兩槓𣛮」): the entry's meanings as the site has them (homographsIn).
  for (const [ci, meaning, readings] of idx.sourceAsIs ?? []) {
    if (splitConcepts().has(ci)) continue;
    concepts[ci]![3] = meaning;
    for (const [d, hanzi, pinyin] of readings)
      for (const row of byEntry.get(`${ci}|${d}`) ?? []) if (row[3] === hanzi && !(row[2] & SYNONYM_BIT)) row[4] = pinyin;
  }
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

/** The rows of an entry: its wordings, or the wordings in （） beside them (`synonyms`). */
const entryRows = (p: YearListsData, ci: number, d: number, synonyms: boolean) =>
  (p.byEntry.get(`${ci}|${d}`) ?? []).filter((r) => Boolean(r[2] & SYNONYM_BIT) === synonyms);

/** The local variety whose wordings `v` (> 0) reads: itself or its fallback; 0 = the base headword. */
function wordingsOf(p: YearListsData, ci: number, d: number, v: number): number {
  const rows = entryRows(p, ci, d, false);
  for (let k = v, n = 0; k && n < 5; k = idx.varieties[d]?.[k]?.fallback ?? 0, n++) if (rows.some((r) => r[2] & (1 << k))) return k;
  return 0;
}

/** Wordings of local variety `v` (> 0), its fallback included; undefined = the base headword. */
export function listWordings(p: YearListsData, ci: number, d: number, v: number): ListRow[] | undefined {
  const k = wordingsOf(p, ci, d, v);
  return k ? entryRows(p, ci, d, false).filter((r) => r[2] & (1 << k)) : undefined;
}

/** The row of the dialect's base list. */
export const listBase = (p: YearListsData, ci: number, d: number) => entryRows(p, ci, d, false).find((r) => r[2] & 1);

/**
 * The wordings in （） beside the headword of local variety `v`'s list (0 = the base list): beside
 * the wordings it reads (its fallback's, else the base headword).
 */
export function listSynonyms(p: YearListsData, ci: number, d: number, v = 0): ListRow[] {
  const bit = 1 << (v ? wordingsOf(p, ci, d, v) : 0);
  return entryRows(p, ci, d, true).filter((r) => r[2] & bit);
}
