/**
 * Example sentences as the pages show them: split into the words of the dialect's word list (the
 * 分析 page's segmentation, site/analyze.ts), each word linked to its page with a card of its
 * readings and gloss on hover (site/wordtip.ts), hanzi no word covers greyed; where a word or a
 * query is in the text, marked.
 */
import { analyze, pickHomograph, type WordToken } from "./analyze.ts";
import { extraWords, homographRules, inConcept, lexiconFor, wordsById } from "./data.ts";
import { dialectsOfBits, matchRanges, type ExampleHit } from "./example-search.ts";
import type { SiteExample } from "../src/site-data.ts";
import { esc, exampleItem, wordHref } from "./html.ts";
import { playButton, type Play } from "./audio.ts";

/** `text[start, end)` escaped, the parts inside `marks` (sorted ranges) in <mark>. */
function marked(text: string, start: number, end: number, marks: [number, number][]): string {
  let out = "";
  let at = start;
  for (const [s, e] of marks) {
    if (e <= at || s >= end) continue;
    const from = Math.max(s, at);
    const to = Math.min(e, end);
    out += `${esc(text.slice(at, from))}<mark class="hit">${esc(text.slice(from, to))}</mark>`;
    at = to;
  }
  return out + esc(text.slice(at, end));
}

/** Text with the parts inside `marks` marked. */
export const markedText = (text: string, marks: [number, number][]) => marked(text, 0, text.length, marks);

/**
 * The word a token of an example links to (its ID), read in dialect `d`: of homographs the one of the
 * example's concept `ci` first, then by what is around it and the translation (pickHomograph).
 */
export function linkedWord(t: WordToken, d: number | undefined, ci: number | undefined, text: string, translation = ""): number | undefined {
  const words = t.words.filter((w) => wordsById.has(w.id) || extraWords.has(w.id));
  if (words.length < 2) return words[0]?.id;
  const own = (id: number) => ci !== undefined && wordsById.has(id) && inConcept(wordsById.get(id)!, ci);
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
}

/**
 * An example's text split into the words of the dialects `ds` (empty = every dialect): each word
 * linked to its page, of homographs one (linkedWord), hanzi no word covers greyed.
 */
export function segmentedHtml(text: string, ds: Set<number>, { marks = [], self = [], at, ci, translation }: Shown = {}): string {
  const d = at ?? (ds.size === 1 ? [...ds][0] : undefined);
  return analyze(text, lexiconFor(ds))
    .map((t) => {
      const inner = marked(text, t.start, t.end, marks);
      if (t.kind === "text") return inner;
      if (t.kind === "unknown") return `<span class="unk" title="不在認證詞彙裡">${inner}</span>`;
      if (t.words.some((w) => self.includes(w.id))) return `<span class="w self">${inner}</span>`;
      const id = linkedWord(t, d, ci, text, translation);
      if (id === undefined) return inner;
      // Its card (site/wordtip.ts): the word it links to, read in the example's dialects.
      return `<a class="w" href="${wordHref(id, d)}" data-w="${id}"${ds.size ? ` data-ds="${[...ds].sort((a, b) => a - b).join(",")}"` : ""}>${inner}</a>`;
    })
    .join("");
}

/** An example as listed: [text, translation, tag, its 客委會 recordings]. */
export type ExampleRow = [string, string, string, Play?];

/**
 * Examples (ExampleRow) of dialect `d` in a list, split into words: the hanzi `hanzi`
 * (the word or headwords shown) marked, their words `self` not linked. A translation the same as
 * the text is left out.
 */
export function examplesHtml(examples: ExampleRow[], d: number, hanzi: string[], self: number[], cls: string, attrs = ""): string {
  const ds = new Set([d]);
  const items = examples.map(([t, tr, tag, rec]) => {
    const marks = hanzi.flatMap((h) => matchRanges(t, h)).sort((a, b) => a[0] - b[0]);
    const play = rec ? playButton(rec.clips, rec.label) : "";
    return exampleItem(segmentedHtml(t, ds, { marks, self, translation: tr }) + play, tag, tr && tr !== t ? esc(tr) : "");
  });
  return `<ul class="${cls}"${attrs}>${items.join("")}</ul>`;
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
    const ds = dialectsOfBits(x[1]);
    const at = analyze(x[2], lexiconFor(new Set(ds))).flatMap((t) =>
      t.kind === "word" && t.words.some((w) => w.id === id) ? [{ t, in: ds.filter((d) => linkedWord(t, d, x[0], x[2], x[3]) === id) }] : [],
    ).filter((u) => u.in.length);
    if (at.length) hits.push({ example: x, inText: at.map(({ t }) => [t.start, t.end]), inTranslation: [], dialects: ds.filter((d) => at.some((u) => u.in.includes(d))) });
  }
  return hits.sort((a, b) => levelOf(a.example[0]) - levelOf(b.example[0]));
}
