/**
 * Examples read otherwise in some places. 四縣 and 饒平 write another place's wording in （） after the
 * words it replaces, which the source does not mark off:
 *
 *   四縣  發病仔（發病）當艱苦（蓋辛苦）。             （六堆、美濃）: 苗栗 發病仔當艱苦。 六堆・美濃 發病當蓋辛苦。
 *   饒平  老弟心婦（老弟嫂／老弟心臼）上禮拜降（生／降）…  （卓蘭／平鎮）; one wording: both
 *
 * The words replaced are those just before the （）, back to a punctuation mark or the （） before,
 * at most twice as many as the wording in （） and one more; those set by hand (Lexicon.fixed: 雪圓仔
 * （圓粄仔）, 逐個（每一個人）), else:
 * 0. the most, two or more, written the same as one place's wording in （） where the other's differs
 *    (饒平 包奠儀（白包／奠儀）: 奠儀; 拜阿公媽（公媽／阿公媽）: 阿公媽), or doubled as it is (淰淰（滿滿）);
 * 1. as many as share the most hanzi with the wordings in （）, but not reaching back over a word of
 *    its own before them (佢兩儕（兩個人）: 兩儕, not 佢兩儕; 世大人（大人儕）, a word, stays); of
 *    those a wording the lists give for the place beside it, else the number closest to their
 *    length (食梅仔（梅）: 梅仔; 寒著哩（凍著吔）: 寒著哩; 當艱苦（蓋辛苦）: 當艱苦);
 * 2. sharing none, those starting with a hanzi the examples often swap for the first in （）, the
 *    number closest to its length (當靚（蓋鬧）: 當靚; 佢兩儕（個人）: 儕);
 * 3. else a wording the lists give for the place (轉【歸】: 正轉（歸）: 轉), else the words of the
 *    dialect's lists closest to that length (主人吂（還無）: 吂, not 人吂), else that length (跌倒（橫倒）).
 * A （） right after a punctuation mark is a note (這無麼个啦！（謙虛）), not a wording.
 */
import type { DialectId, Entry } from "./model.ts";

/** A piece of an example: text all places read alike, or what each place reads there (base first). */
export type ExamplePart = string | string[];

/** Punctuation the words replaced do not reach over (「、」 only when the wordings in （） have none). */
const STOP = /[，。！？；：「」『』…—,.!?;:]/u;
const NOTE_AFTER = /[，。！？；：「」『』、…—,.!?;:]$/u;

/** Hanzi `a` and `b` share, in order (longest common subsequence). */
function shared(a: string[], b: string[]): number {
  const row = new Array<number>(b.length + 1).fill(0);
  for (const x of a) {
    let diag = 0;
    for (let j = 1; j <= b.length; j++) {
      const up = row[j]!;
      row[j] = x === b[j - 1] ? diag + 1 : Math.max(row[j]!, row[j - 1]!);
      diag = up;
    }
  }
  return row[b.length]!;
}

/** How many hanzi of `a` come before the first that `b` has too (all of them when none). */
function lead(a: string, b: string): number {
  const cs = [...a];
  const i = cs.findIndex((c) => b.includes(c));
  return i < 0 ? cs.length : i;
}

/** What the dialect's lists say of words (exampleSplits). */
export interface Lexicon {
  /** a word of the dialect's lists */
  isWord?: (hanzi: string) => boolean;
  /** a wording the lists give for another place beside `base` (寒著【凍著】) */
  isPair?: (base: string, other: string) => boolean;
  /** hanzi the examples often swap one for the other between places (當（蓋）) */
  same?: (a: string, b: string) => boolean;
  /** what a （） replaces, set by hand: 「擎怙杖仔（怙等杖仔）」 (data/mapping/place-words.tsv) */
  fixed?: (hanzi: string, alts: string[]) => boolean;
}

