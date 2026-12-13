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
  /** what the gloss says besides, in its order: of other wordings (「赴毋著」即為來不及、趕不上之意。), and asides */
  notes: GlossNote[];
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
 * 同「…」 counts only starting a sentence or clause (。同「攞攞合合」), not in 不同於「挲草」.
 */
const SAME_MEANING = /(?:亦可說|也可以說|也可說|亦可作|亦可做|也可做|又寫作|也寫做|也叫做|也可稱為|又稱為|也稱|又作|亦作|也有說|也有人用|亦有|另言|[同近]義詞[如為有]|另(?=「[^「」]+」亦同義)|義同|(?<=[。；，]\s*)同|基本上和)\s*「/g;

/**
 * Quoted after 同 but Mandarin, not a wording of the headword: 同「殺雞取卵」 (放火燒屋攔老鼠).
 */
const NOT_WORDINGS = new Set(["殺雞取卵"]);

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
      if (NOT_WORDINGS.has(q[1]!)) continue;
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
  `([。，；！？])\\s*(?:因而)?([^「」。，；！？]*?)${SAME_MEANING.source}[^「」]+」(?:\\s*[、或]\\s*「[^「」]+」)*(?:一說|來稱呼|，?意[思義]相同|亦同義|(?:和[^「」。，；！？]*)?是相同意思)?(?:，(?!反義詞)([^「」。；]+))?(?=[。；]|，反義詞|$)`,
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
      glossMentions(part).includes(head) || !glossMentions(part).length ? part : closed(stop, at + part.length >= gloss.length),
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

/** The gloss of an entry with the wordings `wordings` (hanzi), its examples, other wordings and notes apart. */
export function splitGloss(gloss: string, wordings: string[]): GlossParts {
  // 「兩槓屋」之讀音 (gloss-overrides.tsv) says which reading this is, and 「1材」 is the word with a number (俗稱「1材」):
  // part of the meaning, no note.
  const kept = gloss.replace(/「([^「」]+)」(?=之讀音)|「(\d+)([^「」]+)」/g, (all, reading?: string, n?: string, w?: string) =>
    reading !== undefined ? `\uE000${reading}\uE001` : wordings.includes(w!) ? `\uE000${n}${w}\uE001` : all,
  );
  const back = (s: string) => s.replace(/\uE000/g, "「").replace(/\uE001/g, "」");
  const { meaning, examples } = splitExamples(kept, wordings);
  const tagged = splitTags(meaning);
  const parts = splitNotes(withoutMentions(tagged.meaning, wordings[0]), wordings);
  return { meaning: back(parts.meaning), notes: [...tagged.notes, ...parts.notes].map((n) => ({ ...n, text: back(n.text) })), examples };
}

/** Labels in （） of what kind a wording is, and what they are said as: （歇） is 歇後語, （諺） 諺語. */
const TAGS: Record<string, string> = {
  歇: "歇後語",
  歇後語: "歇後語",
  諺: "諺語",
  閩南語借詞: "閩南語借詞",
  日語借音: "日語借音",
  日語借詞: "日語借詞",
  罵人語: "罵人語",
  嘲笑語: "嘲笑語",
  俚俗的說法: "俚俗的說法",
};
const TAG = new RegExp(`（(${Object.keys(TAGS).join("|")})）`, "g");

/**
 * The labels in a gloss (吝嗇；笨拙；低劣。（閩南語借詞）, 喻做事反其道而行。（歇）) taken out as asides, each as said
 * in full (歇後語); a label ending a sentence with more after it takes that along (假有心（歇）。比喻一個人虛情假意。…).
 */
function splitTags(gloss: string): { meaning: string; notes: GlossNote[] } {
  const notes: GlossNote[] = [];
  let meaning = gloss;
  const m = [...gloss.matchAll(TAG)][0];
  if (!m) return { meaning, notes };
  const at = m.index;
  const after = gloss.slice(at + m[0].length);
  notes.push({ text: TAGS[m[1]!]!, related: [] });
  const rest = after.match(/^[。；]\s*(.+)$/s);
  if (rest) {
    meaning = gloss.slice(0, at) + after[0];
    notes.push({ text: rest[1]!.trim(), related: [] });
  } else meaning = gloss.slice(0, at) + after;
  // Another label (none so far): taken out the same way.
  const more = splitTags(meaning);
  return { meaning: more.meaning.trim(), notes: [...notes, ...more.notes] };
}

/** A clause that starts a note: it opens with a quote or a word that brings in another wording (反義詞, 源自, 相近者 …). */
const NOTE_OPENS =
  /^(?:「|(?:另言|另有|另例如|另外，?|另|又如|又)\s*「|(?:而|另外|另言|另有|另|又|因而|故)?\s*(?:相反詞|反義詞|反義|相反|反之|相近者|相近的|相關句[式型]|相同說法|此句式|源自|俗語說|俗諺|客家諺語|比「))/;
