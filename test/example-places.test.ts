import { describe, expect, it } from "vitest";
import { exampleParts, exampleSplits, placeText, refinePieces, replacedLength, type Lexicon } from "../src/example-places.ts";

const split = (text: string, d: "sixian" | "raoping", lex: Lexicon = {}) => {
  const parts = exampleParts(text, d, exampleSplits(text, d, lex));
  return Array.from({ length: d === "sixian" ? 2 : 3 }, (_, i) => placeText(parts, i));
};

describe("replacedLength", () => {
  it("as many as share the most hanzi, the length closest", () => {
    expect(replacedLength("發病仔", ["發病"])).toBe(3);
    expect(replacedLength("佢發病仔", ["發病"])).toBe(3);
    expect(replacedLength("寒著哩", ["凍著吔"])).toBe(3);
  });
  it("not back over a word of its own before the hanzi shared", () => {
    const isWord = (h: string) => ["佢", "你", "雪", "世", "世大人", "雪圓仔"].includes(h);
    expect(replacedLength("佢兩儕", ["兩個人"], { isWord })).toBe(2);
    expect(replacedLength("你哪下", ["哪下仔"], { isWord })).toBe(2);
    expect(replacedLength("世大人", ["大人儕"], { isWord })).toBe(3);
    expect(replacedLength("食雪圓仔", ["圓粄仔"], { isWord })).toBe(3);
    expect(replacedLength("發病仔", ["發病"], { isWord })).toBe(3);
  });
  it("set by hand, only before the same （）", () => {
    const fixed = (h: string, alts: string[]) => `${h}（${alts.join("／")}）` === "擎怙杖仔（怙等杖仔）";
    expect(replacedLength("歸半個月擎怙杖仔", ["怙等杖仔"], { fixed })).toBe(4);
    expect(replacedLength("愛擎怙杖仔", ["杖仔"], { fixed })).toBe(replacedLength("愛擎怙杖仔", ["杖仔"]));
  });
  it("what a place writes the same, or doubled", () => {
    expect(replacedLength("愛包奠儀", ["白包", "奠儀"])).toBe(2);
    expect(replacedLength("褲落下來", ["落來", "下來"])).toBe(3);
    expect(replacedLength("拜阿公媽", ["公媽", "阿公媽"])).toBe(3);
    expect(replacedLength("水淰淰", ["滿滿"])).toBe(2);
  });
  it("not past punctuation", () => {
    expect(replacedLength("好，當靚", ["蓋鬧"])).toBe(2);
    expect(replacedLength("，", ["蓋"])).toBe(0);
  });
  it("hanzi often swapped, a wording of the lists, a word", () => {
    const lex: Lexicon = { same: (a, b) => a === "當" && b === "蓋" };
    expect(replacedLength("天時當靚", ["蓋鬧"], lex)).toBe(2);
    expect(replacedLength("佢正轉", ["歸"], { isPair: (a, b) => a === "轉" && b === "歸" })).toBe(1);
    expect(replacedLength("主人吂", ["還無"], { isWord: (h) => h === "吂" })).toBe(1);
  });
});

describe("exampleSplits and exampleParts", () => {
  it("四縣: 苗栗, then 六堆、美濃", () => {
    expect(split("發病仔（發病）當艱苦（蓋辛苦）。", "sixian")).toEqual(["發病仔當艱苦。", "發病蓋辛苦。"]);
  });
  it("饒平: 新竹, 卓蘭, 平鎮; one wording for both", () => {
    expect(split("出席歪事愛包奠儀（白包／奠儀）。", "raoping")).toEqual(["出席歪事愛包奠儀。", "出席歪事愛包白包。", "出席歪事愛包奠儀。"]);
    expect(split("佢發病仔（發病）。", "raoping")).toEqual(["佢發病仔。", "佢發病。", "佢發病。"]);
  });
  it("a （） after punctuation is a note", () => {
    expect(exampleSplits("這無麼个啦！（謙虛）", "sixian")).toEqual([]);
    expect(exampleSplits("發病仔（發病）。（笑）", "sixian")).toEqual([3, 0]);
    expect(exampleParts("發病仔（發病）。（笑）", "sixian", [3, 0])).toEqual([["發病仔", "發病"], "。（笑）"]);
  });
  it("splits what a （） replaces into the words that differ", () => {
    const words = new Set(["透日仔", "屋仔", "裡背", "囥"]);
    const lex = { isWord: (h: string) => words.has(h), isPair: (a: string, b: string) => a === "囥" && b === "庰" };
    const text = "透日仔在屋肚囥等（透日在屋仔裡背庰等）。";
    const splits = exampleSplits(text, "sixian", lex);
    expect(splits).toEqual([[[3, 2], [1], [2, 4], [1, 1], [1]]]);
    expect(exampleParts(text, "sixian", splits)).toEqual([["透日仔", "透日"], "在", ["屋肚", "屋仔裡背"], ["囥", "庰"], "等。"]);
    // What only one has goes with the piece beside it, never alone.
    expect(refinePieces("拚兜仔", ["過拚啊"], { isWord: () => false })).toEqual([[1, 2], [2, 1]]);
  });
  it("only 四縣 and 饒平", () => {
    expect(exampleSplits("發病仔（發病）。", "hailu")).toEqual([]);
    expect(exampleParts("發病仔（發病）。", "hailu", [])).toEqual(["發病仔（發病）。"]);
  });
});
