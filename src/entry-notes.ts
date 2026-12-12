/**
 * What the lists' 備註 say, by kind (115: 197 notes):
 * - of hanzi (src/hanzi-notes.ts: 暫用字, 字形): on 單字 pages and by the hanzi on word pages;
 * - of readings: 本讀 and 口語 (大埔 愛「本讀oiˋ，口語oi+」, 皮鞋（皮靴）「「靴」本讀hio+，口語hioˊ」), and other readings
 *   the 標音 does not give (技巧「gi+ kiau^亦可」, 假期「「假」亦可讀為「gaˇ」」): in grey by the readings (readingLabels);
 * - else of use (正來尞「原為「以後再來敘一敘」…」, 詔安 …莫「完成式，有限定用法」): in grey under the meaning.
 */
import { hanziNote } from "./hanzi-notes.ts";

export type ReadingLabel = "本讀" | "口語" | "又讀";

/** A note on readings: of the hanzi `hanzi` of the wording, or of the whole wording (or of one syllable where it is one). */
export interface ReadingNote {
  hanzi?: string;
  readings: [ReadingLabel, string][];
}

const SYLLABLES = "[a-z]+[ˊˇˋ^+]?(?: [a-z]+[ˊˇˋ^+]?)*";

/** The note as one on readings, if it is. */
export function readingNote(note: string): ReadingNote | undefined {
  const t = note.trim();
  const both = new RegExp(`^(?:「(.)」)?本讀\\s*(${SYLLABLES})\\s*[，；]\\s*口語\\s*(${SYLLABLES})$`, "u").exec(t);
  if (both)
    return {
      ...(both[1] ? { hanzi: both[1] } : {}),
      readings: [
        ["本讀", both[2]!],
        ["口語", both[3]!],
      ],
    };
  const ofHanzi = new RegExp(`^「(.)」亦可讀為「(${SYLLABLES})」$`, "u").exec(t);
  if (ofHanzi) return { hanzi: ofHanzi[1]!, readings: [["又讀", ofHanzi[2]!]] };
  const whole = new RegExp(`^(${SYLLABLES})\\s*亦可$`, "u").exec(t);
  return whole ? { readings: [["又讀", whole[1]!]] } : undefined;
}

export type NoteKind = "hanzi" | "reading" | "use";

/** Which kind a note of an entry with the wordings `wordings` is. */
export function noteKind(note: string, wordings: string[]): NoteKind {
  if (hanziNote(note, wordings)) return "hanzi";
  return readingNote(note) ? "reading" : "use";
}

/**
 * The labels of a wording's readings by a note on them: for each of its alternatives `alternatives` (the readings
 * shown apart, the first only where there is one), the label the note gives it ("" none), and the readings the note
 * gives that the alternatives are not, with their labels. The note's readings are whole readings, readings of its
 * hanzi (put in their syllable's place), or one syllable of a longer wording (原因 ngienˋ rhinˇ: 口語 rhimˇ, put where
 * 本讀 rhinˇ is). Undefined when the note says nothing of this wording (皮鞋, for 「靴」).
 */
export function readingLabels(
  note: ReadingNote,
  hanzi: string,
  alternatives: string[],
): { labels: string[]; extra: [ReadingLabel, string][] } | undefined {
  const syllables = (p: string) => p.trim().split(/\s+/);
  const n = syllables(alternatives[0] ?? "").length;
  const said = note.readings.map(([, r]) => syllables(r));
  /** the syllable the note is of: its hanzi's, or the one an alternative reads as the note says */
  let at = -1;
  if (note.hanzi) {
    at = [...hanzi].indexOf(note.hanzi);
    if (at < 0) return undefined;
  } else if (said.every((s) => s.length === 1) && n > 1) {
    at = [...Array(n).keys()].find((i) => alternatives.some((a) => said.some((s) => syllables(a)[i] === s[0]))) ?? -1;
    if (at < 0) return undefined;
  } else if (said.some((s) => s.length !== n)) return undefined;
  const base = syllables(alternatives.find((a) => at < 0 || said.some((s) => syllables(a)[at] === s[0])) ?? alternatives[0]!);
  const labels = alternatives.map(() => "");
  const extra: [ReadingLabel, string][] = [];
  note.readings.forEach(([label, r]) => {
    const reading = at < 0 ? syllables(r).join(" ") : base.map((s, i) => (i === at ? r : s)).join(" ");
    const k = alternatives.indexOf(reading);
    if (k >= 0) labels[k] = label;
    else if (!extra.some(([, x]) => x === reading)) extra.push([label, reading]);
  });
  return labels.some(Boolean) || extra.length ? { labels, extra } : undefined;
}
