import { describe, expect, it } from "vitest";
import { editions, editionYears, linkSnapshots, linkYears, previousState, readOverrides, textSimilarity, type Link } from "../src/link.ts";
import type { DialectId, Entry, Form, Level } from "../src/model.ts";

function entry(year: number, dialect: DialectId, level: Level, code: string, forms: (string | Form)[], gloss: string, pinyin = "x"): Entry {
  const fs = forms.map((f, i) => (typeof f === "string" ? { hanzi: f, pinyin: i === 0 ? pinyin : "y", ...(i ? { synonym: true } : {}) } : f));
  return { year, dialect, level, code, category: "", pos: [], forms: fs, gloss, examples: [], note: "", raw: { headword: fs.map((f) => f.hanzi).join("|"), pinyin } };
}
const a = (...x: Parameters<typeof entry> extends [number, ...infer R] ? R : never) => entry(114, ...x);
const b = (...x: Parameters<typeof entry> extends [number, ...infer R] ? R : never) => entry(115, ...x);
const show = (l: Link) => `${l.from.level}/${l.from.code} ${l.from.forms[0]!.hanzi} → ${l.to.level}/${l.to.code} ${l.to.forms[0]!.hanzi} ${l.kind}${l.merged ? " merged" : ""} (${l.rule})`;

describe("textSimilarity", () => {
  it("ignores punctuation and scores common subsequences", () => {
    expect(textSimilarity("敲門。", "敲門")).toBe(1);
    expect(textSimilarity("後腦杓", "後腦勺")).toBeCloseTo(2 / 3);
    expect(textSimilarity("被子（統稱）", "飯粒。")).toBe(0);
  });
});

