/**
 * data/ (latest snapshot + ids.tsv) → site/public/data/
 *
 *   index.json            search index: concepts and merged words (packed, src/pack-index.ts)
 *   concepts/<n>.json     entry details, CHUNK concepts per file
 *   examples.json         every example sentence once, for searching them
 *   errata/<year>.json    the source fixes of each edition (src/model.ts EDITIONS, under its last year)
 *                         from data/snapshots/<year>/errata.tsv
 *   history/<n>.json      earlier versions of each entry in concepts/<n>.json (src/history.ts),
 *                         from all snapshots
 *   years/<year>.json     word lists of each earlier edition, linked to the words they continue as
 *   changes/<year>.json   異動紀錄 of every edition with an earlier one (src/link.ts editions, under
 *                         its last year): its changed concepts and the earlier entries it does not continue
 *   hanzi.json            歷年用字: the hanzi each edition's words swapped for others
 *   unicode.json          Unicode 修正: the characters of the source files replaced by others of Unicode
 *   chars.json            the readings of each hanzi (src/site-data.ts SiteChars)
 *   correspondence.json   how the places' initials, finals and tones correspond (src/sound-correspondence.ts)
 *
 * Retired word IDs (data/id-aliases.tsv) go into the index so old links still work.
 * Words listed in data/mapping/same-word.tsv (other wordings, or certified headwords of another
 * concept) are the same word as a certified headword: they are folded into it and their IDs
 * become aliases. Words of data/mapping/extra-words.tsv (not on the lists, used by the examples)
 * are added with the IDs given there.
 *
 * Checks that the fallback font (site/public/fonts, npm run font) has every rare hanzi of data/.
 *
 * Does nothing when neither what it reads nor what it wrote has changed since the last run
 * (and the day is the same: the index has the date).
 *
 * Runs in CI from committed data only (no raw files needed).
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { getOr, pushTo } from "../src/collections.ts";
import { clipReaders, spokenReadings } from "../src/audio.ts";
import { charReadings } from "../src/char-readings.ts";
import { learnCorrespondence } from "../src/sound-correspondence.ts";
import { ERRATUM_KINDS, parseErrata, type Erratum } from "../src/errata.ts";
import { fingerprint } from "../src/fingerprint.ts";
import { branchesOf, buildHistory, fieldValue, HISTORY_FIELDS, hanziSwaps, replacedWords, rewrittenForms, sameSound, stepsByYear, unpublishedIn, wordingsApart, type HistoryStep } from "../src/history.ts";
import { mentionGloss, newExamples, splitGloss, type GlossParts } from "../src/gloss.ts";
import { relatedOfEntry } from "../src/related.ts";
import { dialectLexicon, exampleSplits } from "../src/example-places.ts";
import { hanziNote, hasAll } from "../src/hanzi-notes.ts";
import { readingLabels, readingNote } from "../src/entry-notes.ts";
import { hanziLength, pinyinAlternatives } from "../src/notation.ts";
import { editions, editionYears, linkSnapshots, previousState, readOverrides } from "../src/link.ts";
import { conceptKey, groupConcepts, parseIds, splitByWord, wordKey } from "../src/merge.ts";
import { packIndex, unpackIndex, type PackedIndex } from "../src/pack-index.ts";
import { addRareHan, RARE_HAN_FILES, type FontCoverage } from "../src/rare-han.ts";
import { readSnapshot, readSources, snapshotYears } from "../src/snapshots.ts";
import { parseTsv } from "../src/tsv.ts";
import { correctedInSource, LOOKALIKES, lookalikesCorrected, lookalikesIn, unicodeFixes } from "../src/unicode-fixes.ts";
import { compareCodes, DIALECTS, headHanzi, LEVELS, stayed, VARIETIES, type DialectId, type Entry, type Form, type Variety } from "../src/model.ts";
import type {
  ChangeEntry,
  DetailChunk,
  DetailEntry,
  HistoryBranch,
  HistoryChunk,
  IndexConcept,
  IndexWord,
  HanziYear,
  OldHanzi,
  PackedHistoryStep,
  PackedYearRow,
  SiteChars,
  SiteErratum,
  SiteExample,
  SiteExampleRow,
  ExampleAudio,
  SiteHanziNote,
  SiteAnnotation,
  SiteReadingLabels,
  ExtraWord,
  RelatedRow,
  RelatedWord,
  SourceAsIs,
  SiteHomograph,
  WordGroupRow,
  SiteHomographRow,
  HomographRow,
  SiteIndex,
  Snapshot,
  SplitInto,
  SynonymRow,
  VariantRow,
  VarietyRow,
  YearChanges,
  YearLists,
} from "../src/site-data.ts";
import { SYNONYM_BIT } from "../src/site-data.ts";

const CHUNK = 100;
const ROOT = join(dirname(new URL(import.meta.url).pathname), "..");
const SNAP = join(ROOT, "data/snapshots");
const OUT = join(ROOT, "site/public/data");
const FONT_COVERAGE = join(ROOT, "site/public/fonts/han-ext.json");
/** the hashes of the last run's input and output; not in OUT, which is published */
const STAMP = join(ROOT, "node_modules/.cache/site-data.txt");

const built = new Date().toISOString().slice(0, 10);
// The text files of data/ as the fingerprint reads them, for the rare hanzi in them (once, below).
let dataTexts: Buffer[] | undefined = [];
const DATA = join(ROOT, "data");
const input = fingerprint([DATA, join(ROOT, "src"), new URL(import.meta.url).pathname, FONT_COVERAGE], built, (path, bytes) => {
  if (path.startsWith(DATA + "/") && RARE_HAN_FILES.test(path)) dataTexts!.push(bytes);
});
const stamp = () => `${input}\n${fingerprint([OUT])}\n`;
if (existsSync(STAMP) && readFileSync(STAMP, "utf8") === stamp()) {
  console.log("site data: nothing changed, kept");
  process.exit(0);
}

const years = snapshotYears(SNAP);
const year = years.at(-1);
if (!year) throw new Error("no snapshots in data/snapshots");

// Every rare hanzi of data/ must be in the fallback font, or known to be missing from 全字庫.
{
  const font = JSON.parse(readFileSync(FONT_COVERAGE, "utf8")) as FontCoverage;
  const known = new Set([...font.covered, ...font.missing]);
  const rare = new Set<number>();
  for (const bytes of dataTexts) addRareHan(bytes.toString("utf8"), rare);
  dataTexts = undefined;
  const lacking = [...rare].map((c) => String.fromCodePoint(c)).filter((c) => !known.has(c));
  if (lacking.length) throw new Error(`fallback font lacks ${lacking.join("")}; run npm run font (needs .work/fonts/src, see scripts/build-font.ts)`);
}

const snapshots = new Map(years.map((y) => [Number(y), readSnapshot(SNAP, y)]));
const entries = snapshots.get(Number(year))!;
/** years published as one (110 + 111, 113 + 114), compared as one, under the last year */
const editionEntries = editions(snapshots);
const yearsOf = editionYears(editionEntries);
if (yearsOf.get(Number(year))!.length > 1) throw new Error(`the latest edition must be one year (src/model.ts EDITIONS): ${yearsOf.get(Number(year))!.join("+")}`);
const overrides = parseTsv<"dialect" | "from" | "from_hanzi" | "to" | "to_hanzi">(readFileSync(join(ROOT, "data/mapping/link-overrides.tsv"), "utf8"));
const linked = linkSnapshots(editionEntries, readOverrides(overrides, editionEntries));
const sound = sameSound(snapshots);
const sources = readSources(SNAP, year);
/** fields some year's list does not publish (111 高級: translations), not changes in 異動紀錄 */
const unpublished = unpublishedIn(new Map(years.map((y) => [Number(y), readSources(SNAP, y)])));
/** entries that became another word, read as the one before (not 更改用字) */
const replaced = replacedWords(linked);
/** per edition, each entry's steps back to the lists before it */
const stepsIn = stepsByYear(linked, sound, unpublished, replaced);
const stepsOf = buildHistory(linked, sound, unpublished, stepsIn);
const history = new Map(entries.map((e) => [e, stepsOf(e)]));
const ids = new Map(parseIds(readFileSync(join(ROOT, "data/ids.tsv"), "utf8")).map((r) => [r.key, r.id]));
const readTsv = (path: string) => parseTsv(readFileSync(join(ROOT, path), "utf8"));
const aliases = readTsv("data/id-aliases.tsv").map((r): [number, number] => [Number(r.id), Number(r.same_as)]);

/** other-wording word ID → the certified word it is folded into */
const sameWord = new Map(readTsv("data/mapping/same-word.tsv").map((r) => [Number(r.id), Number(r.same_as)]));

const dIdx = new Map(DIALECTS.map((d, i) => [d.id, i]));

