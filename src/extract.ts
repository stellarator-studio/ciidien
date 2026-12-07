/** Turn 客委會 vocabulary sheets into normalised entries. */
import { DIALECTS, LEVELS, type DialectId, type Entry, type Example, type Issue, type Level, type UnpublishedField } from "./model.ts";
import { hanziLength, parseForms, PRIVATE_USE, type ParseOptions } from "./notation.ts";
import type { Sheet } from "./raw/spreadsheet.ts";

export type Field =
  | "code"
  | "headword"
  | "pinyin"
  | "gloss"
  | "glossExamples"
  | "examples"
  | "translations"
  | "note"
  | "pos1"
  | "pos2"
  | "category";

/**
 * Map a header cell to a field. Dialect names are stripped first ("四縣腔客語詞彙" → "客語詞彙"); 107 中級
 * 大埔 heads its words with the dialect's name alone. 107 has headings of its own: 「級別」 (初級) and
 * 「序號」 for the code, 「四縣標音」 「饒平標音(新+桃+卓)」, 「舉例」, 「華語翻譯」.
 */
export function headerField(header: string): Field | undefined {
  const h = header.replace(/\s+/g, "").replace(/^(四縣|海陸|大埔|饒平|詔安)腔?/, "");
  if (/^(編號|編碼|序號|級別)$/.test(h)) return "code";
  if (/^(客家語|客語詞彙)$/.test(h) || (h === "" && header.trim())) return "headword";
  if (/^(客語)?(標音|音標)(\(新\+桃\+卓\))?$/.test(h)) return "pinyin";
  if (/^華語(詞|辭)義[\/／](例句|客語舉例)$/.test(h)) return "glossExamples";
  if (/^華語(詞|辭)義$/.test(h)) return "gloss";
  if (/^(例句|舉例)$/.test(h)) return "examples";
  if (/^(翻譯|舉例華譯|華語翻譯)$/.test(h)) return "translations";
  if (h === "備註") return "note";
  if (h === "詞性1") return "pos1";
  if (h === "詞性2") return "pos2";
  if (h === "分類") return "category";
  return undefined;
}

/**
 * Columns left out on purpose. 111 高級: 四縣「修正註記」「中央討論結果」 are internal notes; the
 * local varieties' columns (四縣「南四縣客語／音標」, 饒平「卓蘭腔／桃園腔詞彙・音標」) repeat what the
 * headword and romanisation cells give in 【】, as every other year has it, with more slips.
 */
const IGNORED_HEADER = /^(修正註記|中央討論結果|南四縣(客語|音標)|(卓蘭|桃園)腔(詞彙|音標))$/;

/**
 * Internal sheets left in some 110 workbooks, not to be published: recording scripts (海陸
 * 「中級詞彙錄音稿-男」「中高級詞彙剪輯稿-女」「中高級詞彙只有錄音-男」, column 「錄音／剪輯情形」) and
 * a reviewed copy with the reviewers' names and notes (詔安「中級詞彙 (李幸妃老師)」, 「李老師核校」). 107 大埔 中級's one sheet, 「錄音修改」, is the list itself.
 */
const INTERNAL_SHEET = /錄音稿|只有錄音|剪輯|老師/;
const INTERNAL_HEADER = /核校|錄音|剪輯/;

/**
 * Fields of the entry history (src/history.ts HISTORY_FIELDS) a sheet has no column for: 111 高級
 * has no translations, and its 四縣 no part of speech.
 */
function unpublishedFields(has: (f: Field) => boolean): UnpublishedField[] {
  const out: UnpublishedField[] = [];
  if (!has("pos1") && !has("pos2")) out.push("pos");
  if (!has("translations")) out.push("translations");
  if (!has("note")) out.push("note");
  if (!has("category")) out.push("category");
  return out;
}

export function sheetLevel(name: string): Level | undefined {
  // Longest names first: 中高級 contains 高級, 基礎級 must win over 初級 in "基礎級暨初級".
  const order: [string, Level][] = [["中高級", 3], ["基礎級", 0], ["初級", 1], ["中級", 2], ["高級", 4]];
  for (const [label, level] of order) if (name.includes(label)) return level;
  return undefined;
}

export function sheetDialect(name: string): DialectId | undefined {
  return DIALECTS.find((d) => name.includes(d.name))?.id;
}

