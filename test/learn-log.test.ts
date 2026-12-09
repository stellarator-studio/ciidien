import { describe, expect, it } from "vitest";
import { addAction, COOLDOWN, countOf, dailyCounts, dayKey, learnedCount, type LearnLog } from "../site/learn-log.ts";

const P = "sixian/1";
const T = new Date(2026, 11, 10, 9, 0).getTime();

describe("learn log", () => {
  it("counts a check again only after the cooldown, each entry and place apart; a listening always", () => {
    const log: LearnLog = {};
    expect(addAction(log, P, "115:0:5-1", "check", T)).toBe(true);
    expect(addAction(log, P, "115:0:5-1", "check", T + COOLDOWN - 1)).toBe(false);
    expect(addAction(log, P, "115:0:5-2", "check", T + 1000)).toBe(true);
    expect(addAction(log, "sixian/0", "115:0:5-1", "check", T + 1000)).toBe(true);
    expect(addAction(log, P, "115:0:5-1", "check", T + COOLDOWN)).toBe(true);
    expect(addAction(log, P, "115:0:5-1", "listen", T)).toBe(true);
    expect(addAction(log, P, "115:0:5-1", "listen", T + 1000)).toBe(true);
    expect(countOf(log, P, "115:0:5-1", "check")).toBe(2);
    expect(countOf(log, P, "115:0:5-1", "listen")).toBe(2);
    expect(countOf(log, P, "115:0:9-9", "check")).toBe(0);
  });

  it("a clock set back counts", () => {
    const log: LearnLog = {};
    addAction(log, P, "k", "check", T);
    expect(addAction(log, P, "k", "check", T - 1000)).toBe(true);
  });

  it("progress and days", () => {
    const log: LearnLog = {};
    addAction(log, P, "a", "listen", T);
    addAction(log, P, "b", "check", T);
    addAction(log, P, "b", "listen", T + 86400000);
    expect(learnedCount(log, P, ["a", "b", "c"])).toBe(2);
    expect(learnedCount(log, P, ["b", "c"])).toBe(1);
    expect(learnedCount(log, P)).toBe(2);
    expect(dailyCounts(log, P)).toEqual(new Map([[dayKey(T), [1, 1]], [dayKey(T + 86400000), [1, 0]]]));
    expect(dayKey(T)).toBe("2026-12-10");
  });
});
