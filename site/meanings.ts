/**
 * A word may be in several concepts, each with its own words in the other dialects (咬「咬」: 四縣 咬,
 * also 囓; 咬「啃、咬」: 四縣 喫, 六堆 咬): 各腔對照 gives it by meaning where one table for all would not
 * say which of them goes with which.
 */
import { getOr, pushTo } from "../src/collections.ts";
import { glossMentions, mentionGloss, newExamples, splitGloss, type GlossParts } from "../src/gloss.ts";
import type { DetailEntry, SiteForm } from "../src/site-data.ts";

const glossParts = (e: DetailEntry): GlossParts => splitGloss(e[2], e[1].map((f) => f[0]));

/** An entry's gloss without the examples, other wordings and notes on other wordings in it. */
export const meaningOf = (e: DetailEntry) => glossParts(e).meaning;

/** What an entry's gloss says besides of other wordings (「赴毋著」即為來不及…), a sentence each. */
export const notesOf = (e: DetailEntry) => glossParts(e).notes;

/** An entry's gloss as that of `hanzi`, another wording its gloss names: what is said of it, if anything, else the meaning. */
export const meaningAs = (e: DetailEntry, hanzi: string) =>
  (e[1].some((f) => f[0] === hanzi) ? "" : mentionGloss(e[2], e[1][0]?.[0] ?? e[6][0], hanzi)) || meaningOf(e);

/** An entry's forms, and as more of them, with no reading, the other wordings only its gloss names (亦可說「狐疑」). */
export const wordingsOf = (e: DetailEntry): SiteForm[] => [
  ...e[1],
  ...glossMentions(e[2])
    .filter((h) => !e[1].some((f) => f[0] === h))
    .map((h): SiteForm => [h, "", "", 1]),
];

/** The examples quoted in an entry's gloss that are not among its own, as those: [text, translation, tag]. */
export const quotedExamples = (e: DetailEntry) => newExamples(glossParts(e), e[3].map((x) => x[0])).map(([text, says]): [string, string, string] => [text, says, ""]);

/** What a gloss says, whatever its punctuation and order: 「不要緊、沒關係。」 and 「沒關係、不要緊」. */
export const meaningKey = (gloss: string) =>
  gloss
    .split(/[\p{P}\s]+/u)
    .filter(Boolean)
    .sort()
    .join("|");

/** The concepts with the same gloss together, in first-seen order. */
export function byMeaning(cis: number[], glossOf: (ci: number) => string): number[][] {
  const groups = new Map<string, number[]>();
  for (const ci of cis) pushTo(groups, meaningKey(glossOf(ci)), ci);
  return [...groups.values()];
}

/** Whether some dialect's headword is not the same in every meaning. */
export function wordsDiffer(groups: DetailEntry[][]): boolean {
  const heads = new Map<number, Set<string>>();
  for (const entries of groups) {
    const here = new Map<number, Set<string>>();
    for (const e of entries) if (e[1][0]) getOr(here, e[0], () => new Set<string>()).add(e[1][0][0]);
    for (const [d, hs] of here) getOr(heads, d, () => new Set<string>()).add([...hs].sort().join("|"));
  }
  return [...heads.values()].some((x) => x.size > 1);
}
