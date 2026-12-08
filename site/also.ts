/**
 * A word that is also another wording (synonym, local wording, gloss mention) in other concepts
 * with the same meaning (data/mapping/same-word.tsv): its readings there are shown together with the
 * word's own.
 */
import { pushTo } from "../src/collections.ts";
import { hanziLength, pinyinAlternatives } from "../src/notation.ts";
import type { DetailEntry, SiteForm } from "../src/site-data.ts";

/** 饒平 "卓蘭、平鎮" is both varieties. */
const varietyKeys = (v: string) => (v === "卓蘭、平鎮" ? ["卓蘭", "平鎮"] : [v]);

/**
 * What the forms written `hanzi` in another concept's entries add to `own` (dialect → the word's forms
 * written `hanzi`). `forms`: those for a dialect or variety the word has no reading for, synonym flag
 * cleared; `readings`: [variety, readings] that the word's reading of that variety lacks (又音). What is
 * added goes into `own`, so a later concept is checked against it too.
 */
export function alsoReadings(hanzi: string, own: Map<number, SiteForm[]>, entries: DetailEntry[]): { forms: Map<number, SiteForm[]>; readings: Map<number, [string, string[]][]> } {
  const forms = new Map<number, SiteForm[]>();
  const readings = new Map<number, [string, string[]][]>();
  const length = hanziLength(hanzi);
  for (const [d, f] of entries.flatMap((e) => e[1].filter((x) => x[0] === hanzi).map((x) => [e[0], x] as const))) {
    const mine = own.get(d) ?? [];
    const alts = pinyinAlternatives(f[1], length);
    const keys = varietyKeys(f[2]);
    const known = keys.map((v) => mine.filter((g) => varietyKeys(g[2]).includes(v)).flatMap((g) => pinyinAlternatives(g[1], length)));
    const missing = keys.filter((_, i) => !known[i]!.length);
    if (missing.length) {
      const g: SiteForm = [hanzi, f[1], missing.length === keys.length ? f[2] : missing.join("、"), 0];
      pushTo(forms, d, g);
      pushTo(own, d, g);
    }
    keys.forEach((v, i) => {
      const extra = known[i]!.length ? alts.filter((a) => !known[i]!.includes(a)) : [];
      if (!extra.length) return;
      pushTo(readings, d, [v, extra] as [string, string[]]);
      pushTo(own, d, [hanzi, extra.join(" / "), v, 0] as SiteForm);
    });
  }
  return { forms, readings };
}

/** "dui" + ["di"] → "dui/di"; whole forms of several syllables are separated by " / ". */
function withReadings(pinyin: string, readings: string[]): string {
  const single = [pinyin, ...readings].every((p) => !/[\s]/.test(p.trim()));
  return single ? [pinyin, ...readings].join("/") : [pinyin, ...readings].join(" / ");
}

/**
 * Add 又音 (alsoReadings) to the word's form of each variety, its main form when
 * it has one; a variety without a form written `hanzi` gets a form of its own.
 */
export function addReadings(hanzi: string, forms: SiteForm[], extras: [string, string[]][]): SiteForm[] {
  const out = forms.map((f) => [...f] as SiteForm);
  for (const [v, readings] of extras) {
    const mine = out.filter((f) => f[0] === hanzi && varietyKeys(f[2]).includes(v));
    const f = mine.find((x) => !x[3]) ?? mine[0];
    if (f) f[1] = withReadings(f[1], readings);
    else out.push([hanzi, readings.join(" / "), v, 0]);
  }
  return out;
}
