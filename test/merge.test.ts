import { describe, expect, it } from "vitest";
import { assignWordIds, compareCodes, formatIds, groupConcepts, parseIds } from "../src/merge.ts";
import type { DialectId, Entry, Level } from "../src/model.ts";

function entry(dialect: DialectId, level: Level, code: string, hanzi: string, pinyin = "x"): Entry {
  return {
    year: 115,
    dialect,
    level,
    code,
    category: "",
    pos: [],
    forms: [{ hanzi, pinyin }],
    gloss: "",
    examples: [],
    note: "",
    raw: { headword: hanzi, pinyin },
  };
}

describe("groupConcepts", () => {
  it("merges same-hanzi dialects of one concept and keeps others apart", () => {
    const concepts = groupConcepts([
      entry("zhaoan", 1, "3-45", "入去"),
      entry("sixian", 1, "3-45", "落去"),
      entry("dabu", 1, "3-45", "入去"),
      entry("hailu", 1, "3-45", "落去"),
      entry("sixian", 0, "3-45", "落去"),
    ]);
    expect(concepts.map((c) => c.key)).toEqual(["115:0:3-45", "115:1:3-45"]);
    expect(concepts[1]!.words).toEqual([
      { key: "115:1:3-45:落去", hanzi: "落去", dialects: ["sixian", "hailu"] },
      { key: "115:1:3-45:入去", hanzi: "入去", dialects: ["dabu", "zhaoan"] },
    ]);
  });

  it("orders codes numerically", () => {
    expect(["10-2", "2-10", "2-9", "2-9-ha"].sort(compareCodes)).toEqual(["2-9", "2-9-ha", "2-10", "10-2"]);
  });
});

describe("word IDs", () => {
  it("assigns new IDs after the highest and keeps existing ones", () => {
    const rows = parseIds("id\tword\n7\t115:1:3-45:落去\n");
    const added = assignWordIds(groupConcepts([entry("sixian", 1, "3-45", "落去"), entry("dabu", 1, "3-45", "入去")]), rows);
    expect(added).toBe(1);
    expect(formatIds(rows)).toBe("id\tword\n7\t115:1:3-45:落去\n8\t115:1:3-45:入去\n");
  });
});
