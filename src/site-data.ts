/**
 * Compact JSON shapes shipped to the website (site/public/data).
 * Arrays with positional fields keep the files small; dialects and categories
 * are referenced by index into SiteIndex.dialects / SiteIndex.categories.
 */
import type { Split } from "./example-places.ts";
import type { DialectId, Variety } from "./model.ts";

/**
 * [hanzi, pinyin, variety ("" = base), synonym: 0 = no, 1 = a wording in （）, 2 = a variant writing in （）
 * of the form it is beside (異寫, model.ts Form.variantOf)]
 */
export type SiteForm = [string, string, string, number];

/**
 * [level, code, category index, gloss of the first dialect without its examples (src/gloss.ts), parts of speech]
 * - parts of speech: indices into SiteIndex.pos, in the source's order; one list when every
 *   dialect's entry has the same, else a list per dialect index (empty for a dialect with no entry)
 */
export type IndexConcept = [number, string, number, string, number[] | number[][]];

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
 *   mentioned by, main readings [dialect index, pinyin] there]; readings and alternative hanzi of
 *   those concepts are merged in as well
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
  [number, number[], number[], [number, string][]?][]?,
];

/**
 * A local variety's entry of one concept (四縣 六堆・美濃, 饒平 卓蘭・平鎮):
 * [concept index, dialect index, varieties (bit 1 << variety index), word ID, pinyin, certified (1/0)]
 * - one row per wording of the variety (forms in 【】 that are not synonyms; the synonyms when 【】
 *   reads only those, 浴堂（洗身間）【seˋ siinˊ gianˊ】), wordings that differ from the base headword
 *   first; a (concept, dialect, variety) with no row reads as its fallback
 * - certified: the word is not the dialect's base headword there, but on the word list of the
 *   variety, with the concept's level and code (六堆「鴨胲仔」 for 四縣「電球仔」); an entry with
 *   only 【】 (四縣「【賭拗蠻】」) has no base headword, so all its rows are certified
 */
export type VarietyRow = [number, number, number, number, string, number];

/**
 * A wording in （） beside a headword on a list (四縣「屁（屁卵）」: 屁卵; 饒平卓蘭「【跌撇（毋見撇）】」:
 * 毋見撇): [concept index, dialect index, lists (bits as in VarietyRow: 1 = the dialect's base
 * list, 1 << v = local variety v's wordings in 【】), word ID, pinyin]. On the word list with the
 * headword, so a certified word of the dialect at the concept's level.
 */
export type SynonymRow = [number, number, number, number, string];

/**
 * A variant writing in （） beside a wording on a list (詔安「否性地（歹性地）」: 歹性地), the same word
 * written otherwise (model.ts Form.variantOf): [concept index, dialect index, lists (bits as in
 * SynonymRow), word ID of the wording it is beside, hanzi]. No word of its own; found by search as
 * the word's, shown beside it on the lists.
 */
export type VariantRow = [number, number, number, number, string];

/**
 * A word added by this site, not on the word lists, for words the examples use (data/mapping/
 * extra-words.tsv): [id, hanzi, dialect indices, IDs of the site's words of the same meaning (其他說法: 夜市, 夜市仔),
 * the site's note on it]. No reading or gloss; its IDs are apart from the lists' words (90001 on).
 */
export type ExtraWord = [number, string, number[], number[]?, string?];

/**
 * A related word (相關詞) a concept's gloss names in a dialect (src/related.ts): [concept index, dialect index, word ID].
 * The word is one of the lists where its hanzi is (the one of that dialect first), else a RelatedWord.
 */
export type RelatedRow = [number, number, number];

/** A related word that is no word of the lists (data/related-ids.tsv): [id, hanzi]. No reading; its gloss is the notes naming it. */
export type RelatedWord = [number, string];

/**
 * A concept whose gloss or readings the site says otherwise (data/mapping/gloss-overrides.tsv: 槓, 材), as the source
 * has it, for the lists (詞表, 學習): [concept index, meaning, [dialect index, hanzi, pinyin][] of the readings changed].
 */
export type SourceAsIs = [number, string, [number, string, string][]];

