import { describe, expect, it } from "vitest";
import { applyGroupFixes, groupReadings, readingCorrespondence, readingSimilarity, type CharReading } from "../site/char-groups.ts";
import { learnCorrespondence, MIN_CHARS } from "../src/sound-correspondence.ts";

describe("groupReadings", () => {
  it("puts the readings of the same words together, one per dialect and place", () => {
    const rows: CharReading[] = [
      [0, 0, "hangˇ", [1, 2, 3, 4]],
      [0, 0, "hongˇ", [5, 6]],
      [1, 0, "hang", [1, 2, 3]],
      [1, 0, "hong", [5, 6]],
      [4, 0, "hangˋ", [2, 4]],
    ];
    expect(groupReadings(rows)).toEqual([
      { readings: [rows[0], rows[2], rows[4]], words: [2, 1, 3, 4] },
      { readings: [rows[1], rows[3]], words: [5, 6] },
    ]);
  });

  it("never puts two readings of one dialect and place in a group", () => {
    // 著 read cog and dauˇ in the same word: two groups all the same.
    const rows: CharReading[] = [
      [0, 0, "cog", [1, 2]],
      [0, 0, "dauˇ", [1, 3]],
      [1, 0, "chogˋ", [1, 2]],
    ];
    expect(groupReadings(rows).map((g) => g.readings.map((r) => r[2]))).toEqual([["cog", "chogˋ"], ["dauˇ"]]);
  });

  it("lets a reading that reads more of a group's words take another's seat there", () => {
    // Best pair first, dialect 1's a (one word) joins a0 before b, which reads most of the words.
    const rows: CharReading[] = [
      [0, 0, "a0", [3, 4]],
      [1, 0, "a1", [4]],
      [1, 0, "b1", [2, 3, 4, 5]],
      [2, 0, "a2", [1, 2, 3, 5]],
    ];
    const alike = (x: CharReading, y: CharReading) => (x[2][0] === y[2][0] ? 1 : 0.3);
    expect(groupReadings(rows, alike).map((g) => g.readings.map((r) => r[2]))).toEqual([["a0", "b1", "a2"], ["a1"]]);
  });

  it("lets a reading whose seat was taken join the group it shares most with", () => {
    // As above; a1 then goes with c2, c3, whose word 6 it reads.
    const rows: CharReading[] = [
      [0, 0, "a0", [3, 4]],
      [1, 0, "a1", [4, 6]],
      [1, 0, "b1", [2, 3, 4, 5]],
      [2, 0, "a2", [1, 2, 3, 5]],
      [2, 0, "c2", [6, 7]],
      [3, 0, "c3", [6, 7]],
    ];
    const alike = (x: CharReading, y: CharReading) => (x[2][0] === y[2][0] ? 1 : 0.3);
    expect(groupReadings(rows, alike).map((g) => g.readings.map((r) => r[2]))).toEqual([["a0", "b1", "a2"], ["a1", "c2", "c3"]]);
  });

  it("joins a place reading as its base first, keeps one reading otherwise apart", () => {
    // 行: 六堆 hangˇ (as 四縣) and iangˇ, whose one word 四縣 reads hangˇ.
    const rows: CharReading[] = [
      [0, 0, "hangˇ", [1, 2, 3]],
      [0, 1, "iangˇ", [3]],
      [0, 1, "hangˇ", [4]],
    ];
    expect(groupReadings(rows)).toEqual([
      { readings: [rows[0], rows[2]], words: [1, 2, 3, 4] },
      { readings: [rows[1]], words: [3] },
    ]);
  });

  it("leaves readings sharing no word apart", () => {
    const rows: CharReading[] = [
      [0, 0, "tai", [1]],
      [2, 0, "tauˋ", [2]],
    ];
    expect(groupReadings(rows)).toHaveLength(2);
  });

  it("keeps a place's alternatives of the same words in one group when they sound alike", () => {
    // 出: 詔安 chidˊ/chudˊ, both read for 出去, 出來 …
    const rows: CharReading[] = [
      [0, 0, "cudˋ", [1, 2, 3]],
      [4, 0, "chidˊ", [1, 2, 3]],
      [4, 0, "chudˊ", [1, 2]],
    ];
    expect(groupReadings(rows).map((g) => g.readings.map((r) => r[2]))).toEqual([["cudˋ", "chidˊ", "chudˊ"]]);
    // 值 四縣 ciid/dad: each goes with the other dialects' own sound
    const zhi: CharReading[] = [
      [0, 0, "ciid", [1, 2, 3]],
      [0, 0, "dad", [1, 2, 4]],
      [1, 0, "chidˋ", [1, 3]],
      [1, 0, "dadˋ", [2, 4]],
    ];
    const sim = (a: CharReading, b: CharReading) => (a[2].replace(/\W/g, "").replace("ch", "c").replace("ii", "i") === b[2].replace(/\W/g, "").replace("ch", "c").replace("ii", "i") ? 1 : 0.4);
    expect(groupReadings(zhi, sim).map((g) => g.readings.map((r) => r[2]))).toEqual([
      ["ciid", "chidˋ"],
      ["dad", "dadˋ"],
    ]);
  });

  it("puts a reading where most of a group reads its words, not where one reading does", () => {
    // 壞: 海陸, 饒平, 詔安 read 1–6 alike; 四縣 fai reads 1, 2 (with all three), faiˋ reads 7–9,
    // which only 詔安 reads with them, and 10 with 海陸 faiˊ.
    const rows: CharReading[] = [
      [1, 0, "fai+", [1, 2, 3, 4, 5, 6]],
      [3, 0, "faiˊ", [1, 2, 3, 4, 5, 6]],
      [4, 0, "fai", [1, 2, 3, 4, 7, 8, 9]],
      [0, 0, "faiˋ", [7, 8, 9, 10]],
      [0, 0, "fai", [1, 2]],
      [1, 0, "faiˊ", [10, 11]],
    ];
    expect(groupReadings(rows).map((g) => g.readings.map((r) => `${r[0]}${r[2]}`))).toEqual([
      ["0fai", "1fai+", "3faiˊ", "4fai"],
      ["0faiˋ", "1faiˊ"],
    ]);
  });
});

