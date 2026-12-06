/**
 * Example sentences as the pages show them: split into the words of the dialect's word list (the
 * 分析 page's segmentation, site/analyze.ts), each word linked to its page with a card of its
 * readings and gloss on hover (site/wordtip.ts), hanzi no word covers greyed; where a word or a
 * query is in the text, marked.
 */
import { analyze, type LexWord } from "./analyze.ts";
import { extraWords, lexiconFor, wordsById } from "./data.ts";
import { matchRanges } from "./example-search.ts";
import { esc, exampleItem, wordHash } from "./html.ts";
import { SUPPLEMENT, UNLEVELED } from "./search.ts";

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

/** The word a token links to: of homographs, a certified one before others, the lowest level first, the site's own last. */
const rank = (w: LexWord) => (w.level === UNLEVELED ? 9 : w.level === SUPPLEMENT ? 19 : w.level) + (w.old ? 10 : 0);

/**
 * An example's text split into the words of the dialects `ds` (empty = every dialect): each word
 * linked to its page at dialect `at` (the example's; with one dialect in `ds`, that one), of
 * homographs one `at` reads first; the words `self` (the page's own word) only marked as such; hanzi
 * no word covers greyed; `marks` (a query, the page's word as written) highlighted.
 */
export function segmentedHtml(text: string, ds: Set<number>, marks: [number, number][] = [], self: number[] = [], at?: number): string {
  const d = at ?? (ds.size === 1 ? [...ds][0] : undefined);
  const readsIn = (id: number) => (d !== undefined && wordsById.get(id)?.[3].some(([x]) => x === d) ? 0 : 1);
  return analyze(text, lexiconFor(ds))
    .map((t) => {
      const inner = marked(text, t.start, t.end, marks);
      if (t.kind === "text") return inner;
      if (t.kind === "unknown") return `<span class="unk" title="不在認證詞彙裡">${inner}</span>`;
      if (t.words.some((w) => self.includes(w.id))) return `<span class="w self">${inner}</span>`;
      const sorted = [...t.words].sort((a, b) => readsIn(a.id) - readsIn(b.id) || rank(a) - rank(b));
      const id = sorted.find((x) => wordsById.has(x.id) || extraWords.has(x.id))?.id;
      if (id === undefined) return inner;
      // Its card (site/wordtip.ts): the word it links to, read in the example's dialects.
      return `<a class="w" href="${wordHash(id, d)}" data-w="${id}"${ds.size ? ` data-ds="${[...ds].sort((a, b) => a - b).join(",")}"` : ""}>${inner}</a>`;
    })
    .join("");
}

/**
 * Examples ([text, translation, tag]) of dialect `d` in a list, split into words: the hanzi `hanzi`
 * (the word or headwords shown) marked, their words `self` not linked. A translation the same as
 * the text is left out.
 */
export function examplesHtml(examples: [string, string, string][], d: number, hanzi: string[], self: number[], cls: string, attrs = ""): string {
  const ds = new Set([d]);
  const items = examples.map(([t, tr, tag]) => {
    const marks = hanzi.flatMap((h) => matchRanges(t, h)).sort((a, b) => a[0] - b[0]);
    return exampleItem(segmentedHtml(t, ds, marks, self), tag, tr && tr !== t ? esc(tr) : "");
  });
  return `<ul class="${cls}"${attrs}>${items.join("")}</ul>`;
}
