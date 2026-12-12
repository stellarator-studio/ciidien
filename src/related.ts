/**
 * Related words (相關詞): the wordings a gloss's notes name, the dialect's own words (「下想」則為「下截」 of 上想 → 下想;
 * src/gloss.ts relatedOf). One not a word of the lists already is a word of its own, with an ID in data/related-ids.tsv
 * (80001 on, apart from the lists' words and the site's extra words), kept once given.
 */
import { splitGloss } from "./gloss.ts";
import type { Entry } from "./model.ts";
import { formatTsv, parseTsv } from "./tsv.ts";

export const RELATED_FIRST_ID = 80001;

/** The related words an entry's gloss names, each once, in its order. */
export const relatedOfEntry = (e: Pick<Entry, "gloss" | "forms">, split = splitGloss): string[] => [
  ...new Set(split(e.gloss, e.forms.map((f) => f.hanzi)).notes.flatMap((n) => n.related)),
];

export interface RelatedId {
  id: number;
  hanzi: string;
}

export const parseRelatedIds = (text: string): RelatedId[] =>
  parseTsv<"id" | "hanzi">(text).map((r) => ({ id: Number(r.id), hanzi: r.hanzi }));

export const formatRelatedIds = (rows: RelatedId[]): string =>
  formatTsv(["id", "hanzi"], [...rows].sort((a, b) => a.id - b.id).map((r) => ({ id: r.id, hanzi: r.hanzi })));

/** Give every hanzi without an ID the next free number, in the order given. Returns the number assigned. */
export function assignRelatedIds(rows: RelatedId[], hanzi: Iterable<string>): number {
  const known = new Set(rows.map((r) => r.hanzi));
  let next = Math.max(RELATED_FIRST_ID - 1, ...rows.map((r) => r.id)) + 1;
  let added = 0;
  for (const h of hanzi) {
    if (known.has(h)) continue;
    rows.push({ id: next++, hanzi: h });
    known.add(h);
    added++;
  }
  return added;
}
