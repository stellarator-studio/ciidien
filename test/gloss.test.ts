import { describe, expect, it } from "vitest";
import { glossMentions, mentionGloss, newExamples, relatedOf, splitGloss } from "../src/gloss.ts";

describe("splitGloss", () => {
  const split = (gloss: string, ...wordings: string[]) => {
    const { meaning, examples, notes } = splitGloss(gloss, wordings);
    return [meaning, ...examples.map(([t, says]) => (says ? `${t}=${says}` : t)), ...notes.map((n) => `※${n.text}`)];
  };

  it("takes the examples quoted at the end off, whatever stop is before them", () => {
    expect(split("磨牙、咬著牙。例如「睡到齧牙」、「譴到齧牙」。", "齧牙")).toEqual(["磨牙、咬著牙。", "睡到齧牙", "譴到齧牙"]);
    expect(split("染，如「染頭那毛」、「染紅卵」。", "染")).toEqual(["染。", "染頭那毛", "染紅卵"]);
    expect(split("使用東西很節儉的樣子。如「省省仔食」、「省省仔用」", "省省仔")).toEqual(["使用東西很節儉的樣子。", "省省仔食", "省省仔用"]);
    expect(split("盞。例「一葩電火」。", "葩")).toEqual(["盞。", "一葩電火"]);
  });

  it("reads what the gloss says they mean", () => {
    expect(split("跨越，例如「𨃰過去」即跨越過去，「𨃰戶檻」即跨過門檻。", "𨃰")).toEqual(["跨越。", "𨃰過去=跨越過去", "𨃰戶檻=跨過門檻"]);
    expect(split("捲衣服或雙手抱持著東西，例如「攎褲腳」、「攎褲頭」即提褲腳、提褲頭。", "攎")).toEqual(["捲衣服或雙手抱持著東西。", "攎褲腳=提褲腳", "攎褲頭=提褲頭"]);
    expect(split("開口與人說話問候的態度，例如「嘴碼異好」即指善於開口向人問好，貼心的樣子。「好嘴碼」即嘴很甜。", "嘴碼")).toEqual([
      "開口與人說話問候的態度。",
      "嘴碼異好=善於開口向人問好，貼心的樣子",
      "好嘴碼=嘴很甜",
    ]);
  });

  it("takes other wordings off", () => {
    expect(split("懷疑，亦可說「狐疑」")).toEqual(["懷疑"]);
    expect(split("形容食物的味道極苦。亦可說「苦丟丟仔」。")).toEqual(["形容食物的味道極苦。"]);
    expect(split("和諧，另言「和和挼挼」，意思相同。")).toEqual(["和諧。"]);
    expect(split("表事態嚴重，糟糕了！又作「壞哩（吔）」。")).toEqual(["表事態嚴重，糟糕了！"]);
    expect(split("指房子之縱深度很深，亦可說「深落落」，反義詞為「淺間」。")).toEqual(["指房子之縱深度很深。", "※反義詞為「淺間」。"]);
    expect(split("喻事情很容易，亦可說「軟籽」；反義詞「硬斗」則表困難。")).toEqual(["喻事情很容易。", "※反義詞「硬斗」則表困難。"]);
    expect(split("跳腳，氣急敗壞的樣子；同義詞有「蹦飆」、「蹦蹦跳」。")).toEqual(["跳腳，氣急敗壞的樣子。"]);
    expect(split("跳腳，氣急敗壞的樣子；近義詞有「蹦飆」。")).toEqual(["跳腳，氣急敗壞的樣子。"]);
    expect(split("形容很生氣的樣子。另「火屎𤊶天」亦同義。")).toEqual(["形容很生氣的樣子。"]);
    expect(split("混合在一起。同「攞攞合合」。")).toEqual(["混合在一起。"]);
    expect(split("老是做錯；義同「三做四毋著」。")).toEqual(["老是做錯。"]);
    expect(split("包得緊緊的、包得密密的。基本上和「包塞塞」和包密密是相同意思。")).toEqual(["包得緊緊的、包得密密的。"]);
    expect(split("用火燒房子的方式驅趕老鼠，指小題大作，得不償失，同「殺雞取卵」。")).toEqual(["用火燒房子的方式驅趕老鼠，指小題大作，得不償失。", "※同「殺雞取卵」。"]);
    expect(split("沾水使溼；另言「搵溼」即沾溼。")).toEqual(["沾水使溼。", "※另言「搵溼」即沾溼。"]);
  });

  it("keeps another sense of the headword, as an aside", () => {
    const gloss = "形容人的個性強硬頑固；現在針對堅持己見，不畏強勢的人也稱「硬頸」。";
    expect(split(gloss, "硬頸")).toEqual(["形容人的個性強硬頑固。", "※現在針對堅持己見，不畏強勢的人也稱「硬頸」。"]);
  });

  it("takes what is said of them off too", () => {
    expect(split("屬黏土的土質，多用來燒陶瓷器用。因而也可稱為「陶盎泥」。")).toEqual(["屬黏土的土質，多用來燒陶瓷器用。"]);
    expect(split("甘甜的味道。亦可說「甘甘」，強調甘的滋味。")).toEqual(["甘甜的味道。"]);
    expect(split("高度略有差異；形容身高有高有矮亦可說「高低伏」；形容梯田亦可說「高低碫」、「高低巖」。")).toEqual(["高度略有差異。"]);
  });

  it("keeps what comes after the examples", () => {
    expect(split("散亂的樣子，例如「東西鬞交交」、「頭那毛鬞交交」，亦可說「鬞鬅鬅」、「鬞鬞」。", "鬞交交")).toEqual(["散亂的樣子。", "東西鬞交交", "頭那毛鬞交交"]);
    expect(split("用手背把東西用力推開，如「覂淨淨」意即為推光光。亦有翻覆之義，如「覂忒」意即翻倒。", "覂")).toEqual(["用手背把東西用力推開。亦有翻覆之義。", "覂淨淨=推光光", "覂忒=翻倒"]);
  });

  it("finds a word said apart, not other words or a pattern", () => {
    expect(split("摻入水、稀釋，例如「滾水忒燒，敨兜冷水」。", "敨水")).toEqual(["摻入水、稀釋。", "滾水忒燒，敨兜冷水"]);
    expect(split("裝死；又如「詐睡」為裝睡、「詐毋知」為假裝不知情。", "詐死")).toEqual(["裝死。", "※又如「詐睡」為裝睡、「詐毋知」為假裝不知情。"]);
    expect(split("沒得吃。此句式亦可插入名詞，如「無飯好食」。", "無好食")).toEqual(["沒得吃。", "※此句式亦可插入名詞，如「無飯好食」。"]);
    expect(split("常用於比喻見風轉舵的人，如「牆頭草」。", "南風草", "牆頭草")).toEqual(["常用於比喻見風轉舵的人。", "※如「牆頭草」。"]);
    for (const [gloss, ...wordings] of [
      ["乾燥物變濕，如糖鹽之類吸收空氣中之水分而變濕。", "轉潤"],
    ] as [string, ...string[]][])
      expect(split(gloss, ...wordings)).toEqual([gloss]);
  });
});

