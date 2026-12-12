/**
 * Text analysis: split Hakka text written in hanzi into words of the certified word list.
 *
 * Every run of Han characters is segmented with the fewest tokens (dynamic programming); a
 * character no word covers costs more than a word, so the segmentation covering the most text
 * wins, and words on the certified list win ties against other wordings, and the words as now
 * written against their earlier hanzi (濞 for 鼻, found as the word 鼻). Patterns written with
 * 「…」 (「…兜」, 「越…越…」) match their fixed parts: a single part as a word, several parts
 * in order within the same run of Han characters, each gap one to MAX_GAP characters.
 *
 * Where the fewest words are the wrong ones (食物|件 for 食|物件), data/mapping/segmentation.tsv gives
 * the split of the phrase: it wins against the phrase's other splits, not against a segmentation
 * that needs fewer words by crossing the phrase's ends.
 *
 * Characters that stand for a hanzi (造字, 相容漢字, 注音符號: src/char-fixes.ts) are read as that hanzi; the
 * token has the text as it is, and as it should be (`fixed`).
 */

import { fixesIn, type CharFixes } from "../src/char-fixes.ts";
import { pushTo } from "../src/collections.ts";
import { SUPPLEMENT, UNLEVELED } from "./search.ts";

export interface LexWord {
  id: number;
  /** as written in the list, 「…」 included */
  hanzi: string;
  /** lowest certified level, or UNLEVELED, or SUPPLEMENT for the site's own words */
  level: number;
  /** `hanzi` is the word's earlier writing (SiteIndex.oldHanzi), not its own */
  old?: boolean;
}

export interface Lexicon {
  byForm: Map<string, LexWord[]>;
  /** longest form, in characters */
  maxLen: number;
  /** words with two or more fixed parts, longest first */
  patterns: { parts: string[][]; word: LexWord }[];
  /** phrases with a set split, by first character */
  cuts: Map<string, Cut[]>;
}

interface Cut {
  chars: string[];
  /** length of each piece, in characters */
  lens: number[];
  /** a little less than the phrase's cheapest split */
  cost: number;
}

export type Token =
  /** non-Han text: punctuation, spaces, Latin letters */
  | { kind: "text"; start: number; end: number; text: string }
  /** a Han character no word covers */
  | { kind: "unknown"; start: number; end: number; text: string; fixed?: string }
  /**
   * one or more words written the same (homographs); `level` is the lowest of them.
   * `part`: for a pattern, which of its fixed parts (0 = first, counted once per occurrence)
   */
  | { kind: "word"; start: number; end: number; text: string; words: LexWord[]; level: number; part?: number; fixed?: string };

export type WordToken = Extract<Token, { kind: "word" }>;

const HAN = /\p{Script=Han}/u;
const ALL_HAN = /^\p{Script=Han}+$/u;
const ELLIPSIS = "…";
const MAX_GAP = 12;
/** Ends a sentence: a pattern's parts are not looked for across it. */
const SENTENCE_END = /[。！？!?]/;
/** Between the runs of a sentence: no part of a pattern is found across it. */
const RUN_BREAK = "\u0000";
const UNKNOWN_COST = 1.5;
const UNLEVELED_COST = 0.01;
/** The site's own words: after the lists' words, other wordings included. */
const SUPPLEMENT_COST = 0.02;
const OLD_COST = 0.01;
/** Per character, so the longer of two phrases with a set split wins; small enough that no extra word is worth it. */
const CUT_BONUS = 0.03;

const chars = (s: string) => [...s];

const parsed = new Map<string, string[][] | null>();
/**
 * The fixed parts of a word as written, each as characters (「越…越…」: 越, 越); null when it is not
 * all Han characters. Kept: every lexicon has mostly the same words.
 */
function partsOf(hanzi: string): string[][] | null {
  let p = parsed.get(hanzi);
  if (p === undefined) {
    const parts = hanzi.split(ELLIPSIS).filter(Boolean);
    p = parts.length && parts.every((x) => ALL_HAN.test(x)) ? parts.map(chars) : null;
    parsed.set(hanzi, p);
  }
  return p;
}