const CODE = /^\d+-\d+(-[a-z]{2})?$/;
/** Part-of-speech names used by only a few lists → the name used by the rest. */
const POS_NAMES: Record<string, string> = { 代名詞: "代詞", 數量詞: "數/量詞", 量詞: "數/量詞" };
/** Parts of speech of a cell. 107–109 also have the category (「15代詞」) and two in one cell (「數量詞/名詞」). */
function partsOfSpeech(cell: string): string[] {
  const parts = cell === "數/量詞" ? [cell] : cell.replace(/^\d+/, "").split("/");
  return parts.filter(Boolean).map((p) => POS_NAMES[p] ?? p);
}
/** A saying, riddle-like saying, mountain song or rhyme, after an example; 107 and 108 also write 「(諺)。」 and 「（山歌）」. */
const TAG = /[（(](諺|歇|山|謠)(?:語|後語|歌)?[）)]。?\s*$/;
const EXAMPLE_START = /例如[：:]/;
/** Before an example on its own line; 107 中高級 has 「例：」. */
const EXAMPLE_MARK = /^例[如句]?[：:]/;

/** Split "釋義⏎例如：例句⏎例句" (中高級/高級) into gloss and example lines. */
export function splitGlossExamples(cell: string): { gloss: string; examples: string } {
  const m = EXAMPLE_START.exec(cell);
  if (!m) return { gloss: cell.trim(), examples: "" };
  return { gloss: cell.slice(0, m.index).trim(), examples: cell.slice(m.index + m[0].length).trim() };
}

/**
 * Example phrases quoted inline in a gloss: 「…例如「天頂个雲白雪雪仔」、「油桐花白雪雪仔」。」
 * Used when the translation column has lines but no 例如： example block exists.
 */
export function inlineExamples(gloss: string): string[] {
  const m = /(例如|例|如講|如|有)\s*「/.exec(gloss);
  if (!m) return [];
  return [...gloss.slice(m.index).matchAll(/「([^」]+)」/g)].map((x) => x[1]!.trim());
}

/**
 * Example sentences written as extra lines of the gloss cell, with no 例如： marker:
 * 「飆車。⏎例句：後生人毋好學人飆車，當危險。」
 */
export function glossLineExamples(gloss: string): { gloss: string; examples: string[] } {
  const [first = "", ...rest] = gloss.split("\n");
  return { gloss: first.trim(), examples: rest.map((l) => l.trim().replace(EXAMPLE_MARK, "")).filter(Boolean) };
}

/**
 * Gloss phrases that introduce another wording with the same meaning. Excluded on
 * purpose: 又如「詐睡」為裝睡 (other words), 又「頓空仔」即鑿洞 / 亦可用「㸐人」表示…
 * (other meanings), 亦有說「春天面時時變」 (variant of a quoted saying), 亦叫「一掖」 (a usage).
 */
const SAME_MEANING = /(?:亦可說|也可以說|也可說|亦可作|亦可做|也可做|又寫作|也寫做|也叫做|也可稱為|又稱為|也稱|又作|亦作|也有說|也有人用|亦有|另言)\s*「/g;

/**
 * 另言「…」 names a wording of the same meaning only when nothing follows but the end of the
 * sentence or 意思相同: 「另言「虐虐削削」。」; 「另言「搵溼」即沾溼」 is a related word.
 */
const SAME_AFTER_LINGYAN = /^\s*($|[。；]|，?(意思|意義)相同)/;

/**
 * Expand per-character alternatives: 「漦鼻極（盡）多」 → 漦鼻極多, 漦鼻盡多;
 * several split by ／: 「毋好䀴相（毋好看相／毋好䀴相）」 → 毋好䀴相, 毋好看相.
 */
function expandAlternatives(s: string): string[] {
  const m = /（([^（）]+)）/.exec(s);
  if (!m) return [s];
  const before = s.slice(0, m.index);
  const after = s.slice(m.index + m[0].length);
  const chars = [...before];
  const swapped = m[1]!.split("／").map((alt) => chars.slice(0, Math.max(0, chars.length - [...alt].length)).join("") + alt);
  return [...new Set([before, ...swapped].flatMap((x) => expandAlternatives(x + after)))];
}

/** Wordings named in the gloss as having the same meaning: 「懷疑，亦可說「狐疑」」 → ["狐疑"]. */
export function glossMentions(gloss: string): string[] {
  const out: string[] = [];
  for (const m of gloss.matchAll(SAME_MEANING)) {
    // The quote right after the marker, and any more joined by 、 or 或: 「比論、比論講、可比」, 「A」或「B」.
    const tail = gloss.slice(m.index + m[0].length - 1);
    const quotes = /^「([^」]+)」(?:\s*[、或]\s*「([^」]+)」)*/.exec(tail);
    if (!quotes) continue;
    if (m[0].startsWith("另言") && !SAME_AFTER_LINGYAN.test(tail.slice(quotes[0].length))) continue;
    for (const q of quotes[0].matchAll(/「([^」]+)」/g)) {
      for (const part of q[1]!.split("、")) {
        for (const w of expandAlternatives(part.trim())) if (hanziLength(w) > 0 && !out.includes(w)) out.push(w);
      }
    }
  }
  return out;
}