describe("readingSimilarity", () => {
  const dialects = [{ id: "sixian" as const }, { id: "hailu" as const }];
  // 四縣 陰平 ˊ goes with 海陸 陰平 ˋ in every word
  const chars: Record<string, CharReading[]> = {
    a: [[0, 0, "faˊ", [1]], [1, 0, "faˋ", [1]]],
    b: [[0, 0, "zungˊ", [2, 3]], [1, 0, "zhungˋ", [2, 3]]],
  };
  const sim = readingSimilarity(chars, dialects, () => "");

  it("weighs the same letters (spellings put alike) over other letters", () => {
    expect(sim([0, 0, "zungˊ", []], [1, 0, "zhungˋ", []])).toBe(1);
    expect(sim([0, 0, "zungˊ", []], [1, 0, "zongˋ", []])).toBeLessThan(1);
    expect(sim([0, 0, "zungˊ", []], [1, 0, "zongˋ", []])).toBeGreaterThan(sim([0, 0, "zungˊ", []], [1, 0, "fadˋ", []]));
  });

  it("weighs down tones the lists seldom pair", () => {
    expect(sim([0, 0, "faˊ", []], [1, 0, "faˊ", []])).toBeLessThan(1);
  });
});

describe("readingCorrespondence", () => {
  const dialects = [{ id: "sixian" as const }, { id: "hailu" as const }];
  // 四縣 saˊ with 海陸 shaˋ, 四縣 fuˇ with 海陸 fu, each in MIN_CHARS hanzi
  const chars: Record<string, CharReading[]> = {};
  for (let i = 0; i < MIN_CHARS; i++) {
    chars[`s${i}`] = [[0, 0, "saˊ", [i]], [1, 0, "shaˋ", [i]]];
    chars[`f${i}`] = [[0, 0, "fuˇ", [1000 + i]], [1, 0, "fu", [1000 + i]]];
  }
  const data = learnCorrespondence(chars, dialects, () => "");
  const { similarity, regular } = readingCorrespondence(data, dialects, () => "");

  it("learns the parts of two places' readings that go together", () => {
    expect(data.places["0|0>1|0"]).toMatchObject({ n: 2 * MIN_CHARS, I: { s: { sh: MIN_CHARS }, f: { f: MIN_CHARS } } });
  });

  it("scores readings by how their parts correspond, not by their letters", () => {
    expect(similarity([0, 0, "saˊ", []], [1, 0, "shaˋ", []])).toBe(1);
    expect(similarity([0, 0, "saˊ", []], [1, 0, "sa", []])).toBeLessThan(0.5);
    expect(similarity([0, 0, "fuˇ", []], [1, 0, "shaˋ", []])).toBeLessThan(0.1);
  });

  it("tells a reading that corresponds to none of its group's", () => {
    const group: CharReading[] = [[0, 0, "fuˇ", [1]], [1, 0, "shaˋ", [1]]];
    expect(regular(group[0]!, group)).toBe(false);
    const fits: CharReading[] = [[0, 0, "saˊ", [1]], [1, 0, "shaˋ", [1]]];
    expect(regular(fits[0]!, fits)).toBe(true);
    // a place without learnt correspondences: not known
    expect(regular([0, 1, "saˊ", [1]], [[0, 1, "saˊ", [1]], [1, 0, "shaˋ", [1]]])).toBeUndefined();
  });
});

