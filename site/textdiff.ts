/**
 * What changed between two versions of a text, for 異動紀錄: a character diff (code points, so
 * Ext-B hanzi count as one), summarised as the changed places with a little context
 * (後腦杓 → 後腦勺), and per sentence for examples and translations.
 *
 * Output is html: the earlier text grey (plain) with what was removed in `.del`, what is new in
 * the later text in `.hl`.
 */

import { esc } from "./html.ts";

/** 0 same, 1 only in the earlier text, 2 only in the later text */
export type Op = [0 | 1 | 2, string];

const hl = (s: string) => (s ? `<span class="hl">${esc(s)}</span>` : "");
const del = (s: string) => (s ? `<span class="del">${esc(s)}</span>` : "");

/** Largest product of the two lengths (after the common ends) worth an LCS table. */
const MAX_CELLS = 250_000;

/** Character diff, or undefined when the texts are too long to compare. */
export const diffChars = (a: string, b: string) => diffTokens(Array.from(a), Array.from(b));

/** Syllables of a reading, separators kept: 「du^ gi+ (du^ shi^)」 → du^, " ", gi+, " ", (, du^ … */
export const syllables = (s: string) => s.split(/(\s+|[()（）/／【】])/).filter(Boolean);

/** Diff of two token sequences, or undefined when they are too long to compare. */
export function diffTokens(x: string[], y: string[]): Op[] | undefined {
  let p = 0;
  while (p < x.length && p < y.length && x[p] === y[p]) p++;
  let q = 0;
  while (q < x.length - p && q < y.length - p && x[x.length - 1 - q] === y[y.length - 1 - q]) q++;
  const xs = x.slice(p, x.length - q);
  const ys = y.slice(p, y.length - q);
  if (xs.length * ys.length > MAX_CELLS) return undefined;
  // LCS lengths of the suffixes: t[i][j] for xs[i..], ys[j..].
  const w = ys.length + 1;
  const t = new Uint16Array((xs.length + 1) * w);
  for (let i = xs.length - 1; i >= 0; i--)
    for (let j = ys.length - 1; j >= 0; j--)
      t[i * w + j] = xs[i] === ys[j] ? t[(i + 1) * w + j + 1]! + 1 : Math.max(t[(i + 1) * w + j]!, t[i * w + j + 1]!);
  const ops: Op[] = [];
  const push = (k: 0 | 1 | 2, s: string) => {
    if (!s) return;
    const last = ops.at(-1);
    if (last && last[0] === k) last[1] += s;
    else ops.push([k, s]);
  };
  push(0, x.slice(0, p).join(""));
  let i = 0;
  let j = 0;
  while (i < xs.length || j < ys.length) {
    if (i < xs.length && j < ys.length && xs[i] === ys[j]) {
      push(0, xs[i]!);
      i++;
      j++;
    } else if (j < ys.length && (i === xs.length || t[i * w + j + 1]! >= t[(i + 1) * w + j]!)) push(2, ys[j++]!);
    else push(1, xs[i++]!);
  }
  push(0, x.slice(x.length - q).join(""));
  return ops;
}

/** The later text with what is new in `.hl`, the rest grey. */
export function markedLater(ops: Op[]): string {
  return ops.map(([k, s]) => (k === 2 ? hl(s) : k === 0 ? esc(s) : "")).join("");
}

/** The earlier text with what was removed in `.del`. */
export function markedEarlier(ops: Op[]): string {
  return ops.map(([k, s]) => (k === 1 ? del(s) : k === 0 ? esc(s) : "")).join("");
}

const length = (s: string) => Array.from(s).length;

/** 舊 → 新 as two values: the later one marked whole (詞性, 分類). */
export function swapChange(a: string, b: string): string {
  if (!a) return hl(b);
  if (!b) return del(a);
  return `${esc(a)} → ${hl(b)}`;
}

/**
 * 舊 → 新, whole: what was removed and what is new marked; when less than 40% of the longer text is
 * kept, the later text is marked whole. `split` gives the tokens to compare (characters by default;
 * syllables for readings).
 */
export function wholeChange(a: string, b: string, split: (s: string) => string[] = Array.from): string {
  if (!a || !b) return swapChange(a, b);
  const ops = diffTokens(split(a), split(b));
  const kept = ops?.reduce((n, [k, s]) => n + (k === 0 ? length(s.replace(/\s/g, "")) : 0), 0) ?? 0;
  if (!ops || kept < 0.4 * Math.max(length(a.replace(/\s/g, "")), length(b.replace(/\s/g, "")))) return swapChange(a, b);
  return `${markedEarlier(ops)} → ${markedLater(ops)}`;
}

/** A changed reading, compared by syllable. */
export const readingChange = (a: string, b: string) => wholeChange(a, b, syllables);

/** Characters of context on each side of a changed place. */
const CONTEXT = 2;
/** At most this many changed places are listed; more and the whole text is given. */
const MAX_PLACES = 3;

/** Marks text left out before or after a changed place. */
const ELLIPSIS = "⋯";

/**
 * The changed places of a text with CONTEXT characters on each side (後腦杓 → 後腦勺), places
 * closer than twice the context joined, ⋯ where the text goes on (⋯臉皮低頭羞愧的樣⋯ → ⋯臉皮的樣⋯);
 * undefined when the change is not local (too many places, or most of the text).
 */
