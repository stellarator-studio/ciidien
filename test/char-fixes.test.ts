import { describe, expect, it } from "vitest";
import { analyze, makeLexicon, type LexWord } from "../site/analyze.ts";
import { oldWritings, rewritten } from "../site/modernize.ts";
import { oldHanziTable } from "../site/old-hanzi.ts";
import { fixChars } from "../src/char-fixes.ts";
import type { IndexWord, OldHanzi } from "../src/site-data.ts";

const fixes = new Map([["", "𫣆"], ["", ""], ["ㄤ", "尢"], ["ㄚ", "丫"], ["ㄔ", "彳"], ["", "腦"]]);
const LAI = "來";

describe("fixChars", () => {
  it("reads 造字, 相容漢字 and 注音符號 as the hanzi they stand for", () => {
    expect(fixChars(`兜${LAI}`, fixes)).toBe("𫣆兜來");
    expect(fixChars("惡嫲", fixes)).toBe("惡嫲");
    expect(fixChars("鼻ㄤㄤ仔，ㄤ聲ㄤ聲", fixes)).toBe("鼻尢尢仔，尢聲尢聲");
  });

  it("leaves readings in 注音符號, unknown 造字 and everything else", () => {
    for (const s of ["ㄔㄤˊ", "ㄚˋ", "ㄏㄚ", "", "ang pi^", "來"]) expect(fixChars(s, fixes)).toBe(s);
  });
});

describe("文章分析", () => {
  const HANZI = ["", "𫣆兜", "尢鼻", "惡嫲", "來", "阿腦"];
  const words = HANZI.map((h, id) => [id, h, 0, [], [], []] as unknown as IndexWord).slice(1);
  const oldHanzi: OldHanzi[] = [[5, "安腦", [0], [112]]];
  const table = oldHanziTable({ words, oldHanzi, extraWords: [] });
  const lex = makeLexicon([...words.map((w): LexWord => ({ id: w[0], hanzi: w[1], level: 0 })), { id: 5, hanzi: "安腦", level: 0, old: true }]);
  const tokens = (text: string) => analyze(text, lex, fixes);
  const find = (text: string) => oldWritings(tokens(text), table, (id) => HANZI[id]);
  const now = (text: string) => rewritten(text, find(text).map((o) => ({ at: o.at, now: o.now[0]! })));

  it("finds the word, with the text as it is and as it should be", () => {
    expect(tokens("𠊎ㄤ鼻。")).toMatchObject([
      { kind: "unknown", text: "𠊎" },
      { kind: "word", start: 2, end: 4, text: "ㄤ鼻", fixed: "尢鼻", words: [{ id: 2 }] },
      { kind: "text", text: "。" },
    ]);
    expect(tokens("尢鼻")[0]).not.toHaveProperty("fixed");
  });

  it("offers it as it should be, in words, by itself, and with earlier hanzi", () => {
    expect(find(`兜${LAI}`)).toEqual([
      { text: "兜", now: ["𫣆兜"], at: [[0, 2]], fix: true },
      { text: LAI, now: ["來"], at: [[2, 3]], fix: true },
    ]);
    expect(now(`惡嫲，惡嫲，ㄚ，ㄔㄤˊ`)).toBe("惡嫲，惡嫲，丫，ㄔㄤˊ");
    expect(now("安")).toBe("阿腦");
  });
});
