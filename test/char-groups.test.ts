import { describe, expect, it } from "vitest";
import { groupReadings, readingSimilarity, type CharReading } from "../site/char-groups.ts";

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