// The clips on the audio sites (data/audio/<year>-clips.tsv, scripts/audio-cut.py): per entry, the
// readings (bit i: w<i>) and for each example the times it is read (bit n: e<i>, e<i>-<n>).
const CLIPS = join(ROOT, "data/audio", `${year}-clips.tsv`);
const clipsOf = new Map<string, { w: number; e: number[] }>();
if (existsSync(CLIPS))
  for (const r of parseTsv<"dialect" | "level" | "recording" | "clips">(readFileSync(CLIPS, "utf8")))
    for (const c of r.clips ? r.clips.split(";") : []) {
      const m = /^(\d+-\d+)-(w|e)(\d+)(?:-(\d+))? /.exec(c);
      if (!m) throw new Error(`${CLIPS}: clip ${c}`);
      const x = getOr(clipsOf, `${r.dialect}|${r.level}|${m[1]}`, () => ({ w: 0, e: [] }));
      const i = Number(m[3]);
      if (m[2] === "w") x.w |= 1 << i;
      else x.e[i] = (x.e[i] ?? 0) | (1 << Number(m[4] ?? 0));
    }
/** clips of readings or examples the entry no longer has (the data changed since the cut) */
const clipsStale: string[] = [];
function recordingOf(e: Entry): [number, number[]] | undefined {
  const key = `${e.dialect}|${e.level}|${e.code}`;
  const c = clipsOf.get(key);
  if (!c) return undefined;
  const w = c.w & ((1 << spokenReadings(e.forms).length) - 1);
  const ex = Array.from({ length: e.examples.length }, (_, i) => c.e[i] ?? 0);
  if (w !== c.w || c.e.length > e.examples.length) clipsStale.push(key);
  while (ex.length && !ex.at(-1)) ex.pop();
  return w || ex.length ? [w, ex] : undefined;
}
/** the concepts of each edition; the latest is one year */
const conceptsIn = new Map([...editionEntries].map(([y, es]) => [y, groupConcepts(es)]));
const concepts = conceptsIn.get(Number(year))!;
/** Examples as the site has them: [text, translation, tag]. */
const siteExamples = (e: Entry): [string, string, string][] => e.examples.map((x) => [x.text, x.translation, x.tag ?? ""]);
/** What 四縣 and 饒平 lists say of their words, to split their examples by place (src/example-places.ts). */
// What a （） replaces where the guess is wrong, set by hand: 「擎怙杖仔（怙等杖仔）」.
const placeWords = readTsv("data/mapping/place-words.tsv").map((r) => {
  const replaced = r.replaced ?? "";
  if (!/^[^（）]+（[^（）]+）$/u.test(replaced)) throw new Error(`place-words.tsv: ${replaced || "(empty)"} is not 「…（…）」`);
  const ds = (r.dialects ?? "").split("、").map((n) => {
    const d = DIALECTS.find((x) => x.name === n)?.id;
    if (d !== "sixian" && d !== "raoping") throw new Error(`place-words.tsv: ${n} for ${replaced} is not 四縣 or 饒平`);
    return d;
  });
  return { replaced, ds };
});
const lexicons = new Map(
  (["sixian", "raoping"] as const).map((d) => [
    d,
    dialectLexicon(
      entries.filter((e) => e.dialect === d),
      placeWords.filter((w) => w.ds.includes(d)).map((w) => w.replaced),
    ),
  ]),
);
/** The year's examples: as siteExamples, and where places read one otherwise, how (exampleSplits). */
const placedExamples = (e: Entry): SiteExampleRow[] =>
  e.examples.map((x) => {
    const lex = lexicons.get(e.dialect as "sixian" | "raoping");
    const splits = lex ? exampleSplits(x.text, e.dialect, lex) : [];
    return splits.length ? [x.text, x.translation, x.tag ?? "", splits] : [x.text, x.translation, x.tag ?? ""];
  });

// The latest year's entries whose gloss the site says otherwise (data/mapping/gloss-overrides.tsv: 槓, 材, whose
// readings the source tells apart in the gloss): the glosses, a row each, and the reading kept where given. Rows
// with an ID are a homograph of the site's (同形詞: the same code and parts of speech, another meaning and reading).
const glossOverrides = readTsv("data/mapping/gloss-overrides.tsv");
/** gloss-overrides.tsv's rows of the list's words (not the homographs'), by "level|code|dialect". */
const overridesAt = new Map<string, Record<string, string>[]>();
for (const r of glossOverrides) if (!r.id) pushTo(overridesAt, `${Number(r.level)}|${r.code}|${r.dialect}`, r);
/** An entry's rows of the list's word (not a homograph's). */
const overridesOf = (e: Entry) =>
  e.year === Number(year) ? (overridesAt.get(`${e.level}|${e.code}|${e.dialect}`) ?? []).filter((r) => e.forms.some((f) => f.hanzi === r.hanzi)) : [];
/** splitGloss, once for each gloss and wordings: an entry's gloss is split for several files. */
const splitCache = new Map<string, GlossParts>();
const splitGlossOnce = (gloss: string, wordings: string[]) => getOr(splitCache, `${gloss}\u0000${wordings.join("\u0001")}`, () => splitGloss(gloss, wordings));
/** An entry's gloss, as the site has it (gloss-overrides.tsv). */
const glossOfEntry = (e: Entry) => overridesOf(e)[0]?.gloss || e.gloss;
/** A form's reading, as the site has it (gloss-overrides.tsv: the reading of the glosses kept). */
const pinyinOfForm = (e: Entry, f: Form) => overridesOf(e).find((r) => r.pinyin && r.hanzi === f.hanzi)?.pinyin || f.pinyin;
/** An entry's parts of speech, as the site has them (gloss-overrides.tsv: those of the meaning kept, where its homographs took the others). */
const posOfEntry = (e: Entry) => {
  const pos = (overridesOf(e).find((r) => r.pos)?.pos ?? "").split("、").filter(Boolean);
  return pos.length ? pos : e.pos;
};

/** An entry's gloss apart from the examples quoted in it. */
const glossParts = (e: Entry) => splitGlossOnce(glossOfEntry(e), e.forms.map((f) => f.hanzi));

/** The categories of some entries, each once, by number (「1人體與醫療」). */
const categoriesOf = (es: Entry[]) => [...new Set(es.map((e) => e.category).filter(Boolean))].sort((a, b) => parseInt(a) - parseInt(b) || a.localeCompare(b));
const categories = categoriesOf(entries);
const catIdx = new Map(categories.map((c, i) => [c, i]));
const posNames = [...new Set(entries.flatMap((e) => e.pos))];
const posIdx = new Map(posNames.map((p, i) => [p, i]));

const indexConcepts: IndexConcept[] = [];
const words: IndexWord[] = [];
const varietyRows: VarietyRow[] = [];
const synonymRows: SynonymRow[] = [];
const variantRows: VariantRow[] = [];
const chunks: DetailChunk[] = [];
const historyChunks: HistoryChunk[] = [];
/** "concept|text|translation|tag" → the example, the dialects using it added up */
const examples = new Map<string, SiteExample>();

/** The places the entries `es` (splitsOf) are at, in order, with their headwords and dialects. */
function splitInto(es: Entry[]): SplitInto[] {
  const places = new Map<string, Entry[]>();
  for (const e of es) pushTo(places, conceptKey(e), e);
  return [...places.values()]
    .sort(([a], [b]) => a!.level - b!.level || compareCodes(a!.code, b!.code))
    .map((xs): SplitInto => {
      const heads = new Map(xs.map((x) => [headHanzi(x), latestWord(x, headHanzi(x))]));
      const ds = [...new Set(xs.map((x) => dIdx.get(x.dialect)!))].sort((a, b) => a - b);
      return [xs[0]!.level, xs[0]!.code, [...heads], ds, ...(xs[0] === es[0] ? ([1] as const) : ([] as const))];
    });
}

/** An entry's earlier versions with what each shares with the version it became left out (PackedHistoryStep). */
function packHistory(e: Entry, steps: HistoryStep[]): PackedHistoryStep[] {
  return steps.map((s) => {
    const p = s.parent < 0 ? e : steps[s.parent]!.entry;
    const x = s.entry;
    const packed: PackedHistoryStep = [
      s.parent,
      x.year,
      x.level === p.level ? null : x.level,
      x.code === p.code ? null : x.code,
      s.merged ? 1 : 0,
      // The earlier text of a changed field (headword and pinyin come next); none when it was empty.
      s.changes.map(([f, k]): [number, number, string?] => {
        const v = f >= 2 ? fieldValue(x, HISTORY_FIELDS[f]!) : "";
        return v ? [f, k, v] : [f, k];
      }),
      x.raw.headword === p.raw.headword ? null : x.raw.headword,
      x.raw.pinyin === p.raw.pinyin ? null : x.raw.pinyin,
      s.split ? splitInto(s.split) : null,
    ];
    const empty = (v: unknown, i: number) => v === null || (i === 4 && v === 0) || (i === 5 && Array.isArray(v) && !v.length);
    while (packed.length > 2 && empty(packed.at(-1), packed.length - 1)) packed.pop();
    return packed;
  });
}

