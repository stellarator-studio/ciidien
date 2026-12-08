/**
 * Each entry's history: the entries of earlier years it continues (src/link.ts), back as far as
 * the snapshots go, with the fields that changed at each step.
 */
import { getOr, pushTo } from "./collections.ts";
import type { Link } from "./link.ts";
import { conceptKey, splitByWord } from "./merge.ts";
import { categoryName, compareCodes, headHanzi, stayed, type Entry, type Form, type SourceFile, type UnpublishedField } from "./model.ts";
import { hanziLength, pinyinAlternatives, PRIVATE_USE, toneless } from "./notation.ts";

/** Fields compared between an entry and the earlier one it continues (index = field number on the site). */
export const HISTORY_FIELDS = ["headword", "pinyin", "gloss", "examples", "translations", "pos", "category", "note"] as const;
export type HistoryField = (typeof HISTORY_FIELDS)[number];

export function fieldValue(e: Entry, f: HistoryField): string {
  switch (f) {
    case "headword":
      return e.raw.headword;
    case "pinyin":
      return e.raw.pinyin;
    case "gloss":
      return e.gloss;
    case "examples":
      return e.examples.map((x) => x.text).join("\n");
    case "translations":
      return e.examples.map((x) => x.translation).join("\n");
    case "pos":
      return e.pos.join("、");
    case "category":
      return e.category;
    case "note":
      return e.note;
  }
}

/**
 * How a field changed: 0 edited, 1 added (empty before), 2 removed (empty after), 3 headword written
 * with other hanzi, 4 更改用字: some hanzi replaced one for one by others (headword and examples),
 * 5 not a change: one of the two lists does not publish the field (111 高級 has no translations); kept
 * for the earlier text, 6 格式: only spacing or punctuation differs (`sameButFormat`).
 */
export type ChangeKind = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** The fields an entry's list does not publish at all (SourceFile.unpublished), if any. */
export type Unpublished = (e: Entry) => readonly UnpublishedField[] | undefined;

/** Unpublished from each year's sources.json. */
export function unpublishedIn(sources: Map<number, SourceFile[]>): Unpublished {
  const lists = new Map<string, UnpublishedField[]>();
  for (const [y, files] of sources) for (const f of files) if (f.unpublished) lists.set(`${y}|${f.dialect}|${f.level}`, f.unpublished);
  return (e) => lists.get(`${e.year}|${e.dialect}|${e.level}`);
}

/**
 * Text without its typography: spacing (「fiedˋ (hiedˋ)」 and 「fiedˋ(hiedˋ)」), full- or half-width
 * punctuation (屋簷(簷脣) and 屋簷（簷脣）), 「...」 for 「…」, ˆ for the tone mark ^, and the full stop at
 * the end of a line (108 leaves out most of 107's, 112 has them again).
 */
export const typography = (s: string) =>
  s
    .replace(/[\uFF01-\uFF5E]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[﹙﹚]/g, (c) => (c === "﹙" ? "(" : ")"))
    .replace(/\u02C6/g, "^")
    .replace(/\.{2,}|…+/g, "…")
    .replace(/[^\S\n]+/g, "")
    .replace(/。+$/gm, "");

