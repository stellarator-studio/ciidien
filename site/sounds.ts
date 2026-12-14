/**
 * 音韻 (/phonology): initials, finals (syllabic consonants with them) and tones as the 115 lists
 * explain them (src/phonology.ts), in tables like the 詞表 overview: a column for each dialect and
 * place, the number of hanzi of the lists read so in each (opened under the row), and the sounds
 * the lists read where the book does not give them marked; 連讀變調: each place's changes as a
 * diagram (site/sandhi-graph.ts), and the rules with the book's examples; then how the tones of two
 * places correspond.
 * 單字 (/c/<hanzi>): every reading of a hanzi in the lists, grouped across dialects
 * (site/char-groups.ts), with the words read so. 字卡: those groups in short, above the search
 * results for one hanzi.
 */
import { getOr, pushTo } from "../src/collections.ts";
import type { DialectId } from "../src/model.ts";
import {
  COLUMNS,
  finalGroups,
  finalRow,
  FINAL_NOTES,
  hasSound,
  initialRow,
  INITIAL_NOTES,
  INITIALS,
  parseSyllable,
  SYLLABIC,
  syllabicRow,
  SYLLABIC_NOTE,
  TONE_COLUMNS,
  toneOf,
  toneSystem,
  columnOf,
  type Column,
  type SoundRow,
  type Syllable,
  type Tone,
  type ToneSystem,
} from "../src/phonology.ts";
import type { SiteChars } from "../src/site-data.ts";
import type { CorrespondenceData } from "../src/sound-correspondence.ts";
import { applyGroupFixes, groupReadings, readingCorrespondence, type CharGroup, type CharReading, type ReadingCorrespondence } from "./char-groups.ts";
import { GROUP_FIXES } from "./char-group-fixes.ts";
import { dialectName, hanziChanges, hanziNotes, idx, variantsOf, varietyName, wordsById } from "./data.ts";
import { variantHanzi } from "./hanzi-years.ts";
import { BASE, esc, wordHref } from "./html.ts";
import type { HanziChange } from "./old-hanzi.ts";
import { pinyinSpan, rhyme, toneHtml, toneValueHtml } from "./pinyin.ts";
import { sandhiGraphSvg, toneSvg } from "./sandhi-graph.ts";
import { bandKinds, toneFlowSvg, type FlowTone } from "./tone-flow.ts";
import { changedYear, chipGroup, infoTip, labelTip, placeClass, placeColumns, placeHeads, selectTab, SEP, tipLine } from "./ui.ts";
import { viewShown } from "./views.ts";
import { entryBar } from "./share.ts";

/** A column of the tables: a dialect, or one of its places (苗栗 六堆 美濃, 新竹 卓蘭 平鎮). */
interface Place {
  d: number;
  v: number;
  dialect: DialectId;
  /** 「四縣・六堆」, 「海陸」 */
  name: string;
  /** the column head: 「六堆」, 「海陸」 */
  short: string;
  /** the site variety name, to read pinyin ("" = the base) */
  variety: string;
  /** the book's column for it (南四縣 for 六堆 and 美濃) */
  column: Column;
  tones: ToneSystem;
}

const placesOf = (): Place[] =>
  placeColumns().map(([d, v]) => {
    const { id, name } = idx.dialects[d]!;
    const place = varietyName(d, v);
    const variety = v ? place : "";
    return { d, v, dialect: id, name: place ? `${name}・${place}` : name, short: place || name, variety, column: columnOf(id, variety), tones: toneSystem(id, variety) };
  });

export const charHref = (c: string) => `${BASE}c/${encodeURIComponent(c)}`;
const phonologyHref = (part?: PhonologyPart) => `${BASE}phonology${part ? `/${part}` : ""}`;

const BOOK = "客委會《115年基礎級暨初級詞彙》書前之〈臺灣客語拼音方案〉與〈客語變調規則〉";

// ------------------------------------------------------------ 連讀變調 as the book gives it

type Example = [string, string];
interface SandhiRule {
  /** 陰平（24）＋去聲（55）→ 陽平（11）＋去聲（55）: each 調類 with its 調值 (shown 「vˊ 24 陰平」, tonesInText); a new value no 調類 has by its shape, 中平調（33）; 後字聲調 for a second syllable of several tones */
  text: string;
  examples: Example[];
}
/** Changes not computed: [hanzi, written, read]. */
interface Unruled {
  text: string;
  examples: [string, string, string][];
}

/** Where the rules of 卓蘭 and 平鎮 are from: the book has none. */
export const RAOPING_SANDHI_SOURCE = {
  text: "徐貴榮〈臺灣饒平腔客語的連讀變調（下）〉，教育部《臺灣客語辭典》",
  url: `https://hakkadict.moe.edu.tw/static/resource/${encodeURIComponent("語音")}/${encodeURIComponent("114_002_臺灣饒平腔客語的連讀變調（下）.pdf")}`,
};

interface SandhiPart {
  dialect: DialectId;
  /** a local variety with rules of its own, after the dialect's name */
  variety?: string;
  intro?: string;
  rules: SandhiRule[];
  unruled?: Unruled[];
  /** where the rules are from, if not the book */
  source?: { text: string; url: string };
}

const SANDHI_RULES: Record<string, SandhiPart> = {
  sixian: {
    dialect: "sixian",
    rules: [
      { text: "陰平（24）＋陰平（24）→ 陽平（11）＋陰平（24）", examples: [["新衫", "xinˊ samˊ"], ["買新衫", "maiˊ xinˊ samˊ"]] },
      { text: "陰平（24）＋去聲（55）→ 陽平（11）＋去聲（55）", examples: [["針線", "ziimˊ xien"], ["拿針線", "naˊ ziimˊ xien"]] },
      { text: "陰平（24）＋陽入（5）→ 陽平（11）＋陽入（5）", examples: [["音樂", "imˊ ngog"], ["聽音樂", "tangˊ imˊ ngog"]] },
    ],
  },
  hailu: {
    dialect: "hailu",
    intro: "海陸客語的變調只有前字變調，沒有後字變調；只有上聲（24）與陰入（5）的前字變調，其餘聲調均不發生變調。",
    rules: [
      { text: "上聲（24）＋任何聲調 → 陽去（33）＋後字聲調", examples: [["管理", "gonˊ liˋ"], ["好心", "hoˊ simˋ"], ["水車", "shuiˊ chaˋ"]] },
      { text: "陰入（5）＋任何聲調 → 陽入（2）＋後字聲調", examples: [["竹東", "zhug dungˋ"], ["鐵鎚", "tied chui"], ["叔伯", "shug bag"]] },
    ],
  },
  dabu: {
    dialect: "dabu",
    rules: [
      { text: "陰平（33）＋陽平（113）、上聲（31）、陰入（21）→ 超陰平（35）＋後字聲調", examples: [["肩頭", "gien+ teuˇ"], ["阿嫂", "a+ so^"], ["親戚", "cin+ cid^"]] },
      { text: "陽平（113）＋陽平（113）→ 陰平（33）＋陽平（113）", examples: [["葡萄", "puˇ toˇ"], ["眠床", "minˇ congˇ"]] },
      { text: "去聲（53）＋上聲（31）、去聲（53）、陰入（21）、陽入（54）→ 高平調（55）＋後字聲調", examples: [["電火", "tienˋ fo^"], ["細倈", "seˋ laiˋ"], ["教室", "gauˋ shid^"], ["四月", "siˋ ngiedˋ"]] },
    ],
    unruled: [
      {
        text: "重疊變調：三疊詞中間的字由陰平（33）、上聲（31）變陽平（113）；或首字由陰平（33）、陽平（113）、上聲（31）、陽入（54）變上升的陰平（ˊ）",
        examples: [
          ["靚靚靚", "ziang+ ziang+ ziang+", "ziangˊ ziangˇ ziang+"],
          ["醜醜醜", "chiu^ chiu^ chiu^", "chiuˊ chiuˇ chiu^"],
          ["紅紅紅", "fungˇ fungˇ fungˇ", "fungˊ fung+ fungˇ"],
          ["白白白", "pagˋ pagˋ pagˋ", "pagˊ pagˇ pagˋ"],
        ],
      },
      {
        text: "同化現象：有些詞彙受到聲母或韻尾的影響而產生變化",
        examples: [
          ["檳榔", "bin+ longˇ", "binˊ nongˇ"],
          ["燈籠", "den+ lungˇ", "denˊ nungˇ"],
          ["幾多", "gi^ do+", "gid^ do+"],
          ["隔壁", "gag^ biag^", "gab^ biag^"],
          ["刻耐", "kad^ naiˋ", "kad^ ngaiˋ"],
        ],
      },
    ],
  },
  raoping: {
    dialect: "raoping",
    intro: "雙音詞的變調都是前字變調，後字維持本調。陰平（11）、陽入（5）＋任何聲調都不變調。（陰去併入上聲。）",
    rules: [
      { text: "上聲（53）＋陰平（11）、上聲（53）→ 中平調（33）＋後字聲調", examples: [["老弟", "loˋ teˇ"], ["老酒", "loˋ ziuˋ"], ["正身", "zhinˋ shinˇ"]] },
      { text: "上聲（53）＋陰入（2）、陽平（55）、陽去（24）、陽入（5）→ 陰平（11）＋後字聲調", examples: [["老屋", "loˋ vugˋ"], ["老牛", "loˋ ngiu"], ["老命", "loˋ miangˊ"], ["老實", "loˋ shid"]] },
      { text: "陽平（55）＋陰平（11）、上聲（53）、陰入（2）→ 上聲（53）＋後字聲調", examples: [["頭家", "teu gaˇ"], ["頭擺", "teu baiˋ"], ["頭七", "teu cidˋ"]] },
      { text: "陽平（55）＋陽平（55）、陽去（24）、陽入（5）→ 中平調（33）＋後字聲調", examples: [["頭前", "teu cien"], ["頭份", "teu funˊ"], ["頭頁", "teu rhiab"]] },
      { text: "陽去（24）＋任何聲調 → 中平調（33）＋後字聲調", examples: [["電車", "tienˊ chaˇ"], ["電筆", "tienˊ bidˋ"], ["電鑊", "tienˊ vog"]] },
      { text: "陰入（2）＋任何聲調 → 陽入（5）＋後字聲調", examples: [["竹東", "zhugˋ dungˇ"], ["竹南", "zhugˋ nam"], ["竹葉", "zhugˋ rhiab"]] },
    ],
  },
  zhuolan: {
    dialect: "raoping",
    variety: "卓蘭",
    source: RAOPING_SANDHI_SOURCE,
    intro: "都是前字變調，後字維持本調。陰平（11）＋任何聲調都不變調；陽入（5）＋陰平（11）、上聲（31）、陰入（2）也不變調。（陰去併入上聲。）",
    rules: [
      { text: "上聲（31）＋任何聲調 → 中平調（33）＋後字聲調", examples: [["菜刀", "coi^ doˇ"], ["拜年", "bai^ nenˋ"], ["水粄", "fi^ ban^"], ["打鐵", "da^ tedˋ"]] },
      { text: "陽平（53）＋任何聲調 → 中平調（33）＋後字聲調", examples: [["人蔘", "nginˋ semˇ"], ["泥卵", "neˋ lon^"], ["零件", "lenˋ kien"], ["圓桌", "venˋ zogˋ"]] },
      { text: "陽去（55）＋任何聲調 → 中平調（33）＋後字聲調", examples: [["外甥", "nguai senˇ"], ["後門", "heu munˋ"], ["電線", "ten sen^"], ["電視", "ten si"]] },
      { text: "陰入（2）＋任何聲調 → 陽入（5）＋後字聲調", examples: [["七張", "cidˋ zongˇ"], ["屋脣", "vugˋ finˋ"], ["百貨", "bagˋ fo^"], ["八尺", "badˋ cagˋ"]] },
      { text: "陽入（5）＋陽平（53）、陽去（55）、陽入（5）→ 陰入（2）＋後字聲調", examples: [["月圓", "ngied venˋ"], ["綠豆", "liug teu"], ["入學", "ngib hog"]] },
    ],
  },
  pingzhen: {
    dialect: "raoping",
    variety: "平鎮",
    source: RAOPING_SANDHI_SOURCE,
    intro: "都是前字變調，後字維持本調。陽入（5）＋任何聲調都不變調；其他各調沒有列出的組合也不變調。（陰去併入上聲。）",
    rules: [
      { text: "陰平（11）＋陰平（11）、上聲（31）、陰入（2）→ 上聲（31）＋後字聲調", examples: [["舂臼", "zungˇ kiuˇ"], ["甘蔗", "gamˇ za^"], ["窩壢", "voˇ lagˋ"]] },
      { text: "上聲（31）＋陰平（11）、上聲（31）、陰入（2）→ 中平調（33）＋後字聲調", examples: [["火車", "fo^ caˇ"], ["報紙", "bo^ zii^"], ["面目", "mien^ mugˋ"]] },
      { text: "陽平（53）＋陽平（53）、陽去（55）、陽入（5）→ 陰平（11）＋後字聲調", examples: [["皮鞋", "piˋ heˋ"], ["榕樹", "iungˋ su"], ["銅鑊", "tungˋ vog"]] },
      { text: "陽去（55）＋陰平（11）以外的聲調 → 中平調（33）＋後字聲調", examples: [["病菌", "piang kiunˋ"], ["大細", "tai se^"], ["豆腐", "teu fu"], ["睡目", "fe mugˋ"], ["動物", "tung vud"]] },
      { text: "陰入（2）＋任何聲調 → 陽入（5）＋後字聲調", examples: [["抹刀", "madˋ doˇ"], ["竹筍", "zugˋ sun^"], ["桌腳", "zogˋ giogˋ"], ["雪白", "siedˋ pag"]] },
    ],
  },
  zhaoan: {
    dialect: "zhaoan",
    intro: "詞彙的最後一個字保留本調，前面的字有規則性的變調；三字組前二字變調，最後一字不變調。",
    rules: [
      { text: "上聲（31）＋上聲（31）以外的聲調 → 陰平（11）＋後字聲調", examples: [["起風", "ki^ fungˇ"], ["火爐", "foo^ luˋ"], ["粉筆", "fun^ bidˊ"]] },
      { text: "上聲（31）＋上聲（31）→ 陽去（55）＋上聲（31）", examples: [["老鼠", "loo^ chi^"], ["韭菜", "giu^ coi^"]] },
      { text: "陰入 -b、-d（24）＋任何聲調 → 高促調（5）＋後字聲調", examples: [["北風", "bedˊ fungˇ"], ["接受", "ziabˊ shiu"], ["日頭", "ngidˊ teuˋ"]] },
      { text: "陰入 -ø（g 韻尾消失，24）＋任何聲調 → 陽去（55）＋後字聲調", examples: [["竹筍", "zhuˊ sun^"], ["壁角", "biaˊ gooˊ"], ["腳蹄", "giooˊ teˋ"]] },
      { text: "陽平（53）＋任何聲調 → 中平調（33）＋後字聲調", examples: [["蓮花", "lienˋ faˇ"], ["年底", "neenˋ de^"], ["肥肉", "puiˋ ngiuˊ"]] },
      { text: "陽去（55）＋任何聲調 → 中平調（33）＋後字聲調", examples: [["認真", "ngin zhinˇ"], ["重要", "chung rhioo^"], ["利便", "li pien"]] },
      { text: "陽入 -b、-d（43）＋任何聲調 → 中促調（3）＋後字聲調", examples: [["納稅", "nabˋ fe^"], ["食飯", "shiedˋ pon"], ["熱心", "ngiedˋ simˇ"]] },
      { text: "重疊詞（AA）：入聲以外，相同調類的重疊詞前字讀 55", examples: [["冷冷", "lenˇ lenˇ"], ["苦苦", "ku^ ku^"], ["紅紅", "fungˋ fungˋ"]] },
      { text: "三字組：前二字變調", examples: [["剪頭毛", "zien^ teuˋ mˇ"], ["滾水罐", "gun^ fi^ guan^"], ["田頭家", "teenˋ teuˋ gaˇ"], ["菜頭粄", "coi^ teuˋ ban^"]] },
      {
        text: "後字變調：這些詞第一個字保留本調，後面的字變調（網站逐詞比對這幾個讀音）",
        examples: [["你人", "henˋ nginˋ"], ["𠊎人", "ngaiˋ nginˋ"], ["佢人", "guiˋ nginˋ"], ["𫣆人", "eenˇ nginˋ"], ["好無", "hoo^ moˋ"], ["有無", "rhiuˇ moˋ"], ["入來", "ngibˋ loiˋ"], ["落來", "loo loiˋ"]],
      },
    ],
    unruled: [
      {
        text: "三字組的重疊詞（AAA）有多種變調方式",
        examples: [
          ["紅紅紅", "fungˋ fungˋ fungˋ", "fung55 fung33 fung53"],
          ["苦苦苦", "ku^ ku^ ku^", "ku55 ku55 ku31"],
        ],
      },
    ],
  },
};