/** `cuts`: phrases with their split marked by "|" (食|物件); left out when a piece of two or more characters is not among the words, or the phrase is itself a word with a level. */
export function makeLexicon(words: LexWord[], cuts: string[] = []): Lexicon {
  const byForm = new Map<string, LexWord[]>();
  const patterns: Lexicon["patterns"] = [];
  let maxLen = 1;
  for (const w of words) {
    const parts = partsOf(w.hanzi);
    if (!parts) continue;
    if (parts.length > 1) {
      patterns.push({ parts, word: w });
      continue;
    }
    // 「…兜」 is the word 兜 with something before it.
    pushTo(byForm, w.hanzi.includes(ELLIPSIS) ? parts[0]!.join("") : w.hanzi, w);
    maxLen = Math.max(maxLen, parts[0]!.length);
  }
  patterns.sort((a, b) => b.parts.flat().length - a.parts.flat().length);
  // A pattern's first part of two or more characters, alone, is the pattern's word where it is no word
  // of its own (限勢 衫就爛空咧: 已經, of 限勢…還); the whole pattern, when found, still goes first.
  for (const { parts, word } of patterns) {
    const head = parts[0]!.join("");
    if (parts.length > 1 && parts[0]!.length > 1 && !byForm.get(head)?.some((w) => !w.hanzi.includes(ELLIPSIS))) {
      pushTo(byForm, head, word);
      maxLen = Math.max(maxLen, parts[0]!.length);
    }
  }
  const lex: Lexicon = { byForm, maxLen, patterns, cuts: new Map() };
  const set = cuts.flatMap((c): Cut[] => {
    const pieces = c.split("|");
    // 出|禾串, but 詔安 has 出禾串 itself on its list. (較|好 also where 大埔's gloss of 較得 names 較好.)
    if (pieces.length > 1 && byForm.get(pieces.join(""))?.some((w) => w.level >= 0)) return [];
    if (!pieces.every((p) => chars(p).length === 1 || byForm.has(p))) return [];
    const cs = pieces.flatMap(chars);
    return [{ chars: cs, lens: pieces.map((p) => chars(p).length), cost: cheapest(cs, lex).cost - CUT_BONUS * cs.length }];
  });
  for (const c of set) pushTo(lex.cuts, c.chars[0]!, c);
  return lex;
}

/** Lowest certified level of the words, or UNLEVELED when none is certified (SUPPLEMENT when all are the site's own). */
function lowestLevel(words: LexWord[]): number {
  const certified = words.map((w) => w.level).filter((l) => l >= 0);
  if (certified.length) return Math.min(...certified);
  return words.length && words.every((w) => w.level === SUPPLEMENT) ? SUPPLEMENT : UNLEVELED;
}

/** Position of `part` in `cs` at or after `from`, or -1. */
function find(cs: string[], part: string[], from: number, taken: boolean[]): number {
  outer: for (let i = from; i + part.length <= cs.length; i++) {
    for (let k = 0; k < part.length; k++) if (cs[i + k] !== part[k] || taken[i + k]) continue outer;
    return i;
  }
  return -1;
}

/** Spans [start, end, word, part] of pattern words in the runs of one sentence, RUN_BREAK between (code point indices). */
function patternSpans(cs: string[], lex: Lexicon): [number, number, LexWord, number][] {
  const taken = new Array<boolean>(cs.length).fill(false);
  const spans: [number, number, LexWord, number][] = [];
  for (const { parts, word } of lex.patterns) {
    // One character a part (緊…緊…) is found too easily in other words (緊張, 要緊): only within one run.
    const short = parts.every((p) => p.length === 1);
    let from = 0;
    for (;;) {
      const at: number[] = [];
      let i = find(cs, parts[0]!, from, taken);
      if (i < 0) break;
      at.push(i);
      for (let k = 1; k < parts.length; k++) {
        const prevEnd = at[k - 1]! + parts[k - 1]!.length;
        const j = find(cs, parts[k]!, prevEnd + 1, taken);
        if (j < 0 || j - prevEnd > MAX_GAP || (short && cs.slice(prevEnd, j).includes(RUN_BREAK))) break;
        at.push(j);
      }
      if (at.length < parts.length) {
        from = i + 1;
        continue;
      }
      at.forEach((s, k) => {
        for (let x = s; x < s + parts[k]!.length; x++) taken[x] = true;
        spans.push([s, s + parts[k]!.length, word, k]);
      });
      from = at[at.length - 1]! + parts[parts.length - 1]!.length;
    }
  }
  return spans;
}

