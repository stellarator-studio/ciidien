import { describe, expect, it } from "vitest";
import { indexBatches, readings, search, Searcher, UNLEVELED } from "../site/search.ts";
import type { SiteIndex } from "../src/site-data.ts";

const buildIndex = (index: SiteIndex) => [...indexBatches(index, Infinity)].flat();

describe("search readings", () => {
  it("expands per-syllable and whole-form alternatives", () => {
    expect(readings("shed/shid vudˋ", 2)).toEqual([" shed vud ", " shid vud "]);
    expect(readings("lo^ sid/lo^ siid", 2)).toEqual([" lo sid ", " lo siid "]);
    expect(readings("nai eˋ / lai/nai eˊ", 2)).toEqual([" nai e ", " lai e ", " nai e "]);
  });

  it("a reading with no alternatives is one toneless reading", () => {
    expect(readings("Fad  seuˊ，ngiadˋ", 3)).toEqual([" fad seu ngiad "]);
  });
});

describe("level filter", () => {
  const index = {
    year: 115,
    built: "",
    dialects: [{ id: "sixian", name: "四縣" }],
    levels: ["基礎級", "初級"],
    categories: ["1人體"],
    pos: ["動詞", "名詞"],
    chunkSize: 100,
    sources: [],
    concepts: [[1, "1-1", 0, "發燒", [0]]],
    words: [
      [1, "發燒", 0, [[0, "fad seuˊ"]], [], [0]],
      [2, "發熱", 0, [[0, "fad ngiadˋ"]], [], []],
    ],
    aliases: [],
    varieties: {},
    varietyRows: [],
    errataYears: [],
    snapshots: [],
  } as SiteIndex;
  const items = buildIndex(index);
  const found = (lv: number[]) => search(items, "發", new Set(lv), new Set()).hits.map((h) => h.word[1]);

  it("keeps words without a level only when UNLEVELED is selected", () => {
    expect(found([])).toEqual(["發燒", "發熱"]);
    expect(found([1])).toEqual(["發燒"]);
    expect(found([UNLEVELED])).toEqual(["發熱"]);
    expect(found([0, UNLEVELED])).toEqual(["發熱"]);
  });

  it("a local variety's headword has the concept's level", () => {
    const withVariety = { ...index, varietyRows: [[0, 0, 2, 2, "fad ngiad", 1]] } as SiteIndex;
    const hits = search(buildIndex(withVariety), "發", new Set([1]), new Set()).hits.map((h) => h.word[1]);
    expect(hits).toEqual(["發燒", "發熱"]);
  });
});

describe("typing", () => {
  const index = {
    year: 115,
    built: "",
    dialects: [{ id: "sixian", name: "四縣" }, { id: "hailu", name: "海陸" }],
    levels: ["基礎級", "初級"],
    categories: ["1人體"],
    pos: ["動詞", "名詞"],
    chunkSize: 100,
    sources: [],
    concepts: [
      [0, "1-1", 0, "發燒", [0]],
      [1, "1-2", 0, "肚子", [1]],
    ],
    words: [
      [1, "發燒", 0, [[0, "fad seuˊ"], [1, "fad shauˋ"]], [], [0, 1]],
      [2, "發熱", 0, [[0, "fad ngiadˋ"]], [], []],
      [3, "肚屎", 1, [[0, "duˋ siiˋ"]], [[1, "肚笥"]], [0, 1]],
    ],
    aliases: [],
    varieties: {},
    varietyRows: [],
    errataYears: [],
    snapshots: [],
  } as SiteIndex;
  const items = buildIndex(index);

  it("narrowing a query gives what a fresh search gives", () => {
    for (const [lv, ds] of [[[], []], [[0], []], [[], [1]]] as number[][][]) {
      const s = new Searcher(items);
      for (const q of ["f", "fa", "fad", "fad s", "fad sh", "fa", "肚", "肚笥", "發", "發燒", "燒"]) {
        const ids = (r: ReturnType<typeof search>) => r.hits.map((h) => [h.word[0], h.score, h.via]);
        expect(ids(s.search(q, new Set(lv), new Set(ds))), q).toEqual(ids(search(items, q, new Set(lv), new Set(ds), Infinity)));
      }
    }
  });

  it("the index built in batches is the whole index", () => {
    expect([...indexBatches(index, 2)].map((b) => b.length)).toEqual([2, 1]);
    expect([...indexBatches(index, 2)].flat()).toEqual(items);
  });
});
