/**
 * Sounds of 臺灣客語拼音 as the 115 word lists explain them (115年基礎級暨初級詞彙, 表一–表四 and
 * 客語變調規則, pp. 21–36): initials, finals and syllabic consonants with the dialects having them,
 * the tones of each dialect and local variety (調型 marks and 調值 numbers), and the rules of
 * 連讀變調 that change a syllable's tone before another. The book has no such rules for 饒平 卓蘭 and
 * 平鎮: theirs are from 徐貴榮〈臺灣饒平腔客語的連讀變調（下）〉(教育部《臺灣客語辭典》, 114).
 *
 * Tone marks follow the syllable: ˊ ˇ ˋ ^ +; none = the high level tone (55) or the high checked
 * tone (5). A checked syllable (入聲) ends in -b, -d or -g.
 */
import { pushTo } from "./collections.ts";
import { VARIETIES, type DialectId } from "./model.ts";

// ------------------------------------------------------------ inventories

/** Columns of the book's tables: the five dialects and 南四縣 (the 六堆 and 美濃 lists). */
export type Column = DialectId | "south";
export const COLUMNS: { id: Column; name: string }[] = [
  { id: "sixian", name: "四縣" },
  { id: "hailu", name: "海陸" },
  { id: "dabu", name: "大埔" },
  { id: "raoping", name: "饒平" },
  { id: "zhaoan", name: "詔安" },
  { id: "south", name: "南四縣" },
];
const ALL: Column[] = COLUMNS.map((c) => c.id);
const SIXIAN: Column[] = ["sixian", "south"];
const NOT_SIXIAN: Column[] = ["hailu", "dabu", "raoping", "zhaoan"];
const NOT_ZHAOAN: Column[] = ["sixian", "hailu", "dabu", "raoping", "south"];

/** A row of 表一 (聲母), 表二 (韻母) or 表三 (成音節輔音). `spell` as the book writes it. */
export interface SoundRow {
  no: number;
  spell: string;
  /** the dialects having it; `spellIn`: another spelling in some (詔安 v = bb) */
  in: Column[];
  spellIn?: Partial<Record<Column, string>>;
  /** 國際音標 where the book gives it */
  ipa?: string;
  /** a final the book has only under another spelling: that one (inn: nn) */
  under?: string;
}

/** 表一 臺灣客語聲母對照表; 28: the zero initial (no consonant). */
export const INITIALS: SoundRow[] = [
  { no: 1, spell: "b", in: ALL },
  { no: 2, spell: "p", in: ALL },
  { no: 3, spell: "m", in: ALL },
  { no: 4, spell: "f", in: ALL },
  { no: 5, spell: "v", in: ALL, spellIn: { zhaoan: "bb" } },
  { no: 6, spell: "d", in: ALL },
  { no: 7, spell: "t", in: ALL },
  { no: 8, spell: "n", in: ALL },
  { no: 9, spell: "l", in: ALL },
  { no: 10, spell: "g", in: ALL },
  { no: 11, spell: "k", in: ALL },
  { no: 12, spell: "ng", in: ALL },
  { no: 13, spell: "ng(i)", in: ALL, ipa: "ȵ" },
  { no: 14, spell: "h", in: ALL },
  { no: 15, spell: "j", in: SIXIAN },
  { no: 16, spell: "z(i)", in: NOT_SIXIAN },
  { no: 17, spell: "q", in: SIXIAN },
  { no: 18, spell: "c(i)", in: NOT_SIXIAN },
  { no: 19, spell: "x", in: SIXIAN },
  { no: 20, spell: "s(i)", in: NOT_SIXIAN },
  { no: 21, spell: "zh", in: NOT_SIXIAN },
  { no: 22, spell: "ch", in: NOT_SIXIAN },
  { no: 23, spell: "sh", in: NOT_SIXIAN },
  { no: 24, spell: "rh", in: NOT_SIXIAN },
  { no: 25, spell: "z", in: ALL },
  { no: 26, spell: "c", in: ALL },
  { no: 27, spell: "s", in: ALL },
  { no: 28, spell: "ø", in: ALL },
];

