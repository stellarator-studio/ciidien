import { describe, expect, it } from "vitest";
import { diffChars, formatChange, linesChange, placesChanged, readingChange, textChange, wholeChange } from "../site/textdiff.ts";

/** html → plain text with the marked parts in [ ]. */
const plain = (s: string) =>
  s
    .replace(/<span class="hl">(.*?)<\/span>/g, "[$1]")
    .replace(/<span class="del">(.*?)<\/span>/g, "{$1}")
    .replace(/<[^>]+>/g, "");

describe("diffChars", () => {
  it("diffs code points, Ext-B hanzi as one", () => {
    expect(diffChars("後腦杓", "後腦勺")).toEqual([
      [0, "後腦"],
      [2, "勺"],
      [1, "杓"],
    ]);
    expect(diffChars("𠊎等", "𠊎兜")?.[0]).toEqual([0, "𠊎"]);
  });
});

describe("placesChanged", () => {
  it("gives each changed place with two characters of context", () => {
    expect(placesChanged("後腦杓", "後腦勺")!.map(plain)).toEqual(["後腦{杓} → 後腦[勺]"]);
    expect(placesChanged("用腳掌踢動、推。例如「同石頭踔走」", "用腳掌踢動、推。例如「摎石頭踔走」")!.map(plain)).toEqual(["⋯如「{同}石頭⋯ → ⋯如「[摎]石頭⋯"]);
    expect(placesChanged("厚著臉皮低頭羞愧的樣子。", "厚著臉皮的樣子。")!.map(plain)).toEqual(["⋯臉皮{低頭羞愧}的樣⋯ → ⋯臉皮的樣⋯"]);
  });
  it("joins places close together, gives up when most of the text changed", () => {
    expect(placesChanged("甲乙丙丁", "甲X丙Y")!.map(plain)).toEqual(["甲{乙}丙{丁} → 甲[X]丙[Y]"]);
    expect(placesChanged("悶不吭聲。", "說話不清楚，或指不吭氣。")).toBeUndefined();
  });
});

describe("textChange / wholeChange", () => {
  it("falls back to the whole text", () => {
    expect(plain(textChange("悶不吭聲。", "平順的樣子"))).toBe("悶不吭聲。 → [平順的樣子]");
    expect(plain(wholeChange("ki^ dedˊ", "ki^/gi^ dedˊ"))).toBe("ki^ dedˊ → ki^[/gi^] dedˊ");
    expect(plain(wholeChange("", "形容詞"))).toBe("[形容詞]");
  });
  it("strikes what was removed, marks a rewritten text whole", () => {
    expect(plain(textChange("毋識！", "毋識。"))).toBe("毋識{！} → 毋識[。]");
    expect(plain(wholeChange("住在偏僻的鄉下，很嚇人。", "不要看他平時悶不吭聲，很大哦。"))).toBe("住在偏僻的鄉下，很嚇人。 → [不要看他平時悶不吭聲，很大哦。]");
  });
  it("compares readings by syllable", () => {
    expect(plain(readingChange("ki^ dedˊ", "ki^/gi^ dedˊ"))).toBe("ki^ dedˊ → ki^[/gi^] dedˊ");
    expect(plain(readingChange("faiˋ taiˇ", "faiˋ teˇ"))).toBe("faiˋ {taiˇ} → faiˋ [teˇ]");
    expect(plain(readingChange("du^ gi+ (du^ shi^ iau+)", "du^ shi^ iau+ (du^ gi+)"))).toBe("du^ {gi+} (du^ {shi^ iau+}) → du^ [shi^ iau+] (du^ [gi+])");
    // Mostly rewritten: the later one marked whole.
    expect(plain(readingChange("fai taiˇ", "si^ ziuˋ le+"))).toBe("fai taiˇ → [si^ ziuˋ le+]");
  });
});

describe("linesChange", () => {
  it("pairs sentences by position and numbers them when there are several", () => {
    expect(plain(linesChange("佢个鼻濞流忒。\n食飽了。", "佢个鼻流忒。\n食飽了。"))).toBe("第 1 句 ⋯个鼻{濞}流忒⋯ → ⋯个鼻流忒⋯");
  });
  it("lists sentences added and removed when the count changes", () => {
    expect(plain(linesChange("甲句。", "甲句。\n乙句。"))).toBe("新增第 2 句 [乙句。]");
    expect(plain(linesChange("甲句。\n乙句。", "乙句。"))).toBe("刪除 {甲句。}");
  });
});

describe("formatChange", () => {
  it("writes the spaces that changed, not the others", () => {
    expect(plain(formatChange(readingChange)("a b (c)", "a b(c)"))).toBe("a b{␣}(c) → a b(c)");
    expect(plain(formatChange(wholeChange)("konˇpiang+", "konˇ piang+"))).toBe("konˇpiang+ → konˇ[␣]piang+");
  });
  it("writes sentences split otherwise as one text", () => {
    expect(plain(formatChange(linesChange)("落來坐、拿落來。", "落來坐。\n拿落來。"))).toBe("⋯來坐{、}拿落⋯ → ⋯來坐[。⏎]拿落⋯");
  });
});