/**
 * A 近義詞群 judged by hand (data/mapping/word-groups.tsv): [id, name, words, note?]. Each word stands for its
 * concept (w[2]); the group page lists every wording of those concepts (site/groups.ts).
 */
export type WordGroupRow = [number, string, number[], string?];

/**
 * A homograph of the site's (data/mapping/gloss-overrides.tsv rows with an ID: 槓 of 「兩槓𣛮」, 材 of 1 立方英呎, 打胎 稻麥含苞), a
 * word of its concept (IndexWord, its gloss in SiteIndex.mentionGlosses) with the same code as the list's word written the
 * same, another meaning: [id, rows, its concept, the word it is folded into?], what its page says instead of the concept's
 * entries (site/data.ts entriesFor), its examples [text, translation][] (site/examples.ts linkedWord: the word there links to
 * it). Folded into a word of another concept that means the same (data/mapping/same-word.tsv: 見人 不管什麼人 of 2-11-54 into
 * 饒平 2-12-34's), that word's page says it for the concept.
 */
export type SiteHomograph = [number, SiteHomographRow[], number, number | undefined, [string, string][]];

/**
 * A dialect of a homograph of the site's: [dialect index, pinyin ("" = the entry's), gloss, its examples (their numbers in the
 * entry, which the list's word leaves out), parts of speech (when not the entry's)?].
 */
export type SiteHomographRow = [number, string, string, number[], string[]?];

/**
 * Bit of a list row (YearLists, the site's list rows) for a wording in （） beside the headword of
 * the lists of its other bits (SynonymRow): listed with it, not counted as an entry. Above the
 * local varieties' bits.
 */
export const SYNONYM_BIT = 1 << 7;

/**
 * A word's earlier hanzi (更改用字: some hanzi swapped one for one, read the same, 濞 → 鼻), a
 * headword's or another wording's: [word ID of the latest, earlier hanzi, dialect indices, the
 * latest year each of those dialects' lists changed it]. Found by search; listed on the word's page
 * among the other wordings, not a word of its own. A final 1: once listed beside the word as another
 * wording (無幾多時【無一多時】), so its hanzi were not changed for the word's (not in 歷年用字).
 */
export type OldHanzi = [number, string, number[], number[], 1?];

/**
 * What the lists' 備註 say of a hanzi (src/hanzi-notes.ts): [hanzi, what it says ("" = 暫用字), the words
 * it is said of [word ID, dialect indices]], in concept order. With the hanzi on 單字 pages, 暫用字 also
 * after it on the words' pages.
 */
export type SiteHanziNote = [string, string, [number, number[]][]];

/**
 * A note of the site's on a reading of the latest lists, shown beside it in red (data/mapping/annotations.tsv: what the
 * recording says otherwise, where the reading comes from; 饒平卓蘭「雞囝」): [dialect index, variety ("" = base), hanzi,
 * pinyin as the site has it, note]. Not an erratum: the source is kept as it is.
 */
export type SiteAnnotation = [number, string, string, string, string];

/**
 * What the lists' 備註 say of a reading (src/entry-notes.ts: 本讀, 口語, 又讀), shown in grey by it: [dialect index, variety,
 * hanzi, pinyin as the site has it, the label of each alternative shown apart (the whole reading where it is not split;
 * "" = none), the readings the 標音 lacks [label, pinyin][]].
 */
export type SiteReadingLabels = [number, string, string, string, string[], [string, string][]];

/**
 * hanzi.json (歷年用字), one hanzi an edition swapped for another in its words and wordings, read the
 * same: [edition (its last year), earlier hanzi, hanzi instead, words], each word [word ID of the
 * latest year it continues as (0 = none), as written before, as the edition writes it, dialect indices].
 */
export type HanziYear = [number, string, string, [number, string, string, number[]][]];

/**
 * unicode.json (Unicode 修正), one character of the source files replaced (src/unicode-fixes.ts): [0 造字,
 * 1 compatibility ideograph, 2 注音符號, 3 a hanzi that looks the same, which this site leaves as it is; its code point (U+E700), the hanzi instead ("" = deleted), why, the
 * editions [edition (its last year), entries that have it in the files, entries that had it in the
 * edition before and are right in this one's files]], each entry [word ID of the latest year it continues as
 * (0 = none), headword, level, code, source columns it is in, dialect indices, how many times they have
 * the character].
 */
