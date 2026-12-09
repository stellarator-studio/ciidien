/**
 * The 客委會 recordings of the word lists.
 *
 * The site plays its own copies (clipUrl): the recordings of the download page's zips, about ten
 * entries each, cut into one file per reading and per example (data/audio/<year>-clips.tsv,
 * scripts/audio-cut.py) on the audio sites, one per dialect. 哈客網路學院 sends its own with
 * Cross-Origin-Resource-Policy: same-site, so browsers do not play those on other sites.
 *
 * 哈客網路學院 (elearning.hakka.gov.tw, the 認證詞彙 pages) has one file per entry reading the
 * headword, one reading all its examples, and one per example when there are several, the current
 * year's only (audioUrl). They were used to check the cuts.
 *
 *   <base>/<year>/<level dir>/<dialect>/<prefix><dialect>-<category 2 digits>-<number 3 digits><suffix>.mp3
 *
 *   level      基礎級 初級 中級 中高級 高級
 *   level dir    5     1    2     3     4
 *   prefix       -     -    1     2     3
 *   suffix: none = the headword; "s" = all examples; "s1", "s2" … = each example, when there are
 *   several. 高級 has no example recordings.
 *
 * A headword recording reads every reading of the entry in the order of the list's romanisation
 * cell, a pause between them: 「發燒 fadˋ shauˇ(zogˋ shauˇ)【fadˋ sauˇ/fadˋ sauˇ(zogˋ sauˇ)】」 is five
 * readings (卓蘭 and 平鎮 alike, each read). `spokenReadings` lists them; data/audio/<year>.tsv
 * (scripts/audio-segments.ts) has where each is in the recording.
 */
import type { DialectId, Form } from "./model.ts";
import { hanziLength, pinyinAlternatives, syllableCount } from "./notation.ts";

const AUDIO_BASE = "https://elearning.hakka.gov.tw/hakka/files/cert/vocabulary";
/** The audio sites (GitHub Pages of stellarator-studio/ciidien-audio-<dialect>). */
const CLIP_BASE = "https://stellarator-studio.github.io/ciidien-audio-";

/**
 * A clip of the audio sites: `name` is「w<i>」for reading i (spokenReadings' order),「e<i>」for example
 * i, 「e<i>-<n>」for example i read again for another place (n = 1, 2: clipReaders).
 */
export const clipUrl = (year: number, dialect: DialectId, level: number, code: string, name: string): string =>
  `${CLIP_BASE}${dialect}/${year}/${level}/${code}-${name}.mp3`;

/**
 * Who reads an example each time, where it is read more than once: 四縣 苗栗, then 六堆或美濃; 饒平
 * 新竹, then each group of places its forms list apart (卓蘭、平鎮 together, or 卓蘭 then 平鎮).
 * Empty for the other dialects.
 */
export function clipReaders(dialect: DialectId, forms: readonly Form[]): string[] {
  if (dialect === "sixian") return ["苗栗", "六堆或美濃"];
  if (dialect !== "raoping") return [];
  return ["新竹", ...new Set(forms.flatMap((f) => (f.variety ? [f.variety] : [])))];
}

const DIALECT_CODES: Record<DialectId, string> = { sixian: "si", hailu: "ha", dabu: "da", raoping: "rh", zhaoan: "zh" };
const LEVEL_DIRS = ["5", "1", "2", "3", "4"];
const LEVEL_PREFIXES = ["", "", "1", "2", "3"];
const ADVANCED = 4;

/** The recording of an entry (`suffix` "" = the headword), or undefined for a code not like 「1-23」. */
export function audioUrl(year: number, dialect: DialectId, level: number, code: string, suffix = ""): string | undefined {
  const m = /^(\d{1,2})-(\d{1,3})$/.exec(code);
  const d = DIALECT_CODES[dialect];
  if (!m || !d || LEVEL_DIRS[level] === undefined) return undefined;
  const file = `${LEVEL_PREFIXES[level]}${d}-${m[1]!.padStart(2, "0")}-${m[2]!.padStart(3, "0")}${suffix}`;
  return `${AUDIO_BASE}/${year}/${LEVEL_DIRS[level]}/${d}/${file}.mp3`;
}

/** Suffix of the recording of example `i` of `count`, or undefined where there is none (高級). */
export const exampleSuffix = (level: number, count: number, i: number): string | undefined =>
  level === ADVANCED || count < 1 || i >= count ? undefined : count === 1 ? "s" : `s${i + 1}`;

/**
 * The readings a headword recording reads, in order: each form's readings (「/」 alternatives one
 * by one) in the order of the forms, which is the romanisation cell's (src/notation.ts parseForms).
 * A form reading the same as an earlier one of the same variety is not read again (「颼颼滾（咻咻滾）」
 * xiu xiu gunˋ once); the same reading in another variety is (饒平 卓蘭, 平鎮).
 */
export function spokenReadings(forms: readonly Form[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const f of forms) {
    const key = `${f.variety ?? ""}\u0000${f.pinyin}`;
    if (!f.pinyin || seen.has(key)) continue;
    seen.add(key);
    out.push(...pinyinAlternatives(f.pinyin, hanziLength(f.hanzi)));
  }
  return out;
}