// ------------------------------------------------------------ hanzi by sound

/**
 * The hanzi each place reads with each sound: "<place index>|<row key>" → hanzi → readings. Row
 * keys: i<no> (表一), f:<final as written>, y<no> (表三), t<tone index in the place's system>; sounds with
 * no row: ix:<initial>, tx:<mark>.
 */
type SoundIndex = Map<string, Map<string, Set<string>>>;

let soundIndexCache: { chars: SiteChars; places: Place[]; ix: SoundIndex } | undefined;

const addHanzi = (ix: SoundIndex, key: string, c: string, reading: string) =>
  getOr(getOr(ix, key, () => new Map<string, Set<string>>()), c, () => new Set<string>()).add(reading);

/** A syllable's tone as a key: `t<index in the place's tones>`, or `tx:<v|vd><mark>` outside the book. */
function toneKey(p: Place, s: Syllable): string {
  const t = toneOf(p.tones, s);
  return t ? `t${p.tones.tones.indexOf(t)}` : `tx:${rhyme(s.checked)}${s.mark}`;
}

/** 「vˊ 24」 as plain text. */
const toneText = (t: Tone) => `${rhyme(t.checked)}${t.mark} ${t.value}`;

function soundIndex(chars: SiteChars): { places: Place[]; ix: SoundIndex } {
  if (soundIndexCache?.chars === chars) return soundIndexCache;
  const places = placesOf();
  const ix: SoundIndex = new Map();
  // each place's readings, 美濃 with 六堆's where it has none of its own (placeReadings)
  for (const [pi, p] of places.entries())
    for (const [c, rs] of placeReadings(chars, p))
      for (const [r] of rs) {
        const s = parseSyllable(r);
        if (!s) continue;
        const ini = initialRow(s);
        addHanzi(ix, `${pi}|${ini ? `i${ini.no}` : `ix:${s.initial}`}`, c, r);
        addHanzi(ix, `${pi}|${s.syllabic ? `y${syllabicRow(s.final)!.no}` : `f:${s.final}`}`, c, r);
        addHanzi(ix, `${pi}|${toneKey(p, s)}`, c, r);
      }
  soundIndexCache = { chars, places, ix };
  return soundIndexCache;
}

const count = (ix: SoundIndex, key: string) => ix.get(key)?.size ?? 0;

/** A count that opens its hanzi under the row; `outside`: the book does not give the place this sound. */
const countButton = (ix: SoundIndex, key: string, label: string, outside = false) => {
  const n = count(ix, key);
  const tip = outside ? `書中這一腔沒有這個音，詞表裡有 ${n} 字` : `${n} 字，點選列出`;
  return `<button type="button" class="cnt${outside ? " outside" : ""}" data-key="${esc(key)}" data-label="${esc(label)}" aria-expanded="false" title="${esc(tip)}"${
    n ? "" : " disabled"
  }>${n}</button>`;
};

/** Open, switch or close the hanzi of a count, in a row right under its own; `lookup`: a count's hanzi by key. */
function setupCounts(root: HTMLElement, lookup: (key: string) => Map<string, Set<string>> | undefined) {
  root.addEventListener("click", (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>("button.cnt");
    if (!b || !root.contains(b)) return;
    const tr = b.closest("tr")!;
    const next = tr.nextElementSibling as HTMLTableRowElement | null;
    const open = next?.classList.contains("hzrow") ? next : undefined;
    tr.querySelectorAll("button.cnt[aria-expanded=true]").forEach((x) => x.setAttribute("aria-expanded", "false"));
    if (open && open.dataset.key === b.dataset.key) {
      open.remove();
      return;
    }
    const m = lookup(b.dataset.key!);
    if (!m) return;
    const list = [...m]
      .sort((x, y) => x[0].localeCompare(y[0], "zh-Hant"))
      .map(([c, rs]) => `<a href="${charHref(c)}" title="${esc([...rs].join("、"))}">${esc(c)}</a>`)
      .join("");
    const html = `<td colspan="${[...tr.cells].reduce((n, c) => n + c.colSpan, 0)}"><p class="hzhead">${esc(b.dataset.label!)}：${m.size} 字${
      b.classList.contains("outside") ? "（書中這一腔沒有這個音）" : ""
    }</p><div class="hzlist">${list}</div></td>`;
    if (open) open.innerHTML = html;
    else tr.insertAdjacentHTML("afterend", `<tr class="hzrow">${html}</tr>`);
    (tr.nextElementSibling as HTMLElement).dataset.key = b.dataset.key;
    b.setAttribute("aria-expanded", "true");
  });
}

// ------------------------------------------------------------ tables

/** The spelling of a row: 「v」 with 詔安's 「bb」, 「ng(i) [ȵ]」. */
function spellHtml(r: SoundRow): string {
  const alt = Object.entries(r.spellIn ?? {}).map(([, x]) => x);
  return `${esc(r.spell)}${alt.length ? `<span class="alt">（詔安 ${alt.map(esc).join("、")}）</span>` : ""}${r.ipa ? `<span class="alt"> [${esc(r.ipa)}]</span>` : ""}`;
}