export type UnicodeFix = [number, string, string, string, [number, UnicodeEntry[], UnicodeEntry[]][]];
export type UnicodeEntry = [number, string, number, string, string[], number[], number];

/**
 * One year's lists: [year, levels published, lists missing [level, dialect index][] (a level some
 * dialects did not publish that year; left out when none)]
 */
export type Snapshot = [number, number[], [number, number][]?];

/** [word ID, before, after, translation]: patterns of what is around the word; "" or left out at the end: whatever it is. */
export type HomographRow = [id: number, before?: string, after?: string, translation?: string];

export interface SiteIndex {
  year: number;
  built: string;
  dialects: { id: DialectId; name: string }[];
  levels: string[];
  categories: string[];
  /** parts of speech (詞性), referenced by IndexConcept */
  pos: string[];
  /** concepts per detail chunk: concept i is in concepts/<floor(i / chunkSize)>.json */
  chunkSize: number;
  /** [dialect index, level, file name, sheet name] */
  sources: [number, number, string, string][];
  concepts: IndexConcept[];
  words: IndexWord[];
  /** [retired id, id that replaced it] (data/id-aliases.tsv, data/mapping/same-word.tsv) */
  aliases: [number, number][];
  /** local varieties by dialect index (see model.ts VARIETIES); dialects without any are absent */
  varieties: Record<number, Variety[]>;
  varietyRows: VarietyRow[];
  /** wordings in （） beside the headwords of the dialects and local varieties, in concept order */
  synonymRows: SynonymRow[];
  /** variant writings in （） beside the wordings of the lists (VariantRow), in concept order */
  variants: VariantRow[];
  /** words added by this site (ExtraWord) */
  extraWords: ExtraWord[];
  /** related words the glosses name (RelatedRow), in concept order */
  related: RelatedRow[];
  /** related words that are no word of the lists (RelatedWord) */
  relatedWords: RelatedWord[];
  /** the notes under each concept's meanings (src/gloss.ts GlossNote), for search and the lists: [concept index, dialect index, the notes, a line each] */
  conceptNotes?: [number, number, string][];
  /** the concepts whose gloss or readings the site says otherwise, as the source has them (SourceAsIs) */
  sourceAsIs?: SourceAsIs[];
  /** the site's homographs (SiteHomograph) */
  siteHomographs?: SiteHomograph[];
  /** 近義詞群 judged by hand (WordGroupRow) */
  wordGroups?: WordGroupRow[];
  /** phrases split in a set way, pieces divided by "|" (data/mapping/segmentation.tsv); without "|", a listed word every dialect's text may use */
  cuts: string[];
  /** when homographs mean which of them, in order (data/mapping/homographs.tsv) */
  homographs: HomographRow[];
  /** years with errata (errata/<year>.json) */
  errataYears: number[];
  /** every snapshot, oldest first: how far back history/ can look */
  snapshots: Snapshot[];
  /** years published as one and compared as one (src/link.ts editions), oldest first: [[110, 111], [112], …] */
  editions: number[][];
  /** words written with other hanzi in earlier years (OldHanzi), by word ID */
  oldHanzi: OldHanzi[];
  /**
   * [word ID, earlier hanzi, dialect indices]: earlier hanzi that other dialects still write the concept with, so
   * not in oldHanzi (饒平 已, 異 before 114; 四縣 still has 異). Earlier ones only in those dialects' texts.
   */
  dialectOldHanzi: [number, string, number[]][];
  /** hanzi of oldHanzi in no word now, which the latest examples do write (轉型; 猴型 is 猴形): not earlier ones by themselves */
  exampleHanzi: string;
  /** [word ID, gloss] of the words only named in a gloss that says more of them (src/gloss.ts mentionGloss), instead of their concept's */
  mentionGlosses: [number, string][];
  /** what 備註 say of single hanzi */
  hanziNotes: SiteHanziNote[];
  /** the site's notes on readings (SiteAnnotation) */
  annotations?: SiteAnnotation[];
  /** what the lists' 備註 say of readings (SiteReadingLabels) */
  readingLabels?: SiteReadingLabels[];
  /** [造字 or 注音符號 of the source files, hanzi instead ("" = deleted)] (src/char-fixes.ts) */
  charFixes: [string, string][];
}

