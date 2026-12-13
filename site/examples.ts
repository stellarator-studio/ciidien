/**
 * Example sentences as the pages show them: split into the words of the dialect's word list (the
 * 分析 page's segmentation, site/analyze.ts), each word linked to its page with a card of its
 * readings and gloss on hover (site/wordtip.ts), hanzi no word covers greyed; where a word or a
 * query is in the text, marked.
 */
import { analyze, pickHomograph, type WordToken } from "./analyze.ts";
import { dialectId, extraWords, homographOfExample, homographRows, homographRules, inConcept, lexiconFor, relatedWords, wordsById } from "./data.ts";
import { dialectsOfBits, matchRanges, type ExampleHit } from "./example-search.ts";
import type { SiteExample } from "../src/site-data.ts";
import { esc, exampleItem, wordHref } from "./html.ts";
import { playButton, type Reading } from "./audio.ts";
import { exampleParts, placeText, type Split } from "../src/example-places.ts";
import type { DialectId } from "../src/model.ts";

/**
 * Where some places read an example otherwise: [start, end, what each reads there, a line per group
 * of places 「六堆・美濃：兩個人」 (on the word's card, site/wordtip.ts)].
 */
export type Diff = [number, number, string];

/**
 * `text[start, end)` escaped, the parts inside `marks` (sorted ranges) in <mark>, those inside
 * `diffs` in <span class="pd">.
 */
function marked(text: string, start: number, end: number, marks: [number, number][], diffs: Diff[] = []): string {
  const cuts = new Set([start, end]);
  for (const [s, e] of [...marks, ...diffs]) for (const c of [s, e]) if (c > start && c < end) cuts.add(c);
  const at = [...cuts].sort((a, b) => a - b);
  let out = "";
  for (let k = 0; k + 1 < at.length; k++) {
    const [a, b] = [at[k]!, at[k + 1]!];
    let html = esc(text.slice(a, b));
    if (marks.some(([s, e]) => s <= a && b <= e)) html = `<mark class="hit">${html}</mark>`;
    const diff = diffs.find(([s, e]) => s <= a && b <= e);
    if (diff) html = `<span class="pd" data-said="${esc(diff[2])}">${html}</span>`;
    out += html;
  }
  return out;
}

/** Text with the parts inside `marks` marked. */
export const markedText = (text: string, marks: [number, number][]) => marked(text, 0, text.length, marks);

/**
 * The word a token of an example links to (its ID), read in dialect `d`: of homographs the one of the
 * example's concept `ci` first, then by what is around it and the translation (pickHomograph).
 */
function linkedWord(t: WordToken, d: number | undefined, ci: number | undefined, text: string, translation = ""): number | undefined {
  const words = t.words.filter((w) => wordsById.has(w.id) || extraWords.has(w.id) || relatedWords.has(w.id));
  if (words.length < 2) return words[0]?.id;
  // An example of a homograph of the site's, of the concept: that word; another example of it: not one of them.
  const mine = ci === undefined ? undefined : homographOfExample(ci, text, translation);
  if (mine !== undefined && words.some((w) => w.id === mine)) return mine;
  const own = (id: number) => ci !== undefined && wordsById.has(id) && inConcept(wordsById.get(id)!, ci) && !homographRows(id, ci);
  const reads = (id: number) => d !== undefined && !!wordsById.get(id)?.[3].some(([x]) => x === d);
  return pickHomograph(words, own, reads, homographRules().get(t.text), { before: text.slice(0, t.start), after: text.slice(t.end), translation })?.id;
}

/** How an example's text is shown (segmentedHtml). */
interface Shown {
  /** a query, the page's word as written: highlighted */
  marks?: [number, number][];
  /** the page's own words, only marked as such */
  self?: number[];
  /** the dialect its words open at; with one dialect, that one */
  at?: number;
  /** the concept the example is of, and its translation, to tell homographs apart */
  ci?: number;
  translation?: string;
  /** where places read it otherwise */
  diffs?: Diff[];
  /** for paper: no links, no greyed hanzi, only the page's own words and the marks (tens of thousands of links took seconds of the print's layout) */
  plain?: boolean;
}

/**
 * An example's text split into the words of the dialects `ds` (empty = every dialect): each word
 * linked to its page, of homographs one (linkedWord), hanzi no word covers greyed.
 */
