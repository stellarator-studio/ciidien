import { describe, expect, it } from "vitest";
import { normalizePinyin, parseForms, pinyinAlternatives, pinyinGroup, splitPinyinParts, toneless } from "../src/notation.ts";

describe("parseForms — examples from 〈編輯說明〉九、標示體例", () => {
  it("（） synonym", () => {
    expect(parseForms("sixian", "屙糟（垃圾）", "oˊ zoˊ (laˋ sabˋ)")).toEqual({
      forms: [
        { hanzi: "屙糟", pinyin: "oˊ zoˊ" },
        { hanzi: "垃圾", pinyin: "laˋ sabˋ", synonym: true },
      ],
      issues: [],
    });
  });

  it("【】 南四縣", () => {
    expect(parseForms("sixian", "電球仔【鴨胲仔】", "tien kiuˇ eˋ【abˋ goiˊ eˋ】").forms).toEqual([
      { hanzi: "電球仔", pinyin: "tien kiuˇ eˋ" },
      { hanzi: "鴨胲仔", pinyin: "abˋ goiˊ eˋ", variety: "南四縣" },
    ]);
  });

  it("【（）】 美濃 inside the 南四縣 bracket", () => {
    expect(parseForms("sixian", "寄雨【庰雨（救雨）】", "gi iˋ【biang iˋ (giu iˋ)】").forms).toEqual([
      { hanzi: "寄雨", pinyin: "gi iˋ" },
      { hanzi: "庰雨", pinyin: "biang iˋ", variety: "南四縣" },
      { hanzi: "救雨", pinyin: "giu iˋ", variety: "美濃" },
    ]);
  });

  it("【A／B】 饒平 卓蘭／平鎮", () => {
    expect(parseForms("raoping", "妹仔【妹子／妹仔】", "moiˋ erˋ【moiˆ ziiˆ/  moiˆ eˆ】").forms).toEqual([
      { hanzi: "妹仔", pinyin: "moiˋ erˋ" },
      { hanzi: "妹子", pinyin: "moi^ zii^", variety: "卓蘭" },
      { hanzi: "妹仔", pinyin: "moi^ e^", variety: "平鎮" },
    ]);
  });

  it("/ per-syllable alternative readings stay in the romanisation", () => {
    expect(parseForms("sixian", "自家", "qi/cii/qidˋ gaˊ")).toEqual({ forms: [{ hanzi: "自家", pinyin: "qi/cii/qidˋ gaˊ" }], issues: [] });
  });
});

