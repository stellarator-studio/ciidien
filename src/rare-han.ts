/**
 * Hanzi that phones' system fonts often lack: CJK Ext-A and the supplementary ideographic
 * planes (𠊎). The site ships a fallback font for those that appear in data/ (scripts/build-font.ts).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const RARE_HAN = /[\u{3400}-\u{4DBF}\u{20000}-\u{3FFFF}]/gu;

/** The files whose rare hanzi count: .json, .jsonl and .tsv. */
export const RARE_HAN_FILES = /\.(jsonl?|tsv)$/;

/** Adds the rare hanzi of `text` to `out`, as code points. */
export function addRareHan(text: string, out: Set<number>) {
  for (const ch of text.match(RARE_HAN) ?? []) out.add(ch.codePointAt(0)!);
}

/** Every rare hanzi in the .json, .jsonl and .tsv files under `dir`, as code points. */
export function rareHanIn(dir: string): Set<number> {
  const out = new Set<number>();
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (RARE_HAN_FILES.test(name)) addRareHan(readFileSync(p, "utf8"), out);
    }
  };
  walk(dir);
  return out;
}

/** The fallback font's character list (site/public/fonts/han-ext.json). */
export interface FontCoverage {
  /** characters the font has */
  covered: string;
  /** rare characters of data/ that 全字庫 does not have either */
  missing: string;
}
