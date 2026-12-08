/**
 * Unicode 修正 (the 用字 page): the characters of the source files replaced by others of Unicode, every
 * edition together, from the errata: 造字 (private-use characters, each font's own) and compatibility
 * ideographs (a second code point of a hanzi). Apart from those this site replaced, the entries where
 * a later edition's own files have the right hanzi (correctedInSource).
 */
import { getOr } from "./collections.ts";
import type { Erratum } from "./errata.ts";
import { DIALECTS, type Entry } from "./model.ts";
import type { UnicodeEntry, UnicodeFix } from "./site-data.ts";

const KINDS = ["pua", "compat"];

/** The text of the source column `field` in an entry, or what is made of it. */
const fieldText = (e: Entry, field: string) => (field === "headword" ? e.raw.headword : [e.gloss, ...e.examples.flatMap((x) => [x.text, x.translation]), e.note].join("\n"));

/**
 * Whether `later`, which `from` goes on as in the next edition, has in the source itself what this site
 * put in `from` (fix `x`): the hanzi is there, or the text without the character deleted, and neither
 * another character replaced by it nor a correction (`laterErrata`, the later entry's) brought it.
 */
export function correctedInSource(x: Erratum, from: Entry, later: Entry, laterErrata: Erratum[]): boolean {
  if (!KINDS.includes(x.kind)) return false;
  const here = laterErrata.filter((y) => (y.field === "headword") === (x.field === "headword"));
  const text = fieldText(later, x.field);
  if (!x.to) return !here.some((y) => y.from === x.from) && text === fieldText(from, x.field);
  return text.includes(x.to) && !here.some((y) => (KINDS.includes(y.kind) ? y.to === x.to : y.to.includes(x.to) && !y.from.includes(x.to)));
}

type Fix = Erratum & { id: number };

/**
 * The characters replaced, 造字 first; those now the same hanzi together, by the entries they are in;
 * those deleted last. `editions`: each edition's errata, with the word ID of the entry's headword in
 * the latest lists (0 = none); then the fixes its own files have by now (correctedInSource), at the
 * entry as it is there. An entry is counted once for its dialects and cells.
 */
export function unicodeFixes(editions: [number, Fix[], Fix[]?][]): UnicodeFix[] {
  const fixes = new Map<string, UnicodeFix>();
  const entries = new Map<string, UnicodeEntry>();
  for (const [y, errata, corrected = []] of editions) {
    for (const [e, own] of [...errata.map((x) => [x, 1] as const), ...corrected.map((x) => [x, 2] as const)]) {
      const kind = KINDS.indexOf(e.kind);
      if (kind < 0) continue;
      const key = `${kind}|${e.from}`;
      const years = getOr(fixes, key, (): UnicodeFix => [kind, e.from, e.to, e.reason, []])[4];
      if (years.at(-1)?.[0] !== y) years.push([y, [], []]);
      const entry = getOr(entries, [key, y, own, e.level, e.code, e.headword].join("|"), () => {
        const x: UnicodeEntry = [e.id, e.headword, e.level, e.code, [], []];
        years.at(-1)![own].push(x);
        return x;
      });
      entry[0] ||= e.id;
      const d = DIALECTS.findIndex((x) => x.id === e.dialect);
      if (!entry[4].includes(e.field)) entry[4].push(e.field);
      if (!entry[5].includes(d)) entry[5].push(d);
    }
  }
  for (const x of entries.values()) x[5].sort((a, b) => a - b);
  const list = [...fixes.values()];
  const size = (f: UnicodeFix) => f[4].reduce((n, [, es]) => n + es.length, 0);
  const ofHanzi = new Map<string, number>();
  for (const f of list) ofHanzi.set(`${f[0]}|${f[2]}`, (ofHanzi.get(`${f[0]}|${f[2]}`) ?? 0) + size(f));
  return list.sort(
    (a, b) =>
      a[0] - b[0] ||
      Number(!a[2]) - Number(!b[2]) ||
      ofHanzi.get(`${b[0]}|${b[2]}`)! - ofHanzi.get(`${a[0]}|${a[2]}`)! ||
      a[2].localeCompare(b[2]) ||
      size(b) - size(a) ||
      a[1].localeCompare(b[1]),
  );
}
