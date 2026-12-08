import { describe, expect, it } from "vitest";
import { conceptHistory, coveredBefore, type HistoryContext, type HistoryInput, type Version } from "../site/history.ts";
import { branchesOf, buildHistory, changedFields, hanziSwaps, replacedWords, rewrittenForms, sameSound, splitsOf, wordingsApart } from "../src/history.ts";
import type { Link } from "../src/link.ts";
import type { Entry } from "../src/model.ts";
import type { SiteHistoryStep, Snapshot } from "../src/site-data.ts";

const entry = (headword: string, pinyin: string): Entry => ({
  year: 115,
  dialect: "sixian",
  level: 0,
  code: "2-8",
  category: "",
  pos: [],
  forms: [{ hanzi: headword.replace(/[（(].*$/, ""), pinyin }],
  gloss: "",
  examples: [],
  note: "",
  raw: { headword, pinyin },
});

describe("changedFields", () => {
  it("counts spacing only as 格式 (6)", () => {
    expect(changedFields(entry("緊張", "ginˋ  zongˊ"), entry("緊張", "ginˋ zongˊ"))).toEqual([[1, 6]]);
    expect(changedFields(entry("血", "hang fiedˋ (hiedˋ)"), entry("血", "hang fiedˋ(hiedˋ)"))).toEqual([[1, 6]]);
    expect(changedFields(entry("緊張", "ginˋ zongˊ"), entry("緊張", "ginˋ zong"))).toEqual([[1, 0]]);
  });

  it("counts punctuation only as 格式 (6)", () => {
    expect(changedFields(entry("屋簷(簷脣)", "a"), entry("屋簷（簷脣）", "a"))).toEqual([[0, 6]]);
    expect(changedFields(entry("袋（衫袋）", "a"), entry("袋（衫袋、褲袋）", "a"))).toEqual([[0, 0]]);
    expect(changedFields(entry("係無", "a"), entry("係無?", "a"))).toEqual([[0, 6]]);
    expect(changedFields(entry("袋", "a/b"), entry("袋", "a、b"))).toEqual([[1, 0]]);
    expect(changedFields(entry("...年生", "...b"), entry("…年生", "…b"))).toEqual([
      [0, 6],
      [1, 6],
    ]);
    const gloss = (g: string): Entry => ({ ...entry("封", "fungˊ"), gloss: g });
    expect(changedFields(gloss("封(量詞)。"), gloss("封（量詞）"))).toEqual([[2, 6]]);
    expect(changedFields(gloss("袋子、口袋"), gloss("袋子；口袋"))).toEqual([[2, 6]]);
    expect(changedFields(gloss("漲10%"), gloss("漲10"))).toEqual([[2, 0]]);
  });

  const withEx = (headword: string, pinyin: string, ...texts: string[]): Entry => ({
    ...entry(headword, pinyin),
    examples: texts.map((text) => ({ text, translation: "" })),
  });
  it("counts hanzi swapped one for one as 更改用字 (4)", () => {
    // headword read the same, examples with it
    expect(changedFields(withEx("濞水", "pi suiˋ", "流濞水。"), withEx("鼻水", "pi suiˋ", "流鼻水。"))).toEqual([
      [0, 4],
      [3, 4],
    ]);
    // examples only
    expect(changedFields(withEx("好", "hoˋ", "異好。", "好"), withEx("好", "hoˋ", "已好。", "好"))).toEqual([[3, 4]]);
  });
  it("counts translations with the same swaps as 更改用字, other edits not", () => {
    const ex = (text: string, translation: string): Entry => ({ ...entry("舀", "iauˋ"), examples: [{ text, translation }] });
    expect(changedFields(ex("舀一杓水", "舀一杓水"), ex("舀一勺水", "舀一勺水"))).toEqual([
      [3, 4],
      [4, 4],
    ]);
    expect(changedFields(ex("舀一杓水", "舀一瓢水"), ex("舀一勺水", "舀一匙水"))).toEqual([
      [3, 4],
      [4, 0],
    ]);
  });
  it("counts an example swap only between hanzi read the same, given readings", () => {
    const sound = sameSound(new Map([[115, [withEx("已經", "i^ gin"), withEx("異", "i"), withEx("去", "hi"), withEx("都", "du")]]]));
    expect(sound("sixian", "異", "已")).toBe(true);
    expect(sound("sixian", "去", "都")).toBe(false);
    expect(sound("sixian", "去", "䟘")).toBe(false);
    expect(changedFields(withEx("好", "hoˋ", "異好。"), withEx("好", "hoˋ", "已好。"), sound)).toEqual([[3, 4]]);
    expect(changedFields(withEx("好", "hoˋ", "去食。"), withEx("好", "hoˋ", "都食。"), sound)).toEqual([[3, 0]]);
  });
  it("does not count a word written anew or other edits as 更改用字", () => {
    // read otherwise: another word, and its examples change with it
    expect(changedFields(withEx("嗶嗶跳", "bid bid tiauˇ", "嗶嗶跳。"), withEx("蹦蹦跳", "bangˋ bangˋ tiauˇ", "蹦蹦跳。"))).toEqual([
      [0, 3],
      [1, 0],
      [3, 0],
    ]);
    // a character added, punctuation changed
    expect(changedFields(withEx("好", "hoˋ", "異好。"), withEx("好", "hoˋ", "異好，"))).toEqual([[3, 6]]);
    expect(changedFields(withEx("好", "hoˋ", "異好。當好。"), withEx("好", "hoˋ", "異好。", "當好。"))[0]).toEqual([3, 6]);
    expect(changedFields(withEx("好", "hoˋ", "好。"), withEx("好", "hoˋ", "盡好。"))).toEqual([[3, 0]]);
  });

  it("does not count another word as 更改用字, though the reading was left or both wordings were there", () => {
    const [was, stale, fixed] = [entry("弇塞塞", "kem^ sedˊ sedˊ"), entry("弇密密", "kem^ sedˊ sedˊ"), entry("弇密密", "kem^ meedˋ meedˋ")];
    const link = (from: Entry, to: Entry): Link => ({ from, to, rule: "same place", kind: "same", merged: false });
    const replaced = replacedWords(new Map([[109, [link(was, stale)]], [110, [link(stale, fixed)]]]));
    expect([...replaced]).toEqual([stale]);
    expect(changedFields(was, stale)).toEqual([[0, 4]]);
    expect(changedFields(was, stale, undefined, undefined, replaced)).toEqual([[0, 3]]);
    const both = (...hs: string[]): Entry => ({ ...entry(`${hs[0]}（${hs[1]}）`, "vanˇ fugˋ"), forms: hs.map((hanzi) => ({ hanzi, pinyin: "vanˇ fugˋ" })) });
    expect(changedFields(both("還福", "完福"), both("完福", "還福"))[0]![1]).not.toBe(4);
  });

  it("marks a field the earlier list does not publish as 5, not added", () => {
    const earlier: Entry = { ...withEx("好", "hoˋ", "好。"), year: 111 };
    const later: Entry = { ...earlier, year: 112, pos: ["形容詞"], gloss: "美好。", examples: [{ text: "好。", translation: "好。" }] };
    const unpublished = (e: Entry) => (e.year === 111 ? (["pos", "translations"] as const) : undefined);
    expect(changedFields(earlier, later, undefined, unpublished)).toEqual([
      [2, 1],
      [4, 5],
      [5, 5],
    ]);
    expect(changedFields(earlier, later)).toEqual([
      [2, 1],
      [4, 1],
      [5, 1],
    ]);
  });
});

describe("hanziSwaps", () => {
  it("gives the swapped hanzi, or nothing", () => {
    expect(hanziSwaps("摞摞仔", "犖犖仔")).toEqual([
      ["摞", "犖"],
      ["摞", "犖"],
    ]);
    expect(hanziSwaps("好", "好")).toBeUndefined();
    expect(hanziSwaps("好。", "好，")).toBeUndefined();
    expect(hanziSwaps("好", "好仔")).toBeUndefined();
  });
});

describe("coveredBefore", () => {
  // A year without 大埔 (dialect 2) 基礎級 or 初級.
  const snaps: Snapshot[] = [
    [112, [0, 1, 4], [[0, 2], [1, 2]]],
    [114, [0, 1]],
  ];
  it("asks whether the dialect's list of the level was published before", () => {
    expect(coveredBefore(snaps, 114, 0, 0)).toBe(true);
    expect(coveredBefore(snaps, 114, 0, 2)).toBe(false);
    expect(coveredBefore(snaps, 114, 4, 2)).toBe(true);
    expect(coveredBefore(snaps, 112, 0, 0)).toBe(false);
  });
});

describe("conceptHistory", () => {
  const ctx: HistoryContext = {
    year: 109,
    levelName: (l) => ["基礎級", "初級", "中級", "中高級", "高級"][l]!,
    dialectName: (d) => ["四縣", "海陸", "大埔", "饒平", "詔安"][d]!,
    snapshots: [[108, [3]], [109, [3]]],
    editions: [[108], [109]],
  };
  const version = (d: number): Version => ({ d, raw: ["頂香火", "x"], gloss: "", examples: [], pos: [], note: "" });
  const step = (code: string, merged = 0): SiteHistoryStep => [-1, 108, 3, code, merged, [], ["頂香火", "x"]];
  const input = (steps: SiteHistoryStep[][]): HistoryInput => ({ level: 3, code: "11-64", entries: steps.map((s, d) => ({ version: version(d), steps: s })) });
  const text = (s: string) => s.replace(/<[^>]+>/g, "");

  it("counts a word other dialects had under another code as merged, for those that had it there", () => {
    const { records, links } = conceptHistory(input([[step("11-64")], [step("11-63")], [step("11-64")], [step("11-64")], [step("11-63")]]), ctx);
    const r = records.find((x) => x.place.year === 109)!;
    expect(r.items.map((x) => [x.of, text(x.html), x.subs])).toEqual([
      [[1, 4], "合併：108 年度・中高級 11-63（海陸、詔安）、11-64（四縣、大埔、饒平）（無更動）", ["合併"]],
    ]);
    expect([...r.dialects]).toEqual([1, 4]);
    expect(links.map((l) => `${l.from.code} → ${l.to.code}`)).toEqual(["11-64 → 11-64", "11-63 → 11-64"]);
  });

  it("the code it stayed at is the main line, though more dialects come from the other", () => {
    const { links } = conceptHistory(input([[step("11-63")], [step("11-63")], [step("11-64")]]), ctx);
    expect(links.map((l) => l.from.code)).toEqual(["11-64", "11-63"]);
  });

  it("a word all dialects had under another code only moved; two entries of a dialect are merged", () => {
    const moved = conceptHistory(input([[step("11-63")], [step("11-63")]]), ctx).records[0]!;
    expect(moved.items.map((x) => x.subs)).toEqual([["換編號"]]);
    const merged = conceptHistory(input([[step("11-64"), step("11-70", 1)]]), ctx).records[0]!;
    expect(merged.items.map((x) => text(x.html))).toEqual(["合併：108 年度・中高級 11-64、11-70（無更動）"]);
  });

  it("a merge into another code is 換編號 too, one from another level 換級別 only", () => {
    const merge = (steps: SiteHistoryStep[][]) => conceptHistory(input(steps), ctx).records[0]!.items.map((x) => [text(x.html), x.subs]);
    expect(merge([[step("11-62")], [step("11-63")]])).toEqual([
      ["合併：108 年度・中高級 11-62（四縣）、11-63（海陸） → 中高級 11-64（無更動）", ["合併", "換編號"]],
    ]);
    const high: SiteHistoryStep = [-1, 108, 4, "3-72", 0, [], ["頂香火", "x"]];
    expect(merge([[step("11-64")], [high]])).toEqual([["合併：108 年度・中高級 11-64（四縣）、高級 3-72（海陸）（無更動）", ["合併", "換級別"]]]);
    expect(merge([[step("11-63")], [high]])[0]![1]).toEqual(["合併", "換級別"]);
  });

  it("names the entries one was split into", () => {
    const split: SiteHistoryStep = [-1, 108, 3, "11-64", 0, [], ["頂香火", "x"], [[3, "11-64", [["頂香火", 5]], [0], 1], [3, "11-65", [["插", 7]], [0]]]];
    const [item] = conceptHistory(input([[split]]), ctx).records[0]!.items;
    expect(item!.subs).toEqual(["分割"]);
    expect(text(item!.html)).toBe("分割：108 年度・中高級 11-64 → 中高級 11-64、11-65「插」");
    expect(item!.html).toContain("w/7");
    expect(item!.of).toEqual([0]);
  });

  it("names the dialects that went on elsewhere; a split for those that moved", () => {
    const into: SiteHistoryStep[7] = [[3, "11-64", [["頂香火", 5]], [1]], [3, "11-70", [["頂香爐", 6]], [0, 2], 1]];
    const at = (code: string): SiteHistoryStep => [-1, 108, 3, code, 0, [], ["頂香火", "x"], into];
    const moved = conceptHistory(input([[at("11-70")]]), ctx).records[0]!;
    expect(moved.items.map((x) => [text(x.html), x.of, x.subs])).toEqual([
      ["分割：108 年度・中高級 11-70 → 中高級 11-64（海陸）、11-70「頂香爐」（四縣、大埔）", [0], ["分割", "換編號"]],
    ]);
    const stays = conceptHistory(input([[at("11-64")]]), ctx).records[0]!;
    expect([stays.items[0]!.of, stays.items[0]!.subs, [...stays.classes]]).toEqual([[], ["分割"], ["attr"]]);
  });

  it("has a split entry whole, and where its other dialects went", () => {
    // 109 11-64 (四縣) and, left, 11-70 (海陸) ← 108 11-64 ← 107
    const old = (year: number, parent: number): SiteHistoryStep => [parent, year, 3, "11-64", 0, [], ["頂香火", "x"]];
    const steps = [old(108, -1), old(107, 0)];
    const left = { place: { year: 109, level: 3, code: "11-70" }, word: ["頂香爐", 6] as [string, number], version: { ...version(1), raw: ["頂香爐", "y"] as [string, string] }, steps };
    const h = conceptHistory({ ...input([steps]), branches: [left] }, ctx);
    expect(h.past.map((p) => [p.place.year, p.versions.map((v) => v.d)])).toEqual([[108, [0, 1]], [107, [0, 1]]]);
    expect(h.departures.map((x) => [x.from.year, x.to.code, [...x.words], [...x.dialects]])).toEqual([[108, "11-70", [["頂香爐", 6]], [1]]]);
    expect(h.links).toHaveLength(2);
    // A dialect whose own entry became both is there once.
    const both = conceptHistory({ ...input([steps]), branches: [{ ...left, version: version(0) }] }, ctx);
    expect(both.past.map((p) => p.versions.length)).toEqual([1, 1]);
    expect(both.departures).toHaveLength(1);
  });

  it("what was split off is no merge where it went, and leaves from the main place only", () => {
    // 108 11-70 (四縣, 海陸) → 11-70 and, of 海陸, 11-64, which had 11-64 in both.
    const into: SiteHistoryStep[7] = [[3, "11-64", [["頂香火", 5]], [1]], [3, "11-70", [["頂香爐", 6]], [0], 1]];
    const off: SiteHistoryStep = [-1, 108, 3, "11-70", 1, [], ["頂香火", "x"], into];
    const main: SiteHistoryStep = [-1, 108, 3, "11-70", 0, [], ["頂香爐", "y"], into];
    const left = { place: { year: 109, level: 3, code: "11-70" }, word: ["頂香爐", 6] as [string, number], version: { ...version(0), raw: ["頂香爐", "y"] as [string, string] }, steps: [main] };
    const h = conceptHistory({ ...input([[step("11-64")], [step("11-64"), off]]), branches: [left] }, ctx);
    expect(h.links.map((l) => [l.from.code, l.aside])).toEqual([["11-64", false], ["11-70", true]]);
    expect(h.records[0]!.items.map((x) => [x.of, text(x.html), x.subs])).toEqual([
      [[0, 1], "沿用 108 年度（無更動）", undefined],
      [[1], "分割：108 年度・中高級 11-70 → 中高級 11-64（海陸）、11-70「頂香爐」（四縣）", ["分割"]],
    ]);
    // The entry it was split off from whole, but not where that went on.
    expect(h.past.find((p) => p.place.code === "11-70")!.versions.map((v) => v.d)).toEqual([0, 1]);
    expect(h.departures).toEqual([]);
  });

  it("names another word's entry it was split off from, without its history", () => {
    const off: SiteHistoryStep = [-1, 108, 3, "11-84", 1, [], ["腎家", "y"], [[3, "11-64", [["頂香火", 5]], [0]], [3, "11-84", [["腎家", 9]], [0], 1]]];
    const h = conceptHistory({ ...input([[step("11-64"), off]]), word: { forms: ["頂香火"], idOf: (x) => (x === "腎家" ? 9 : undefined) } }, ctx);
    expect(h.links.map((l) => l.from.code)).toEqual(["11-64"]);
    expect(h.arrivals.map((x) => [x.from.code, [...x.words], [...x.dialects]])).toEqual([["11-84", [["腎家", 9]], [0]]]);
  });

  it("has only the entries a word is in, back to the one it took the place of", () => {
    const at = (parent: number, year: number, code: string, head: string, merged = 0): SiteHistoryStep => [parent, year, 3, code, merged, [], [head, "x"]];
    const of = (form: string, ...steps: SiteHistoryStep[][]) => {
      const h = conceptHistory({ ...input(steps), word: { forms: [form], idOf: () => undefined } }, ctx);
      return [h.past.map((p) => `${p.place.year} ${p.place.code}`), h.arrivals.map((x) => [x.from.year, [...x.words.keys()], x.how])];
    };
    // Merged with another word: that entry only.
    expect(of("頂香火", [at(-1, 108, "11-64", "頂香火"), at(-1, 108, "11-70", "腎", 1), at(1, 107, "11-70", "腎")])).toEqual([["108 11-64"], [[108, ["腎"], "合併"]]]);
    // Another wording before: the last entry with that, no earlier.
    expect(of("頂香火", [at(-1, 108, "11-64", "靴筒"), at(0, 107, "11-64", "靴筒")])).toEqual([[], [[108, ["靴筒"], undefined]]]);
    // Had the word before that: all between.
    expect(of("頂香火", [at(-1, 108, "11-64", "靴筒"), at(0, 107, "11-64", "頂香火")])).toEqual([["108 11-64", "107 11-64"], []]);
    // Not told from the headwords: everything.
    expect(of("…町", [at(-1, 108, "11-64", "靴筒")])).toEqual([["108 11-64"], []]);
  });

  it("leaves another word's earlier versions to its own page", () => {
    const other: SiteHistoryStep = [-1, 108, 3, "11-84", 0, [[0, 3]], ["弇塞塞", "y"]];
    const c = input([[step("11-64")], [other]]);
    const years = (word?: HistoryInput["word"]) => conceptHistory({ ...c, word }, ctx).links.map((l) => l.from.code);
    expect(years()).toEqual(["11-64", "11-84"]);
    expect(years({ forms: ["頂香火"], idOf: (h) => (h === "弇塞塞" ? 13898 : undefined) })).toEqual(["11-64"]);
  });
});

describe("rewrittenForms", () => {
  const of = (...forms: Entry["forms"]): Entry => ({ ...entry(forms[0]!.hanzi, forms[0]!.pinyin), forms });

  it("a wording read the same with hanzi swapped, whatever else changed", () => {
    const now = of({ hanzi: "冷著", pinyin: "langˊ doˋ" }, { hanzi: "凍著", pinyin: "dung doˋ" });
    expect(rewrittenForms(of({ hanzi: "寒著", pinyin: "honˇ doˋ" }, { hanzi: "凍着", pinyin: "dung doˋ" }), now)).toEqual([["凍着", "凍著"]]);
    // Read otherwise, tones included; or kept.
    expect(rewrittenForms(of({ hanzi: "凍着", pinyin: "dungˊ doˋ" }), now)).toEqual([]);
    expect(rewrittenForms(of({ hanzi: "凍著", pinyin: "dung doˋ" }), now)).toEqual([]);
    // One of its readings is enough, ˆ being ^.
    expect(rewrittenForms(of({ hanzi: "打渾", pinyin: "da\u02C6 von" }), of({ hanzi: "打完", pinyin: "da^ von/van" }))).toEqual([["打渾", "打完"]]);
  });

  it("in every place that had it", () => {
    const was = of({ hanzi: "佢兜", pinyin: "gi deuˇ" }, { hanzi: "佢兜", pinyin: "giˋ denˇ", variety: "卓蘭" });
    expect(rewrittenForms(was, of({ hanzi: "佢兜人", pinyin: "gi deuˇ ngin" }, { hanzi: "佢等", pinyin: "giˋ denˇ", variety: "卓蘭" }))).toEqual([]);
  });
});

describe("wordingsApart", () => {
  it("two wordings of one entry read otherwise, not two writings of a reading or tone", () => {
    const of = (...forms: Entry["forms"]): Entry => ({ ...entry(forms[0]!.hanzi, forms[0]!.pinyin), forms });
    const d = of({ hanzi: "x", pinyin: "x" }).dialect;
    expect([...wordingsApart([of({ hanzi: "幾久", pinyin: "gidˋ giuˋ" }, { hanzi: "一久", pinyin: "idˋ giuˋ", variety: "六堆" })])]).toEqual([`${d}|幾久|一久`, `${d}|一久|幾久`]);
    expect([...wordingsApart([of({ hanzi: "桔醬", pinyin: "gidˋ jiong" }, { hanzi: "橘醬", pinyin: "gidˋ jiong" })])]).toEqual([]);
    expect([...wordingsApart([of({ hanzi: "藥坊", pinyin: "iog fongˊ" }, { hanzi: "藥房", pinyin: "iog fongˇ" })])]).toEqual([]);
  });
});

describe("splitsOf", () => {
  const at = (dialect: Entry["dialect"], year: number, code: string, hanzi: string): Entry => ({ ...entry(hanzi, "x"), dialect, year, level: 4, code, gloss: "形容生氣的樣子。" });
  const links = (year: number) => {
    const from = [at("sixian", year, "2-78", "譴呲呲仔"), at("zhaoan", year, "2-78", "氣勃勃")];
    const to = [at("sixian", year + 2, "2-78", "譴呲呲仔"), at("zhaoan", year + 2, "2-63", "氣勃勃")];
    return from.map((f, i) => ({ from: f, to: to[i]!, rule: "same word", merged: false }) as Link);
  };
  const codes = (year: number) => [...splitsOf(links(year)).values()].map((es) => es.map((e) => e.code));

  it("a list entry whose dialects went on at different codes, not in the years each had its own", () => {
    expect(codes(113)).toEqual([["2-78", "2-63"], ["2-78", "2-63"]]);
    expect(codes(107)).toEqual([]);
  });

  it("first where it stayed, else where most dialects went", () => {
    const of = (...to: string[]) => {
      const ds = ["sixian", "hailu", "zhaoan"] as const;
      const ls = to.map((code, i) => ({ from: at(ds[i]!, 113, "2-78", "氣勃勃"), to: at(ds[i]!, 115, code, "氣勃勃"), rule: "same word", merged: false }) as Link);
      return [...splitsOf(ls).values()][0]!.map((e) => e.code);
    };
    expect(of("2-63", "2-63", "2-78")).toEqual(["2-78", "2-63", "2-63"]);
    expect(of("2-63", "2-80", "2-80")).toEqual(["2-80", "2-80", "2-63"]);
  });

  it("branchesOf: what left a concept's entries, back through the split entry only", () => {
    const ls = links(113);
    const [here, there] = ls.map((l) => l.to) as [Entry, Entry];
    // Another entry merged into the one it went on as is not the concept's.
    const merged = { from: at("zhaoan", 113, "2-63", "氣勃勃"), to: there, rule: "same place", merged: true } as Link;
    const of = branchesOf([here], buildHistory(new Map([[115, [...ls, merged]]])));
    expect(of.map((b) => [b.entry, b.steps.map((s) => s.entry)])).toEqual([[there, [ls[1]!.from]]]);
  });
});
