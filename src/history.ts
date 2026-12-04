/**
 * Each entry's history: the entries of earlier years it continues (src/link.ts), back as far as
 * the snapshots go, with the fields that changed at each step.
 */
import { linkSnapshots } from "./link.ts";
import { headHanzi, type Entry, type SourceFile, type UnpublishedField } from "./model.ts";
import { pinyinAlternatives, PRIVATE_USE } from "./notation.ts";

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
 * 5 not a change: one of the two lists does not publish the field (111 高級 has no translations).
 */
export type ChangeKind = 0 | 1 | 2 | 3 | 4 | 5;

/** The fields an entry's list does not publish at all (SourceFile.unpublished), if any. */
export type Unpublished = (e: Entry) => readonly UnpublishedField[] | undefined;

/** Unpublished from each year's sources.json. */
export function unpublishedIn(sources: Map<number, SourceFile[]>): Unpublished {
  const lists = new Map<string, UnpublishedField[]>();
  for (const [y, files] of sources) for (const f of files) if (f.unpublished) lists.set(`${y}|${f.dialect}|${f.level}`, f.unpublished);
  return (e) => lists.get(`${e.year}|${e.dialect}|${e.level}`);
}

/**
 * Headword and pinyin as compared: the source's spacing is not a change (「ginˋ  zongˊ」 with two
 * spaces, 「fiedˋ (hiedˋ)」 and 「fiedˋ(hiedˋ)」).
 */
const spacing = (s: string) => s.replace(/\s+/g, " ").replace(/\s*([(（])\s*/g, "$1").replace(/\s*([)）])/g, "$1").trim();

/**
 * A category's name without its number: the old lists (109, 110 初級) number the categories in
 * another order (3外在活動與動作, 15代詞) than those from 110 中級 on (4外在活動與動作, 3代詞).
 */
const categoryName = (c: string) => c.replace(/^\d+/, "");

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
  const add = (m: Map<string, Set<string>>, k: string, r: string) => (m.get(k) ?? m.set(k, new Set()).get(k)!).add(r);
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
 * [field number, kind] for each field that differs. A headword whose main hanzi stays and whose
 * other wordings change is 0. 更改用字 (4): a headword read the same with some hanzi swapped;
 * examples with hanzi swapped while the headword stays or is only swapped too (a word written anew
 * changes its examples with it), each swap the headword's or between hanzi read the same
 * (`sound`; without it any swap); translations with the same swaps as the headword or examples
 * (舀一杓水 → 舀一勺水 in both). A field either list does not publish (`unpublished`) is 5.
 */
export function changedFields(earlier: Entry, later: Entry, sound?: SameSound, unpublished?: Unpublished): [number, ChangeKind][] {
  const out: [number, ChangeKind][] = [];
  const same = (f: HistoryField) => {
    const a = fieldValue(earlier, f);
    const b = fieldValue(later, f);
    return a === b || ((f === "headword" || f === "pinyin") && spacing(a) === spacing(b)) || (f === "category" && categoryName(a) === categoryName(b));
  };
  const lines = (e: Entry, f: "text" | "translation") => e.examples.map((x) => x[f]);
  const headSwaps = same("pinyin") ? hanziSwaps(spacing(earlier.raw.headword), spacing(later.raw.headword)) : undefined;
  const headSet = new Set((headSwaps ?? []).map(([p, q]) => p + q));
  const exSwaps = same("headword") || headSwaps ? linesSwapped(lines(earlier, "text"), lines(later, "text")) : undefined;
  const exSound = exSwaps?.every(([p, q]) => headSet.has(p + q) || !sound || sound(later.dialect, p, q));
  const swaps = new Set([...headSet, ...(exSound ? exSwaps! : []).map(([p, q]) => p + q)]);
  const trSwaps = linesSwapped(lines(earlier, "translation"), lines(later, "translation"));
  const hidden = new Set<HistoryField>([...(unpublished?.(earlier) ?? []), ...(unpublished?.(later) ?? [])]);
  HISTORY_FIELDS.forEach((f, i) => {
    if (same(f)) return;
    const a = fieldValue(earlier, f);
    const b = fieldValue(later, f);
    if (hidden.has(f)) out.push([i, 5]);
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
  const preds = new Map<Entry, { from: Entry; merged: boolean }[]>();
  for (const links of linked.values()) {
    for (const l of links) preds.set(l.to, [...(preds.get(l.to) ?? []), { from: l.from, merged: l.merged }]);
  }
  const out = new Map<Entry, HistoryStep[]>();
  for (const e of snapshots.get(years.at(-1)!) ?? []) {
    const steps: HistoryStep[] = [];
    const walk = (later: Entry, parent: number) => {
      for (const p of preds.get(later) ?? []) {
        steps.push({ entry: p.from, parent, merged: p.merged, changes: changedFields(p.from, later, sound, unpublished) });
        walk(p.from, steps.length - 1);
      }
    };
    walk(e, -1);
    out.set(e, steps);
  }
  return out;
}
