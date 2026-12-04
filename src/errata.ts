/**
 * Errata of one year's source files: every change npm run extract makes to a cell's content,
 * beyond the general typography cleanup, written to data/snapshots/<year>/errata.tsv and shown
 * on the site's 勘誤表 page.
 */
import type { DialectId, Level } from "./model.ts";

export type ErratumKind =
  /** a fix of one cell from data/mapping/corrections.tsv */
  | "cell"
  /** category cell numbered unlike the code (「分類-流水號」): the level's category with that number */
  | "category"
  /** part of speech of an unreliable list replaced by the one the other four dialects agree on */
  | "pos"
  /** private-use character (造字) replaced by data/mapping/pua.tsv */
  | "pua"
  /** an entry kept as the source has it, with a remark (data/mapping/remarks.tsv); no field, from or to */
  | "remark";

export const ERRATUM_KINDS: ErratumKind[] = ["cell", "category", "pos", "pua", "remark"];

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
}

const COLUMNS = ["kind", "dialect", "level", "code", "headword", "field", "from", "to", "reason"] as const;

const escape = (s: string) => s.replace(/\\/g, "\\\\").replace(/\t/g, "\\t").replace(/\n/g, "\\n");
const unescape = (s: string) => s.replace(/\\([\\tn])/g, (_, c: string) => (c === "n" ? "\n" : c === "t" ? "\t" : "\\"));

export function formatErrata(rows: Erratum[]): string {
  return [COLUMNS.join("\t"), ...rows.map((r) => COLUMNS.map((c) => escape(String(r[c]))).join("\t"))].join("\n") + "\n";
}

export function parseErrata(tsv: string): Erratum[] {
  const [head, ...lines] = tsv.split("\n").filter(Boolean);
  const cols = head!.split("\t");
  return lines.map((l) => {
    const cells = l.split("\t").map(unescape);
    const r = Object.fromEntries(cols.map((c, i) => [c, cells[i] ?? ""])) as Record<string, string>;
    return { ...r, level: Number(r.level) as Level } as unknown as Erratum;
  });
}
