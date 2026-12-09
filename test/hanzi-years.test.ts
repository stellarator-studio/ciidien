import { describe, expect, it } from "vitest";
import { hanziGroups, variantHanzi } from "../site/hanzi-years.ts";
import type { HanziYear } from "../src/site-data.ts";

const row = (y: number, from: string, to: string, n: number): HanziYear => [y, from, to, Array.from({ length: n }, (_, i) => [i + 1, from, to, [0]])];
const rows = [
  row(109, "撩", "鐐", 5),
  row(112, "鐐", "撩", 6),
  row(112, "着", "著", 93),
  row(112, "拷", "剾", 4),
  row(114, "撩", "鐐", 3),
  row(114, "剮", "剾", 4),
  row(115, "濞", "鼻", 20),
  row(115, "呵", "喝", 1),
  row(115, "喝", "呵", 2),
];
const names = (gs: ReturnType<typeof hanziGroups>) => gs.map((g) => g.map((p) => `${p.from}${p.both ? "⇄" : "→"}${p.to}`));

describe("hanziGroups", () => {
  it("one row for both ways, named by the last change; pairs sharing a hanzi together; back and forth first", () => {
    expect(names(hanziGroups(rows))).toEqual([["撩⇄鐐"], ["喝⇄呵"], ["着→著"], ["濞→鼻"], ["拷→剾", "剮→剾"]]);
  });

  it("has each year's changes, one each way", () => {
    const [[liau], [ho]] = hanziGroups(rows) as [any, any];
    expect([...liau.years].map(([y, rs]: [number, HanziYear[]]) => [y, rs.map((r) => r[2])])).toEqual([[109, ["鐐"]], [112, ["撩"]], [114, ["鐐"]]]);
    expect(ho.years.get(115)).toHaveLength(2);
  });

  it("only the group of a hanzi", () => {
    expect(names(hanziGroups(rows, "拷"))).toEqual([["拷→剾", "剮→剾"]]);
    expect(hanziGroups(rows, "水")).toEqual([]);
  });
});

describe("variantHanzi", () => {
  it("gives the hanzi a variant writing has instead, each once", () => {
    expect(variantHanzi("否性地", "歹性地")).toEqual(["否", "歹"]);
    expect(variantHanzi("燥燥", "焦焦")).toEqual(["燥", "焦"]);
    expect(variantHanzi("阿腦", "安哢")).toEqual(["阿腦", "安哢"]);
    expect(variantHanzi("長絡絡", "長軂軂")).toEqual(["絡", "軂"]);
  });
});