export const INITIAL_NOTES = ["bb 為有聲雙脣塞音，可用於詔安腔。", "ng(i) 實際讀音是舌面鼻音 [ȵ]。", "ø 表示本音節為零聲母。"];

/** 表二 臺灣客語韻母對照表. */
const FINALS: SoundRow[] = [
  { no: 1, spell: "nn", in: ["zhaoan"] },
  { no: 2, spell: "ii", in: ALL },
  { no: 3, spell: "i", in: ALL },
  { no: 4, spell: "e", in: ALL },
  { no: 5, spell: "ee", in: ["zhaoan"] },
  { no: 6, spell: "a", in: ALL },
  { no: 7, spell: "o", in: ALL, spellIn: { zhaoan: "o(oo)" } },
  { no: 8, spell: "u", in: ALL },
  { no: 9, spell: "ie", in: ALL },
  { no: 10, spell: "eu", in: ALL },
  { no: 11, spell: "ieu", in: ALL },
  { no: 12, spell: "ia", in: ALL },
  { no: 13, spell: "ua", in: ALL },
  { no: 14, spell: "ai", in: ALL },
  { no: 15, spell: "iai", in: ["hailu", "south"] },
  { no: 16, spell: "uai", in: ALL },
  { no: 17, spell: "au", in: ALL },
  { no: 18, spell: "iau", in: ALL },
  { no: 19, spell: "io", in: ALL },
  { no: 20, spell: "oi", in: ALL },
  { no: 21, spell: "ioi", in: ["sixian", "hailu", "dabu", "south"] },
  { no: 22, spell: "iu", in: ALL },
  { no: 23, spell: "ui", in: ALL },
  { no: 24, spell: "iui", in: SIXIAN },
  { no: 25, spell: "ue", in: ALL },
  { no: 26, spell: "iim", in: SIXIAN },
  { no: 27, spell: "im", in: ALL },
  { no: 28, spell: "em", in: ALL },
  { no: 29, spell: "iem", in: ALL },
  { no: 30, spell: "am", in: ALL },
  { no: 31, spell: "iam", in: ALL },
  { no: 32, spell: "iin", in: SIXIAN },
  { no: 33, spell: "in", in: ALL },
  { no: 34, spell: "en", in: ALL },
  { no: 35, spell: "ien", in: ALL },
  { no: 36, spell: "uen", in: ALL },
  { no: 37, spell: "an", in: ALL },
  { no: 38, spell: "ian", in: ["hailu", "south"] },
  { no: 39, spell: "uan", in: ALL },
  { no: 40, spell: "on", in: ALL },
  { no: 41, spell: "ion", in: ALL },
  { no: 42, spell: "un", in: ALL },
  { no: 43, spell: "iun", in: ALL },
  { no: 44, spell: "ang", in: ALL },
  { no: 45, spell: "iang", in: ALL },
  { no: 46, spell: "uang", in: ALL },
  { no: 47, spell: "ong", in: ALL },
  { no: 48, spell: "iong", in: ALL },
  { no: 49, spell: "ung", in: ALL },
  { no: 50, spell: "iung", in: ALL },
  { no: 51, spell: "er", in: ["hailu", "raoping"] },
  { no: 52, spell: "iib", in: SIXIAN },
  { no: 53, spell: "ib", in: ALL },
  { no: 54, spell: "eb", in: ALL },
  { no: 55, spell: "ieb", in: ALL },
  { no: 56, spell: "ab", in: ALL },
  { no: 57, spell: "iab", in: ALL },
  { no: 58, spell: "iid", in: SIXIAN },
  { no: 59, spell: "id", in: ALL },
  { no: 60, spell: "ed", in: ALL },
  { no: 61, spell: "ied", in: ALL },
  { no: 62, spell: "ued", in: ALL },
  { no: 63, spell: "ad", in: ALL },
  { no: 64, spell: "iad", in: ["hailu", "south"] },
  { no: 65, spell: "uad", in: ALL },
  { no: 66, spell: "od", in: ALL },
  { no: 67, spell: "iod", in: ALL },
  { no: 68, spell: "ud", in: ALL },
  { no: 69, spell: "iud", in: ALL },
  { no: 70, spell: "ag", in: NOT_ZHAOAN },
  { no: 71, spell: "iag", in: NOT_ZHAOAN },
  { no: 72, spell: "uag", in: NOT_ZHAOAN },
  { no: 73, spell: "og", in: NOT_ZHAOAN },
  { no: 74, spell: "iog", in: NOT_ZHAOAN },
  { no: 75, spell: "ug", in: NOT_ZHAOAN },
  { no: 76, spell: "iug", in: NOT_ZHAOAN },
];

