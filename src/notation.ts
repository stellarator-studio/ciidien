/**
 * Parser for the bracket notation in 客語能力認證基本詞彙 headword and
 * romanisation columns (〈編輯說明〉九、標示體例):
 *
 *   （）       synonym: same meaning, different wording        屙糟（垃圾） / oˊ zoˊ (laˋ sabˋ)
 *   【】       四縣: 南四縣（六堆）wording and pronunciation    電球仔【鴨胲仔】
 *   【（）】   四縣: 美濃 wording inside the 南四縣 bracket      寄雨【庰雨（救雨）】
 *   【A／B】   饒平: A = 苗栗卓蘭, B = 桃園                      妹仔【妹子／妹仔】
 *   /          romanisation only: regional alternative readings  qi/cii/qidˋ gaˊ
 */
import type { DialectId, Form } from "./model.ts";

export interface ParsedForms {
  forms: Form[];
  issues: string[];
}

interface Group {
  head: string;
  synonyms: string[];
  trailing: string;
}

interface Bracketed {
  main: string;
  bracket: string | undefined;
  trailing: string;
}

const HAN_CHAR = /[\p{Script=Han}\u{E000}-\u{F8FF}\u{F0000}-\u{FFFFD}ㄤ○〇]/gu;

export function normalizeHanzi(s: string): string {
  return s.replace(/[\s 　]+/g, "").trim();
}

export function normalizePinyin(s: string): string {
  return s
    .replace(/[ 　\n\r\t]/g, " ")
    .replace(/ˆ/g, "^")
    .replace(/（/g, "(")
    .replace(/）/g, ")")
    .replace(/ *\/ */g, "/")
    // Keep whether "(" is attached to the previous syllable: 饒平 uses that for alternative readings.
    .replace(/\( +/g, "(")
    .replace(/ +\)/g, ")")
    .replace(/ *([【】、]) */g, "$1")
    .replace(/ +/g, " ")
    .trim();
}

export function hanziLength(s: string): number {
  return (s.match(HAN_CHAR) ?? []).length;
}

export function syllableCount(s: string): number {
  return s.split(/[\s、，,]+/).filter((t) => /[a-z]/i.test(t)).length;
}

function splitBracket(s: string): Bracketed {
  const open = s.indexOf("【");
  if (open < 0) return { main: s, bracket: undefined, trailing: "" };
  const close = s.indexOf("】", open);
  if (close < 0) return { main: s.slice(0, open), bracket: s.slice(open + 1), trailing: "" };
  return { main: s.slice(0, open), bracket: s.slice(open + 1, close), trailing: s.slice(close + 1) };
}

function splitGroup(s: string, open: string, close: string): Group {
  const i = s.indexOf(open);
  if (i < 0) return { head: s.trim(), synonyms: [], trailing: "" };
  const j = s.indexOf(close, i);
  const inner = j < 0 ? s.slice(i + 1) : s.slice(i + 1, j);
  return {
    head: s.slice(0, i).trim(),
    synonyms: inner.split("、").map((x) => x.trim()).filter(Boolean),
    trailing: j < 0 ? "" : s.slice(j + 1).trim(),
  };
}

const hanziGroup = (s: string) => splitGroup(s, "（", "）");
/**
 * Romanisation group. 饒平 writes a single-syllable alternative reading in
 * parentheses attached to the syllable (「shed(shid) vud」 = 食 shed or shid);
 * those are rewritten to the 「/」 notation until the remaining parenthesised
 * groups match the headword's synonym count.
 */