export function segmentedHtml(text: string, ds: Set<number>, { marks = [], self = [], at, ci, translation, diffs = [], plain = false }: Shown = {}): string {
  const d = at ?? (ds.size === 1 ? [...ds][0] : undefined);
  return analyze(text, lexiconFor(ds))
    .map((t) => {
      const inner = marked(text, t.start, t.end, marks, diffs);
      if (t.kind === "text") return inner;
      if (t.kind === "unknown") return plain ? inner : `<span class="unk" title="不在認證詞彙裡">${inner}</span>`;
      if (t.words.some((w) => self.includes(w.id))) return `<span class="w self">${inner}</span>`;
      if (plain) return inner;
      const id = linkedWord(t, d, ci, text, translation);
      if (id === undefined) return inner;
      // Its card (site/wordtip.ts): the word it links to, read in the example's dialects.
      return `<a class="w" href="${wordHref(id, d)}" data-w="${id}"${ds.size ? ` data-ds="${[...ds].sort((a, b) => a - b).join(",")}"` : ""}>${inner}</a>`;
    })
    .join("");
}

/** One way an example is read where places read it otherwise: the places, the text, what differs, who reads it. */
export interface PlaceLine {
  places: string[];
  text: string;
  diffs: Diff[];
  readings: Reading[];
}

/** The places of a dialect's examples, as exampleParts orders them (src/example-places.ts). */
const PLACES: Partial<Record<DialectId, string[][]>> = { sixian: [["苗栗"], ["六堆", "美濃"]], raoping: [["新竹"], ["卓蘭"], ["平鎮"]] };

/** The place of dialect `d` an example is read for first (四縣 苗栗, 饒平 新竹); "" for the others. */
const baseOf = (d: DialectId) => PLACES[d]?.[0]?.[0] ?? "";

/** Whether reader `who` (clipReaders: 苗栗, 六堆或美濃; 新竹, 卓蘭、平鎮 …) reads for `place`. */
const readsFor = (who: string, place: string, base: string) => (who === base ? place === base : place !== base && who.includes(place));

/**
 * Example `text` of dialect `d` as each place reads it (`splits`: exampleSplits), places reading it
 * alike on one line, each of its `readings` on the line of the place reading it. Undefined for one
 * read alike everywhere.
 */
function placeLines(text: string, d: DialectId, splits: Split[] | undefined, readings: Reading[] = []): PlaceLine[] | undefined {
  const places = PLACES[d];
  if (!splits?.length || !places) return undefined;
  const parts = exampleParts(text, d, splits);
  const lines: PlaceLine[] = [];
  places.forEach((ps, n) => {
    const t = placeText(parts, n);
    const line = lines.find((l) => l.text === t);
    if (line) line.places.push(...ps);
    else lines.push({ places: [...ps], text: t, diffs: [], readings: [] });
  });
  if (lines.length < 2) return undefined;
  // What each line reads where they differ, and who reads it.
  const placeOf = (l: PlaceLine) => places.findIndex((ps) => ps.includes(l.places[0]!));
  const said = (p: string[]) => lines.map((l) => `${l.places.join("・")}：${p[placeOf(l)]}`).join("\n");
  for (const l of lines) {
    let at = 0;
    for (const p of parts) {
      const s = typeof p === "string" ? p : p[placeOf(l)]!;
      if (typeof p !== "string") l.diffs.push([at, at + s.length, said(p)]);
      at += s.length;
    }
  }
  // Each reading to the line of the places it is read for (readsFor). A group of places the lines put
  // apart is read as the one whose line is not the base's: 饒平「兜張矮凳仔（凳／凳仔）」, 新竹 and
  // 平鎮 alike, 卓蘭 otherwise, is read by 新竹 and then by 卓蘭、平鎮 as 卓蘭 says it.
  const base = baseOf(d);
  for (const r of readings) {
    const theirs = r[0] ? lines.filter((l) => l.places.some((p) => readsFor(r[0], p, base))) : [];
    (theirs.find((l) => !l.places.includes(base)) ?? theirs[0] ?? lines.find((l) => !l.readings.length) ?? lines.at(-1)!).readings.push(r);
  }
  return lines;
}

/** A reader as a button names it (六堆或美濃, 卓蘭、平鎮: 六堆・美濃, 卓蘭・平鎮). */
const readerName = (who: string, n: number) => who.replace(/[或、]/gu, "・") || `第 ${n + 1} 遍`;

