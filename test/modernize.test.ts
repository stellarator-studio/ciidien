import { describe, expect, it } from "vitest";
import { analyze, makeLexicon, type LexWord } from "../site/analyze.ts";
import { oldWritings, rewritten } from "../site/modernize.ts";
import { oldHanziTable } from "../site/old-hanzi.ts";
import type { IndexWord, OldHanzi } from "../src/site-data.ts";

const HANZI = ["", "寒著", "鼻", "睡著", "看著", "汩汩滾", "淈汶", "藥房", "越…越…", "好", "血", "流", "安腦", "阿腦"];
const words = HANZI.map((h, id) => [id, h, 0, [], [], []] as unknown as IndexWord).slice(1);
const oldHanzi: OldHanzi[] = [[1, "寒着"], [2, "濞"], [3, "睡着"], [4, "看着"], [5, "唂唂滾"], [6, "唂汶"], [7, "藥坊"], [8, "愈…愈…"], [12, "安𧩣"], [13, "安𧩣"]].map(([id, h]) => [id, h, [0], [112]] as OldHanzi);
const table = oldHanziTable({ words, oldHanzi, extraWords: [] });
const lex = makeLexicon([
  ...words.map((w): LexWord => ({ id: w[0], hanzi: w[1], level: 0 })),
  ...oldHanzi.map(([id, hanzi]): LexWord => ({ id, hanzi, level: 0, old: true })),
]);
const find = (text: string) => oldWritings(analyze(text, lex), table, (id) => HANZI[id]);
const now = (text: string) => rewritten(text, find(text).map((o) => ({ at: o.at, now: o.now[0]! })));

describe("oldWritings", () => {
  it("finds the words written as before, each once with its places", () => {
    expect(find("寒着，流濞血，寒着")).toEqual([
      { text: "寒着", now: ["寒著"], at: [[0, 2], [7, 9]] },
      { text: "濞", now: ["鼻"], at: [[4, 5]] },
    ]);
    expect(now("寒着，流濞血，寒着")).toBe("寒著，流鼻血，寒著");
  });

  it("takes a hanzi in no word as what several words have now, not as what one has", () => {
    expect(now("好着")).toBe("好著");
    expect(find("坊")).toEqual([]);
    expect(now("藥坊")).toBe("藥房");
  });

  it("leaves a hanzi the latest examples write, unless a word had it", () => {
    const t = { ...table, inExamples: new Set(["着"]) };
    const olds = (text: string) => oldWritings(analyze(text, lex), t, (id) => HANZI[id]).map((o) => o.text);
    expect(olds("好着")).toEqual([]);
    expect(olds("寒着")).toEqual(["寒着"]);
  });

  it("leaves 款款 where it is another word", () => {
    const l = makeLexicon([{ id: 1, hanzi: "包袱", level: 0 }, { id: 2, hanzi: "款款", level: 0, old: true }]);
    const olds = (text: string) => oldWritings(analyze(text, l), table, () => "寬寬").map((o) => o.text);
    expect(olds("款款來")).toEqual(["款款"]);
    expect(olds("包袱款款")).toEqual([]);
  });

  it("writes each part of a pattern", () => {
    expect(now("愈好愈流")).toBe("越好越流");
  });

  it("gives every present writing of one that several words had", () => {
    expect(find("安𧩣")).toEqual([{ text: "安𧩣", now: ["安腦", "阿腦"], at: [[0, 3]] }]);
  });

  it("leaves what is written as now", () => {
    expect(find("寒著，流鼻血")).toEqual([]);
  });

  it("keeps the places right beyond the BMP", () => {
    expect(now("𠊎寒着𠊎濞")).toBe("𠊎寒著𠊎鼻");
  });
});
