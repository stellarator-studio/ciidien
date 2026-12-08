import { beforeAll, expect, test, vi } from "vitest";
import { loadIndex, readingPlaces, wordsById } from "../site/data.ts";
import { VARIETIES } from "../src/model.ts";
import { packIndex } from "../src/pack-index.ts";
import type { IndexWord, SiteIndex } from "../src/site-data.ts";

const words: IndexWord[] = [
  // 115 高級 5-15: 饒平 漕大雨【漕大雨／倒大雨】
  [1, "倒大雨", 0, [[0, "doˋ tai iˋ"], [3, "do^ tai vu^"]], [], [0]],
  [2, "漕大雨", 0, [[3, "coˊ taiˊ vuˋ"], [3, "co tai vu^"]], [], [3]],
  // only a variety's in its own concept, the dialect's headword in one merged in
  [3, "輪", 1, [[4, "linˇ"], [3, "linˇ"]], [], [4], [], [], [[2, [3, 4], [], [[3, "linˇ"], [4, "linˇ"]]]]],
  // the same, but the dialect's headword is read otherwise
  [6, "破病", 1, [[3, "po^ piang"], [3, "poˋ piangˊ"]], [], [], [], [], [[2, [3], [], [[3, "poˋ piangˊ"]]]]],
  [4, "甲", 1, [[3, "gab"]], [], []],
  [5, "乙", 1, [[3, "iedˋ"]], [], []],
];

beforeAll(async () => {
  vi.stubGlobal("__APP_BUILD__", "test");
  const index = {
    dialects: [],
    concepts: [],
    words,
    oldHanzi: [],
    dialectOldHanzi: [],
    exampleHanzi: "",
    hanziNotes: [],
    mentionGlosses: [],
    varieties: { 3: VARIETIES.raoping },
    varietyRows: [[0, 3, 2, 2, "co tai vu^", 0], [0, 3, 4, 1, "do^ tai vu^", 1], [1, 3, 4, 3, "linˇ", 1], [1, 3, 6, 4, "gab", 1], [1, 3, 2, 6, "po^ piang", 1]],
    synonymRows: [[1, 3, 1, 5, "iedˋ"], [1, 3, 2, 5, "iedˋ"]],
  };
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify(packIndex(index as unknown as SiteIndex))));
  await loadIndex();
  vi.unstubAllGlobals();
});

const placesOf = (id: number, d: number, p: string) => readingPlaces(wordsById.get(id)!, d, p);

test("a reading only local varieties have is theirs", () => {
  expect(placesOf(1, 3, "do^ tai vu^")).toBe("平鎮");
  expect(placesOf(4, 3, "gab")).toBe("卓蘭、平鎮");
  expect(placesOf(6, 3, "po^ piang")).toBe("卓蘭");
});

test("a reading of the dialect's own list is the base's", () => {
  expect(placesOf(1, 0, "doˋ tai iˋ")).toBe("");
  expect(placesOf(2, 3, "coˊ taiˊ vuˋ")).toBe("");
  expect(placesOf(3, 3, "linˇ")).toBe("");
  expect(placesOf(5, 3, "iedˋ")).toBe("");
});
