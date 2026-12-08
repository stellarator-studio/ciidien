import { describe, expect, it } from "vitest";
import { formatErrata, parseErrata, type Erratum } from "../src/errata.ts";

describe("errata.tsv", () => {
  it("round-trips line breaks, tabs and backslashes", () => {
    const rows: Erratum[] = [
      { kind: "cell", dialect: "zhaoan", level: 4, code: "7-89", headword: "啦啦", field: "translations", from: "這麼大鍋", to: "早上吃了兩碗粥。\n這麼大鍋", reason: "第一句例句缺翻譯" },
      { kind: "pua", dialect: "dabu", level: 2, code: "11-170", headword: "惡嫲", field: "headword", from: "U+E9E0", to: "", reason: "a\tb\\n", count: 2 },
      { kind: "remark", dialect: "raoping", level: 2, code: "5-33", headword: "蚊仔", field: "", from: "", to: "", reason: "誤植" },
    ];
    const tsv = formatErrata(rows);
    expect(tsv.split("\n").filter(Boolean)).toHaveLength(4);
    expect(parseErrata(tsv)).toEqual(rows);
  });
});