export function placesChanged(a: string, b: string): string[] | undefined {
  const ops = diffChars(a, b);
  if (!ops) return undefined;
  const changed = ops.reduce((n, [k, s]) => n + (k ? Array.from(s).length : 0), 0);
  if (changed > Math.max(4, 0.4 * Math.max(Array.from(a).length, Array.from(b).length))) return undefined;
  // Equal runs long enough to separate places split the ops into places.
  const places: { ops: Op[]; before: string; after: string }[] = [];
  let cur: { ops: Op[]; before: string; after: string } | undefined;
  ops.forEach((op, n) => {
    const [k, s] = op;
    const cs = Array.from(s);
    if (k) {
      cur ??= { ops: [], before: "", after: "" };
      cur.ops.push(op);
      return;
    }
    const inner = n > 0 && n < ops.length - 1;
    if (cur && inner && cs.length <= 2 * CONTEXT) {
      cur.ops.push(op);
      return;
    }
    if (cur) {
      cur.ops.push([0, cs.slice(0, CONTEXT).join("")]);
      cur.after = cs.length > CONTEXT ? ELLIPSIS : "";
      places.push(cur);
      cur = undefined;
    }
    if (n < ops.length - 1) cur = { ops: [[0, cs.slice(-CONTEXT).join("")]], before: cs.length > CONTEXT ? ELLIPSIS : "", after: "" };
  });
  if (cur?.ops.some(([k]) => k)) places.push(cur);
  if (places.length > MAX_PLACES) return undefined;
  return places.map(({ ops: ps, before, after }) => `${before}${markedEarlier(ps)}${after} → ${before}${markedLater(ps)}${after}`);
}

/** A changed gloss or note: its changed places, else the whole text. */
export function textChange(a: string, b: string): string {
  if (!a || !b) return wholeChange(a, b);
  return placesChanged(a, b)?.join("；") ?? wholeChange(a, b);
}

/**
 * Changed sentences (examples or translations, one per line): each changed sentence's places
 * (第 2 句 濞 → 鼻 when there are several), sentences added and removed. Sentences are paired by
 * position when the count stays, else by a line diff, unmatched ones in order.
 */
export function linesChange(a: string, b: string): string {
  const x = a ? a.split("\n") : [];
  const y = b ? b.split("\n") : [];
  if (!x.length || !y.length) return y.map(hl).join("／") || x.map(del).join("／");
  const pairs: [number, number][] = [];
  const added: number[] = [];
  const removed: number[] = [];
  if (x.length === y.length) x.forEach((_, i) => pairs.push([i, i]));
  else {
    const ops = diffLines(x, y);
    let i = 0;
    let j = 0;
    let dels: number[] = [];
    let ins: number[] = [];
    const flush = () => {
      const n = Math.min(dels.length, ins.length);
      for (let k = 0; k < n; k++) pairs.push([dels[k]!, ins[k]!]);
      removed.push(...dels.slice(n));
      added.push(...ins.slice(n));
      dels = [];
      ins = [];
    };
    for (const k of ops) {
      if (k === 0) {
        flush();
        pairs.push([i++, j++]);
      } else if (k === 1) dels.push(i++);
      else ins.push(j++);
    }
    flush();
  }
  const many = y.length > 1;
  const out: { at: number; html: string }[] = [];
  for (const [i, j] of pairs) {
    if (x[i] === y[j]) continue;
    const what = placesChanged(x[i]!, y[j]!)?.join("、") ?? wholeChange(x[i]!, y[j]!);
    out.push({ at: j, html: `${many ? `第 ${j + 1} 句 ` : ""}${what}` });
  }
  for (const j of added) out.push({ at: j, html: `新增第 ${j + 1} 句 ${hl(y[j]!)}` });
  for (const i of removed) out.push({ at: -1, html: `刪除 ${del(x[i]!)}` });
  return out
    .sort((p, q) => p.at - q.at)
    .map((o) => o.html)
    .join("；");
}

/** Line diff: 0 same, 1 only earlier, 2 only later, in order. */
function diffLines(x: string[], y: string[]): (0 | 1 | 2)[] {
  const w = y.length + 1;
  const t = new Uint16Array((x.length + 1) * w);
  for (let i = x.length - 1; i >= 0; i--)
    for (let j = y.length - 1; j >= 0; j--) t[i * w + j] = x[i] === y[j] ? t[(i + 1) * w + j + 1]! + 1 : Math.max(t[(i + 1) * w + j]!, t[i * w + j + 1]!);
  const out: (0 | 1 | 2)[] = [];
  let i = 0;
  let j = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) {
      out.push(0);
      i++;
      j++;
    } else if (j < y.length && (i === x.length || t[i * w + j + 1]! >= t[(i + 1) * w + j]!)) {
      out.push(2);
      j++;
    } else {
      out.push(1);
      i++;
    }
  }
  return out;
}

/**
 * A change of spacing or punctuation only, as `show` writes it, the spaces put in or taken out
 * written ␣; text split into other lines as one text, the line breaks ⏎ (坐、拿 → 坐。⏎拿).
 */
export const formatChange = (show: (a: string, b: string) => string) => (a: string, b: string) => {
  const moved = a.split("\n").length !== b.split("\n").length;
  const oneLine = (s: string) => s.replace(/\n/g, "⏎");
  return (moved ? textChange(oneLine(a), oneLine(b)) : show(a, b)).replace(
    /(<span class="(?:hl|del)">)([^<]*)/g,
    (_, tag: string, s: string) => tag + s.replace(/\s/g, "␣"),
  );
};
