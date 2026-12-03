/**
 * raw spreadsheets (.work/raw) → data/
 *
 *   data/snapshots/<year>/<dialect>.jsonl   one entry per line, per dialect
 *   data/snapshots/<year>/sources.json      which file/sheet each (dialect, level) list came from
 *   data/ids.tsv                            merged-word IDs; assigned once, never renumbered
 *   data/id-aliases.tsv                     retired IDs → the ID that replaced them
 *
 * Reads data/mapping/pua.tsv (private-use characters → Unicode),
 * data/mapping/contractions.tsv (合音 words, exempt from the syllable-count check) and
 * data/mapping/corrections.tsv (fixes of single source cells).
 * A category whose number differs from the code's (「分類-流水號」) is replaced by the level's
 * category with that number.
 * In lists whose part-of-speech column is unreliable (POS_FROM_OTHER_DIALECTS), a part of speech the
 * other four dialects all agree on replaces the list's own; the changes go to
 * .work/reports/pos-from-other-dialects-<year>.tsv.
 *
 * Usage: npm run extract -- [year ...]      (default: 115)
 * Parse issues go to .work/reports/extract-<year>.tsv for review.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { extractSheet, type Correction, type Field, type PuaMap } from "../src/extract.ts";
import { assignWordIds, compareCodes, formatIds, groupConcepts, parseIds } from "../src/merge.ts";
import { DIALECTS, LEVELS, type DialectId, type Entry, type Issue, type Level, type SourceFile } from "../src/model.ts";
import { readWorkbook } from "../src/raw/spreadsheet.ts";

const ROOT = join(dirname(new URL(import.meta.url).pathname), "..");
const RAW = join(ROOT, ".work/raw");
const DATA = join(ROOT, "data");
const REPORTS = join(ROOT, ".work/reports");
const IDS = join(DATA, "ids.tsv");
const ALIASES = join(DATA, "id-aliases.tsv");
const PUA_TSV = join(DATA, "mapping/pua.tsv");
const CONTRACTIONS_TSV = join(DATA, "mapping/contractions.tsv");
const CORRECTIONS_TSV = join(DATA, "mapping/corrections.tsv");

interface ManifestRow {
  year: string;
  saved_path: string;
  zip_url: string;
}

function readTsv<T>(path: string): T[] {
  const [head, ...rows] = readFileSync(path, "utf8").split("\n").filter(Boolean);
  const cols = head!.split("\t");
  return rows.map((r) => Object.fromEntries(r.split("\t").map((v, i) => [cols[i], v])) as T);
}

function readPua(): PuaMap {
  const map: PuaMap = new Map();
  for (const r of readTsv<{ codepoint: string; replacement: string }>(PUA_TSV)) {
    map.set(String.fromCodePoint(parseInt(r.codepoint.replace(/^U\+/, ""), 16)), r.replacement ?? "");
  }
  return map;
}

interface CorrectionRow {
  year: string;
  dialect: string;
  level: string;
  code: string;
  field: string;
  from: string;
  to: string;
}

/** Corrections of one year; "\n" in from/to is a line break. */
function readCorrections(year: string): Correction[] {
  const unescape = (s: string | undefined) => (s ?? "").replace(/\\n/g, "\n");
  return readTsv<CorrectionRow>(CORRECTIONS_TSV)
    .filter((r) => r.year === year)
    .map((r) => ({ dialect: r.dialect as DialectId, level: Number(r.level) as Level, code: r.code, field: r.field as Field, from: unescape(r.from), to: unescape(r.to) }));
}

/**
 * Category from the code: 115 codes are「分類-流水號」, so a category cell with another number
 * (or none) is a slip. Uses the name the level's other entries give that number.
 */
function fixCategories(entries: Entry[], issues: Issue[]): number {
  const names = new Map<string, Map<string, number>>();
  const num = (s: string) => /^\d+/.exec(s)?.[0];
  for (const e of entries) {
    if (!e.category || num(e.category) !== num(e.code)) continue;
    const k = `${e.level}|${num(e.code)}`;
    const m = names.get(k) ?? names.set(k, new Map()).get(k)!;
    m.set(e.category, (m.get(e.category) ?? 0) + 1);
  }
  let fixed = 0;
  for (const e of entries) {
    if (e.category && num(e.category) === num(e.code)) continue;
    const m = names.get(`${e.level}|${num(e.code)}`);
    const name = m && [...m].sort((a, b) => b[1] - a[1])[0]![0];
    if (!name) {
      issues.push({ where: `${e.dialect} ${LEVELS[e.level]} ${e.code}`, kind: "category", detail: `no category numbered like the code: ${e.category}` });
      continue;
    }
    e.category = name;
    fixed++;
  }
  return fixed;
}