describe("linkYears", () => {
  it("links the same place, a word that changed level, and a rename at the same code", () => {
    const r = linkYears(
      [a("sixian", 2, "1-1", ["醫院"], "醫院", "iˊ ien"), a("sixian", 2, "12-117", ["朝晨"], "早晨", "zeuˊ siinˇ"), a("sixian", 2, "1-58", ["濞"], "鼻涕", "pi")],
      [b("sixian", 2, "1-1", ["醫院"], "醫院", "iˊ ien"), b("sixian", 0, "18-49", ["朝晨", "朝晨頭"], "早上", "zeuˊ siinˇ"), b("sixian", 2, "1-58", ["鼻"], "鼻涕", "pi")],
    );
    expect(r.links.map(show)).toEqual([
      "2/1-1 醫院 → 2/1-1 醫院 same (same place)",
      "2/1-58 濞 → 2/1-58 鼻 renamed (same code)",
      "2/12-117 朝晨 → 0/18-49 朝晨 moved (same word)",
    ]);
    expect(r.added).toEqual([]);
    expect(r.removed).toEqual([]);
  });

  it("links what was split off, by sense or wording, beside the entry it goes on as", () => {
    const sense = linkYears(
      [a("sixian", 1, "2-4", ["插"], "插；理會", "cabˋ")],
      [b("sixian", 1, "2-4", ["插"], "理會", "cabˋ"), b("sixian", 1, "2-3", ["插"], "插", "cabˋ")],
    );
    expect(sense.links.map((l) => `${l.to.code} ${!!l.split}`).sort()).toEqual(["2-3 true", "2-4 false"]);
    expect(sense.added).toEqual([]);
    const wording = linkYears(
      [a("sixian", 1, "18-1", ["臨時", "臨時及日"], "臨時", "limˇ siiˇ")],
      [b("sixian", 1, "18-1", ["臨時"], "臨時", "limˇ siiˇ"), b("sixian", 1, "18-2", ["臨時及日"], "臨時", "y")],
    );
    expect(wording.links.filter((l) => l.split).map((l) => l.to.code)).toEqual(["18-2"]);
  });

  it("does not take a new word alike at the same code for one that is elsewhere", () => {
    const r = linkYears(
      [a("dabu", 4, "2-12", ["死苦", "苦極極"], "味道極苦", "k")],
      [b("dabu", 4, "2-12", ["死酸"], "味道極酸", "s"), b("dabu", 4, "2-13", ["苦極極", "死苦"], "味道極苦", "kk")],
    );
    expect(r.links.map((l) => l.to.code)).toEqual(["2-13"]);
    expect(r.added.map((e) => e.code)).toEqual(["2-12"]);
  });

  it("does not link a code reused by another word", () => {
    const r = linkYears([a("sixian", 2, "8-34", ["被"], "被子（統稱）", "pi")], [b("sixian", 2, "8-34", ["飯糝"], "飯粒。", "fan sam"), b("sixian", 1, "7-84", ["被"], "被子", "pi")]);
    expect(r.links.map(show)).toEqual(["2/8-34 被 → 1/7-84 被 moved (same word)"]);
    expect(r.added.map((e) => e.forms[0]!.hanzi)).toEqual(["飯糝"]);
  });

  it("follows codes moved by one, not the neighbour now at the old code", () => {
    const r = linkYears(
      [a("hailu", 2, "16-20", ["份"], "份(量詞)", "fun"), a("hailu", 2, "16-21", ["架"], "架(量詞)", "ga"), a("hailu", 2, "8-66", ["水槽"], "水槽", "cho"), a("hailu", 2, "4-80", ["接近"], "接近", "ziab")],
      [b("hailu", 2, "16-21", ["份"], "份（量詞）", "fun"), b("hailu", 2, "16-22", ["架"], "架（量詞）", "ga"), b("hailu", 2, "8-66", ["水道水"], "自來水", "to"), b("hailu", 2, "8-67", ["水槽"], "水槽", "cho"), b("hailu", 2, "4-80", ["偎去"], "接近", "va")],
    );
    expect(r.links.map(show).sort()).toEqual([
      "2/16-20 份 → 2/16-21 份 moved (same word)",
      "2/16-21 架 → 2/16-22 架 moved (same word)",
      "2/4-80 接近 → 2/4-80 偎去 renamed (same code)",
      "2/8-66 水槽 → 2/8-67 水槽 moved (same word)",
    ]);
  });

  it("follows an old word that became another wording read the same, though the meaning was reworded", () => {
    const r = linkYears(
      [a("zhaoan", 3, "6-24", ["漕大雨"], "傾盆大雨，亦可說「龍搞水」。", "coo tai bbu^")],
      [b("zhaoan", 4, "5-15", [{ hanzi: "拚大雨", pinyin: "biang^ tai bbu^" }, { hanzi: "漕大雨", pinyin: "coo tai bbu^", synonym: true }], "傾盆大雨，下大雨，彷彿用倒的。", "biang^ tai bbu^")],
    );
    expect(r.links.map(show)).toEqual(["3/6-24 漕大雨 → 4/5-15 拚大雨 renamed (alternate)"]);
  });

  it("follows an old word that became another wording, or swapped with it", () => {
    const r = linkYears(
      [a("sixian", 3, "4-118", ["搉門"], "敲門。", "kog munˇ"), a("hailu", 2, "11-108", ["饒", "饒赦"], "原諒", "ngiau")],
      [b("sixian", 3, "4-92", ["𢼛門", "搉門"], "敲門。", "gog munˇ"), b("hailu", 3, "11-355", ["饒赦", "饒"], "原諒、饒恕。", "ngiau sha+")],
    );
    expect(r.links.map(show)).toEqual(["3/4-118 搉門 → 3/4-92 𢼛門 renamed (alternate)", "2/11-108 饒 → 3/11-355 饒赦 renamed (alternate)"]);
  });

  it("marks two entries continued by one as a merge", () => {
    const r = linkYears(
      [a("zhaoan", 0, "7-39", ["睡"], "睡；躺", "fe"), a("zhaoan", 0, "7-40", ["睡"], "睡覺", "fe")],
      [b("zhaoan", 0, "7-39", ["睡"], "睡；躺", "fe")],
    );
    expect(r.links.map(show)).toEqual(["0/7-39 睡 → 0/7-39 睡 same (same place)", "0/7-40 睡 → 0/7-39 睡 moved merged (same word)"]);
    expect(r.removed).toEqual([]);
  });

  it("merges an entry whose wording, with its reading, became another's other wording", () => {
    const r = linkYears(
      [a("sixian", 4, "1-94", ["起胮"], "皮膚紅腫。", "hiˋ pongˇ"), a("sixian", 4, "1-96", ["起𱱿"], "被蚊蟲叮咬，引起小腫塊。", "hiˋ pug")],
      [b("sixian", 4, "1-94", [{ hanzi: "起胮", pinyin: "hiˋ pongˇ" }, { hanzi: "起𱱿", pinyin: "hiˋ pug", synonym: true }], "因蟲咬或過敏引起的紅腫。", "hiˋ pongˇ")],
    );
    expect(r.links.map(show)).toEqual(["4/1-94 起胮 → 4/1-94 起胮 same (same place)", "4/1-96 起𱱿 → 4/1-94 起胮 renamed merged (alternate)"]);
  });

  it("does not merge an entry into one that was only among its wordings", () => {
    const r = linkYears(
      [a("raoping", 1, "3-88", ["咬"], "咬", "ngauˇ"), a("raoping", 2, "5-34", [{ hanzi: "叼", pinyin: "diauˇ" }, { hanzi: "咬", pinyin: "ngauˇ", variety: "卓蘭" }], "（被蚊蟲）叮咬", "diauˇ")],
      [b("raoping", 0, "3-34", ["咬"], "咬", "ngauˇ")],
    );
    expect(r.removed.map((e) => e.code)).toEqual(["5-34"]);
  });

  it("follows homographs of the old 初級 by meaning, into 基礎級 as into 初級", () => {
    const r = linkYears(
      [entry(110, "zhaoan", 1, "3-20", ["隨"], "帶", "sui"), entry(110, "zhaoan", 1, "18-125", ["隨"], "跟著；馬上", "sui")],
      [entry(112, "zhaoan", 0, "3-10", ["隨"], "帶", "sui"), entry(112, "zhaoan", 1, "18-87", ["隨"], "跟著；馬上", "sui")],
    );
    expect(r.links.map((l) => `${l.from.code} → ${l.to.code}`)).toEqual(["3-20 → 3-10", "18-125 → 18-87"]);
  });

  it("does not merge a homograph of another meaning", () => {
    const r = linkYears(
      [a("sixian", 3, "4-1", ["攪"], "攪拌", "gauˋ"), a("sixian", 4, "9-9", ["攪"], "打擾", "gauˋ")],
      [b("sixian", 3, "4-1", ["攪"], "攪拌", "gauˋ")],
    );
    expect(r.removed.map((e) => e.code)).toEqual(["9-9"]);
  });

  it("finds a renamed entry where the rest of its concept went", () => {
    const r = linkYears(
      [a("dabu", 3, "6-30", ["冷颼颼"], "冷颼颼的。", "len+ siuˇ siuˇ"), a("zhaoan", 3, "6-30", ["寒颼颼"], "冷颼颼的。", "honˋ siuˇ siuˇ")],
      [b("dabu", 2, "9-110", ["冷颼颼", "寒囉囉"], "冷颼颼的", "len+ siuˇ siuˇ"), b("zhaoan", 2, "9-110", ["寒搐搐"], "冷颼颼的", "honˋ diuˊ diuˊ")],
    );
    expect(r.links.map(show)).toEqual(["3/6-30 冷颼颼 → 2/9-110 冷颼颼 moved (same word)", "3/6-30 寒颼颼 → 2/9-110 寒搐搐 renamed (concept)"]);
  });
});