/** How many characters at the end of `before` the wordings `alts` replace (at least 1 when there are any). */
export function replacedLength(before: string, alts: string[], lex: Lexicon = {}): number {
  const chars = [...before];
  const listed = alts.some((a) => a.includes("、"));
  const cap = 2 * Math.max(...alts.map((a) => [...a].length)) + 1;
  let max = 0;
  for (let i = chars.length - 1; i >= 0 && max < cap; i--) {
    const c = chars[i]!;
    if (STOP.test(c) || (c === "、" && !listed)) break;
    max++;
  }
  if (!max) return 0;
  const target = alts.reduce((n, a) => n + [...a].length, 0) / alts.length;
  const tails = Array.from({ length: max }, (_, i) => chars.slice(chars.length - i - 1).join(""));
  const all = tails.map((_, i) => i + 1);
  const paired = (n: number) => alts.some((a) => a !== tails[n - 1] && !!lex.isPair?.(tails[n - 1]!, a));
  const nearest = (ns: number[]) => ns.reduce((b, n) => (Math.abs(n - target) < Math.abs(b - target) ? n : b));
  // Set by hand: the longest.
  const fixed = all.filter((n) => lex.fixed?.(tails[n - 1]!, alts)).at(-1);
  if (fixed) return fixed;
  // 0. What a place in （） writes the same (饒平 包奠儀（白包／奠儀）: 奠儀), or doubled as in （） (淰淰（滿滿）).
  const same = alts.length > 1 ? all.filter((n) => n > 1 && alts.includes(tails[n - 1]!)).at(-1) : undefined;
  // Not when the other wording starts with the hanzi before it (褲落下來（落來／下來）: 落下來).
  const before1 = same && same < max ? [...tails[same]!][0]! : "";
  if (same && !alts.some((a) => a !== tails[same - 1] && before1 && a.startsWith(before1))) return same;
  const doubled = (t: string) => [...t].length === 2 && [...t][0] === [...t][1];
  if (max >= 2 && doubled(tails[1]!) && alts.some(doubled)) return 2;
  // 1. Sharing hanzi.
  const scores = tails.map((t) => alts.reduce((s, a) => s + shared([...t], [...a]), 0));
  const top = Math.max(...scores);
  if (top > 0) {
    const top1 = all.filter((n) => scores[n - 1] === top);
    // Not those reaching back over a word of their own before the hanzi shared, further than the
    // wording in （） has hanzi before them (佢兩儕（兩個人）: 兩儕, not 佢兩儕), unless a word of the lists
    // themselves (世大人（大人儕）).
    const overWord = (n: number) => {
      const t = tails[n - 1]!;
      return !lex.isWord?.(t) && alts.every((a) => {
        const over = lead(t, a) - lead(a, t);
        return over > 0 && !!lex.isWord?.([...t].slice(0, over).join(""));
      });
    };
    const kept = top1.filter((n) => !overWord(n));
    const best = kept.length ? kept : top1;
    return best.find(paired) ?? nearest(best);
  }
  // 2. Starting with a hanzi often swapped for the first in （） (當靚（蓋鬧）: 當靚).
  const swapped = all.filter((n) => alts.some((a) => !!lex.same?.([...tails[n - 1]!][0]!, [...a][0]!)));
  if (swapped.length) return nearest(swapped);
  // 3. A wording of the lists, a word of them, or as long.
  const pair = all.find(paired);
  if (pair) return pair;
  const words = all.filter((n) => lex.isWord?.(tails[n - 1]!));
  return nearest(words.length ? words : all);
}

/**
 * The dialect's words, wordings of other places beside its headwords (寒著【凍著】), and hanzi its
 * examples swap for one in （） often enough not to be by chance (當（蓋） 560 times, 較（過）; 仔 aside:
 * 梅仔（梅））; `fixed`: what a （） replaces, set by hand (data/mapping/place-words.tsv).
 */
export function dialectLexicon(entries: Entry[], fixed: string[] = []): Lexicon {
  const words = new Set<string>();
  const pairs = new Set<string>();
  const swaps = new Map<string, number>();
  for (const e of entries) {
    const head = e.forms.find((f) => !f.variety && !f.synonym)?.hanzi;
    for (const f of e.forms) {
      words.add(f.hanzi);
      if (head && f.variety && f.hanzi !== head) pairs.add(`${head}|${f.hanzi}`);
    }
    for (const x of e.examples)
      for (const m of x.text.matchAll(/(\p{Script=Han})（(\p{Script=Han})）/gu)) if (m[1] !== "仔" && m[2] !== "仔") swaps.set(`${m[1]}|${m[2]}`, (swaps.get(`${m[1]}|${m[2]}`) ?? 0) + 1);
  }
  const same = new Set([...swaps].filter(([, n]) => n >= MIN_SWAPS).map(([k]) => k));
  const set = new Set(fixed);
  return { isWord: (h) => words.has(h), isPair: (a, b) => pairs.has(`${a}|${b}`), same: (a, b) => same.has(`${a}|${b}`), fixed: (h, alts) => set.has(`${h}（${alts.join("／")}）`) };
}

/**
 * What a （） replaces: how many characters (replacedLength), or, where it and the wordings in （）
 * differ only in some of their words, those pieces: [n] for n characters all places read alike,
 * [base, wording 1, …] the lengths where they differ (透日仔在屋肚囥等（透日在屋仔裡背庰等）:
 * 透日仔｜透日, 在, 屋肚｜屋仔裡背, 囥｜庰, 等).
 */