/**
 * Lists whose part-of-speech column is unreliable in the source: 115 詔安 中高級 differs from the
 * other four dialects in 278 of the concepts they agree on (公務員、砂耙「動詞」, 窟「短語」), in
 * runs of rows rather than a plain shift.
 */
const POS_FROM_OTHER_DIALECTS: { year: number; dialect: DialectId; level: Level }[] = [{ year: 115, dialect: "zhaoan", level: 3 }];

/**
 * Part of speech of the lists in POS_FROM_OTHER_DIALECTS: where every other dialect has the
 * concept and they all give the same part of speech, use theirs. Returns the entries changed.
 */
function fixPosFromOtherDialects(entries: Entry[]): { entry: Entry; from: string[] }[] {
  const byConcept = new Map<string, Entry[]>();
  for (const e of entries) {
    const k = `${e.year}|${e.level}|${e.code}`;
    (byConcept.get(k) ?? byConcept.set(k, []).get(k)!).push(e);
  }
  const changed: { entry: Entry; from: string[] }[] = [];
  for (const e of entries) {
    if (!POS_FROM_OTHER_DIALECTS.some((l) => l.year === e.year && l.dialect === e.dialect && l.level === e.level)) continue;
    const others = byConcept.get(`${e.year}|${e.level}|${e.code}`)!.filter((o) => o.dialect !== e.dialect);
    if (others.length !== DIALECTS.length - 1) continue;
    const pos = new Set(others.map((o) => o.pos.join("、")));
    if (pos.size !== 1 || others[0]!.pos.length === 0 || others[0]!.pos.join("、") === e.pos.join("、")) continue;
    changed.push({ entry: e, from: e.pos });
    e.pos = [...others[0]!.pos];
  }
  return changed;
}

interface AliasRow {
  id: string;
  same_as: string;
  reason: string;
}

const dialectIndex = new Map(DIALECTS.map((d, i) => [d.id, i]));

function sortEntries(list: Entry[]): Entry[] {
  return list.sort((a, b) => a.level - b.level || compareCodes(a.code, b.code) || dialectIndex.get(a.dialect)! - dialectIndex.get(b.dialect)!);
}

