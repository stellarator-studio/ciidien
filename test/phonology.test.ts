import { describe, expect, it } from "vitest";
import { finalGroups, finalRow, hasSound, initialRow, parseSyllable, pieces, sandhi, sandhiOfPieces, sandhiPlaces, syllabicRow, toneChanges, toneOf, toneSystem } from "../src/phonology.ts";

const syl = (s: string) => parseSyllable(s)!;

describe("parseSyllable", () => {
  it("splits initial, final and mark; -ng is not checked", () => {
    expect(syl("shauˇ")).toMatchObject({ initial: "sh", final: "au", mark: "ˇ", checked: false });
    expect(syl("fadˋ")).toMatchObject({ initial: "f", final: "ad", checked: true });
    expect(syl("ong")).toMatchObject({ initial: "", final: "ong", checked: false });
    expect(syl("ngiu")).toMatchObject({ initial: "ng", final: "iu" });
    expect(syl("ngˇ")).toMatchObject({ syllabic: true, final: "ng" });
    // 詔安 hm 毛: h + the syllabic m
    expect(syl("hmˇ")).toMatchObject({ initial: "h", final: "m", syllabic: true });
    expect(parseSyllable("...")).toBeUndefined();
  });

  it("finds the table rows; whether the book gives a dialect the sound", () => {
    expect(initialRow(syl("jiuˋ"))?.no).toBe(15);
    expect(initialRow(syl("ziuˋ"))?.no).toBe(16);
    expect(initialRow(syl("zii"))?.no).toBe(25);
    expect(initialRow(syl("ngiu"))?.no).toBe(13);
    expect(initialRow(syl("bbang"))?.no).toBe(5);
    expect(hasSound(initialRow(syl("zhiˋ"))!, "sixian")).toBe(false);
    expect(hasSound(initialRow(syl("ziuˋ"))!, "hailu")).toBe(true);
    expect(hasSound(finalRow("iai")!, "south")).toBe(true);
    expect(hasSound(finalRow("iai")!, "sixian")).toBe(false);
    expect(syllabicRow(syl("mˋ").final)?.no).toBe(1);
  });

  it("takes a final as written; what the book has in one row is 詔安's", () => {
    for (const f of ["inn", "uainn", "ee", "eeu", "oo", "ioo"]) {
      expect(finalRow(f)?.spell, f).toBe(f);
      expect(finalRow(f)?.in, f).toEqual(["zhaoan"]);
    }
    expect(finalRow("inn")?.under).toBe("nn");
    expect(finalRow("ee")?.under).toBeUndefined();
    expect(hasSound(finalRow("o")!, "dabu")).toBe(true);
    for (const f of ["ing", "ob", "innd", "uannd", "unnd"]) expect(finalRow(f), f).toBeUndefined();
  });

  it("groups the finals by how they end, those outside the book among them", () => {
    const groups = new Map(finalGroups(["ing", "ob", "om", "een", "eeu", "oo", "inn", "uainn", "unnd", "nai"]).map((g) => [g.coda, g.finals]));
    expect([...groups.keys()]).toEqual(["", "m", "n", "ng", "nn", "b", "d", "g"]);
    expect(groups.get("")!.slice(0, 8)).toEqual(["ii", "i", "e", "ee", "a", "o", "oo", "u"]);
    expect(groups.get("")!.slice(-2)).toEqual(["er", "nai"]);
    expect(groups.get("m")).toEqual(["iim", "im", "em", "iem", "am", "iam", "om"]);
    expect(groups.get("n")!.slice(0, 6)).toEqual(["iin", "in", "en", "ien", "uen", "een"]);
    expect(groups.get("ng")![0]).toBe("ing");
    expect(groups.get("nn")).toEqual(["inn", "uainn"]);
    expect(groups.get("b")).toEqual(["iib", "ib", "eb", "ieb", "ab", "iab", "ob"]);
    expect(groups.get("d")!.slice(-3)).toEqual(["ud", "unnd", "iud"]);
    expect(groups.get("g")).toEqual(["ag", "iag", "uag", "og", "iog", "ug", "iug"]);
  });
});