/** An entry with no base wording, only a local variety's (四縣 高級 10-94「【賭拗蠻】」). */
const varietyOnly = (e: Entry) => e.forms.length > 0 && !e.forms.some((f) => !f.variety);

/**
 * The wordings local variety `v` reads in the entry's 【】: its forms that are not synonyms, or the
 * synonyms when 【】 reads only those (浴堂（洗身間）【seˋ siinˊ gianˊ】).
 */
function varietyForms(e: Entry, v: Variety): Form[] {
  const mine = e.forms.filter((f) => f.variety && v.forms.includes(f.variety));
  const words = mine.filter((f) => !f.synonym);
  return words.length ? words : mine;
}

/** The wordings in （） beside the entry's headword, not in 【】 (四縣「屁（屁卵）」: 屁卵), each hanzi once. */
function baseSynonyms(e: Entry): Form[] {
  if (varietyOnly(e)) return [];
  const seen = new Set([headHanzi(e)]);
  return e.forms.filter((f) => f.synonym && !f.variantOf && !f.variety && !seen.has(f.hanzi) && seen.add(f.hanzi));
}

/**
 * The wordings in （） beside local variety `v`'s wordings in 【】 (饒平「【跌撇（毋見撇）】」: 卓蘭
 * 毋見撇), each hanzi once; none when 【】 reads only synonyms, which are then its wordings
 * (varietyForms).
 */
function varietySynonyms(e: Entry, v: Variety): Form[] {
  const mine = e.forms.filter((f) => f.variety && v.forms.includes(f.variety));
  const seen = new Set(mine.filter((f) => !f.synonym).map((f) => f.hanzi));
  if (!seen.size) return [];
  return mine.filter((f) => f.synonym && !f.variantOf && !seen.has(f.hanzi) && seen.add(f.hanzi));
}

/**
 * The variant writings in （） (異寫) beside the entry's wordings on list `v` (0 = the dialect's base
 * list): those of its forms of no variety, or of the variety's.
 */
function variantsOf(e: Entry, v: number): Form[] {
  const vs = VARIETIES[e.dialect] ?? [];
  return e.forms.filter((f) => f.variantOf && (v ? !!f.variety && vs[v]!.forms.includes(f.variety) : !f.variety));
}

concepts.forEach((c, ci) => {
  const first = c.entries[0]!;
  // Parts of speech: one list when the dialects agree (all but a few concepts), else one per dialect.
  const posOf = (e: Entry | undefined) => (e ? posOfEntry(e) : []).map((p) => posIdx.get(p)!);
  const pos = c.entries.every((e) => posOfEntry(e).join() === posOfEntry(first).join())
    ? posOf(first)
    : DIALECTS.map((d) => posOf(c.entries.find((e) => e.dialect === d.id)));
  indexConcepts.push([c.level, c.code, catIdx.get(first.category) ?? -1, glossParts(first).meaning, pos]);
  // Dialects whose entry has only a variety wording: that variety's headword, not the dialect's.
  const baseless = new Set(c.entries.filter(varietyOnly).map((e) => e.dialect));
  for (const w of c.words) {
    const id = ids.get(w.key);
    if (id === undefined) throw new Error(`no ID for ${w.key}; run npm run extract`);
    const readings: [number, string][] = [];
    const alt: [number, string][] = [];
    for (const e of c.entries) {
      const di = dIdx.get(e.dialect)!;
      const head = w.dialects.includes(e.dialect);
      if (!head && !w.alternates.includes(e.dialect)) continue;
      for (const f of e.forms) {
        if (!head && f.hanzi !== w.hanzi) continue;
        const pinyin = pinyinOfForm(e, f);
        if (pinyin && !readings.some(([d, p]) => d === di && p === pinyin)) readings.push([di, pinyin]);
        if (head && f.hanzi !== w.hanzi && !alt.some(([d, h]) => d === di && h === f.hanzi)) alt.push([di, f.hanzi]);
      }
    }
    const heads = w.dialects.filter((d) => !baseless.has(d)).map((d) => dIdx.get(d)!);
    const mentioned = w.mentionedBy.map((d) => dIdx.get(d)!);
    words.push(mentioned.length ? [id, w.hanzi, ci, readings, alt, heads, mentioned] : [id, w.hanzi, ci, readings, alt, heads]);
  }
  // Local varieties: the wordings each one reads in 【】, those differing from the base headword
  // first (varietyForms). A wording shared by several varieties (饒平「卓蘭、平鎮」) is one row.
  for (const e of c.entries) {
    const head = headHanzi(e);
    const own = !varietyOnly(e);
    const di = dIdx.get(e.dialect)!;
    const rows: VarietyRow[] = [];
    (VARIETIES[e.dialect] ?? []).forEach((v, vi) => {
      if (!vi) return;
      const fs = varietyForms(e, v);
      const seen = new Set<string>();
      for (const f of [...fs.filter((f) => f.hanzi !== head), ...fs.filter((f) => f.hanzi === head)]) {
        if (seen.has(f.hanzi)) continue;
        seen.add(f.hanzi);
        const id = ids.get(wordKey(c.key, f.hanzi));
        if (id === undefined) continue;
        const same = rows.find((r) => r[3] === id && r[4] === f.pinyin);
        if (same) same[2] |= 1 << vi;
        else rows.push([ci, di, 1 << vi, id, f.pinyin, own && f.hanzi === head ? 0 : 1]);
      }
    });
    varietyRows.push(...rows);
  }
  // Wordings in （） beside each dialect's headword (屁（屁卵）) and each local variety's wordings
  // (【跌撇（毋見撇）】); a wording read alike in several lists is one row.
  for (const e of c.entries) {
    const di = dIdx.get(e.dialect)!;
    const rows: SynonymRow[] = [];
    const add = (bit: number, f: Form) => {
      const id = ids.get(wordKey(c.key, f.hanzi));
      if (id === undefined) return;
      const same = rows.find((r) => r[3] === id && r[4] === f.pinyin);
      if (same) same[2] |= bit;
      else rows.push([ci, di, bit, id, f.pinyin]);
    };
    for (const f of baseSynonyms(e)) add(1, f);
    (VARIETIES[e.dialect] ?? []).forEach((v, vi) => {
      if (vi) for (const f of varietySynonyms(e, v)) add(1 << vi, f);
    });
    synonymRows.push(...rows);
    // Variant writings beside them (否性地（歹性地）): the word they are beside.
    const variants: VariantRow[] = [];
    (VARIETIES[e.dialect] ?? [undefined]).forEach((_, vi) => {
      for (const f of variantsOf(e, vi)) {
        const id = ids.get(wordKey(c.key, f.variantOf!));
        if (id === undefined) throw new Error(`no ID for ${wordKey(c.key, f.variantOf!)}, which ${f.hanzi} is a variant writing of`);
        const same = variants.find((r) => r[3] === id && r[4] === f.hanzi);
        if (same) same[2] |= 1 << vi;
        else variants.push([ci, di, 1 << vi, id, f.hanzi]);
      }
    });
    variantRows.push(...variants);
  }
  const detail: DetailEntry[] = c.entries.map((e) => {
    const d: DetailEntry = [
      dIdx.get(e.dialect)!,
      e.forms.map((f) => [f.hanzi, pinyinOfForm(e, f), f.variety ?? "", f.variantOf ? 2 : f.synonym ? 1 : 0]),
      glossOfEntry(e),
      placedExamples(e),
      posOfEntry(e),
      e.note,
      [e.raw.headword, e.raw.pinyin],
    ];
    const rec = recordingOf(e);
    if (rec !== undefined) d.push(rec);
    // The source's gloss beside the site's (gloss-overrides.tsv), for 資料來源.
    if (glossOfEntry(e) !== e.gloss) d.push(...(rec === undefined ? [null] : []), e.gloss);
    return d;
  });
  for (const e of c.entries) {
    const quoted = newExamples(glossParts(e), e.examples.map((x) => x.text)).map(([text, says]): SiteExampleRow => [text, says, ""]);
    const own = placedExamples(e);
    const times = recordingOf(e)?.[1] ?? [];
    const di = dIdx.get(e.dialect)!;
    [...own, ...quoted].forEach(([text, translation, tag, splits], i) => {
      const tr = translation === text ? "" : translation;
      const x = getOr(examples, [ci, text, tr, tag].join("\u0001"), (): SiteExample => (tag ? [ci, 0, text, tr, tag] : [ci, 0, text, tr]));
      x[1] |= 1 << di;
      // Its recordings and places in this dialect (ExampleAudio).
      const t = i < own.length ? (times[i] ?? 0) : 0;
      if (!t && !splits) return;
      const readers = e.dialect === "raoping" && t & ~1 ? clipReaders(e.dialect, e.forms).slice(1).join("|") : "";
      const a: ExampleAudio = [di, i, t];
      if (splits || readers) a.push(splits ?? 0);
      if (readers) a.push(readers);
      x[4] ??= "";
      (x[5] ??= []).push(a);
    });
  }
  (chunks[Math.floor(ci / CHUNK)] ??= []).push(detail);
});

