/**
 * Parser for the bracket notation in 客語能力認證基本詞彙 headword and
 * romanisation columns (〈編輯說明〉九、標示體例):
 *
 *   （）       synonym: same meaning, different wording        屙糟（垃圾） / oˊ zoˊ (laˋ sabˋ)
 *   【】       四縣: 南四縣（六堆）wording and pronunciation    電球仔【鴨胲仔】
 *   【（）】   四縣: 美濃 wording inside the 南四縣 bracket      寄雨【庰雨（救雨）】
 *   【()】     四縣 romanisation: 美濃 reading                 國 guedˋ【(giedˋ)】、滷卵 lo lonˋ【luˊ lonˋ (luˊ nonˋ)】
 *   【A／B】   饒平: A = 苗栗卓蘭, B = 桃園平鎮                   妹仔【妹子／妹仔】
 *   【A、B】   四縣: several 南四縣 wordings (115 data)          吂【毋曾、還無】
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

interface Brackets {
  main: string;
  brackets: string[];
  trailing: string;
}

/** Private-use code points (造字 of the source files), as a regex character class body. */
export const PRIVATE_USE = "\\u{E000}-\\u{F8FF}\\u{F0000}-\\u{FFFFD}\\u{100000}-\\u{10FFFD}";

const PRIVATE_USE_CHAR = new RegExp(`^[${PRIVATE_USE}]$`, "u");
/** Whether `ch` is a private-use character. */
export const isPrivateUse = (ch: string) => PRIVATE_USE_CHAR.test(ch);

const HAN_CHAR = new RegExp(`[\\p{Script=Han}${PRIVATE_USE}ㄤ○〇]`, "gu");