describe("tones", () => {
  it("reads a mark as the dialect's tone", () => {
    expect(toneOf(toneSystem("sixian"), syl("maiˊ"))?.value).toBe("24");
    expect(toneOf(toneSystem("hailu"), syl("zhug"))).toMatchObject({ name: "陰入", value: "5" });
    expect(toneOf(toneSystem("dabu"), syl("cid^"))).toMatchObject({ name: "陰入", value: "21" });
    expect(toneOf(toneSystem("raoping", "卓蘭"), syl("lo^"))?.value).toBe("31");
    expect(toneOf(toneSystem("raoping"), syl("lo^"))).toBeUndefined();
    expect(toneOf(toneSystem("zhaoan"), syl("biaˊ"))).toMatchObject({ name: "陰入", value: "24", checked: false });
    expect(toneSystem("sixian", "南四縣").id).toBe("south");
  });
});

describe("sandhi (客語變調規則)", () => {
  const run = (d: Parameters<typeof sandhi>[0], p: string, v = "") => sandhi(d, v, p.split(" "));

  it("四縣: 陰平 before 陰平, 去聲, 陽入 reads 11", () => {
    expect(run("sixian", "maiˊ xinˊ samˊ")).toEqual(["11", "11", undefined]);
    expect(run("sixian", "naˊ ziimˊ xien")).toEqual(["11", "11", undefined]);
    expect(run("sixian", "tangˊ imˊ ngog")).toEqual(["11", "11", undefined]);
    expect(run("sixian", "imˊ ngiˋ")).toEqual([undefined, undefined]);
  });

  it("海陸: 上聲 → 33, 陰入 → 2", () => {
    expect(run("hailu", "gonˊ liˋ")).toEqual(["33", undefined]);
    expect(run("hailu", "zhug dungˋ")).toEqual(["2", undefined]);
    expect(run("hailu", "shug bag")).toEqual(["2", undefined]);
  });

  it("大埔: rules 1–3", () => {
    expect(run("dabu", "gien+ teuˇ")).toEqual(["35", undefined]);
    expect(run("dabu", "cin+ cid^")).toEqual(["35", undefined]);
    expect(run("dabu", "puˇ toˇ")).toEqual(["33", undefined]);
    expect(run("dabu", "tienˋ fo^")).toEqual(["55", undefined]);
    expect(run("dabu", "siˋ ngiedˋ")).toEqual(["55", undefined]);
    // AAA is left alone
    expect(run("dabu", "chiu^ chiu^ chiu^")).toEqual([undefined, undefined, undefined]);
  });

  it("饒平 新竹: the table of p. 31", () => {
    const row = (first: string, seconds: string[]) => seconds.map((s) => run("raoping", `${first} ${s}`)[0]);
    expect(row("loˋ", ["teˇ", "ziuˋ", "vugˋ", "ngiu", "miangˊ", "shid"])).toEqual(["33", "33", "11", "11", "11", "11"]);
    expect(row("zhugˋ", ["dungˇ", "nam", "rhiab"])).toEqual(["5", "5", "5"]);
    expect(row("teu", ["gaˇ", "baiˋ", "cidˋ", "cien", "funˊ", "rhiab"])).toEqual(["53", "53", "53", "33", "33", "33"]);
    expect(row("tienˊ", ["chaˇ", "vog"])).toEqual(["33", "33"]);
    expect(run("raoping", "loˋ teˇ", "新竹")).toEqual(["33", undefined]);
  });

  // 後字 陰平 上聲 陰入 陽平 陽去 陽入, as 徐貴榮's rules group them
  const LOCAL = ["doˇ", "ban^", "tedˋ", "nenˋ", "ti", "hog"];
  const local = (place: string, first: string) => LOCAL.map((s) => run("raoping", `${first} ${s}`, place)[0]);
  const no = undefined;

  it("饒平 卓蘭", () => {
    expect(local("卓蘭", "semˇ")).toEqual([no, no, no, no, no, no]);
    expect(local("卓蘭", "coi^")).toEqual(["33", "33", "33", "33", "33", "33"]);
    expect(local("卓蘭", "nginˋ")).toEqual(["33", "33", "33", "33", "33", "33"]);
    expect(local("卓蘭", "ten")).toEqual(["33", "33", "33", "33", "33", "33"]);
    expect(local("卓蘭", "vugˋ")).toEqual(["5", "5", "5", "5", "5", "5"]);
    expect(local("卓蘭", "ngied")).toEqual([no, no, no, "2", "2", "2"]);
  });

  it("饒平 平鎮", () => {
    expect(local("平鎮", "gamˇ")).toEqual(["31", "31", "31", no, no, no]);
    expect(local("平鎮", "fo^")).toEqual(["33", "33", "33", no, no, no]);
    expect(local("平鎮", "piˋ")).toEqual([no, no, no, "11", "11", "11"]);
    expect(local("平鎮", "tai")).toEqual([no, "33", "33", "33", "33", "33"]);
    expect(local("平鎮", "zugˋ")).toEqual(["5", "5", "5", "5", "5", "5"]);
    expect(local("平鎮", "ngied")).toEqual([no, no, no, no, no, no]);
  });

  it("knows the places with rules", () => {
    expect(sandhiPlaces("raoping", "卓蘭、平鎮")).toEqual(["卓蘭", "平鎮"]);
    expect(sandhiPlaces("raoping", "")).toEqual([""]);
    expect(sandhiPlaces("sixian", "苗栗、六堆")).toEqual(["苗栗"]);
    expect(sandhiPlaces("sixian", "南四縣")).toEqual([]);
    expect(run("sixian", "xinˊ samˊ", "美濃")).toEqual([no, no]);
  });

  it("sums up a tone's changes, with the tones they are before", () => {
    const changes = (d: Parameters<typeof sandhi>[0], mark: string, v = "") => toneChanges(d, v, toneOf(toneSystem(d, v), { mark, checked: false })!).map((c) => ({ value: c.value, before: c.before.map((t) => t.name), except: c.except.map((t) => t.name) }));
    expect(changes("sixian", "ˊ")).toEqual([{ value: "11", before: ["陰平", "去聲", "陽入"], except: ["陽平", "上聲", "陰入"] }]);
    expect(changes("sixian", "ˋ")).toEqual([]);
    expect(changes("hailu", "ˊ")).toMatchObject([{ value: "33", except: [] }]);
    expect(changes("raoping", "", "平鎮")).toMatchObject([{ value: "33", except: ["陰平"] }]);
    expect(changes("zhaoan", "^").map((c) => [c.value, c.except.length])).toEqual([["11", 1], ["55", 5]]);
    expect(changes("sixian", "ˊ", "六堆")).toEqual([]);
  });

  it("詔安: 前字變調, AA, 後字變調", () => {
    expect(run("zhaoan", "loo^ chi^")).toEqual(["55", undefined]);
    expect(run("zhaoan", "ki^ fungˇ")).toEqual(["11", undefined]);
    expect(run("zhaoan", "bedˊ fungˇ")).toEqual(["5", undefined]);
    expect(run("zhaoan", "zhuˊ sun^")).toEqual(["55", undefined]);
    expect(run("zhaoan", "lienˋ faˇ")).toEqual(["33", undefined]);
    expect(run("zhaoan", "nai fimˇ")).toEqual(["33", undefined]);
    expect(run("zhaoan", "ngiedˋ simˇ")).toEqual(["3", undefined]);
    expect(run("zhaoan", "zien^ teuˋ mˇ")).toEqual(["11", "33", undefined]);
    expect(run("zhaoan", "lenˇ lenˇ")).toEqual(["55", undefined]);
    // AABB: the general rules, not AA's
    expect(run("zhaoan", "ngi ngi ngia ngia")).toEqual(["33", "33", "33", undefined]);
    expect(run("zhaoan", "henˋ nginˋ")).toEqual([undefined, "33"]);
    expect(run("zhaoan", "hoo^ moˋ")).toEqual([undefined, "11"]);
  });
});

describe("pieces", () => {
  it("cuts runs at alternatives and punctuation", () => {
    const ps = pieces("rhiˇ vienˊ/vienˋ");
    expect(ps.map((p) => p.text)).toEqual(["rhiˇ", " ", "vienˊ", "/", "vienˋ"]);
    expect(sandhiOfPieces("sixian", "", pieces("xinˊ samˊ，xinˊ samˊ"))).toEqual(["11", undefined, undefined, undefined, "11", undefined, undefined]);
  });
});