describe("editions", () => {
  const e = (year: number, level: Level) => entry(year, "sixian", level, "1-1", ["詞"], "", "x");
  const snaps = new Map([
    [110, [e(110, 1), e(110, 2), e(110, 3)]],
    [111, [e(111, 4)]],
    [112, [e(112, 0), e(112, 4)]],
    [113, [e(113, 4)]],
    [114, [e(114, 0), e(114, 3)]],
    [115, [e(115, 0), e(115, 4)]],
  ]);

  it("puts the years of an edition together, under the last, the later year first", () => {
    const ed = editions(snaps);
    expect([...editionYears(ed)]).toEqual([
      [111, [110, 111]],
      [112, [112]],
      [114, [113, 114]],
      [115, [115]],
    ]);
    expect(ed.get(114)!.map((x) => `${x.year}/${x.level}`)).toEqual(["114/0", "114/3", "113/4"]);
  });

  it("takes the editions given, not lists that happen not to overlap", () => {
    // 110 and 111 do not overlap, but no edition names them together.
    expect([...editionYears(editions(snaps, [[113, 114]]))].map(([, ys]) => ys)).toEqual([[110], [111], [112], [113, 114], [115]]);
    expect(() => editions(snaps, [[112, 113]])).toThrow("113 and 112 both publish 4|sixian");
  });
});

describe("previousState", () => {
  it("takes each level from the latest earlier year that published it", () => {
    const e = (year: number, level: Level) => entry(year, "sixian", level, "1-1", ["詞"], "", "x");
    const snaps = new Map([
      [113, [e(113, 4)]],
      [114, [e(114, 0), e(114, 3)]],
      [115, [e(115, 0), e(115, 3), e(115, 4)]],
    ]);
    expect(previousState(snaps, 115).map((x) => `${x.year}/${x.level}`)).toEqual(["114/0", "114/3", "113/4"]);
    expect(previousState(snaps, 114).map((x) => `${x.year}/${x.level}`)).toEqual(["113/4"]);
  });
});

