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
 * [id, hanzi, concept index, readings, alternative hanzi]
 * - readings: [dialect index, pinyin] — every form of each dialect, the main reading first per dialect
 * - alternative hanzi: [dialect index, hanzi] — synonym / local-variety wordings that differ from `hanzi`
 */
export type IndexWord = [number, string, number, [number, string][], [number, string][]];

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
}

/** [dialect index, forms, gloss, examples [text, translation, tag], pos, note, raw [headword, pinyin]] */
export type DetailEntry = [number, SiteForm[], string, [string, string, string][], string[], string, [string, string]];

/** One chunk file: the entries of each concept in the chunk, in concept order. */
export type DetailChunk = DetailEntry[][];
