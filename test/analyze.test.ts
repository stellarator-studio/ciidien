import { describe, expect, it } from "vitest";
import { analyze, makeLexicon, pickHomograph, tokenAt, type HomographRule, type LexWord } from "../site/analyze.ts";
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

  it("finds a pattern's parts across a comma, not across a sentence or, one character each, a comma", () => {
    const pat = makeLexicon([w("限勢…還", 1), w("越…越…", 3), w("食", 0), w("肥", 0)]);
    const parts = (text: string) => analyze(text, pat).flatMap((t) => (t.kind === "word" && t.part !== undefined ? [`${t.text}${t.part}`] : []));
    expect(parts("限勢食，還食")).toEqual(["限勢0", "還1"]);
    expect(parts("限勢食。還食")).toEqual([]);
    expect(parts("越食，越肥")).toEqual([]);
  });

  it("reads a pattern's first part of two or more characters alone as the pattern's word", () => {
    const pat = makeLexicon([w("限勢…還", 1), w("食", 0)]);
    expect(analyze("限勢食。", pat).map((t) => (t.kind === "word" ? `${t.text}:${t.words[0]!.hanzi}` : t.text))).toEqual(["限勢:限勢…還", "食:食", "。"]);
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

describe("phrases with a set split", () => {
  const words = ["食", "食物", "物件", "件", "看得", "得著", "看", "著", "同學", "會", "同學會", "兜", "件事", "大食", "物件事"].map((h) => w(h, 0));
  const split = (text: string, cuts: string[]) => analyze(text, makeLexicon(words, cuts)).map((t) => (t.kind === "unknown" ? "?" : "") + t.text).join("|");

  it("wins against a split of as many words", () => {
    expect(split("食物件", [])).toBe("食物|件");
    expect(split("食物件", ["食|物件"])).toBe("食|物件");
  });

  it("wins against fewer words for the phrase itself, characters no word covers included", () => {
    expect(split("看得著", ["看|得|著"])).toBe("看|?得|著");
    expect(split("有兜同學會", ["兜|同學|會"])).toBe("?有|兜|同學|會");
    expect(split("開同學會", ["兜|同學|會"])).toBe("?開|同學會");
  });

  it("loses to fewer words across the phrase's ends", () => {
    expect(split("大食物件事", ["食物|件"])).toBe("大食|物件事");
  });

  it("is left out when a piece is not among the words", () => {
    expect(split("食物件", ["食|物件", "食物件"])).toBe("食|物件");
    expect(split("看得著", ["看得著"])).toBe("看得|著");
  });

  it("is left out when the phrase is itself a word with a level", () => {
    expect(split("同學會", ["同學|會"])).toBe("同學會");
    // Not one without a level, only named in a gloss: 較好.
    const lex = makeLexicon([w("較", 0), w("好", 0), w("較好", UNLEVELED)], ["較|好"]);
    expect(analyze("較好", lex).map((t) => t.text)).toEqual(["較", "好"]);
  });
});

describe("pickHomograph", () => {
  const word = (id: number, level: number, old = false): LexWord => ({ id, hanzi: "無", level, ...(old ? { old } : {}) });
  const words = [word(1, 0), word(2, 1), word(3, UNLEVELED)];
  const none = () => false;
  const all = () => true;
  const at = (before: string, after: string, translation = "") => ({ before, after, translation });
  const rules: HomographRule[] = [{ id: 1, after: /^？/u }, { id: 3, translation: /不然/u }, { id: 2 }];

  it("takes the lowest level without rules, earlier hanzi last", () => {
    expect(pickHomograph(words, none, all)?.id).toBe(1);
    expect(pickHomograph([word(4, 0, true), word(2, 1)], none, all)?.id).toBe(2);
    expect(pickHomograph([], none, all)).toBeUndefined();
  });
  it("takes the first rule that fits", () => {
    expect(pickHomograph(words, none, all, rules, at("有", "？"))?.id).toBe(1);
    expect(pickHomograph(words, none, all, rules, at("", "，", "不然"))?.id).toBe(3);
    expect(pickHomograph(words, none, all, rules, at("", "人"))?.id).toBe(2);
  });
  it("the example's own word is before the rules, and only words the dialect reads count", () => {
    expect(pickHomograph(words, (id) => id === 3, all, rules, at("有", "？"))?.id).toBe(3);
    expect(pickHomograph(words, none, (id) => id !== 2, rules, at("", "人"))?.id).toBe(1);
  });
  it("among several own words, the rules tell them apart", () => {
    const own = (id: number) => id !== 1;
    expect(pickHomograph(words, own, all, rules, at("", "，", "不然"))?.id).toBe(3);
    expect(pickHomograph(words, own, all, rules, at("有", "？"))?.id).toBe(2);
  });
});