/** Cost of a token of `len` characters that the words `ws` (none: not a word) are written as. */
function tokenCost(ws: LexWord[] | undefined, len: number): number {
  if (!ws) return len === 1 ? UNKNOWN_COST : Infinity;
  return 1 + ({ [UNLEVELED]: UNLEVELED_COST, [SUPPLEMENT]: SUPPLEMENT_COST }[lowestLevel(ws)] ?? 0) + (ws.every((w) => w.old) ? OLD_COST : 0);
}

/**
 * The cheapest split of the characters: its cost, and for each position the lengths of the tokens
 * the split goes on with there (several for a phrase with a set split). `forced`: pattern parts, by start.
 */
function cheapest(cs: string[], lex: Lexicon, forced = new Map<number, [number, LexWord, number]>()): { cost: number; steps: number[][] } {
  const n = cs.length;
  const blocked = new Array<boolean>(n).fill(false);
  for (const [s, [e]] of forced) blocked.fill(true, s, e);
  // best[i]: lowest cost of tokens covering cs[i..]; steps[i]: lengths of the first of them.
  const best = new Array<number>(n + 1).fill(Infinity);
  const steps = new Array<number[]>(n + 1).fill([1]);
  best[n] = 0;
  for (let i = n - 1; i >= 0; i--) {
    const f = forced.get(i);
    if (f) {
      best[i] = 1 + best[f[0]]!;
      steps[i] = [f[0] - i];
      continue;
    }
    if (blocked[i]) continue;
    // Longest first, and only a strictly lower cost replaces it: ties go to longer words.
    for (let len = Math.min(lex.maxLen, n - i); len >= 1; len--) {
      if (blocked.slice(i, i + len).some(Boolean)) continue;
      const cost = tokenCost(lex.byForm.get(cs.slice(i, i + len).join("")), len);
      if (cost + best[i + len]! < best[i]!) {
        best[i] = cost + best[i + len]!;
        steps[i] = [len];
      }
    }
    for (const c of lex.cuts.get(cs[i]!) ?? []) {
      const end = i + c.chars.length;
      if (end > n || !c.chars.every((x, k) => cs[i + k] === x && !blocked[i + k])) continue;
      if (c.cost + best[end]! < best[i]!) {
        best[i] = c.cost + best[end]!;
        steps[i] = c.lens;
      }
    }
  }
  return { cost: best[0]!, steps };
}

/** Tokens of one run of Han characters, as they are read; `offsets[i]` is the UTF-16 offset of character i (and of the end). */
function segmentRun(cs: string[], offsets: number[], text: string, lex: Lexicon, forced: Map<number, [number, LexWord, number]>): Token[] {
  const { steps } = cheapest(cs, lex, forced);
  const out: Token[] = [];
  for (let i = 0; i < cs.length; ) {
    for (const len of steps[i]!) {
      const [start, end] = [offsets[i]!, offsets[i + len]!];
      const t = text.slice(start, end);
      const read = cs.slice(i, i + len).join("");
      const fixed = read === t ? {} : { fixed: read };
      const f = forced.get(i);
      const ws = f ? [f[1]] : lex.byForm.get(read);
      if (ws) out.push({ kind: "word", start, end, text: t, words: ws, level: lowestLevel(ws), ...(f ? { part: f[2] } : {}), ...fixed });
      else out.push({ kind: "unknown", start, end, text: t, ...fixed });
      i += len;
    }
  }
  return out;
}

