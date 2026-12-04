/**
 * Each entry's history: the entries of earlier years it continues (src/link.ts), back as far as
 * the snapshots go, with the fields that changed at each step.
 */
import { linkSnapshots, mainHanzi } from "./link.ts";
import type { Entry } from "./model.ts";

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

/** How a field changed: 0 edited, 1 added (empty before), 2 removed (empty after), 3 headword written with other hanzi. */
export type ChangeKind = 0 | 1 | 2 | 3;

/**
 * Headword and pinyin as compared: the source's spacing is not a change (「ginˋ  zongˊ」 with two
 * spaces, 「fiedˋ (hiedˋ)」 and 「fiedˋ(hiedˋ)」).
 */
const spacing = (s: string) => s.replace(/\s+/g, " ").replace(/\s*([(（])\s*/g, "$1").replace(/\s*([)）])/g, "$1").trim();

/** [field number, kind] for each field that differs. A headword whose main hanzi stays and whose other wordings change is 0. */
export function changedFields(earlier: Entry, later: Entry): [number, ChangeKind][] {
  const out: [number, ChangeKind][] = [];
  HISTORY_FIELDS.forEach((f, i) => {
    const a = fieldValue(earlier, f);
    const b = fieldValue(later, f);
    if (a === b || ((f === "headword" || f === "pinyin") && spacing(a) === spacing(b))) return;
    if (f === "headword") out.push([i, mainHanzi(earlier) !== mainHanzi(later) ? 3 : 0]);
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
export function buildHistory(snapshots: Map<number, Entry[]>, linked = linkSnapshots(snapshots)): Map<Entry, HistoryStep[]> {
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
        steps.push({ entry: p.from, parent, merged: p.merged, changes: changedFields(p.from, later) });
        walk(p.from, steps.length - 1);
      }
    };
    walk(e, -1);
    out.set(e, steps);
  }
  return out;
}