function lines(s: string): string[] {
  return s
    .split(/\n/)
    .map((l) => l.replace(/^[\s　]+|[\s　]+$/g, "").replace(EXAMPLE_MARK, "").replace(/^[：:]\s*/, ""))
    .filter(Boolean);
}

export function pairExamples(examples: string, translations: string, issues: string[]): Example[] {
  const ex = [...new Set(lines(examples))];
  let tr = lines(translations);
  // Several examples translated on one line: 「肚子好餓，去廚房弄吃的。要有拿手菜，才能去當廚師。」, 「停電、沒電」.
  if (tr.length > 0 && tr.length < ex.length) {
    for (const sep of [/(?<=[。！？])(?=.)/, /、/]) {
      const split = tr.flatMap((t) => t.split(sep));
      if (split.length === ex.length) {
        tr = split;
        break;
      }
    }
  }
  if (ex.length !== tr.length && tr.length > 0) issues.push(`example count: examples ${ex.length} ≠ translations ${tr.length}`);
  return ex.map((text, i) => {
    const t = TAG.exec(text);
    const translation = (tr[i] ?? "").replace(TAG, "").trim();
    // Extra translation lines (more translations than examples) stay with the last example.
    const extra = i === ex.length - 1 && tr.length > ex.length ? tr.slice(ex.length).join("\n") : "";
    const [exText, exTranslation] = matchFullStop(t ? text.slice(0, t.index).trim() : text, extra ? `${translation}\n${extra}` : translation);
    const example: Example = { text: exText, translation: exTranslation };
    if (t) example.tag = t[1]!;
    return example;
  });
}

/** Private-use characters → replacement ("" deletes), from data/mapping/pua.tsv. */
export type PuaMap = Map<string, string>;

const PUA = new RegExp(`[${PRIVATE_USE}]`, "gu");

function cleaner(pua: PuaMap) {
  return (s: string | undefined) =>
    (s ?? "")
      .normalize("NFC") // CJK compatibility ideographs → unified: 「路」U+F937 → 路
      // Zero-width and control characters (BEL beside the hanzi of 110 海陸's PDF).
      .replace(/[\u200b-\u200d\ufeff\u0000-\u0008\u000e-\u001f]/g, "")
      .replace(/\u00a0/g, " ")
      // Stray spaces between hanzi and doubled full stops: 「細人 毋敢」, 「較好喫。。」.
      .replace(/(\p{Script=Han}) +(?=\p{Script=Han})/gu, "$1")
      .replace(/。{2,}/g, "。")
      // Halfwidth corner brackets: 「學校舉辦｢嗙雞胲」比賽」.
      .replace(/\uff62/g, "「")
      .replace(/\uff63/g, "」")
      .replace(/\r/g, "")
      .replace(PUA, (ch) => pua.get(ch) ?? ch)
      .trim();
}

/** Cells of running Chinese text (not headword, romanisation, code or tags). */
const TEXT_FIELDS = new Set<Field>(["gloss", "glossExamples", "examples", "translations", "note"]);
const FULLWIDTH_PUNCT = "，。、；：！？「」（）";

/**
 * Typography of running text: no spaces beside fullwidth punctuation (「秘書， 要」「啊 ！」),
 * 「...」 → 「…」, and one dash for 歇後語 (「－－」「－」「─」「—」 → 「——」).
 */
export function tidyText(s: string): string {
  return s
    .replace(new RegExp(`[ 　]+(?=[${FULLWIDTH_PUNCT}])|(?<=[${FULLWIDTH_PUNCT}])[ 　]+`, "g"), "")
    .replace(/\.{3}|⋯/g, "…")
    .replace(/[－─—―–]+/g, "——");
}

/** Line breaks inside a gloss or note: dropped after a sentence end, else 「；」 (「本讀aˇ zi^⏎口語aˇ zeˋ」). */
export function joinLines(s: string): string {
  return s.replace(/(?<=[。！？；])\s*\n\s*/g, "").replace(/\s*\n\s*/g, "；");
}

/**
 * Where a sentence ends: the index of its final character, skipping closing quotes and a
 * trailing （note） after the end mark (「…一句。（有憑有據）」, 「講：「…項項空。」」).
 */