/** Punctuation of a sentence; brackets, / and signs such as % say something. */
const PUNCTUATION = /(?![()【】/%&#@*\\])\p{P}/gu;

/**
 * Whether two texts of a field differ in spacing and punctuation only: in a gloss, example,
 * translation or note any, and how it is split into sentences (落來坐、拿落來。 and 落來坐。⏎拿落來。);
 * in a headword or reading not 「、」, which separates wordings.
 */
function sameButFormat(f: HistoryField, a: string, b: string): boolean {
  const plain = (s: string) => {
    const t = typography(s);
    if (f === "headword" || f === "pinyin") return t.replace(/[…,.?!;:。]/g, "");
    return f === "pos" || f === "category" ? t : t.replace(PUNCTUATION, "").replace(/\n/g, "");
  };
  return plain(a) === plain(b);
}

const HAN = new RegExp(`^[\\p{Script=Han}${PRIVATE_USE}]$`, "u");

/**
 * The hanzi `b` writes instead of `a`'s, when it is `a` with some hanzi replaced one for one
 * (濞→鼻 in 濞水 → 鼻水); otherwise undefined.
 */
export function hanziSwaps(a: string, b: string): [string, string][] | undefined {
  const x = [...a];
  const y = [...b];
  if (x.length !== y.length) return undefined;
  const out: [string, string][] = [];
  for (let i = 0; i < x.length; i++) {
    if (x[i] === y[i]) continue;
    if (!HAN.test(x[i]!) || !HAN.test(y[i]!)) return undefined;
    out.push([x[i]!, y[i]!]);
  }
  return out.length ? out : undefined;
}

/** A wording's readings as compared between years: ˆ is the tone mark ^, as in `typography`. */
const readingsOf = (f: Form) => pinyinAlternatives(f.pinyin.replace(/\u02C6/g, "^"), hanziLength(f.hanzi));

/**
 * The wordings of `earlier` that `later` writes with other hanzi (更改用字): some hanzi swapped one
 * for one and a reading kept, tones included (凍着 doˋ → 凍著 doˋ; 橘醬 → 桔醬), whatever else changed
 * in the headword, unlike kind 4 of `changedFields`. So in every place that had it: 饒平's 佢兜 is not
 * 佢等, though 107 gives it 佢等's reading at 卓蘭. A wording `later` still has is none.
 */
export function rewrittenForms(earlier: Entry, later: Entry): [string, string][] {
  const kept = new Set(later.forms.map((f) => f.hanzi));
  const out: [string, string][] = [];
  for (const old of new Set(earlier.forms.map((f) => f.hanzi))) {
    if (kept.has(old)) continue;
    const places = earlier.forms.filter((f) => f.hanzi === old).map((f) => new Set(readingsOf(f).filter(Boolean)));
    const now = [...kept].find((h) => {
      if (!hanziSwaps(old, h)) return false;
      const rs = later.forms.filter((f) => f.hanzi === h).flatMap(readingsOf);
      return places.every((p) => rs.some((r) => p.has(r)));
    });
    if (now) out.push([old, now]);
  }
  return out;
}

/** Two wordings of a dialect some list has side by side, read otherwise (wordingsApart): "dialect|one|other", both ways. */
export type WordingsApart = Set<string>;

/**
 * The wordings some list has side by side with hanzi swapped and other syllables: 四縣 無幾多時 gidˋ【無一多時
 * idˋ】. They are two wordings: when a later list has only one, with the other's reading under it, no hanzi
 * was changed for another (一 → 幾). Two writings of one reading (桔醬（橘醬）) are not.
 */
export function wordingsApart(entries: Iterable<Entry>): WordingsApart {
  const out: WordingsApart = new Set();
  for (const e of entries) {
    const read = new Map<string, Set<string>>();
    for (const f of e.forms) for (const r of readingsOf(f)) if (r) getOr(read, f.hanzi, () => new Set<string>()).add(toneless(r));
    for (const [a, x] of read) {
      for (const [b, y] of read) if (a !== b && hanziSwaps(a, b) && ![...x].some((r) => y.has(r))) out.add(`${e.dialect}|${a}|${b}`);
    }
  }
  return out;
}

/**
 * The hanzi swapped line by line, when the texts have as many lines and each is the same, typography
 * aside, or has hanzi swapped; otherwise undefined.
 */
function linesSwapped(a: string[], b: string[]): [string, string][] | undefined {
  if (a.length !== b.length) return undefined;
  const out: [string, string][] = [];
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    const [x, y] = [typography(a[i]!), typography(b[i]!)];
    if (x === y) continue;
    const s = hanziSwaps(x, y);
    if (!s) return undefined;
    out.push(...s);
  }
  return out;
}

/** Whether two hanzi are read the same in a dialect (SoundTable). */
export type SameSound = (dialect: string, a: string, b: string) => boolean;

/**
 * Hanzi read the same, tones aside, by the readings of every headword and wording whose syllables
 * match its hanzi one for one: in the dialect, else in any dialect (a hanzi the dialect never
 * reads); a hanzi read nowhere is read like no other. Examples have no reading of their own: a swap
 * in them is 更改用字 only between hanzi read the same (異 → 已, not 去 → 都).
 */
export function sameSound(snapshots: Map<number, Entry[]>): SameSound {
  const byDialect = new Map<string, Set<string>>();
  const anywhere = new Map<string, Set<string>>();
  const add = (m: Map<string, Set<string>>, k: string, r: string) => getOr(m, k, () => new Set<string>()).add(r);
  for (const es of snapshots.values()) {
    for (const e of es) {
      for (const f of e.forms) {
        const hs = [...f.hanzi];
        for (const reading of pinyinAlternatives(f.pinyin, hs.length)) {
          const ss = reading.split(" ");
          if (ss.length !== hs.length) continue;
          hs.forEach((h, i) => {
            const r = ss[i]!.replace(/[^a-z]/g, "");
            if (!r) return;
            add(byDialect, `${e.dialect}|${h}`, r);
            add(anywhere, h, r);
          });
        }
      }
    }
  }
  return (dialect, a, b) => {
    let x = byDialect.get(`${dialect}|${a}`);
    let y = byDialect.get(`${dialect}|${b}`);
    if (!x || !y) [x, y] = [anywhere.get(a), anywhere.get(b)];
    return !!x && !!y && [...x].some((r) => y!.has(r));
  };
}

/**
 * The entries whose headword became another word while the reading was left as it was, which the lists
 * after it put right: 109 詔安 弇密密 kem^ sedˊ sedˊ, 弇塞塞 before and 弇密密 kem^ meedˋ meedˋ after. They did
 * not change the hanzi of a word (更改用字). The syllables of the swapped hanzi must come to begin otherwise
 * (sed → meed, not 重 cung → chung).
 */
export function replacedWords(linked: Map<number, Link[]>): Set<Entry> {
  const next = new Map<Entry, Entry>();
  for (const links of linked.values()) for (const l of links) if (!l.merged && !l.split) next.set(l.from, l.to);
  const main = (e: Entry) => (e.forms[0] ? pinyinAlternatives(e.forms[0].pinyin, hanziLength(e.forms[0].hanzi)).map((r) => toneless(r).split(" ")) : []);
  const out = new Set<Entry>();
  for (const [from, to] of next) {
    const was = [...headHanzi(from)];
    const now = [...headHanzi(to)];
    if (!hanziSwaps(was.join(""), now.join(""))) continue;
    const at = now.flatMap((c, i) => (c === was[i] ? [] : [i]));
    const read = main(to);
    for (let e = next.get(to); e && headHanzi(e) === headHanzi(to); e = next.get(e)) {
      const later = main(e);
      if (!later.length || !read.length) continue;
      if (later.every((r) => read.every((s) => r.length === now.length && s.length === now.length && at.every((i) => r[i]![0] !== s[i]![0])))) out.add(to);
    }
  }
  return out;
}

/**
 * [field number, kind] for each field that differs. A headword whose main hanzi stays and whose
 * other wordings change is 0. 更改用字 (4): a headword read the same with some hanzi swapped, unless
 * it is another word (`replaced`: replacedWords) or one of the entry's wordings put first (還福（完福） →
 * 完福（還福）);
 * examples with hanzi swapped while the headword stays or is only swapped too (a word written anew
 * changes its examples with it), each swap the headword's or between hanzi read the same
 * (`sound`; without it any swap); translations with the same swaps as the headword or examples
 * (舀一杓水 → 舀一勺水 in both). A field either list does not publish (`unpublished`) is 5, one that
 * differs in spacing or punctuation only 6; a category whose name stays did not change.
 */
export function changedFields(earlier: Entry, later: Entry, sound?: SameSound, unpublished?: Unpublished, replaced?: Set<Entry>): [number, ChangeKind][] {
  const out: [number, ChangeKind][] = [];
  if (HISTORY_FIELDS.every((f) => fieldValue(earlier, f) === fieldValue(later, f))) return out; // most entries
  const same = (f: HistoryField) => {
    const a = fieldValue(earlier, f);
    const b = fieldValue(later, f);
    return a === b || sameButFormat(f, a, b) || (f === "category" && categoryName(a) === categoryName(b));
  };
  const lines = (e: Entry, f: "text" | "translation") => e.examples.map((x) => x[f]);
  const another = headHanzi(earlier) !== headHanzi(later) && (replaced?.has(later) || later.forms.some((f) => f.hanzi === headHanzi(earlier)));
  const headSwaps = same("pinyin") && !another ? hanziSwaps(typography(earlier.raw.headword), typography(later.raw.headword)) : undefined;
  const headSet = new Set((headSwaps ?? []).map(([p, q]) => p + q));
  const exSwaps = same("headword") || headSwaps ? linesSwapped(lines(earlier, "text"), lines(later, "text")) : undefined;
  const exSound = exSwaps?.every(([p, q]) => headSet.has(p + q) || !sound || sound(later.dialect, p, q));
  const swaps = new Set([...headSet, ...(exSound ? exSwaps! : []).map(([p, q]) => p + q)]);
  const trSwaps = linesSwapped(lines(earlier, "translation"), lines(later, "translation"));
  const hidden = new Set<HistoryField>([...(unpublished?.(earlier) ?? []), ...(unpublished?.(later) ?? [])]);
  HISTORY_FIELDS.forEach((f, i) => {
    const a = fieldValue(earlier, f);
    const b = fieldValue(later, f);
    if (a === b || (f === "category" && same(f))) return;
    if (hidden.has(f)) out.push([i, 5]);
    else if (same(f)) out.push([i, 6]);
    else if (f === "headword") out.push([i, headSwaps ? 4 : headHanzi(earlier) !== headHanzi(later) ? 3 : 0]);
    else if (f === "examples" && exSound) out.push([i, 4]);
    else if (f === "translations" && trSwaps?.every(([p, q]) => swaps.has(p + q))) out.push([i, 4]);
    else out.push([i, !a ? 1 : !b ? 2 : 0]);
  });
  return out;
}

export interface HistoryStep {
  /** The earlier entry. */
  entry: Entry;
  /** Index of the step this one is the predecessor of; -1 = the latest entry itself. */
  parent: number;
  /** Merged into its successor, which continues another earlier entry first. */
  merged: boolean;
  changes: [number, ChangeKind][];
  /** Where its list entry was split: every entry it became, of all dialects, those it mainly went on as first (splitsOf). */
  split?: Entry[];
  /** Its successor was split off from it: it goes on first as another entry (Link.split). */
  offshoot?: true;
}

/** The last year whose lists number each dialect's entries on their own: a code says nothing of another dialect's. */
const OWN_CODES = 108;

/**
 * The list entries that were split: each of their dialects' entries → all the entries they became. One
 * dialect's entry became two, or the dialects went on at different codes (113 高級 2-78: 詔安 氣勃勃 to
 * 2-63, the others still 2-78). Different words at one code are apart (splitByWord); up to
 * OWN_CODES each dialect has codes of its own, so only what became of its own entry counts. First the
 * entries at the place it mainly went on at, the others being split off: where it stayed, else where
 * most dialects went (not counting what was split off from a dialect's own entry, Link.split).
 */
export function splitsOf(links: Link[]): Map<Entry, Entry[]> {
  const into = new Map<Entry, Entry[]>();
  const off = new Set<Entry>();
  for (const l of links) {
    pushTo(into, l.from, l.to);
    if (l.split) off.add(l.to);
  }
  const places = new Map<string, Entry[]>();
  for (const e of into.keys()) pushTo(places, e.year <= OWN_CODES ? `${conceptKey(e)}:${e.dialect}` : conceptKey(e), e);
  const out = new Map<Entry, Entry[]>();
  for (const es of places.values())
    for (const g of splitByWord(es, (e) => conceptKey(into.get(e)![0]!))) {
      const at = new Map<string, Entry[]>();
      for (const x of new Set(g.flatMap((e) => into.get(e)!))) pushTo(at, conceptKey(x), x);
      if (at.size < 2) continue;
      const own = (xs: Entry[]) => xs.filter((x) => !off.has(x)).length;
      const kept = (xs: Entry[]) => Number(own(xs) > 0 && stayed(g[0]!, xs[0]!));
      const tos = [...at.values()]
        .sort((a, b) => kept(b) - kept(a) || own(b) - own(a) || b.length - a.length || a[0]!.level - b[0]!.level || compareCodes(a[0]!.code, b[0]!.code))
        .flat();
      for (const e of g) out.set(e, tos);
    }
  return out;
}

/** The steps back from the later entry of each link (their parent -1), its main line first. */
export function stepsBack(
  links: Link[],
  sound?: SameSound,
  unpublished?: Unpublished,
  replaced?: Set<Entry>,
): Map<Entry, HistoryStep[]> {
  const splits = splitsOf(links);
  const out = new Map<Entry, HistoryStep[]>();
  for (const l of links) {
    const split = splits.get(l.from);
    pushTo(out, l.to, {
      entry: l.from,
      parent: -1,
      merged: l.merged,
      changes: changedFields(l.from, l.to, sound, unpublished, replaced),
      ...(split ? { split } : {}),
      ...(l.split ? { offshoot: true as const } : {}),
    });
  }
  return out;
}

/** The steps back of every year (stepsBack). */
export function stepsByYear(linked: Map<number, Link[]>, sound?: SameSound, unpublished?: Unpublished, replaced = replacedWords(linked)): Map<number, Map<Entry, HistoryStep[]>> {
  return new Map([...linked].map(([y, links]) => [y, stepsBack(links, sound, unpublished, replaced)]));
}

/**
 * The earlier versions of an entry of any year, newest first, each linked to the version it became.
 * Every year is linked to the state just before it (`linkSnapshots`). `steps`: stepsByYear of them, when
 * there already.
 */
export function buildHistory(linked: Map<number, Link[]>, sound?: SameSound, unpublished?: Unpublished, steps = stepsByYear(linked, sound, unpublished)): (e: Entry) => HistoryStep[] {
  const back = new Map([...steps.values()].flatMap((m) => [...m]));
  return (e) => {
    const steps: HistoryStep[] = [];
    const walk = (later: Entry, parent: number) => {
      for (const s of back.get(later) ?? []) {
        steps.push({ ...s, parent });
        walk(s.entry, steps.length - 1);
      }
    };
    walk(e, -1);
    return steps;
  };
}

/** An entry elsewhere that some of a list entry went on as: the entry, and its steps back through that list entry. */
export interface Branch {
  entry: Entry;
  steps: HistoryStep[];
}

/**
 * What left the list entries of a concept's history when they were split (splitsOf): the entries they
 * went on as elsewhere, the first after the split. `entries`: the concept's, of any year.
 */
export function branchesOf(entries: Entry[], stepsOf: (e: Entry) => HistoryStep[]): Branch[] {
  const histories = entries.map((e) => [e, stepsOf(e)] as const);
  const mine = new Set(histories.flatMap(([e, steps]) => [e, ...steps.map((s) => s.entry)]));
  /** per split (its entries), those taken */
  const taken = new Map<Entry[], Set<Entry>>();
  const out: Branch[] = [];
  for (const [e, steps] of histories)
    for (const s of steps) {
      if (!s.split) continue;
      const later = s.parent < 0 ? e : steps[s.parent]!.entry;
      const done = getOr(taken, s.split, () => new Set<Entry>());
      for (const o of s.split) {
        // At the place the concept's own went on at: it left later, if at all.
        if (mine.has(o) || done.has(o) || conceptKey(o) === conceptKey(later)) continue;
        done.add(o);
        // Only through the split entry, not what else was merged into `o`.
        const at = new Map<number, number>([[-1, -1]]);
        const kept: HistoryStep[] = [];
        stepsOf(o).forEach((x, i) => {
          const parent = at.get(x.parent);
          if (parent === undefined || (x.parent < 0 && x.split !== s.split)) return;
          at.set(i, kept.push({ ...x, parent }) - 1);
        });
        out.push({ entry: o, steps: kept });
      }
    }
  return out;
}