export const FINAL_NOTES = [
  "詔安腔鼻化元音如「inn、ann、iann」，皆在元音後加「nn」，例：鼻（pinn）。",
  "ii 在部分詔安腔讀為 [u] 或 [i]。",
  "詔安腔之「ee」實際讀音是 [ɛ]。",
  "詔安腔之「o」實際音讀為 [o]；「oo」之實際音讀為 [ɔ]。",
  "ngie 在詔安腔讀為 ngi。",
  "ngua 四縣腔無此音。",
  "ian、iad 音節見於海陸腔 rh 聲母的字，與南四縣腔舌根音及零聲母的字。",
];

/** 表三 成音節輔音表: m, n, ng are syllables by themselves (詔安 has no ng). */
export const SYLLABIC: SoundRow[] = [
  { no: 1, spell: "m", in: ALL },
  { no: 2, spell: "n", in: ALL },
  { no: 3, spell: "ng", in: ["sixian", "hailu", "dabu", "raoping", "south"] },
];
export const SYLLABIC_NOTE = "詔安腔「魚、五、吳」三字讀為「mˋ」，「你」字讀為「henˋ」。";

// ------------------------------------------------------------ syllables

const SYLLABLE = /^([a-z]+)([ˊˇˋ^+]?)$/;
const INITIAL_SPELLINGS = ["zh", "ch", "sh", "rh", "ng", "bb", "b", "p", "m", "f", "v", "d", "t", "n", "l", "g", "k", "h", "j", "q", "x", "z", "c", "s"];

export interface Syllable {
  /** as written, without the tone mark */
  letters: string;
  /** "" for the zero initial */
  initial: string;
  /** the rest; m, n or ng when the syllable is a syllabic consonant (詔安 hm 毛: h + m) */
  final: string;
  /** "" = none */
  mark: string;
  /** 入聲: ends in -b, -d, -g */
  checked: boolean;
  /** the final is a syllabic consonant */
  syllabic: boolean;
}

/** A syllable's parts, or undefined when it is not one (punctuation, a capital, a stray mark). */
export function parseSyllable(s: string): Syllable | undefined {
  const m = SYLLABLE.exec(s);
  if (!m) return undefined;
  const letters = m[1]!;
  const mark = m[2]!;
  const checked = /([bd]|[^n]g)$/.test(letters);
  if (/^(m|n|ng)$/.test(letters)) return { letters, initial: "", final: letters, mark, checked: false, syllabic: true };
  const initial = INITIAL_SPELLINGS.find((x) => letters.startsWith(x) && letters.length > x.length) ?? "";
  const final = letters.slice(initial.length);
  // A vowelless rest after a consonant: the syllabic consonant (詔安 hm 毛, 大埔 hn 你).
  const syllabic = /^(m|n|ng)$/.test(final);
  return { letters, initial, final, mark, checked: checked && !syllabic, syllabic };
}

/**
 * The 表一 row of a syllable's initial (ng before i is 13, z before i 16 …), whichever dialects the
 * book gives it (hasSound); undefined if no row fits.
 */
