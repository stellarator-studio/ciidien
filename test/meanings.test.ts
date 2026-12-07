import { describe, expect, it } from "vitest";
import { byMeaning, wordsDiffer } from "../site/meanings.ts";
import type { DetailEntry } from "../src/site-data.ts";

const entry = (d: number, ...hanzi: string[]): DetailEntry => [d, hanzi.map((h, i) => [h, "x", "", i ? 1 : 0]), "", [], [], "", [hanzi[0]!, "x"]];

describe("byMeaning", () => {
  it("puts concepts with the same gloss together, whatever its punctuation and order", () => {
    const glosses = ["咬", "啃、咬。", "咬。", "咬，啃"];
    expect(byMeaning([0, 1, 2, 3], (ci) => glosses[ci]!)).toEqual([[0, 2], [1, 3]]);
  });
});

describe("wordsDiffer", () => {
  it("asks whether a dialect says one meaning with another word", () => {
    expect(wordsDiffer([[entry(0, "咬"), entry(0, "囓")], [entry(0, "喫", "咬")]])).toBe(true);
    // 額頭 in two lists, the same in both; a dialect in one of them only
    expect(wordsDiffer([[entry(0, "額頭"), entry(1, "額頭")], [entry(0, "額頭", "額")]])).toBe(false);
    expect(wordsDiffer([[entry(0, "咬"), entry(0, "囓")]])).toBe(false);
  });
});
