/**
 * Hanzi that phones' system fonts often lack: CJK Ext-A and the supplementary ideographic
 * planes (𠊎). The site ships a fallback font for those that appear in data/ (scripts/build-font.ts).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export const isRareHan = (cp: number) => (cp >= 0x3400 && cp <= 0x4dbf) || (cp >= 0x20000 && cp <= 0x3ffff);

/** Every rare hanzi in the .json, .jsonl and .tsv files under `dir`, as code points. */
export function rareHanIn(dir: string): Set<number> {
  const out = new Set<number>();
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(jsonl?|tsv)$/.test(name)) {
        for (const ch of readFileSync(p, "utf8")) {
          const cp = ch.codePointAt(0)!;
          if (isRareHan(cp)) out.add(cp);
        }
      }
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
