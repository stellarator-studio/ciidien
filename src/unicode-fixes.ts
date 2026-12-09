/**
 * Unicode 修正 (the 用字 page): the characters of the source files replaced by others of Unicode, every
 * edition together, from the errata: 造字 (private-use characters, each font's own) and compatibility
 * ideographs (a second code point of a hanzi). Apart from those this site replaced, the entries where
 * a later edition's own files have the right hanzi (correctedInSource). Besides, characters written for a
 * hanzi that looks the same (LOOKALIKES): 注音符號, which corrections.tsv puts right, and other hanzi,
 * which the snapshots keep as the files have them.
 */
import { getOr } from "./collections.ts";
import { codePoint, type Erratum, type ErratumKind } from "./errata.ts";
import { DIALECTS, type Entry } from "./model.ts";
import type { UnicodeEntry, UnicodeFix } from "./site-data.ts";

const KINDS = ["pua", "compat", "bopomofo", "lookalike"];

/** Characters the files had for a hanzi that looks the same, wherever they have them; one with uses of its own (幹 for 斡) is for corrections.tsv. */
export const LOOKALIKES: { kind: "bopomofo" | "lookalike"; from: string; to: string; reason: string }[] = [
  { kind: "bopomofo", from: "ㄚ", to: "丫", reason: "漢字「丫」誤作注音符號「ㄚ」；114 年度起作「丫」" },
  { kind: "bopomofo", from: "ㄔ", to: "彳", reason: "漢字「彳」誤作注音符號「ㄔ」；114 年度起作「彳亍」" },
  { kind: "bopomofo", from: "ㄤ", to: "尢", reason: "漢字「尢」誤作注音符號「ㄤ」；112、113 年度改用「齆」" },
  { kind: "lookalike", from: "朏", to: "胐", reason: "「朏」是月部，本義是新月的微光；「屎胐」（屁股）的「胐」是肉部。112 年度起各腔的詞表都作「胐」" },
  { kind: "lookalike", from: "朘", to: "脧", reason: "「朘」是月部，「脧」是肉部。111 年度兩個字混用，112 年度起都作「脧」" },
  { kind: "lookalike", from: "埸", to: "場", reason: "「埸」音易，是田界、邊界；112 年度起同句作「機場」" },
  { kind: "lookalike", from: "麋", to: "糜", reason: "「麋」是麋鹿，「糜」是粥；114 年度起同句作「糜」" },
  { kind: "lookalike", from: "垠", to: "埌", reason: "「垠」是邊際；113 年度起同編號的詞目作「埌」（long）" },
];

/** The part of an entry a source column is in: the headword, the translations, or the rest, whose columns differ by level and year. */
const partOf = (field: string) => (field === "headword" || field === "translations" ? field : "");

/** The text of the source column `field` in an entry, or what is made of it. */
const fieldText = (e: Entry, field: string) => {
  const part = partOf(field);
  if (part === "headword") return e.raw.headword;
  return (part ? e.examples.map((x) => x.translation) : [e.gloss, ...e.examples.map((x) => x.text), e.note]).join("\n");
};

/**
 * Whether `later`, which `from` goes on as in the next edition, has in the source itself what this site
 * put in `from` (fix `x`): the hanzi is there, or the text without the character deleted, and neither
 * another character replaced by it nor a correction (`laterErrata`, the later entry's) brought it.
 */
export function correctedInSource(x: Erratum, from: Entry, later: Entry, laterErrata: Erratum[]): boolean {
  if (!KINDS.includes(x.kind)) return false;
  const here = laterErrata.filter((y) => partOf(y.field) === partOf(x.field));
  const text = fieldText(later, x.field);
  if (!x.to) return !here.some((y) => y.from === x.from) && text === fieldText(from, x.field);
  return text.includes(x.to) && !here.some((y) => (KINDS.includes(y.kind) ? y.to === x.to : y.to.includes(x.to) && !y.from.includes(x.to)));
}