/** A table of sounds: the book's rows, then groups (成音節輔音, 表外). */
function soundTable(
  places: Place[],
  ix: SoundIndex,
  corner: string,
  groups: { title?: string; outside?: boolean; rows: { key: string; th: string; label: string; row?: SoundRow }[] }[],
  notes: Map<string, string> = new Map(),
): string {
  const [dialects, varieties] = placeHeads();
  const body = groups
    .filter((g) => g.rows.length)
    .map(
      (g) =>
        `${g.title ? `<tr class="group${g.outside ? " outside" : ""}"><th scope="rowgroup" colspan="${places.length + 1}">${esc(g.title)}</th></tr>` : ""}${g.rows
          .map(
            ({ key, th, label, row }) =>
              `<tr${g.outside ? ` class="outside"` : ""}><th scope="row">${th}${notes.has(label) ? infoTip(esc(notes.get(label)!), `${label} 的說明`) : ""}</th>${places
                .map((p, pi) => {
                  const k = `${pi}|${key}`;
                  const inBook = !!row && hasSound(row, p.column);
                  const n = count(ix, k);
                  if (!n && (!inBook || row.under)) return `<td class="none ${placeClass(p.v)}">—</td>`;
                  return `<td class="${placeClass(p.v)}">${countButton(ix, k, `${p.name}・${row?.spellIn?.[p.column] ?? label}`, !inBook)}</td>`;
                })
                .join("")}</tr>`,
          )
          .join("")}`,
    )
    .join("");
  return `<div class="snd-wrap"><table class="matrix sounds"><colgroup><col class="sp">${places.map((p) => `<col class="${placeClass(p.v)}">`).join(
    "",
  )}</colgroup><thead><tr><th rowspan="2" class="corner">${corner}</th>${dialects}</tr><tr>${varieties}</tr></thead><tbody>${body}</tbody></table></div>`;
}

const OUT_BADGE = `<span class="badge out">表外</span>`;

/** Sounds the lists read that no row of the book has: keys `<prefix><spelling>`, most hanzi first. */
function outsideRows(ix: SoundIndex, prefix: string, label: (s: string) => string) {
  const totals = new Map<string, number>();
  for (const [k, m] of ix) {
    const key = k.slice(k.indexOf("|") + 1);
    if (key.startsWith(prefix)) totals.set(key, (totals.get(key) ?? 0) + m.size);
  }
  return [...totals]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([key]) => ({ key, th: `${esc(label(key.slice(prefix.length)))}${OUT_BADGE}`, label: label(key.slice(prefix.length)) }));
}

const bookRows = (rows: SoundRow[], prefix: string) => rows.map((r) => ({ key: `${prefix}${r.no}`, th: spellHtml(r), label: r.spell, row: r }));

/** The finals the book says how they sound (its notes on 詔安): the IPA by them. */
const FINAL_IPA: Record<string, string> = { ee: "ɛ", o: "o", oo: "ɔ" };

/** The finals as written, a group for each way they end; one the book has not is marked 表外. */
function finalRows(ix: SoundIndex) {
  const used = [...ix.keys()].flatMap((k) => k.match(/\|f:(.+)$/)?.[1] ?? []);
  return finalGroups(used).map(({ coda, finals }) => ({
    title: coda ? `尾輔音 -${coda}` : "無尾輔音",
    rows: finals.map((f) => {
      const row = finalRow(f);
      return { key: `f:${f}`, th: `${esc(f)}${FINAL_IPA[f] ? `<span class="alt"> [${FINAL_IPA[f]}]</span>` : ""}${row ? "" : OUT_BADGE}`, label: f, row };
    }),
  }));
}

/** A tone's notes as an ⓘ: what they are on, then the notes. */
const noteButton = (title: string, notes: string[]) => infoTip(`<span class="tip-title">${esc(title)}</span>${notes.map((n) => `<p>${esc(n)}</p>`).join("")}`, `${title} 的說明`);