/** …or names another wording for something: 祖母與孫子兩人則為「兩子阿婆」, 指女性則用「癲嫲」, 牧童即稱「掌牛哥仔」. */
const NOTE_NAMES = /(?:則|即|可|皆)[^「」，]{0,4}?(?:為|是|用|稱為?|稱之|謂|說|表示?|代表|叫做?)\s*「|謂「|稱之「/;

/** The sentences of `s` (each with its 。；！？) and their clauses (each with its ，), not split within 「」 or （）. */
function sentencesOf(s: string): string[][] {
  const out: string[][] = [[]];
  let clause = "";
  let depth = 0;
  for (const c of s) {
    clause += c;
    if (c === "「" || c === "（") depth++;
    else if ((c === "」" || c === "）") && depth) depth--;
    else if (!depth && /[，。；！？]/.test(c)) {
      out.at(-1)!.push(clause);
      clause = "";
      if (c !== "，") out.push([]);
    }
  }
  if (clause) out.at(-1)!.push(clause);
  return out.filter((x) => x.length);
}

/** A clause remarking on what is before it, which an aside starts at: 相當於華語的「才」, 引申為「嚴重」的用法, 例如「…」. */
const ASIDE_OPENS = /^(?:相當於|猶如|猶言|猶|引申為|例如|如|即|好比|類似|常用於|多用於|一般用於)/;

/** A quote naming 華語, not a wording: 猶如華語中的「好幾…」, 表「那一帶」之意. */
const MANDARIN_QUOTE = /華語[^「」]{0,4}$/;
/** What, between two quotes, makes the second say what the first means: 「下想」則為「下截」, 「屎出」則代表有「便意」. */
const SAYS_BETWEEN = /^\s*(?:則|即|也|就)?\s*(?:為|是|指|表示?|代表有?|代表|諧音|意即|就是指?)\s*$/;
/** Before a saying, not a word: 源自「…」, 俗諺：「…」. */
const SAYING_BEFORE = /(?:源自|取自|俗諺|俗語|諺語|之說)[^「」]{0,6}$/;

/**
 * The wordings a note names, the dialect's own words (「下想」則為「下截」 → 下想; 祖母與孫子兩人則為「兩子阿婆」 → 兩子阿婆):
 * not what a quote after one says it means (下截), 華語, sayings, patterns (「動詞＋毋得」), readings, nor the entry's own
 * `wordings`. Alternatives in （） are each a wording (插事嫲（葉煠嫲））.
 */
export function relatedOf(note: string, wordings: string[]): string[] {
  const out: string[] = [];
  let prevEnd = -1;
  let prevClause = -1;
  for (const m of note.matchAll(/「([^「」]+)」/g)) {
    const q = m[1]!.trim();
    const before = note.slice(0, m.index);
    const clause = before.search(/[，。；][^，。；]*$/) + 1;
    const after = note.slice(m.index + m[0].length);
    const meansPrev = prevEnd >= 0 && prevClause === clause && SAYS_BETWEEN.test(note.slice(prevEnd, m.index));
    prevEnd = m.index + m[0].length;
    prevClause = clause;
    if (meansPrev || MANDARIN_QUOTE.test(before) || /^(?:之意|會說)/.test(after) || SAYING_BEFORE.test(before)) continue;
    if (/[，；：、＋0-9a-zA-Z]/.test(q)) continue;
    // A part of the entry's own wording the note opens with is what it explains (「滮」指… of 滮尿, 此處的「龍」), not a word.
    const explains = /^\s*(?:此處的)?$/.test(before);
    for (const w of quoteWordings(q))
      if (hanziLength(w) > 0 && !wordings.includes(w) && !(explains && wordings.some((x) => x.includes(w))) && !out.includes(w)) out.push(w);
  }
  return out;
}

/**
 * The wordings of a quote with alternatives in （）: at its end, each as long as the wording or one shorter is a wording of
 * its own (內底褲（內褲） → 內底褲, 內褲; 該搭仔（該搭／該搭仔）); else for as many characters before it (expandAlternatives).
 */
function quoteWordings(q: string): string[] {
  const end = /^([^（）]+)（([^（）]+)）$/.exec(q);
  if (!end) return expandAlternatives(q);
  const base = end[1]!;
  const alts = end[2]!.split("／");
  if (!alts.every((a) => [...a].length >= [...base].length - 1)) return expandAlternatives(q);
  return [...new Set([base, ...alts])];
}

/** A note of a gloss: its text, and the wordings it names as words of their own (relatedOf; none for an aside). */
export interface GlossNote {
  text: string;
  related: string[];
}