/** How many characters the entries have. */
export const charCount = (es: UnicodeEntry[]) => es.reduce((n, e) => n + e[6], 0);

type Fix = Omit<Erratum, "kind"> & { kind: ErratumKind | "bopomofo" | "lookalike"; id: number };
type LookalikeFix = Omit<Fix, "id">;

/** The cells of an entry that may have a lookalike, by source column. */
const cells = (e: Entry): [string, string][] => [
  ["headword", e.raw.headword],
  ["gloss", e.gloss],
  ["examples", e.examples.map((x) => x.text).join("\n")],
  ["translations", e.examples.map((x) => x.translation).join("\n")],
  ["note", e.note],
];
const occurrences = (s: string, c: string) => s.split(c).length - 1;

/** How many `c` the source has in a cell of the entry: without what corrections of it (`errata`, the entry's) put there. */
const inSource = (text: string, field: string, errata: Erratum[], c: string) =>
  errata.filter((x) => x.kind === "cell" && x.field === field).reduce((n, x) => n + occurrences(x.from, c) - occurrences(x.to, c), occurrences(text, c));

const lookalikeFix = (e: Entry, field: string, l: (typeof LOOKALIKES)[number], count: number): LookalikeFix[] =>
  count > 0
    ? [{ kind: l.kind, dialect: e.dialect, level: e.level, code: e.code, headword: e.raw.headword, field, from: codePoint(l.from), to: l.to, reason: l.reason, count }]
    : [];

const ANY_LOOKALIKE = new RegExp(`[${LOOKALIKES.map((l) => l.from).join("")}]`, "u");
/** Whether an entry or the source of its corrections has any lookalike; few do. */
const hasLookalike = (e: Entry, errata: Erratum[]) => cells(e).some(([, text]) => ANY_LOOKALIKE.test(text)) || errata.some((x) => ANY_LOOKALIKE.test(x.from + x.to));

/** The lookalikes an entry's source still has. */
export const lookalikesIn = (e: Entry, errata: Erratum[] = []): LookalikeFix[] =>
  !hasLookalike(e, errata) ? [] : LOOKALIKES.flatMap((l) => cells(e).flatMap(([field, text]) => lookalikeFix(e, field, l, inSource(text, field, errata, l.from))));

/** Those of `from` that `later`, which it goes on as in the next edition, has right: as many fewer of the one as there are more of the other. */
export function lookalikesCorrected(from: Entry, later: Entry, errata: Erratum[] = [], laterErrata: Erratum[] = []): LookalikeFix[] {
  if (!hasLookalike(from, errata) && !hasLookalike(later, laterErrata)) return [];
  const before = new Map(cells(from));
  return LOOKALIKES.flatMap((l) =>
    cells(later).flatMap(([field, text]) => {
      const more = (c: string) => inSource(text, field, laterErrata, c) - inSource(before.get(field)!, field, errata, c);
      return lookalikeFix(later, field, l, Math.min(-more(l.from), more(l.to)));
    }),
  );
}

/**
 * The characters replaced, 造字 first; those now the same hanzi together, by how many there are;
 * those deleted last. `editions`: each edition's errata, with the word ID of the entry's headword in
 * the latest lists (0 = none); then the fixes its own files have by now (correctedInSource), at the
 * entry as it is there. An entry is listed once for its dialects and cells, with the characters in all of them.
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
        const x: UnicodeEntry = [e.id, e.headword, e.level, e.code, [], [], 0];
        years.at(-1)![own].push(x);
        return x;
      });
      entry[0] ||= e.id;
      entry[6] += e.count ?? 1;
      const d = DIALECTS.findIndex((x) => x.id === e.dialect);
      if (!entry[4].includes(e.field)) entry[4].push(e.field);
      if (!entry[5].includes(d)) entry[5].push(d);
    }
  }
  for (const x of entries.values()) x[5].sort((a, b) => a - b);
  const list = [...fixes.values()];
  const size = (f: UnicodeFix) => f[4].reduce((n, [, es]) => n + charCount(es), 0);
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