export type Split = number | number[][];

/** Characters of a split (Split). */
export const splitLength = (s: Split) => (typeof s === "number" ? s : s.reduce((n, p) => n + p[0]!, 0));

/** The longest word refinePieces looks for. */
const MAX_WORD = 8;

/** Where the words of `cs` end, by the fewest words of the lists (other hanzi one by one), 0 and its length included. */
function wordCuts(cs: string[], lex: Lexicon): Set<number> {
  const n = cs.length;
  const best = new Array<number>(n + 1).fill(Infinity);
  const next = new Array<number>(n + 1).fill(1);
  best[n] = 0;
  for (let i = n - 1; i >= 0; i--)
    for (let len = Math.min(MAX_WORD, n - i); len >= 1; len--) {
      if (len > 1 && !lex.isWord?.(cs.slice(i, i + len).join(""))) continue;
      if (1 + best[i + len]! < best[i]!) {
        best[i] = 1 + best[i + len]!;
        next[i] = len;
      }
    }
  const cuts = new Set([0]);
  for (let i = 0; i < n; i += next[i]!) cuts.add(i + next[i]!);
  return cuts;
}

/** Hanzi `a` and `b` share, in order (longest common subsequence), as pairs of positions. */
function matches(a: string[], b: string[]): [number, number][] {
  const t = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) t[i]![j] = a[i] === b[j] ? t[i + 1]![j + 1]! + 1 : Math.max(t[i + 1]![j]!, t[i]![j + 1]!);
  const out: [number, number][] = [];
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] === b[j]) out.push([i++, j++]);
    else if (t[i + 1]![j]! >= t[i]![j + 1]!) i++;
    else j++;
  }
  return out;
}

/**
 * Where `base` and `alt` can be cut into pieces read alike or not, each piece whole words on both
 * sides: at the hanzi they share where both have a word boundary, and between the last (or first)
 * words of a piece that differs where the lists pair them (囥【庰】). Pairs of positions, from [0, 0].
 */
function alignCuts(base: string[], alt: string[], lex: Lexicon): [number, number][] {
  const tb = wordCuts(base, lex);
  const ta = wordCuts(alt, lex);
  // Unit boundaries: around each hanzi shared.
  const bounds: [number, number][] = [[0, 0]];
  for (const [i, j] of matches(base, alt)) bounds.push([i, j], [i + 1, j + 1]);
  bounds.push([base.length, alt.length]);
  // No piece empty on one side: what only one has goes with the piece before it (透日仔｜透日), at the
  // start with the one after it (拚兜仔（過拚啊）: 拚｜過拚).
  const cuts: [number, number][] = [];
  for (const [i, j] of bounds) {
    const last = cuts.at(-1);
    if (!tb.has(i) || !ta.has(j) || (last && last[0] === i && last[1] === j)) continue;
    if (last && (last[0] === i || last[1] === j)) {
      if (cuts.length === 1) continue;
      cuts.pop();
    }
    cuts.push([i, j]);
  }
  // A piece that differs: its last and first words split off where the lists pair them.
  const known = (x: string, y: string) => !!lex.isPair?.(x, y) || !!lex.same?.(x, y);
  const out: [number, number][] = [cuts[0]!];
  for (let k = 1; k < cuts.length; k++) {
    let [b0, a0] = out.at(-1)!;
    let [b1, a1] = cuts[k]!;
    const tail: [number, number][] = [];
    if (base.slice(b0, b1).join("") !== alt.slice(a0, a1).join("")) {
      const words = (cs: Set<number>, from: number, to: number) => [...cs].filter((c) => c > from && c < to).sort((x, y) => x - y);
      for (;;) {
        const wb = words(tb, b0, b1);
        const wa = words(ta, a0, a1);
        if (!wb.length || !wa.length) break;
        if (known(base.slice(wb.at(-1)!, b1).join(""), alt.slice(wa.at(-1)!, a1).join(""))) {
          tail.unshift([b1, a1]);
          [b1, a1] = [wb.at(-1)!, wa.at(-1)!];
        } else if (known(base.slice(b0, wb[0]).join(""), alt.slice(a0, wa[0]).join(""))) {
          out.push([wb[0]!, wa[0]!]);
          [b0, a0] = [wb[0]!, wa[0]!];
        } else break;
      }
    }
    out.push([b1, a1], ...tail);
  }
  return out;
}

/**
 * The pieces of what a （） replaces (Split): `base` and the wordings `alts`, cut where all of them
 * can be (alignCuts); undefined when they cannot be cut.
 */