export function pinyinGroup(s: string, expectedSynonyms = 0): Group {
  let text = s;
  const groups = () => (text.match(/\(/g) ?? []).length;
  const attached = /([^\s(/])\(([^()\s/]+)\)/;
  while (groups() > expectedSynonyms) {
    const next = text.replace(attached, "$1/$2");
    if (next === text) break;
    text = next;
  }
  return splitGroup(text, "(", ")");
}

/** True when the romanisation has `n` syllables, allowing whole-form alternatives joined by「/」. */
export function lengthMatches(pinyin: string, n: number): boolean {
  if (syllableCount(pinyin) === n) return true;
  const parts = pinyin.split("/");
  return parts.length > 1 && parts.every((p) => syllableCount(p) === n);
}

/**
 * Split a romanisation bracket into `lengths.length` parts at "/" positions so
 * that each part's head has the expected number of syllables. "/" also marks
 * per-syllable alternative readings, so not every "/" is a part boundary.
 */
export function splitPinyinParts(s: string, lengths: number[]): string[] | undefined {
  const k = lengths.length;
  if (k <= 1) return [s];
  const slashes: number[] = [];
  for (let i = 0; i < s.length; i++) if (s[i] === "/") slashes.push(i);
  const pick: number[] = [];
  const tryFrom = (start: number): string[] | undefined => {
    if (pick.length === k - 1) {
      const bounds = [-1, ...pick, s.length];
      const parts = bounds.slice(1).map((b, i) => s.slice(bounds[i]! + 1, b).trim());
      const ok = parts.every((p, i) => lengths[i] === 0 || lengthMatches(pinyinGroup(p, 0).head, lengths[i]!));
      return ok ? parts : undefined;
    }
    for (let i = start; i < slashes.length; i++) {
      pick.push(slashes[i]!);
      const r = tryFrom(i + 1);
      if (r) return r;
      pick.pop();
    }
    return undefined;
  };
  return tryFrom(0);
}

/** Varieties named by the bracket parts of a dialect. */
function bracketVarieties(dialect: DialectId, parts: number): string[] {
  if (dialect === "sixian") return Array(parts).fill("南四縣");
  if (dialect === "raoping") return parts === 2 ? ["卓蘭", "桃園"] : Array(parts).fill("卓蘭、桃園");
  return Array(parts).fill("地方差異");
}

/** Parse the headword and romanisation cells of one entry into forms. */
export function parseForms(dialect: DialectId, headwordRaw: string, pinyinRaw: string): ParsedForms {
  const issues: string[] = [];
  const hz = splitBracket(normalizeHanzi(headwordRaw));
  const py = splitBracket(normalizePinyin(pinyinRaw));
  if (hz.trailing) issues.push(`headword: text after 】: ${hz.trailing}`);
  if (py.trailing) issues.push(`pinyin: text after 】: ${py.trailing}`);
  if (hz.bracket !== undefined && dialect !== "sixian" && dialect !== "raoping") issues.push("headword: unexpected 【】 for this dialect");

  const forms: Form[] = [];
  const addGroup = (h: Group, p: Group | undefined, variety: string | undefined, synonymVariety?: string) => {
    if (h.trailing) issues.push(`headword: text after ）: ${h.trailing}`);
    if (p?.trailing) issues.push(`pinyin: text after ): ${p.trailing}`);
    if (h.head) forms.push(withVariety({ hanzi: h.head, pinyin: p?.head ?? "" }, variety));
    if (p && p.synonyms.length !== h.synonyms.length) {
      issues.push(`synonym count differs: headword ${h.synonyms.length}, pinyin ${p.synonyms.length}`);
    }
    h.synonyms.forEach((syn, i) => {
      if (hanziLength(syn) === 0) return;
      const form: Form = { hanzi: syn, pinyin: p?.synonyms[i] ?? "" };
      if (synonymVariety) forms.push({ ...form, variety: synonymVariety });
      else forms.push(withVariety({ ...form, synonym: true }, variety));
    });
  };

  // Base variety.
  const mainH = hanziGroup(hz.main);
  const mainP = pinyinGroup(py.main, mainH.synonyms.length);
  if (!mainH.head && !hz.bracket) issues.push("headword: empty");
  addGroup(mainH, mainP, undefined);

  // Local-variety bracket. When only the romanisation has one, the wording is the same as the base form.
  if (hz.bracket !== undefined || py.bracket !== undefined) {
    const hParts = (hz.bracket ?? hz.main).split("／").map((x) => x.trim());
    let hGroups = hParts.map(hanziGroup);
    let pParts: string[] | undefined;
    if (py.bracket === undefined) {
      pParts = undefined;
    } else {
      // 饒平 with one wording but two readings (【a/b】): 卓蘭 a, 桃園 b.
      const len = hanziLength(hGroups[0]!.head);
      const two = dialect === "raoping" && hGroups.length === 1 && len > 0 ? splitPinyinParts(py.bracket, [len, len]) : undefined;
      if (two) {
        hGroups = [hGroups[0]!, hGroups[0]!];
        pParts = two;
      } else {
        pParts = splitPinyinParts(py.bracket, hGroups.map((g) => hanziLength(g.head)));
        if (!pParts) issues.push(`pinyin: cannot split 【${py.bracket}】 into ${hGroups.length} parts`);
      }
    }
    const varieties = bracketVarieties(dialect, hGroups.length);
    const pinyinOnly = hz.bracket === undefined;
    hGroups.forEach((g, i) => {
      const p = pParts?.[i] !== undefined ? pinyinGroup(pParts[i]!, g.synonyms.length) : undefined;
      if (pinyinOnly) {
        // Same wording as the base form, local pronunciation only: keep synonyms only if they were re-romanised.
        const keep = p !== undefined && p.synonyms.length === g.synonyms.length;
        addGroup({ ...g, synonyms: keep ? g.synonyms : [] }, p, varieties[i]);
        return;
      }
      // 四縣【A（B）】: B is 美濃, not a synonym. Elsewhere （） inside 【】 is a synonym within that variety.
      const synonymVariety = dialect === "sixian" ? "美濃" : undefined;
      addGroup(g, p, varieties[i], synonymVariety);
    });
  }

  for (const f of forms) {
    if (!f.pinyin) continue;
    const n = hanziLength(f.hanzi);
    const m = syllableCount(f.pinyin);
    if (!lengthMatches(f.pinyin, n) && !/[a-z]/i.test(f.hanzi)) issues.push(`syllable count: ${f.hanzi}(${n}) ≠ ${f.pinyin}(${m})`);
  }
  return { forms: dedupe(forms), issues };
}

function withVariety(f: Form, variety: string | undefined): Form {
  return variety ? { ...f, variety } : f;
}

/** Drop local-variety forms identical to an earlier form of the same kind (e.g. 【浴／浴（淋）】). */
function dedupe(forms: Form[]): Form[] {
  const seen = new Set<string>();
  return forms.filter((f) => {
    const key = `${f.variety ?? ""}\u0000${f.hanzi}\u0000${f.pinyin}\u0000${f.synonym ? 1 : 0}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Lowercase, tone marks removed, alternatives kept: for search indexing. */
export function toneless(pinyin: string): string {
  return pinyin.toLowerCase().replace(/[ˊˇˋ^+ˆ˖]/g, "").replace(/\s+/g, " ").trim();
}