/** 表四, a row per place: each tone's mark and value (over two columns where they are one), its hanzi. */
function toneTable(places: Place[], ix: SoundIndex): string {
  const outside = places.map((_, pi) => [...ix.keys()].filter((k) => k.startsWith(`${pi}|tx:`)));
  const anyOutside = outside.some((ks) => ks.length);
  const toneCell = (p: Place, pi: number, t: Tone) => {
    const label = `${p.name}・${t.name} ${toneText(t)}`;
    return `<div class="tn"><span class="tl"><span class="tm">${rhyme(t.checked)}${esc(t.mark)}</span><span class="tvl">${toneValueHtml(p.tones, t.value, t.checked)}${t.notes.length ? noteButton(label, t.notes) : ""}</span></span>${countButton(ix, `${pi}|t${p.tones.tones.indexOf(t)}`, label)}</div>`;
  };
  const rows = places.map((p, pi) => {
    const cells: string[] = [];
    for (let c = 1; c <= TONE_COLUMNS.length; ) {
      const ts = p.tones.tones.filter((t) => t.column === c);
      const span = Math.max(1, ...ts.map((t) => t.span));
      cells.push(ts.length ? `<td${span > 1 ? ` colspan="${span}"` : ""}>${ts.map((t) => toneCell(p, pi, t)).join("")}</td>` : `<td class="none">—</td>`);
      c += span;
    }
    if (anyOutside)
      cells.push(
        `<td class="grp">${outside[pi]!.map((k) => {
          const mark = k.slice(k.indexOf(":") + 1);
          return `<div class="tn"><span class="tl"><span class="tm">${esc(mark)}</span></span>${countButton(ix, k, `${p.name}・${mark}`, true)}</div>`;
        }).join("") || "—"}</td>`,
      );
    // A place of a dialect with places: the dialect small over it (四縣 / 六堆).
    const th = `${p.short === p.name ? "" : `<span class="pd">${esc(dialectName(p.d))}</span>`}<span class="pv">${esc(p.short)}</span>`;
    const dstart = pi > 0 && places[pi - 1]!.d !== p.d;
    return `<tr${dstart ? ` class="dstart"` : ""}><th scope="row" title="${esc(p.name)}">${th}</th>${cells.join("")}</tr>`;
  });
  return `<div class="snd-wrap"><table class="matrix tonetab"><thead><tr><th class="corner">調類</th>${TONE_COLUMNS.map((c) => `<th scope="col">${c}</th>`).join("")}${
    anyOutside ? `<th scope="col" class="grp"><span class="badge out">表外</span></th>` : ""
  }</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
}

/** The book's notes under its tables of initials and finals, each by the rows it is about (spellings as the rows', ø for none; bb is 詔安's v). */
const INITIAL_ROW_NOTES = new Map([
  ["v", INITIAL_NOTES[0]!],
  ["ng(i)", INITIAL_NOTES[1]!],
  ["ø", INITIAL_NOTES[2]!],
]);
function finalRowNotes(finals: string[]): Map<string, string> {
  const [nasal, ii, ee, o, ngie, ngua, ian] = FINAL_NOTES;
  const by: [string, string | undefined][] = [
    ["ii", ii],
    ["ee", ee],
    ["o", o],
    ["oo", o],
    ["ie", ngie],
    ["ua", ngua],
    ["ian", ian],
    ["iad", ian],
    ["m", SYLLABIC_NOTE],
  ];
  const out = new Map(by.filter((x): x is [string, string] => !!x[1]));
  // 鼻化韻: every final in -nn
  for (const f of finals) if (f.endsWith("nn") && nasal) out.set(f, nasal);
  return out;
}

/**
 * A rule's text with its tones by mark and 調值 first, the 調類 grey after: 「陰平（24）」 → 「vˊ 24 陰平」,
 * 「陰入 -ø（g 韻尾消失，24）」 → 「vˊ 24 陰入 -ø（g 韻尾消失）」, 「陰平（ˊ）」 → 「vˊ 陰平」.
 */
function tonesInText(sys: ToneSystem, text: string): string {
  const html = esc(text).replace(/((?:超?[陰陽][平去入]|上聲|去聲|[高中][平促]調)(?: -[bdø](?:、-[bdø])*)?)（(?:([^（）]+)，)?(\d+|[ˊˇˋ^+])）/g, (_, name: string, more: string | undefined, tone: string) => {
    const checked = /[入促]/.test(name) && !name.includes("ø");
    const main = /\d/.test(tone) ? toneHtml(sys, tone, checked) : `<span class="tone">${rhyme(checked)}${tone}</span>`;
    return ` <span class="tone-in">${main} <span class="tcat">${name}${more ? `（${more}）` : ""}</span></span> `;
  });
  // Spaces set the tones off from the words and signs about them, not from punctuation.
  return html.replace(/ *([＋→]) */g, " $1 ").replace(/ +(?=[、，；。）])|(?<=[、，；。（：]) +/g, "").trim();
}

/** The diagram, rules and examples of the rules `id` (SANDHI_RULES); `tip`: their intro and source behind an ⓘ, else as paragraphs. */
function sandhiPanelBody(id: string, tip = true): string {
  const r = SANDHI_RULES[id]!;
  const sys = toneSystem(r.dialect, r.variety);
  const name = `${idx.dialects.find((x) => x.id === r.dialect)!.name}${r.variety ?? ""}`;
  const ex = ([h, p]: Example) => `<div class="sx"><span class="sxh">${esc(h)}</span>${pinyinSpan(p, r.dialect, r.variety)}</div>`;
  const ruleList = (items: string[]) => `<ul class="rules">${items.join("")}</ul>`;
  const rule = (text: string, examples: string[]) => `<li><p class="rule">${tonesInText(sys, text)}</p><div class="rex">${examples.join("")}</div></li>`;
  const unruled = (r.unruled ?? []).map((u) =>
    rule(
      u.text,
      u.examples.map(([h, a, b]) => `<div class="sx"><span class="sxh">${esc(h)}</span><span class="fp">${esc(a)}<span class="to">→</span>${esc(b)}</span></div>`),
    ),
  );
  const intro = r.intro ? `<p>${tonesInText(sys, r.intro)}</p>` : "";
  const source = r.source ? `<p${tip ? "" : ` class="status"`}>資料來源：<a href="${esc(r.source.url)}">${esc(r.source.text)}</a></p>` : "";
  const about = tip ? (intro || source) && tipLine(intro + source, `${name}變調的說明`) : intro + source;
  return `${about}${sandhiGraphSvg(id, name, r.dialect, r.variety)}${ruleList(r.rules.map((x) => rule(x.text, x.examples.map(ex))))}${
    unruled.length ? `<h3>網站不計算的變調</h3>${ruleList(unruled)}` : ""
  }`;
}

/** The rules of 連讀變調 of a dialect or local variety (SANDHI_RULES), if the site has them: 六堆 and 美濃 have none. */
const sandhiIdOf = (dialect: DialectId, variety: string) =>
  Object.keys(SANDHI_RULES).find((id) => SANDHI_RULES[id]!.dialect === dialect && (SANDHI_RULES[id]!.variety ?? "") === variety);

/** The diagram and rules of each dialect or place they are known for, under its button: 饒平's places a group, as the other place buttons. */
function sandhiRules(): string {
  const ids = Object.keys(SANDHI_RULES);
  const panel = (id: string, i: number) => `<div data-panel="${id}"${i ? " hidden" : ""}>${sandhiPanelBody(id)}</div>`;
  const button = (id: string, name: string, title = "") =>
    `<button type="button" role="tab" data-tab="${id}" aria-selected="${id === ids[0]}"${title ? ` title="${esc(title)}"` : ""}>${esc(name)}</button>`;
  const buttons = idx.dialects.map((x, d) => {
    const mine = ids.filter((id) => SANDHI_RULES[id]!.dialect === x.id);
    if (mine.length < 2) return mine.map((id) => button(id, x.name)).join("");
    return chipGroup(
      x.name,
      mine.map((id) => {
        const place = SANDHI_RULES[id]!.variety ?? varietyName(d, 0);
        return button(id, place, `${x.name}・${place}`);
      }),
    );
  });
  return `<div class="dialects places" role="tablist" aria-label="連讀變調規則">${buttons.join("")}</div>${ids.map(panel).join("")}`;
}

/** The 音韻 page's parts, a tab each: /phonology/<part>. */
export const PHONOLOGY_PARTS = [
  { id: "initials", name: "聲母" },
  { id: "finals", name: "韻母" },
  { id: "tones", name: "聲調" },
  { id: "correspondence", name: "音韻對應" },
] as const;
export type PhonologyPart = (typeof PHONOLOGY_PARTS)[number]["id"];

/** The 音韻 page's part `part` (聲調 has 連讀變調 and 聲調對應 too), under its tabs. */
export function phonologyHtml(chars: SiteChars, part: PhonologyPart): { html: string; ready: (root: HTMLElement) => void } {
  const { places, ix } = soundIndex(chars);
  // 從 / 到: a place each, a dropdown of the places (四縣's and 饒平's under their dialect).
  const placeSelect = (side: string, label: string) => {
    const option = (i: number) => `<option value="${i}">${esc(places[i]!.name)}</option>`;
    const groups = idx.dialects.map((x, d) => {
      const at = places.flatMap((p, i) => (p.d === d ? [i] : []));
      return at.length > 1 ? `<optgroup label="${esc(x.name)}">${at.map(option).join("")}</optgroup>` : at.map(option).join("");
    });
    // a rule between dialects, but not over a dialect's group: its name sets it off
    const options = groups.filter(Boolean).map((g, i) => (i && !g.startsWith("<optgroup") ? "<hr>" : "") + g);
    return `<label class="tc-end" data-side="${side}"><span>${label}</span><select data-side="${side}">${options.join("")}</select></label>`;
  };
  const tabs = `<nav class="page-tabs" aria-label="音韻">${PHONOLOGY_PARTS.map(
    (p) => `<a href="${phonologyHref(p.id)}"${p.id === part ? ` aria-current="page"` : ""}>${p.name}</a>`,
  ).join("")}</nav>`;
  const body =
    part === "initials"
      ? `<section>
        ${soundTable(
          places,
          ix,
          "聲母",
          [
            { rows: bookRows(INITIALS, "i") },
            { title: "表外", outside: true, rows: outsideRows(ix, "ix:", (s) => s || "ø") },
          ],
          INITIAL_ROW_NOTES,
        )}
      </section>`
      : part === "finals"
        ? `<section>
        ${(() => {
          const groups = [...finalRows(ix), { title: "成音節輔音", rows: bookRows(SYLLABIC, "y") }];
          return soundTable(places, ix, "韻母", groups, finalRowNotes(groups.flatMap((g) => g.rows.map((r) => r.label))));
        })()}
      </section>`
        : part === "correspondence"
          ? `<section class="tcorr">
        <div class="tc-pick"><span class="filter-label">比較${infoTip(
          `<p>兩地讀同一個詞的字，依兩邊讀音的聲調、聲母或韻母計數，數字是字數。比例很低的對應多半是文白異讀、又讀或原表筆誤。點數字在下方列出那些字。地方只算詞表【】中另外標音的字。</p><p class="tc-note"></p>`,
          "音韻對應的說明",
        )}</span><nav class="dialects places tc-kind" aria-label="比較">${CORR_KINDS.map(
          (k) => `<button type="button" data-kind="${k.id}">${k.name}</button>`,
        ).join("")}</nav></div>
        <div class="tc-ends"><div class="tc-ends-in">${placeSelect("from", "從")}${placeSelect("to", "到")}<ul class="tf-legend" aria-label="顏色">${LEGEND.map(([k, name, what]) => `<li class="${k}">${labelTip(`<i></i>${name}`, esc(what), `${name}：${what}`)}</li>`).join("")}</ul></div></div>
        <div class="tc-flow"></div>
        <label class="tc-only"><input type="checkbox" checked> 只列有變化的（同一個音不到九成）</label>
        <div class="tc-table"></div>
      </section>`
          : `<section><h2>各腔聲調${infoTip(
            `<p>v 表舒聲韻音節，vd 表入聲韻音節（-b、-d、-g 結尾）；高平調（55）及高促調（5）的調型省略不標。大埔、詔安入聲調值下加底線，表調值之短促。聲調旁的 ⓘ 是書中對這個聲調的說明，點選顯示。</p>`,
            "聲調表的說明",
          )}</h2>
        ${toneTable(places, ix)}
      </section>
      <section><h2>連讀變調${infoTip(
        `<p>讀音標示選「變調」後（頁首寫著「調型」或「調值」的按鈕，手機在底部搜尋框右邊的圓鈕裡；也可在「設定」頁改），全站的讀音依這些規則標出前字變調（→ 變調後）。六堆、美濃書中沒有規則，不計算；卓蘭、平鎮書中也沒有，另依教育部《臺灣客語辭典》的文章，只用在詞表【】中另外標音的讀音，兩地讀音相同而變調不同時分別標出。看的是同一個說法裡相連的音節；斜線、標點隔開的不算相連。</p><p>圖中圓圈是前字的聲調，箭頭從本調指向變調後的聲調，線旁的小字是後字的聲調，後字是其中之一才這樣變；聲調寫法同上表（v 舒聲、vd 入聲）。沒有箭頭出去的聲調，和沒有列出的後字，都不變調。虛線圈是這一腔單字調沒有的調值，不是正式的聲調，只寫調值（不加 v、vd 和調型符號）。每個字只依本調變一次，不會沿著箭頭再變下去。</p>`,
        "連讀變調的說明",
      )}</h2>
        ${sandhiRules()}
      </section>`;
  const html = `
    <article class="lists phonology">
      <h1>音韻</h1>
      <p class="status">依${esc(BOOK)}整理。數字是 115 年度詞表裡讀這個音的字數（逐詞對齊漢字與音節而得），點選在下方列出這些字；「—」表示書中這一腔沒有這個音，詞表裡也沒有。${infoTip(
         `標著<span class="badge out">表外</span>或<span class="cnt outside demo">虛線框</span>的，是詞表裡有、書中這一腔卻沒有的音。地方（六堆、美濃、卓蘭、平鎮）只算詞表【】中另外標音的字。`,
         "表外的說明",
       )}</p>
      ${tabs}
      ${body}
    </article>`;
  return {
    html,
    ready: (root) => {
      // On the page's own article, not `root` (#app stays across pages: a listener there would be
      // added again at every visit, and two would open a list and close it at once).
      const article = root.querySelector<HTMLElement>("article.phonology")!;
      let corr: SoundIndex = new Map();
      setupCounts(article, (key) => (key.startsWith("tc|") ? corr : ix).get(key));
      if (part === "tones") setupTabs(article);
      if (part !== "correspondence") return;
      // 四縣 to 海陸, 聲母 first; picking the place on the other side swaps the two.
      const pick = { from: 0, to: places.findIndex((p) => p.d === 1) };
      let kind: CorrKind = "initial";
      const flow = article.querySelector<HTMLElement>(".tc-flow")!;
      const only = article.querySelector<HTMLInputElement>(".tc-only input")!;
      let drawnWidth = 0;
      const drawFlow = () => {
        drawnWidth = flow.clientWidth;
        const [a, b] = [places[pick.from]!, places[pick.to]!];
        flow.innerHTML =
          kind === "final"
            ? finalFlows(a, b, corr, drawnWidth)
            : soundFlow(a, b, corr, kind, drawnWidth) ||
              `<p class="note">${kind === "initial" ? "沒有變化的聲母：每個聲母都有九成以上讀成同一個聲母。" : "沒有對應的字。"}</p>`;
      };
      const draw = () => {
        const [a, b] = [places[pick.from]!, places[pick.to]!];
        corr = soundCorrespondence(chars, a, b, kind);
        for (const sel of article.querySelectorAll<HTMLSelectElement>(".tc-end select")) sel.value = String(pick[sel.dataset.side as "from" | "to"]);
        for (const btn of article.querySelectorAll<HTMLButtonElement>(".tc-kind button")) btn.setAttribute("aria-pressed", String(btn.dataset.kind === kind));
        article.querySelector(".tc-note")!.textContent = CORR_KINDS.find((k) => k.id === kind)!.note;
        only.closest("label")!.hidden = kind === "tone";
        article.querySelector(".tc-table")!.innerHTML =
          kind === "tone" ? toneCorrespondenceTable(a, b, corr) : soundCorrespondenceList(a, b, corr, kind, only.checked);
        drawFlow();
      };
      // Drawn at its width: again when that changes (a turned phone, a wider window).
      new ResizeObserver(() => {
        if (flow.isConnected && Math.abs(flow.clientWidth - drawnWidth) > 1) drawFlow();
      }).observe(flow);
      // The pickers stay at the top as it scrolls; the tone table's head stays under them.
      const ends = article.querySelector<HTMLElement>(".tc-ends")!;
      new ResizeObserver(() => article.style.setProperty("--tc-ends-h", `${ends.getBoundingClientRect().height}px`)).observe(ends);
      only.addEventListener("change", draw);
      // 「其他 N 種」: the row's rarer sounds, in its place.
      article.querySelector(".tc-table")!.addEventListener("click", (ev) => {
        const more = (ev.target as Element).closest<HTMLButtonElement>(".tc-more");
        if (!more) return;
        (more.nextElementSibling as HTMLElement).hidden = false;
        more.remove();
      });
      article.querySelectorAll<HTMLButtonElement>(".tc-kind button").forEach((btn) =>
        btn.addEventListener("click", () => {
          kind = btn.dataset.kind as CorrKind;
          draw();
        }),
      );
      // A band of the flow opens its cell of the table, and shows it is open as the cell does.
      flow.addEventListener("click", (ev) => {
        const band = (ev.target as Element).closest<SVGElement>("[data-key]");
        const cell = band && article.querySelector<HTMLButtonElement>(`.tc-table button.cnt[data-key="${CSS.escape(band.dataset.key!)}"]`);
        if (!cell) return;
        // a cell folded behind 「其他 N 種」 is unfolded first
        if (cell.closest(".tc-rest[hidden]")) cell.closest(".tc-rest")!.previousElementSibling?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        cell.click();
        const on = cell.getAttribute("aria-expanded") === "true";
        flow.querySelectorAll(".tf-band.on").forEach((x) => x.classList.remove("on"));
        band.classList.toggle("on", on);
        if (on) cell.closest("tr")!.nextElementSibling?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      });
      // Picking for one side the place of the other swaps the two.
      article.querySelectorAll<HTMLSelectElement>(".tc-end select").forEach((sel) =>
        sel.addEventListener("change", () => {
          const side = sel.dataset.side as "from" | "to";
          const other = side === "from" ? "to" : "from";
          const p = Number(sel.value);
          if (p === pick[other]) pick[other] = pick[side];
          pick[side] = p;
          draw();
        }),
      );
      draw();
    },
  };
}

// ------------------------------------------------------------ one place's sounds (the 學習 page's 發音)

/** Example hanzi of a sound shown in its row: those used in most words first. */
const EXAMPLES = 4;

/** The dialects a note of the book names (「詔安腔」, 「南四縣腔」); none: about all. */
const namedIn = (note: string) => [...note.matchAll(/(南四縣|四縣|海陸|大埔|饒平|詔安)腔/g)].map((m) => m[1]!);

/** A note of the book about the sounds of place `p`: one naming no dialect, or naming it (六堆 and 美濃 are 四縣 and 南四縣). */
function noteFor(p: Place, note: string): boolean {
  const named = namedIn(note);
  const mine = p.column === "south" ? ["南四縣", "四縣"] : [COLUMNS.find((c) => c.id === p.column)!.name];
  return !named.length || named.some((n) => mine.includes(n));
}

/**
 * The 音韻 of place (d, v) for learning it: its initials, finals and tones as the book gives them
 * (and those its lists read beyond the book, marked 表外), each with the hanzi read so in most words
 * and how many hanzi; then its 連讀變調. The counts open their hanzi under the row, as on 音韻.
 */
export function placeSoundsHtml(chars: SiteChars, d: number, v: number): { html: string; ready: (root: HTMLElement) => void } {
  const { places, ix } = soundIndex(chars);
  const pi = places.findIndex((p) => p.d === d && p.v === v);
  const p = places[pi]!;
  const readings = placeReadings(chars, p);
  // The hanzi of a sound in most words first, each with its reading of most words.
  const examples = (key: string) => {
    const m = ix.get(`${pi}|${key}`);
    if (!m) return "";
    return [...m]
      .map(([c, rs]) => {
        const mine = (readings.get(c) ?? []).filter(([r]) => rs.has(r)).sort((a, b) => b[1].length - a[1].length);
        return { c, r: mine[0]?.[0] ?? [...rs][0]!, n: mine.reduce((s, [, ids]) => s + ids.length, 0) };
      })
      .sort((a, b) => b.n - a.n || a.c.localeCompare(b.c, "zh-Hant"))
      .slice(0, EXAMPLES)
      .map(({ c, r }) => `<a class="sxe" href="${charHref(c)}"><span class="sxc">${esc(c)}</span>${pinyinSpan(r, p.dialect, p.variety)}</a>`)
      .join("");
  };
  const note = (label: string, text?: string) => (text && noteFor(p, text) ? infoTip(esc(text), `${label} 的說明`) : "");
  type Row = { key: string; th: string; label: string; outside?: boolean };
  const row = ({ key, th, label, outside }: Row, more = "") =>
    `<tr${outside ? ` class="outside"` : ""}><th scope="row">${th}</th>${more}<td class="sxs">${examples(key) || "—"}</td><td class="num">${
      count(ix, `${pi}|${key}`) ? countButton(ix, `${pi}|${key}`, `${p.name}・${label}`, outside) : `<span class="none">0</span>`
    }</td></tr>`;
  const table = (corner: string, groups: { title?: string; rows: Row[] }[], cols = 3, more?: (r: Row) => string) =>
    `<div class="snd-wrap"><table class="matrix sounds one"><colgroup><col class="sp">${cols > 3 ? `<col class="tv">` : ""}<col><col class="n"></colgroup><thead><tr><th class="corner" scope="col">${corner}</th>${
      cols > 3 ? `<th scope="col">調值</th>` : ""
    }<th scope="col">例字</th><th scope="col" class="num">字數</th></tr></thead><tbody>${groups
      .filter((g) => g.rows.length)
      .map((g) => `${g.title ? `<tr class="group"><th scope="rowgroup" colspan="${cols}">${esc(g.title)}</th></tr>` : ""}${g.rows.map((r) => row(r, more?.(r))).join("")}`)
      .join("")}</tbody></table></div>`;
  // A row of the book the place has (but those it has only by another spelling with no hanzi), or one its lists read.
  const has = (r: SoundRow | undefined, key: string) => (r && hasSound(r, p.column) && !(r.under && !count(ix, `${pi}|${key}`))) || count(ix, `${pi}|${key}`) > 0;
  const outsideOf = (prefix: string, label: (s: string) => string): Row[] =>
    outsideRows(ix, prefix, label)
      .filter((r) => count(ix, `${pi}|${r.key}`))
      .map((r) => ({ ...r, outside: true }));

  // 聲母: 詔安 writes v as bb.
  const initials: Row[] = INITIALS.filter((r) => has(r, `i${r.no}`)).map((r) => {
    const spell = r.spellIn?.[p.column] ?? r.spell;
    return { key: `i${r.no}`, th: `${esc(spell)}${r.ipa ? `<span class="alt"> [${esc(r.ipa)}]</span>` : ""}${note(spell, INITIAL_ROW_NOTES.get(r.spell))}`, label: spell };
  });
  // 韻母 by how they end, then the syllabic consonants.
  const finalGroupsHere = finalRows(ix).map((g) => ({
    title: g.title,
    rows: g.rows.filter((r) => has(r.row, r.key)).map((r) => ({ key: r.key, th: r.th, label: r.label, outside: !r.row || !hasSound(r.row, p.column) })),
  }));
  const syllabic: Row[] = SYLLABIC.filter((r) => has(r, `y${r.no}`)).map((r) => ({ key: `y${r.no}`, th: esc(r.spell), label: r.spell }));
  const finalNotes = finalRowNotes([...finalGroupsHere.flatMap((g) => g.rows.map((r) => r.label)), ...syllabic.map((r) => r.label)]);
  const withNotes = (rows: Row[]) =>
    rows.map((r) => ({ ...r, th: `${r.th}${r.outside && !r.th.includes("badge out") ? OUT_BADGE : ""}${note(r.label, finalNotes.get(r.label))}` }));
  // 聲調: the place's, in the book's order, then marks its lists have beyond them.
  const tones: Row[] = p.tones.tones.map((t, i) => ({ key: `t${i}`, th: `${esc(t.name)}${t.notes.length ? noteButton(`${p.name}・${t.name} ${toneText(t)}`, t.notes) : ""}`, label: `${t.name} ${toneText(t)}` }));
  const toneOutside = [...ix.keys()]
    .filter((k) => k.startsWith(`${pi}|tx:`))
    .map((k) => {
      const mark = k.slice(k.indexOf(":") + 1);
      return { key: k.slice(k.indexOf("|") + 1), th: `${esc(mark)}${OUT_BADGE}`, label: mark, outside: true };
    });
  const toneValue = (r: Row) => {
    const t = /^t\d+$/.test(r.key) ? p.tones.tones[Number(r.key.slice(1))] : undefined;
    return `<td class="tv">${t ? `<span class="tone">${rhyme(t.checked)}${esc(t.mark)} ${toneValueHtml(p.tones, t.value, t.checked)}</span>` : "—"}</td>`;
  };

  // 六堆 and 美濃: the book gives no rules of their own; they go by 四縣's.
  const own = sandhiIdOf(p.dialect, p.variety);
  const sandhi = own ?? sandhiIdOf(p.dialect, "");
  const html = `<section class="psnd">
      <p class="status">依${esc(BOOK)}整理${p.v ? `；${esc(p.short)}詞表沒有另外標音的詞，照${esc(varietyName(d, idx.varieties[d]?.[v]?.fallback ?? 0))}的讀音算` : ""}。例字是 ${idx.year} 年度${esc(p.name)}詞表裡讀這個音、用在最多詞裡的字，點字看它的各種讀法；字數點選後在下方列出全部的字。${infoTip(
        `標著<span class="badge out">表外</span>的，是詞表裡有、書中這一腔卻沒有的音。`,
        "表外的說明",
      )}</p>
      <h2>聲母 <span class="cnt-n">${initials.length}</span></h2>
      ${table("聲母", [{ rows: initials }, { title: "表外", rows: outsideOf("ix:", (s) => s || "ø") }])}
      <h2>韻母 <span class="cnt-n">${finalGroupsHere.reduce((n, g) => n + g.rows.filter((r) => !r.outside).length, 0) + syllabic.length}</span></h2>
      ${table("韻母", [...finalGroupsHere.map((g) => ({ title: g.title, rows: withNotes(g.rows) })), { title: "成音節輔音", rows: withNotes(syllabic) }])}
      <h2>聲調 <span class="cnt-n">${tones.length}</span>${infoTip(
        `<p>v 表舒聲韻音節，vd 表入聲韻音節（-b、-d、-g 結尾）；高平調（55）及高促調（5）的調型省略不標。${p.tones.underline ? "入聲調值下加底線，表調值之短促。" : ""}</p>`,
        "聲調的說明",
      )}</h2>
      ${table("調類", [{ rows: tones }, { title: "表外", rows: toneOutside }], 4, toneValue)}
      <h2>連讀變調${infoTip(
        `<p>讀音標示選「變調」後（頁首寫著「調型」或「調值」的按鈕，手機在底部搜尋框右邊的圓鈕裡；也可在「設定」頁改），全站的讀音依這些規則標出前字變調（→ 變調後）。</p><p>圖中圓圈是前字的聲調，箭頭從本調指向變調後的聲調，線旁的小字是後字的聲調，後字是其中之一才這樣變。沒有箭頭出去的聲調，和沒有列出的後字，都不變調。虛線圈是這一腔單字調沒有的調值。</p>`,
        "連讀變調的說明",
      )}</h2>
      ${
        sandhi
          ? `${
              own
                ? ""
                : `<p>${esc(p.short)}和${esc(dialectName(d))}用同樣的連讀變調規則（書中沒有另列），下面是${esc(dialectName(d))}的規則和例詞。網站的${esc(p.short)}讀音目前不標變調。</p>`
            }${sandhiPanelBody(sandhi, false)}`
          : `<p class="status">書中沒有${esc(p.short)}的連讀變調規則，網站不計算${esc(p.short)}讀音的變調。</p>`
      }
      <p class="status">各腔對照、聲調對應見<a href="${phonologyHref()}">音韻</a>頁。</p>
    </section>`;
  return {
    html,
    ready: (root) => {
      const box = root.querySelector<HTMLElement>("section.psnd");
      if (box) setupCounts(box, (key) => ix.get(key));
    },
  };
}

// ------------------------------------------------------------ 聲調對應

/** What 音韻對應 compares: the tones, initials or finals of the two places' readings. */
type CorrKind = "tone" | "initial" | "final";
/** The colours of the flow and the lists (bandKinds), each explained on its item of the legend. */
const LEGEND: [string, string, string][] = [
  ["k-one", "一樣", "兩邊互為主要對應（從→到、到→從都佔七成以上），寫法也一樣；聲調為同一調類。"],
  ["k-shift", "規則變化", "主要對應但寫法不同，或只有一邊是主要對應。"],
  ["k-split", "分裂", "分成幾路、比例相當：沒有一路到七成的音裡，佔兩成以上的。"],
  ["k-few", "零星", "其餘零星的對應：流向圖畫得很淡，表中不上色。"],
];
const CORR_LEGEND = "顏色流向圖和表一致，各色的意思見圖例（滑過或點選）。滑過或點選一條帶子，其他帶子會淡掉。";
const CORR_KINDS: { id: CorrKind; name: string; note: string }[] = [
  {
    id: "initial",
    name: "聲母",
    note: "流向圖只畫有變化的聲母（同一個聲母不到九成），和佔它 3% 以上的去向；全部見下表。表中每個「從」那地的聲母一列，後面是它在「到」那地讀的聲母，依字數排，虛框是相同的聲母。ø 是零聲母；j、q、x 是 z、c、s 在 i 前的寫法，對到 z、c、s 只是拼法不同。"+CORR_LEGEND,
  },
  {
    id: "final",
    name: "韻母",
    note: "流向圖分三張：無尾輔音（含鼻化韻 -nn）、尾輔音 -m -n -ng、尾輔音 -b -d -g，各畫那一組有變化的韻母（同一個韻母不到九成）和佔它 3% 以上的去向；去向在別組的也畫出來，字較淡，但不再畫它自己的去向。表中每個「從」那地的韻母一列（依韻尾分組），後面是它在「到」那地讀的韻母，依字數排，虛框是相同的韻母。"+CORR_LEGEND,
  },
  {
    id: "tone",
    name: "聲調",
    note: "流向圖左邊是「從」那地的聲調，右邊是「到」那地的，帶子越寬字越多；點帶子同點表中那一格。表的列是「從」那地的聲調，欄是「到」那地的。"+CORR_LEGEND,
  },
];
/** A sound's correspondence of this share or more to itself counts as no change. */
const UNCHANGED = 0.9;
/** The initial flow leaves out bands under this share of their initial. */
const FLOW_LEAST = 0.03;
/** A row of the list shows its first few sounds and those of this share or more; the rest behind 「其他 N 種」. */
const LIST_FIRST = 3;
const LIST_LEAST = 0.05;

/** A reading's key for `kind`: the tone's (toneKey), the initial as written (ø for none), the final. */
function corrKey(p: Place, s: Syllable, kind: CorrKind): string {
  if (kind === "tone") return toneKey(p, s);
  return kind === "initial" ? s.initial || "ø" : s.final;
}

/**
 * The hanzi of place `a` and place `b` by the tones (initials, finals) of their readings, keys `tc|<sound a>|<sound b>`:
 * a hanzi counts for two readings of it when they read at least one word alike (行 hangˇ goes with
 * the readings of 行路, not of 銀行). Each hanzi's readings: 「hangˇ → hang」.
 */
/**
 * The readings of each hanzi at place `p`: [reading, word IDs]. A local variety's list gives only the
 * words it says otherwise; a word it has nothing for reads as its fallback, on to the base variety
 * (美濃 → 六堆 → 苗栗; 卓蘭, 平鎮 → 新竹), as on the entry pages: the lists describe the variety so.
 */
const placeReadingsMemo = new WeakMap<SiteChars, Map<string, Map<string, [string, number[]][]>>>();
function placeReadings(chars: SiteChars, p: Place): Map<string, [string, number[]][]> {
  let memo = placeReadingsMemo.get(chars);
  if (!memo) placeReadingsMemo.set(chars, (memo = new Map()));
  return getOr(memo, `${p.d}|${p.v}`, () => readingsAt(chars, p));
}
function readingsAt(chars: SiteChars, p: Place): Map<string, [string, number[]][]> {
  const chain: number[] = [];
  for (let k = p.v; !chain.includes(k); k = idx.varieties[p.d]?.[k]?.fallback ?? 0) {
    chain.push(k);
    if (k === 0) break;
  }
  const words = chain.map((k) => {
    const s = new Set<number>();
    for (const rs of Object.values(chars)) for (const [d, v, , ids] of rs) if (d === p.d && v === k) for (const id of ids) s.add(id);
    return s;
  });
  // the variety each word reads as: the first in the chain that has it
  const of = (id: number) => words.findIndex((s) => s.has(id));
  const out = new Map<string, [string, number[]][]>();
  for (const [c, rs] of Object.entries(chars)) {
    const mine: [string, number[]][] = [];
    for (const [d, v, r, ids] of rs) {
      const at = d === p.d ? chain.indexOf(v) : -1;
      if (at < 0) continue;
      const kept = ids.filter((id) => of(id) === at);
      if (kept.length) mine.push([r, kept]);
    }
    if (mine.length) out.set(c, mine);
  }
  return out;
}

function soundCorrespondence(chars: SiteChars, a: Place, b: Place, kind: CorrKind): SoundIndex {
  const ix: SoundIndex = new Map();
  const keyOf = (p: Place, r: string) => {
    const s = parseSyllable(r);
    return s && corrKey(p, s, kind);
  };
  const atA = placeReadings(chars, a), atB = placeReadings(chars, b);
  for (const [c, ras] of atA) {
    const rb = atB.get(c);
    if (!rb) continue;
    for (const [ra, ids] of ras) {
      const ka = keyOf(a, ra);
      if (!ka) continue;
      const words = new Set(ids);
      for (const [r, idsB] of rb) {
        const kb = keyOf(b, r);
        if (kb && idsB.some((id) => words.has(id))) addHanzi(ix, `tc|${ka}|${kb}`, c, `${ra} → ${r}`);
      }
    }
  }
  return ix;
}

/** A place's tones as rows or columns, by mark and 調值 with the 調類 small under them: the book's, then those outside it the lists read. */
/** Whether tone key x of `a` and y of `b` (t0, t1… by the book's tones; tx:… outside it) are of one 調類. */
const sameTone = (a: Place, b: Place) => (x: string, y: string) => {
  const name = (p: Place, k: string) => (k.startsWith("t") && !k.startsWith("tx:") ? p.tones.tones[Number(k.slice(1))]?.name : undefined);
  const nx = name(a, x);
  return nx !== undefined && nx === name(b, y);
};

function toneAxis(p: Place, keys: string[]): { key: string; label: string; html: string }[] {
  const book = p.tones.tones.map((t, i) => ({
    key: `t${i}`,
    label: `${toneText(t)} ${t.name}`,
    html: `${toneHtml(p.tones, t.value, t.checked)}<span class="tcat">${esc(t.name)}</span>`,
  }));
  const outside = [...new Set(keys.filter((k) => k.startsWith("tx:")))]
    .sort()
    .map((k) => ({ key: k, label: k.slice(3), html: `${esc(k.slice(3))}<span class="badge out">表外</span>` }));
  return [...book, ...outside];
}

/** A place's tones for the flow: the book's, then those outside it the counts have. */
function flowTones(p: Place, keys: string[]): FlowTone[] {
  const book = p.tones.tones.map((t, i): FlowTone => ({ key: `t${i}`, svg: toneSvg(p.tones, t), name: t.name }));
  const outside = [...new Set(keys.filter((k) => k.startsWith("tx:")))].sort().map((k): FlowTone => ({ key: k, svg: esc(k.slice(3)), name: "表外", outside: true }));
  return [...book, ...outside];
}

/** The counts by sound: a's sound → b's sound → hanzi. */
function bySound(ix: SoundIndex): Map<string, Map<string, number>> {
  const m = new Map<string, Map<string, number>>();
  for (const [k, hz] of ix) {
    const [, x, y] = k.split("|") as [string, string, string];
    getOr(m, x, () => new Map<string, number>()).set(y, hz.size);
  }
  return m;
}
const sumOf = (m: Map<string, number>) => [...m.values()].reduce((x, y) => x + y, 0);
/** Whether a sound reads as itself in under UNCHANGED of its hanzi. */
const changed = (x: string, to: Map<string, number>) => (to.get(x) ?? 0) / sumOf(to) < UNCHANGED;

/** The initials in the book's order (表一), then any other; finals by finalGroups. */
const INITIAL_ORDER = [...new Set(INITIALS.map((r) => r.spell || "ø"))];
const initialAt = (x: string) => (INITIAL_ORDER.indexOf(x) < 0 ? INITIAL_ORDER.length : INITIAL_ORDER.indexOf(x));
const byInitial = (a: string, b: string) => initialAt(a) - initialAt(b) || a.localeCompare(b);

/** The flow from `a`'s tones (initials: those that change, their bands of FLOW_LEAST or more) to `b`'s, `width` px across (site/tone-flow.ts). */
function soundFlow(a: Place, b: Place, ix: SoundIndex, kind: CorrKind, width: number): string {
  const keys = [...ix.keys()].map((k) => k.split("|"));
  const n = (x: string, y: string) => count(ix, `tc|${x}|${y}`);
  if (kind === "tone")
    return toneFlowSvg(a.name, b.name, flowTones(a, keys.map((k) => k[1]!)), flowTones(b, keys.map((k) => k[2]!)), n, width, bandKinds(bySound(ix), sameTone(a, b)));
  const m = bySound(ix);
  const from = [...m].filter(([x, to]) => changed(x, to)).map(([x]) => x).sort(byInitial);
  const kept = (x: string, y: string) => (n(x, y) / sumOf(m.get(x)!) >= FLOW_LEAST ? n(x, y) : 0);
  const to = [...new Set(from.flatMap((x) => [...m.get(x)!.keys()].filter((y) => kept(x, y))))].sort(byInitial);
  const tone = (x: string): FlowTone => ({ key: x, svg: esc(x), name: x, sub: "" });
  return toneFlowSvg(a.name, b.name, from.map(tone), to.map(tone), kept, width, bandKinds(m));
}

/** The finals' flows, one per group of codas: open (with the nasal vowels), nasal, stop. */
const FINAL_FLOWS: { title: string; codas: string[] }[] = [
  { title: "無尾輔音", codas: ["", "nn"] },
  { title: "尾輔音 -m -n -ng", codas: ["m", "n", "ng"] },
  { title: "尾輔音 -b -d -g", codas: ["b", "d", "g"] },
];

/**
 * The finals of `a` that change, a flow per group of FINAL_FLOWS: each to its finals at `b` of
 * FLOW_LEAST or more, those in another group drawn too (lighter) but not followed further.
 */
function finalFlows(a: Place, b: Place, ix: SoundIndex, width: number): string {
  const m = bySound(ix);
  const n = (x: string, y: string) => count(ix, `tc|${x}|${y}`);
  const kept = (x: string, y: string) => (n(x, y) / sumOf(m.get(x)!) >= FLOW_LEAST ? n(x, y) : 0);
  const used = new Set([...m.keys(), ...[...m.values()].flatMap((to) => [...to.keys()])]);
  const coda = new Map<string, string>(), at = new Map<string, number>();
  for (const g of finalGroups(used)) for (const f of g.finals) (coda.set(f, g.coda), at.set(f, at.size));
  const order = (x: string, y: string) => (at.get(x) ?? at.size) - (at.get(y) ?? at.size) || x.localeCompare(y);
  const kinds = bandKinds(m);
  const flows = FINAL_FLOWS.map(({ title, codas }) => {
    const mine = (x: string) => codas.includes(coda.get(x) ?? "");
    const from = [...m].filter(([x, to]) => mine(x) && changed(x, to)).map(([x]) => x).sort(order);
    const to = [...new Set(from.flatMap((x) => [...m.get(x)!.keys()].filter((y) => kept(x, y))))].sort(order);
    const tone = (x: string): FlowTone => ({ key: x, svg: esc(x), name: x, sub: "", other: !mine(x) });
    const svg = from.length ? toneFlowSvg(a.name, b.name, from.map(tone), to.map(tone), kept, width, kinds) : "";
    return `<figure class="tc-fgroup"><figcaption>${esc(title)}</figcaption>${svg || `<p class="note">這一組沒有變化的韻母。</p>`}</figure>`;
  });
  return flows.join("");
}

/**
 * 聲母、韻母對應 as a list: a row per sound of `a` (finals in groups by their codas), its sounds at `b`
 * by hanzi, each a count that opens its hanzi; `only`: the sounds that change, the rest counted under.
 */
function soundCorrespondenceList(a: Place, b: Place, ix: SoundIndex, kind: CorrKind, only: boolean): string {
  const m = bySound(ix);
  const what = kind === "initial" ? "聲母" : "韻母";
  const groups: { title: string; sounds: string[] }[] =
    kind === "initial"
      ? [{ title: "", sounds: [...m.keys()].sort(byInitial) }]
      : finalGroups(m.keys()).map((g) => ({ title: g.coda ? `尾輔音 -${g.coda}` : "無尾輔音", sounds: g.finals.filter((f) => m.has(f)) }));
  let hidden = 0;
  const kindOf = bandKinds(m);
  const row = (x: string) => {
    const to = m.get(x)!;
    if (only && !changed(x, to)) return (hidden++, "");
    const total = sumOf(to);
    const sorted = [...to].sort((p, q) => q[1] - p[1] || p[0].localeCompare(q[0]));
    const kept = sorted.filter(([, k], i) => i < LIST_FIRST || k / total >= LIST_LEAST);
    // one left over is shown, not folded behind 「其他 1 種」
    const shown = sorted.length - kept.length === 1 ? sorted : kept;
    const chip = ([y, k]: [string, number]) => {
        const share = k / total;
        const pct = Math.round(share * 100);
        return `<button type="button" class="cnt tc-chip k-${kindOf(x, y)}${y === x ? " same" : ""}" data-key="${esc(`tc|${x}|${y}`)}" data-label="${esc(
          `${a.name} ${x} → ${b.name} ${y}`,
        )}" aria-expanded="false" title="${esc(`${k} 字，佔 ${pct || "<1"}%，點選列出`)}">${esc(y)}<span class="n">${k}</span></button>`;
    };
    const rest = sorted.slice(shown.length);
    const more = rest.length
      ? `<button type="button" class="tc-more" aria-expanded="false">其他 ${rest.length} 種（${sumOf(new Map(rest))} 字）</button><span class="tc-rest" hidden>${rest.map(chip).join("")}</span>`
      : "";
    return `<tr><th scope="row">${esc(x)}<span class="tcat">${total} 字</span></th><td>${shown.map(chip).join("")}${more}</td></tr>`;
  };
  const body = groups
    .map((g) => {
      const rows = g.sounds.map(row).join("");
      return rows ? `${g.title ? `<tr class="group"><th scope="rowgroup" colspan="2">${esc(g.title)}</th></tr>` : ""}${rows}` : "";
    })
    .join("");
  const rest = hidden ? `<p class="note">另有 ${hidden} 個${what}九成以上讀同樣的${what}；取消「只列有變化的」看全部。</p>` : "";
  if (!body) return rest || `<p class="note">沒有可以比較的字。</p>`;
  return `<div class="snd-wrap"><table class="matrix tc-list"><thead><tr><th class="corner">${esc(a.name)}</th><th scope="col">${esc(
    b.name,
  )}</th></tr></thead><tbody>${body}</tbody></table></div>${rest}`;
}