function main(): void {
  const years = process.argv.slice(2).filter((a) => /^\d{3}$/.test(a));
  if (years.length === 0) years.push("115");
  const manifest = readTsv<ManifestRow>(join(RAW, "manifest.tsv"));
  const ids = existsSync(IDS) ? parseIds(readFileSync(IDS, "utf8")) : [];
  const aliases = existsSync(ALIASES) ? readTsv<AliasRow>(ALIASES) : [];
  const pua = readPua();
  const contractions = new Set(readTsv<{ hanzi: string }>(CONTRACTIONS_TSV).map((r) => r.hanzi));

  for (const year of years) {
    const files = manifest.filter((m) => m.year === year && /\.(ods|xlsx?)$/i.test(m.saved_path));
    const corrections = readCorrections(year);
    const issues: Issue[] = [];
    const entries: Entry[] = [];
    const sources: SourceFile[] = [];
    for (const f of files) {
      for (const sheet of readWorkbook(readFileSync(join(RAW, f.saved_path)))) {
        const res = extractSheet(Number(year), f.saved_path, sheet, { pua, contractions, corrections });
        if (res.skipped) issues.push({ where: `${f.saved_path}#${sheet.name}`, kind: "skipped sheet", detail: res.skipped });
        if (res.entries.length && res.level !== undefined && res.dialect) {
          sources.push({ dialect: res.dialect, level: res.level, file: basename(f.saved_path), sheet: sheet.name.trim(), zipUrl: f.zip_url });
        }
        entries.push(...res.entries);
        issues.push(...res.issues);
      }
    }
    sortEntries(entries);
    const categoriesFixed = fixCategories(entries, issues);
    const posFixed = fixPosFromOtherDialects(entries);

    const seen = new Set<string>();
    for (const e of entries) {
      const k = `${e.dialect}|${e.level}|${e.code}`;
      if (seen.has(k)) issues.push({ where: `${e.dialect} ${LEVELS[e.level]} ${e.code}`, kind: "duplicate code", detail: e.raw.headword });
      seen.add(k);
    }

    const outDir = join(DATA, "snapshots", year);
    mkdirSync(outDir, { recursive: true });
    for (const d of DIALECTS) {
      const list = entries.filter((e) => e.dialect === d.id);
      writeFileSync(join(outDir, `${d.id}.jsonl`), list.map((e) => JSON.stringify(e)).join("\n") + "\n");
    }
    sources.sort((a, b) => a.level - b.level || dialectIndex.get(a.dialect)! - dialectIndex.get(b.dialect)!);
    writeFileSync(join(outDir, "sources.json"), JSON.stringify(sources, null, 1) + "\n");

    const concepts = groupConcepts(entries);
    const added = assignWordIds(concepts, ids);

    // IDs of this year whose word no longer exists: a correction changed its hanzi.
    // When the corrected key has an ID of its own, the old one becomes an alias of it.
    const current = new Set(concepts.flatMap((c) => c.words.map((w) => w.key)));
    const byKey = new Map(ids.map((r) => [r.key, r.id]));
    const aliased = new Set(aliases.map((a) => Number(a.id)));
    const fixKey = (key: string) => [...key].map((ch) => pua.get(ch) ?? ch).join("");
    // 「A、B」 or 「A／B」 parsed as one wording before it was split (四縣【A、B】, 「毋好䀴相（毋好看相／毋好䀴相）」): now the word A.
    const splitKey = (key: string) => key.replace(/^((?:[^:]*:){3}[^、／]*)[、／].*$/, "$1");
    for (const r of ids) {
      if (!r.key.startsWith(`${year}:`) || current.has(r.key) || aliased.has(r.id)) continue;
      const fix = [
        { key: fixKey(r.key), reason: "private-use character fixed" },
        { key: splitKey(r.key), reason: "several wordings split" },
      ].find((x) => x.key !== r.key && current.has(x.key) && byKey.has(x.key));
      if (fix) {
        aliases.push({ id: String(r.id), same_as: String(byKey.get(fix.key)), reason: `${fix.reason}: ${r.key}` });
      } else {
        issues.push({ where: "ids.tsv", kind: "orphan id", detail: `${r.id} ${r.key}` });
      }
    }

    // Private-use characters with no entry in data/mapping/pua.tsv.
    const unmapped = new Map<string, number>();
    for (const e of entries) {
      for (const ch of JSON.stringify(e)) {
        const cp = ch.codePointAt(0)!;
        if ((cp >= 0xe000 && cp <= 0xf8ff) || cp >= 0xf0000) unmapped.set(ch, (unmapped.get(ch) ?? 0) + 1);
      }
    }
    for (const [ch, n] of unmapped) issues.push({ where: "all", kind: "private-use char", detail: `U+${ch.codePointAt(0)!.toString(16).toUpperCase()} ×${n}` });

    mkdirSync(REPORTS, { recursive: true });
    const report = ["where\tkind\tdetail", ...issues.map((i) => [i.where, i.kind, i.detail.replace(/\s+/g, " ")].join("\t"))];
    writeFileSync(join(REPORTS, `extract-${year}.tsv`), report.join("\n") + "\n");
    const posReport = ["dialect\tlevel\tcode\theadword\tfrom\tto", ...posFixed.map(({ entry: e, from }) => [e.dialect, LEVELS[e.level], e.code, e.raw.headword, from.join("、"), e.pos.join("、")].join("\t"))];
    writeFileSync(join(REPORTS, `pos-from-other-dialects-${year}.tsv`), posReport.join("\n") + "\n");

    const kinds = new Map<string, number>();
    for (const i of issues) kinds.set(i.kind, (kinds.get(i.kind) ?? 0) + 1);
    const words = concepts.reduce((n, c) => n + c.words.length, 0);
    console.log(`${year}: ${entries.length} entries from ${files.length} files → ${concepts.length} concepts, ${words} words (${added} new IDs)`);
    for (const d of DIALECTS) console.log(`  ${d.name}: ${entries.filter((e) => e.dialect === d.id).length}`);
    console.log(`  categories fixed from codes: ${categoriesFixed}`);
    console.log(`  parts of speech taken from the other dialects: ${posFixed.length}`);
    console.log(`  issues: ${issues.length}`);
    for (const [k, n] of [...kinds].sort((a, b) => b[1] - a[1])) console.log(`    ${n}\t${k}`);
  }
  writeFileSync(IDS, formatIds(ids));
  aliases.sort((a, b) => Number(a.id) - Number(b.id));
  writeFileSync(ALIASES, ["id\tsame_as\treason", ...aliases.map((a) => `${a.id}\t${a.same_as}\t${a.reason}`)].join("\n") + "\n");
}

main();
