/** Turn 客委會 vocabulary sheets into normalised entries. */
import { DIALECTS, LEVELS, type DialectId, type Entry, type Example, type Issue, type Level } from "./model.ts";
import { parseForms } from "./notation.ts";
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

/** Map a header cell to a field. Dialect names are stripped first ("四縣腔客語詞彙" → "客語詞彙"). */
export function headerField(header: string): Field | undefined {
  const h = header.replace(/\s+/g, "").replace(/^(四縣|海陸|大埔|饒平|詔安)腔?/, "");
  if (/^(編號|編碼)$/.test(h)) return "code";
  if (/^(客家語|客語詞彙)$/.test(h)) return "headword";
  if (/^客語(標音|音標)$/.test(h)) return "pinyin";
  if (/^華語(詞|辭)義[\/／](例句|客語舉例)$/.test(h)) return "glossExamples";
  if (/^華語(詞|辭)義$/.test(h)) return "gloss";
  if (/^例句$/.test(h)) return "examples";
  if (/^(翻譯|舉例華譯)$/.test(h)) return "translations";
  if (h === "備註") return "note";
  if (h === "詞性1") return "pos1";
  if (h === "詞性2") return "pos2";
  if (h === "分類") return "category";
  return undefined;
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
const TAG = /（(諺|歇|山|謠)）\s*$/;
const EXAMPLE_START = /例如[：:]/;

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
  const m = /(例如|例|如)\s*「/.exec(gloss);
  if (!m) return [];
  return [...gloss.slice(m.index).matchAll(/「([^」]+)」/g)].map((x) => x[1]!.trim());
}

function lines(s: string): string[] {
  return s
    .split(/\n/)
    .map((l) => l.replace(/^[\s　]+|[\s　]+$/g, "").replace(/^例如[：:]/, ""))
    .filter(Boolean);
}

export function pairExamples(examples: string, translations: string, issues: string[]): Example[] {
  const ex = lines(examples);
  const tr = lines(translations);
  if (ex.length !== tr.length && tr.length > 0) issues.push(`example count: examples ${ex.length} ≠ translations ${tr.length}`);
  if (ex.length === 0 && tr.length > 0) issues.push("example count: translation without example");
  return ex.map((text, i) => {
    const t = TAG.exec(text);
    const translation = (tr[i] ?? "").replace(TAG, "").trim();
    // Extra translation lines (more translations than examples) stay with the last example.
    const extra = i === ex.length - 1 && tr.length > ex.length ? tr.slice(ex.length).join("\n") : "";
    const example: Example = { text: t ? text.slice(0, t.index).trim() : text, translation: extra ? `${translation}\n${extra}` : translation };
    if (t) example.tag = t[1]!;
    return example;
  });
}

const clean = (s: string | undefined) => (s ?? "").replace(/ /g, " ").replace(/\r/g, "").trim();

export interface SheetResult {
  entries: Entry[];
  issues: Issue[];
  skipped?: string;
  level?: Level;
  dialect?: DialectId;
}

/** Extract entries from one sheet. `file` is only used for provenance and fallback level/dialect detection. */
export function extractSheet(year: number, file: string, sheet: Sheet): SheetResult {
  const issues: Issue[] = [];
  const level = sheetLevel(sheet.name) ?? sheetLevel(file);
  const dialect = sheetDialect(sheet.name) ?? sheetDialect(file);
  const headerRow = sheet.rows.findIndex((r) => r.some((c) => headerField(c) === "code"));
  if (headerRow < 0 || level === undefined || dialect === undefined) {
    return { entries: [], issues, skipped: `no header/level/dialect (level=${level}, dialect=${dialect})` };
  }
  const header = sheet.rows[headerRow]!;
  const col = new Map<Field, number>();
  header.forEach((h, i) => {
    const f = headerField(h);
    if (f && !col.has(f)) col.set(f, i);
    else if (h.trim() && !f) issues.push({ where: `${file}#${sheet.name}`, kind: "unknown-header", detail: h });
  });
  if (!col.has("headword") || !col.has("pinyin")) {
    return { entries: [], issues, skipped: "missing headword/pinyin column" };
  }

  const entries: Entry[] = [];
  const get = (row: string[], f: Field) => clean(col.has(f) ? row[col.get(f)!] : "");
  for (let r = headerRow + 1; r < sheet.rows.length; r++) {
    const row = sheet.rows[r]!;
    const code = get(row, "code");
    if (!code && !get(row, "headword")) continue;
    // Placeholder rows keep codes aligned across dialects: 「此級無此單元」「此腔無此詞條」.
    if (/^此(級|腔)無此/.test(code) || /^此(級|腔)無此/.test(get(row, "headword"))) continue;
    const where = `${dialect} ${code || `row ${r + 1}`}`;
    const rowIssues: string[] = [];
    // 115 codes are「分類-流水號」within a level (not「級別-流水碼」as the 編輯說明 says).
    if (!CODE.test(code)) rowIssues.push(`bad code: ${code}`);

    let gloss = get(row, "gloss");
    let examples = get(row, "examples");
    if (col.has("glossExamples")) {
      const split = splitGlossExamples(get(row, "glossExamples"));
      gloss = split.gloss;
      examples = split.examples;
    }
    const translations = get(row, "translations");
    if (!examples && translations) {
      const inline = inlineExamples(gloss);
      if (inline.length === lines(translations).length) examples = inline.join("\n");
    }
    const headword = get(row, "headword");
    const pinyin = get(row, "pinyin");
    const parsed = parseForms(dialect, headword, pinyin);
    rowIssues.push(...parsed.issues);

    entries.push({
      year,
      dialect,
      level,
      code,
      category: get(row, "category"),
      pos: [get(row, "pos1"), get(row, "pos2")].filter(Boolean),
      forms: parsed.forms,
      gloss,
      examples: pairExamples(examples, translations, rowIssues),
      note: get(row, "note"),
      raw: { headword, pinyin },
    });
    for (const detail of rowIssues) issues.push({ where, kind: detail.split(":")[0]!, detail });
  }
  return { entries, issues, level, dialect };
}

export function levelName(level: Level): string {
  return LEVELS[level];
}
