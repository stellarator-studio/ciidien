import { describe, expect, it } from "vitest";
import { extractSheet, glossLineExamples, glossMentions, headerField, inlineExamples, joinLines, matchFullStop, pairExamples, sheetLevel, splitGlossExamples, tidyText } from "../src/extract.ts";
import type { Sheet } from "../src/raw/spreadsheet.ts";

describe("headers", () => {
  it("maps the header variants seen across years", () => {
    expect(headerField("編碼")).toBe("code");
    expect(headerField("四縣腔客語詞彙")).toBe("headword");
    expect(headerField("饒平腔客語音標")).toBe("pinyin");
    expect(headerField("四縣華語詞義/例句")).toBe("glossExamples");
    expect(headerField("詔安腔華語詞義／客語舉例")).toBe("glossExamples");
    expect(headerField("大埔華語詞義")).toBe("gloss");
    expect(headerField("舉例華譯")).toBe("translations");
    expect(headerField("錄音／剪輯情形")).toBeUndefined();
    // 107–109
    expect(headerField("級別")).toBe("code");
    expect(headerField("大埔腔")).toBe("headword");
    expect(headerField("舉例")).toBe("examples");
    expect(headerField("華語翻譯")).toBe("translations");
  });

  it("levels from sheet names", () => {
    expect(sheetLevel("中高級-四縣")).toBe(3);
    expect(sheetLevel("基礎級-海陸")).toBe(0);
    expect(sheetLevel(" 初級-海陸")).toBe(1);
    expect(sheetLevel("高級-饒平")).toBe(4);
  });
});

describe("gloss and examples", () => {
  it("splits 中高級/高級 combined cells", () => {
    expect(splitGlossExamples("手部折到、扭傷。\n例如：𠊎打籃球該下手拗著。")).toEqual({ gloss: "手部折到、扭傷。", examples: "𠊎打籃球該下手拗著。" });
  });

  it("finds inline quoted examples", () => {
    expect(inlineExamples("形容潔白的樣子。例如「天頂个雲白雪雪仔」、「油桐花白雪雪仔」。")).toEqual(["天頂个雲白雪雪仔", "油桐花白雪雪仔"]);
    expect(inlineExamples("一直在發抖。例「疾到直直掣」、「驚到直直顫」。")).toEqual(["疾到直直掣", "驚到直直顫"]);
  });

  it("pairs examples with translations and strips source tags", () => {
    const issues: string[] = [];
    expect(pairExamples("天年倒貶，朳仔打牛眼。（諺）\n例如：第二句", "天氣反常。\n第二譯", issues)).toEqual([
      { text: "天年倒貶，朳仔打牛眼。", translation: "天氣反常。", tag: "諺" },
      { text: "第二句", translation: "第二譯" },
    ]);
    expect(issues).toEqual([]);
  });

  it("finds wordings with the same meaning named in the gloss", () => {
    expect(glossMentions("比如，亦可說「比論、比論講、可比」")).toEqual(["比論", "比論講", "可比"]);
    expect(glossMentions("表事態嚴重，糟糕了！又作「壞哩（吔）」。")).toEqual(["壞哩", "壞吔"]);
    expect(glossMentions("煩人囉嗦事特別多。也可說「漦鼻極（盡）多」。")).toEqual(["漦鼻極多", "漦鼻盡多"]);
    expect(glossMentions("迷失了方向，亦有「鬼打牆」一說。")).toEqual(["鬼打牆"]);
    expect(glossMentions("很難看；亦可說「毋好䀴相（毋好看相／毋好䀴相）」。")).toEqual(["毋好䀴相", "毋好看相"]);
    expect(glossMentions("感到不自在的感覺。另言「虐虐削削」。")).toEqual(["虐虐削削"]);
    expect(glossMentions("和諧，另言「和和挼挼」，意思相同。")).toEqual(["和和挼挼"]);
    expect(glossMentions("沾水使溼；另言「搵溼」即沾溼。")).toEqual([]);
    // Other words or meanings, not the headword's synonyms.
    expect(glossMentions("裝死；又如「詐睡」為裝睡")).toEqual([]);
    expect(glossMentions("鑿井。又「頓空仔」即鑿洞。")).toEqual([]);
    expect(glossMentions("嘲諷、挖苦。亦可用「㸐人」表示用尖酸刻薄的話去挑釁人。")).toEqual([]);
    expect(glossMentions("常說「豬肚面時時變」，亦有說「春天面時時變」。")).toEqual([]);
  });

  it("finds examples on extra gloss lines", () => {
    expect(glossLineExamples("飆車。\n例句：後生人毋好學人飆車，當危險。")).toEqual({ gloss: "飆車。", examples: ["後生人毋好學人飆車，當危險。"] });
  });

  it("splits one translation line covering several examples", () => {
    const issues: string[] = [];
    expect(pairExamples("肚枵咧。\n愛有手路菜。", "肚子好餓。要有拿手菜。", issues).map((x) => x.translation)).toEqual(["肚子好餓。", "要有拿手菜。"]);
    expect(pairExamples("失電\n無電", "停電、沒電", issues).map((x) => x.translation)).toEqual(["停電", "沒電"]);
    expect(issues).toEqual([]);
  });

  it("drops repeated examples", () => {
    const issues: string[] = [];
    expect(pairExamples("甲。\n乙。\n甲。", "A.\nB.", issues)).toHaveLength(2);
    expect(issues).toEqual([]);
  });
});