// Errata of every edition; for the latest year, each linked to the word the entry has as headword.
const conceptAt = new Map(concepts.map((c, ci) => [`${c.level}|${c.code}`, ci]));
const errataYears: number[] = [];
const errata = new Map<number, SiteErratum[]>();
for (const [key, ys] of yearsOf) {
  const paths = ys.map((y) => [String(y), join(SNAP, String(y), "errata.tsv")] as const).filter(([, p]) => existsSync(p));
  if (!paths.length) continue;
  errataYears.push(key);
  errata.set(
    key,
    paths.flatMap(([y, path]) => parseErrata(readFileSync(path, "utf8")).map((e): SiteErratum => {
      const d = dIdx.get(e.dialect)!;
      const ci = y === year ? conceptAt.get(`${e.level}|${e.code}`) : undefined;
      const inConcept = ci === undefined ? [] : words.filter((w) => w[2] === ci);
      const w = inConcept.find((x) => x[5].includes(d)) ?? inConcept.find((x) => x[3].some(([xd]) => xd === d)) ?? inConcept[0];
      return [ERRATUM_KINDS.indexOf(e.kind), d, e.level, e.code, e.headword, e.field, e.from, e.to, e.reason, w?.[0] ?? 0];
    })),
  );
}

// The site's homographs (gloss-overrides.tsv rows with an ID): words of the concept, after the list's word
// written the same, which keeps the dialects it has rows for or none at all (槓 of 詔安 is 「兩槓𣛮」's only).
const siteHomographs: SiteHomograph[] = [];
for (const hid of [...new Set(glossOverrides.map((r) => r.id).filter(Boolean))].map(Number)) {
  const rows = glossOverrides.filter((r) => Number(r.id) === hid);
  const r0 = rows[0]!;
  const ci = concepts.findIndex((c) => c.level === Number(r0.level) && c.code === r0.code);
  const main = words.find((w) => w[2] === ci && w[1] === r0.hanzi && w[5].length);
  if (!main) throw new Error(`gloss-overrides.tsv: no word ${r0.hanzi} in ${r0.level}:${r0.code}`);
  if ([...ids.values()].includes(hid) || words.some((w) => w[0] === hid)) throw new Error(`gloss-overrides.tsv: id ${hid} is not free`);
  const dOf = (r: Record<string, string>) => dIdx.get(r.dialect as DialectId)!;
  const ds = rows.map(dOf).sort((a, b) => a - b);
  // The reading: the row's, else the entry's (of the form written so: the dialect's own, else a local variety's, 牌 of 卓蘭).
  const entryOf = (r: Record<string, string>) => concepts[ci]!.entries.find((e) => e.dialect === r.dialect);
  const pinyinOf = (r: Record<string, string>) => {
    const e = entryOf(r);
    const f = e?.forms.find((x) => x.hanzi === r.hanzi && !x.variety) ?? e?.forms.find((x) => x.hanzi === r.hanzi);
    if (!e || !f) throw new Error(`gloss-overrides.tsv: no ${r.hanzi} in ${r.dialect} ${r.level}:${r.code}`);
    return r.pinyin || f.pinyin;
  };
  // Its examples: their numbers in the entry (0 = the first), each there.
  const examplesOf = (r: Record<string, string>) => {
    const ns = (r.examples ?? "").split(",").filter(Boolean).map(Number);
    const n = entryOf(r)!.examples.length;
    for (const x of ns) if (!(Number.isInteger(x) && x >= 0 && x < n)) throw new Error(`gloss-overrides.tsv: ${hid} ${r.dialect} has no example ${x} (${n})`);
    return ns;
  };
  // The dialects whose rows say the list's word too.
  const mainDs = new Set(glossOverrides.filter((r) => !r.id && Number(r.level) === Number(r0.level) && r.code === r0.code && r.hanzi === r0.hanzi).map(dOf));
  const keep = (d: number) => mainDs.has(d) || !ds.includes(d);
  main[3] = main[3].filter(([d]) => keep(d));
  main[5] = main[5].filter(keep);
  if (rows.some((r) => r.hanzi !== r0.hanzi)) throw new Error(`gloss-overrides.tsv: ${hid} is written two ways`);
  words.push([hid, r0.hanzi!, ci, rows.map((r): [number, string] => [dOf(r), pinyinOf(r)]).sort((a, b) => a[0] - b[0]), [], ds]);
  siteHomographs.push([
    hid,
    rows.map((r): SiteHomographRow => {
      const pos = (r.pos ?? "").split("、").filter(Boolean);
      return pos.length ? [dOf(r), r.pinyin ?? "", r.gloss!, examplesOf(r), pos] : [dOf(r), r.pinyin ?? "", r.gloss!, examplesOf(r)];
    }),
    ci,
    undefined,
    rows.flatMap((r) => examplesOf(r).map((n): [string, string] => [entryOf(r)!.examples[n]!.text, entryOf(r)!.examples[n]!.translation])),
  ]);
}

// Fold words into the certified word they equal (data/mapping/same-word.tsv): other wordings
// (also in, field 7) and certified headwords of another concept (also headword in, field 8), a
// local variety's headword included (with no headword dialects).
const varietyCertified = new Set(varietyRows.filter((r) => r[5]).map((r) => r[3]));
const byId = new Map(words.map((w) => [w[0], w]));
const finalTarget = (id: number): number => {
  const seen = new Set<number>();
  while (sameWord.has(id)) {
    if (seen.has(id)) throw new Error(`same-word.tsv: cycle at ${id}`);
    seen.add(id);
    id = sameWord.get(id)!;
  }
  return id;
};
for (const from of sameWord.keys()) {
  const to = finalTarget(from);
  const src = byId.get(from);
  const dst = byId.get(to);
  if (!src || !dst) throw new Error(`same-word.tsv: unknown id ${src ? to : from}`);
  // A certified headword (of a dialect's list or a local variety's) into another; another wording into any word.
  const certified = (w: IndexWord) => w[5].length > 0 || varietyCertified.has(w[0]);
  const srcCertified = certified(src);
  if ((srcCertified && !certified(dst)) || src[1] !== dst[1])
    throw new Error(`same-word.tsv: ${from} ${src[1]} → ${to} ${dst[1]} must be the same hanzi, a certified headword into a certified headword`);
  for (const r of src[3]) if (!dst[3].some(([d, p]) => d === r[0] && p === r[1])) dst[3].push(r);
  for (const a of src[4]) if (!dst[4].some(([d, h]) => d === a[0] && h === a[1])) dst[4].push(a);
  dst[6] ??= [];
  dst[7] ??= [];
  // Main reading of each headword dialect there: the first of the dialect in the word's own readings.
  const main = src[5].flatMap((d) => src[3].filter(([x]) => x === d).slice(0, 1));
  if (srcCertified) (dst[8] ??= []).push([src[2], src[5], src[6] ?? [], main]);
  else dst[7].push(src[2]);
  aliases.push([from, to]);
}
words.splice(0, words.length, ...words.filter((w) => !sameWord.has(w[0])));
for (const r of varietyRows) if (sameWord.has(r[3])) r[3] = finalTarget(r[3]);
for (const r of synonymRows) if (sameWord.has(r[3])) r[3] = finalTarget(r[3]);
for (const r of variantRows) if (sameWord.has(r[3])) r[3] = finalTarget(r[3]);
for (const w of words) if (w[7]?.length === 0 && !w[8]) w.length = w[6]?.length ? 7 : 6;
for (const list of errata.values()) for (const e of list) if (e[9]) e[9] = finalTarget(e[9]);
// A homograph folded into a word of another concept (同形同義: 見人 不管什麼人 of 2-11-54 into 饒平 2-12-34's): shown on that word's page.
for (const h of siteHomographs) if (sameWord.has(h[0])) h[3] = finalTarget(h[0]);