describe("parseForms — patterns found in the 115 data", () => {
  it("南四縣 pronunciation only", () => {
    expect(parseForms("sixian", "醫院", "iˊ ien【iˊ ian】").forms).toEqual([
      { hanzi: "醫院", pinyin: "iˊ ien" },
      { hanzi: "醫院", pinyin: "iˊ ian", variety: "南四縣" },
    ]);
  });

  it("饒平 attached single-syllable parentheses are alternative readings", () => {
    expect(parseForms("raoping", "食物", "shed(shid) vud【sed vud/siid(sed) vud】").forms).toEqual([
      { hanzi: "食物", pinyin: "shed/shid vud" },
      { hanzi: "食物", pinyin: "sed vud", variety: "卓蘭" },
      { hanzi: "食物", pinyin: "siid/sed vud", variety: "平鎮" },
    ]);
  });

  it("饒平 synonym and alternative readings together, nested", () => {
    const { forms, issues } = parseForms("raoping", "落去（入去）", "log kiuˋ(ngib kiuˋ)【log ki^(ngib ki^)/log hiu^(hi^)(ngib hiu^(hi^))】");
    expect(issues).toEqual([]);
    expect(forms).toEqual([
      { hanzi: "落去", pinyin: "log kiuˋ" },
      { hanzi: "入去", pinyin: "ngib kiuˋ", synonym: true },
      { hanzi: "落去", pinyin: "log ki^", variety: "卓蘭" },
      { hanzi: "入去", pinyin: "ngib ki^", synonym: true, variety: "卓蘭" },
      { hanzi: "落去", pinyin: "log hiu^/hi^", variety: "平鎮" },
      { hanzi: "入去", pinyin: "ngib hiu^/hi^", synonym: true, variety: "平鎮" },
    ]);
  });

  it("several synonyms separated by 、", () => {
    expect(parseForms("sixian", "落院（戴院、歇院）", "log rhan (dai rhan、hiedˋ rhan)").forms.map((f) => f.hanzi)).toEqual(["落院", "戴院", "歇院"]);
  });

  it("whole-form alternatives joined by / pass the syllable check", () => {
    expect(parseForms("raoping", "老實", "lo^ sid/lo^ siid").issues).toEqual([]);
  });

  it("numeric synonyms are not forms", () => {
    expect(parseForms("hailu", "一（1）", "rhid").forms).toEqual([{ hanzi: "一", pinyin: "rhid" }]);
  });

  it("tone marks end a syllable even without a space", () => {
    expect(parseForms("dabu", "照顧", "zheuˋguˋ")).toEqual({ forms: [{ hanzi: "照顧", pinyin: "zheuˋ guˋ" }], issues: [] });
  });

  it("synonyms without a reading of their own are variant writings of the head (異寫)", () => {
    expect(parseForms("sixian", "乳（奶）", "nen")).toEqual({
      forms: [
        { hanzi: "乳", pinyin: "nen" },
        { hanzi: "奶", pinyin: "nen", synonym: true, variantOf: "乳" },
      ],
      issues: [],
    });
    expect(parseForms("zhaoan", "否性地（歹性地）", "painn^ sin^ ti").forms[1]).toEqual({ hanzi: "歹性地", pinyin: "painn^ sin^ ti", synonym: true, variantOf: "否性地" });
    // With a reading of its own, another wording.
    expect(parseForms("sixian", "屁（屁卵）", "pi (pi lonˋ)").forms[1]).toEqual({ hanzi: "屁卵", pinyin: "pi lonˋ", synonym: true });
  });

  it("parentheses with no headword synonym are alternative readings", () => {
    expect(parseForms("raoping", "屋下", "vugˋ haˇ(vugˋ kaˇ)").forms).toEqual([{ hanzi: "屋下", pinyin: "vugˋ haˇ / vugˋ kaˇ" }]);
    expect(parseForms("raoping", "強強（硬硬）", "kiong kiong(ngangˊ ngangˊ(ngiangˊ ngiangˊ))").forms[1]).toEqual({ hanzi: "硬硬", pinyin: "ngangˊ ngangˊ / ngiangˊ ngiangˊ", synonym: true });
  });

  describe("四縣 (x) inside 【】 is 美濃", () => {
    it("【(x)】: 美濃 reading only", () => {
      expect(parseForms("sixian", "國家", "guedˋ gaˊ【(giedˋ gaˊ)】")).toEqual({
        forms: [
          { hanzi: "國家", pinyin: "guedˋ gaˊ" },
          { hanzi: "國家", pinyin: "giedˋ gaˊ", variety: "美濃" },
        ],
        issues: [],
      });
      expect(parseForms("sixian", "椊等（塞等）", "zud denˋ (sedˋ denˋ)【(sedˋ nenˋ)】").forms[2]).toEqual({ hanzi: "塞等", pinyin: "sedˋ nenˋ", variety: "美濃", synonym: true });
    });

    it("【a (b)】: b is the synonym's 南四縣 reading when it is closer to the synonym's than the headword's", () => {
      expect(parseForms("sixian", "康健（健康）", "kongˊ kien (kien kongˊ)【kongˊ kian (kian kongˊ)】").forms.slice(2)).toEqual([
        { hanzi: "康健", pinyin: "kongˊ kian", variety: "南四縣" },
        { hanzi: "健康", pinyin: "kian kongˊ", variety: "南四縣", synonym: true },
      ]);
      expect(parseForms("sixian", "雞卵糕（卵糕）", "gieˊ lonˋ gauˊ (lonˋ gauˊ)【geˊ lonˋ gauˊ (geˊ nonˋ gauˊ)】").forms.slice(2)).toEqual([
        { hanzi: "雞卵糕", pinyin: "geˊ lonˋ gauˊ", variety: "南四縣" },
        { hanzi: "雞卵糕", pinyin: "geˊ nonˋ gauˊ", variety: "美濃" },
      ]);
    });

    it("～ in a synonym stands for the headword (107, 108)", () => {
      expect(parseForms("hailu", "短命(～子)", "donˊ miang+ (～ziiˊ)")).toEqual({
        forms: [
          { hanzi: "短命", pinyin: "donˊ miang+" },
          { hanzi: "短命子", pinyin: "donˊ miang+ ziiˊ", synonym: true },
        ],
        issues: [],
      });
    });

    it("【a (b)】: 南四縣 a, 美濃 b", () => {
      expect(parseForms("sixian", "滷卵", "lo lonˋ【luˊ lonˋ (luˊ nonˋ)】").forms).toEqual([
        { hanzi: "滷卵", pinyin: "lo lonˋ" },
        { hanzi: "滷卵", pinyin: "luˊ lonˋ", variety: "南四縣" },
        { hanzi: "滷卵", pinyin: "luˊ nonˋ", variety: "美濃" },
      ]);
    });

    it("(x) after one syllable replaces that syllable", () => {
      expect(parseForms("sixian", "𫣆大家【𠊎等大家】", "enˊ tai gaˊ【ngaiˇ denˊ (nenˊ) tai gaˊ】")).toEqual({
        forms: [
          { hanzi: "𫣆大家", pinyin: "enˊ tai gaˊ" },
          { hanzi: "𠊎等大家", pinyin: "ngaiˇ denˊ tai gaˊ", variety: "南四縣" },
          { hanzi: "𠊎等大家", pinyin: "ngaiˇ nenˊ tai gaˊ", variety: "美濃" },
        ],
        issues: [],
      });
      expect(parseForms("sixian", "𫣆兜【𠊎等】", "enˊ deuˊ【ngaiˇ denˊ(nenˊ)】").forms.slice(1).map((f) => f.pinyin)).toEqual(["ngaiˇ denˊ", "ngaiˇ nenˊ"]);
      expect(parseForms("sixian", "…兜【…等】", "...deuˊ 【...denˊ(nenˊ)】").forms.slice(1).map((f) => f.pinyin)).toEqual(["...denˊ", "...nenˊ"]);
    });

    it("【（B）】 with a reading for the base form too", () => {
      expect(parseForms("sixian", "裌仔【（掛裌仔）】", "gabˋ eˇ【gabˋ eˋ (gua gabˋ eˋ)】")).toEqual({
        forms: [
          { hanzi: "裌仔", pinyin: "gabˋ eˇ" },
          { hanzi: "裌仔", pinyin: "gabˋ eˋ", variety: "南四縣" },
          { hanzi: "掛裌仔", pinyin: "gua gabˋ eˋ", variety: "美濃" },
        ],
        issues: [],
      });
      const f = parseForms("sixian", "波螺皺風（龍捲風、扭揪風、皺螺風）【（皺波螺風）】", "boˊ loˇ jiu fungˊ (liungˇ gienˋ fungˊ、ngiuˋ jiuˋ fungˊ、jiu loˇ fungˊ)【liungˇ gianˋ fungˊ (jiu boˊ loˇ fungˊ)】").forms;
      expect(f.filter((x) => x.variety)).toEqual([
        { hanzi: "龍捲風", pinyin: "liungˇ gianˋ fungˊ", variety: "南四縣", synonym: true },
        { hanzi: "皺波螺風", pinyin: "jiu boˊ loˇ fungˊ", variety: "美濃" },
      ]);
    });
  });

  it("四縣【A、B】: several 南四縣 wordings", () => {
    expect(parseForms("sixian", "吂【毋曾、還無】", "mangˇ【mˇ qienˇ、hanˇ moˇ】")).toEqual({
      forms: [
        { hanzi: "吂", pinyin: "mangˇ" },
        { hanzi: "毋曾", pinyin: "mˇ qienˇ", variety: "南四縣" },
        { hanzi: "還無", pinyin: "hanˇ moˇ", variety: "南四縣" },
      ],
      issues: [],
    });
    // 美濃 synonyms inside one of them stay with it.
    expect(parseForms("sixian", "寄雨【庰雨（救雨、落雨）】", "gi iˋ【biang iˋ (giu iˋ、log iˋ)】").forms.map((f) => f.hanzi)).toEqual(["寄雨", "庰雨", "救雨", "落雨"]);
  });

  describe("四縣 with one 【】 per form", () => {
    it("a 南四縣 reading for each base form", () => {
      expect(parseForms("sixian", "間肚（間肚項、間項）", "gienˊ duˋ (gienˊ duˋ hong、gienˊ hong)【gianˊ duˋ】【gianˊ duˋ hong、gianˊ hong】")).toEqual({
        forms: [
          { hanzi: "間肚", pinyin: "gienˊ duˋ" },
          { hanzi: "間肚項", pinyin: "gienˊ duˋ hong", synonym: true },
          { hanzi: "間項", pinyin: "gienˊ hong", synonym: true },
          { hanzi: "間肚", pinyin: "gianˊ duˋ", variety: "南四縣" },
          { hanzi: "間肚項", pinyin: "gianˊ duˋ hong", variety: "南四縣", synonym: true },
          { hanzi: "間項", pinyin: "gianˊ hong", variety: "南四縣", synonym: true },
        ],
        issues: [],
      });
    });

    it("a single 【】 goes to the form it reads, not always the head", () => {
      const south = (h: string, p: string) => parseForms("sixian", h, p).forms.filter((f) => f.variety);
      expect(south("浴堂（洗身間）", "iog tongˇ (seˋ siinˊ gienˊ)【seˋ siinˊ gianˊ】")).toEqual([{ hanzi: "洗身間", pinyin: "seˋ siinˊ gianˊ", variety: "南四縣", synonym: true }]);
      expect(south("本來（原本、原來）", "bunˋ loiˇ (ngienˇ bunˋ、ngienˇ loiˇ)【ngianˇ bunˋ、ngianˇ loiˇ】").map((f) => f.hanzi)).toEqual(["原本", "原來"]);
      expect(south("雞卵糕（卵糕）", "gieˊ lonˋ gauˊ (lonˋ gauˊ)【(gieˊ nonˋ gauˊ)】")).toEqual([{ hanzi: "雞卵糕", pinyin: "gieˊ nonˋ gauˊ", variety: "美濃" }]);
    });

    it("the last 【】 reads the 南四縣 wording", () => {
      expect(parseForms("sixian", "魚脯仔【細魚乾仔】", "ngˇ puˋ eˇ【ngˇ puˋ eˋ】【se ngˇ gonˊ eˋ】")).toEqual({
        forms: [
          { hanzi: "魚脯仔", pinyin: "ngˇ puˋ eˇ" },
          { hanzi: "魚脯仔", pinyin: "ngˇ puˋ eˋ", variety: "南四縣" },
          { hanzi: "細魚乾仔", pinyin: "se ngˇ gonˊ eˋ", variety: "南四縣" },
        ],
        issues: [],
      });
    });

    it("… or only 美濃 synonyms", () => {
      expect(parseForms("sixian", "長間（長透）【（登常、經常）】", "congˇ gienˊ (congˇ teu)【congˇ gianˊ】【(denˊ songˇ、ginˊ songˇ)】")).toEqual({
        forms: [
          { hanzi: "長間", pinyin: "congˇ gienˊ" },
          { hanzi: "長透", pinyin: "congˇ teu", synonym: true },
          { hanzi: "長間", pinyin: "congˇ gianˊ", variety: "南四縣" },
          { hanzi: "登常", pinyin: "denˊ songˇ", variety: "美濃" },
          { hanzi: "經常", pinyin: "ginˊ songˇ", variety: "美濃" },
        ],
        issues: [],
      });
    });
  });

  it("a second reading of the head and of each synonym", () => {
    expect(parseForms("raoping", "呸血（嘔血）", "puiˋ fiedˋ(euˋ fiedˋ)(puiˋ hiedˋ)(euˋ hiedˋ)").forms).toEqual([
      { hanzi: "呸血", pinyin: "puiˋ fiedˋ / puiˋ hiedˋ" },
      { hanzi: "嘔血", pinyin: "euˋ fiedˋ / euˋ hiedˋ", synonym: true },
    ]);
  });

  it("a line break between two complete readings", () => {
    expect(parseForms("zhaoan", "鈕子", "neeu^ zu^/zi^/zii^\nneuˆ zu^/zi^/zii^")).toEqual({ forms: [{ hanzi: "鈕子", pinyin: "neeu^ zu^/zi^/zii^ / neu^ zu^/zi^/zii^" }], issues: [] });
  });

  it("contractions are exempt from the syllable check", () => {
    expect(parseForms("sixian", "幾下", "giaˊ", { contractions: new Set(["幾下"]) }).issues).toEqual([]);
  });

  it("reads a contraction given as another reading as the whole word's", () => {
    // 大埔 無愛: moiˊ is 無愛, not 愛 (moˇ moiˊ); 過去 goˋ kiˋ/ki+ stays 去's.
    const opts = { contractions: new Set(["無愛"]) };
    expect(parseForms("dabu", "無愛", "moˇ oiˋ/moiˊ", opts)).toEqual({ forms: [{ hanzi: "無愛", pinyin: "moˇ oiˋ / moiˊ" }], issues: [] });
    expect(parseForms("dabu", "過去", "goˋ kiˋ/ki+", opts).forms[0]!.pinyin).toBe("goˋ kiˋ/ki+");
  });

  it("reports a syllable mismatch", () => {
    expect(parseForms("raoping", "煙腸", "rhienˇ").issues).toEqual(["syllable count: 煙腸(2) ≠ rhienˇ(1)"]);
  });
});