describe("one sound in two tones of one (大埔 超陰平)", () => {
  const dialects = [{ id: "sixian" as const }, { id: "hailu" as const }, { id: "dabu" as const }];
  const { sameSound } = readingCorrespondence({ places: {}, tones: {} }, dialects, () => "");

  it("takes 超陰平 for 陰平, in the same place only", () => {
    expect(sameSound([2, 0, "siiˊ", []], [2, 0, "sii+", []])).toBe(true);
    expect(sameSound([2, 0, "siiˊ", []], [2, 0, "soˊ", []])).toBe(false);
    expect(sameSound([2, 0, "siiˊ", []], [2, 0, "siiˇ", []])).toBe(false);
    expect(sameSound([0, 0, "siiˊ", []], [2, 0, "sii+", []])).toBe(false);
  });

  it("groups them together, sharing no word or one (梳)", () => {
    const rows: CharReading[] = [
      [0, 0, "siiˊ", [106]],
      [1, 0, "soˋ", [106]],
      [1, 0, "siiˋ", [106]],
      [2, 0, "siiˊ", [106]],
      [2, 0, "sii+", [106]],
    ];
    const alike = (a: CharReading, b: CharReading) => (a[2].replace(/[ˊˇˋ^+]/, "") === b[2].replace(/[ˊˇˋ^+]/, "") ? 1 : 0.1);
    const groups = groupReadings(rows, alike, sameSound).map((g) => g.readings.map((r) => `${r[0]}${r[2]}`));
    expect(groups).toContainEqual(["0siiˊ", "1siiˋ", "2siiˊ", "2sii+"]);
  });
});

describe("groups apart that sound as one (step 6)", () => {
  // 胭: 饒平 of 胭脂水粉, the others of 胭脂, no word in common
  const rows: CharReading[] = [
    [0, 0, "ienˊ", [1]],
    [1, 0, "rhanˋ", [1]],
    [3, 0, "rhienˇ", [2]],
    [3, 0, "rhanˇ", [2]],
  ];
  const alike = (a: CharReading, b: CharReading) => (a[0] === 3 && a[2] === "rhanˇ") || (b[0] === 3 && b[2] === "rhanˇ") ? 0.1 : 1;

  it("joins them only when asked", () => {
    const names = (gs: ReturnType<typeof groupReadings>) => gs.map((g) => g.readings.map((r) => r[2]));
    expect(names(groupReadings(rows, alike))).toHaveLength(3);
    // step 7: rhanˇ, of 胭脂水粉 only, which the joined group reads, beside rhienˇ
    expect(names(groupReadings(rows, alike, undefined, true))).toEqual([["ienˊ", "rhanˋ", "rhienˇ", "rhanˇ"]]);
  });

  it("puts a place's reading left alone with the group that reads its words (step 7)", () => {
    // 掰: 饒平 beˇ of 掰禾頭 only, beside baiˇ of 閕掰, 掰禾頭
    const bai: CharReading[] = [
      [0, 0, "baiˊ", [1, 2]],
      [3, 0, "baiˇ", [1, 2]],
      [3, 0, "beˇ", [2]],
    ];
    const like = (a: CharReading, b: CharReading) => (a[2].startsWith("bai") && b[2].startsWith("bai") ? 1 : 0.1);
    expect(groupReadings(bai, like).map((g) => g.readings.map((r) => r[2]))).toEqual([["baiˊ", "baiˇ"], ["beˇ"]]);
    expect(groupReadings(bai, like, undefined, true).map((g) => g.readings.map((r) => r[2]))).toEqual([["baiˊ", "baiˇ", "beˇ"]]);
  });
});

describe("rare syllables (特殊 with a weaker correspondence)", () => {
  const dialects = [{ id: "sixian" as const }, { id: "hailu" as const }];
  // as above, and one hanzi read 四縣 siˊ (no other hanzi so), 海陸 shiˋ
  const chars: Record<string, CharReading[]> = { x: [[0, 0, "siˊ", [5000]], [1, 0, "shiˋ", [5000]]] };
  for (let i = 0; i < MIN_CHARS; i++) {
    chars[`s${i}`] = [[0, 0, "saˊ", [i]], [1, 0, "shaˋ", [i]]];
    chars[`f${i}`] = [[0, 0, "fuˇ", [1000 + i]], [1, 0, "fu", [1000 + i]]];
  }
  const data = learnCorrespondence(chars, dialects, () => "");
  const { rareSyllable } = readingCorrespondence(data, dialects, () => "");

  it("learns the syllables few hanzi of a place read", () => {
    expect(data.rare?.["0|0"]).toEqual(["s|i|陰平"]);
    expect(rareSyllable([0, 0, "siˊ", []])).toBe(true);
    expect(rareSyllable([0, 0, "saˊ", []])).toBe(false);
  });
});

