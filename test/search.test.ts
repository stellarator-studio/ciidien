import { describe, expect, it } from "vitest";
import { buildIndex, readings, search, UNLEVELED } from "../site/search.ts";
import type { SiteIndex } from "../src/site-data.ts";

describe("search readings", () => {
  it("expands per-syllable and whole-form alternatives", () => {
    expect(readings("shed/shid vudˋ", 2)).toEqual([" shed vud ", " shid vud "]);
    expect(readings("lo^ sid/lo^ siid", 2)).toEqual([" lo sid ", " lo siid "]);
    expect(readings("nai eˋ / lai/nai eˊ", 2)).toEqual([" nai e ", " lai e ", " nai e "]);
  });
});

describe("level filter", () => {
  const index = {
    year: 115,
    built: "",
    dialects: [{ id: "sixian", name: "四縣" }],
    levels: ["基礎級", "初級"],
    categories: ["1人體"],
    chunkSize: 100,
    sources: [],
    concepts: [[1, "1-1", 0, "發燒"]],
    words: [
      [1, "發燒", 0, [[0, "fad seuˊ"]], [], [0]],
      [2, "發熱", 0, [[0, "fad ngiadˋ"]], [], []],
    ],
    aliases: [],
    varieties: {},
    varietyRows: [],
    errataYears: [],
  } as SiteIndex;
  const items = buildIndex(index);
  const found = (lv: number[]) => search(items, "發", new Set(lv), new Set()).hits.map((h) => h.word[1]);

  it("keeps words without a level only when UNLEVELED is selected", () => {
    expect(found([])).toEqual(["發燒", "發熱"]);
    expect(found([1])).toEqual(["發燒"]);
    expect(found([UNLEVELED])).toEqual(["發熱"]);
    expect(found([0, UNLEVELED])).toEqual(["發熱"]);
  });

  it("a local variety's headword has the concept's level", () => {
    const withVariety = { ...index, varietyRows: [[0, 0, 2, 2, "fad ngiad", 1]] } as SiteIndex;
    const hits = search(buildIndex(withVariety), "發", new Set([1]), new Set()).hits.map((h) => h.word[1]);
    expect(hits).toEqual(["發燒", "發熱"]);
  });
});
