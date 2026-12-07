import { describe, expect, it } from "vitest";
import { contains, dialectsOfBits, matchRanges, normalizeQuery, searchExamples } from "../site/example-search.ts";
import type { SiteExample } from "../src/site-data.ts";

describe("matchRanges", () => {
  it("finds every occurrence", () => {
    expect(matchRanges("食飯愛食飽", "食")).toEqual([
      [0, 1],
      [3, 4],
    ]);
    expect(matchRanges("食飯", "水")).toEqual([]);
  });

  it("finds a pattern's parts in order, one to twelve hanzi between", () => {
    expect(matchRanges("若妹緊大緊靚。", "緊…緊")).toEqual([
      [2, 3],
      [4, 5],
    ]);
    // Nothing between, or a clause between: not the pattern.
    expect(contains("遽遽（遽遽／緊緊）走", "緊…緊")).toBe(false);
    expect(contains("到就緊逐，緊張麼个", "緊…緊")).toBe(false);
    expect(contains(`緊${"大".repeat(13)}緊`, "緊…緊")).toBe(false);
    // A later start can still make it.
    expect(matchRanges("緊，緊食緊肥", "緊…緊")).toEqual([
      [2, 3],
      [4, 5],
    ]);
  });

  it("counts UTF-16 offsets past astral hanzi", () => {
    expect(matchRanges("𠊎食飯", "食")).toEqual([[2, 3]]);
  });
});

describe("normalizeQuery", () => {
  it("takes ... and ⋯ for …, and drops it at the ends", () => {
    expect(normalizeQuery(" 緊...緊... ")).toBe("緊…緊");
    expect(normalizeQuery("…兜")).toBe("兜");
    expect(normalizeQuery("越⋯越")).toBe("越…越");
  });
});

describe("searchExamples", () => {
  const examples: SiteExample[] = [
    [0, 0b00001, "略略仔發燒。", "有點發燒。"],
    [1, 0b00010, "佢發燒了。", "他發燒了。"],
    [2, 0b00001, "佢著病。", "他發燒了。"],
    [3, 0b10000, "食飯。", ""],
  ];
  const levelOf = (ci: number) => [2, 0, 0, 1][ci]!;
  const search = (q: string, levels: number[] = [], dialects: number[] = []) =>
    searchExamples(examples, q, { levelOf, levels: new Set(levels), dialects: new Set(dialects) }).map((h) => h.example[0]);

  it("lists those with the query in the text first, by level, then those with it only in the translation", () => {
    expect(search("發燒")).toEqual([1, 0, 2]);
  });

  it("filters by level and dialect", () => {
    expect(search("發燒", [2])).toEqual([0]);
    expect(search("發燒", [], [0])).toEqual([0, 2]);
    expect(search("食", [], [4])).toEqual([3]);
    expect(search("食", [], [0, 1])).toEqual([]);
  });

  it("marks where the query is", () => {
    const [hit] = searchExamples(examples, "發燒", { levelOf, levels: new Set([2]), dialects: new Set() });
    expect(hit!.inText).toEqual([[3, 5]]);
    expect(hit!.inTranslation).toEqual([[2, 4]]);
  });

  it("finds nothing for an empty query", () => {
    expect(search("  ")).toEqual([]);
  });
});

describe("dialectsOfBits", () => {
  it("lists the dialect indices", () => {
    expect(dialectsOfBits(0b10101)).toEqual([0, 2, 4]);
  });
});

describe("a query with earlier hanzi", () => {
  const examples = [
    [0, 1, "頓著桌角。", "撞到桌角。"],
    [1, 1, "頓着頭那。", "著急"],
    [2, 1, "食飯。", "頓著"],
  ] as SiteExample[];
  const f = { levelOf: () => 0, levels: new Set<number>(), dialects: new Set<number>() };

  it("finds the text as written now too, not the translation", () => {
    expect(searchExamples(examples, "頓着", f, ["頓著"]).map((h) => [h.example[0], h.inText])).toEqual([
      [0, [[0, 2]]],
      [1, [[0, 2]]],
    ]);
    expect(searchExamples(examples, "頓着", f).map((h) => h.example[0])).toEqual([1]);
  });
});
