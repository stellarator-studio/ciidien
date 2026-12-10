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
import { sandhiGraphSvg } from "./sandhi-graph.ts";
import { changedYear, chipGroup, placeClass, placeColumns, placeGroups, placeHeads, selectTab, SEP } from "./ui.ts";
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
  const at = new Map(places.map((p, i) => [`${p.d}|${p.v}`, i]));
  const ix: SoundIndex = new Map();
  for (const [c, rs] of Object.entries(chars)) {
    for (const [d, v, r] of rs) {
      const pi = at.get(`${d}|${v}`);
      const s = parseSyllable(r);
      if (pi === undefined || !s) continue;
      const ini = initialRow(s);
      addHanzi(ix, `${pi}|${ini ? `i${ini.no}` : `ix:${s.initial}`}`, c, r);
      addHanzi(ix, `${pi}|${s.syllabic ? `y${syllabicRow(s.final)!.no}` : `f:${s.final}`}`, c, r);
      addHanzi(ix, `${pi}|${toneKey(places[pi]!, s)}`, c, r);
    }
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
): string {
  const [dialects, varieties] = placeHeads();
  const body = groups
    .filter((g) => g.rows.length)
    .map(
      (g) =>
        `${g.title ? `<tr class="group${g.outside ? " outside" : ""}"><th scope="rowgroup" colspan="${places.length + 1}">${esc(g.title)}</th></tr>` : ""}${g.rows
          .map(
            ({ key, th, label, row }) =>
              `<tr${g.outside ? ` class="outside"` : ""}><th scope="row">${th}</th>${places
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

/** The finals as written, a group for each way they end; one the book has not is marked 表外. */
function finalRows(ix: SoundIndex) {
  const used = [...ix.keys()].flatMap((k) => k.match(/\|f:(.+)$/)?.[1] ?? []);
  return finalGroups(used).map(({ coda, finals }) => ({
    title: coda ? `尾輔音 -${coda}` : "無尾輔音",
    rows: finals.map((f) => {
      const row = finalRow(f);
      return { key: `f:${f}`, th: `${esc(f)}${row ? "" : OUT_BADGE}`, label: f, row };
    }),
  }));
}

/** A small ⓘ whose note shows on a card (site/wordtip.ts). */
const noteButton = (title: string, note: string) =>
  `<button type="button" class="tnote" data-note="${esc(note)}" data-title="${esc(title)}" aria-label="${esc(title)} 的備註">i</button>`;

/** 表四, a row per place: each tone's mark and value (over two columns where they are one), its hanzi. */
function toneTable(places: Place[], ix: SoundIndex): string {
  const outside = places.map((_, pi) => [...ix.keys()].filter((k) => k.startsWith(`${pi}|tx:`)));
  const anyOutside = outside.some((ks) => ks.length);
  const toneCell = (p: Place, pi: number, t: Tone) => {
    const name = t.name !== TONE_COLUMNS[t.column - 1] && t.name !== "去聲" ? t.name : "";
    // What sets the tone apart (超陰平, 上去合併 …), on a card (site/wordtip.ts).
    const note = [name && `${TONE_COLUMNS[t.column - 1]}之外另有${name}`, t.note].filter(Boolean).join("，");
    const label = `${p.name}・${t.name} ${toneText(t)}`;
    return `<div class="tn"><span class="tl"><span class="tm">${rhyme(t.checked)}${esc(t.mark)}</span><span class="tvl">${toneValueHtml(p.tones, t.value, t.checked)}</span>${
      note ? noteButton(label, note) : ""
    }</span>${countButton(ix, `${pi}|t${p.tones.tones.indexOf(t)}`, label)}</div>`;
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

const notesHtml = (ns: string[]) => (ns.length ? `<ol class="note">${ns.map((n) => `<li>${esc(n)}</li>`).join("")}</ol>` : "");

/** The tone notes of each system shown, after its name. */
function toneNotes(places: Place[]): string {
  const seen = new Set<string>();
  const items: string[] = [];
  for (const p of places) {
    if (seen.has(p.tones.id)) continue;
    seen.add(p.tones.id);
    for (const n of p.tones.notes) items.push(`${p.tones.name}：${n}`);
  }
  return notesHtml(items);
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

/** The diagram and rules of each dialect or place they are known for, under its button: 饒平's places a group, as the other place buttons. */
function sandhiRules(): string {
  const ids = Object.keys(SANDHI_RULES);
  const ex = (r: SandhiPart, [h, p]: Example) => `<div class="sx"><span class="sxh">${esc(h)}</span>${pinyinSpan(p, r.dialect, r.variety)}</div>`;
  const ruleList = (items: string[]) => `<ul class="rules">${items.join("")}</ul>`;
  const rule = (sys: ToneSystem, text: string, examples: string[]) => `<li><p class="rule">${tonesInText(sys, text)}</p><div class="rex">${examples.join("")}</div></li>`;
  const panel = (id: string, i: number) => {
    const r = SANDHI_RULES[id]!;
    const sys = toneSystem(r.dialect, r.variety);
    const name = `${idx.dialects.find((x) => x.id === r.dialect)!.name}${r.variety ?? ""}`;
    const unruled = (r.unruled ?? []).map((u) =>
      rule(
        sys,
        u.text,
        u.examples.map(([h, a, b]) => `<div class="sx"><span class="sxh">${esc(h)}</span><span class="fp">${esc(a)}<span class="to">→</span>${esc(b)}</span></div>`),
      ),
    );
    return `<div data-panel="${id}"${i ? " hidden" : ""}>${sandhiGraphSvg(id, name, r.dialect, r.variety)}${r.intro ? `<p class="note">${tonesInText(sys, r.intro)}</p>` : ""}${ruleList(
      r.rules.map((x) => rule(sys, x.text, x.examples.map((e) => ex(r, e)))),
    )}${unruled.length ? `<h3>網站不計算的變調</h3>${ruleList(unruled)}` : ""}${
      r.source ? `<p class="note">資料來源：<a href="${esc(r.source.url)}">${esc(r.source.text)}</a></p>` : ""
    }</div>`;
  };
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
] as const;
export type PhonologyPart = (typeof PHONOLOGY_PARTS)[number]["id"];

/** The 音韻 page's part `part` (聲調 has 連讀變調 and 聲調對應 too), under its tabs. */
export function phonologyHtml(chars: SiteChars, part: PhonologyPart): { html: string; ready: (root: HTMLElement) => void } {
  const { places, ix } = soundIndex(chars);
  const placePicker = (side: string, label: string) =>
    `<div class="tc-pick" data-side="${side}"><span class="filter-label">${label}</span>${placeGroups("dialects", label, (d, v = 0) => {
      const i = places.findIndex((p) => p.d === d && p.v === v);
      return `<button type="button" data-p="${i}" title="${esc(places[i]!.name)}">${esc(places[i]!.short)}</button>`;
    })}</div>`;
  const tabs = `<nav class="page-tabs" aria-label="音韻">${PHONOLOGY_PARTS.map(
    (p) => `<a href="${phonologyHref(p.id)}"${p.id === part ? ` aria-current="page"` : ""}>${p.name}</a>`,
  ).join("")}</nav>`;
  const body =
    part === "initials"
      ? `<section>
        ${soundTable(places, ix, "聲母", [
          { rows: bookRows(INITIALS, "i") },
          { title: "表外", outside: true, rows: outsideRows(ix, "ix:", (s) => s || "ø") },
        ])}
        ${notesHtml(INITIAL_NOTES)}
      </section>`
      : part === "finals"
        ? `<section>
        ${soundTable(places, ix, "韻母", [
          ...finalRows(ix),
          { title: "成音節輔音", rows: bookRows(SYLLABIC, "y") },
        ])}
        ${notesHtml([...FINAL_NOTES, SYLLABIC_NOTE])}
      </section>`
        : `<section><h2>各腔聲調</h2>
        ${toneTable(places, ix)}
        <p class="note">v 表舒聲韻音節，vd 表入聲韻音節（-b、-d、-g 結尾）；高平調（55）及高促調（5）的調型省略不標。大埔、詔安入聲調值下加底線，表調值之短促。<span class="tnote demo" aria-hidden="true">i</span> 是這個聲調的備註，點選顯示。</p>
        ${toneNotes(places)}
      </section>
      <section><h2>連讀變調</h2>
        <p class="note">「聲調」選單（搜尋框旁）開啟「變調」後，全站的讀音依這些規則標出前字變調（→ 變調後）。六堆、美濃書中沒有規則，不計算；卓蘭、平鎮書中也沒有，另依教育部《臺灣客語辭典》的文章，只用在詞表【】中另外標音的讀音，兩地讀音相同而變調不同時分別標出。看的是同一個說法裡相連的音節；斜線、標點隔開的不算相連。</p>
        <p class="note">圖中圓圈是前字的聲調，箭頭從本調指向變調後的聲調，線旁的小字是後字的聲調，後字是其中之一才這樣變；聲調寫法同上表（v 舒聲、vd 入聲）。沒有箭頭出去的聲調，和沒有列出的後字，都不變調。虛線圈是這一腔單字調沒有的調值，不是正式的聲調，只寫調值（不加 v、vd 和調型符號）。每個字只依本調變一次，不會沿著箭頭再變下去。</p>
        ${sandhiRules()}
      </section>
      <section class="tcorr"><h2>聲調對應</h2>
        <p class="note">兩地讀同一個詞的字，依兩邊的聲調計數：列是「從」那地的聲調，欄是「對到」那地的聲調，數字是字數，底色越深表示在這一列佔的比例越高。比例很低的對應多半是文白異讀、又讀或原表筆誤。點數字在下方列出那些字。地方只算詞表【】中另外標音的字。</p>
        ${placePicker("from", "從")}
        ${placePicker("to", "對到")}
        <div class="tc-table"></div>
      </section>`;
  const html = `
    <article class="lists phonology">
      <h1>音韻</h1>
      <p class="status">依${esc(BOOK)}整理。數字是 115 年度詞表裡讀這個音的字數（逐詞對齊漢字與音節而得），點選在下方列出這些字；「—」表示書中這一腔沒有這個音，詞表裡也沒有。</p>
      <p class="note">標著<span class="badge out">表外</span>或<button type="button" class="cnt outside demo" tabindex="-1" aria-hidden="true">虛線框</button>的，是詞表裡有、書中這一腔卻沒有的音。地方（六堆、美濃、卓蘭、平鎮）只算詞表【】中另外標音的字。</p>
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
      if (part !== "tones") return;
      setupTabs(article);
      // 聲調對應: 四縣 to 海陸 first; picking the place on the other side swaps the two.
      const pick = { from: 0, to: places.findIndex((p) => p.d === 1) };
      const draw = () => {
        corr = toneCorrespondence(chars, places[pick.from]!, places[pick.to]!);
        for (const b of article.querySelectorAll<HTMLButtonElement>(".tc-pick button"))
          b.setAttribute("aria-pressed", String(Number(b.dataset.p) === pick[b.closest<HTMLElement>(".tc-pick")!.dataset.side as "from" | "to"]));
        article.querySelector(".tc-table")!.innerHTML = toneCorrespondenceTable(places[pick.from]!, places[pick.to]!, corr);
      };
      article.querySelectorAll<HTMLButtonElement>(".tc-pick button").forEach((b) =>
        b.addEventListener("click", () => {
          const side = b.closest<HTMLElement>(".tc-pick")!.dataset.side as "from" | "to";
          const other = side === "from" ? "to" : "from";
          const p = Number(b.dataset.p);
          if (p === pick[side]) return;
          if (p === pick[other]) pick[other] = pick[side];
          pick[side] = p;
          draw();
        }),
      );
      draw();
    },
  };
}

// ------------------------------------------------------------ 聲調對應

/**
 * The hanzi of place `a` and place `b` by the tones of their readings, keys `tc|<tone a>|<tone b>`:
 * a hanzi counts for two readings of it when they read at least one word alike (行 hangˇ goes with
 * the readings of 行路, not of 銀行). Each hanzi's readings: 「hangˇ → hang」.
 */
function toneCorrespondence(chars: SiteChars, a: Place, b: Place): SoundIndex {
  const ix: SoundIndex = new Map();
  const keyOf = (p: Place, r: string) => {
    const s = parseSyllable(r);
    return s && toneKey(p, s);
  };
  for (const [c, rs] of Object.entries(chars)) {
    const rb = rs.filter(([d, v]) => d === b.d && v === b.v);
    if (!rb.length) continue;
    for (const [d, v, ra, ids] of rs) {
      if (d !== a.d || v !== a.v) continue;
      const ka = keyOf(a, ra);
      if (!ka) continue;
      const words = new Set(ids);
      for (const [, , r, idsB] of rb) {
        const kb = keyOf(b, r);
        if (kb && idsB.some((id) => words.has(id))) addHanzi(ix, `tc|${ka}|${kb}`, c, `${ra} → ${r}`);
      }
    }
  }
  return ix;
}

/** A place's tones as rows or columns, by mark and 調值 with the 調類 small under them: the book's, then those outside it the lists read. */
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

/** The 聲調對應 table: a row per tone of `a`, a column per tone of `b`, each cell shaded by its share of the row. */
function toneCorrespondenceTable(a: Place, b: Place, ix: SoundIndex): string {
  const keys = [...ix.keys()].map((k) => k.split("|"));
  const rows = toneAxis(a, keys.map((k) => k[1]!));
  const cols = toneAxis(b, keys.map((k) => k[2]!));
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
        return `<td style="--s:${share.toFixed(3)}"><button type="button" class="cnt" data-key="${esc(`tc|${r.key}|${c.key}`)}" data-label="${esc(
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

/** One dialect: the groups it reads, its readings with their parts, the others' after 「他腔」, its words. */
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
    .map(({ g, own, words }) => {
      const others = g.readings.filter(([x]) => x !== d);
      return `<li><div class="cgr">${dialectReadingsHtml(d, own, true, odd)}${countHtml(words.length)}</div>${
        others.length ? `<div class="cother"><span class="lbl">他腔</span>${groupReadingsHtml(others, false, odd)}</div>` : ""
      }${wordsHtml(c, words, d)}</li>`;
    })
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

/** Each tab of `root` shows its panel when pressed. */
function setupTabs(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>("[data-tab]").forEach((b) => b.addEventListener("click", () => selectTab(root, b.dataset.tab!)));
}

/**
 * The 單字 page: the readings of `c` grouped across dialects (site/char-groups.ts), a tab for all
 * dialects and one for each; `prefer`: the dialect whose tab opens first (else 全部).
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
  return { html, ready: (root) => setupTabs(root.querySelector<HTMLElement>("article.charpage")!) };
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