/**
 * One fix of a source cell (src/errata.ts), in errata/<year>.json:
 * [kind (index into ERRATUM_KINDS), dialect index, level, code, headword, field, from, to, reason,
 *  word ID of the entry's headword (latest year only; 0 = none)]
 */
export type SiteErratum = [number, number, number, string, string, string, string, string, string, number];

/**
 * chars.json: the readings of each hanzi in the latest lists (src/char-readings.ts), by hanzi:
 * [dialect index, variety index (SiteIndex.varieties; 0 = the base), reading, IDs of the words read
 * so, in list order]; a dialect's readings in variety order, the most used first.
 */
export type SiteChars = Record<string, [number, number, string, number[]][]>;

/**
 * examples.json, for searching the example sentences: each example of the latest year once, those
 * quoted in the gloss too (src/gloss.ts),
 * [concept index, dialects using it (bit per dialect index), text, translation ("" when the same as
 * the text), tag (歇後語 …, left out when none and with no audio), audio (ExampleAudio; left out
 * when none)], in concept order.
 */
export type SiteExample = [number, number, string, string, string?, ExampleAudio[]?];

/**
 * An example's recordings and places in one dialect, where it has either: [dialect index, its index
 * in the entry, times read (DetailEntry recording), splits (SiteExampleRow; 0 none), 饒平 readers
 * after 新竹 (clipReaders, "|" between)]; the last two left out when none.
 */
export type ExampleAudio = [number, number, number, (Split[] | 0)?, string?];

/**
 * An example in an entry: [text, translation, tag, splits]; splits only where places read it
 * otherwise (四縣, 饒平): what each （） of the text replaces (src/example-places.ts Split).
 */
export type SiteExampleRow = [string, string, string, Split[]?];

/**
 * [dialect index, forms, gloss, examples (SiteExampleRow), pos, note, raw [headword, pinyin], recording?, source gloss?]
 * - recording: its clips on the audio sites (src/audio.ts clipUrl), [readings, examples]: bit i of
 *   readings for reading i (spokenReadings' order); for each example, bit n for the n-th time it is
 *   read (0 = the first; 四縣 and 饒平 read some again for other places, clipReaders). Trailing
 *   examples without any are left out; the whole is left out (null when a source gloss follows) when the entry has none.
 * - source gloss: the gloss as the source has it, where the site's differs (data/mapping/gloss-overrides.tsv): what
 *   資料來源 shows and compares (null: none, the shown examples following)
 * - shown examples: on the site only (site/data.ts entriesFor), the numbers of the examples a word's page shows, when not all
 *   (the site's homographs share an entry's examples out: 打胎 of 稻麥含苞 has the second)
 */
export type DetailEntry = [number, SiteForm[], string, SiteExampleRow[], string[], string, [string, string], ([number, number[]] | null)?, (string | null)?, number[]?];

/** One chunk file: the entries of each concept in the chunk, in concept order. */
export type DetailChunk = DetailEntry[][];

/**
 * An earlier version of an entry (src/history.ts), as the site uses it:
 * [parent step (-1 = the entry itself), year, level, code, merged (1/0), changes, raw [headword, pinyin],
 * split]
 * - changes: [field number (HISTORY_FIELDS), kind (ChangeKind), earlier text (fieldValue; left out
 *   when empty, and for headword and pinyin, which are in raw)] for the fields that differ from the
 *   version it became (the parent)
 * - merged: the parent also continues another earlier entry, listed before this one
 * - split: where its list entry was split, every place it went on at, the parent's too (in any dialect)
 */
export type SiteHistoryStep = [number, number, number, string, number, [number, number, string?][], [string, string], SplitInto[]?];

/**
 * A place a list entry that was split went on at: [level, code, its headwords [hanzi, word ID of the
 * latest year it continues as (0 = none)], the dialects (indices) that went on there, 1 for the one
 * it mainly went on at: what is at the others was split off].
 */