describe("helpers", () => {
  it("normalizePinyin keeps attachment of ( and unifies marks", () => {
    expect(normalizePinyin("shed(shid) vud【 a ˆ / b 】")).toBe("shed(shid) vud【a^/b】");
  });

  it("normalizePinyin attaches a tone mark set apart from its syllable", () => {
    expect(normalizePinyin("hi ˋ vugˋ")).toBe("hiˋ vugˋ");
    expect(normalizePinyin("fung dung ˋ dung ˋ")).toBe("fung dungˋ dungˋ");
    expect(normalizePinyin("zhoiˇ ciu+ habˋ m ciu ˋ")).toBe("zhoiˇ ciu+ habˋ m ciuˋ");
  });

  it("pinyinGroup converts attached readings only as needed", () => {
    expect(pinyinGroup("shugˋ mi(meˇ)(aˇ zim)", 1)).toEqual({ head: "shugˋ mi/meˇ", synonyms: ["aˇ zim"], trailing: "" });
  });

  it("splitPinyinParts chooses the / that matches syllable counts", () => {
    expect(splitPinyinParts("bangˇ men^/bangˇ mien^", [2, 2])).toEqual(["bangˇ men^", "bangˇ mien^"]);
    expect(splitPinyinParts("ngiaˇ/kiangˇ zeuˋ", [2, 2])).toBeUndefined();
  });

  it("toneless", () => {
    expect(toneless("Shed/shid vudˋ con+ moi^")).toBe("shed/shid vud con moi");
  });
});

