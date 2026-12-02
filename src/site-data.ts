/**
 * Compact JSON shapes shipped to the website (site/public/data).
 * Arrays with positional fields keep the files small; dialects and categories
 * are referenced by index into SiteIndex.dialects / SiteIndex.categories.
 */
import type { DialectId } from "./model.ts";

/** [hanzi, pinyin, variety ("" = base), synonym (1/0)] */
export type SiteForm = [string, string, string, number];

/** [level, code, category index, gloss of the first dialect] */
export type IndexConcept = [number, string, number, string];

/**
 * [id, hanzi, concept index, readings, alternative hanzi, headword dialects, mentioned by?, also in?, also headword in?]
 * - readings: [dialect index, pinyin] — for headword dialects every form of the entry, the main reading first;
 *   for other dialects the forms written `hanzi` (synonym, local wording)
 * - alternative hanzi: [dialect index, hanzi] — other wordings of the headword dialects' entries
 * - headword dialects: dialect indices using it as main headword; empty = not on the certified
 *   word list (a synonym, local wording or gloss mention), shown without level or category
 * - mentioned by: dialect indices that name it only in the gloss (亦可說「…」), with no reading
 * - also in: other concepts (indices) where it is a synonym, local wording or gloss mention with
 *   the same meaning (data/mapping/same-word.tsv); their readings are added to `readings`
 * - also headword in: other concepts where it is a certified headword with the same meaning
 *   (the same word listed again at another level or code): [concept index, headword dialects,
 *   mentioned by]; readings and alternative hanzi of those concepts are merged in as well
 */
export type IndexWord = [
  number,
  string,
  number,
  [number, string][],
  [number, string][],
  number[],
  number[]?,
  number[]?,
  [number, number[], number[]][]?,
];

export interface SiteIndex {
  year: number;
  built: string;
  dialects: { id: DialectId; name: string }[];
  levels: string[];
  categories: string[];
  /** concepts per detail chunk: concept i is in concepts/<floor(i / chunkSize)>.json */
  chunkSize: number;
  /** [dialect index, level, file name, sheet name] */
  sources: [number, number, string, string][];
  concepts: IndexConcept[];
  words: IndexWord[];
  /** [retired id, id that replaced it] (data/id-aliases.tsv, data/mapping/same-word.tsv) */
  aliases: [number, number][];
}

/** [dialect index, forms, gloss, examples [text, translation, tag], pos, note, raw [headword, pinyin]] */
export type DetailEntry = [number, SiteForm[], string, [string, string, string][], string[], string, [string, string]];

/** One chunk file: the entries of each concept in the chunk, in concept order. */
export type DetailChunk = DetailEntry[][];