// Word lists of the earlier years. Each entry links to the word of the latest year it continues as:
// its own hanzi there when the latest concept still has it (as headword or other wording), else
// that entry's headword.
const latestOf = new Map<Entry, Entry>();
/** an earlier entry that was split: the one it goes on as first; only what was split off when that is gone */
const offshootOf = new Map<Entry, Entry>();
for (const [e, steps] of history) {
  const off: boolean[] = [];
  steps.forEach((s, i) => {
    off[i] = !!s.offshoot || (s.parent >= 0 && off[s.parent]!);
    (off[i] ? offshootOf : latestOf).set(s.entry, e);
  });
}
for (const [x, e] of offshootOf) if (!latestOf.has(x)) latestOf.set(x, e);
const conceptOfEntry = new Map(concepts.flatMap((c, ci) => c.entries.map((e) => [e, { c, ci }] as const)));
const wordById = new Map(words.map((w) => [w[0], w]));
const wordIds = new Set(wordById.keys());
const latestWord = (e: Entry, hanzi: string): number => {
  const l = e.year === Number(year) ? e : latestOf.get(e);
  if (!l) return 0;
  const key = conceptOfEntry.get(l)!.c.key;
  for (const h of [hanzi, headHanzi(l)]) {
    const id = ids.get(wordKey(key, h));
    if (id !== undefined && wordIds.has(finalTarget(id))) return finalTarget(id);
  }
  return 0;
};
concepts.forEach((c, ci) => {
  const branches = branchesOf(c.entries, stepsOf).map(({ entry: e, steps }): HistoryBranch => {
    const text: DetailEntry = [dIdx.get(e.dialect)!, [], e.gloss, siteExamples(e), e.pos, e.note, [e.raw.headword, e.raw.pinyin]];
    return [e.year, e.level, e.code, headHanzi(e), latestWord(e, headHanzi(e)), text, e.category, packHistory(e, steps)];
  });
  (historyChunks[Math.floor(ci / CHUNK)] ??= []).push([
    c.entries.reduce((m, e) => m | (1 << dIdx.get(e.dialect)!), 0),
    c.entries.map((e) => packHistory(e, history.get(e)!)),
    ...(branches.length ? ([branches] as const) : ([] as const)),
  ]);
});

// Earlier hanzi of the latest words: the main hanzi of the entries each headword continues through
// 更改用字 only (hanzi swapped one for one, the reading kept), not through a headword written anew
// or a merge; and any earlier wording the latest entry writes with other hanzi, read the same
// (rewrittenForms), whatever else changed. Hanzi the concept still has as a word of its own are left out.
const oldHanziOf = new Map<string, OldHanzi>();
/** those another dialect still has, of the dialects that changed them: "word ID|earlier hanzi" → row */
const dialectOldOf = new Map<string, [number, string, number[]]>();
for (const [e, steps] of history) {
  const { c } = conceptOfEntry.get(e)!;
  const current = new Set(c.words.map((w) => w.hanzi));
  /** `old` was written by step `i`; the year it changed is that of the first version after it without it. */
  const add = (old: string, now: string, i: number) => {
    const key = ids.get(wordKey(c.key, now));
    const id = key === undefined ? undefined : finalTarget(key);
    if (id === undefined || !wordById.has(id)) return;
    const d = dIdx.get(e.dialect)!;
    if (current.has(old)) {
      const ds = getOr(dialectOldOf, `${id}|${old}`, (): [number, string, number[]] => [id, old, []])[2];
      if (!ds.includes(d) && !e.forms.some((f) => f.hanzi === old)) ds.push(d);
      return;
    }
    const row = getOr(oldHanziOf, `${id}|${old}`, (): OldHanzi => [id, old, [], []]);
    if (!row[2].includes(d)) row[3][row[2].push(d) - 1] = 0;
    let at = i;
    let later: Entry;
    do {
      at = steps[at]!.parent;
      later = at < 0 ? e : steps[at]!.entry;
    } while (at >= 0 && later.forms.some((f) => f.hanzi === old));
    const k = row[2].indexOf(d);
    row[3][k] = Math.max(row[3][k]!, later.year);
  };
  const swappedOnly: boolean[] = [];
  steps.forEach((s, i) => {
    const later = s.parent < 0 ? e : steps[s.parent]!.entry;
    const old = headHanzi(s.entry);
    const swapped = s.changes.some(([f, k]) => f === 0 && k === 4);
    swappedOnly[i] = !s.merged && (old === headHanzi(later) || swapped) && (s.parent < 0 || swappedOnly[s.parent]!);
    if (swappedOnly[i]) add(old, headHanzi(e), i);
    for (const [was, now] of rewrittenForms(s.entry, e)) if (!swappedOnly[i] || was !== old) add(was, now, i);
  });
}
const oldHanzi = [...oldHanziOf.values()]
  .sort((a, b) => a[0] - b[0])
  .map(([id, old, ds, years]): OldHanzi => {
    const order = ds.map((d, i) => [d, years[i]!] as const).sort((a, b) => a[0] - b[0]);
    return [id, old, order.map(([d]) => d), order.map(([, y]) => y)];
  });

const dialectOldHanzi = [...dialectOldOf.values()].filter(([id, old, ds]) => ds.length && wordById.get(id)![1] !== old);

// Hanzi of them the latest words no longer have but several examples do.
const inWords = new Set(words.flatMap((w) => [w[1], ...w[4].map(([, h]) => h)]).flatMap((h) => [...h]));
const inExamples = new Map<string, number>();
for (const x of examples.values()) for (const c of new Set(x[2])) inExamples.set(c, (inExamples.get(c) ?? 0) + 1);
const exampleHanzi = [...new Set(oldHanzi.flatMap((r) => [...r[1]]))].filter((c) => !inWords.has(c) && (inExamples.get(c) ?? 0) > 1).join("");

// Words only a gloss names, with more said of them there: that is their gloss (甘甘: 來自「甘」詞條，強調甘的滋味。).
const mentionGlosses = words.flatMap((w): [number, string][] => {
  // The site's homographs (槓 of 「兩槓𣛮」): theirs.
  const homograph = siteHomographs.find(([id]) => id === w[0]);
  if (homograph) return [[w[0], splitGlossOnce(homograph[1][0]![2], [w[1]]).meaning]];
  if (w[3].length || !w[6]?.length) return [];
  const text = concepts[w[2]]!.entries.map((e) => mentionGloss(e.gloss, headHanzi(e), w[1])).find(Boolean);
  return text ? [[w[0], text]] : [];
});
// Those folded into a word of another concept: theirs too, for that word's row of the concept (site/data.ts homographGloss).
for (const [id, rows, , into] of siteHomographs) if (into) mentionGlosses.push([id, splitGlossOnce(rows[0]![2], [wordById.get(into)![1]]).meaning]);

// What 備註 say of single hanzi, and of which words: the entry's wordings with all the hanzi named.
const notesOfHanzi = new Map<string, SiteHanziNote>();
for (const c of concepts) {
  for (const e of c.entries) {
    const wordings = [...new Set(e.forms.map((f) => f.hanzi))];
    const note = hanziNote(e.note, wordings);
    for (const hanzi of note?.hanzi ?? []) {
      const [, , rows] = getOr(notesOfHanzi, `${hanzi}|${note!.text}`, (): SiteHanziNote => [hanzi, note!.text, []]);
      for (const w of wordings) {
        const id = hasAll(w, note!.hanzi) ? latestWord(e, w) : 0;
        if (!id) continue;
        let row = rows.find(([x]) => x === id);
        if (!row) rows.push((row = [id, []]));
        const d = dIdx.get(e.dialect)!;
        if (!row[1].includes(d)) row[1].push(d);
      }
    }
  }
}

// The site's notes on readings of the latest lists (data/mapping/annotations.tsv: what the recording says
// otherwise, where a reading comes from), by the entry and the wording; not errata, the source is as it is.
const annotations = readTsv("data/mapping/annotations.tsv").map((r): SiteAnnotation => {
  const where = `annotations.tsv: ${r.dialect} ${r.level} ${r.code} ${r.variety || "(base)"} ${r.hanzi}`;
  const es = concepts.filter((c) => c.level === Number(r.level) && c.code === r.code).flatMap((c) => c.entries.filter((x) => x.dialect === r.dialect));
  if (!es.length) throw new Error(`${where}: no such entry in ${year}`);
  const [e, f] = es.flatMap((x) => x.forms.filter((y) => y.hanzi === r.hanzi && (y.variety ?? "") === r.variety).map((y) => [x, y] as const))[0] ?? [];
  if (!e || !f) throw new Error(`${where}: no such wording; the entry has ${es.flatMap((x) => x.forms.map((y) => `${y.variety ?? ""} ${y.hanzi}`)).join("、")}`);
  if (!r.note) throw new Error(`${where}: no note`);
  return [dIdx.get(e.dialect)!, r.variety ?? "", f.hanzi, pinyinOfForm(e, f), r.note];
});

// What the latest lists' 備註 say of readings (src/entry-notes.ts: 本讀 and 口語, readings the 標音 lacks), by each wording's
// readings as the word pages show them: the alternatives apart where there are 2 to MAX_SPLIT (site/pages/entry.ts).
const MAX_SPLIT = 4;
const readingLabelRows: SiteReadingLabels[] = [];
for (const c of concepts) {
  for (const e of c.entries) {
    const note = e.note ? readingNote(e.note) : undefined;
    if (!note) continue;
    let any = false;
    for (const f of e.forms) {
      const pinyin = pinyinOfForm(e, f);
      if (!pinyin) continue;
      const alts = pinyin.includes("/") ? pinyinAlternatives(pinyin, hanziLength(f.hanzi)) : [];
      const shown = alts.length >= 2 && alts.length <= MAX_SPLIT ? alts : [pinyin];
      const r = readingLabels(note, f.hanzi, shown);
      if (!r) continue;
      any = true;
      readingLabelRows.push([dIdx.get(e.dialect)!, f.variety ?? "", f.hanzi, pinyin, r.labels, r.extra]);
    }
    if (!any) console.warn(`site data: 備註 of readings fits no reading: ${e.dialect} ${e.level} ${e.code} ${e.note}`);
  }
}

