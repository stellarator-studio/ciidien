import { describe, expect, it } from "vitest";
import { timelineHtml, timelineRows } from "../site/timeline.ts";

const edge = (from: string, to: string) => ({ from, to });

describe("timelineRows", () => {
  it("joins what was merged from the right, the main line straight down", () => {
    // 109 11-64 ← 108 11-64 (main) and 11-63, listed by code
    expect(timelineRows(["109/64", "108/63", "108/64", "107/63"], [edge("108/64", "109/64"), edge("108/63", "109/64"), edge("107/63", "108/63")])).toEqual([
      { lane: 0, through: [], up: [], down: [0, 1] },
      { lane: 1, through: [0], up: [1], down: [1] },
      { lane: 0, through: [1], up: [0], down: [] },
      { lane: 1, through: [], up: [1], down: [] },
    ]);
  });

  it("gives each of the latest entries a lane, and ends two lines at an entry both continue", () => {
    expect(timelineRows(["a", "b", "c"], [edge("c", "a"), edge("c", "b")])).toEqual([
      { lane: 0, through: [], up: [], down: [0] },
      { lane: 1, through: [0], up: [], down: [1] },
      { lane: 0, through: [], up: [0, 1], down: [] },
    ]);
  });

  it("dashes the line to what was split off, from either side", () => {
    // 睡目: 115 7-40 and, left, 7-39 ← 114 7-40 ← 112
    expect(timelineRows(["115", "out", "114", "112"], [edge("114", "115"), { ...edge("114", "out"), aside: true }, edge("112", "114")])).toEqual([
      { lane: 0, through: [], up: [], down: [0] },
      { lane: 1, through: [0], up: [], down: [1], dashedDown: [1] },
      { lane: 0, through: [], up: [0, 1], down: [0], dashed: [1] },
      { lane: 0, through: [], up: [0], down: [] },
    ]);
    // 睡: 115 7-39 ← 114 7-39, and part of 7-40 ← 112 7-40
    expect(timelineRows(["115", "39", "40", "112"], [edge("39", "115"), { ...edge("40", "115"), aside: true }, edge("112", "40")])).toEqual([
      { lane: 0, through: [], up: [], down: [0, 1], dashedDown: [1] },
      { lane: 0, through: [1], up: [0], down: [], dashed: [1] },
      { lane: 1, through: [], up: [1], down: [1], dashed: [1] },
      { lane: 1, through: [], up: [1], down: [] },
    ]);
  });

  it("merges from the right of the line merged into, though a lane at its left is free", () => {
    const rows = timelineRows(["a", "b", "a1", "b1", "b2"], [edge("a1", "a"), edge("b1", "b"), edge("b2", "b1")]);
    expect(rows.map((r) => r.lane)).toEqual([0, 1, 0, 1, 1]);
    expect(timelineRows(["a", "b", "a1", "b1", "x", "y"], [edge("a1", "a"), edge("b1", "b"), edge("x", "b1"), edge("y", "b1")])[3]!.down).toEqual([1, 2]);
  });
});

describe("timelineHtml", () => {
  it("draws nothing when no entry continues another, and no dot for a row without a key", () => {
    expect(timelineHtml([{ key: "a", html: "A" }, { html: "B" }], [])).toBe("AB");
    expect(timelineHtml([{ key: "a", html: "A" }, { key: "b", html: "B" }, { html: "C" }], [edge("b", "a")]).match(/<circle/g)).toHaveLength(2);
  });

  it("has a hollow dot for another word's entry only", () => {
    expect(timelineHtml([{ key: "a", html: "A" }, { key: "b", html: "B", hollow: true }], [{ ...edge("b", "a"), aside: true }]).match(/<circle class="aside"/g)).toHaveLength(1);
  });
});
