/**
 * A word that is also another wording (synonym, local wording, gloss mention) in other concepts
 * with the same meaning (data/mapping/same-word.tsv): readings there that agree with the word's
 * own readings are shown together with them; only the conflicting ones stay under the other concept.
 */
import type { DetailEntry, SiteForm } from "../src/site-data.ts";

/**
 * Readings a pinyin field allows, tones kept. "/" gives per-syllable alternatives
 * ("zuiˇ/zuiˊ muiˋ" → "zuiˇ muiˋ", "zuiˊ muiˋ"), or whole forms when every part has the same
 * number of syllables ("lo^ sid/lo^ siid"); " / " always separates whole forms.
 */
export function pinyinAlternatives(pinyin: string): string[] {
  return pinyin.split(" / ").flatMap((part) => {
    const syllables = (s: string) => s.trim().split(/\s+/).filter(Boolean);
    const whole = part.split("/").map(syllables);
    if (whole.length > 1 && whole[0]!.length > 1 && whole.every((w) => w.length === whole[0]!.length)) return whole.map((w) => w.join(" "));
    let out = [""];
    for (const s of syllables(part)) {
      const alts = s.split("/").filter(Boolean);
      out = out.flatMap((pre) => alts.map((a) => (pre ? `${pre} ${a}` : a)));
    }
    return out;
  });
}

/** 饒平 "卓蘭、桃園" is both varieties. */
const varietyKeys = (v: string) => (v === "卓蘭、桃園" ? ["卓蘭", "桃園"] : [v]);

export interface AlsoSplit {
  /**
   * dialect → forms for a dialect or variety the word has no reading for, synonym flag cleared;
   * empty when the word's readings already cover or only gain alternative readings from them
   */
  merged: Map<number, SiteForm[]>;
  /** dialect → [variety, readings] that the word's reading of that variety lacks: added as 又音 */
  extraReadings: Map<number, [string, string[]][]>;
  /** dialect → forms sharing no reading with the word's own reading of the same variety */
  kept: Map<number, SiteForm[]>;
}

/**
 * Split the forms written `hanzi` in another concept's entries by whether they agree with `own`
 * (dialect → the word's forms written `hanzi`). For each variety of a form: the word has no reading
 * yet (the form is merged), its readings cover the form's, or they share a reading and the form
 * adds others (又音). A form sharing no reading with the word's in some variety conflicts and is kept.
 * What is merged is added to `own`, so a later concept is checked against it too.
 */
export function splitAlso(hanzi: string, own: Map<number, SiteForm[]>, entries: DetailEntry[]): AlsoSplit {
  const merged = new Map<number, SiteForm[]>();
  const extraReadings = new Map<number, [string, string[]][]>();
  const kept = new Map<number, SiteForm[]>();
  const push = <T>(m: Map<number, T[]>, d: number, x: T) => (m.get(d) ?? m.set(d, []).get(d)!).push(x);
  for (const [d, forms] of entries.map((e) => [e[0], e[1].filter((f) => f[0] === hanzi)] as const)) {
    for (const f of forms) {
      const mine = own.get(d) ?? [];
      const alts = pinyinAlternatives(f[1]);
      const keys = varietyKeys(f[2]);
      const known = keys.map((v) => mine.filter((g) => varietyKeys(g[2]).includes(v)).flatMap((g) => pinyinAlternatives(g[1])));
      if (known.some((k) => k.length > 0 && !alts.some((a) => k.includes(a)))) {
        push(kept, d, f);
        continue;
      }
      if (!merged.has(d)) merged.set(d, []);
      const missing = keys.filter((_, i) => known[i]!.length === 0);
      if (missing.length) {
        const g: SiteForm = [hanzi, f[1], missing.length === keys.length ? f[2] : missing.join("、"), 0];
        push(merged, d, g);
        push(own, d, g);
      }
      keys.forEach((v, i) => {
        const extra = known[i]!.length ? alts.filter((a) => !known[i]!.includes(a)) : [];
        if (!extra.length) return;
        push(extraReadings, d, [v, extra] as [string, string[]]);
        push(own, d, [hanzi, extra.join(" / "), v, 0] as SiteForm);
      });
    }
  }
  return { merged, extraReadings, kept };
}

/** "dui" + ["di"] → "dui/di"; whole forms of several syllables are separated by " / ". */
function withReadings(pinyin: string, readings: string[]): string {
  const single = [pinyin, ...readings].every((p) => !/[\s]/.test(p.trim()));
  return single ? [pinyin, ...readings].join("/") : [pinyin, ...readings].join(" / ");
}

/**
 * Add 又音 (from splitAlso's extraReadings) to the word's form of each variety, its main form when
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
