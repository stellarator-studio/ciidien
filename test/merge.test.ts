import { describe, expect, it } from "vitest";
import { assignWordIds, formatIds, groupConcepts, parseIds, splitByWord } from "../src/merge.ts";
import { compareCodes, type DialectId, type Entry, type Level } from "../src/model.ts";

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
      { key: "115:1:3-45:落去", hanzi: "落去", dialects: ["sixian", "hailu"], alternates: [], mentionedBy: [] },
      { key: "115:1:3-45:入去", hanzi: "入去", dialects: ["dabu", "zhaoan"], alternates: [], mentionedBy: [] },
    ]);
  });

  it("other wordings and gloss mentions are words too, merged with the same hanzi", () => {
    const sx: Entry = {
      ...entry("sixian", 4, "8-375", "屙膿滑血"),
      forms: [
        { hanzi: "屙膿滑血", pinyin: "a" },
        { hanzi: "屙膿合滑血", pinyin: "b", synonym: true },
      ],
      mentions: ["屙膿屙血"],
    };
    const hl: Entry = { ...entry("hailu", 4, "8-375", "屙膿滑血"), forms: [{ hanzi: "屙膿滑血", pinyin: "c" }, { hanzi: "屙膿合滑血", pinyin: "d", synonym: true }] };
    const za = entry("zhaoan", 4, "8-375", "屙膿屙血");
    const rp: Entry = { ...entry("raoping", 4, "8-375", "屙膿滑血"), forms: [{ hanzi: "屙膿滑血", pinyin: "e" }, { hanzi: "屙膿滑痢", pinyin: "f", variety: "卓蘭" }] };
    expect(groupConcepts([sx, hl, za, rp])[0]!.words).toEqual([
      { key: "115:4:8-375:屙膿滑血", hanzi: "屙膿滑血", dialects: ["sixian", "hailu", "raoping"], alternates: [], mentionedBy: [] },
      { key: "115:4:8-375:屙膿屙血", hanzi: "屙膿屙血", dialects: ["zhaoan"], alternates: [], mentionedBy: ["sixian"] },
      { key: "115:4:8-375:屙膿合滑血", hanzi: "屙膿合滑血", dialects: [], alternates: ["sixian", "hailu"], mentionedBy: [] },
      { key: "115:4:8-375:屙膿滑痢", hanzi: "屙膿滑痢", dialects: [], alternates: ["raoping"], mentionedBy: [] },
    ]);
  });

  it("a variant writing (異寫) is the word it is beside, not a word of its own", () => {
    const za: Entry = {
      ...entry("zhaoan", 4, "10-373", "兩夥計"),
      forms: [
        { hanzi: "兩夥計", pinyin: "a" },
        { hanzi: "兩伙計", pinyin: "a", synonym: true, variantOf: "兩夥計" },
      ],
    };
    expect(groupConcepts([entry("sixian", 4, "10-373", "兩伙計"), za])[0]!.words).toEqual([
      { key: "115:4:10-373:兩伙計", hanzi: "兩伙計", dialects: ["sixian"], alternates: [], mentionedBy: [] },
      { key: "115:4:10-373:兩夥計", hanzi: "兩夥計", dialects: ["zhaoan"], alternates: [], mentionedBy: [] },
    ]);
  });

  it("orders codes numerically", () => {
    expect(["10-2", "2-10", "2-9", "2-9-ha"].sort(compareCodes)).toEqual(["2-9", "2-9-ha", "2-10", "10-2"]);
  });
});

describe("splitByWord", () => {
  const e = (dialect: DialectId, hanzi: string, gloss: string): Entry => ({ ...entry(dialect, 2, "5-33", hanzi), gloss });
  const none = () => undefined;
  const heads = (groups: Entry[][]) => groups.map((g) => g.map((x) => `${x.dialect} ${x.forms[0]!.hanzi}`));
  it("puts different words at one code apart", () => {
    const place = [e("sixian", "生命", "生命"), e("raoping", "蚊仔", "蚊子"), e("raoping", "生命", "生命"), e("zhaoan", "性命", "生命")];
    expect(heads(splitByWord(place, none))).toEqual([["sixian 生命", "raoping 生命", "zhaoan 性命"], ["raoping 蚊仔"]]);
  });
  it("keeps entries together that went on to one later concept, though neither hanzi nor gloss is alike", () => {
    const place = [e("sixian", "古琢", "滑稽貌"), e("zhaoan", "笑詼", "好笑的樣子，引人發笑")];
    expect(splitByWord(place, none)).toHaveLength(2);
    expect(splitByWord(place, () => 7)).toHaveLength(1);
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