const sheet = (row: string[]): Sheet => ({
  name: "中高級-四縣",
  rows: [["編號", "四縣客家語", "四縣客語標音", "四縣華語詞義/例句", "四縣翻譯", "備註", "詞性1", "詞性2", "分類"], row],
});

describe("text typography", () => {
  it("drops spaces beside fullwidth punctuation, unifies ellipses and dashes", () => {
    expect(tidyText("當人家的秘書， 要幫老闆提公事包。")).toBe("當人家的秘書，要幫老闆提公事包。");
    expect(tidyText("閹雞仔 （雞／雞仔）。")).toBe("閹雞仔（雞／雞仔）。");
    expect(tidyText("龔字典用(齒星) ，教育部用狌")).toBe("龔字典用(齒星)，教育部用狌");
    expect(tidyText("應該是這樣...才對。")).toBe("應該是這樣…才對。");
    expect(tidyText("蝦公過河－－打卵退。")).toBe("蝦公過河——打卵退。");
    expect(tidyText("牽豬哥─賺暢。")).toBe("牽豬哥——賺暢。");
    expect(tidyText("十二月个大菜—上心")).toBe("十二月个大菜——上心");
  });

  it("joins lines of a gloss or note", () => {
    expect(joinLines("火燒起來了。\n如「屋仔著火」。")).toBe("火燒起來了。如「屋仔著火」。");
    expect(joinLines("本讀aˇ zi^\n口語aˇ zeˋ")).toBe("本讀aˇ zi^；口語aˇ zeˋ");
  });

  it("gives both an example and its translation a full stop when one has it", () => {
    expect(matchFullStop("這豬肉當肥，阿爸較毋好", "這豬肉很肥，爸爸比較不喜歡。")).toEqual(["這豬肉當肥，阿爸較毋好。", "這豬肉很肥，爸爸比較不喜歡。"]);
    expect(matchFullStop("飯糝黏在嘴角項。", "飯粒黏在嘴角上")).toEqual(["飯糝黏在嘴角項。", "飯粒黏在嘴角上。"]);
    expect(matchFullStop("包起或捲起，", "捲起來。")).toEqual(["包起或捲起。", "捲起來。"]);
    // ！ and ？ are kept.
    expect(matchFullStop("還無慆哦！", "真是無趣。")).toEqual(["還無慆哦！", "真是無趣。"]);
    expect(matchFullStop("拼毛辮仔（毛辮／毛辮仔）", "綁辮子。")).toEqual(["拼毛辮仔（毛辮／毛辮仔）。", "綁辮子。"]);
    // Already ended: a note after the full stop, or the stop inside closing quotes.
    expect(matchFullStop("學校前有車牌。（空間）", "學校前面有站牌。")).toEqual(["學校前有車牌。（空間）", "學校前面有站牌。"]);
    expect(matchFullStop("大骼雞慢啼。", "大隻的雞比較慢啼。（喻大器晚成）")).toEqual(["大骼雞慢啼。", "大隻的雞比較慢啼。（喻大器晚成）"]);
    expect(matchFullStop("俗話講：「家無噥哢公，項項空。」", "俗話說：「…樣樣空。」意為…增加。")).toEqual(["俗話講：「家無噥哢公，項項空。」", "俗話說：「…樣樣空。」意為…增加。"]);
    // Neither has a full stop: unchanged.
    expect(matchFullStop("分蟲仔蜒著", "被蟲爬過而灼傷皮膚")).toEqual(["分蟲仔蜒著", "被蟲爬過而灼傷皮膚"]);
    expect(matchFullStop("毋知得麼个劖著？", "不知道被什麼刺到！")).toEqual(["毋知得麼个劖著？", "不知道被什麼刺到！"]);
  });
});

