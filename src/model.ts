/** Shared data model for extracted vocabulary entries. */

export const DIALECTS = [
  { id: "sixian", prefix: "si", name: "四縣" },
  { id: "hailu", prefix: "ha", name: "海陸" },
  { id: "dabu", prefix: "da", name: "大埔" },
  { id: "raoping", prefix: "ra", name: "饒平" },
  { id: "zhaoan", prefix: "zh", name: "詔安" },
] as const;

export type DialectId = (typeof DIALECTS)[number]["id"];

/**
 * Local varieties with word lists of their own, the base variety first. A variety reads the forms
 * whose `Form.variety` is in `forms`; where it has none it reads as its `fallback` variety
 * (美濃 → 六堆 → 苗栗). `region`: where it is spoken (「南部六堆」→「四縣腔南部六堆地區」), for the site's tooltips.
 */
export interface Variety {
  name: string;
  forms: string[];
  fallback: number;
  region: string;
}

export const VARIETIES: Partial<Record<DialectId, Variety[]>> = {
  sixian: [
    { name: "苗栗", forms: [], fallback: 0, region: "苗栗" },
    { name: "六堆", forms: ["南四縣"], fallback: 0, region: "南部六堆" },
    { name: "美濃", forms: ["美濃"], fallback: 1, region: "美濃" },
  ],
  raoping: [
    { name: "新竹", forms: [], fallback: 0, region: "新竹" },
    { name: "卓蘭", forms: ["卓蘭", "卓蘭、平鎮"], fallback: 0, region: "苗栗卓蘭" },
    { name: "平鎮", forms: ["平鎮", "卓蘭、平鎮"], fallback: 0, region: "桃園平鎮" },
  ],
};

/** Index = the level digit used in 客委會 codes (編碼「級別-流水碼」). */
export const LEVELS = ["基礎級", "初級", "中級", "中高級", "高級"] as const;
/** The levels in two characters, for badges and buttons. */
export const LEVEL_SHORT = ["基礎", "初級", "中級", "中高", "高級"];
export type Level = 0 | 1 | 2 | 3 | 4;

/**
 * Years compared as one edition (異動紀錄) and shown as one on the 詞表 pages, oldest first, chosen
 * by hand from what 客委會 published: 110 初級–中高級 with 111 高級, 113 高級 with 114 基礎級–中高級,
 * so that each edition has every level. A word listed at two levels (準則, 中級 9-244 and 高級 8-372)
 * is then not taken for one moving between the years of an edition. A year not named here is an
 * edition of its own (107, 108, 109: 初級–中高級; 高級 was first published in 111).
 */
export const EDITIONS: readonly (readonly number[])[] = [[110, 111], [112], [113, 114], [115]];

/**
 * 初級 before 112 (107–110) is the old list: about 1,283 words in one list, with codes and category
 * numbers of its own. 112 split its words into 基礎級 and 初級 with new codes, so an old code says
 * nothing of a new one, and a word of the old 初級 now in 基礎級 or 初級 stayed where it was.
 */
export const oldBeginnerList = (year: number, level: number) => level === 1 && year < 112;

interface ListPlace {
  year: number;
  level: number;
  code: string;
}

/** An entry kept its level: the same, or from the old 初級 into 基礎級 or 初級. */
export function sameLevel(from: ListPlace, to: ListPlace): boolean {
  if (oldBeginnerList(from.year, from.level) && !oldBeginnerList(to.year, to.level)) return to.level <= 1;
  return from.level === to.level;
}

/**
 * An entry stayed where it was: same level and code, or from the old 初級 into 基礎級 or 初級 (the
 * code then says nothing).
 */
export function stayed(from: ListPlace, to: ListPlace): boolean {
  if (oldBeginnerList(from.year, from.level) && !oldBeginnerList(to.year, to.level)) return to.level <= 1;
  return from.level === to.level && from.code === to.code;
}

/**
 * One written form of an entry.
 * - `variety` absent: the dialect's base variety (四縣 = 北四縣, 饒平 = 新竹).
 * - `synonym`: an alternative wording given in （）.
 * - `variantOf`: a synonym that is the same word written otherwise (異寫): the source gives it no
 *   reading of its own, so it reads as the form it is beside, whose hanzi this is (否性地（歹性地）
 *   painn^ sin^ ti: 歹性地 is 否性地's). Not a word of its own.
 */
export interface Form {
  hanzi: string;
  pinyin: string;
  variety?: string;
  synonym?: boolean;
  variantOf?: string;
}

export interface Example {
  text: string;
  translation: string;
  /** 諺 / 歇 / 山 / 謠 — the source marker at the end of the example. */
  tag?: string;
}

/**
 * One dialect's entry for one concept in one year's word list.
 * Within a year, (dialect, level, code) is unique, and entries of different
 * dialects with the same (level, code) are the same concept.
 */
export interface Entry {
  year: number;
  dialect: DialectId;
  level: Level;
  /**
   * 客委會 code. In 115 it is「分類-流水號」, unique only within a level
   * (the 編輯說明 describes「級別-流水碼」, which the data does not follow).
   */
  code: string;
  category: string;
  pos: string[];
  forms: Form[];
  gloss: string;
  examples: Example[];
  note: string;
  /**
   * Other wordings with the same meaning named only in the gloss
   * (「亦可說「狐疑」」), hanzi only: the source gives no reading. Absent when none.
   */
  mentions?: string[];
  /** Headword and romanisation cells as published (bracket notation intact). */
  raw: { headword: string; pinyin: string };
}

/**
 * A category's name without its number (「1人體與醫療」 → 「人體與醫療」): the old lists (107–110 初級)
 * number the categories in another order (3外在活動與動作, 15代詞) than those from 110 中級 on
 * (4外在活動與動作, 3代詞).
 */
export const categoryName = (c: string) => c.replace(/^\d+/, "");

/** The entry's main wording: its first form, or the headword cell when it has none. */
export const headHanzi = (e: Entry) => e.forms[0]?.hanzi ?? e.raw.headword;

/** Sort key for 客委會 codes like "12-3" or "2-1762-ha": numbers as numbers. */
export function compareCodes(a: string, b: string): number {
  const pa = a.split("-");
  const pb = b.split("-");
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? "";
    const y = pb[i] ?? "";
    const nx = Number(x);
    const ny = Number(y);
    const d = x !== "" && y !== "" && !Number.isNaN(nx) && !Number.isNaN(ny) ? nx - ny : x.localeCompare(y);
    if (d) return d;
  }
  return 0;
}

/** Where one (dialect, level) list of a year came from. */
export interface SourceFile {
  dialect: DialectId;
  level: Level;
  file: string;
  sheet: string;
  zipUrl: string;
  /** fields of the entries the list has no column for (111 高級: translations; 四縣 also part of speech) */
  unpublished?: UnpublishedField[];
}

/** Fields of an entry a list may not publish at all (src/history.ts HISTORY_FIELDS). */
export type UnpublishedField = "pos" | "translations" | "note" | "category";

export interface Issue {
  where: string;
  kind: string;
  detail: string;
}