// 歷年用字: the hanzi each edition's words and wordings swapped against the lists before it, whether
// or not the latest lists still have the word, the most words first. Not those only of words of which
// one of two wordings was left out (wordingsApart: 無幾多時【無一多時】).
const apart = wordingsApart([...snapshots.values()].flat());
/** two hanzi, sorted, some word was changed between */
const pairOf = (p: string, q: string) => [p, q].sort().join("");
const hanziPairs = new Set<string>();
const allHanziYears: HanziYear[] = [...linked].flatMap(([y, links]) => {
  /** "old hanzi + new hanzi" → "earlier|later wording" → its row */
  const swaps = new Map<string, Map<string, HanziYear[3][number]>>();
  for (const l of links) {
    if (l.split) continue;
    const forms = new Map(rewrittenForms(l.from, l.to));
    const [was, now] = [headHanzi(l.from), headHanzi(l.to)];
    if (replaced.has(l.to)) forms.delete(was);
    if (stepsIn.get(y)!.get(l.to)!.find((s) => s.entry === l.from)!.changes.some(([f, k]) => f === 0 && k === 4) && was !== now) forms.set(was, now);
    const d = dIdx.get(l.to.dialect)!;
    for (const [a, b] of forms) {
      for (const [p, q] of hanziSwaps(a, b) ?? []) {
        const row = getOr(getOr(swaps, p + q, () => new Map()), `${a}|${b}`, (): HanziYear[3][number] => [0, a, b, []]);
        row[0] ||= latestWord(l.to, b);
        if (!row[3].includes(d)) row[3].push(d);
        if (!apart.has(`${l.to.dialect}|${a}|${b}`)) hanziPairs.add(pairOf(p, q));
      }
    }
  }
  return [...swaps]
    .map(([k, rows]): HanziYear => {
      const [p, q] = [...k] as [string, string];
      const words = [...rows.values()];
      for (const w of words) w[3].sort((a, b) => a - b);
      return [y, p, q, words];
    })
    .sort((a, b) => b[3].length - a[3].length || a[1].localeCompare(b[1]));
});
const hanziYears = allHanziYears.filter(([, p, q]) => hanziPairs.has(pairOf(p, q)));
/** pairs left out of it: a word's earlier writing with one is still found, its hanzi are not 舊用字 of each other */
const notChanged = new Set(allHanziYears.map(([, p, q]) => pairOf(p, q)).filter((k) => !hanziPairs.has(k)));
for (const row of oldHanzi) if (hanziSwaps(row[1], wordById.get(row[0])![1])?.some(([p, q]) => notChanged.has(pairOf(p, q)))) row[4] = 1;

// Unicode 修正, from every edition's errata, and where the next edition's files have it right.
const errataOf = new Map<Entry, Erratum[]>();
const errataIn = new Map<number, [Erratum, Entry][]>();
for (const [y, es] of snapshots) {
  const path = join(SNAP, String(y), "errata.tsv");
  if (!existsSync(path)) continue;
  const at = new Map(es.map((e) => [`${e.dialect}|${e.level}|${e.code}`, e]));
  errataIn.set(
    y,
    parseErrata(readFileSync(path, "utf8")).flatMap((x): [Erratum, Entry][] => {
      const e = at.get(`${x.dialect}|${x.level}|${x.code}`);
      if (e) pushTo(errataOf, e, x);
      return e ? [[x, e]] : [];
    }),
  );
}
const unicode = unicodeFixes(
  [...yearsOf].map(([key, ys]) => [
    key,
    [
      ...ys.flatMap((y) => (errataIn.get(y) ?? []).map(([x, e]) => ({ ...x, id: latestWord(e, headHanzi(e)) }))),
      ...editionEntries.get(key)!.flatMap((e) => lookalikesIn(e, errataOf.get(e)).map((x) => ({ ...x, id: latestWord(e, headHanzi(e)) }))),
    ],
    (linked.get(key) ?? []).flatMap(({ from, to, split }) =>
      split
        ? []
        : [...(errataOf.get(from) ?? []).filter((x) => correctedInSource(x, from, to, errataOf.get(to) ?? [])), ...lookalikesCorrected(from, to, errataOf.get(from), errataOf.get(to))]
            .map((x) => ({ ...x, level: to.level, code: to.code, headword: to.raw.headword, id: latestWord(to, headHanzi(to)) })),
    ),
  ]),
);

// The same characters in what is typed: 造字 and 注音符號 (src/char-fixes.ts).
const charFixes: SiteIndex["charFixes"] = [
  ...readTsv("data/mapping/pua.tsv").map((r): [string, string] => [String.fromCodePoint(parseInt(r.codepoint!.slice(2), 16)), r.replacement ?? ""]),
  ...LOOKALIKES.filter((l) => l.kind === "bopomofo").map((l): [string, string] => [l.from, l.to]),
];

const yearLists: YearLists[] = [...yearsOf].slice(0, -1).map(([y, ys]) => {
  const cs = conceptsIn.get(y)!;
  const cats = categoriesOf(editionEntries.get(y)!);
  const concepts = cs.map((c): YearLists["concepts"][number] => {
    const rows: PackedYearRow[] = [];
    let prevId = 0;
    for (const e of c.entries) {
      const di = dIdx.get(e.dialect)!;
      /** "hanzi\tpinyin\t(synonym)" → [bits, hanzi, pinyin, word ID] */
      const mine = new Map<string, [number, string, string, number]>();
      const add = (bit: number, hanzi: string, pinyin: string, synonym = false) => {
        const key = `${hanzi}\t${pinyin}\t${synonym ? 1 : 0}`;
        const row = mine.get(key);
        if (row) row[0] |= bit;
        else mine.set(key, [bit | (synonym ? SYNONYM_BIT : 0), hanzi, pinyin, latestWord(e, hanzi)]);
      };
      if (!varietyOnly(e)) add(1, headHanzi(e), e.forms[0]?.pinyin ?? "");
      for (const f of baseSynonyms(e)) add(1, f.hanzi, f.pinyin, true);
      (VARIETIES[e.dialect] ?? []).forEach((v, vi) => {
        if (!vi) return;
        for (const f of varietyForms(e, v)) add(1 << vi, f.hanzi, f.pinyin);
        for (const f of varietySynonyms(e, v)) add(1 << vi, f.hanzi, f.pinyin, true);
      });
      // What the latest word, or the row before, has already is left out (PackedYearRow).
      for (const [bits, hanzi, pinyin, id] of mine.values()) {
        const w = wordById.get(id);
        const h = w?.[1] === hanzi ? null : hanzi;
        const p = w && w[3].find(([x]) => x === di)?.[1] === pinyin ? null : pinyin;
        if (bits === 1 && h === null && p === null) rows.push(id === prevId ? di : [di, id]);
        else {
          const row: [number, number, number, string | null, string | null] = [di, id, bits, h, p];
          while (row.length > 3 && row.at(-1) === null) row.pop();
          rows.push(row);
        }
        prevId = id;
      }
    }
    const later = c.entries.map((e) => latestOf.get(e)).find(Boolean);
    const lci = later ? conceptOfEntry.get(later)!.ci : -1;
    // As the source has it: the lists are the source's (not gloss-overrides.tsv's).
    const gloss = splitGlossOnce(c.entries[0]!.gloss, c.entries[0]!.forms.map((f) => f.hanzi)).meaning;
    return [c.level, c.code, cats.indexOf(c.entries[0]!.category), lci >= 0 && indexConcepts[lci]![3] === gloss ? null : gloss, lci, rows];
  });
  return {
    year: y,
    years: ys,
    sources: ys.flatMap((x) => readSources(SNAP, String(x))).map((s) => [dIdx.get(s.dialect)!, s.level, s.file, s.sheet]),
    categories: cats,
    concepts,
  };
});