function normalizeHanzi(s: string): string {
  return (
    s
      .replace(/[\s 　]+/g, "")
      // Half-width and small brackets for synonyms, 「/」 between local wordings (107–110).
      .replace(/[(﹙]/g, "（")
      .replace(/[)﹚]/g, "）")
      .replace(/\//g, "／")
      .trim()
  );
}

export function normalizePinyin(s: string): string {
  return s
    // A line break between two complete readings separates whole-form alternatives (詔安「鈕子」).
    .replace(/([^\s/(【])[ \t]*\r?\n[ \t]*(?=[a-z])/gi, "$1\u0000")
    .replace(/[ 　\n\r\t]/g, " ")
    .replace(/ˆ/g, "^")
    .replace(/[（﹙]/g, "(")
    .replace(/[）﹚]/g, ")")
    .replace(/ *[/／] */g, "/")
    // A reading after an alternative's 「)」 with no space: 「kauˋ(koˋ)liˊ」 (110 饒平).
    .replace(/\)(?=[a-z])/gi, ") ")
    // Keep whether "(" is attached to the previous syllable: 饒平 uses that for alternative readings.
    .replace(/\( +/g, "(")
    .replace(/ +\)/g, ")")
    .replace(/ *([【】、]) */g, "$1")
    // A tone mark set apart from its syllable: 「hi ˋ vugˋ」.
    .replace(/([a-z]) +([ˊˇˋ^+])(?![a-z])/gi, "$1$2")
    // Tone marks end a syllable: 「samˇdun^」 is two syllables with the space missing.
    .replace(/([ˊˇˋ^+])(?=[a-z])/gi, "$1 ")
    .replace(/ +/g, " ")
    .replace(/ *\u0000 */g, " / ")
    .trim();
}

export function hanziLength(s: string): number {
  return (s.match(HAN_CHAR) ?? []).length;
}

export function syllableCount(s: string): number {
  return s.split(/[\s、，,…]+|\.{2,}/).filter((t) => /[a-z]/i.test(t)).length;
}

function splitBracket(s: string): Bracketed {
  const open = s.indexOf("【");
  if (open < 0) return { main: s, bracket: undefined, trailing: "" };
  const close = s.indexOf("】", open);
  if (close < 0) return { main: s.slice(0, open), bracket: s.slice(open + 1), trailing: "" };
  return { main: s.slice(0, open), bracket: s.slice(open + 1, close), trailing: s.slice(close + 1) };
}

/** Every 【】 group: "a【b】【c】" → main "a", brackets ["b", "c"]. */
function splitBrackets(s: string): Brackets {
  const first = splitBracket(s);
  const brackets: string[] = [];
  let rest = s.slice(first.main.length);
  while (rest.startsWith("【")) {
    const b = splitBracket(rest);
    brackets.push(b.bracket!);
    rest = b.trailing;
  }
  return { main: first.main, brackets, trailing: rest };
}

/** Index of the `close` matching the `open` at `i`, or -1. */
function matchingClose(s: string, i: number, open: string, close: string): number {
  let depth = 0;
  for (let k = i; k < s.length; k++) {
    if (s[k] === open) depth++;
    else if (s[k] === close && --depth === 0) return k;
  }
  return -1;
}

/** Top-level parenthesised groups: "a (b)(c)" → head "a", groups ["b", "c"]; text after or between groups is `trailing`. */
function parenGroups(s: string): { head: string; groups: string[]; trailing: string } {
  const groups: string[] = [];
  let trailing = "";
  let i = s.indexOf("(");
  const head = (i < 0 ? s : s.slice(0, i)).trim();
  while (i >= 0) {
    const j = matchingClose(s, i, "(", ")");
    if (j < 0) {
      groups.push(s.slice(i + 1).trim());
      break;
    }
    groups.push(s.slice(i + 1, j).trim());
    const next = s.indexOf("(", j);
    trailing += next < 0 ? s.slice(j + 1) : s.slice(j + 1, next);
    i = next;
  }
  return { head, groups, trailing: trailing.trim() };
}

function splitGroup(s: string, open: string, close: string): Group {
  const i = s.indexOf(open);
  if (i < 0) return { head: s.trim(), synonyms: [], trailing: "" };
  const j = matchingClose(s, i, open, close);
  const inner = j < 0 ? s.slice(i + 1) : s.slice(i + 1, j);
  return {
    head: s.slice(0, i).trim(),
    synonyms: inner.split("、").map((x) => x.trim()).filter(Boolean),
    trailing: j < 0 ? "" : s.slice(j + 1).trim(),
  };
}

/** Headword group. Non-hanzi content in （） is not a synonym: 「八（8）」. */
function hanziGroup(s: string): Group {
  const g = splitGroup(s, "（", "）");
  return { ...g, synonyms: g.synonyms.filter((x) => hanziLength(x) > 0) };
}
/**
 * Romanisation group. Parentheses with no matching headword synonym are
 * alternative readings and are rewritten to the 「/」 notation, until the
 * remaining groups match the headword's synonym count:
 *
 *   shed(shid) vud            single syllable, attached (饒平)   → shed/shid vud
 *   ngaiˇ denˊ (nenˊ) tai gaˊ single syllable, not attached    → ngaiˇ denˊ/nenˊ tai gaˊ
 *   vugˋ haˇ(vugˋ kaˇ)        whole form, when no synonym       → vugˋ haˇ / vugˋ kaˇ
 *   (giedˋ)                   whole form with no head           → giedˋ
 *
 * Nested parentheses inside a synonym are that synonym's alternative readings.
 * `wholeForms: false` leaves multi-syllable groups alone (only the head is wanted).
 */
export function pinyinGroup(s: string, expectedSynonyms = 0, wholeForms = true): Group {
  let text = s;
  const count = () => parenGroups(text).groups.length;
  const attached = /([^\s(/])\(([^()\s/、]+)\)/;
  const inside = /([^\s(/]) \(([^()\s/、]+)\)/;
  while (count() > expectedSynonyms) {
    let next = text.replace(attached, "$1/$2");
    if (next === text) next = text.replace(inside, "$1/$2");
    if (next === text) break;
    text = next;
  }
  // 饒平「呸血（嘔血）」puiˋ fiedˋ(euˋ fiedˋ)(puiˋ hiedˋ)(euˋ hiedˋ): a second reading of the head and of each synonym.
  const k = expectedSynonyms;
  const all = parenGroups(text);
  if (k > 0 && wholeForms && all.groups.length > k && (all.groups.length - k) % (k + 1) === 0 && !all.trailing) {
    const sets = (all.groups.length - k) / (k + 1);
    const alts = (first: string, offset: number) => [first, ...Array.from({ length: sets }, (_, m) => all.groups[k + m * (k + 1) + offset]!)].join(" / ");
    return { head: alts(all.head, 0), synonyms: all.groups.slice(0, k).map((s, i) => alts(s, i + 1)), trailing: "" };
  }
  if (expectedSynonyms === 0 && wholeForms) {
    const g = parenGroups(text);
    if (g.groups.length && !g.trailing && g.groups.every((x) => x && !x.includes("、"))) {
      text = [g.head, ...g.groups.map((x) => pinyinGroup(x, 0).head)].filter(Boolean).join(" / ");
    }
  }
  const g = splitGroup(text, "(", ")");
  return { ...g, synonyms: g.synonyms.map((x) => (x.includes("(") ? pinyinGroup(x, 0).head : x)) };
}

/**
 * True when the romanisation has `n` syllables, allowing whole-form alternatives
 * joined by「 / 」(ours) or「/」(as published).
 */
function lengthMatches(pinyin: string, n: number): boolean {
  if (pinyin.includes(" / ")) return pinyin.split(" / ").every((p) => lengthMatches(p, n));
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
      const ok = parts.every((p, i) => lengths[i] === 0 || lengthMatches(pinyinGroup(p, 0, false).head, lengths[i]!));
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

/** Split at `sep` outside （）/ (): 「庰人尋、揞目庰窟」, but not 「庰雨（救雨、落雨）」. */
function splitTopLevel(s: string, sep: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if (ch === "（" || ch === "(") depth++;
    else if (ch === "）" || ch === ")") depth = Math.max(0, depth - 1);
    if (ch === sep && depth === 0) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

/** Varieties named by the bracket parts of a dialect. */
function bracketVarieties(dialect: DialectId, parts: number): string[] {
  if (dialect === "sixian") return Array(parts).fill("南四縣");
  if (dialect === "raoping") return parts === 2 ? ["卓蘭", "平鎮"] : Array(parts).fill("卓蘭、平鎮");
  return Array(parts).fill("地方差異");
}

/** Parse the headword and romanisation cells of one entry into forms. */
export interface ParseOptions {
  /** Words read as a contraction (合音), with fewer syllables than hanzi: 「幾下」 gia. */
  contractions?: ReadonlySet<string>;
}

export function parseForms(dialect: DialectId, headwordRaw: string, pinyinRaw: string, opts: ParseOptions = {}): ParsedForms {
  const issues: string[] = [];
  const hz = splitBracket(expandTilde(normalizeHanzi(headwordRaw), ""));
  const pys = splitBrackets(expandTilde(normalizePinyin(pinyinRaw), " "));
  const py: Bracketed = { main: pys.main, bracket: pys.brackets[0], trailing: pys.trailing };
  if (hz.trailing) issues.push(`headword: text after 】: ${hz.trailing}`);
  if (py.trailing) issues.push(`pinyin: text after 】: ${py.trailing}`);
  if (pys.brackets.length > 1 && dialect !== "sixian") issues.push(`pinyin: ${pys.brackets.length} 【】 groups`);
  if (hz.bracket !== undefined && dialect !== "sixian" && dialect !== "raoping") issues.push("headword: unexpected 【】 for this dialect");

  const forms: Form[] = [];
  const addGroup = (h: Group, p: Group | undefined, variety: string | undefined, synonymVariety?: string) => {
    if (h.trailing) issues.push(`headword: text after ）: ${h.trailing}`);
    if (p?.trailing) issues.push(`pinyin: text after ): ${p.trailing}`);
    if (h.head) forms.push(withVariety({ hanzi: h.head, pinyin: p?.head ?? "" }, variety));
    // Synonyms with no reading of their own are variant characters read like the head (異寫): 「乳（奶）」 nen.
    const sameReading = p !== undefined && p.synonyms.length === 0 && h.synonyms.every((x) => hanziLength(x) === hanziLength(h.head));
    const variant = sameReading && h.synonyms.length > 0 && !!h.head && !!p.head;
    if (p && p.synonyms.length !== h.synonyms.length && !sameReading) {
      issues.push(`synonym count differs: headword ${h.synonyms.length}, pinyin ${p.synonyms.length}`);
    }
    h.synonyms.forEach((syn, i) => {
      const synPinyin = sameReading ? p.head : (p?.synonyms[i] ?? "");
      const form: Form = patternPart(h.head, p?.head ?? "", syn, synPinyin) ?? { hanzi: syn, pinyin: synPinyin };
      if (synonymVariety) forms.push({ ...form, variety: synonymVariety });
      else forms.push(withVariety({ ...form, synonym: true, ...(variant ? { variantOf: h.head } : {}) }, variety));
    });
  };

  // Base variety.
  const mainH = hanziGroup(hz.main);
  const mainP = pinyinGroup(py.main, mainH.synonyms.length);
  if (!mainH.head && !hz.bracket) issues.push("headword: empty");
  addGroup(mainH, mainP, undefined);

  // 四縣 with no 南四縣 wording, or one 【】 per form: match each reading to the form it reads.
  // 四縣 except 【A、B】 (several 南四縣 wordings): match each reading to the form it reads.
  const southList = dialect === "sixian" && hz.bracket !== undefined && splitTopLevel(hz.bracket, "、").length > 1;
  if (dialect === "sixian" && !southList && (hz.bracket !== undefined || pys.brackets.length > 0)) {
    addSouthernForms(mainH, mainP, hz.bracket, pys.brackets, forms, issues);
  } else if (hz.bracket !== undefined || py.bracket !== undefined) {
    // Local-variety bracket. When only the romanisation has one, the wording is the same as the base form.
    // 四縣【A、B】: several 南四縣 wordings, read in the same order.
    const hParts = southList ? splitTopLevel(hz.bracket!, "、") : (hz.bracket ?? hz.main).split("／").map((x) => x.trim());
    let hGroups = hParts.map(hanziGroup);
    let pParts: string[] | undefined;
    if (py.bracket === undefined) {
      pParts = undefined;
    } else if (southList) {
      pParts = splitTopLevel(py.bracket, "、");
      if (pParts.length !== hParts.length) {
        issues.push(`pinyin: 【${py.bracket}】 has ${pParts.length} readings for ${hParts.length} 南四縣 wordings`);
        pParts = undefined;
      }
    } else {
      // 饒平 with one wording but two readings (【a/b】): 卓蘭 a, 平鎮 b.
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
      const part = pParts?.[i];
      let p = part !== undefined ? pinyinGroup(part, g.synonyms.length) : undefined;
      if (p && pinyinOnly && part!.startsWith("(") && p.synonyms.length === 0) p = { ...p, head: alsoRead(mainP.head, p.head) };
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
    if (opts.contractions?.has(f.hanzi)) {
      f.pinyin = contractionAlternatives(f.pinyin);
      continue;
    }
    const n = hanziLength(f.hanzi);
    const m = syllableCount(f.pinyin);
    if (!lengthMatches(f.pinyin, n) && !/[a-z]/i.test(f.hanzi)) issues.push(`syllable count: ${f.hanzi}(${n}) ≠ ${f.pinyin}(${m})`);
  }
  return { forms: dedupe(forms), issues };
}

/**
 * A contraction given as another reading (大埔 無愛 moˇ oiˋ/moiˊ) reads the whole word, not its last
 * syllable (愛 moiˊ): its "/" becomes " / ", which always separates whole forms.
 */
function contractionAlternatives(pinyin: string): string {
  return pinyin
    .split(" / ")
    .map((form) => {
      const parts = form.split("/").map((p) => p.trim());
      return parts.length > 1 && new Set(parts.map(syllableCount)).size > 1 ? parts.join(" / ") : form;
    })
    .join(" / ");
}

/** 「～」 in a synonym stands for the headword (107, 108): 短命(～子) donˊ miang+ (～ziiˊ) → 短命子 donˊ miang+ ziiˊ. */
function expandTilde(s: string, sep: string): string {
  const head = /^[^（(【]+/.exec(s)?.[0].trim() ?? "";
  return s.replace(/([（(、])\s*[～~]\s*/g, (_, before: string) => before + head + sep);
}

/**
 * A synonym of a pattern (「…」 in the headword) that has no 「…」 of its own stands for the pattern's
 * last part: 「毋單淨…又過（還）」 is 毋單淨…還, 「…項（町）」 is …町. The reading likewise.
 */
function patternPart(head: string, headPinyin: string, syn: string, synPinyin: string): Form | undefined {
  const at = head.lastIndexOf("…");
  if (at < 0 || syn.includes("…")) return undefined;
  const m = /^(.*(?:\.{2,}|…)\s*)/.exec(headPinyin);
  return { hanzi: head.slice(0, at + 1) + syn, pinyin: m && synPinyin ? m[1] + synPinyin : synPinyin };
}

/** 【(x)】 with the same wording: the local variety also reads it x. */
function alsoRead(base: string, alt: string): string {
  if (!base || !alt) return alt || base;
  // Already among the base reading's alternatives: 「lanˊ/nanˊ【(nanˊ)】」.
  return base.split("/").map((x) => x.trim()).includes(alt) ? base : `${base} / ${alt}`;
}

/**
 * 四縣 南四縣 (六堆) and 美濃 forms. 【】 holds the 南四縣 wording and readings; anything in （）/ ()
 * inside it is 美濃: in the headword a 美濃 wording, in the romanisation a 美濃 reading. Besides the
 * 〈編輯說明〉 notation, 115 has:
 *
 *   磅血壓（量血壓）     … 【bongˇ hiadˋ abˋ】【liongˇ hiadˋ abˋ】   one 【】 per form
 *   間肚（間肚項、間項） … 【gianˊ duˋ】【gianˊ duˋ hong、gianˊ hong】  several in one 【】, split by 、
 *   浴堂（洗身間）       … 【seˋ siinˊ gianˊ】                       only the synonym has a 南四縣 reading
 *   雞卵糕（卵糕）       … 【(gieˊ nonˋ gauˊ)】                      美濃 reading only
 *   滷卵                 … 【luˊ lonˋ (luˊ nonˋ)】                   南四縣 reading, then the 美濃 one
 *   𠊎等                 … 【ngaiˇ denˊ (nenˊ)】                     … or only its differing syllable
 *   魚脯仔【細魚乾仔】   … 【ngˇ puˋ eˋ】【se ngˇ gonˊ eˋ】          the last 【】 reads the 南四縣 wording
 *   長間（長透）【（登常、經常）】 … 【congˇ gianˊ】【(denˊ songˇ、ginˊ songˇ)】  … or only its 美濃 synonyms
 *   裌仔【（掛裌仔）】   … 【gabˋ eˋ (gua gabˋ eˋ)】                 no 南四縣 wording: the reading is the base form's
 *   康健（健康）         … 【kongˊ kian (kian kongˊ)】               107–112: not 美濃, but the synonyms' 南四縣 readings
 *
 * Each reading of the base forms goes to the form with the same syllable count whose northern
 * reading is closest; forms without one are read as in the north.
 */
function addSouthernForms(main: Group, mainP: Group, hzBracket: string | undefined, brackets: string[], forms: Form[], issues: string[]): void {
  const base = [main.head, ...main.synonyms];
  const baseP = [mainP.head, ...main.synonyms.map((_, i) => mainP.synonyms[i] ?? "")];
  let rest = brackets;
  const ownSouth: Form[] = [];
  const ownMeinong: Form[] = [];
  /** Readings of base forms: 南四縣, 美濃, or both. */
  const readings: { south?: string; meinong?: string }[] = [];
  if (hzBracket !== undefined) {
    const south = hanziGroup(hzBracket);
    const lastRaw = rest.at(-1) ?? "";
    rest = rest.slice(0, -1);
    if (south.synonyms.length) {
      const last = pinyinGroup(lastRaw, south.synonyms.length);
      if (south.head) ownSouth.push({ hanzi: south.head, pinyin: last.head, variety: "南四縣" });
      else if (last.head) readings.push({ south: last.head });
      if (lastRaw && last.synonyms.length !== south.synonyms.length) issues.push(`synonym count differs: 美濃 ${south.synonyms.length}, pinyin ${last.synonyms.length}`);
      south.synonyms.forEach((syn, i) => ownMeinong.push({ hanzi: syn, pinyin: last.synonyms[i] ?? "", variety: "美濃" }));
    } else {
      const r = southMeinong(lastRaw, issues);
      if (south.head) {
        ownSouth.push({ hanzi: south.head, pinyin: r.south ?? "", variety: "南四縣" });
        if (r.meinong) ownMeinong.push({ hanzi: south.head, pinyin: r.meinong, variety: "美濃" });
      } else if (r.south || r.meinong) readings.push(r);
    }
  }

  const perForm = hzBracket === undefined && rest.length === 1 ? synonymReadings(rest[0]!, main.synonyms, baseP) : undefined;
  if (perForm) rest = perForm;
  for (const b of rest) {
    const items = /、(?![^()]*\))/.test(b) ? b.split("、").map((x) => x.trim()) : [b];
    for (const item of items) readings.push(southMeinong(item, issues));
  }
  const south = new Map<number, string>();
  const meinong = new Map<number, string>();
  for (const r of readings) {
    const pinyin = (r.south ?? r.meinong)!;
    const taken = r.south ? south : meinong;
    const free = base.map((_, i) => i).filter((i) => !taken.has(i));
    const fits = free.filter((i) => lengthMatches(pinyin, hanziLength(base[i]!)));
    const pool = fits.length ? fits : free;
    if (!pool.length) {
      issues.push(`pinyin: ${r.south ? "南四縣" : "美濃"} reading ${pinyin} has no form left`);
      continue;
    }
    const best = pool.reduce((a, i) => (editDistance(pinyin, baseP[i]!) < editDistance(pinyin, baseP[a]!) ? i : a));
    if (r.south) south.set(best, r.south);
    if (r.meinong) meinong.set(best, r.meinong);
  }
  const baseForms = (m: Map<number, string>, variety: string) =>
    [...m].sort((a, b) => a[0] - b[0]).map(([i, pinyin]): Form => (i === 0 ? { hanzi: base[i]!, pinyin, variety } : { hanzi: base[i]!, pinyin, variety, synonym: true }));
  forms.push(...baseForms(south, "南四縣"), ...ownSouth, ...baseForms(meinong, "美濃"), ...ownMeinong);
}

/**
 * 【a (b、c)】 of a form with two synonyms, where b and c read the synonyms: as many as there are
 * synonyms, each as long as its synonym and closer to its northern reading (baseP[1…]) than to the
 * headword's (baseP[0]). Returns one reading per form, or undefined when the parentheses are 美濃's.
 */
function synonymReadings(bracket: string, synonyms: string[], baseP: string[]): string[] | undefined {
  const g = splitGroup(bracket, "(", ")");
  if (!synonyms.length || !g.head || g.trailing || g.synonyms.length !== synonyms.length) return undefined;
  const reads = g.synonyms.every(
    (p, i) => lengthMatches(p, hanziLength(synonyms[i]!)) && editDistance(p, baseP[i + 1]!) < editDistance(p, baseP[0]!),
  );
  return reads ? [g.head, ...g.synonyms] : undefined;
}

/**
 * One 四縣 【】 reading: the 南四縣 reading and the 美濃 one in parentheses, either the whole form
 * (「luˊ lonˋ (luˊ nonˋ)」, 「(gieˊ nonˋ gauˊ)」) or the one syllable that differs, after it
 * (「ngaiˇ denˊ (nenˊ) tai gaˊ」 → 美濃 ngaiˇ nenˊ tai gaˊ).
 */
function southMeinong(s: string, issues: string[] = []): { south?: string; meinong?: string } {
  const text = s.trim();
  const open = text.indexOf("(");
  if (open < 0) return text ? { south: text } : {};
  const close = matchingClose(text, open, "(", ")");
  const inner = (close < 0 ? text.slice(open + 1) : text.slice(open + 1, close)).trim();
  const before = text.slice(0, open).trim();
  const after = close < 0 ? "" : text.slice(close + 1).trim();
  if (after.includes("(")) issues.push(`pinyin: several 美濃 readings in 【${s}】`);
  if (!before && !after) return { meinong: inner };
  const n = syllableCount(inner);
  if (n === 1) {
    // Only the syllable itself: 「...denˊ(nenˊ)」 keeps its 「...」.
    const join = (x: string) => [x, after].filter(Boolean).join(" ");
    return { south: join(before), meinong: join(before.replace(/[a-z]+[ˊˇˋ^+]*$/i, inner)) };
  }
  if (!after) return { south: before, meinong: inner };
  issues.push(`pinyin: cannot place the 美濃 reading in 【${s}】`);
  return { south: [before, after].filter(Boolean).join(" ") };
}

function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length]!;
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

/**
 * The readings a romanisation allows, tones kept, each once. " / " always separates whole forms
 * ("nai eˋ / lai eˊ"). Within a form, "/" separates whole forms when its parts all have the same
 * number of syllables: `length` (the hanzi count) when given, else more than one ("lo^ sid/lo^ siid");
 * otherwise it gives per-syllable alternatives ("zuiˇ/zuiˊ muiˋ" → "zuiˇ muiˋ", "zuiˊ muiˋ"), at
 * most `limit` per form.
 */
export function pinyinAlternatives(pinyin: string, length?: number, limit = Infinity): string[] {
  const syllables = (s: string) => s.trim().split(/\s+/).filter(Boolean);
  if (!pinyin.includes("/")) return [syllables(pinyin).join(" ")]; // most of them
  const out = pinyin.split(" / ").flatMap((form) => {
    const whole = form.split("/").map(syllables);
    const n = whole[0]!.length;
    if (whole.length > 1 && whole.every((w) => w.length === n) && (length === undefined ? n > 1 : n === length)) return whole.map((w) => w.join(" "));
    let rs = [""];
    for (const s of syllables(form)) {
      const alts = s.split("/").filter(Boolean);
      rs = rs.flatMap((pre) => alts.map((a) => (pre ? `${pre} ${a}` : a))).slice(0, limit);
    }
    return rs;
  });
  return [...new Set(out)];
}

/** Lowercase, tone marks removed, alternatives kept: for search indexing. */
export function toneless(pinyin: string): string {
  const s = pinyin.toLowerCase().replace(/[ˊˇˋ^+ˆ˖]+/g, "");
  // Only what is typed has other spaces than one between syllables.
  return /^\s|\s$|\s\s|[^\S ]/.test(s) ? s.replace(/\s+/g, " ").trim() : s;
}
