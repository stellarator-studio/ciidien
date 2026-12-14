import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { parseChangelog, RECENT_RELEASES } from "../site/changelog.ts";

const md = readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8");

describe("CHANGELOG.md", () => {
  const releases = parseChangelog(md);

  test("every release has a version, a date and items; newest first, no version twice", () => {
    expect(releases.length).toBeGreaterThan(RECENT_RELEASES);
    const vs = releases.map((r) => r.v);
    expect(new Set(vs).size).toBe(vs.length);
    const key = (v: string) => v.split(".").map((n) => n.padStart(4, "0")).join(".");
    for (let i = 1; i < releases.length; i++) {
      expect(key(releases[i - 1]!.v) > key(releases[i]!.v)).toBe(true);
      expect(releases[i - 1]!.date >= releases[i]!.date).toBe(true);
    }
  });

  test("a line of another form is a mistake", () => {
    expect(() => parseChangelog("## v1.0（2026-12-13）\n\n- 一項\n* 另一項\n")).toThrow(/line 4/);
    expect(() => parseChangelog("## v1.0（2026-12-13）\n\n## v0.9（2026-12-12）\n- 一項\n")).toThrow(/v1.0 has no items/);
    expect(parseChangelog("# 更新紀錄\n\n說明。\n\n## v1.0（2026-12-13）\n\n- 一項\n- 二項\n")).toEqual([{ v: "1.0", date: "2026-12-13", items: ["一項", "二項"] }]);
  });
});
