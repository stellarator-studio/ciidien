/**
 * Errata of one year's source files: every change npm run extract makes to a cell's content,
 * beyond the general typography cleanup, written to data/snapshots/<year>/errata.tsv and shown
 * on the site's 勘誤表 page.
 */
import type { DialectId, Level } from "./model.ts";
import { formatTsv, parseTsv } from "./tsv.ts";

export type ErratumKind =
  /** a fix of one cell from data/mapping/corrections.tsv */
  | "cell"
  /** category cell numbered unlike the code (「分類-流水號」): the level's category with that number */
  | "category"
  /** part of speech of an unreliable list replaced by the one the other four dialects agree on */
  | "pos"
  /** private-use character (造字) replaced by data/mapping/pua.tsv */
  | "pua"
  /** CJK compatibility ideograph replaced by the unified one, the same hanzi (來 U+F92D → U+4F86) */
  | "compat"
  /** an entry kept as the source has it, with a remark (data/mapping/remarks.tsv); no field, from or to */
  | "remark";

export const ERRATUM_KINDS: ErratumKind[] = ["cell", "category", "pos", "pua", "compat", "remark"];

export interface Erratum {
  kind: ErratumKind;
  dialect: DialectId;
  level: Level;
  code: string;
  /** the entry's headword cell, as in the source (after corrections) */
  headword: string;
  /** source column (src/extract.ts Field), e.g. pinyin, examples, pos */
  field: string;
  from: string;
  to: string;
  reason: string;
  /** of pua and compat: how many times the cell has the character */
  count?: number;
}

const COLUMNS = ["kind", "dialect", "level", "code", "headword", "field", "from", "to", "reason", "count"] as const;

export function formatErrata(rows: Erratum[]): string {
  return formatTsv(COLUMNS, rows.map((r) => ({ ...r, count: r.count ?? "" })));
}

export function parseErrata(tsv: string): Erratum[] {
  return parseTsv<(typeof COLUMNS)[number]>(tsv).map(({ count, ...r }) => ({ ...r, level: Number(r.level) as Level, ...(count ? { count: Number(count) } : {}) }) as Erratum);
}

/** A character's code point as the errata write it: 「U+E700」. */
export const codePoint = (ch: string) => `U+${ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}`;
