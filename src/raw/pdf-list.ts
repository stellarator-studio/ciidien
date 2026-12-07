/**
 * A word list published only as PDF (110 初級; 107 饒平 and 108 海陸 初級) → a sheet like the spreadsheets', for extractSheet.
 *
 * Input is the PDF's text items with their positions (PDF points, y upwards), read elsewhere.
 * Each page is a table: the code at the left edge (x ≈ 60), the headword and its romanisation in
 * the left column (lines of 13pt hanzi and 10pt romanisation, local varieties' 【】 on lines of their
 * own), and in the right column (x ≥ 212) the gloss, then 「例：」 examples and 「譯：」 translations
 * (WRAP_LEADING: a wrapped line or another example). Entries are runs of lines with gaps of more than 23pt
 * between them; each has one code.
 *
 * Categories come from the table of contents (「十五、代詞」): the old lists number them in another
 * order than the lists from 110 中級 on (15代詞, not 3代詞).
 *
 * Some characters (𢱤 𧩣 𢯭 𠊎 𤸁) are drawn as graphics in the body text: the line has a gap
 * there and no text. A gap is filled with the headword's one character outside the BMP when it has
 * exactly one; otherwise it is left as MISSING, for data/mapping/corrections.tsv.
 */
import { PRIVATE_USE } from "../notation.ts";
import type { Sheet } from "./spreadsheet.ts";

export interface PdfTextItem {
  page: number;
  x: number;
  y: number;
  /** width and height of the text run */
  w: number;
  h: number;
  str: string;
}

/** A character of the body text with no text in the PDF, not filled from the headword. */
export const MISSING = "〓";

export const PDF_HEADER = ["編號", "客家語", "客語標音", "華語詞義", "例句", "翻譯", "分類"];

const CODE = /^\d+-\d+$/;
/** Hanzi, private-use characters (U+E700 𫣆) included. */
const HAN = new RegExp(`[\\p{Script=Han}${PRIVATE_USE}]`, "u");
/** Left edge of the right column (詞義／例句／翻譯). */
const RIGHT = 212;
/** Gap between two entries; lines within one are at most 18pt apart. */
const ENTRY_GAP = 23;

interface Line {
  y: number;
  items: PdfTextItem[];
}

function toLines(items: PdfTextItem[], tolerance = 2): Line[] {
  const out: Line[] = [];
  for (const it of [...items].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const line = out.find((l) => Math.abs(l.y - it.y) <= tolerance);
    if (line) line.items.push(it);
    else out.push({ y: it.y, items: [it] });
  }
  for (const l of out) l.items.sort((a, b) => a.x - b.x);
  return out.sort((a, b) => b.y - a.y);
}

/**
 * A line's text. `spaced` (romanisation): a space where two runs are apart with none between.
 * `body` (right column, set solid): a gap of a character or more is a character with no text.
 */
function lineText(l: Line, mode: "plain" | "spaced" | "body"): string {
  let s = "";
  let end: number | undefined;
  for (const it of l.items) {
    if (mode === "body" && !it.str.trim()) continue;
    const gap = end === undefined ? 0 : it.x - end;
    // 「例：著着癌症。　譯：得到癌症。」: the translation is set apart on the example's line.
    if (mode === "body" && gap > 6 && !/^\s*(例|譯)(：|$)/.test(it.str)) s += MISSING.repeat(Math.max(1, Math.round(gap / (it.h || 12))));
    if (mode === "spaced" && gap > 1.5 && !/\s$/.test(s) && !/^\s/.test(it.str)) s += " ";
    s += it.str;
    end = it.x + it.w;
  }
  return s;
}

const NUMERALS = "一二三四五六七八九";
/** 「十八」 → 18 */
function numeral(s: string): number {
  const [a, b] = s.split("十");
  if (b === undefined) return NUMERALS.indexOf(a!) + 1;
  return (a ? NUMERALS.indexOf(a) + 1 : 1) * 10 + (b ? NUMERALS.indexOf(b) + 1 : 0);
}

/**
 * Categories by number: 「十五、代詞」 in the table of contents and on the sections' title pages.
 * The last wins, as those come after the 編輯說明's 「一、詞彙量：」.
 */
function categories(items: PdfTextItem[]): Map<number, string> {
  const out = new Map<number, string>();
  for (const it of items) {
    const m = /^([一二三四五六七八九十]+)、([^：，。]+)$/.exec(it.str.trim());
    if (m) out.set(numeral(m[1]!), m[2]!.trim());
  }
  return out;
}

interface Row {
  code: string;
  headword: string;
  pinyin: string;
  gloss: string;
  examples: string[];
  translations: string[];
}

/**
 * Leading of a wrapped line in the right column, in heights of its type: 1.2 (110: 15pt; 107, 108:
 * 13.4pt); the lines of another example or translation are set 1.45 apart (17.8pt; 16.3pt), with no 「例：」「譯：」 of their own after the first (大埔「例：佢忍毋核，拉尿咧！」
 * then 「昨暗晡食忒多茶，所以拉尿咧！」).
 */
const WRAP_LEADING = 1.35;