export type SplitInto = [number, string, [string, number][], number[], 1?];

/**
 * A SiteHistoryStep as stored, without what it shares with the version it became (most earlier
 * versions are the same entry, unchanged): [parent, year, level, code, merged, changes, headword,
 * pinyin, split], where level, code, headword and pinyin are null when the same as the parent's, split
 * when it was not; trailing nulls, merged 0 and empty changes are left out. Parents come before their steps.
 */
export type PackedHistoryStep = [number, number, ...(number | string | null | [number, number, string?][] | SplitInto[])[]];

/**
 * An entry elsewhere that part of a list entry of a concept's history went on as when that was split
 * (src/history.ts branchesOf): [year, level, code, its headword's hanzi, word ID of the latest year
 * (0 = none), the entry's text (as a DetailEntry, without forms), category, steps back through the split entry].
 */
export type HistoryBranch = [number, number, string, string, number, DetailEntry, string, PackedHistoryStep[]];

/**
 * One file history/<n>.json, beside concepts/<n>.json: per concept its dialects (bit 1 << dialect
 * index; the entries, in dialect order), per entry its steps, newest first, and what was split off
 * from them (left out when nothing).
 */
export type HistoryChunk = [number, PackedHistoryStep[][], HistoryBranch[]?][];

/**
 * One entry of a concept on a 異動紀錄 page (YearChanges), as the year lists it:
 * [dialect index, hanzi of its headword, word ID of the latest year it continues as (0 = no longer
 * listed), raw [headword, pinyin], gloss, examples [text, translation, tag], pos, note,
 * steps to the entries of the lists before it it continues (PackedHistoryStep, one step back)].
 * Gloss, examples (text and tag; translation), pos and note are given only when a step changes
 * them, else left empty: the record shows nothing else of them.
 */
export type ChangeEntry = [number, string, number, [string, string], string, [string, string, string][], string[], string, PackedHistoryStep[]];

/**
 * changes/<year>.json: the 異動紀錄 of one edition (years published as one, src/link.ts editions,
 * under its last year) against the lists in force before it, written for every edition with an
 * earlier one. Records are made on the site (site/history.ts conceptHistory), the same as on the
 * entry page.
 * - years: the edition's years (113, 114)
 * - concepts: the edition's concepts where something changed (an entry new, moved, merged or
 *   edited): [year, level, code, category, entries]
 * - removed: entries of the lists before, of the levels the year publishes, that it does not
 *   continue, per concept there: [year, level, code, gloss, gone [dialect index, hanzi][],
 *   dialect indices of the concept there]
 */
export interface YearChanges {
  year: number;
  years: number[];
  concepts: [number, number, string, string, ChangeEntry[]][];
  removed: [number, number, string, string, [number, string][], number[]][];
}

/**
 * One row of an earlier year's list (YearLists), with what is already known left out:
 * - a number: the dialect index; its base list's headword, written and read as the latest word,
 *   which is the word of the row before
 * - [dialect index, word ID]: the same, another word
 * - [dialect index, word ID, lists, hanzi, pinyin]: lists as bits (1 << variety index; bit 0 = the
 *   dialect's base list, other bits a local variety's wordings in 【】, as in VarietyRow; with
 *   SYNONYM_BIT, a wording in （） beside the headword of those lists); hanzi null =
 *   the word's, pinyin null = the word's first reading in the dialect (trailing nulls left out)
 * Word ID: the word of the latest year the entry continues as; 0 = no longer listed.
 */
export type PackedYearRow = number | [number, number] | [number, number, number, (string | null)?, (string | null)?];

/**
 * years/<year>.json: the word lists of an earlier edition (src/model.ts EDITIONS, under its last
 * year; the lists pages); years: its years.
 * concepts: [level, code, category index, gloss of the first dialect without its examples (null = the latest concept's),
 * index of the latest concept its entries continue in (-1 = none), rows (dialect order)]
 */
export interface YearLists {
  year: number;
  years: number[];
  /** [dialect index, level, file name, sheet name] */
  sources: [number, number, string, string][];
  categories: string[];
  concepts: [number, string, number, string | null, number, PackedYearRow[]][];
}