export function initialRow(s: Syllable): SoundRow | undefined {
  const i = s.initial;
  const palatal = s.final.startsWith("i") && !s.final.startsWith("ii");
  let no: number | undefined;
  if (i === "") no = 28;
  else if (i === "bb" || i === "v") no = 5;
  else if (i === "ng") no = palatal ? 13 : 12;
  else if ((i === "z" || i === "c" || i === "s") && palatal) no = { z: 16, c: 18, s: 20 }[i];
  else no = INITIALS.find((r) => r.spell === i)?.no;
  return INITIALS.find((r) => r.no === no);
}

/**
 * The book's row for a final as written. It gives 詔安's nasal vowels, ee finals and oo as one row or
 * spelling each (nn; ee; oo under o): a final with them is a row of its own here, 詔安's. Undefined if
 * the book has no such final (ing, ob; a nasal vowel with a stop, innd: its nn only follows the vowel).
 */
export function finalRow(final: string): SoundRow | undefined {
  const row = FINALS.find((r) => r.spell === final);
  if (row) return row;
  const of = /nn$/.test(final) ? "nn" : final.includes("ee") ? "ee" : final.includes("oo") ? final.replace("oo", "o") : "";
  const base = FINALS.find((r) => r.spell === of);
  return base && { no: base.no, spell: final, in: ["zhaoan"], under: base.spell };
}

/** How finals end, in the order of their groups; "" = no consonant. */
const CODAS = ["", "m", "n", "ng", "nn", "b", "d", "g"] as const;
export type Coda = (typeof CODAS)[number];
const codaOf = (final: string): Coda => (/(?:ng|nn|[mnbdg])$/.exec(final)?.[0] ?? "") as Coda;

// The book's order, the finals it has no row for among them.
const OPEN_ORDER = "ii i e ee a o oo u ie eu eeu ieu ia ua ai iai uai au iau io ioo oi ioi iu ui iui ue er".split(" ");
const CLOSED_ORDER = "ii i e ie ue ee a ia ua ai uai iau o io u iu".split(" ");

/**
 * The finals by how they end, each as it is written: those of the book (but nn, which stands for the
 * nasal vowels) and `used`, the ones the lists have.
 */
export function finalGroups(used: Iterable<string>): { coda: Coda; finals: string[] }[] {
  const all = [...new Set([...FINALS.map((r) => r.spell).filter((f) => f !== "nn"), ...used])];
  return CODAS.map((coda) => {
    const order = coda ? CLOSED_ORDER : OPEN_ORDER;
    const at = (f: string) => {
      const i = order.indexOf(f.slice(0, f.length - coda.length).replace(/nn$/, ""));
      return i < 0 ? order.length : i;
    };
    return { coda, finals: all.filter((f) => codaOf(f) === coda).sort((a, b) => at(a) - at(b) || a.length - b.length || a.localeCompare(b)) };
  }).filter((g) => g.finals.length);
}

/** The 表三 row of a syllabic consonant. */
export const syllabicRow = (final: string) => SYLLABIC.find((r) => r.spell === final);

/** Whether the book gives dialect column `col` the sound of `row`. */
export const hasSound = (row: SoundRow, col: Column) => row.in.includes(col);

// ------------------------------------------------------------ tones

/** 調類 in the book's order (編號 1–7), 大埔 超陰平 and 饒平 超陰入 besides. */
export type ToneName = "陰平" | "超陰平" | "陽平" | "上聲" | "陰去" | "陽去" | "去聲" | "陰入" | "超陰入" | "陽入";

export interface Tone {
  name: ToneName;
  /** 調型 mark; "" = none (55, 5) */
  mark: string;
  /** 調值 */
  value: string;
  checked: boolean;
  /** 1–7: the column of 表四 (陰平 陽平 上聲 陰去 陽去 陰入 陽入) */
  column: number;
  /** columns it covers from `column` on: 2 where 去聲 is not split (四縣 去聲) or 陰去 merged into 上聲 */
  span: number;
  /** the book's notes under 表四 that are about this tone */
  notes: string[];
}