describe("regrouping across the words (step 8)", () => {
  const names = (gs: ReturnType<typeof groupReadings>) => gs.map((g) => g.readings.map((r) => `${r[0]}${r[2]}`));

  it("keeps a reading where it corresponds as the lists mostly do (扶)", () => {
    // 詔安 fuˋ reads 扶核卵 with 六堆 puˇ and 扶扶插插 with all: it stays with fuˇ, fu …
    const rows: CharReading[] = [
      [0, 0, "fuˇ", [1]],
      [0, 0, "puˇ", [1]],
      [0, 1, "puˇ", [2]],
      [1, 0, "fu", [1]],
      [2, 0, "fuˇ", [1]],
      [3, 0, "fu", [1]],
      [4, 0, "fuˋ", [1, 2, 3]],
    ];
    const alike = (a: CharReading, b: CharReading) => (a[2][0] === b[2][0] ? 1 : a[0] === 4 || b[0] === 4 ? 0.65 : 0.3);
    expect(names(groupReadings(rows, alike, undefined, true, false, true))).toContainEqual(["0fuˇ", "1fu", "2fuˇ", "3fu", "4fuˋ"]);
  });

  it("puts a place's other layer apart, its alternative of the same layer in (負, 士)", () => {
    // 海陸 fuˇ and 饒平 fuˋ, 陰去, read 負責 as the others; 海陸 fu+ and 饒平 fuˊ, 陽去, too
    const rows: CharReading[] = [
      [0, 0, "fu", [1, 2]],
      [1, 0, "fuˇ", [1]],
      [1, 0, "fu+", [2]],
      [2, 0, "fuˋ", [1, 2]],
      [3, 0, "fuˊ", [1, 2]],
      [3, 0, "fuˋ", [1]],
    ];
    const layer = (r: CharReading) => (r[0] === 1 ? (r[2] === "fuˇ" ? "陰" : "陽") : r[0] === 3 ? (r[2] === "fuˋ" ? "陰" : "陽") : "");
    const alike = (a: CharReading, b: CharReading) => (!layer(a) || !layer(b) || layer(a) === layer(b) ? 1 : 0.3);
    const gs = names(groupReadings(rows, alike, undefined, true, false, true));
    expect(gs).toContainEqual(["1fuˇ", "3fuˋ"]);
  });
});

describe("applyGroupFixes", () => {
  const rows: CharReading[] = [
    [0, 0, "siiˊ", [1]],
    [1, 0, "siiˋ", [1]],
    [4, 0, "suˇ", [1]],
    [1, 0, "soˋ", [2]],
    [3, 0, "soˇ", [2]],
  ];
  const groups = [
    { readings: [rows[0]!, rows[1]!, rows[2]!], words: [1] },
    { readings: [rows[3]!, rows[4]!], words: [2] },
  ];
  const name = (r: CharReading) => `${r[0]} ${r[2]}`;
  const names = (gs: { readings: CharReading[] }[]) => gs.map((g) => g.readings.map(name));

  it("moves a reading, sets it alone, or puts it in a second group", () => {
    expect(names(applyGroupFixes(groups, [{ reading: "4 suˇ", to: "1 soˋ" }], name).groups)).toEqual([["0 siiˊ", "1 siiˋ"], ["1 soˋ", "3 soˇ", "4 suˇ"]]);
    expect(names(applyGroupFixes(groups, [{ reading: "4 suˇ", alone: true }], name).groups)).toEqual([["0 siiˊ", "1 siiˋ"], ["1 soˋ", "3 soˇ"], ["4 suˇ"]]);
    expect(names(applyGroupFixes(groups, [{ reading: "4 suˇ", also: "1 soˋ" }], name).groups)).toEqual([["0 siiˊ", "1 siiˋ", "4 suˇ"], ["1 soˋ", "3 soˇ", "4 suˇ"]]);
  });

  it("tells the exceptions, and passes over readings not there", () => {
    const { groups: gs, odd } = applyGroupFixes(groups, [{ reading: "4 suˇ", odd: true }, { reading: "9 x", to: "1 soˋ" }], name);
    expect(names(gs)).toEqual(names(groups));
    expect([...odd].map(name)).toEqual(["4 suˇ"]);
  });
});