function entryRow(code: string, items: PdfTextItem[]): Row {
  let headword = "";
  let pinyin = "";
  /** the hanzi line the next romanisation line reads */
  let hanzi = "";
  for (const l of toLines(items.filter((i) => i.x < RIGHT))) {
    const t = lineText(l, "plain");
    if (!t.trim()) continue;
    if (HAN.test(t) || /^[\s【】（）()／、]*$/.test(t)) {
      hanzi = t.replace(/\s+/g, "");
      headword += hanzi;
      continue;
    }
    let p = lineText(l, "spaced").trim();
    // The reading of a synonym on a line of its own, after the headword's, may lack the （） its hanzi
    // line has: 大埔「（共款）」 kiungˋ kuan^, 海陸「（大自家、」「大家人）」 … tai+ gaˋ ngin.
    if (pinyin && !/[()]/.test(p)) {
      if (hanzi.startsWith("（")) p = `(${p}`;
      if (hanzi.endsWith("）") && (hanzi.startsWith("（") || !hanzi.includes("（"))) p = `${p})`;
    }
    hanzi = "";
    pinyin += pinyin && !/^[【(]/.test(p) ? ` ${p}` : p;
  }
  const row: Row = { code, headword, pinyin, gloss: "", examples: [], translations: [] };
  let current: string[] | undefined;
  let lastY: number | undefined;
  for (const l of toLines(items.filter((i) => i.x >= RIGHT))) {
    const wraps = lastY !== undefined && lastY - l.y < WRAP_LEADING * Math.max(...l.items.map((i) => i.h));
    for (const part of lineText(l, "body").split(/(?=(?:例|譯)：)/)) {
      const t = part.trim();
      if (!t) continue;
      if (t.startsWith("例：")) (current = row.examples).push(t.slice(2).trim());
      else if (t.startsWith("譯：")) (current = row.translations).push(t.slice(2).trim());
      else if (!current) row.gloss += t;
      else if (wraps) current[current.length - 1] += t;
      else current.push(t);
    }
    lastY = l.y;
  }
  return row;
}

/** Fill MISSING in the body text with the headword's one character outside the BMP. */
function fillMissing(row: Row): boolean {
  const rare = [...new Set([...row.headword].filter((ch) => ch.codePointAt(0)! > 0xffff))];
  if (rare.length !== 1) return false;
  const fill = (s: string) => s.replaceAll(MISSING, rare[0]!);
  row.gloss = fill(row.gloss);
  row.examples = row.examples.map(fill);
  row.translations = row.translations.map(fill);
  return true;
}

export interface PdfListResult {
  sheet: Sheet;
  /** layout problems: text outside any entry, an entry with no or several codes */
  problems: string[];
  /** codes of the entries whose missing characters were filled from the headword */
  filled: string[];
}

export function pdfListSheet(items: PdfTextItem[], name: string): PdfListResult {
  const problems: string[] = [];
  const filled: string[] = [];
  const cats = categories(items);
  const rows: Row[] = [];
  for (const page of [...new Set(items.map((i) => i.page))].sort((a, b) => a - b)) {
    const onPage = items.filter((i) => i.page === page);
    const codes = onPage.filter((i) => i.x > 50 && i.x < 100 && CODE.test(i.str.trim()));
    if (!codes.length) continue;
    // Below the column heads, above the page number, right of the side labels.
    // Footnotes 「＊序號以四縣腔為主，本腔調無此詞彙，則序號跳過。」 (詔安) are left out.
    const content = onPage.filter((i) => i.x >= 50 && i.y > 45 && i.y < 600 && !codes.includes(i) && !i.str.trim().startsWith("＊"));
    const bands: { top: number; bottom: number }[] = [];
    for (const it of content.filter((i) => i.str.trim()).sort((a, b) => b.y - a.y)) {
      const b = bands.at(-1);
      if (b && b.bottom - it.y <= ENTRY_GAP) b.bottom = Math.min(b.bottom, it.y);
      else bands.push({ top: it.y, bottom: it.y });
    }
    for (const b of bands) {
      const its = content.filter((i) => i.y <= b.top + 0.5 && i.y >= b.bottom - 0.5);
      const cs = codes.filter((c) => c.y <= b.top + 12 && c.y >= b.bottom - 12);
      if (cs.length !== 1) {
        const text = toLines(its).map((l) => lineText(l, "spaced").trim()).join(" / ");
        problems.push(`p${page}: ${cs.length ? `several codes (${cs.map((c) => c.str.trim()).join(", ")})` : "no code"}: ${text}`);
        continue;
      }
      rows.push(entryRow(cs[0]!.str.trim(), its));
    }
  }
  // Gaps left unfilled stay MISSING, for corrections; extract reports what remains after them.
  for (const r of rows) {
    if ([r.gloss, ...r.examples, ...r.translations].some((s) => s.includes(MISSING)) && fillMissing(r)) filled.push(r.code);
  }
  const category = (code: string) => {
    const n = Number(code.split("-")[0]);
    return cats.has(n) ? `${n}${cats.get(n)}` : "";
  };
  return {
    sheet: {
      name,
      rows: [PDF_HEADER, ...rows.map((r) => [r.code, r.headword, r.pinyin, r.gloss, r.examples.join("\n"), r.translations.join("\n"), category(r.code)])],
    },
    problems,
    filled,
  };
}

/** Text items as cached next to a PDF (scripts read them from `<pdf>.items.tsv`): page, x, y, w, h, JSON string. */
export function parsePdfItems(tsv: string): PdfTextItem[] {
  return tsv
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => {
      const [page, x, y, w, h, str] = l.split("\t");
      return { page: Number(page), x: Number(x), y: Number(y), w: Number(w), h: Number(h), str: JSON.parse(str!) as string };
    });
}