/** The columns of 表四. */
export const TONE_COLUMNS = ["陰平", "陽平", "上聲", "陰去", "陽去", "陰入", "陽入"];

/** A dialect's or variety's tones (表四 臺灣客語拼音聲調表). */
export interface ToneSystem {
  id: string;
  name: string;
  tones: Tone[];
  /** the dialect's 入聲 values are underlined (大埔, 詔安: 調值之短促) */
  underline: boolean;
}

const t = (name: ToneName, column: number, mark: string, value: string, checked = false, notes: string[] = [], span = 1): Tone => ({ name, column, span, mark, value, checked, notes });
/** A tone over two columns of 表四. */
const t2 = (name: ToneName, column: number, mark: string, value: string, notes: string[] = []): Tone => t(name, column, mark, value, false, notes, 2);

// The book's notes under 表四, each on the tones it is about.
const NOT_SPLIT = "上聲及去聲不分陰陽。";
const MERGED = "陰去聲併入上聲。";
const ZHUOLAN_SOME = "有些地區的陽平、上聲及去聲，分別為 53、31、55。";

const SIXIAN_TONES = [
  t("陰平", 1, "ˊ", "24"),
  t("陽平", 2, "ˇ", "11"),
  t("上聲", 3, "ˋ", "31", false, ["上聲 31 為唯一下降調，故採用「ˋ」表示，但實際調值 31 與海陸等 53 調之調值不同。", NOT_SPLIT]),
  t2("去聲", 4, "", "55", [NOT_SPLIT]),
  t("陰入", 6, "ˋ", "2", true),
  t("陽入", 7, "", "5", true),
];
const ZHUOLAN_TONES = [
  t("陰平", 1, "ˇ", "11"),
  t("陽平", 2, "ˋ", "53", false, [ZHUOLAN_SOME]),
  t2("上聲", 3, "^", "31", [MERGED, ZHUOLAN_SOME]),
  t("陽去", 5, "", "55", false, [ZHUOLAN_SOME]),
  t("陰入", 6, "ˋ", "2", true),
  t("陽入", 7, "", "5", true),
];

const TONE_SYSTEMS: Record<string, ToneSystem> = {
  sixian: { id: "sixian", name: "四縣", tones: SIXIAN_TONES, underline: false },
  south: {
    id: "south",
    name: "南四縣（六堆）",
    tones: [t("陰平", 1, "ˊ", "24"), t("陰平", 1, "+", "33", false, ["部分地區之陰平調（如美濃），調值為 33，以「+」表示。"]), ...SIXIAN_TONES.slice(1)],
    underline: false,
  },
  hailu: {
    id: "hailu",
    name: "海陸",
    tones: [t("陰平", 1, "ˋ", "53"), t("陽平", 2, "", "55"), t("上聲", 3, "ˊ", "24"), t("陰去", 4, "ˇ", "11"), t("陽去", 5, "+", "33"), t("陰入", 6, "", "5", true), t("陽入", 7, "ˋ", "2", true)],
    underline: false,
  },
  dabu: {
    id: "dabu",
    name: "大埔",
    tones: [
      t("陰平", 1, "+", "33"),
      t("超陰平", 1, "ˊ", "35", false, ["陰平聲單字調另有超陰平調，調值為 35，以「ˊ」表示。"]),
      t("陽平", 2, "ˇ", "113"),
      t("上聲", 3, "^", "31", false, [NOT_SPLIT]),
      t2("去聲", 4, "ˋ", "53", [NOT_SPLIT]),
      t("陰入", 6, "^", "21", true),
      t("陽入", 7, "ˋ", "54", true),
    ],
    underline: true,
  },
  raoping: {
    id: "raoping",
    name: "饒平（新竹）",
    tones: [
      t("陰平", 1, "ˇ", "11"),
      t("陽平", 2, "", "55"),
      t2("上聲", 3, "ˋ", "53", [MERGED]),
      t("陽去", 5, "ˊ", "24", false, ["六家地區之去聲，其調值為 55。"]),
      t("陰入", 6, "ˋ", "2", true),
      t("陽入", 7, "", "5", true),
      t("超陰入", 6, "ˊ", "24", true, ["另有超陰入調，其調值為 24，以「ˊ」表示。"]),
    ],
    underline: false,
  },
  zhuolan: { id: "zhuolan", name: "饒平（卓蘭、桃園）", tones: ZHUOLAN_TONES, underline: false },
  zhaoan: {
    id: "zhaoan",
    name: "詔安",
    tones: [
      t("陰平", 1, "ˇ", "11"),
      t("陽平", 2, "ˋ", "53"),
      t2("上聲", 3, "^", "31", [MERGED]),
      t("陽去", 5, "", "55"),
      t("陰入", 6, "ˊ", "24", true),
      t("陰入", 6, "ˊ", "24", false, ["g 韻尾消失之陰入字，其調值與一般陰入調有別，為接近舒聲的 24 調，以「ˊ」表示。"]),
      t("陽入", 7, "ˋ", "43", true, ["g 韻尾消失之陽入字，其聲調歸併到陽去調。"]),
    ],
    underline: true,
  },
};

