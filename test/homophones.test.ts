import { beforeAll, expect, test, vi } from "vitest";
import { loadIndex, wordsById } from "../site/data.ts";
import { wordFamily } from "../site/family.ts";
import { groupHref, groupsFor, soundGroup } from "../site/groups.ts";
import { homophonesOf, loadHomophones, packHomophones, sameSyllables } from "../site/homophones.ts";
import { VARIETIES } from "../src/model.ts";
import { packIndex } from "../src/pack-index.ts";
import type { IndexWord, SiteIndex } from "../src/site-data.ts";

// One dialect, 四縣 (苗栗; 六堆; 美濃, which reads as 六堆 where it says nothing of its own).
const words: IndexWord[] = [
  [1, "天", 0, [[0, "tienˊ"]], [], [0]],
  [2, "田", 1, [[0, "tienˇ"]], [], [0]],
  // 苗栗 reads it as 天; 六堆 (and so 美濃) otherwise
  [3, "甜", 2, [[0, "tienˊ"], [0, "tiamˊ"]], [], [0]],
  // two words written 鼻, one 屁 read the same
  [4, "鼻", 3, [[0, "pi"]], [], [0]],
  [5, "鼻", 4, [[0, "pi"]], [], [0]],
  [6, "屁", 5, [[0, "pi"]], [], [0]],
  [7, "發燒", 6, [[0, "fadˋ seuˊ"], [0, "zogˋ seuˊ"]], [[0, "作燒"]], [0]],
  [8, "發", 7, [[0, "fadˋ"]], [], [0]],
  [9, "燒", 8, [[0, "seuˊ"]], [], [0]],
  [10, "發燒仔", 9, [[0, "fadˋ seuˊ eˋ"]], [], [0]],
  // in （） beside 發燒
  [11, "作燒", 6, [[0, "zogˋ seuˊ"]], [], []],
];

beforeAll(async () => {
  vi.stubGlobal("__APP_BUILD__", "test");
  const concepts = Array.from({ length: 10 }, (_, i) => [0, `1-${i + 1}`, 0, `詞義${i}`]);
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
    // 六堆's 甜
    varietyRows: [[2, 0, 2, 3, "tiamˊ", 0]],
    synonymRows: [[6, 0, 1, 11, "zogˋ seuˊ"]],
  };
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify(packIndex(index as unknown as SiteIndex))));
  await loadIndex();
  vi.unstubAllGlobals();
});

const brief = (id: number) =>
  homophonesOf(id, wordsById.get(id)![1]).map((h) => ({ places: h.places, reading: h.reading, same: h.same.map((r) => r.hanzi), tones: h.tones.map((r) => `${r.hanzi} ${r.reading}`) }));

test("read the same, or but for the tones, at each place as its list reads them", () => {
  expect(brief(1)).toEqual([
    { places: [0], reading: "tienˊ", same: ["甜"], tones: ["田 tienˇ"] },
    // 六堆 reads 甜 tiamˊ, and 美濃 as 六堆
    { places: [1, 2], reading: "tienˊ", same: [], tones: ["田 tienˇ"] },
  ]);
});

test("words written the same are not homophones of each other, and are there once", () => {
  expect(brief(6)).toEqual([{ places: [0, 1, 2], reading: "pi", same: ["鼻"], tones: [] }]);
  expect(brief(4)).toEqual([{ places: [0, 1, 2], reading: "pi", same: ["屁"], tones: [] }]);
});

test("a word in （） is read as the list has it", () => {
  expect(brief(7)).toEqual([]);
  expect(brief(11)).toEqual([]);
});

test("the syllables alike", () => {
  expect(sameSyllables("zonˋ munˇ", "zonˊ munˇ")).toEqual([1]);
  expect(sameSyllables("tienˇ", "tienˊ")).toEqual([]);
});

test("詞群圖: each kind of kin, the word itself left out", () => {
  const family = (id: number) => wordFamily(wordsById.get(id)!, [wordsById.get(id)![2]], []).map((g) => `${g.label} ${g.kin.map((k) => k.hanzi).join("、")}`);
  expect(family(7)).toEqual(["同義說法 作燒", "組成部分 發、燒", "含此詞 發燒仔"]);
  expect(family(4)).toEqual(["同形詞 鼻"]);
});

test("含此詞: only the words having it directly, said to be found by the hanzi", () => {
  const longer = (id: number) => wordFamily(wordsById.get(id)!, [wordsById.get(id)![2]], []).find((g) => g.label === "含此詞");
  // 發燒仔 has 發 through 發燒
  expect(longer(8)?.kin.map((k) => k.hanzi)).toEqual(["發燒"]);
  expect(longer(9)?.kin.map((k) => k.hanzi)).toEqual(["發燒", "作燒"]);
  expect(longer(8)?.tip).toContain("直接包含");
});

test("同音詞群: the words a dialect reads so, the readings alike but for the tones beside", async () => {
  vi.stubGlobal("__APP_BUILD__", "test");
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ words: packHomophones() })));
  const sounds = await loadHomophones();
  vi.unstubAllGlobals();
  // 鼻 twice (同形詞): once
  const pi = soundGroup(sounds, 0, "pi")!;
  expect(pi.parts.map((p) => p.words[0]![1])).toEqual(["鼻", "屁"]);
  expect(groupHref(pi)).toBe("/g/h/0/pi");
  expect(sounds.toneMates(0, "tienˊ")).toEqual(["tienˇ"]);
  // by the reading typed, tones or not
  expect(sounds.find("tien").map(([d, r]) => `${d} ${r}`).sort()).toEqual(["0 tienˇ", "0 tienˊ"]);
  expect(sounds.find("tienˇ")).toEqual([[0, "tienˇ"]]);
  expect(groupsFor("pi", sounds).map((g) => g.name)).toEqual(["四縣 pi"]);
  expect(groupsFor("屁", sounds).map((g) => g.kind)).toEqual(["sound"]);
});