describe("splitGloss notes", () => {
  const split = (gloss: string, ...wordings: string[]) => {
    const { meaning, notes } = splitGloss(gloss, wordings);
    return [meaning, ...notes.map((n) => (n.related.length ? `${n.text}→${n.related.join("、")}` : n.text))];
  };

  it("takes what is said of other wordings off, so dialects quoting their own have one meaning", () => {
    expect(split("趕上，「赴毋著」即為來不及、趕不上之意", "赴著")).toEqual(["趕上", "「赴毋著」即為來不及、趕不上之意。→赴毋著"]);
    expect(split("趕上，「無赴著」即為來不及、趕不上之意", "赴著")).toEqual(["趕上", "「無赴著」即為來不及、趕不上之意。→無赴著"]);
    expect(split("愛管閒事的男子；愛管閒事的女子則稱為「插事嫲（葉煠嫲）」。", "插事牯")).toEqual([
      "愛管閒事的男子。",
      "愛管閒事的女子則稱為「插事嫲（葉煠嫲）」。→插事嫲、葉煠嫲",
    ]);
    expect(split("頭上頭髮形成的漩渦，雙髮旋。傳說雙旋者，個性很兇，因而有「雙旋牯，惡過老虎」之說。", "雙旋")).toEqual([
      "頭上頭髮形成的漩渦，雙髮旋。",
      "傳說雙旋者，個性很兇，因而有「雙旋牯，惡過老虎」之說。",
    ]);
  });

  it("keeps the senses before a note, and takes a bare 反之 with it", () => {
    expect(split("能；可以，「做毋得」即為不可以之意", "做得")).toEqual(["能；可以", "「做毋得」即為不可以之意。→做毋得"]);
    expect(split("生日在十一至十二月的人；反之，生日在一至二月的人稱之「年頭人」。", "年尾人")).toEqual(["生日在十一至十二月的人。", "反之，生日在一至二月的人稱之「年頭人」。→年頭人"]);
    expect(split("超過一些，指非接近但超過底線，反之，非常接近但不超過底線則為「…邊仔」；亦指收成的作物中，不合格的部分。", "…外仔")).toEqual([
      "超過一些，指非接近但超過底線；亦指收成的作物中，不合格的部分。",
      "反之，非常接近但不超過底線則為「…邊仔」。→…邊仔",
    ]);
  });

  it("takes the headword's own quotes, 華語 and others' examples off as asides, naming no words", () => {
    expect(split("形容人的個性強硬頑固；現在針對堅持己見，不畏強勢的人也稱「硬頸」。", "硬頸")).toEqual([
      "形容人的個性強硬頑固。",
      "現在針對堅持己見，不畏強勢的人也稱「硬頸」。",
    ]);
    expect(split("再；才、只有，相當於華語的「才」", "正")).toEqual(["再；才、只有", "相當於華語的「才」。"]);
    expect(split("非常疲累，引申為「嚴重」的用法。", "悿")).toEqual(["非常疲累。", "引申為「嚴重」的用法。"]);
    expect(split("「coi」為一截。「caiˇ」指的是一尺見方，1立方英呎俗稱「1材」。", "材")).toEqual(["「coi」為一截。", "「caiˇ」指的是一尺見方，1立方英呎俗稱「1材」。"]);
  });

  it("keeps a first sentence about its quotes when nothing else is the meaning", () => {
    for (const [gloss, ...wordings] of [
      ["為「幾下」一詞合音而產生，猶如華語中的「好幾…」", "幾"],
      ["「空」指洞穴，「壢」指溝壑，「一空一壢」是指包括洞、溝的所有地區。", "一空一壢"],
    ] as [string, ...string[]][])
      expect(split(gloss, ...wordings)).toEqual([gloss]);
  });

  it("names as words the wordings a note gives, not what they mean, 華語 or sayings", () => {
    expect(relatedOf("「下想」則為「下截」，指手臂或腿的下半部。", ["上想"])).toEqual(["下想"]);
    expect(relatedOf("表「那一帶」之意則為「該搭仔（該跡仔）」。", ["這搭仔"])).toEqual(["該搭仔", "該跡仔"]);
    expect(relatedOf("另「內底褲（內褲）」即內褲。", ["內底衫"])).toEqual(["內底褲", "內褲"]);
    expect(relatedOf("曾祖母為「細妹太」或「婆太」。", ["公太"])).toEqual(["細妹太", "婆太"]);
    expect(relatedOf("源自「三兩人講四兩話」。", ["四兩話"])).toEqual([]);
    expect(relatedOf("「滮」指拋物線方式射出水柱。", ["滮尿"])).toEqual([]);
    expect(relatedOf("相反詞為「好」，表示好的。", ["毋好"])).toEqual(["好"]);
  });
});