/**
 * The ▶ of a text read as `readings`: one, or where it is read more than once (by more than one
 * place), one per reading named by its place, so that none plays it twice. Of a line of places
 * (`places`, `base` the dialect's baseOf), each named by the places of the line it is read for, and
 * those of the line no reading is for named plainly (饒平 [▶ 新竹] 平鎮: 平鎮's not read).
 */
function readingsHtml(readings: Reading[], places?: string[], base = ""): string {
  if (!places) {
    if (readings.length === 1) return playButton([readings[0]![1]], "播放例句");
    return readings.map(([who, clip], n) => playButton([clip], `播放例句（${readerName(who, n)}）`, "", readerName(who, n))).join("");
  }
  const forWhom = (who: string) => (who ? places.filter((p) => readsFor(who, p, base)) : places);
  const buttons = readings.map(([who, clip], n) => {
    const ps = forWhom(who);
    const name = ps.length ? ps.join("・") : readerName(who, n);
    return playButton([clip], `播放例句（${name}）`, "", name);
  });
  const unread = places.filter((p) => !readings.some(([who]) => forWhom(who).includes(p)));
  return buttons.join("") + (unread.length ? `<span class="place">${esc(unread.join("・"))}</span>` : "");
}

/**
 * Of an example (as exampleBodyHtml takes it), the reading to play for `place` (a variety's list;
 * none: the dialect's first place): one read for it on its line (where its line has none, one read
 * for it elsewhere), else the first.
 */
export function placeReading(text: string, d: number, splits: Split[] | undefined, readings: Reading[], place?: string): Reading | undefined {
  if (!place) return readings[0];
  const dd = dialectId(d) as DialectId;
  const base = baseOf(dd);
  const mine = (rs: Reading[]) => rs.find(([who]) => readsFor(who, place, base));
  const line = placeLines(text, dd, splits, readings)?.find((l) => l.places.includes(place));
  return (line && (mine(line.readings) ?? line.readings[0])) ?? mine(readings) ?? readings[0];
}

/**
 * An example's text with its ▶ (readingsHtml; after it in the page: before it on wide screens, at its right on phones), `shown` as segmentedHtml; one read
 * otherwise in some places (`splits`) a line per place, what differs marked; or only the line of
 * `place` (a variety's list), what differs marked as well. [HTML, class of its paragraph].
 */
export function exampleBodyHtml(
  text: string,
  d: number,
  splits: Split[] | undefined,
  readings: Reading[],
  shown: (text: string, diffs?: Diff[]) => string,
  place?: string,
): [string, string] {
  const dd = dialectId(d) as DialectId;
  const lines = placeLines(text, dd, splits, readings);
  const mine = place ? lines?.find((l) => l.places.includes(place)) : undefined;
  if (mine) return mine.readings.length ? [`${readingsHtml(mine.readings)}${shown(mine.text, mine.diffs)}`, ""] : [shown(mine.text, mine.diffs), ""];
  const rows = lines ?? [{ places: undefined, text, diffs: [], readings }];
  const cells = rows.map((l) => readingsHtml(l.readings, l.places, baseOf(dd)));
  if (!cells.some(Boolean)) return [shown(text), ""];
  return [rows.map((l, k) => `<span class="pl"><span class="t">${shown(l.text, l.diffs)}</span><span class="who">${cells[k]}</span></span>`).join(""), "rows"];
}

/** An example as listed: [text, translation, tag, each time it is read, its splits (SiteExampleRow)]. */
export type ExampleRow = [string, string, string, Reading[]?, Split[]?];

/**
 * Examples (ExampleRow) of dialect `d` in a list, split into words: the hanzi `hanzi`
 * (the word or headwords shown) marked, their words `self` not linked; their recordings beside them
 * (exampleBodyHtml); of `place`, only as read there. A translation the same as the text is left out.
 * `plain`: for paper, the words not linked (Shown.plain).
 */
export function examplesHtml(examples: ExampleRow[], d: number, hanzi: string[], self: number[], cls: string, attrs = "", place?: string, plain = false): string {
  const ds = new Set([d]);
  const items = examples.map(([t, tr, tag, readings = [], splits]) => {
    const shown = (x: string, diffs: Diff[] = []) =>
      segmentedHtml(x, ds, { marks: hanzi.flatMap((h) => matchRanges(x, h)).sort((a, b) => a[0] - b[0]), self, translation: tr, diffs, plain });
    const [body, pcls] = exampleBodyHtml(t, d, splits, readings, shown, place);
    return exampleItem(body, tag, tr && tr !== t ? esc(tr) : "", "", pcls);
  });
  return `<ul class="${cls}"${attrs}>${items.join("")}</ul>`;
}