/**
 * The meaning apart from notes, so the dialects' meanings are one where they quote their own wordings. Two kinds:
 * - notes on other wordings: 「趕上，「赴毋著」即為來不及、趕不上之意」 → 趕上 and 「赴毋著」即為來不及、趕不上之意。 (詔安 writes
 *   「無赴著」 there). In a sentence, from a clause that brings in another wording (NOTE_OPENS, NOTE_NAMES; with a bare 反之，
 *   before it) to the sentence's end; a sentence after the first that quotes one is a note as a whole unless such a clause comes
 *   later in it (能；可以，「做毋得」… keeps 可以). The wordings they name are words (relatedOf).
 * - asides: what else quotes something, in the first sentence from its clause on, after it the whole sentence: the entry's own
 *   wordings (也稱「硬頸」), 華語 (相當於華語的「才」), examples of other words, and all but the first sentence of a gloss opening
 *   with a quote (材「coi」…「caiˇ」…). They name no words. The first sentence stays when nothing would be left (「空」指洞穴，…).
 */
function splitNotes(meaning: string, wordings: string[]): { meaning: string; notes: GlossNote[] } {
  const none = { meaning, notes: [] };
  const others = (text: string) =>
    !/華語/.test(text) && [...text.matchAll(/「([^「」]+)」/g)].some(([, q]) => !wordings.includes(q!.replace(/（[^（）]*）/g, "")));
  /** the gloss in order: [text, null = meaning | true = note on other wordings | false = aside] */
  const parts: [string, boolean | null][] = [];
  const stopOf = (sentence: string) => (/[。；！？]$/.test(sentence) ? sentence.at(-1)! : "");
  // Notes on other wordings; none in a gloss opening with a quote, which is one about its quotes.
  const aboutQuotes = meaning.trim().startsWith("「");
  sentencesOf(meaning).forEach((clauses, i) => {
    const sentence = clauses.join("");
    let at = aboutQuotes ? -1 : clauses.findIndex((c, k) => k > 0 && others(c) && (NOTE_OPENS.test(c.trim()) || NOTE_NAMES.test(c)));
    if (at < 0) return parts.push([sentence, !aboutQuotes && i > 0 && others(sentence) ? true : null]);
    // After the first sentence, only a clause opening with the quote leaves the clauses before it (能；可以，「做毋得」…).
    if (i > 0 && (others(clauses[0]!) || !clauses[at]!.trim().startsWith("「"))) return parts.push([sentence, true]);
    // 反之，「…」: the bare word before goes with the note.
    if (/^\s*(?:反之|反言之|相反|相對而言|另|另外|而|又)，$/.test(clauses[at - 1]!)) at--;
    if (at === 0) return parts.push([sentence, i > 0 ? true : null]);
    parts.push([clauses.slice(0, at).join("").replace(/，$/, stopOf(sentence)), null], [clauses.slice(at).join(""), true]);
  });
  // Asides: what is left quoting anything, from its clause on, once there is a meaning before it.
  let said = false;
  const out: [string, boolean | null][] = [];
  for (const [text, note] of parts) {
    if (note !== null) {
      out.push([text, note]);
      continue;
    }
    for (const clauses of sentencesOf(text)) {
      const sentence = clauses.join("");
      const at = clauses.findIndex((c) => c.includes("「"));
      // After a meaning, a sentence quoting something goes whole (…；現在針對堅持己見，不畏強勢的人也稱「硬頸」) unless the clause
      // quoting opens as a remark on what is before it (再；才、只有，相當於華語的「才」).
      if (at < 0 || (at === 0 && !said)) out.push([sentence, null]);
      else if (at === 0 || (said && !ASIDE_OPENS.test(clauses[at]!.trim()))) out.push([sentence, false]);
      else out.push([clauses.slice(0, at).join("").replace(/，$/, stopOf(sentence)), null], [clauses.slice(at).join(""), false]);
      said = true;
    }
  }
  if (out.every(([, note]) => note === null)) return none;
  // The meaning ends as the gloss did (with 。 or nothing), the notes each with a full stop.
  const end = /[。！？]$/.test(meaning.trim()) ? "。" : "";
  const rest = out
    .filter(([, note]) => note === null)
    .map(([t]) => t)
    .join("")
    .replace(/[，；、\s]+$/, "");
  const tidy = (n: string) => n.trim().replace(/^(?:而|另外，?)\s*/, "").replace(/[，；、\s]+$/, "").replace(/(?<![。！？])$/, "。");
  return {
    meaning: /[。！？]$/.test(rest) ? rest : rest + end,
    notes: out.filter(([, note]) => note !== null).map(([t, note]) => ({ text: tidy(t), related: note ? relatedOf(t, wordings) : [] })),
  };
}

function splitExamples(gloss: string, wordings: string[]): Omit<GlossParts, "notes"> {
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