describe("mentionGloss", () => {
  it("gives a wording more is said of a gloss of its own", () => {
    expect(mentionGloss("甘甜的味道。亦可說「甘甘」，強調甘的滋味。", "甘", "甘甘")).toBe("來自「甘」詞條，強調甘的滋味。");
    expect(mentionGloss("衣物破爛，亦可說「爛爛擐擐」或「爛膣爛擐」，即形容衣物破爛不堪。", "爛擐", "爛膣爛擐")).toBe("來自「爛擐」詞條，形容衣物破爛不堪。");
    const uneven = "高度略有差異；形容身高有高有矮亦可說「高低伏」；形容梯田亦可說「高低碫」、「高低巖」。";
    expect(mentionGloss(uneven, "高低齾", "高低伏")).toBe("來自「高低齾」詞條，形容身高有高有矮。");
    expect(mentionGloss(uneven, "高低齾", "高低巖")).toBe("來自「高低齾」詞條，形容梯田。");
    for (const g of ["懷疑，亦可說「狐疑」", "懷疑，亦可說「狐疑」，反義詞為「信」。", "懷疑，另言「狐疑」，意思相同。"]) expect(mentionGloss(g, "疑狐", "狐疑")).toBe("");
  });
});

describe("glossMentions", () => {
  it("finds wordings with the same meaning named in the gloss", () => {
    expect(glossMentions("比如，亦可說「比論、比論講、可比」")).toEqual(["比論", "比論講", "可比"]);
    expect(glossMentions("表事態嚴重，糟糕了！又作「壞哩（吔）」。")).toEqual(["壞哩", "壞吔"]);
    expect(glossMentions("煩人囉嗦事特別多。也可說「漦鼻極（盡）多」。")).toEqual(["漦鼻極多", "漦鼻盡多"]);
    expect(glossMentions("迷失了方向，亦有「鬼打牆」一說。")).toEqual(["鬼打牆"]);
    expect(glossMentions("很難看；亦可說「毋好䀴相（毋好看相／毋好䀴相）」。")).toEqual(["毋好䀴相", "毋好看相"]);
    expect(glossMentions("感到不自在的感覺。另言「虐虐削削」。")).toEqual(["虐虐削削"]);
    expect(glossMentions("和諧，另言「和和挼挼」，意思相同。")).toEqual(["和和挼挼"]);
    expect(glossMentions("沾水使溼；另言「搵溼」即沾溼。")).toEqual([]);
    expect(glossMentions("比較起來好多了，同義詞如「還較（過）正」、「還較（過）好」。")).toEqual(["還較正", "還過正", "還較好", "還過好"]);
    expect(glossMentions("形容很生氣的樣子。另「火屎轟天、火屎擘壢著」亦同義。")).toEqual(["火屎轟天", "火屎擘壢著"]);
    expect(glossMentions("混合在一起。同「攞攞合合」。")).toEqual(["攞攞合合"]);
    expect(glossMentions("老是做錯；義同「三做四毋著」。")).toEqual(["三做四毋著"]);
    expect(glossMentions("包得緊緊的、包得密密的。基本上和「包塞塞」是相同意思。")).toEqual(["包塞塞"]);
    expect(glossMentions("指小題大作，得不償失，同「殺雞取卵」。")).toEqual([]);
    expect(glossMentions("以腳部除田草，不同於「挲草」，「挲草」表用手除草。")).toEqual([]);
    // Other words or meanings, not the headword's synonyms.
    expect(glossMentions("裝死；又如「詐睡」為裝睡")).toEqual([]);
    expect(glossMentions("鑿井。又「頓空仔」即鑿洞。")).toEqual([]);
    expect(glossMentions("嘲諷、挖苦。亦可用「㸐人」表示用尖酸刻薄的話去挑釁人。")).toEqual([]);
    expect(glossMentions("常說「豬肚面時時變」，亦有說「春天面時時變」。")).toEqual([]);
  });
});

