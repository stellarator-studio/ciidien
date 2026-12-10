/**
 * Readings of single hanzi, from the word lists: each written form (Form) whose syllables match
 * its hanzi one for one gives each hanzi the syllable at its place (發燒 fadˋ shauˇ → 發 fadˋ,
 * 燒 shauˇ). Alternatives give each their syllable (醫院 rhiˇ vienˊ/vienˋ → 院 vienˊ, vienˋ).
 *
 * Left out, with the reason:
 * - punctuation and 「…」 of patterns and sayings go, in the hanzi and in the reading
 *   (「緊…緊…」 ginˋ... ginˋ... → 緊緊, ginˋ ginˋ);
 * - a form whose syllables do not match its hanzi is not split: contractions (幾下 giaˊ,
 *   data/mapping/contractions.tsv) and errors;
 * - characters that are not hanzi (ㄚ, □; ㄤ and ○ are, as in notation.ts) leave their form out.
 *
 * Readings are kept per dialect and local variety (Form.variety: 南四縣, 卓蘭 …; the base variety
 * is ""), as the list gives them: a word with no 【】 says nothing of the variety's reading.
 */
import { getOr, pushTo } from "./collections.ts";
import type { DialectId, Entry, Form } from "./model.ts";
import { pinyinAlternatives, PRIVATE_USE } from "./notation.ts";

/** Hanzi as notation.ts counts them: ㄤ and ○ stand for syllables with no hanzi (ㄤ鼻 ang pi). */
const HAN = new RegExp(`[\\p{Script=Han}${PRIVATE_USE}ㄤ○〇]`, "u");
/** Punctuation of patterns (緊…緊…) and sayings (一還一，二還二), in hanzi and readings alike. */
const PUNCT_HANZI = /[，,、…。？！；：]/g;
const PUNCT_PINYIN = /[，,、…。？！；：]|\.{2,}/g;

export type SplitResult =
  | { ok: true; chars: string[]; readings: string[][] }
  /** `reason`: "not hanzi" (a character that is not one), "syllables" (their count differs) */
  | { ok: false; reason: "not hanzi" | "syllables"; detail: string };

/** A form's hanzi with each one's readings (alternatives each once), or why it cannot be split. */
export function splitForm(form: Pick<Form, "hanzi" | "pinyin">): SplitResult {
  const chars = [...form.hanzi.replace(PUNCT_HANZI, "")];
  const other = chars.filter((c) => !HAN.test(c));
  if (other.length) return { ok: false, reason: "not hanzi", detail: other.join("") };
  const pinyin = form.pinyin.replace(PUNCT_PINYIN, " ");
  let alts = pinyinAlternatives(pinyin, chars.length).map((a) => a.split(" "));
  // A whole reading of fewer syllables (合音: 無愛 moˇ oiˋ / moiˊ): the hanzi read by the others.
  const fitting = alts.filter((a) => a.length === chars.length);
  if (pinyin.includes(" / ") && fitting.length) alts = fitting;
  if (!alts.length || alts.some((a) => a.length !== chars.length))
    return { ok: false, reason: "syllables", detail: `${chars.length} hanzi, ${[...new Set(alts.map((a) => a.length))].join("/")} syllables` };
  return { ok: true, chars, readings: chars.map((_, i) => [...new Set(alts.map((a) => a[i]!))]) };
}

/** Where a reading of a hanzi is found: the form, in its entry. */
export interface ReadingSource {
  entry: Entry;
  form: Form;
}

/** Readings of hanzi in one dialect and variety: hanzi → reading → the forms that read it so. */
export type CharReadings = Map<string, Map<string, ReadingSource[]>>;

export interface CharReadingsResult {
  /** "dialect|variety" (variety "" = the base) → readings */
  readings: Map<string, CharReadings>;
  /** forms not split, with the reason */
  skipped: { entry: Entry; form: Form; reason: string; detail: string }[];
}

/** The varieties a form is of: "卓蘭、平鎮" is both; none = the base (""). */
const formVarieties = (f: Form) => (f.variety ? f.variety.split("、") : [""]);

export const readingsKey = (dialect: DialectId, variety: string) => `${dialect}|${variety}`;

/** Every form's hanzi readings, by dialect and variety. */
export function charReadings(entries: Entry[]): CharReadingsResult {
  const readings = new Map<string, CharReadings>();
  const skipped: CharReadingsResult["skipped"] = [];
  for (const entry of entries) {
    for (const form of entry.forms) {
      const r = splitForm(form);
      if (!r.ok) {
        skipped.push({ entry, form, reason: r.reason, detail: r.detail });
        continue;
      }
      for (const v of formVarieties(form)) {
        const table = getOr(readings, readingsKey(entry.dialect, v), () => new Map());
        r.chars.forEach((c, i) => {
          const byReading = getOr(table, c, () => new Map());
          for (const p of r.readings[i]!) pushTo(byReading, p, { entry, form });
        });
      }
    }
  }
  return { readings, skipped };
}
