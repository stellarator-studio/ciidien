/**
 * Each entry's history: the entries of earlier years it continues (src/link.ts), back as far as
 * the snapshots go, with the fields that changed at each step.
 */
import { getOr, pushTo } from "./collections.ts";
import { linkSnapshots, type Link } from "./link.ts";
import { categoryName, headHanzi, type Entry, type Form, type SourceFile, type UnpublishedField } from "./model.ts";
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

/**
 * The hanzi swapped line by line, when the texts have as many lines and each is the same or has
 * hanzi swapped; otherwise undefined.
 */
function linesSwapped(a: string[], b: string[]): [string, string][] | undefined {
  if (a.length !== b.length) return undefined;
  const out: [string, string][] = [];
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    const s = hanziSwaps(a[i]!, b[i]!);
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
  const same = (f: HistoryField) => {
    const a = fieldValue(earlier, f);
    const b = fieldValue(later, f);
    return a === b || sameButFormat(f, a, b) || (f === "category" && categoryName(a) === categoryName(b));
  };
  const lines = (e: Entry, f: "text" | "translation") => e.examples.map((x) => typography(x[f]));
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
  /** The other entries it was split into, if any. */
  split?: Entry[];
  /** Its successor was split off from it: it goes on first as another entry (Link.split). */
  offshoot?: true;
}

/** The steps back from the later entry of each link (their parent -1), its main line first. */
export function stepsBack(
  links: Link[],
  sound?: SameSound,
  unpublished?: Unpublished,
  replaced?: Set<Entry>,
): Map<Entry, HistoryStep[]> {
  const into = new Map<Entry, Entry[]>();
  for (const l of links) pushTo(into, l.from, l.to);
  const out = new Map<Entry, HistoryStep[]>();
  for (const l of links) {
    const others = into.get(l.from)!.filter((e) => e !== l.to);
    pushTo(out, l.to, {
      entry: l.from,
      parent: -1,
      merged: l.merged,
      changes: changedFields(l.from, l.to, sound, unpublished, replaced),
      ...(others.length ? { split: others } : {}),
      ...(l.split ? { offshoot: true as const } : {}),
    });
  }
  return out;
}

/**
 * For every entry of the latest year: its earlier versions, newest first, each linked to the
 * version it became. Every year is linked to the state just before it (`linkSnapshots`).
 */
export function buildHistory(
  snapshots: Map<number, Entry[]>,
  linked = linkSnapshots(snapshots),
  sound = sameSound(snapshots),
  unpublished?: Unpublished,
): Map<Entry, HistoryStep[]> {
  const years = [...snapshots.keys()].sort((a, b) => a - b);
  const replaced = replacedWords(linked);
  const back = new Map<Entry, HistoryStep[]>();
  for (const links of linked.values()) for (const [e, steps] of stepsBack(links, sound, unpublished, replaced)) back.set(e, steps);
  const out = new Map<Entry, HistoryStep[]>();
  for (const e of snapshots.get(years.at(-1)!) ?? []) {
    const steps: HistoryStep[] = [];
    const walk = (later: Entry, parent: number) => {
      for (const s of back.get(later) ?? []) {
        steps.push({ ...s, parent });
        walk(s.entry, steps.length - 1);
      }
    };
    walk(e, -1);
    out.set(e, steps);
  }
  return out;
}