/** The lines example `x` is shown in, in dialect `d` (exampleBodyHtml): one for each way its places read it, else its text. */
function linesIn(x: SiteExample, d: number): string[] {
  const splits = x[5]?.find((a) => a[0] === d)?.[3] || undefined;
  return placeLines(x[2], dialectId(d) as DialectId, splits)?.map((l) => l.text) ?? [x[2]];
}

/** Time spent segmenting examples before giving the page a turn (ms). */
const SLICE = 8;

/** An example that uses a word, and the dialects (of the example's) it does in. */
export interface ExampleUse extends ExampleHit {
  dialects: number[];
}

/**
 * The examples (examples.json) with a word that links to `id` (linkedWord, as the pages show them in each
 * of their dialects; not those using another word written the same), written
 * `forms` (its hanzi, earlier hanzi; a pattern's parts around "…"), those of the concepts `skip`
 * left out: by level (`levelOf` a concept), the word marked. Segmenting thousands of examples (个,
 * 在) takes a second or more on a phone, so it gives the page a turn every few ms; undefined when
 * `alive` says the page has gone meanwhile.
 */
export async function examplesUsing(
  examples: SiteExample[],
  id: number,
  forms: string[],
  levelOf: (ci: number) => number,
  skip = new Set<number>(),
  alive = () => true,
): Promise<ExampleUse[] | undefined> {
  const parts = forms.map((f) => f.split("…").filter(Boolean));
  const hits: ExampleUse[] = [];
  let slice = performance.now();
  for (const x of examples) {
    if (skip.has(x[0]) || !parts.some((ps) => ps.every((p) => x[2].includes(p)))) continue;
    if (performance.now() - slice > SLICE) {
      await new Promise((r) => setTimeout(r));
      if (!alive()) return undefined;
      slice = performance.now();
    }
    // As the word pages show it in each dialect (examplesHtml): each place's line, split by the dialect's words
    // (四縣「䌈（裹）粽仔」: 苗栗 䌈粽仔, 六堆・美濃 裹粽仔; no 粽仔 in them).
    const inText = new Map<string, [number, number]>();
    const dialects = dialectsOfBits(x[1]).filter((d) => {
      let found = false;
      for (const line of linesIn(x, d)) {
        const ts = analyze(line, lexiconFor(new Set([d]))).filter((t) => t.kind === "word" && t.words.some((w) => w.id === id) && linkedWord(t, d, x[0], x[2], x[3]) === id);
        // Marked where the text is shown as it is (exampleHitHtml); a place's line marks its own word.
        if (line === x[2]) for (const t of ts) inText.set(`${t.start}-${t.end}`, [t.start, t.end]);
        found ||= ts.length > 0;
      }
      return found;
    });
    if (dialects.length) hits.push({ example: x, inText: [...inText.values()].sort((a, b) => a[0] - b[0]), inTranslation: [], dialects });
  }
  return hits.sort((a, b) => levelOf(a.example[0]) - levelOf(b.example[0]));
}

/**
 * How many examples of each dialect use each word (a word of them linking to it, as the pages show
 * them: linkedWord): by dialect index, [word ID, examples][] in ID order. For data/uses.json
 * (scripts/build-word-uses.ts).
 */
export function wordUses(examples: SiteExample[], dialects: number): [number, number][][] {
  const counts = Array.from({ length: dialects }, () => new Map<number, number>());
  for (const x of examples) {
    const [ci, bits, text, translation] = x;
    for (const d of dialectsOfBits(bits)) {
      const ids = new Set<number>();
      for (const line of linesIn(x, d))
        for (const t of analyze(line, lexiconFor(new Set([d])))) {
          if (t.kind !== "word") continue;
          const id = linkedWord(t, d, ci, text, translation);
          if (id !== undefined) ids.add(id);
        }
      for (const id of ids) counts[d]!.set(id, (counts[d]!.get(id) ?? 0) + 1);
    }
  }
  return counts.map((m) => [...m].sort((a, b) => a[0] - b[0]));
}
