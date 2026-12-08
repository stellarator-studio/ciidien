import { describe, expect, it } from "vitest";
import { packIndex, unpackIndex, type PackedIndex } from "../src/pack-index.ts";
import type { SiteIndex } from "../src/site-data.ts";

const index = {
  year: 115,
  dialects: [{ id: "sixian", name: "四縣" }, { id: "hailu", name: "海陸" }],
  concepts: [
    [0, "1-1", 0, "頭", [0]],
    [2, "1-2", 1, "屁", [[0], [1, 2]]],
  ],
  words: [
    [17, "額頭", 0, [[0, "ngiagˋ teuˇ"], [1, "ngiag teu"]], [[1, "額門"]], [0, 1]],
    [5, "屁", 1, [[0, "pi"], [0, "pi / puiˋ"]], [], [0], [], [0]],
    [900, "屁卵", 1, [[0, "pi lonˋ"]], [], [], [1], [], [[0, [0], [], [[0, "pi lonˋ"]]]]],
  ],
  varietyRows: [[0, 0, 2, 17, "ngiagˋ teuˇ", 0], [1, 0, 6, 5, "pi / puiˋ", 1]],
  synonymRows: [[1, 0, 1, 900, "pi lonˋ"]],
} as unknown as SiteIndex;

describe("packIndex", () => {
  it("unpacks to what was packed", () => {
    expect(unpackIndex(JSON.parse(JSON.stringify(packIndex(index))) as PackedIndex)).toEqual(index);
  });

  it("stops at a row whose pinyin is no reading of its word", () => {
    expect(() => packIndex({ ...index, synonymRows: [[1, 0, 1, 900, "pui"]] })).toThrow("pui");
  });
});
