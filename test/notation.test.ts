import { describe, expect, it } from "vitest";
import { normalizePinyin, parseForms, pinyinGroup, splitPinyinParts, toneless } from "../src/notation.ts";

describe("parseForms — examples from 〈編輯說明〉九、標示體例", () => {
  it("（） synonym", () => {
    expect(parseForms("sixian", "屙糟（垃圾）", "oˊ zoˊ (laˋ sabˋ)")).toEqual({
      forms: [
        { hanzi: "屙糟", pinyin: "oˊ zoˊ" },
        { hanzi: "垃圾", pinyin: "laˋ sabˋ", synonym: true },
      ],
      issues: [],
    });
  });

  it("【】 南四縣", () => {
    expect(parseForms("sixian", "電球仔【鴨胲仔】", "tien kiuˇ eˋ【abˋ goiˊ eˋ】").forms).toEqual([
      { hanzi: "電球仔", pinyin: "tien kiuˇ eˋ" },
      { hanzi: "鴨胲仔", pinyin: "abˋ goiˊ eˋ", variety: "南四縣" },
    ]);
  });

  it("【（）】 美濃 inside the 南四縣 bracket", () => {
    expect(parseForms("sixian", "寄雨【庰雨（救雨）】", "gi iˋ【biang iˋ (giu iˋ)】").forms).toEqual([
      { hanzi: "寄雨", pinyin: "gi iˋ" },
      { hanzi: "庰雨", pinyin: "biang iˋ", variety: "南四縣" },
      { hanzi: "救雨", pinyin: "giu iˋ", variety: "美濃" },
    ]);
  });

  it("【A／B】 饒平 卓蘭／桃園", () => {
    expect(parseForms("raoping", "妹仔【妹子／妹仔】", "moiˋ erˋ【moiˆ ziiˆ/  moiˆ eˆ】").forms).toEqual([
      { hanzi: "妹仔", pinyin: "moiˋ erˋ" },
      { hanzi: "妹子", pinyin: "moi^ zii^", variety: "卓蘭" },
      { hanzi: "妹仔", pinyin: "moi^ e^", variety: "桃園" },
    ]);
  });

  it("/ per-syllable alternative readings stay in the romanisation", () => {
    expect(parseForms("sixian", "自家", "qi/cii/qidˋ gaˊ")).toEqual({ forms: [{ hanzi: "自家", pinyin: "qi/cii/qidˋ gaˊ" }], issues: [] });
  });
});

describe("parseForms — patterns found in the 115 data", () => {
  it("南四縣 pronunciation only", () => {
    expect(parseForms("sixian", "醫院", "iˊ ien【iˊ ian】").forms).toEqual([
      { hanzi: "醫院", pinyin: "iˊ ien" },
      { hanzi: "醫院", pinyin: "iˊ ian", variety: "南四縣" },
    ]);
  });

  it("饒平 attached single-syllable parentheses are alternative readings", () => {
    expect(parseForms("raoping", "食物", "shed(shid) vud【sed vud/siid(sed) vud】").forms).toEqual([
      { hanzi: "食物", pinyin: "shed/shid vud" },
      { hanzi: "食物", pinyin: "sed vud", variety: "卓蘭" },
      { hanzi: "食物", pinyin: "siid/sed vud", variety: "桃園" },
    ]);
  });

  it("饒平 synonym and alternative readings together, nested", () => {
    const { forms, issues } = parseForms("raoping", "落去（入去）", "log kiuˋ(ngib kiuˋ)【log ki^(ngib ki^)/log hiu^(hi^)(ngib hiu^(hi^))】");
    expect(issues).toEqual([]);
    expect(forms).toEqual([
      { hanzi: "落去", pinyin: "log kiuˋ" },
      { hanzi: "入去", pinyin: "ngib kiuˋ", synonym: true },
      { hanzi: "落去", pinyin: "log ki^", variety: "卓蘭" },
      { hanzi: "入去", pinyin: "ngib ki^", synonym: true, variety: "卓蘭" },
      { hanzi: "落去", pinyin: "log hiu^/hi^", variety: "桃園" },
      { hanzi: "入去", pinyin: "ngib hiu^/hi^", synonym: true, variety: "桃園" },
    ]);
  });

  it("several synonyms separated by 、", () => {
    expect(parseForms("sixian", "落院（戴院、歇院）", "log rhan (dai rhan、hiedˋ rhan)").forms.map((f) => f.hanzi)).toEqual(["落院", "戴院", "歇院"]);
  });

  it("whole-form alternatives joined by / pass the syllable check", () => {
    expect(parseForms("raoping", "老實", "lo^ sid/lo^ siid").issues).toEqual([]);
  });

  it("numeric synonyms are not forms", () => {
    expect(parseForms("hailu", "一（1）", "rhid").forms).toEqual([{ hanzi: "一", pinyin: "rhid" }]);
  });

  it("reports a syllable mismatch", () => {
    expect(parseForms("raoping", "煙腸", "rhienˇ").issues).toEqual(["syllable count: 煙腸(2) ≠ rhienˇ(1)"]);
  });
});

describe("helpers", () => {
  it("normalizePinyin keeps attachment of ( and unifies marks", () => {
    expect(normalizePinyin("shed(shid) vud【 a ˆ / b 】")).toBe("shed(shid) vud【a ^/b】");
  });

  it("pinyinGroup converts attached readings only as needed", () => {
    expect(pinyinGroup("shugˋ mi(meˇ)(aˇ zim)", 1)).toEqual({ head: "shugˋ mi/meˇ", synonyms: ["aˇ zim"], trailing: "" });
  });

  it("splitPinyinParts chooses the / that matches syllable counts", () => {
    expect(splitPinyinParts("bangˇ men^/bangˇ mien^", [2, 2])).toEqual(["bangˇ men^", "bangˇ mien^"]);
    expect(splitPinyinParts("ngiaˇ/kiangˇ zeuˋ", [2, 2])).toBeUndefined();
  });

  it("toneless", () => {
    expect(toneless("Shed/shid vudˋ con+ moi^")).toBe("shed/shid vud con moi");
  });
});
