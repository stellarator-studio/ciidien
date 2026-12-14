import { beforeAll, expect, test, vi } from "vitest";
import { loadIndex, wordsById } from "../site/data.ts";
import { wordFamily } from "../site/family.ts";
import { groupAt, groupHref, groupsFor, groupsOfWord, senseGroup } from "../site/groups.ts";
import { VARIETIES } from "../src/model.ts";
import { packIndex } from "../src/pack-index.ts";
import type { IndexWord, SiteIndex, WordGroupRow } from "../src/site-data.ts";

const words: IndexWord[] = [
  // two words written 鼻
  [1, "鼻", 0, [[0, "pi"]], [], [0]],
  [2, "鼻", 1, [[0, "pi"]], [], [0]],
  // 發燒, 作燒 in （） beside it
  [3, "發燒", 2, [[0, "fadˋ seuˊ"], [0, "zogˋ seuˊ"]], [[0, "作燒"]], [0]],
  [4, "作燒", 2, [[0, "zogˋ seuˊ"]], [], []],
  // 熱 of a meaning close to 發燒's; 燒 of one written once
  [5, "熱", 3, [[0, "ngiad"]], [], [0]],
  [6, "燒", 4, [[0, "seuˊ"]], [], [0]],
  // 燒燙 of another meaning, another wording of 發燒's too; 熱著 beside it there
  [7, "燒燙", 5, [[0, "seuˊ tong"]], [], [0], [], [2]],
  [8, "熱著", 5, [[0, "ngiad do"]], [], [0]],
  // 汗 of a meaning of its own, joined to none
  [9, "汗", 6, [[0, "hon"]], [], [0]],
];
const wordGroups: WordGroupRow[] = [[1, "發燒、發熱", [3, 5], "身體發熱"]];

beforeAll(async () => {
  vi.stubGlobal("__APP_BUILD__", "test");
  const concepts = Array.from({ length: 7 }, (_, i) => [0, `1-${i + 1}`, 0, `詞義${i}`]);
  const index = {
    dialects: [{ id: "sixian", name: "四縣" }],
    categories: ["1人體與醫療"],
    concepts,
    words,
    oldHanzi: [],
    dialectOldHanzi: [],
    exampleHanzi: "",
    hanziNotes: [],
    mentionGlosses: [],
    varieties: { 0: VARIETIES.sixian },
    varietyRows: [],
    synonymRows: [[2, 0, 1, 4, "zogˋ seuˊ"]],
    wordGroups,
  };
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify(packIndex(index as unknown as SiteIndex))));
  await loadIndex();
  vi.unstubAllGlobals();
});

const brief = (gs: ReturnType<typeof groupsOfWord>) => gs.map((g) => `${g.kind} ${g.name}: ${g.parts.map((p) => p.words.map((w) => w[1]).join("、")).join("｜")}`);

test("同形詞群: the words written the same, each its own meaning", () => {
  expect(brief(groupsOfWord(wordsById.get(1)!))).toEqual(["form 「鼻」: 鼻｜鼻"]);
  expect(groupHref(groupAt("form", "鼻")!)).toBe("/g/f/%E9%BC%BB");
  expect(groupAt("form", "燒")).toBeUndefined();
});

test("近義詞群 by the wordings: the meanings sharing a wording, each with its wordings, its main word first", () => {
  expect(brief([senseGroup(2)!])).toEqual(["sense 「發燒」等說法: 發燒、作燒、燒燙｜燒燙、熱著"]);
  expect(senseGroup(5)?.key).toBe("3");
  // by any of its words' IDs
  expect(groupAt("sense", "8")?.key).toBe("3");
  // written one way: none
  expect(senseGroup(6)).toBeUndefined();
});

test("a group judged by hand takes the place of its meanings' own groups", () => {
  expect(brief(groupsOfWord(wordsById.get(4)!))).toEqual(["near 發燒、發熱: 發燒、作燒、燒燙｜熱"]);
  expect(groupAt("near", "1")?.note).toBe("身體發熱");
});

test("the search finds the groups by name and by their words' hanzi", () => {
  expect(groupsFor("發燒、發熱").map((g) => g.kind)).toEqual(["near"]);
  expect(groupsFor("熱").map((g) => g.name)).toEqual(["發燒、發熱"]);
  expect(groupsFor("燒")).toEqual([]);
});

test("詞群圖: the kinds that are groups link to them", () => {
  const family = wordFamily(wordsById.get(3)!, [2], []);
  expect(family.map((g) => `${g.label} ${g.kin.map((k) => k.hanzi).join("、")} ${g.href ?? "-"}`)).toEqual([
    "同義說法 作燒、燒燙 /g/s/3",
    "近義詞 熱著 /g/s/3",
    "近義詞 熱 /g/n/1",
    "組成部分 燒 -",
  ]);
  // found by the hanzi alone: said so
  expect(family.map((g) => Boolean(g.tip))).toEqual([false, false, false, true]);
});
