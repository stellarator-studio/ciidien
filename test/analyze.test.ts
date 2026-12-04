import { describe, expect, it } from "vitest";
import { analyze, makeLexicon, tokenAt, type LexWord } from "../site/analyze.ts";
import { UNLEVELED } from "../site/search.ts";

let next = 1;
const w = (hanzi: string, level: number): LexWord => ({ id: next++, hanzi, level });
const lex = makeLexicon([
  w("𠊎", 0),
  w("食", 0),
  w("食飯", 0),
  w("飯", 0),
  w("食朝", 1),
  w("朝", 1),
  w("發燒", 1),
  w("發熱", UNLEVELED),
  w("熱", 0),
  w("…兜", 2),
  w("越…越…", 3),
  w("肥", 0),
]);
const show = (text: string) =>
  analyze(text, lex)
    .map((t) => (t.kind === "word" ? `${t.text}:${t.level}` : t.kind === "unknown" ? `?${t.text}` : `「${t.text}」`))
    .join(" ");

describe("analyze", () => {
  it("covers the text with the fewest words, keeping punctuation", () => {
    expect(show("𠊎食飯，你呢？")).toBe("𠊎:0 食飯:0 「，」 ?你 ?呢 「？」");
  });

  it("uses the fewest words", () => {
    // 食朝 + 飯 (two words) beats 食 + 朝 + 飯.
    expect(show("食朝飯")).toBe("食朝:1 飯:0");
  });

  it("keeps UTF-16 offsets for characters outside the BMP", () => {
    const [t] = analyze("𠊎", lex);
    expect(t).toMatchObject({ kind: "word", start: 0, end: 2 });
  });

  it("gives words without a level UNLEVELED, and certified words win ties", () => {
    expect(show("發熱")).toBe(`發熱:${UNLEVELED}`);
  });

  it("matches single-part patterns as words and multi-part ones across a gap", () => {
    expect(show("𠊎兜")).toBe("𠊎:0 兜:2");
    const ts = analyze("越食越肥", lex);
    expect(ts.map((t) => (t.kind === "word" ? [t.text, t.words[0]!.hanzi, t.part] : t.text))).toEqual([
      ["越", "越…越…", 0],
      ["食", "食", undefined],
      ["越", "越…越…", 1],
      ["肥", "肥", undefined],
    ]);
    // Parts with no gap do not match.
    expect(show("越越")).toBe("?越 ?越");
  });

  it("finds the token at a caret", () => {
    const ts = analyze("𠊎食飯。", lex);
    expect(tokenAt(ts, 0)?.text).toBe("𠊎");
    expect(tokenAt(ts, 2)?.text).toBe("食飯");
    expect(tokenAt(ts, 4)?.text).toBe("食飯");
    expect(tokenAt(ts, 5)).toBeUndefined();
  });
});

describe("earlier hanzi", () => {
  // 擤鼻 is now written so; 擤濞 is how earlier lists wrote it. 擤 and 濞 are words of their own too.
  const nose = makeLexicon([
    { id: 1, hanzi: "擤鼻", level: 3 },
    { id: 1, hanzi: "擤濞", level: 3, old: true },
    { id: 2, hanzi: "擤", level: 2 },
    { id: 3, hanzi: "濞", level: 2 },
    { id: 4, hanzi: "鼻", level: 0 },
    { id: 4, hanzi: "濞", level: 0, old: true },
  ]);
  const words = (text: string) => analyze(text, nose).map((t) => (t.kind === "word" ? t.words.map((x) => `${x.id}${x.old ? "*" : ""}`).join("|") : "?"));

  it("finds a word by the hanzi it was written with before", () => {
    expect(words("擤濞")).toEqual(["1*"]);
  });

  it("an earlier writing loses a tie against a word written that way now", () => {
    expect(words("擤鼻")).toEqual(["1"]);
    // 濞 alone: the word 濞 (3) and 鼻 as written before (4*) are homographs of one token.
    expect(words("濞")).toEqual(["3|4*"]);
  });
});