describe("extractSheet — example layouts in 115", () => {
  it("quoted phrases in the gloss come before the example block", () => {
    const res = extractSheet(115, "x.ods", sheet(["9-13", "飽飽", "bauˋ bauˋ", "滿滿的。例如「肚屎飽飽」、「賺到飽飽」。\n例如：這皮包弓到飽飽。", "肚子飽飽。\n賺得滿滿。\n這皮包塞得爆滿。"]));
    expect(res.entries[0]!.examples.map((x) => x.text)).toEqual(["肚屎飽飽。", "賺到飽飽。", "這皮包弓到飽飽。"]);
    expect(res.issues).toEqual([]);
  });

  it("an example on the second gloss line", () => {
    const res = extractSheet(115, "x.ods", sheet(["6-45", "濫膏糜", "lam goˊ moiˇ", "爛泥巴。\n落雨天，滿哪仔係濫膏糜。", "下雨天，到處是爛泥巴。"]));
    expect(res.entries[0]!.gloss).toBe("爛泥巴。");
    expect(res.entries[0]!.examples).toEqual([{ text: "落雨天，滿哪仔係濫膏糜。", translation: "下雨天，到處是爛泥巴。" }]);
  });

  it("a translation that repeats the gloss with no example is ignored", () => {
    const res = extractSheet(115, "x.ods", sheet(["17-14", "內才", "nui coiˇ", "知識學問。", "知識學問。"]));
    expect(res.entries[0]!.examples).toEqual([]);
    expect(res.issues).toEqual([]);
  });

  it("private-use characters are mapped", () => {
    const res = extractSheet(115, "x.ods", sheet(["4-157", "嘴擘擘", "zoi bagˋ bagˋ", "嘴巴開開的。\n例如：老弟一\uE459床就嘴擘擘。", "弟弟一起床就嘴巴開開的。"]), { pua: new Map([["\uE459", "䟘"]]) });
    expect(res.entries[0]!.examples[0]!.text).toBe("老弟一䟘床就嘴擘擘。");
    // Reported once per cell and character, for the errata.
    expect(res.privateUse).toEqual([{ code: "4-157", field: "glossExamples", char: "\uE459" }]);
  });
});