/** The 聲調對應 table: a row per tone of `a`, a column per tone of `b`, each cell shaded by its share of the row. */
function toneCorrespondenceTable(a: Place, b: Place, ix: SoundIndex): string {
  const keys = [...ix.keys()].map((k) => k.split("|"));
  const rows = toneAxis(a, keys.map((k) => k[1]!));
  const cols = toneAxis(b, keys.map((k) => k[2]!));
  const kind = bandKinds(bySound(ix), sameTone(a, b));
  const body = rows
    .map((r) => {
      const ns = cols.map((c) => count(ix, `tc|${r.key}|${c.key}`));
      const total = ns.reduce((x, y) => x + y, 0);
      const cells = cols.map((c, i) => {
        const n = ns[i]!;
        if (!n) return `<td class="none"></td>`;
        const share = n / total;
        const pct = Math.round(share * 100);
        const label = `${a.name}・${r.label} → ${b.name}・${c.label}`;
        return `<td class="k-${kind(r.key, c.key)}"><button type="button" class="cnt" data-key="${esc(`tc|${r.key}|${c.key}`)}" data-label="${esc(
          label,
        )}" aria-expanded="false" title="${esc(`${n} 字，佔這一列 ${pct || "<1"}%，點選列出`)}">${n}</button></td>`;
      });
      return `<tr${total ? "" : ` class="empty"`}><th scope="row">${r.html}</th>${cells.join("")}</tr>`;
    })
    .join("");
  const corner = `<span class="tc-to">${esc(b.name)}</span><span class="tc-from">${esc(a.name)}</span>`;
  return `<div class="snd-wrap"><table class="matrix tcorr-tab"><thead><tr><th class="corner">${corner}</th>${cols
    .map((c) => `<th scope="col">${c.html}</th>`)
    .join("")}</tr></thead><tbody>${body}</tbody></table></div>`;
}