/** A pause found in a recording, in seconds. */
export interface Silence {
  start: number;
  end: number;
}

/** A reading's place in a recording, in seconds. */
export interface Segment {
  reading: string;
  start: number;
  end: number;
}

export interface Segmentation {
  segments: Segment[];
  /** Why the recording was not split, when it was not. */
  problem?: string;
  /** Shortest pause cut at ÷ longest pause not cut at (Infinity when every pause is cut). */
  margin: number;
  /** Seconds per syllable of the slowest part ÷ of the fastest. */
  spread: number;
  /** Seconds of sound per syllable in the part with the least. */
  perSyllable: number;
}

/** Pauses kept before and after a reading's sound, in seconds. */
const LEAD = 0.08;
const TAIL = 0.15;
/** Sounds shorter than this are clicks, not speech (many recordings end with one), in seconds. */
const MIN_SOUND = 0.06;
/** A split is trusted when the pauses cut at are this much longer than any other … */
export const MIN_MARGIN = 1.5;
/** … and the parts are read at much the same speed (seconds per syllable, slowest ÷ fastest) … */
export const MAX_SPREAD = 2.5;
/**
 * … and no part has less sound than this per syllable (seconds): less is a pause inside one reading
 * taken for one between two, where the recording leaves a reading out (大埔「嘬水（啐水）」 reads 嘬水
 * only, zodˋ | shui^ cut apart). The shortest syllables (入聲) have about 0.15.
 */
export const MIN_PER_SYLLABLE = 0.13;

/**
 * Split a recording of `readings` at its pauses: at the readings.length − 1 longest pauses inside
 * it. The split is kept when those pauses are clearly the longest (MIN_MARGIN) and the parts' lengths
 * fit their syllable counts (MAX_SPREAD, MIN_PER_SYLLABLE); otherwise `problem` says why and there are
 * no segments.
 */
export function splitRecording(readings: readonly string[], silences: readonly Silence[], duration: number, minMargin = MIN_MARGIN): Segmentation {
  const n = readings.length;
  const none = (problem: string, margin = 0, spread = Infinity, perSyllable = 0): Segmentation => ({ segments: [], problem, margin, spread, perSyllable });
  if (n < 2) return none("one reading");
  const sounds = soundsOf(silences, duration);
  // The pauses between sounds.
  const inner = sounds.slice(1).map((s, i): Silence => ({ start: sounds[i]!.end, end: s.start }));
  if (inner.length < n - 1) return none(`${inner.length + 1} parts for ${n} readings`);
  const byLength = [...inner].sort((a, b) => b.end - b.start - (a.end - a.start));
  const cuts = byLength.slice(0, n - 1).sort((a, b) => a.start - b.start);
  const shortestCut = Math.min(...cuts.map((s) => s.end - s.start));
  const longestOther = byLength[n - 1] ? byLength[n - 1]!.end - byLength[n - 1]!.start : 0;
  const margin = longestOther > 0 ? shortestCut / longestOther : Infinity;
  const bounds = [sounds[0]!.start, ...cuts.flatMap((c) => [c.start, c.end]), sounds.at(-1)!.end];
  const parts = readings.map((reading, i) => ({ reading, from: bounds[2 * i]!, to: bounds[2 * i + 1]! }));
  const rates = parts.map((p) => (p.to - p.from) / Math.max(1, syllableCount(p.reading)));
  const spread = Math.max(...rates) / Math.min(...rates);
  const soundIn = (from: number, to: number) => sounds.reduce((t, x) => t + Math.max(0, Math.min(x.end, to) - Math.max(x.start, from)), 0);
  const perSyllable = Math.min(...parts.map((p) => soundIn(p.from, p.to) / Math.max(1, syllableCount(p.reading))));
  if (margin < minMargin) return none("pauses too alike", margin, spread, perSyllable);
  if (!(spread <= MAX_SPREAD)) return none("part lengths do not fit the syllables", margin, spread, perSyllable);
  if (perSyllable < MIN_PER_SYLLABLE) return none("a part too short for its syllables", margin, spread, perSyllable);
  const round = (x: number) => Math.round(x * 100) / 100;
  // The pause kept around a reading stops halfway to the next: a soft onset (g, b) is quieter than
  // the threshold, so the next reading's sound starts a little before its detected start.
  const mid = (c: Silence) => (c.start + c.end) / 2;
  const segments = parts.map((p, i) => ({
    reading: p.reading,
    start: round(Math.max(i ? mid(cuts[i - 1]!) : 0, p.from - LEAD)),
    end: round(Math.min(i < n - 1 ? mid(cuts[i]!) : duration, p.to + TAIL)),
  }));
  return { segments, margin, spread, perSyllable };
}

/** The stretches between `silences` that are not clicks (MIN_SOUND). */
function soundsOf(silences: readonly Silence[], duration: number): Silence[] {
  const sounds: Silence[] = [];
  let at = 0;
  for (const s of [...silences].sort((a, b) => a.start - b.start)) {
    if (s.start > at) sounds.push({ start: at, end: s.start });
    at = Math.max(at, s.end);
  }
  if (at < duration) sounds.push({ start: at, end: duration });
  return sounds.filter((s) => s.end - s.start >= MIN_SOUND);
}