/** The varieties of the site (model.ts VARIETIES) and of forms (Form.variety) whose tones differ. */
const VARIETY_SYSTEM: Record<string, string> = { 六堆: "south", 美濃: "south", 南四縣: "south", 卓蘭: "zhuolan", 平鎮: "zhuolan" };

/** The tone system of a dialect, or of a local variety of it ("" = the base). */
export function toneSystem(dialect: DialectId, variety = ""): ToneSystem {
  const v = variety.split("、")[0]!;
  return TONE_SYSTEMS[VARIETY_SYSTEM[v] ?? dialect] ?? TONE_SYSTEMS[dialect]!;
}

/** The book's table column of a dialect or variety (南四縣 for 六堆 and 美濃). */
export const columnOf = (dialect: DialectId, variety = ""): Column => (toneSystem(dialect, variety).id === "south" ? "south" : dialect);

/** The tone a syllable's mark stands for, or undefined when the system has no such tone. */
export function toneOf(sys: ToneSystem, s: Pick<Syllable, "mark" | "checked">): Tone | undefined {
  return sys.tones.find((x) => x.mark === s.mark && x.checked === s.checked);
}

// ------------------------------------------------------------ 連讀變調

/** What a tone becomes before another (`next`): the new 調值, or undefined (no change). */
type Rule = (tone: Tone, next: Tone) => string | undefined;

const is = (tone: Tone, ...names: ToneName[]) => names.includes(tone.name);

/**
 * The rules of 客語變調規則 for the dialects it gives them (pp. 27–36), and of 徐貴榮's article for
 * 饒平 卓蘭 and 平鎮 (pp. 3–5; its rules, not the values on its examples, which have slips): 前字變調 only.
 */