describe("pinyinAlternatives", () => {
  it("expands per-syllable and whole-form alternatives, tones kept", () => {
    expect(pinyinAlternatives(" ginˋ  zongˊ")).toEqual(["ginˋ zongˊ"]);
    expect(pinyinAlternatives("")).toEqual([""]);
    expect(pinyinAlternatives("zuiˇ/zuiˊ muiˋ")).toEqual(["zuiˇ muiˋ", "zuiˊ muiˋ"]);
    expect(pinyinAlternatives("lo^ sid/lo^ siid")).toEqual(["lo^ sid", "lo^ siid"]);
    expect(pinyinAlternatives("nai eˋ / lai eˊ")).toEqual(["nai eˋ", "lai eˊ"]);
    expect(pinyinAlternatives("gidˊ/gi^")).toEqual(["gidˊ", "gi^"]);
  });

  it("takes parts of as many syllables as the hanzi as whole forms", () => {
    expect(pinyinAlternatives("a b/c d", 2)).toEqual(["a b", "c d"]);
    expect(pinyinAlternatives("a b/c d", 3)).toEqual(["a b d", "a c d"]);
  });
});

describe("parseForms — a pattern's synonym standing for its last part", () => {
  it("毋單淨…又過（還） is 毋單淨…還", () => {
    expect(parseForms("dabu", "毋單淨…又過（還）", "mˇ dan+ ciangˋ... rhiuˋ goˋ (hanˇ)").forms).toEqual([
      { hanzi: "毋單淨…又過", pinyin: "mˇ dan+ ciangˋ... rhiuˋ goˋ" },
      { hanzi: "毋單淨…還", pinyin: "mˇ dan+ ciangˋ... hanˇ", synonym: true },
    ]);
  });
  it("…項（町） is …町; a whole pattern synonym stays", () => {
    expect(parseForms("raoping", "…項（町）", "...hongˊ(nenˇ)").forms[1]).toEqual({ hanzi: "…町", pinyin: "...nenˇ", synonym: true });
    expect(parseForms("sixian", "拜…（禮拜…）", "bai... (liˊ bai...)").forms[1]).toEqual({ hanzi: "禮拜…", pinyin: "liˊ bai...", synonym: true });
  });
});
