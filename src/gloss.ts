/**
 * A gloss apart from the examples and the other wordings quoted in it: 「捶擊。例如「捉來搒」即為抓來痛毆。」 →
 * 捶擊。 and 捉來搒 (抓來痛毆); 「懷疑，亦可說「狐疑」」 → 懷疑 and 狐疑. They are each dialect's own, so glosses
 * that mean the same differ by them. data/ keeps the gloss as published; this is for showing the word.
 */
import { hanziLength } from "./notation.ts";

export interface GlossParts {
  /** the gloss without the examples and other wordings (which glossMentions gives) */
  meaning: string;
  /** [text, what the gloss says it means ("" = nothing)] */
  examples: [string, string][];
}

/** Right after a stop, not 「又如」「另例如」「同義詞如」「猶如」: those name other words. */
const START = /(^|[。，；])\s*(?:例如|例|如)\s*(?=「)/g;
const QUOTE = /^「([^「」]+)」/;
/** 「走過頭」表示跑過頭, 「手尾錢」，意為臨終前身上所遺留的錢: up to the next quote or the end of the sentence. */
const SAYS = /^(?:，?意為|，指|則為|意即為|意即|即謂|即為|即指|即|表示|表|指)([^「」。；]+?)(?:之意)?(?=[、，]「|[。；]|$)/;
/** To the next quote; a new sentence only where it says what the quote means (。「好嘴碼」即嘴很甜). */
const NEXT = /^(?:[、，](?:或說)?(?=「)|。(?=「[^「」]+」(?:即|表|指)))/;
/** Glosses whose quotes say what the word is for: the pattern it makes, the only words it is in. */
const NEEDS_QUOTES = /句式|限定性字目/;

/** Whether `text` uses the wording, together or apart (敨水: 敨兜冷水), and is not only it. */
function uses(text: string, wording: string): boolean {
  const hanzi = [...wording].filter((c) => /\p{Script=Han}/u.test(c));
  if (!hanzi.length || text === wording) return false;
  let at = 0;
  for (const c of hanzi) {
    const i = text.indexOf(c, at);
    if (i < 0) return false;
    at = i + c.length;
  }
  return true;
}

/** The quotes at the start of `s`, and how long they are with what is said of them; undefined when something else follows. */
function quotesAt(s: string): { examples: [string, string][]; length: number } | undefined {
  const examples: [string, string][] = [];
  let at = 0;
  for (;;) {
    const q = QUOTE.exec(s.slice(at));
    if (!q) return undefined;
    at += q[0].length;
    const says = SAYS.exec(s.slice(at));
    if (says) at += says[0].length;
    examples.push([q[1]!.trim(), says?.[1] ?? ""]);
    const next = NEXT.exec(s.slice(at));
    if (!next) break;
    at += next[0].length;
  }
  if (at < s.length && !/^[。，；]/.test(s.slice(at))) return undefined;
  // Said of all of them at the end: 「攎褲腳」、「攎褲頭」即提褲腳、提褲頭.
  const last = examples.at(-1)![1].split("、");
  if (examples.length > 1 && last.length === examples.length && examples.slice(0, -1).every(([, t]) => !t)) examples.forEach((x, i) => (x[1] = last[i]!));
  return { examples, length: at };
}

/**
 * Gloss phrases that introduce another wording with the same meaning. Excluded on
 * purpose: 又如「詐睡」為裝睡 (other words), 又「頓空仔」即鑿洞 / 亦可用「㸐人」表示…
 * (other meanings), 亦有說「春天面時時變」 (variant of a quoted saying), 亦叫「一掖」 (a usage).
 */
const SAME_MEANING = /(?:亦可說|也可以說|也可說|亦可作|亦可做|也可做|又寫作|也寫做|也叫做|也可稱為|又稱為|也稱|又作|亦作|也有說|也有人用|亦有|另言|[同近]義詞[如為有]|另(?=「[^「」]+」亦同義))\s*「/g;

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

