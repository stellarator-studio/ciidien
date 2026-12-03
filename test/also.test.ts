import { describe, expect, it } from "vitest";
import type { DetailEntry, SiteForm } from "../src/site-data.ts";
import { addReadings, pinyinAlternatives, splitAlso } from "../site/also.ts";

const entry = (d: number, forms: SiteForm[]): DetailEntry => [d, forms, "", [], [], "", ["", ""]];

describe("pinyinAlternatives", () => {
  it("expands per-syllable and whole-form alternatives, tones kept", () => {
    expect(pinyinAlternatives("zuiˇ/zuiˊ muiˋ")).toEqual(["zuiˇ muiˋ", "zuiˊ muiˋ"]);
    expect(pinyinAlternatives("lo^ sid/lo^ siid")).toEqual(["lo^ sid", "lo^ siid"]);
    expect(pinyinAlternatives("nai eˋ / lai eˊ")).toEqual(["nai eˋ", "lai eˊ"]);
  });
});

describe("splitAlso", () => {
  it("merges readings that agree or add a dialect or variety, keeps conflicting ones", () => {
    const own = new Map<number, SiteForm[]>([
      [1, [["最尾", "zuiˇ/zuiˊ muiˋ", "", 0]]],
      [3, [["最尾", "zui muiˇ", "", 0]]],
    ]);
    const { merged, kept } = splitAlso("最尾", own, [
      entry(1, [["尾後", "muiˋ heu", "", 0], ["最尾", "zuiˇ muiˋ", "", 1]]),
      entry(2, [["最尾", "zuiˋ muiˊ", "", 1]]),
      entry(3, [["最尾", "zuiˊ muiˇ", "", 1], ["最尾", "zuiˇ muiˋ", "卓蘭", 1]]),
    ]);
    expect(merged).toEqual(
      new Map([
        [1, []],
        [2, [["最尾", "zuiˋ muiˊ", "", 0]]],
        [3, [["最尾", "zuiˇ muiˋ", "卓蘭", 0]]],
      ]),
    );
    expect(kept).toEqual(new Map([[3, [["最尾", "zuiˊ muiˇ", "", 1]]]]));
    expect(own.get(2)).toEqual([["最尾", "zuiˋ muiˊ", "", 0]]);
  });

  it("adds readings the word lacks as 又音 when they share one", () => {
    const { merged, extraReadings, kept } = splitAlso("對", new Map([[0, [["對", "dui", "", 0]]]]), [entry(0, [["對", "di/dui", "", 1]])]);
    expect(merged).toEqual(new Map([[0, []]]));
    expect(extraReadings).toEqual(new Map([[0, [["", ["di"]]]]]));
    expect(kept.size).toBe(0);
    expect(addReadings("對", [["對", "dui", "", 0], ["對", "dui", "南四縣", 0]], [["", ["di"]]])).toEqual([
      ["對", "dui/di", "", 0],
      ["對", "dui", "南四縣", 0],
    ]);
    expect(addReadings("長", [["長", "congˇ gianˊ", "", 0]], [["", ["denˊ songˇ"]]])[0]![1]).toBe("congˇ gianˊ / denˊ songˇ");
  });

  it("keeps a form sharing no reading with the word", () => {
    const { merged, kept } = splitAlso("勼筋", new Map([[3, [["勼筋", "giu^ ginˇ", "卓蘭", 0]]]]), [entry(3, [["勼筋", "giuˋ ginˇ", "卓蘭", 1]])]);
    expect(merged.size).toBe(0);
    expect(kept.get(3)).toEqual([["勼筋", "giuˋ ginˇ", "卓蘭", 1]]);
  });
});