// 異動紀錄 of every edition with an earlier one (years published as one, under the last year). A concept goes in when one of its entries is new
// (its level was published before), moved, merged or edited: what makes a record with a change on
// the site; then all its entries go in, as the record lists every dialect. Different words at one
// code are apart (splitByWord).
/** "level|dialect" of the lists each year published */
const publishedLists = new Map([...editionEntries].map(([y, es]) => [y, new Set(es.map((e) => `${e.level}|${e.dialect}`))]));
/** earlier entry → the year that continues it */
const takenIn = new Map<Entry, number>();
for (const [y, links] of linked) for (const l of links) takenIn.set(l.from, y); // split or not, in one year
/** The latest concept an entry continues in (is in), if any. */
const latestConcept = (e: Entry) => {
  const l = e.year === Number(year) ? e : latestOf.get(e);
  return l && conceptOfEntry.get(l)!.ci;
};
/** the entries of every year by place (conceptKey), in list order */
const listedAt = new Map<string, Entry[]>();
for (const es of snapshots.values()) for (const e of es) pushTo(listedAt, conceptKey(e), e);
const yearChanges: YearChanges[] = [...linked].map(([y]) => {
  const steps = stepsIn.get(y)!;
  // New: the dialect's list of that level was published before (a list some year left out is not new).
  const coveredBefore = (e: Entry) => [...publishedLists].some(([z, ls]) => z < y && ls.has(`${e.level}|${e.dialect}`));
  const changed = (e: Entry) => {
    const ss = steps.get(e) ?? [];
    if (!ss.length) return coveredBefore(e);
    return ss.length > 1 || ss.some((s) => s.merged || s.split || !stayed(s.entry, e) || s.changes.some(([, k]) => k !== 5));
  };
  // Entries from different codes were merged, though each stayed (from the old 初級).
  const merged = (es: Entry[]) => new Set(es.flatMap((e) => (steps.get(e) ?? []).map((s) => `${s.entry.level}|${s.entry.code}`))).size > 1;
  const concepts = conceptsIn.get(y)!
    .flatMap((c) => splitByWord(c.entries, latestConcept))
    .filter((es) => es.some(changed) || merged(es))
    .map((es): YearChanges["concepts"][number] => [
      es[0]!.year,
      es[0]!.level,
      es[0]!.code,
      es[0]!.category,
      es.map((e): ChangeEntry => {
        // The record shows the text of what changed only (not in a merge, nor a field a list does
        // not publish): the rest is left empty, most of the file otherwise.
        const ss = steps.get(e) ?? [];
        const shown = new Set(ss.flatMap((s) => (s.merged ? [] : s.changes.filter(([, k]) => k !== 5).map(([f]) => f))));
        const ex = shown.has(3);
        const tr = shown.has(4);
        return [
          dIdx.get(e.dialect)!,
          headHanzi(e),
          latestWord(e, headHanzi(e)),
          [e.raw.headword, e.raw.pinyin],
          shown.has(2) ? e.gloss : "",
          ex || tr ? siteExamples(e).map(([t, x, tag]): [string, string, string] => [ex ? t : "", tr ? x : "", ex ? tag : ""]) : [],
          shown.has(5) ? e.pos : [],
          shown.has(7) ? e.note : "",
          packHistory(e, ss),
        ];
      }),
    ]);
  // Removed: entries of the lists before, of the lists this year publishes, no year up to it continues.
  const own = publishedLists.get(y)!;
  const gone = new Map<string, Entry[]>();
  for (const e of previousState(editionEntries, y)) {
    if (!own.has(`${e.level}|${e.dialect}`) || (takenIn.get(e) ?? Infinity) <= y) continue;
    const k = `${e.year}|${e.level}|${e.code}`;
    pushTo(gone, k, e);
  }
  const removed = [...gone.values()]
    .sort(([a], [b]) => a!.level - b!.level || compareCodes(a!.code, b!.code))
    .flatMap((es) => {
      const [e] = es as [Entry];
      const there = splitByWord(listedAt.get(conceptKey(e))!, latestConcept);
      return there
        .map((all) => [all.filter((x) => es.includes(x)), all] as const)
        .filter(([mine]) => mine.length)
        .map(([mine, all]): YearChanges["removed"][number] => [
          e.year,
          e.level,
          e.code,
          all[0]!.gloss,
          mine.map((x) => [dIdx.get(x.dialect)!, headHanzi(x)]),
          all.map((x) => dIdx.get(x.dialect)!),
        ]);
    });
  return { year: y, years: yearsOf.get(y)!, concepts, removed };
});

// Readings of each hanzi, for the search's 字卡, the 單字 pages and 音韻.
const chars: SiteChars = {};
for (const [key, table] of charReadings(entries).readings) {
  const [dialect, v] = key.split("|") as [DialectId, string];
  const vi = v ? (VARIETIES[dialect] ?? []).findIndex((x) => x.forms.includes(v)) : 0;
  if (vi < 0) throw new Error(`no site variety reads ${dialect} ${v} (src/model.ts VARIETIES)`);
  for (const [c, byReading] of table)
    for (const [r, ss] of byReading) (chars[c] ??= []).push([dIdx.get(dialect)!, vi, r, [...new Set(ss.map((s) => latestWord(s.entry, s.form.hanzi)).filter(Boolean))]]);
}
for (const rs of Object.values(chars)) rs.sort((a, b) => a[0] - b[0] || a[1] - b[1] || b[3].length - a[3].length);

// Words the examples use that no list has (data/mapping/extra-words.tsv): their IDs apart from the
// lists' words, each hanzi not a word already.
const listIds = new Set(ids.values());
const dialectAt = new Map<string, number>(DIALECTS.map((d, i) => [d.name, i]));
const extraWords: ExtraWord[] = readTsv("data/mapping/extra-words.tsv").map((r): ExtraWord => {
  const id = Number(r.id);
  const hanzi = r.hanzi ?? "";
  if (!Number.isInteger(id) || listIds.has(id) || byId.has(id)) throw new Error(`extra-words.tsv: id ${r.id} is not free`);
  if (!hanzi || words.some((w) => w[1] === hanzi)) throw new Error(`extra-words.tsv: ${hanzi || "(empty)"} is a word of the lists already`);
  const ds = (r.dialects ?? "").split("、").map((n) => {
    const d = dialectAt.get(n);
    if (d === undefined) throw new Error(`extra-words.tsv: unknown dialect ${n} for ${hanzi}`);
    return d;
  });
  const x: ExtraWord = [id, hanzi, ds.sort((a, b) => a - b)];
  if (r.note) x[4] = r.note;
  return x;
});
if (new Set(extraWords.map(([id]) => id)).size !== extraWords.length) throw new Error("extra-words.tsv: an id twice");
// Words of the same meaning (`same`: hanzi of other words of the file, 夜市仔 → 夜市), other wordings of each other, both ways.
{
  const rows = readTsv("data/mapping/extra-words.tsv");
  const byHanzi = new Map(extraWords.map((x) => [x[1], x]));
  for (const r of rows) {
    for (const h of (r.same ?? "").split("、").filter(Boolean)) {
      const a = byHanzi.get(r.hanzi ?? "")!;
      const b = byHanzi.get(h);
      if (!b || b === a) throw new Error(`extra-words.tsv: same ${h} of ${r.hanzi} is no other word of the file`);
      for (const [x, y] of [[a, b], [b, a]] as const) {
        const ys = (x[3] ??= []);
        if (!ys.includes(y[0])) ys.push(y[0]);
      }
    }
  }
  // Keep the note at index 4 where only it was set.
  for (const x of extraWords) if (x[4] !== undefined && !x[3]) x[3] = [];
}

// Related words (相關詞) the glosses name (src/related.ts): a word of the lists where one is written so (the one the dialect
// has as headword, then as a reading, then any certified one), else one of data/related-ids.tsv.
const relatedIds = new Map(readTsv("data/related-ids.tsv").map((r) => [r.hanzi ?? "", Number(r.id)] as const));
for (const id of relatedIds.values()) if (listIds.has(id) || byId.has(id) || extraWords.some(([x]) => x === id)) throw new Error(`related-ids.tsv: id ${id} is not free`);
const wordsWritten = new Map<string, IndexWord[]>();
for (const w of words) pushTo(wordsWritten, w[1], w);
const listWordFor = (hanzi: string, d: number): number | undefined => {
  const ws = wordsWritten.get(hanzi) ?? [];
  return (ws.find((w) => w[5].includes(d)) ?? ws.find((w) => w[3].some(([x]) => x === d)) ?? ws.find((w) => w[5].length) ?? ws[0])?.[0];
};
const related: RelatedRow[] = [];
concepts.forEach((c, ci) => {
  for (const e of c.entries) {
    const d = dIdx.get(e.dialect)!;
    for (const h of relatedOfEntry(e, splitGlossOnce)) {
      const id = listWordFor(h, d) ?? relatedIds.get(h);
      if (id === undefined) throw new Error(`no ID for the related word ${h}; run npm run extract`);
      related.push([ci, d, id]);
    }
  }
});
const relatedUsed = new Set(related.map(([, , id]) => id));

// The notes under the concepts' meanings, each dialect's, as the source has them (not gloss-overrides.tsv's): for the lists and search.
const conceptNotes: [number, number, string][] = concepts.flatMap((c, ci) =>
  c.entries.flatMap((e): [number, number, string][] => {
    const texts = splitGlossOnce(e.gloss, e.forms.map((f) => f.hanzi)).notes.map((n) => n.text);
    return texts.length ? [[ci, dIdx.get(e.dialect)!, texts.join("\n")]] : [];
  }),
);