describe("extractSheet — layouts of 107–109", () => {
  const row = (cells: string[]) => extractSheet(107, "x.ods", sheet(cells)).entries[0]!;

  it("examples marked 「例：」 on lines of their own, or quoted after 如講", () => {
    expect(row(["4-154", "攝", "ngiabˋ", "包起或捲起\n例：攝起來。", "捲起來。"])).toMatchObject({ gloss: "包起或捲起", examples: [{ text: "攝起來。", translation: "捲起來。" }] });
    expect(row(["4-154", "攝", "ngiabˋ", "包起或捲起，如講「攝起來」。", "捲起來。"]).examples).toEqual([{ text: "攝起來。", translation: "捲起來。" }]);
  });

  it("quoted phrases translated on one line", () => {
    expect(row(["4-20", "撆", "biedˋ", "輕輕拍打。例如「撆屎朏」、「撆嘴角」。", "輕拍屁股、打嘴角"]).examples.map((x) => x.translation)).toEqual(["輕拍屁股", "打嘴角"]);
  });

  it("tags in half-width parentheses or written out", () => {
    const issues: string[] = [];
    expect(pairExamples("壞種毋斷。(諺)。\n唱山歌。（山歌）\n外甥打燈籠。(歇後語)。", "壞種不斷。\n唱山歌。\n照舊。", issues).map((x) => [x.text, x.tag])).toEqual([
      ["壞種毋斷。", "諺"],
      ["唱山歌。", "山"],
      ["外甥打燈籠。", "歇"],
    ]);
  });

  it("codes left with no entry are skipped; 「15代詞」 and 「數量詞/名詞」 as parts of speech", () => {
    const res = extractSheet(109, "x.ods", {
      name: "初級-大埔",
      rows: [
        ["編號", "大埔客家語", "大埔客語標音", "大埔華語詞義", "大埔例句", "大埔翻譯", "備註", "詞性1", "詞性2", "分類"],
        ["3-145", "", "", "", "", "", "", "", "", ""],
        ["15-5", "該", "gai^", "那", "", "", "", "15代詞", "", "15代詞"],
        ["16-67", "錢", "cienˇ", "錢", "", "", "", "數量詞/名詞", "", "16 數詞量詞"],
      ],
    });
    expect(res.issues).toEqual([]);
    expect(res.entries.map((e) => [e.code, e.pos, e.category])).toEqual([
      ["15-5", ["代詞"], "15代詞"],
      ["16-67", ["數/量詞", "名詞"], "16數詞量詞"],
    ]);
  });

  it("sheets of recording scripts are skipped, not the list 107 大埔 中級 calls 錄音修改", () => {
    const rows = [
      ["編號", "大埔客家語", "大埔客語標音", "大埔華語詞義", "大埔例句", "大埔翻譯"],
      ["1-1", "醫", "rhi+", "醫治", "", ""],
    ];
    const file = "中級詞彙(大埔腔).ods";
    expect(extractSheet(107, file, { name: "錄音修改", rows }).entries).toHaveLength(1);
    expect(extractSheet(109, file, { name: "中級詞彙錄音稿-男", rows }).skipped).toMatch(/internal/);
  });
});

describe("extractSheet", () => {
  it("reads rows and skips placeholders", () => {
    const res = extractSheet(115, "x.ods", {
      name: "中高級-四縣",
      rows: [
        ["編號", "四縣客家語", "四縣客語標音", "四縣華語詞義/例句", "四縣翻譯", "備註", "詞性1", "詞性2", "分類"],
        ["1-2", "拗著", "auˋ doˋ ", "手部折到、扭傷。\n例如：𠊎打籃球該下手拗著。", "我打籃球時手扭傷。", "", "動詞", "", "1人體與醫療"],
        ["此級無此單元"],
      ],
    });
    expect(res.issues).toEqual([]);
    expect(res.entries).toEqual([
      {
        year: 115,
        dialect: "sixian",
        level: 3,
        code: "1-2",
        category: "1人體與醫療",
        pos: ["動詞"],
        forms: [{ hanzi: "拗著", pinyin: "auˋ doˋ" }],
        gloss: "手部折到、扭傷。",
        examples: [{ text: "𠊎打籃球該下手拗著。", translation: "我打籃球時手扭傷。" }],
        note: "",
        raw: { headword: "拗著", pinyin: "auˋ doˋ" },
      },
    ]);
  });

  it("a part of speech repeated in both columns is kept once", () => {
    const res = extractSheet(115, "x.ods", {
      name: "初級-四縣",
      rows: [
        ["編號", "四縣客家語", "四縣客語標音", "四縣華語詞義", "四縣例句", "四縣翻譯", "備註", "詞性1", "詞性2", "分類"],
        ["5-75", "水紅色", "suiˋ fungˇ sedˋ", "粉紅色", "水紅色个果汁。", "粉紅色的果汁。", "", "名詞", "名詞", "5抽象概念與形容"],
      ],
    });
    expect(res.entries[0]!.pos).toEqual(["名詞"]);
  });

  it("111 高級: columns it ignores, the total row, fields it does not publish", () => {
    const res = extractSheet(111, "x.ods", {
      name: "高級-四縣",
      rows: [
        ["編碼", "四縣客語詞彙", "四縣客語音標", "南四縣客語", "南四縣音標", "四縣腔華語辭義／客語舉例", "備註", "分類", "修正註記", "中央討論結果"],
        ["1-1", "鴨公聲", "abˋ gungˊ sangˊ", "", "", "男性青春期所發出的低沉聲音。", "", "1人體與醫療"],
        ["共1"],
      ],
    });
    expect(res.issues).toEqual([]);
    expect(res.entries.map((e) => e.code)).toEqual(["1-1"]);
    expect(res.unpublished).toEqual(["pos", "translations"]);
  });
});