describe("newExamples", () => {
  it("leaves out those the entry has already", () => {
    const parts = splitGloss("染，如「染頭那毛」、「染紅卵」。", ["染"]);
    expect(newExamples(parts, ["染頭那毛。"])).toEqual([["染紅卵", ""]]);
  });
});

describe("splitGloss labels", () => {
  const split = (g: string, w: string) => {
    const p = splitGloss(g, [w]);
    return [p.meaning, p.notes.map((n) => n.text)];
  };
  it("takes the labels out, said in full", () => {
    expect(split("喻做事反其道而行。（歇）", "捉猴入山")).toEqual(["喻做事反其道而行。", ["歇後語"]]);
    expect(split("喻做事反其道而行。（諺）", "捉猴入山")).toEqual(["喻做事反其道而行。", ["諺語"]]);
    expect(split("語助詞（日語借音），表確定。", "得是")).toEqual(["語助詞，表確定。", ["日語借音"]]);
    expect(split("吝嗇；笨拙；低劣。（閩南語借詞）", "跤梢")).toEqual(["吝嗇；笨拙；低劣。", ["閩南語借詞"]]);
  });
  it("takes along what a label ending a sentence has after it", () => {
    expect(split("假有心（歇）。比喻一個人虛情假意。冬天出產的芥菜，外表豐碩。", "六月大菜")).toEqual(["假有心。", ["歇後語", "比喻一個人虛情假意。冬天出產的芥菜，外表豐碩。"]]);
  });
  it("keeps which reading it is in the meaning", () => {
    expect(split("面、排（房子），「兩槓屋」之讀音。", "槓")).toEqual(["面、排（房子），「兩槓屋」之讀音。", []]);
  });
  it("keeps the word with a number in the meaning", () => {
    expect(split("專有名詞，1立方英呎俗稱「1材」。", "材")).toEqual(["專有名詞，1立方英呎俗稱「1材」。", []]);
  });
});