const SANDHI: Record<string, Rule> = {
  // 陰平（24）＋陰平、去聲（55）、陽入（5）→ 陽平（11）
  sixian: (a, b) => (is(a, "陰平") && is(b, "陰平", "去聲", "陽入") ? "11" : undefined),
  // 上聲（24）＋任何聲調 → 33；陰入（5）＋任何聲調 → 2
  hailu: (a) => (is(a, "上聲") ? "33" : is(a, "陰入") ? "2" : undefined),
  dabu: (a, b) => {
    // 1 陰平（33）＋陽平、上聲、陰入 → 35
    if (is(a, "陰平") && is(b, "陽平", "上聲", "陰入")) return "35";
    // 2 陽平（113）＋陽平 → 33
    if (is(a, "陽平") && is(b, "陽平")) return "33";
    // 3 去聲（53）＋上聲、去聲、陰入、陽入 → 55
    if (is(a, "去聲") && is(b, "上聲", "去聲", "陰入", "陽入")) return "55";
    return undefined;
  },
  raoping: (a, b) => {
    // 陰平、陽入＋任何 → 不變調
    if (is(a, "上聲")) return is(b, "陰平", "上聲") ? "33" : "11";
    if (is(a, "陽平")) return is(b, "陰平", "上聲", "陰入") ? "53" : "33";
    if (is(a, "陽去")) return "33";
    if (is(a, "陰入")) return "5";
    return undefined;
  },
  zhuolan: (a, b) => {
    // 陰平 → 不變調；上聲、陽平、陽去 → 33；陰入 → 5
    if (is(a, "上聲", "陽平", "陽去")) return "33";
    if (is(a, "陰入")) return "5";
    // 陽入＋陽平、陽去、陽入 → 2
    if (is(a, "陽入") && is(b, "陽平", "陽去", "陽入")) return "2";
    return undefined;
  },
  pingzhen: (a, b) => {
    // 陽入 → 不變調
    const yin = is(b, "陰平", "上聲", "陰入");
    if (is(a, "陰平")) return yin ? "31" : undefined;
    if (is(a, "上聲")) return yin ? "33" : undefined;
    if (is(a, "陽平")) return yin ? undefined : "11";
    if (is(a, "陽去")) return is(b, "陰平") ? undefined : "33";
    if (is(a, "陰入")) return "5";
    return undefined;
  },
  zhaoan: (a, b) => {
    // 上聲 → 11，後接上聲 → 55
    if (is(a, "上聲")) return is(b, "上聲") ? "55" : "11";
    // 陰入 -b、-d → 5；-ø（g 韻尾消失）→ 55
    if (is(a, "陰入")) return a.checked ? "5" : "55";
    // 陽平、去聲 → 33；陽入 -b、-d → 3
    if (is(a, "陽平", "陽去")) return "33";
    if (is(a, "陽入")) return "3";
    return undefined;
  },
};

/** The local varieties with rules of their own. */
const VARIETY_SANDHI: Record<string, string> = { 卓蘭: "zhuolan", 平鎮: "pingzhen" };

/** The rules one place reads by ("" or the name of the dialect's base: the base); undefined = none known. */
function sandhiRule(dialect: DialectId, variety: string): Rule | undefined {
  return SANDHI[!variety || variety === VARIETIES[dialect]?.[0]?.name ? dialect : (VARIETY_SANDHI[variety] ?? "")];
}

/** The places of a Form.variety (「卓蘭、平鎮」) whose 連讀變調 is known. */
export const sandhiPlaces = (dialect: DialectId, variety: string): string[] => variety.split("、").filter((v) => sandhiRule(dialect, v));

/** A change of a tone: its new 調值, the tones it has it before, and those it does not (one of each 調類). */
export interface ToneChange {
  value: string;
  before: Tone[];
  except: Tone[];
}

/**
 * Every change of a place's tone by its rules; none where it is always kept. 超陰平 and 超陰入 are
 * not counted as following tones: the rules do not name them.
 */
export function toneChanges(dialect: DialectId, variety: string, tone: Tone): ToneChange[] {
  const rule = sandhiRule(dialect, variety);
  const nexts = toneSystem(dialect, variety).tones.filter((x, i, all) => !x.name.startsWith("超") && all.findIndex((y) => y.name === x.name) === i);
  const changes = new Map<string, Tone[]>();
  for (const next of nexts) {
    const v = rule?.(tone, next);
    if (v !== undefined && v !== tone.value) pushTo(changes, v, next);
  }
  return [...changes].map(([value, before]) => ({ value, before, except: nexts.filter((x) => !before.includes(x)) }));
}

