import { describe, expect, it } from "vitest";
import { addAction, COOLDOWN, countOf, dailyCounts, dayKey, learnedCount, dailyOrder, overdue, stepsOf, type EntryLog, type LearnLog } from "../site/learn-log.ts";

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

describe("daily page", () => {
  const DAY = 86400000;
  const at = (days: number, hour = 9) => new Date(2026, 11, 10 + days, hour, 0).getTime();
  it("steps: a day checked one, a day only listened to half", () => {
    expect(stepsOf({ k: [at(0), at(0, 10)], l: [at(0)] })).toBe(1);
    expect(stepsOf({ l: [at(0), at(1)] })).toBe(1);
    expect(stepsOf({ k: [at(0)], l: [at(1)] })).toBe(1.5);
  });
  it("is due a day after the first learning, then after longer waits; never learned is not reviewed", () => {
    expect(overdue(undefined, at(1))).toBeUndefined();
    const once: EntryLog = { k: [at(0, 22)] };
    // the next morning is a day on
    expect(overdue(once, at(1, 7))).toBe(1);
    expect(overdue(once, at(0, 23))).toBe(0);
    // checked on two days: two days' wait
    expect(overdue({ k: [at(0), at(1)] }, at(2))).toBe(0.5);
    expect(overdue({ k: [at(0), at(1)] }, at(3))).toBe(1);
    void DAY;
  });
  it("orders every word: the due most overdue first, then new in order, then the learned not due, the nearest first", () => {
    const log: Record<string, EntryLog> = {
      a: { k: [at(-10)] }, // 10 waits overdue
      b: { k: [at(-2)] }, // 2
      c: { k: [at(-1), at(0)] }, // done today: 0
      d: { l: [at(-3)] }, // 3
      e: { k: [at(-3), at(-2)] }, // checked 2 days, 2 days ago: 1 wait — due
      f: { k: [at(-4), at(-3), at(-1)] }, // 3 steps (4 days' wait), 1 day ago: ¼
    };
    expect(dailyOrder(log, ["a", "b", "c", "d", "e", "f", "x"], ["n1", "a", "n2"], at(0, 12))).toEqual([
      ["a", 1],
      ["d", 1],
      ["b", 1],
      ["e", 1],
      ["n1", 0],
      ["n2", 0],
      ["f", 2],
      ["c", 2],
    ]);
  });
});
