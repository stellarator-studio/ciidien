import { describe, expect, it } from "vitest";
import type { DialectId } from "../src/model.ts";
import { sandhiGraph, sandhiGraphSvg, SPOTS } from "../site/sandhi-graph.ts";

const PLACES: [string, DialectId, string][] = [
  ["sixian", "sixian", ""],
  ["hailu", "hailu", ""],
  ["dabu", "dabu", ""],
  ["raoping", "raoping", ""],
  ["zhuolan", "raoping", "卓蘭"],
  ["pingzhen", "raoping", "平鎮"],
  ["zhaoan", "zhaoan", ""],
];
const arrows = (d: DialectId, v = "") => sandhiGraph(d, v).edges.map((e) => `${e.from.key}→${e.to.key}`);

describe("sandhiGraph", () => {
  it("has an arrow for each change, to a tone of the place where one has the 調值", () => {
    expect(arrows("sixian")).toEqual(["陰平→陽平"]);
    expect(arrows("dabu")).toEqual(["陰平→超陰平", "陽平→陰平", "去聲→高平調"]);
    expect(arrows("raoping")).toEqual(["陽平→上聲", "陽平→中平調", "上聲→中平調", "上聲→陰平", "陽去→中平調", "陰入→陽入"]);
    expect(arrows("raoping", "卓蘭")).toEqual(["陽平→中平調", "上聲→中平調", "陽去→中平調", "陰入→陽入", "陽入→陰入"]);
    expect(arrows("zhaoan")).toEqual(["陽平→中平調", "上聲→陰平", "上聲→陽去", "陽去→中平調", "陰入→高促調", "陰入-ø→陽去", "陽入→中促調"]);
  });

  it("marks only the tones of the place: 33 is v+ in 海陸, the number alone in 饒平 and 詔安", () => {
    expect(sandhiGraphSvg("hailu", "海陸", "hailu")).toContain("v+<tspan");
    for (const [id, d, v] of PLACES.filter(([, d]) => d === "raoping" || d === "zhaoan")) {
      const svg = sandhiGraphSvg(id, id, d, v);
      expect(svg, id).toMatch(/"><tspan[^>]*>33</);
      expect(svg, id).not.toMatch(/>vd?<tspan[^>]*>33</);
      expect(svg, id).not.toContain("+");
    }
  });

  it("has a spot of its own for every node", () => {
    const used = new Set<string>();
    for (const [id, d, v] of PLACES) {
      const keys = sandhiGraph(d, v).nodes.map((n) => n.key);
      expect(keys.filter((k) => !SPOTS[k]), id).toEqual([]);
      expect(new Set(keys.map((k) => String(SPOTS[k]))).size, id).toBe(keys.length);
      expect(sandhiGraphSvg(id, id, d, v)).not.toMatch(/NaN|undefined/);
      keys.forEach((k) => used.add(k));
    }
    expect(Object.keys(SPOTS).filter((k) => !used.has(k))).toEqual([]);
  });
});