/** 詔安 後字變調 (p. 36): the second syllable changes instead, [first, second, its new 調值]. */
const ZHAOAN_LATER: [string, string, string, string][] = [
  ["你人", "henˋ", "nginˋ", "33"],
  ["𠊎人", "ngaiˋ", "nginˋ", "33"],
  ["佢人", "guiˋ", "nginˋ", "33"],
  ["𫣆人", "eenˇ", "nginˋ", "33"],
  ["好無", "hoo^", "moˋ", "11"],
  ["有無", "rhiuˇ", "moˋ", "11"],
  ["入來", "ngibˋ", "loiˋ", "11"],
  ["落來", "loo", "loiˋ", "11"],
];

/** Whether the syllables are AABB (多多少少, 齬齬齖齖). */
const aabb = (s: string[]) => s.length === 4 && s[0] === s[1] && s[2] === s[3] && s[1] !== s[2];

/**
 * The 調值 each syllable of a run (syllables read together, as written) takes by 前字變調, or
 * undefined where it keeps its tone. `variety` is one place (sandhiPlaces); three like syllables
 * (AAA, 靚靚靚) change in ways the rules do not give and are left alone; 詔安 AA (冷冷) reads the
 * first 55, and its 後字變調 words change the second.
 */
export function sandhi(dialect: DialectId, variety: string, syllables: string[]): (string | undefined)[] {
  const out: (string | undefined)[] = syllables.map(() => undefined);
  const sys = toneSystem(dialect, variety);
  const rule = sandhiRule(dialect, variety);
  if (!rule) return out;
  const parsed = syllables.map(parseSyllable);
  const tones = parsed.map((s) => (s ? toneOf(sys, s) : undefined));
  for (let i = 0; i + 1 < syllables.length; i++) {
    const a = tones[i];
    const b = tones[i + 1];
    if (!a || !b) continue;
    if (syllables[i] === syllables[i + 1] && (syllables[i + 2] === syllables[i] || syllables[i - 1] === syllables[i])) continue;
    if (sys.id === "zhaoan") {
      const later = ZHAOAN_LATER.find(([, x, y]) => x === syllables[i] && y === syllables[i + 1]);
      if (later) {
        out[i + 1] = later[3];
        i++;
        continue;
      }
      // AA's rule is the book's for AA words (冷冷, 苦苦, 紅紅); AABB (齬齬齖齖) reads by the general rules.
      if (syllables[i] === syllables[i + 1] && !a.checked && !aabb(syllables)) {
        out[i] = "55";
        continue;
      }
    }
    const v = rule(a, b);
    if (v !== undefined && v !== a.value) out[i] = v;
  }
  return out;
}

// ------------------------------------------------------------ written readings

/** A piece of a written reading: a syllable or what is between them (spaces, /, punctuation). */
export type Piece = { text: string; syllable?: Syllable };

/** A reading cut into syllables and what is between them. */
export function pieces(pinyin: string): Piece[] {
  const out: Piece[] = [];
  for (const m of pinyin.matchAll(/([a-z]+[ˊˇˋ^+]?)|([^a-z]+|[A-Z]+)/g)) {
    const s = m[1] ? parseSyllable(m[1]) : undefined;
    out.push(s ? { text: m[0], syllable: s } : { text: m[0] });
  }
  return out;
}

/**
 * Each syllable piece's sandhi 調值 (or undefined): runs are syllables apart only by spaces, so a
 * word's alternatives (a/b), parentheses and punctuation end them.
 */
export function sandhiOfPieces(dialect: DialectId, variety: string, ps: Piece[]): (string | undefined)[] {
  const out: (string | undefined)[] = ps.map(() => undefined);
  let run: number[] = [];
  const flush = () => {
    const vs = sandhi(dialect, variety, run.map((i) => ps[i]!.text));
    run.forEach((i, k) => (out[i] = vs[k]));
    run = [];
  };
  ps.forEach((p, i) => {
    if (p.syllable) run.push(i);
    else if (!/^ +$/.test(p.text)) flush();
  });
  flush();
  return out;
}