function sentenceEnd(s: string): number {
  let t = s;
  const note = /（[^（）]*）$/.exec(t);
  if (note && /[。！？][」』]*$/.test(t.slice(0, note.index))) t = t.slice(0, note.index);
  return t.replace(/[」』]+$/, "").length - 1;
}

/**
 * When one of an example and its translation ends with 「。」 and the other does not, the
 * other gets 「。」 too: a final ，、；： becomes 「。」, otherwise 「。」 is appended.
 * Endings in ！？, 「…」 or 「——」 are left alone.
 */
export function matchFullStop(text: string, translation: string): [string, string] {
  if (!text || !translation) return [text, translation];
  const fix = (s: string) => {
    const i = sentenceEnd(s);
    const ch = s[i] ?? "";
    if (/[！？…—]/.test(ch)) return s;
    return /[，、；：]/.test(ch) ? s.slice(0, i) + "。" + s.slice(i + 1) : s + "。";
  };
  const a = text[sentenceEnd(text)] === "。";
  const b = translation[sentenceEnd(translation)] === "。";
  if (a === b) return [text, translation];
  return a ? [text, fix(translation)] : [fix(text), translation];
}

/** A private-use character of the source replaced by data/mapping/pua.tsv, in one cell of an entry. */
export interface PrivateUseHit {
  code: string;
  field: Field;
  char: string;
}

export interface SheetResult {
  entries: Entry[];
  issues: Issue[];
  /** private-use characters found in the entries' cells */
  privateUse: PrivateUseHit[];
  skipped?: string;
  /** fields the sheet has no column for */
  unpublished?: UnpublishedField[];
  level?: Level;
  dialect?: DialectId;
}

/**
 * One fix of a source cell (data/mapping/corrections.tsv): in the `field` cell of the entry
 * (dialect, level, code), replace `from` with `to`; an empty `from` means the cell must be empty.
 * `examples` also matches the combined 華語詞義/例句 cell of 中高級 and 高級.
 */
export interface Correction {
  dialect: DialectId;
  level: Level;
  code: string;
  field: Field;
  from: string;
  to: string;
}

/** Apply the corrections of one cell; those whose `from` is not there are reported. */
export function applyCorrections(cell: string, list: Correction[], issues: string[]): string {
  let out = cell;
  for (const c of list) {
    if (c.from === "" ? out !== "" : !out.includes(c.from)) {
      issues.push(`correction not applied: ${c.field} ${JSON.stringify(c.from)} not found`);
      continue;
    }
    out = c.from === "" ? c.to : out.replace(c.from, c.to);
  }
  return out;
}

/** Extract entries from one sheet. `file` is only used for provenance and fallback level/dialect detection. */
export interface ExtractOptions extends ParseOptions {
  pua?: PuaMap;
  /** this year's corrections */
  corrections?: Correction[];
}