export function refinePieces(base: string, alts: string[], lex: Lexicon): number[][] | undefined {
  // Words are what it goes by.
  if (!lex.isWord) return undefined;
  const b = [...base];
  const as = alts.map((a) => [...a]);
  const each = as.map((a) => new Map(alignCuts(b, a, lex)));
  const cuts = [...each[0]!.keys()].filter((i) => each.every((m) => m.has(i))).sort((x, y) => x - y);
  if (cuts.length <= 2) return undefined;
  const pieces: number[][] = [];
  for (let k = 1; k < cuts.length; k++) {
    const [i0, i1] = [cuts[k - 1]!, cuts[k]!];
    const ends = each.map((m) => [m.get(i0)!, m.get(i1)!] as const);
    const text = b.slice(i0, i1).join("");
    if (ends.every(([j0, j1], n) => as[n]!.slice(j0, j1).join("") === text)) pieces.push([i1 - i0]);
    else pieces.push([i1 - i0, ...ends.map(([j0, j1]) => j1 - j0)]);
  }
  return pieces;
}

/** How often one hanzi in （） for another in the examples makes a swap (dialectLexicon). */
const MIN_SWAPS = 3;

/** How many places a dialect's examples give: 四縣 苗栗, 六堆・美濃; 饒平 新竹, 卓蘭, 平鎮; others one. */
const examplePlaces = (d: DialectId): number => (d === "sixian" ? 2 : d === "raoping" ? 3 : 1);

/**
 * How many characters each （） of an example replaces (replacedLength), in order; 0 for one that is
 * a note. Empty for a dialect with one place, or an example without （）.
 */
export function exampleSplits(text: string, d: DialectId, lex: Lexicon = {}): Split[] {
  const places = examplePlaces(d);
  if (places < 2 || !text.includes("（")) return [];
  const out: Split[] = [];
  let at = 0;
  let plain = "";
  for (const m of text.matchAll(/（([^（）]*)）/gu)) {
    plain += text.slice(at, m.index);
    at = m.index + m[0].length;
    const alts = m[1]!.split("／").map((x) => x.trim());
    const note = !plain || NOTE_AFTER.test(plain) || alts.length > places - 1 || alts.some((a) => !a);
    const n = note ? 0 : replacedLength(plain, alts, lex);
    const cs = [...plain];
    out.push((n > 1 && refinePieces(cs.slice(cs.length - n).join(""), alts, lex)) || n);
    plain = note ? plain + m[0] : "";
  }
  return out.some((n) => n) ? out : [];
}

/**
 * An example split where places read it otherwise (`splits`: exampleSplits): plain text, and for each
 * （） what every place reads (examplePlaces of them, the base first; 饒平 with one wording in （）: 卓蘭
 * and 平鎮 alike). Only plain text without splits.
 */
export function exampleParts(text: string, d: DialectId, splits: Split[]): ExamplePart[] {
  const places = examplePlaces(d);
  if (places < 2 || !splits.some((n) => n)) return [text];
  const parts: ExamplePart[] = [];
  let plain = "";
  let at = 0;
  let k = 0;
  for (const m of text.matchAll(/（([^（）]*)）/gu)) {
    plain += text.slice(at, m.index);
    at = m.index + m[0].length;
    const split = splits[k++] ?? 0;
    const n = splitLength(split);
    if (!n) {
      plain += m[0];
      continue;
    }
    const alts = m[1]!.split("／").map((x) => x.trim());
    const chars = [...plain];
    const base = chars.slice(chars.length - n).join("");
    plain = chars.slice(0, chars.length - n).join("");
    const toPlaces = (b: string, as: string[]) => [b, ...Array.from({ length: places - 1 }, (_, i) => as[i] ?? as[0]!)];
    if (typeof split === "number") {
      if (plain) parts.push(plain);
      plain = "";
      parts.push(toPlaces(base, alts));
      continue;
    }
    // Pieces: those read alike go with the plain text around them.
    const pos = [0, ...alts.map(() => 0)];
    const texts = [base, ...alts].map((t) => [...t]);
    for (const p of split) {
      const lens = p.length === 1 ? texts.map(() => p[0]!) : p;
      const got = texts.map((t, i) => t.slice(pos[i], pos[i]! + lens[i]!).join(""));
      lens.forEach((l, i) => (pos[i]! += l));
      if (p.length === 1) plain += got[0];
      else {
        if (plain) parts.push(plain);
        plain = "";
        parts.push(toPlaces(got[0]!, got.slice(1)));
      }
    }
  }
  plain += text.slice(at);
  if (plain) parts.push(plain);
  return parts;
}

/** The example as place `i` reads it (0 = the base). */
export const placeText = (parts: ExamplePart[], i: number) => parts.map((p) => (typeof p === "string" ? p : (p[i] ?? p[0]!))).join("");
