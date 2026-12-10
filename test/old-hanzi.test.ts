import { describe, expect, it } from "vitest";
import { oldHanziTable, presentHanzi, rewriteQuery } from "../site/old-hanzi.ts";
import { Searcher, type Indexed } from "../site/search.ts";
import type { IndexWord, SiteIndex } from "../src/site-data.ts";

const word = (id: number, hanzi: string): IndexWord => [id, hanzi, 0, [[0, "a"]], [], [0]];
const words = ["鼻", "鼻水", "鼻流流", "藥房", "誠實", "成功", "達到", "看著", "鼻公"].map((h, i) => word(i + 1, h));
const table = oldHanziTable({
  words,
  oldHanzi: [
    // once another wording beside it: no hanzi changed
    [9, "鼻阿", [0], [109], 1],
    [1, "濞", [0], [112]],
    [2, "濞水", [0], [112]],
    [2, "濞水", [1], [115]],
    [3, "濞流流", [0], [112]],
    [4, "藥坊", [0], [112]],
    [5, "成實", [0], [112]],
    [7, "達着", [0], [112]],
    [8, "看着", [0], [112]],
  ],
  extraWords: [],
} as unknown as SiteIndex);

describe("oldHanziTable", () => {
  it("pairs the hanzi that changed, both ways, with their words and the latest year", () => {
    expect(table.now.get("濞")).toEqual([{ hanzi: "鼻", words: [1, 2, 3], year: 115 }]);
    expect(table.before.get("鼻")).toEqual([{ hanzi: "濞", words: [1, 2, 3], year: 115 }]);
    expect(table.now.get("着")!.map((x) => x.hanzi)).toEqual(["到", "著"]);
    expect(table.now.has("水")).toBe(false);
    expect(table.now.has("阿")).toBe(false);
  });
});

describe("presentHanzi", () => {
  it("leaves out what only a few of many words have", () => {
    const of = (hanzi: string, n: number) => ({ hanzi, words: Array.from({ length: n }, (_, i) => i), year: 112 });
    const t = { ...table, now: new Map([["着", [of("著", 94), of("到", 1)]], ["唂", [of("汩", 2), of("淈", 1)]]]) };
    expect(presentHanzi(t, "着").map((x) => x.hanzi)).toEqual(["著"]);
    expect(presentHanzi(t, "唂").map((x) => x.hanzi)).toEqual(["汩", "淈"]);
    expect(presentHanzi(t, "水")).toEqual([]);
  });
});

describe("rewriteQuery", () => {
  it("writes hanzi no longer used as now, each way there is", () => {
    expect(rewriteQuery(table, "流濞血")).toEqual(["流鼻血"]);
    expect(rewriteQuery(table, "聽着")).toEqual(["聽到", "聽著"]);
    expect(rewriteQuery(table, "鼻水")).toEqual([]);
    expect(rewriteQuery(table, "")).toEqual([]);
  });

  it("leaves hanzi still in use", () => expect(rewriteQuery(table, "成績")).toEqual([]));

  it("a hanzi alone only when several words changed", () => {
    expect(rewriteQuery(table, "濞")).toEqual(["鼻"]);
    expect(rewriteQuery(table, "坊")).toEqual([]);
    expect(rewriteQuery(table, "作坊")).toEqual(["作房"]);
  });
});

describe("searching with it", () => {
  const items = words.map((w): Indexed => ({ w, level: 0, levels: [0], dialects: [0], gloss: w[0] === 4 ? "鼻公" : "", glossParts: [], notes: "", pinyin: [], old: w[0] === 2 ? [[0, "濞水"]] : [] }));
  const find = (s: Searcher, q: string) => s.search(q, new Set(), new Set()).hits.map((h) => [h.word[1], h.rewritten]);

  it("adds what the query finds as written now, not by gloss, also as it is typed on", () => {
    const s = new Searcher(items, (q) => rewriteQuery(table, q));
    expect(find(s, "濞")).toEqual([["鼻水", undefined], ["鼻", "鼻"], ["鼻公", "鼻"], ["鼻流流", "鼻"]]);
    expect(find(s, "濞公")).toEqual([["鼻公", "鼻公"]]);
    expect(find(s, "鼻公").length).toBe(2);
  });
});
