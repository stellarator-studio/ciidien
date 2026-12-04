import { describe, expect, it } from "vitest";
import { coveredBefore } from "../site/history.ts";
import { changedFields } from "../src/history.ts";
import type { Entry } from "../src/model.ts";
import type { Snapshot } from "../src/site-data.ts";

const entry = (headword: string, pinyin: string): Entry => ({
  year: 115,
  dialect: "sixian",
  level: 0,
  code: "2-8",
  category: "",
  pos: [],
  forms: [{ hanzi: headword.replace(/[（(].*$/, ""), pinyin }],
  gloss: "",
  examples: [],
  note: "",
  raw: { headword, pinyin },
});

describe("changedFields", () => {
  it("does not count the source's spacing as a change", () => {
    expect(changedFields(entry("緊張", "ginˋ  zongˊ"), entry("緊張", "ginˋ zongˊ"))).toEqual([]);
    expect(changedFields(entry("血", "hang fiedˋ (hiedˋ)"), entry("血", "hang fiedˋ(hiedˋ)"))).toEqual([]);
    expect(changedFields(entry("緊張", "ginˋ zongˊ"), entry("緊張", "ginˋ zong"))).toEqual([[1, 0]]);
  });
});

describe("coveredBefore", () => {
  // 112 has no 大埔 (dialect 2) 基礎級 or 初級.
  const snaps: Snapshot[] = [
    [112, [0, 1, 4], [[0, 2], [1, 2]]],
    [114, [0, 1]],
  ];
  it("asks whether the dialect's list of the level was published before", () => {
    expect(coveredBefore(snaps, 114, 0, 0)).toBe(true);
    expect(coveredBefore(snaps, 114, 0, 2)).toBe(false);
    expect(coveredBefore(snaps, 114, 4, 2)).toBe(true);
    expect(coveredBefore(snaps, 112, 0, 0)).toBe(false);
  });
});