// ------------------------------------------------------------ one hanzi

/** A reading's parts, for the 單字 page: 「f・ad・陰入」. */
function partsOf(dialect: DialectId, variety: string, r: string): string {
  const s = parseSyllable(r);
  if (!s) return "";
  const t = toneOf(toneSystem(dialect, variety), s);
  return [s.syllabic && !s.initial ? "成音節" : s.initial || "ø", s.final, t?.name].filter(Boolean).join("・");
}

let correspondenceCache: { data: CorrespondenceData; correspondence: ReadingCorrespondence } | undefined;

/** How readings correspond (site/char-groups.ts), from correspondence.json: set up once. */
function correspondenceOf(data: CorrespondenceData): ReadingCorrespondence {
  if (correspondenceCache?.data !== data) correspondenceCache = { data, correspondence: readingCorrespondence(data, idx.dialects, varietyName) };
  return correspondenceCache.correspondence;
}

/** Key of a reading of a place, for Odd. */
const readingKey = (d: number, v: number, r: string) => `${d}|${v}|${r}`;
/** The readings (readingKey) of a group that correspond to none of the group's other readings. */
type Odd = Set<string>;

/** The readings of the groups that correspond to none of their group's other readings (院 詔安 innˇ), and `also`. */
function oddReadings(corr: CorrespondenceData, groups: CharGroup[], also: Iterable<CharReading> = []): Odd {
  const { regular } = correspondenceOf(corr);
  const odd = groups.flatMap((g) => g.readings.filter((r) => regular(r, g.readings) === false));
  return new Set([...odd, ...also].map(([d, v, r]) => readingKey(d, v, r)));
}