export function extractSheet(year: number, file: string, sheet: Sheet, opts: ExtractOptions = {}): SheetResult {
  const issues: Issue[] = [];
  const clean = cleaner(opts.pua ?? new Map());
  const level = sheetLevel(sheet.name) ?? sheetLevel(file);
  const dialect = sheetDialect(sheet.name) ?? sheetDialect(file);
  const headerRow = sheet.rows.findIndex((r) => r.some((c) => headerField(c) === "code"));
  if (headerRow < 0 || level === undefined || dialect === undefined) {
    return { entries: [], issues, privateUse: [], skipped: `no header/level/dialect (level=${level}, dialect=${dialect})` };
  }
  const header = sheet.rows[headerRow]!;
  if (INTERNAL_SHEET.test(sheet.name) || header.some((h) => INTERNAL_HEADER.test(h))) {
    return { entries: [], issues, privateUse: [], skipped: "internal sheet (recording scripts or reviewers' notes)" };
  }
  const col = new Map<Field, number>();
  header.forEach((h, i) => {
    const f = headerField(h);
    if (f && !col.has(f)) col.set(f, i);
    else if (h.trim() && !f && !IGNORED_HEADER.test(h.replace(/\s+/g, ""))) issues.push({ where: `${file}#${sheet.name}`, kind: "unknown-header", detail: h });
  });
  if (!col.has("headword") || !col.has("pinyin")) {
    return { entries: [], issues, privateUse: [], skipped: "missing headword/pinyin column" };
  }

  const entries: Entry[] = [];
  const mine = (opts.corrections ?? []).filter((c) => c.dialect === dialect && c.level === level);
  const pending = new Set(mine);
  let fixes: Correction[] = [];
  let rowIssues: string[] = [];
  const privateUse: PrivateUseHit[] = [];
  /** "field|char" of the private-use characters in the current row */
  let rowPua = new Set<string>();
  const get = (row: string[], f: Field) => {
    const raw = col.has(f) ? (row[col.get(f)!] ?? "") : "";
    for (const ch of raw.match(PUA) ?? []) rowPua.add(`${f}|${ch}`);
    const cleaned = clean(raw);
    const cell = TEXT_FIELDS.has(f) ? tidyText(cleaned) : cleaned;
    const list = fixes.filter((c) => (c.field === f && col.has(f)) || (c.field === "examples" && f === "glossExamples"));
    list.forEach((c) => pending.delete(c));
    return list.length ? applyCorrections(cell, list, rowIssues) : cell;
  };
  for (let r = headerRow + 1; r < sheet.rows.length; r++) {
    const row = sheet.rows[r]!;
    fixes = [];
    rowIssues = [];
    rowPua = new Set();
    const code = get(row, "code");
    fixes = mine.filter((c) => c.code === code);
    if (!code && !get(row, "headword")) continue;
    // Placeholder rows keep codes aligned across dialects: 「此級無此單元」「此腔無此詞條」.
    if (/^此(級|腔)無此/.test(code) || /^此(級|腔)無此/.test(get(row, "headword"))) continue;
    // A code with nothing after it, left where 109 took an entry out: 大埔 初級 3-145, 詔安 初級 3-40.
    if (code && !(["headword", "pinyin", "gloss", "glossExamples", "examples", "translations"] as const).some((f) => col.has(f) && get(row, f))) continue;
    // A total at the end: 「共2926」.
    if (/^共\d+$/.test(code)) continue;
    const where = `${dialect} ${LEVELS[level]} ${code || `row ${r + 1}`}`;
    // 115 codes are「分類-流水號」within a level (not「級別-流水碼」as the 編輯說明 says).
    if (!CODE.test(code)) rowIssues.push(`bad code: ${code}`);

    let gloss = get(row, "gloss");
    let examples = get(row, "examples");
    if (col.has("glossExamples")) {
      const split = splitGlossExamples(get(row, "glossExamples"));
      gloss = split.gloss;
      examples = split.examples;
    }
    let translations = get(row, "translations");
    const trCount = lines(translations).length;
    if (trCount > lines(examples).length) {
      const inline = inlineExamples(gloss);
      const fromLines = glossLineExamples(gloss);
      if (inline.length + lines(examples).length === trCount) {
        // Short phrases quoted in the gloss come first in the translation column.
        examples = [...inline, ...lines(examples)].join("\n");
      } else if (!examples && trCount === 1 && inline.length > 1 && translations.split("、").length === inline.length) {
        // 「撆屎朏」、「撆嘴角」 translated on one line: 輕拍屁股、打嘴角.
        examples = inline.join("\n");
      } else if (!examples && fromLines.examples.length === trCount) {
        gloss = fromLines.gloss;
        examples = fromLines.examples.join("\n");
      } else if (!examples && translations === gloss) {
        // The translation column repeats the gloss: there is nothing to translate.
        translations = "";
      }
    }
    const headword = get(row, "headword");
    const pinyin = get(row, "pinyin");
    const parsed = parseForms(dialect, headword, pinyin, opts);
    rowIssues.push(...parsed.issues);

    const known = new Set(parsed.forms.map((f) => f.hanzi));
    const mentions = glossMentions(gloss).filter((w) => !known.has(w));
    entries.push({
      year,
      dialect,
      level,
      code,
      category: get(row, "category").replace(/^(\d+)\s+/, "$1"), // 「1 人體與醫療」
      // Some rows repeat the first part of speech in the second column (初級 5-75 名詞、名詞).
      pos: [...new Set([get(row, "pos1"), get(row, "pos2")].flatMap(partsOfSpeech))],
      forms: parsed.forms,
      gloss: joinLines(gloss),
      examples: pairExamples(examples, translations, rowIssues),
      note: joinLines(get(row, "note")),
      ...(mentions.length ? { mentions } : {}),
      raw: { headword, pinyin },
    });
    for (const detail of new Set(rowIssues)) issues.push({ where, kind: detail.split(":")[0]!, detail });
    for (const k of rowPua) {
      const [field, char] = k.split("|") as [Field, string];
      privateUse.push({ code, field, char });
    }
  }
  for (const c of pending) issues.push({ where: `${dialect} ${LEVELS[level]} ${c.code}`, kind: "correction not applied", detail: `no such entry (${c.field})` });
  const unpublished = unpublishedFields((f) => col.has(f));
  return { entries, issues, privateUse, level, dialect, ...(unpublished.length ? { unpublished } : {}) };
}