// The concepts whose gloss or readings the site says otherwise (glossOverrides), as the source has them: for the lists.
const sourceAsIs: SourceAsIs[] = concepts.flatMap((c, ci): SourceAsIs[] => {
  const es = c.entries.filter((e) => overridesOf(e).length);
  if (!es.length) return [];
  const first = c.entries[0]!;
  return [[ci, splitGlossOnce(first.gloss, first.forms.map((f) => f.hanzi)).meaning, es.flatMap((e) => e.forms.filter((f) => pinyinOfForm(e, f) !== f.pinyin).map((f): [number, string, string] => [dIdx.get(e.dialect)!, f.hanzi, f.pinyin]))]];
});
for (const r of glossOverrides)
  if (!concepts.some((c) => c.level === Number(r.level) && c.code === r.code && c.entries.some((e) => e.dialect === r.dialect && e.forms.some((f) => f.hanzi === r.hanzi))))
    throw new Error(`gloss-overrides.tsv: no ${r.hanzi} in ${r.dialect} ${r.level}:${r.code}`);
const relatedWords: RelatedWord[] = [...relatedIds].filter(([, id]) => relatedUsed.has(id)).map(([h, id]) => [id, h]);

// How to split phrases the fewest words get wrong (data/mapping/segmentation.tsv).
const cuts = readTsv("data/mapping/segmentation.tsv").map((r) => r.cut ?? "");
const written = new Set([...words.map((w) => w[1]), ...extraWords.map((x) => x[1]), ...oldHanzi.map((o) => o[1])]);
for (const c of cuts) {
  const pieces = c.split("|");
  const bad = pieces.find((p) => !p || ([...p].length > 1 && !written.has(p)));
  if (bad !== undefined) throw new Error(`segmentation.tsv: ${c}: ${bad || "(empty)"} is not a word`);
  if (pieces.length === 1 && !words.some((w) => w[1] === c)) throw new Error(`segmentation.tsv: ${c} is not a word of the lists (extra-words.tsv is for those)`);
}
if (new Set(cuts.map((c) => c.replaceAll("|", ""))).size !== cuts.length) throw new Error("segmentation.tsv: a phrase twice");

// Which of the words written the same an example means (data/mapping/homographs.tsv).
const writtenAs = (w?: IndexWord) => w?.[1].replaceAll("…", "");
const wordsWrittenAs = new Map<string, number>();
for (const w of words) wordsWrittenAs.set(writtenAs(w)!, (wordsWrittenAs.get(writtenAs(w)!) ?? 0) + 1);
const homographs = readTsv("data/mapping/homographs.tsv").map((r): HomographRow => {
  const id = finalTarget(Number(r.id));
  if (writtenAs(wordById.get(id)) !== r.hanzi) throw new Error(`homographs.tsv: ${r.id} is not ${r.hanzi}`);
  if ((wordsWrittenAs.get(r.hanzi ?? "") ?? 0) < 2) throw new Error(`homographs.tsv: ${r.hanzi} is one word only`);
  const row: HomographRow = [id, r.before ?? "", r.after ?? "", r.translation ?? ""];
  for (const x of row.slice(1)) new RegExp(x as string, "u");
  while (row.length > 1 && !row.at(-1)) row.pop();
  return row;
});

// 近義詞群 judged by hand (data/mapping/word-groups.tsv): each word one of a concept, the IDs as they are now.
const wordGroups: WordGroupRow[] = readTsv("data/mapping/word-groups.tsv").map((r): WordGroupRow => {
  const id = Number(r.id);
  const name = (r.name ?? "").trim();
  if (!Number.isInteger(id) || id < 1) throw new Error(`word-groups.tsv: id ${r.id} is no number`);
  if (!name) throw new Error(`word-groups.tsv: group ${id} has no name`);
  const now = new Map(aliases);
  const ids = (r.words ?? "").split(/\s+/).filter(Boolean).map((x) => {
    let w = Number(x);
    for (let i = 0; i < 5 && now.has(w); i++) w = now.get(w)!;
    w = sameWord.has(w) ? finalTarget(w) : w;
    if (!byId.has(w)) throw new Error(`word-groups.tsv: group ${id}: ${x} is no word`);
    return w;
  });
  const cis = new Set(ids.map((w) => byId.get(w)![2]));
  if (cis.size < 2) throw new Error(`word-groups.tsv: group ${id} has fewer than two meanings`);
  const row: WordGroupRow = [id, name, [...new Set(ids)]];
  if (r.note) row[3] = r.note;
  return row;
});
if (new Set(wordGroups.map(([id]) => id)).size !== wordGroups.length) throw new Error("word-groups.tsv: an id twice");

const index: SiteIndex = {
  year: Number(year),
  built,
  dialects: DIALECTS.map((d) => ({ id: d.id, name: d.name })),
  levels: [...LEVELS],
  categories,
  pos: posNames,
  chunkSize: CHUNK,
  sources: sources.map((s) => [dIdx.get(s.dialect)!, s.level, s.file, s.sheet]),
  concepts: indexConcepts,
  words,
  aliases,
  varieties: Object.fromEntries(
    DIALECTS.flatMap((d, i) => (VARIETIES[d.id] ? [[i, VARIETIES[d.id]!]] : [])),
  ) as Record<number, Variety[]>,
  varietyRows,
  synonymRows,
  variants: variantRows,
  extraWords,
  related,
  relatedWords,
  conceptNotes,
  sourceAsIs,
  siteHomographs,
  wordGroups,
  cuts,
  homographs,
  errataYears,
  editions: [...yearsOf.values()],
  oldHanzi,
  dialectOldHanzi,
  exampleHanzi,
  mentionGlosses,
  hanziNotes: [...notesOfHanzi.values()],
  annotations,
  readingLabels: readingLabelRows,
  charFixes,
  snapshots: [...snapshots].map(([y, es]): Snapshot => {
    const levels = [...new Set(es.map((e) => e.level))].sort((a, b) => a - b);
    const missing = levels.flatMap((l) => DIALECTS.flatMap((d, di): [number, number][] => (es.some((e) => e.level === l && e.dialect === d.id) ? [] : [[l, di]])));
    return missing.length ? [y, levels, missing] : [y, levels];
  }),
};

rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, "concepts"), { recursive: true });
mkdirSync(join(OUT, "errata"), { recursive: true });
mkdirSync(join(OUT, "history"), { recursive: true });
mkdirSync(join(OUT, "years"), { recursive: true });
mkdirSync(join(OUT, "changes"), { recursive: true });
for (const c of yearChanges) writeFileSync(join(OUT, "changes", `${c.year}.json`), JSON.stringify(c));
const packed = JSON.stringify(packIndex(index));
if (!isDeepStrictEqual(unpackIndex(JSON.parse(packed) as PackedIndex), JSON.parse(JSON.stringify(index)))) throw new Error("index.json does not unpack to what was packed");
writeFileSync(join(OUT, "index.json"), packed);
writeFileSync(join(OUT, "chars.json"), JSON.stringify(chars));
writeFileSync(join(OUT, "correspondence.json"), JSON.stringify(learnCorrespondence(chars, DIALECTS, (d, v) => (v ? VARIETIES[DIALECTS[d]!.id]![v]!.name : ""))));
writeFileSync(join(OUT, "hanzi.json"), JSON.stringify(hanziYears));
writeFileSync(join(OUT, "unicode.json"), JSON.stringify(unicode));
writeFileSync(join(OUT, "examples.json"), JSON.stringify([...examples.values()]));
for (const [y, list] of errata) writeFileSync(join(OUT, "errata", `${y}.json`), JSON.stringify(list));
chunks.forEach((chunk, n) => writeFileSync(join(OUT, "concepts", `${n}.json`), JSON.stringify(chunk)));
historyChunks.forEach((chunk, n) => writeFileSync(join(OUT, "history", `${n}.json`), JSON.stringify(chunk)));
for (const yl of yearLists) writeFileSync(join(OUT, "years", `${yl.year}.json`), JSON.stringify(yl));
if (clipsStale.length) {
  rmSync(STAMP, { force: true }); // so that every run warns
  console.warn(`data/audio/${year}-clips.tsv: clips of readings or examples the entry no longer has, left out (cut again: scripts/audio-cut.py): ${clipsStale.join(", ")}`);
} else {
  mkdirSync(dirname(STAMP), { recursive: true });
  writeFileSync(STAMP, stamp());
}
console.log(`site data for ${year}: ${concepts.length} concepts, ${words.length} words, ${chunks.length} detail chunks, ${oldHanzi.length} earlier hanzi, ${Object.keys(chars).length} hanzi read, ${examples.size} examples`);
