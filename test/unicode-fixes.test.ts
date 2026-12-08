import { describe, expect, it } from "vitest";
import type { Erratum } from "../src/errata.ts";
import type { Entry } from "../src/model.ts";
import { correctedInSource, lookalikesCorrected, lookalikesIn, unicodeFixes } from "../src/unicode-fixes.ts";

const fix = (kind: Erratum["kind"], dialect: Erratum["dialect"], code: string, from: string, to: string, more: Partial<Erratum & { id: number }> = {}) => ({
  kind, dialect, level: 3 as const, code, headword: `詞${code}`, field: "headword", from, to, reason: "", id: 0, ...more,
});

describe("unicodeFixes", () => {
  it("lists an entry once for its dialects and cells, with the characters of all of them, by edition", () => {
    const [row] = unicodeFixes([
      [107, [fix("pua", "hailu", "1-1", "U+E700", "𫣆"), fix("pua", "sixian", "1-1", "U+E700", "𫣆", { field: "examples", id: 7, count: 2 }), fix("pua", "sixian", "1-2", "U+E700", "𫣆")]],
      [108, [fix("pua", "sixian", "1-1", "U+E700", "𫣆")]],
    ]);
    expect(row).toEqual([0, "U+E700", "𫣆", "", [
      [107, [[7, "詞1-1", 3, "1-1", ["headword", "examples"], [0, 1], 3], [0, "詞1-2", 3, "1-2", ["headword"], [0], 1]], []],
      [108, [[0, "詞1-1", 3, "1-1", ["headword"], [0], 1]], []],
    ]]);
  });

  it("has the entries the source put right apart from this site's, in the same edition too", () => {
    const [row] = unicodeFixes([
      [107, [fix("pua", "sixian", "1-1", "U+E700", "𫣆"), fix("pua", "sixian", "1-2", "U+E700", "𫣆")]],
      [108, [fix("pua", "sixian", "1-1", "U+E700", "𫣆")], [fix("pua", "sixian", "1-2", "U+E700", "𫣆")]],
    ]);
    expect(row![4][1]).toEqual([108, [[0, "詞1-1", 3, "1-1", ["headword"], [0], 1]], [[0, "詞1-2", 3, "1-2", ["headword"], [0], 1]]]);
  });

  it("has 造字 first, those of one hanzi together, the deleted after them, then compatibility ideographs", () => {
    const rows = unicodeFixes([
      [107, [
        fix("cell", "sixian", "1-9", "甲", "乙"),
        fix("compat", "sixian", "1-1", "U+F92D", "來"),
        fix("pua", "sixian", "1-1", "U+E9E0", ""), fix("pua", "sixian", "1-2", "U+E9E0", ""), fix("pua", "sixian", "1-3", "U+E9E0", ""),
        fix("pua", "sixian", "1-1", "U+E403", "㓾"), fix("pua", "sixian", "1-2", "U+E403", "㓾"),
        fix("pua", "sixian", "1-1", "U+E000", "𫣆"),
        fix("pua", "sixian", "1-1", "U+E700", "𫣆"), fix("pua", "sixian", "1-2", "U+E700", "𫣆"),
      ]],
    ]);
    expect(rows.map((r) => r[1])).toEqual(["U+E700", "U+E000", "U+E403", "U+E9E0", "U+F92D"]);
  });
});

describe("correctedInSource", () => {
  const entry = (headword: string, text = "") => ({ raw: { headword, pinyin: "" }, gloss: "", examples: text ? [{ text, translation: "" }] : [], note: "" }) as unknown as Entry;
  const pua = fix("pua", "sixian", "1-1", "U+E700", "𫣆");
  const at = (field: string) => ({ ...pua, field });

  it("is so when the later files have the hanzi themselves", () => {
    expect(correctedInSource(pua, entry("𫣆兜"), entry("𫣆兜"), [])).toBe(true);
    expect(correctedInSource(at("examples"), entry("兜", "𫣆兜"), entry("兜", "𫣆等"), [])).toBe(true);
    // replaced in the example only
    expect(correctedInSource(pua, entry("𫣆兜"), entry("𫣆兜"), [at("examples")])).toBe(true);
    // replaced in the translation only
    expect(correctedInSource(at("examples"), entry("兜", "𫣆兜"), entry("兜", "𫣆兜"), [at("translations")])).toBe(true);
  });

  it("is not when this site put it there, by any character or a correction, or it is gone", () => {
    expect(correctedInSource(pua, entry("𫣆兜"), entry("𫣆兜"), [{ ...pua, from: "U+E000" }])).toBe(false);
    expect(correctedInSource(pua, entry("𫣆兜"), entry("𫣆兜"), [fix("cell", "sixian", "1-1", "兜", "𫣆兜")])).toBe(false);
    expect(correctedInSource(pua, entry("𫣆兜"), entry("恩兜"), [])).toBe(false);
  });

  it("of a deleted character: the same text, without it", () => {
    const gone = { ...pua, from: "U+E9E0", to: "" };
    expect(correctedInSource(gone, entry("惡嫲"), entry("惡嫲"), [])).toBe(true);
    expect(correctedInSource(gone, entry("惡嫲"), entry("惡嫲"), [gone])).toBe(false);
    expect(correctedInSource(gone, entry("惡嫲"), entry("惡婦"), [])).toBe(false);
  });
});

describe("lookalikes", () => {
  const entry = (headword: string, text = "") =>
    ({ dialect: "dabu", level: 3, code: "11-34", raw: { headword, pinyin: "" }, gloss: "", examples: text ? [{ text, translation: "" }] : [], note: "" }) as unknown as Entry;
  const counts = (xs: ReturnType<typeof lookalikesIn>) => xs.map((x) => [x.field, x.from, x.to, x.count]);

  it("are counted as the source has them, without a correction's", () => {
    expect(counts(lookalikesIn(entry("屎朏凸凸（屎朏露露）", "屎胐、屎朏")))).toEqual([["headword", "U+670F", "胐", 2], ["examples", "U+670F", "胐", 1]]);
    const cell = fix("cell", "dabu", "11-34", "坐到（都）屎朏生根", "坐到屎朏生根（坐都屎朏生根）");
    expect(counts(lookalikesIn(entry("坐到屎朏生根（坐都屎朏生根）"), [cell]))).toEqual([["headword", "U+670F", "胐", 1]]);
  });

  it("注音符號 this site put right are counted as the source has them", () => {
    const cell = fix("cell", "dabu", "11-34", "ㄤ聲ㄤ聲", "尢聲尢聲");
    const here = entry("尢聲尢聲");
    expect(lookalikesIn(here, [cell]).map((x) => [x.kind, x.from, x.to, x.count])).toEqual([["bopomofo", "U+3124", "尢", 2]]);
    expect(counts(lookalikesCorrected(here, here, [cell]))).toEqual([["headword", "U+3124", "尢", 2]]);
    expect(lookalikesCorrected(here, here, [cell], [cell])).toEqual([]);
  });

  it("are put right one by one; not when the text is gone", () => {
    expect(counts(lookalikesCorrected(entry("屎朏", "屎朏、屎朏"), entry("屎胐", "屎朏、屎胐")))).toEqual([["headword", "U+670F", "胐", 1], ["examples", "U+670F", "胐", 1]]);
    expect(lookalikesCorrected(entry("屎胐", "屎朏"), entry("屎胐", "尾"))).toEqual([]);
  });
});