/**
 * A part of the gloss naming other wordings, from the stop before it: [stop, what is said before them, after them]
 * (「；形容梯田亦可說「高低碫」、「高低巖」」, 「。亦可說「甘甘」，強調甘的滋味」). 反義詞 after them are the headword's.
 */
const MENTION = new RegExp(
  `([。，；！？])\\s*(?:因而)?([^「」。，；！？]*?)${SAME_MEANING.source}[^「」]+」(?:\\s*[、或]\\s*「[^「」]+」)*(?:一說|來稱呼|，?意[思義]相同|亦同義)?(?:，(?!反義詞)([^「」。；]+))?(?=[。；]|，反義詞|$)`,
  "g",
);

/** What is before something taken out, up to what ended it: the stop there, or at the end of the gloss a full stop it had before. */
const closed = (stop: string, atEnd: boolean) => (/[！？]/.test(stop) || (atEnd && stop === "。") ? stop : "");

/**
 * The gloss without the other wordings it names (glossMentions) and what it says of them (saidOf); one that names
 * the headword `head` is another sense of it: 硬頸, 不畏強勢的人也稱「硬頸」.
 */
const withoutMentions = (gloss: string, head = "") =>
  gloss
    .replace(MENTION, (part: string, stop: string, _before: string, _after: string | undefined, at: number) =>
      glossMentions(part).includes(head) ? part : closed(stop, at + part.length >= gloss.length),
    )
    .replace(/(?<=[！？])。/g, "");

/** What the gloss says of `hanzi`, another wording it names, besides that: 強調甘的滋味 of 甘甘, 形容梯田 of 高低碫; "" = nothing. */
function saidOf(gloss: string, hanzi: string): string {
  for (const [part, , before, after] of gloss.matchAll(MENTION)) {
    const said = [before, after?.replace(/^即/, "")].filter(Boolean).join("，");
    if (said && glossMentions(part).includes(hanzi)) return said;
  }
  return "";
}

/** The gloss of `hanzi`, a wording named in the gloss of headword `head`, where more is said of it: 「來自「甘」詞條，強調甘的滋味。」; "" = it means the same. */
export function mentionGloss(gloss: string, head: string, hanzi: string): string {
  const said = head === hanzi ? "" : saidOf(gloss, hanzi);
  return said && `來自「${head}」詞條，${said}。`;
}

/** The gloss of an entry with the wordings `wordings` (hanzi), its examples and other wordings apart. */
export function splitGloss(gloss: string, wordings: string[]): GlossParts {
  const { meaning, examples } = splitExamples(gloss, wordings);
  return { meaning: withoutMentions(meaning, wordings[0]), examples };
}

function splitExamples(gloss: string, wordings: string[]): GlossParts {
  const examples: [string, string][] = [];
  if (!/[如例]/.test(gloss) || NEEDS_QUOTES.test(gloss)) return { meaning: gloss, examples };
  let meaning = "";
  let at = 0;
  for (const m of gloss.matchAll(START)) {
    if (m.index < at || !gloss.slice(0, m.index).trim()) continue; // nothing but examples: they are the gloss
    const from = m.index + m[0].length;
    const found = quotesAt(gloss.slice(from));
    if (!found?.examples.some(([t]) => wordings.some((w) => uses(t, w)))) continue;
    examples.push(...found.examples);
    meaning += gloss.slice(at, m.index);
    // What ended the examples ends what is before them.
    at = from + found.length;
    if (at >= gloss.length) meaning += "。";
  }
  return { meaning: meaning + gloss.slice(at), examples };
}

const bare = (text: string) => text.replace(/[。！？]$/, "");

/** The examples of the gloss that are not among the entry's own (`texts`): some lists give them there too, translated. */
export const newExamples = (parts: GlossParts, texts: string[]) => {
  const known = new Set(texts.map(bare));
  return parts.examples.filter(([t]) => !known.has(bare(t)));
};
