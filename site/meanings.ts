/**
 * A word may be in several concepts, each with its own words in the other dialects (咬「咬」: 四縣 咬,
 * also 囓; 咬「啃、咬」: 四縣 喫, 六堆 咬): 各腔對照 gives it by meaning where one table for all would not
 * say which of them goes with which.
 */
import { getOr, pushTo } from "../src/collections.ts";
import type { DetailEntry } from "../src/site-data.ts";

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
