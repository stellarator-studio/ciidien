import { describe, expect, it } from "vitest";
import { noteKind, readingLabels, readingNote } from "../src/entry-notes.ts";

describe("readingNote", () => {
  it("reads 本讀 and 口語, of the wording or of a hanzi", () => {
    expect(readingNote("本讀oiˋ，口語oi+")).toEqual({ readings: [["本讀", "oiˋ"], ["口語", "oi+"]] });
    expect(readingNote("本讀aˇ zi^；口語aˇ zeˋ")).toEqual({ readings: [["本讀", "aˇ zi^"], ["口語", "aˇ zeˋ"]] });
    expect(readingNote("「靴」本讀hio+，口語hioˊ")).toEqual({ hanzi: "靴", readings: [["本讀", "hio+"], ["口語", "hioˊ"]] });
  });
  it("reads other readings", () => {
    expect(readingNote("gi+ kiau^亦可")).toEqual({ readings: [["又讀", "gi+ kiau^"]] });
    expect(readingNote("「假」亦可讀為「gaˇ」")).toEqual({ hanzi: "假", readings: [["又讀", "gaˇ"]] });
  });
  it("leaves the rest", () => {
    expect(readingNote("完成式，有限定用法")).toBeUndefined();
    expect(readingNote("星期(sen+ kiˇ)也有人使用，但在口語中常用「…禮拜」")).toBeUndefined();
  });
});

describe("noteKind", () => {
  it("tells hanzi, readings and use apart", () => {
    expect(noteKind("「豚」，暫用字", ["飯豚"])).toBe("hanzi");
    expect(noteKind("本讀kiˋ，口語ki+", ["去"])).toBe("reading");
    expect(noteKind("原為「以後再來敘一敘」，今已成與朋友或客人分手時之道別應酬語", ["正來尞"])).toBe("use");
  });
});

describe("readingLabels", () => {
  const labels = (note: string, hanzi: string, alts: string[]) => readingLabels(readingNote(note)!, hanzi, alts);
  it("labels the alternatives shown", () => {
    expect(labels("本讀oiˋ，口語oi+", "愛", ["oi+", "oiˋ"])).toEqual({ labels: ["口語", "本讀"], extra: [] });
    expect(labels("本讀aˇ zi^；口語aˇ zeˋ", "阿姊", ["aˇ zi^", "aˇ zeˋ"])).toEqual({ labels: ["本讀", "口語"], extra: [] });
  });
  it("gives the reading the 標音 lacks", () => {
    expect(labels("本讀bau+，口語bauˊ", "包", ["bauˊ"])).toEqual({ labels: ["口語"], extra: [["本讀", "bau+"]] });
    expect(labels("本讀rhinˇ，口語rhimˇ", "原因", ["ngienˋ rhinˇ"])).toEqual({ labels: ["本讀"], extra: [["口語", "ngienˋ rhimˇ"]] });
    expect(labels("「靴」本讀hio+，口語hioˊ", "皮靴", ["piˇ hioˊ"])).toEqual({ labels: ["口語"], extra: [["本讀", "piˇ hio+"]] });
    expect(labels("「假」亦可讀為「gaˇ」", "寒假", ["hon gaˊ"])).toEqual({ labels: [""], extra: [["又讀", "hon gaˇ"]] });
    expect(labels("gi+ kiau^亦可", "技巧", ["gi+ kau^"])).toEqual({ labels: [""], extra: [["又讀", "gi+ kiau^"]] });
  });
  it("says nothing of a wording without the hanzi", () => {
    expect(labels("「靴」本讀hio+，口語hioˊ", "皮鞋", ["piˇ heˇ"])).toBeUndefined();
  });
});
