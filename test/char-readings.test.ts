import { describe, expect, it } from "vitest";
import { charReadings, readingsKey, splitForm } from "../src/char-readings.ts";
import type { Entry, Form } from "../src/model.ts";

describe("splitForm", () => {
  it("gives each hanzi the syllable at its place, alternatives each once", () => {
    expect(splitForm({ hanzi: "發燒", pinyin: "fadˋ shauˇ" })).toEqual({ ok: true, chars: ["發", "燒"], readings: [["fadˋ"], ["shauˇ"]] });
    expect(splitForm({ hanzi: "醫院", pinyin: "rhiˇ vienˊ/vienˋ" })).toEqual({ ok: true, chars: ["醫", "院"], readings: [["rhiˇ"], ["vienˊ", "vienˋ"]] });
    // whole-form alternatives
    expect(splitForm({ hanzi: "牙牙綻", pinyin: "ngaˇ ngaˇ can/ngaˋ ngaˋ can" })).toMatchObject({ readings: [["ngaˇ", "ngaˋ"], ["ngaˇ", "ngaˋ"], ["can"]] });
  });

  it("leaves out the punctuation of patterns and sayings, ㄤ is a hanzi", () => {
    expect(splitForm({ hanzi: "緊…緊…", pinyin: "ginˋ... ginˋ..." })).toMatchObject({ ok: true, chars: ["緊", "緊"], readings: [["ginˋ"], ["ginˋ"]] });
    expect(splitForm({ hanzi: "一還一，二還二", pinyin: "idˋ vanˇ idˋ，ngi vanˇ ngi" })).toMatchObject({ ok: true, readings: [["idˋ"], ["vanˇ"], ["idˋ"], ["ngi"], ["vanˇ"], ["ngi"]] });
    expect(splitForm({ hanzi: "ㄤ鼻", pinyin: "ang pi" })).toMatchObject({ ok: true, chars: ["ㄤ", "鼻"] });
  });

  it("does not split a contraction or a character that is not a hanzi", () => {
    expect(splitForm({ hanzi: "幾下", pinyin: "giaˊ" })).toEqual({ ok: false, reason: "syllables", detail: "2 hanzi, 1 syllables" });
    expect(splitForm({ hanzi: "手ㄚ", pinyin: "shiu^ a+" })).toEqual({ ok: false, reason: "not hanzi", detail: "ㄚ" });
  });

  it("splits a word by its other readings when one is a contraction", () => {
    expect(splitForm({ hanzi: "無愛", pinyin: "moˇ oiˋ / moiˊ" })).toEqual({ ok: true, chars: ["無", "愛"], readings: [["moˇ"], ["oiˋ"]] });
  });
});

describe("charReadings", () => {
  const entry = (forms: Form[]): Entry => ({
    year: 115,
    dialect: "raoping",
    level: 0,
    code: "1-1",
    category: "",
    pos: [],
    forms,
    gloss: "",
    examples: [],
    note: "",
    raw: { headword: "", pinyin: "" },
  });

  it("keeps readings per variety, a form of two varieties in both", () => {
    const { readings, skipped } = charReadings([
      entry([
        { hanzi: "發燒", pinyin: "fadˋ shauˇ" },
        { hanzi: "發燒", pinyin: "fadˋ sauˇ", variety: "卓蘭、平鎮" },
        { hanzi: "幾下", pinyin: "giaˊ" },
      ]),
    ]);
    const shown = (v: string) => [...readings.get(readingsKey("raoping", v))!.get("燒")!.keys()];
    expect(shown("")).toEqual(["shauˇ"]);
    expect(shown("卓蘭")).toEqual(["sauˇ"]);
    expect(shown("平鎮")).toEqual(["sauˇ"]);
    expect(skipped.map((s) => s.form.hanzi)).toEqual(["幾下"]);
  });
});
