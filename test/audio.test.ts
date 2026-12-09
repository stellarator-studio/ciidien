import { describe, expect, it } from "vitest";
import { audioUrl, clipReaders, clipUrl, exampleSuffix, spokenReadings, splitRecording } from "../src/audio.ts";
import { parseForms } from "../src/notation.ts";

const B = "https://elearning.hakka.gov.tw/hakka/files/cert/vocabulary/115";

describe("audioUrl", () => {
  it("level directory and prefix, dialect code, zero-padded code", () => {
    expect(audioUrl(115, "sixian", 2, "1-1")).toBe(`${B}/2/si/1si-01-001.mp3`);
    expect(audioUrl(115, "dabu", 0, "1-4", "s2")).toBe(`${B}/5/da/da-01-004s2.mp3`);
    expect(audioUrl(115, "raoping", 1, "12-34")).toBe(`${B}/1/rh/rh-12-034.mp3`);
    expect(audioUrl(115, "zhaoan", 4, "18-130")).toBe(`${B}/4/zh/3zh-18-130.mp3`);
  });
  it("none for an unusual code", () => {
    expect(audioUrl(115, "hailu", 3, "1-2a")).toBeUndefined();
  });
});

describe("clipUrl", () => {
  it("the dialect's audio site, year, level, code and clip", () => {
    expect(clipUrl(115, "raoping", 0, "1-4", "e0-1")).toBe("https://stellarator-studio.github.io/ciidien-audio-raoping/115/0/1-4-e0-1.mp3");
    expect(clipUrl(115, "sixian", 4, "18-130", "w2")).toBe("https://stellarator-studio.github.io/ciidien-audio-sixian/115/4/18-130-w2.mp3");
  });
});

describe("clipReaders — who reads an example each time", () => {
  it("四縣: 苗栗, then 六堆或美濃", () => {
    expect(clipReaders("sixian", [])).toEqual(["苗栗", "六堆或美濃"]);
  });
  it("饒平: 新竹, then the places its forms list apart", () => {
    expect(clipReaders("raoping", [{ hanzi: "藥仔", pinyin: "rhiog erˋ" }, { hanzi: "藥", pinyin: "rhiog", variety: "卓蘭" }, { hanzi: "藥仔", pinyin: "iog e^", variety: "平鎮" }])).toEqual(["新竹", "卓蘭", "平鎮"]);
    expect(clipReaders("raoping", [{ hanzi: "a", pinyin: "a" }, { hanzi: "b", pinyin: "b", variety: "卓蘭、平鎮" }])).toEqual(["新竹", "卓蘭、平鎮"]);
  });
  it("none for the other dialects", () => {
    expect(clipReaders("hailu", [])).toEqual([]);
  });
});

describe("exampleSuffix", () => {
  it("s for one example, s1… for several, none for 高級", () => {
    expect(exampleSuffix(0, 1, 0)).toBe("s");
    expect(exampleSuffix(2, 3, 1)).toBe("s2");
    expect(exampleSuffix(4, 1, 0)).toBeUndefined();
    expect(exampleSuffix(1, 2, 2)).toBeUndefined();
  });
});

describe("spokenReadings — as the recordings read them", () => {
  const spoken = (d: Parameters<typeof parseForms>[0], h: string, p: string) => spokenReadings(parseForms(d, h, p).forms);
  it("饒平: each variety's reading, the same one again", () => {
    expect(spoken("raoping", "發燒（作燒）【發燒／發燒（作燒）】", "fadˋ shauˇ(zogˋ shauˇ)【fadˋ sauˇ/fadˋ sauˇ(zogˋ sauˇ)】")).toEqual([
      "fadˋ shauˇ",
      "zogˋ shauˇ",
      "fadˋ sauˇ",
      "fadˋ sauˇ",
      "zogˋ sauˇ",
    ]);
  });
  it("饒平: a syllable's alternative reading", () => {
    expect(spoken("raoping", "醫院", "rhiˇ vienˊ(vienˋ)【rhiˇ ven/iˇ ien】")).toEqual(["rhiˇ vienˊ", "rhiˇ vienˋ", "rhiˇ ven", "iˇ ien"]);
  });
  it("四縣: synonym, then 南四縣", () => {
    expect(spoken("sixian", "血管（血筋）", "hiedˋ gonˋ (hiedˋ ginˊ)【hiadˋ gonˋ】【hiadˋ ginˊ】")).toEqual([
      "hiedˋ gonˋ",
      "hiedˋ ginˊ",
      "hiadˋ gonˋ",
      "hiadˋ ginˊ",
    ]);
  });
  it("a synonym read like the headword once", () => {
    expect(spoken("sixian", "颼颼滾（咻咻滾）", "xiu xiu gunˋ")).toEqual(["xiu xiu gunˋ"]);
  });
});

describe("splitRecording", () => {
  const readings = ["iˊ ien", "iˊ ian"];
  it("cuts at the longest pause", () => {
    const r = splitRecording(
      readings,
      [
        { start: 0, end: 0.61 },
        { start: 1.0, end: 1.1 },
        { start: 1.32, end: 2.72 },
        { start: 3.59, end: 4.1 },
      ],
      4.1,
    );
    expect(r.problem).toBeUndefined();
    expect(r.segments).toEqual([
      { reading: "iˊ ien", start: 0.53, end: 1.47 },
      { reading: "iˊ ian", start: 2.64, end: 3.74 },
    ]);
    expect(r.margin).toBeCloseTo(14);
  });
  it("a click at the end is not a reading", () => {
    const r = splitRecording(
      readings,
      [
        { start: 0, end: 0.5 },
        { start: 1.2, end: 2.2 },
        { start: 3, end: 4.44 },
      ],
      4.49,
    );
    expect(r.problem).toBeUndefined();
    expect(r.segments.map((s) => s.end)).toEqual([1.35, 3.15]);
  });
  it("not at a pause inside a reading, when the recording leaves one out (大埔 嘬水（啐水）)", () => {
    const r = splitRecording(
      ["zodˋ shui^", "zudˋ shui^"],
      [
        { start: 0, end: 0.15 },
        { start: 0.36, end: 0.83 },
        { start: 1.29, end: 1.5 },
      ],
      1.5,
    );
    expect(r.problem).toBe("a part too short for its syllables");
    expect(r.perSyllable).toBeCloseTo(0.105);
  });
  it("not when the pauses are alike", () => {
    const r = splitRecording(
      readings,
      [
        { start: 0.8, end: 1.3 },
        { start: 2, end: 2.45 },
      ],
      3,
    );
    expect(r.problem).toBe("pauses too alike");
    expect(r.segments).toEqual([]);
  });
  it("not with too few pauses", () => {
    expect(splitRecording(readings, [{ start: 0, end: 0.5 }], 2).problem).toBe("1 parts for 2 readings");
  });
  it("not when a part is far too short for its syllables", () => {
    const r = splitRecording(["a b c d", "e"], [{ start: 0.2, end: 1.2 }], 3);
    expect(r.problem).toBe("part lengths do not fit the syllables");
  });
});
