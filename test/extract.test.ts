import { describe, expect, it } from "vitest";
import { extractSheet, headerField, inlineExamples, pairExamples, sheetLevel, splitGlossExamples } from "../src/extract.ts";

describe("headers", () => {
  it("maps the header variants seen across years", () => {
    expect(headerField("編碼")).toBe("code");
    expect(headerField("四縣腔客語詞彙")).toBe("headword");
    expect(headerField("饒平腔客語音標")).toBe("pinyin");
    expect(headerField("四縣華語詞義/例句")).toBe("glossExamples");
    expect(headerField("詔安腔華語詞義／客語舉例")).toBe("glossExamples");
    expect(headerField("大埔華語詞義")).toBe("gloss");
    expect(headerField("舉例華譯")).toBe("translations");
    expect(headerField("錄音／剪輯情形")).toBeUndefined();
  });

  it("levels from sheet names", () => {
    expect(sheetLevel("中高級-四縣")).toBe(3);
    expect(sheetLevel("基礎級-海陸")).toBe(0);
    expect(sheetLevel(" 初級-海陸")).toBe(1);
    expect(sheetLevel("高級-饒平")).toBe(4);
  });
});

describe("gloss and examples", () => {
  it("splits 中高級/高級 combined cells", () => {
    expect(splitGlossExamples("手部折到、扭傷。\n例如：𠊎打籃球該下手拗著。")).toEqual({ gloss: "手部折到、扭傷。", examples: "𠊎打籃球該下手拗著。" });
  });

  it("finds inline quoted examples", () => {
    expect(inlineExamples("形容潔白的樣子。例如「天頂个雲白雪雪仔」、「油桐花白雪雪仔」。")).toEqual(["天頂个雲白雪雪仔", "油桐花白雪雪仔"]);
    expect(inlineExamples("一直在發抖。例「疾到直直掣」、「驚到直直顫」。")).toEqual(["疾到直直掣", "驚到直直顫"]);
  });

  it("pairs examples with translations and strips source tags", () => {
    const issues: string[] = [];
    expect(pairExamples("天年倒貶，朳仔打牛眼。（諺）\n例如：第二句", "天氣反常。\n第二譯", issues)).toEqual([
      { text: "天年倒貶，朳仔打牛眼。", translation: "天氣反常。", tag: "諺" },
      { text: "第二句", translation: "第二譯" },
    ]);
    expect(issues).toEqual([]);
  });
});

describe("extractSheet", () => {
  it("reads rows and skips placeholders", () => {
    const res = extractSheet(115, "x.ods", {
      name: "中高級-四縣",
      rows: [
        ["編號", "四縣客家語", "四縣客語標音", "四縣華語詞義/例句", "四縣翻譯", "備註", "詞性1", "詞性2", "分類"],
        ["1-2", "拗著", "auˋ doˋ ", "手部折到、扭傷。\n例如：𠊎打籃球該下手拗著。", "我打籃球時手扭傷。", "", "動詞", "", "1人體與醫療"],
        ["此級無此單元"],
      ],
    });
    expect(res.issues).toEqual([]);
    expect(res.entries).toEqual([
      {
        year: 115,
        dialect: "sixian",
        level: 3,
        code: "1-2",
        category: "1人體與醫療",
        pos: ["動詞"],
        forms: [{ hanzi: "拗著", pinyin: "auˋ doˋ" }],
        gloss: "手部折到、扭傷。",
        examples: [{ text: "𠊎打籃球該下手拗著。", translation: "我打籃球時手扭傷。" }],
        note: "",
        raw: { headword: "拗著", pinyin: "auˋ doˋ" },
      },
    ]);
  });
});