/** A reading as char-group-fixes.ts names it: "詔安 suˇ", "饒平・卓蘭 lenˋ". */
const fixName = ([d, v, r]: CharReading) => `${dialectName(d)}${v ? `・${varietyName(d, v)}` : ""} ${r}`;

/** Hanzi `c`'s readings `rows` grouped (site/char-groups.ts), corrected by hand (char-group-fixes.ts), with their exceptions. */
function charGroups(corr: CorrespondenceData, c: string, rows: CharReading[]): { groups: CharGroup[]; odd: Odd } {
  const { similarity, sameSound } = correspondenceOf(corr);
  const fixed = applyGroupFixes(groupReadings(rows, similarity, sameSound, true, false, true), GROUP_FIXES[c] ?? [], fixName);
  return { groups: fixed.groups, odd: oddReadings(corr, fixed.groups, fixed.odd) };
}

const ODD_NOTE = "和同組其他腔的讀音不合一般的聲母、韻母、聲調對應（或對應偏弱，又是這一地很少字讀的音）：可能是特殊的讀法、狀聲詞、外來語、合音，或原表筆誤";

/** The readings of hanzi `c` in the dialects `ds` (empty = all). */
const readingsOf = (chars: SiteChars, c: string, ds?: Set<number>): CharReading[] => (chars[c] ?? []).filter(([d]) => !ds?.size || ds.has(d));

/**
 * A group's readings of dialect `d`, after its name, alternatives of a place with 「/」: a place only
 * where it reads otherwise than the base, places reading alike together (饒平 [新竹] hang
 * [卓蘭・平鎮] hangˋ). `parts`: each with its initial, final and tone, linked to 音韻.
 */
function dialectReadingsHtml(d: number, rs: CharReading[], parts = false, odd?: Odd): string {
  const dl = idx.dialects[d]!;
  const byPlace = new Map<number, string[]>();
  for (const [, v, r] of rs) pushTo(byPlace, v, r);
  const base = byPlace.get(0) ?? [];
  // Places whose readings are not all the base's, those reading alike together.
  const places = new Map<string, number[]>();
  for (const [v, ps] of byPlace) if (v && !ps.every((r) => base.includes(r))) pushTo(places, ps.join("|"), v);
  const tag = (name: string) => (name ? `<span class="variety">${esc(name)}</span>` : "");
  const reading = (r: string, variety: string, vs: number[]) =>
    `${pinyinSpan(r, dl.id, variety)}${
      vs.some((v) => odd?.has(readingKey(d, v, r))) ? `<span class="odd" title="${esc(ODD_NOTE)}">特殊</span>` : ""
    }${parts ? `<a class="parts" href="${phonologyHref()}" title="聲母・韻母・聲調（看音韻）">${esc(partsOf(dl.id, variety, r))}</a>` : ""}`;
  const readings = (ps: string[], variety: string, vs: number[]) => ps.map((r) => reading(r, variety, vs)).join(`<span class="alt">/</span>`);
  // 饒平's base is 新竹, named once its places show (as on the word pages); 四縣's base is not.
  const baseName = places.size && dl.id === "raoping" ? varietyName(d, 0) : "";
  const shown = [
    ...(base.length ? [`<span class="cplace">${tag(baseName)}${readings(base, "", [0])}</span>`] : []),
    ...[...places].map(([ps, vs]) => {
      const variety = varietyName(d, vs[0]!);
      return `<span class="cplace">${tag(vs.map((v) => varietyName(d, v)).join("・"))}${readings(ps.split("|"), variety, vs)}</span>`;
    }),
  ];
  return `<span class="rd"><span class="dn">${esc(dl.name)}</span>${shown.join("")}</span>`;
}

/** A group's readings, a dialect after another. */
function groupReadingsHtml(rs: CharReading[], parts = false, odd?: Odd): string {
  const byDialect = new Map<number, CharReading[]>();
  for (const r of rs) pushTo(byDialect, r[0], r);
  return [...byDialect].map(([d, xs]) => dialectReadingsHtml(d, xs, parts, odd)).join("");
}

const WORDS_SHOWN = 12;

/**
 * Words linked to their pages (at dialect `at`, for a dialect's tab), `c` marked in them; past
 * WORDS_SHOWN behind 「還有 n 個詞」.
 */
function wordsHtml(c: string, ids: number[], at?: number): string {
  const words = ids.map((id) => [id, wordsById.get(id)?.[1]] as const).filter((x): x is readonly [number, string] => !!x[1]);
  const highlight = (h: string) => esc(h).replaceAll(esc(c), `<b>${esc(c)}</b>`);
  // A word with `c` only in a variant writing (乳（奶）, on 奶's page) is written with it.
  const variant = (id: number, h: string) => (h.includes(c) ? undefined : variantWritings(id).find((x) => x.includes(c)));
  const link = ([id, h]: readonly [number, string]) => {
    const v = variant(id, h);
    return `<a href="${wordHref(id, at)}">${highlight(h)}${v ? `<span class="vw">（${highlight(v)}）</span>` : ""}</a>`;
  };
  const list = (ws: (readonly [number, string])[]) => `<p class="wl">${ws.map(link).join(SEP)}</p>`;
  const more = words.length > WORDS_SHOWN ? `<details class="more"><summary>還有 ${words.length - WORDS_SHOWN} 個詞</summary>${list(words.slice(WORDS_SHOWN))}</details>` : "";
  return `<div class="cwords">${list(words.slice(0, WORDS_SHOWN))}${more}</div>`;
}

