import { describe, expect, it } from "vitest";
import type { DetailEntry, SiteForm } from "../src/site-data.ts";
import { addReadings, alsoReadings } from "../site/also.ts";

const entry = (d: number, forms: SiteForm[]): DetailEntry => [d, forms, "", [], [], "", ["", ""]];

describe("alsoReadings", () => {
  it("adds the forms of a dialect or variety without a reading, and the readings the word lacks", () => {
    const own = new Map<number, SiteForm[]>([
      [1, [["最尾", "zuiˇ/zuiˊ muiˋ", "", 0]]],
      [3, [["最尾", "zui muiˇ", "", 0]]],
    ]);
    const { forms, readings } = alsoReadings("最尾", own, [
      entry(1, [["尾後", "muiˋ heu", "", 0], ["最尾", "zuiˇ muiˋ", "", 1]]),
      entry(2, [["最尾", "zuiˋ muiˊ", "", 1]]),
      entry(3, [["最尾", "zuiˊ muiˇ", "", 1], ["最尾", "zuiˇ muiˋ", "卓蘭", 1]]),
    ]);
    expect(forms).toEqual(new Map([[2, [["最尾", "zuiˋ muiˊ", "", 0]]], [3, [["最尾", "zuiˇ muiˋ", "卓蘭", 0]]]]));
    expect(readings).toEqual(new Map([[3, [["", ["zuiˊ muiˇ"]]]]]));
    expect(own.get(2)).toEqual([["最尾", "zuiˋ muiˊ", "", 0]]);
  });

  it("adds readings the word lacks as 又音", () => {
    const { forms, readings } = alsoReadings("對", new Map([[0, [["對", "dui", "", 0]]]]), [entry(0, [["對", "di/dui", "", 1]])]);
    expect(forms.size).toBe(0);
    expect(readings).toEqual(new Map([[0, [["", ["di"]]]]]));
    expect(addReadings("對", [["對", "dui", "", 0], ["對", "dui", "南四縣", 0]], [["", ["di"]]])).toEqual([
      ["對", "dui/di", "", 0],
      ["對", "dui", "南四縣", 0],
    ]);
    expect(addReadings("長", [["長", "congˇ gianˊ", "", 0]], [["", ["denˊ songˇ"]]])[0]![1]).toBe("congˇ gianˊ / denˊ songˇ");
  });
});