describe("readOverrides", () => {
  const e = (year: number, code: string, hanzi: string, gloss = hanzi) => entry(year, "dabu", 4, code, [hanzi], gloss, "x");
  const snaps = new Map([
    [111, [e(111, "2-198", "貓爪癢"), e(111, "2-1", "甲"), e(111, "2-2", "乙")]],
    [112, [e(112, "2-90", "貓爪癢"), e(112, "2-1", "甲"), e(112, "2-3", "丙", "不同")]],
  ]);
  const row = (from: string, from_hanzi: string, to: string, to_hanzi = "") => ({ dialect: "dabu", from, from_hanzi, to, to_hanzi });
  const linked = (...rows: ReturnType<typeof row>[]) => linkSnapshots(snaps, readOverrides(rows, snaps)).get(112)!.map((l) => `${l.from.code} → ${l.to.code} ${l.rule}`);

  it("by the rules when nothing is set", () => {
    expect(linked()).toEqual(["2-1 → 2-1 same place", "2-198 → 2-90 same word"]);
  });

  it("an entry that goes on as nothing, one that is new, and one that goes on as another", () => {
    expect(linked(row("111:4:2-198", "貓爪癢", "112"))).toEqual(["2-1 → 2-1 same place"]);
    expect(linked(row("", "", "112:4:2-90", "貓爪癢"))).toEqual(["2-1 → 2-1 same place"]);
    expect(linked(row("111:4:2-2", "乙", "112:4:2-3", "丙"))).toEqual(["2-2 → 2-3 override", "2-1 → 2-1 same place", "2-198 → 2-90 same word"]);
  });

  it("a row the data has no entry for is an error", () => {
    expect(() => linked(row("111:4:2-198", "貓挨癢", "112"))).toThrow("0 entries at 111:4:2-198 貓挨癢");
    expect(() => linked(row("111:4:2-198", "貓爪癢", "120"))).toThrow("no edition of 120");
  });
});

describe("linkSnapshots", () => {
  const e = (year: number, level: Level, code: string, hanzi: string) => entry(year, "sixian", level, code, [hanzi], hanzi, "x");
  const shown = (links: Map<number, Link[]>) => [...links].map(([y, ls]) => `${y}: ${ls.map((l) => `${l.from.year}/${l.from.level}/${l.from.code} → ${l.to.level}/${l.to.code}${l.merged ? " merged" : ""}`).join(", ")}`);

  it("a year with some levels does not take the others' entries that go on", () => {
    // 準則 is listed at 中級 and 高級 every year; 113 has only 高級, 114 only 中級.
    const snaps = new Map([
      [112, [e(112, 2, "9-244", "準則"), e(112, 4, "8-372", "準則")]],
      [113, [e(113, 4, "8-372", "準則")]],
      [114, [e(114, 2, "9-244", "準則")]],
      [115, [e(115, 2, "9-244", "準則"), e(115, 4, "8-372", "準則")]],
    ]);
    expect(shown(linkSnapshots(snaps))).toEqual([
      "113: 112/4/8-372 → 4/8-372",
      "114: 112/2/9-244 → 2/9-244",
      "115: 114/2/9-244 → 2/9-244, 113/4/8-372 → 4/8-372",
    ]);
  });

  it("an entry its own level no longer lists may have moved into such a year", () => {
    // 發脹: 113 高級 1-33, then 中高級 11-18 from 114 on; 115 高級 no longer has it.
    const snaps = new Map([
      [113, [e(113, 4, "1-33", "發脹")]],
      [114, [e(114, 3, "11-18", "發脹")]],
      [115, [e(115, 3, "11-18", "發脹"), e(115, 4, "1-34", "其他")]],
    ]);
    expect(shown(linkSnapshots(snaps))).toEqual(["114: 113/4/1-33 → 3/11-18", "115: 114/3/11-18 → 3/11-18"]);
  });

  it("the old 初級 goes on in 基礎級 and 初級, with other codes", () => {
    // 左片: 110 初級 18-143 (the old list), 112 基礎級. 111 has only 高級, with a word like it: 111
    // does not take 左片, which goes on in 112.
    const snaps = new Map([
      [110, [e(110, 1, "18-143", "左片"), e(110, 1, "1-8", "發燒")]],
      [111, [e(111, 4, "1-222", "左片")]],
      [112, [e(112, 0, "11-3", "左片"), e(112, 1, "1-8", "發燒"), e(112, 4, "1-222", "左片")]],
    ]);
    expect(shown(linkSnapshots(snaps))).toEqual(["111: ", "112: 111/4/1-222 → 4/1-222, 110/1/18-143 → 0/11-3, 110/1/1-8 → 1/1-8"]);
    const links = linkSnapshots(snaps).get(112)!;
    // the same code says nothing between the old 初級 and the new: 1-8 is not the same place
    expect(links.map((l) => l.kind)).toEqual(["same", "moved", "moved"]);
  });
});