const countHtml = (n: number) => `<span class="cnt">${n} 詞</span>`;

/** 全部: each group with every dialect's reading and all its words. */
const allPanel = (c: string, groups: CharGroup[], odd: Odd) =>
  `<ul class="cgroups">${groups
    .map((g) => `<li><div class="cgr">${groupReadingsHtml(g.readings, false, odd)}${countHtml(g.words.length)}</div>${wordsHtml(c, g.words)}</li>`)
    .join("")}</ul>`;

/** One dialect: the groups it reads, its readings with their parts, its words (not the other dialects' readings: 全部 has them). */
function dialectPanel(c: string, groups: CharGroup[], d: number, odd: Odd): string {
  const items = groups
    .map((g) => {
      const own = g.readings.filter(([x]) => x === d);
      const ids = new Set(own.flatMap(([, , , xs]) => xs));
      return { g, own, words: g.words.filter((id) => ids.has(id)) };
    })
    .filter((x) => x.own.length)
    .sort((a, b) => b.words.length - a.words.length);
  return `<ul class="cgroups">${items
    .map(({ own, words }) => `<li><div class="cgr">${dialectReadingsHtml(d, own, true, odd)}${countHtml(words.length)}</div>${wordsHtml(c, words, d)}</li>`)
    .join("")}</ul>`;
}

/** The variant writings of a word (異寫), each once. */
const variantWritings = (id: number) => [...new Set((variantsOf.get(id) ?? []).map(([, , , h]) => h))];

/**
 * The words whose hanzi the lists changed, as written now: those with `c`, by the hanzi they had before
 * (舊用字 濞 → 鼻: 鼻水), and those that had `c`, by what they have instead (改用他字 咈 → 㧾: 亂㧾); each
 * with the latest year a list changed one.
 */
function hanziChangesHtml(c: string): string[] {
  const { before, now } = hanziChanges();
  const row = (kind: string, title: string, from: string, to: string, x: HanziChange) =>
    usageRow(kind, title, `${hanziOf(c, from)}<span class="arrow">→</span>${hanziOf(c, to)}`, `${x.words.length} 詞，${changedYear(x.year, c)}改`, wordsHtml(to, x.words));
  return [
    ...(before.get(c) ?? []).map((x) => row("舊用字", "以前寫別的字，現在寫這個字", x.hanzi, c, x)),
    ...(now.get(c) ?? []).map((x) => row("改用他字", "以前寫這個字，現在改寫別的字", c, x.hanzi, x)),
  ];
}

/** A hanzi, linked to its 單字 page unless it is `c`'s or the lists no longer write it. */
const hanziOf = (c: string, x: string) => (x !== c && hanziChanges().inUse.has(x) ? `<a href="${charHref(x)}">${esc(x)}</a>` : esc(x));

/** One row of 用字 on a 單字 page: its kind's chip, the hanzi, what is said of them, the words. */
const usageRow = (kind: string, title: string, hanzi: string, note: string, words: string) =>
  `<li><p class="chp"><span class="badge old" title="${esc(title)}">${esc(kind)}</span><b>${hanzi}</b> <span class="old-note">${note}</span></p>${words}</li>`;

/**
 * The words the lists write with `c` beside another writing (異寫), by the hanzi written instead:
 * those whose word has `c` (否（歹）, on 否's page) and those whose variant does (on 歹's).
 */
function variantsHtml(c: string): string[] {
  const groups = new Map<string, { ids: number[]; ds: Set<number> }>();
  for (const [id, rows] of variantsOf) {
    const w = wordsById.get(id);
    if (!w) continue;
    for (const [, d, , h] of rows) {
      const [from, to] = variantHanzi(w[1], h);
      if (!from.includes(c) && !to.includes(c)) continue;
      const g = getOr(groups, `${from}|${to}`, () => ({ ids: [], ds: new Set<number>() }));
      if (!g.ids.includes(id)) g.ids.push(id);
      g.ds.add(d);
    }
  }
  return [...groups].map(([key, { ids, ds }]) => {
    const [from, to] = key.split("|") as [string, string];
    const link = (cs: string) => [...cs].map((x) => hanziOf(c, x)).join("");
    const names = ds.size === idx.dialects.length ? "各腔" : [...ds].sort((a, b) => a - b).map(dialectName).join("、");
    // The words as the lists write them: 否勢（歹勢）.
    const words = `<div class="cwords"><p class="wl">${ids
      .map((id) => {
        const w = wordsById.get(id)!;
        const vs = variantWritings(id).filter((h) => variantHanzi(w[1], h).join("|") === key);
        const hl = (x: string) => esc(x).replaceAll(esc(c), `<b>${esc(c)}</b>`);
        return `<a href="${wordHref(id)}">${hl(w[1])}<span class="vw">（${vs.map(hl).join("、")}）</span></a>`;
      })
      .join(SEP)}</p></div>`;
    return usageRow("異寫", "詞表在（）裡並列、讀音相同的另一種寫法，算同一個詞", `${link(from)}<span class="vw">（${link(to)}）</span>`, `${ids.length} 詞，${esc(names)}`, words);
  });
}

/** What 備註 say of the hanzi itself, its parts or what the dictionaries write (字形：丙＋一), under it. */
const hanziNotesHtml = (c: string) =>
  (hanziNotes.get(c) ?? [])
    .filter(([, text]) => text)
    .map(([, text]) => `<p class="meta-note">${esc(text)}</p>`)
    .join("");

/** The words in which the lists' 備註 say the hanzi is 暫用字, by the dialects that say so. */
function provisionalHtml(c: string): string[] {
  const byDialects = new Map<string, number[]>();
  for (const [, text, words] of hanziNotes.get(c) ?? []) if (!text) for (const [id, ds] of words) pushTo(byDialects, ds.map(dialectName).join("、"), id);
  return [...byDialects].map(([names, ids]) =>
    usageRow("暫用字", "詞表的備註說這個字是暫用字", "", `${esc(names)}詞表的備註說「${esc(c)}」在${ids.length > 1 ? "這些" : "這個"}詞裡是暫用字`, wordsHtml(c, ids)),
  );
}

/** 用字 of a 單字 page: 暫用字, 異寫, 舊用字 and 改用他字, a row each with its chip. */
function usageHtml(c: string): string {
  const rows = [...provisionalHtml(c), ...variantsHtml(c), ...hanziChangesHtml(c)];
  return rows.length ? `<h2>用字</h2><ul class="char-changes">${rows.join("")}</ul>` : "";
}

/**
 * Each tab of `root` shows its panel when pressed. On the 單字 page of `c` it is kept in the address
 * (?d=), so that coming back to the page from a word opens it again.
 */
function setupTabs(root: HTMLElement, c?: string) {
  root.querySelectorAll<HTMLElement>("[data-tab]").forEach((b) =>
    b.addEventListener("click", () => {
      selectTab(root, b.dataset.tab!);
      if (c === undefined) return;
      history.replaceState(history.state, "", `${charHref(c)}?d=${b.dataset.tab}`);
      viewShown();
    }),
  );
}

/**
 * The 單字 page: the readings of `c` grouped across dialects (site/char-groups.ts), a tab for all
 * dialects and one for each; `prefer`: the dialect whose tab opens first (else, or -1, 全部).
 */
export function charPageHtml(chars: SiteChars, corr: CorrespondenceData, c: string, prefer?: number): { html: string; ready: (root: HTMLElement) => void } {
  const rows = readingsOf(chars, c);
  if (!rows.length)
    return {
      html: `<article class="entry charpage">${entryBar(`c/${encodeURIComponent(c)}`, `客語「${c}」字的讀音`)}<header><h1 class="bigchar">${esc(c)}</h1></header><p class="status">${idx.year} 年度詞表的詞裡沒有這個字的讀音。<a href="${BASE}?q=${encodeURIComponent(c)}">搜尋含「${esc(c)}」的詞</a></p></article>`,
      ready: () => {},
    };
  const { groups, odd } = charGroups(corr, c, rows);
  const dialects = [...new Set(rows.map(([d]) => d))].sort((a, b) => a - b);
  const first = prefer !== undefined && dialects.includes(prefer) ? String(prefer) : "all";
  const tab = (id: string, name: string) => `<button type="button" role="tab" data-tab="${id}" aria-selected="${id === first}">${esc(name)}</button>`;
  const panel = (id: string, html: string) => `<div data-panel="${id}"${id === first ? "" : " hidden"}>${html}</div>`;
  const html = `
    <article class="entry charpage">
      ${entryBar(`c/${encodeURIComponent(c)}`, `客語「${c}」字的讀音`)}
      <header><h1 class="bigchar">${esc(c)}</h1>${hanziNotesHtml(c)}</header>
      <div class="tabs" role="tablist">${tab("all", "全部")}${dialects.map((d) => tab(String(d), dialectName(d))).join("")}</div>
      ${panel("all", allPanel(c, groups, odd))}
      ${dialects.map((d) => panel(String(d), dialectPanel(c, groups, d, odd))).join("")}
      ${usageHtml(c)}
      <p class="status"><a href="${BASE}?q=${encodeURIComponent(c)}">搜尋含「${esc(c)}」的詞</a></p>
    </article>`;
  return { html, ready: (root) => setupTabs(root.querySelector<HTMLElement>("article.charpage")!, c) };
}

const CARD_GROUPS = 3;
const CARD_WORDS = 2;

/**
 * The 字卡 above the search results for one hanzi: its readings in the dialects `ds` (empty =
 * all) grouped across dialects, a line each with a few of its words, linked to its page. `old`: the
 * earlier hanzi it shows for (濞, for 鼻's card).
 */
export function charCardHtml(chars: SiteChars, corr: CorrespondenceData, c: string, ds: Set<number>, old = ""): string {
  const rows = readingsOf(chars, c, ds);
  if (!rows.length) return "";
  const { groups } = charGroups(corr, c, rows);
  const lines = groups
    .slice(0, CARD_GROUPS)
    .map((g) => {
      // The hanzi alone says nothing of the reading: words with more first.
      const hanzi = g.words.map((id) => wordsById.get(id)?.[1]).filter((h): h is string => !!h);
      const shown = [...hanzi.filter((h) => h !== c), ...hanzi.filter((h) => h === c)].slice(0, CARD_WORDS);
      const ex = `${shown.map(esc).join(SEP)}${hanzi.length > shown.length ? ` 等 ${hanzi.length} 詞` : ""}`;
      return `<span class="cg"><span class="rds">${groupReadingsHtml(g.readings)}</span><span class="cex">${ex}</span></span>`;
    })
    .join("");
  const more = groups.length > CARD_GROUPS ? `<span class="cex">還有 ${groups.length - CARD_GROUPS} 種讀法</span>` : "";
  return `<a class="charcard" href="${charHref(c)}"><span class="bigchar">${esc(c)}</span><span class="cgs">${old ? `<span class="cex">舊用字「${esc(old)}」今作「${esc(c)}」</span>` : ""}${lines}${more}</span><span class="go">各腔讀音與詞例 →</span></a>`;
}
