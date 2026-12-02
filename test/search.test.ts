import { describe, expect, it } from "vitest";
import { readings } from "../site/search.ts";

describe("search readings", () => {
  it("expands per-syllable and whole-form alternatives", () => {
    expect(readings("shed/shid vudˋ", 2)).toEqual([" shed vud ", " shid vud "]);
    expect(readings("lo^ sid/lo^ siid", 2)).toEqual([" lo sid ", " lo siid "]);
    expect(readings("nai eˋ / lai/nai eˊ", 2)).toEqual([" nai e ", " lai e ", " nai e "]);
  });
});
