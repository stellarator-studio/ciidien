import { describe, expect, it } from "vitest";
import { bandKinds, spread, toneFlowSvg, type FlowTone } from "../site/tone-flow.ts";

const tones = (...names: string[]): FlowTone[] => names.map((name, i) => ({ key: `t${i}`, svg: name, name }));

describe("spread", () => {
  it("keeps labels apart, in order and in range", () => {
    expect(spread([50, 52, 54], 0, 300)).toEqual([50, 74, 98]);
    const ys = spread([280, 290, 299], 0, 300);
    expect(ys.at(-1)).toBe(300);
    expect(ys[1]! - ys[0]!).toBeGreaterThanOrEqual(24);
  });
});

describe("toneFlowSvg", () => {
  const counts: Record<string, number> = { "t0|t0": 90, "t0|t1": 10, "t1|t1": 50 };
  const n = (a: string, b: string) => counts[`${a}|${b}`] ?? 0;
  it("draws a band per pair that has hanzi, the one main way apart from what splits off", () => {
    const svg = toneFlowSvg("四縣", "海陸", tones("陰平", "陽平", "上聲"), tones("陰平", "陽平"), n);
    expect(svg.match(/class="tf-band/g)).toHaveLength(3);
    expect(svg).toContain(`class="tf-band k-one" data-key="tc|t0|t0"`);
    expect(svg).toContain(`class="tf-band k-few" data-key="tc|t0|t1"`);
    // t1 here is 50 from t1 and 10 from t0: t1 → t1 is t1's only way, and most of what reads t1 here
    expect(svg).toContain(`class="tf-band k-one" data-key="tc|t1|t1"`);
    // a tone no hanzi reads has no bar
    expect(svg).not.toContain("上聲");
    expect(svg).toContain("陰平 100");
  });
  it("is empty when nothing corresponds", () => {
    expect(toneFlowSvg("a", "b", tones("x"), tones("y"), () => 0)).toBe("");
  });
});

describe("bandKinds", () => {
  const m = (o: Record<string, Record<string, number>>) => new Map(Object.entries(o).map(([a, to]) => [a, new Map(Object.entries(to))]));
  it("greys each other's main way, darkens a split, lightens a main way at one end only", () => {
    // z splits into zh and z; j goes all to z, which also has z's half: a merge
    const kind = bandKinds(m({ v: { v: 69, f: 2 }, z: { zh: 99, z: 87, ch: 2 }, j: { z: 63, g: 1 }, s: { s: 90, sh: 10 }, x: { s: 8 } }));
    expect(kind("v", "v")).toBe("one");
    expect(kind("z", "zh")).toBe("split");
    expect(kind("z", "z")).toBe("split");
    expect(kind("j", "z")).toBe("split");
    expect(kind("z", "ch")).toBe("few");
    // s → s is s's main way and most of s here: grey; sh is all from s: s → sh a main way at sh's end only
    expect(kind("s", "s")).toBe("one");
    expect(kind("s", "sh")).toBe("shift");
    // x → s: x's main way, but a few of what reads s here
    expect(kind("x", "s")).toBe("shift");
    expect(kind("v", "nothing")).toBe("few");
  });
  it("greys only the same: each other's main way but spelt otherwise is light", () => {
    const kind = bandKinds(m({ ii: { i: 75, e: 1 }, a: { a: 50 } }));
    expect(kind("ii", "i")).toBe("shift");
    expect(kind("a", "a")).toBe("one");
    // tones: the same 調類 counts as the same
    const tone = bandKinds(m({ t0: { t0: 90 }, t1: { t2: 80 } }), (x, y) => x === y);
    expect(tone("t0", "t0")).toBe("one");
    expect(tone("t1", "t2")).toBe("shift");
  });
});

describe("toneFlowSvg draw order", () => {
  it("draws the coloured bands over the grey", () => {
    const counts: Record<string, number> = { "a|a": 100, "b|a": 5, "b|c": 50, "b|d": 50 };
    const n = (x: string, y: string) => counts[`${x}|${y}`] ?? 0;
    const t = (...k: string[]): FlowTone[] => k.map((key) => ({ key, svg: key, name: key }));
    const svg = toneFlowSvg("x", "y", t("a", "b"), t("a", "c", "d"), n);
    const at = (key: string) => svg.indexOf(`data-key="tc|${key}"`);
    expect(at("a|a")).toBeLessThan(at("b|c"));
    expect(at("b|a")).toBeLessThan(at("a|a"));
  });
});