/** Tokens covering the whole text, in order; offsets are UTF-16 indices into `text`. */
export function analyze(text: string, lex: Lexicon, fixes?: CharFixes): Token[] {
  const fixed = fixes && fixesIn(text, fixes);
  // Runs of Han characters and the text between, in order; a pattern's parts are found in the runs of
  // one sentence (限勢佢就當無閒，你還緊尋佢: 限勢…還), each part within one run.
  const pieces: ({ cs: string[]; offsets: number[]; forced: Map<number, [number, LexWord, number]> } | Token)[] = [];
  let run: string[] = [];
  let offsets: number[] = [];
  let other = -1;
  let sentence: { cs: string[]; offsets: number[]; forced: Map<number, [number, LexWord, number]> }[] = [];
  const flushSentence = () => {
    const cs = sentence.flatMap((r, i) => (i ? [RUN_BREAK, ...r.cs] : r.cs));
    /** where each run starts in cs */
    const at: number[] = [];
    let base = 0;
    for (const r of sentence) {
      at.push(base);
      base += r.cs.length + 1;
    }
    for (const [s, e, w, part] of patternSpans(cs, lex)) {
      let i = at.length - 1;
      while (at[i]! > s) i--;
      sentence[i]!.forced.set(s - at[i]!, [e - at[i]!, w, part]);
    }
    sentence = [];
  };
  const flushRun = (end: number) => {
    if (run.length) {
      const r = { cs: run, offsets: [...offsets, end], forced: new Map<number, [number, LexWord, number]>() };
      pieces.push(r);
      sentence.push(r);
    }
    run = [];
    offsets = [];
  };
  const flushOther = (end: number) => {
    if (other >= 0) {
      const t = text.slice(other, end);
      pieces.push({ kind: "text", start: other, end, text: t });
      if (SENTENCE_END.test(t)) flushSentence();
    }
    other = -1;
  };
  let pos = 0;
  for (const c of text) {
    const read = fixed?.get(pos) ?? c;
    // One to be deleted goes with the hanzi before it.
    if (!read && run.length) {
      pos += c.length;
      continue;
    }
    if (HAN.test(read)) {
      flushOther(pos);
      run.push(read);
      offsets.push(pos);
    } else {
      flushRun(pos);
      if (other < 0) other = pos;
    }
    pos += c.length;
  }
  flushRun(pos);
  flushOther(pos);
  flushSentence();
  return pieces.flatMap((p) => ("cs" in p ? segmentRun(p.cs, p.offsets, text, lex, p.forced) : [p]));
}

/**
 * When homographs mean one of them (data/mapping/homographs.tsv): what is before and after it in the
 * sentence, and in its translation; undefined: whatever it is.
 */
export interface HomographRule {
  id: number;
  before?: RegExp;
  after?: RegExp;
  translation?: RegExp;
}

/** A word in its sentence. */
export interface WordContext {
  before: string;
  after: string;
  translation: string;
}

/**
 * The one word meant by homographs, as far as can be told: one `own` says is the sentence's own (an
 * example of 落「幢」 is about that one); of those read in the dialect (`reads`; of all when none is), the
 * sentence's own when there are several (打胎 墮胎 and 稻麥含苞), the first of the `rules` that fits; then a certified one before others, the lowest level first, the site's
 * own words last, earlier hanzi after the present ones.
 */
export function pickHomograph(
  words: LexWord[],
  own: (id: number) => boolean,
  reads: (id: number) => boolean,
  rules: HomographRule[] = [],
  at: WordContext = { before: "", after: "", translation: "" },
): LexWord | undefined {
  const first = (pool: LexWord[], keep: (id: number) => boolean) => {
    const kept = pool.filter((w) => keep(w.id));
    return kept.length ? kept : pool;
  };
  const pool = first(words, own);
  const read = first(pool, reads);
  // The rules: among words of other concepts, or among those of the example's own (打胎 墮胎 and 稻麥含苞).
  if (read.length > 1 && read.filter((w) => own(w.id)).length !== 1) {
    const fits = (r: HomographRule) => (!r.before || r.before.test(at.before)) && (!r.after || r.after.test(at.after)) && (!r.translation || r.translation.test(at.translation));
    for (const r of rules) {
      const w = read.find((x) => x.id === r.id);
      if (w && fits(r)) return w;
    }
  }
  const rank = (w: LexWord) => (w.level === UNLEVELED ? 9 : w.level === SUPPLEMENT ? 19 : w.level) + (w.old ? 10 : 0);
  return read.reduce<LexWord | undefined>((best, w) => (best && rank(best) <= rank(w) ? best : w), undefined);
}

/** The token at a caret position: the one containing it, else the word ending right before it. */
export function tokenAt(tokens: Token[], pos: number): Token | undefined {
  return tokens.find((t) => t.start <= pos && pos < t.end && t.kind !== "text") ?? tokens.find((t) => t.end === pos && t.kind !== "text");
}
