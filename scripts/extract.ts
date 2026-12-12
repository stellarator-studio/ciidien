/**
 * raw spreadsheets (.work/raw) → data/
 * A list published only as PDF (110 初級, 107 饒平 and 108 海陸 初級) is read from its text items, cached beside it as
 * `<pdf>.items.tsv` by .work/scratch/pdf-items.mjs (src/raw/pdf-list.ts).
 *
 *   data/snapshots/<year>/<dialect>.jsonl   one entry per line, per dialect
 *   data/snapshots/<year>/sources.json      which file/sheet each (dialect, level) list came from
 *   data/snapshots/<year>/errata.tsv        every fix made to the source's content (src/errata.ts)
 *   data/ids.tsv                            merged-word IDs; assigned once, never renumbered
 *   data/id-aliases.tsv                     retired IDs → the ID that replaced them
 *   data/related-ids.tsv                    IDs of the related words the latest year's glosses name that are no
 *                                           word of the lists (src/related.ts); assigned once, never renumbered
 *
 * Reads data/mapping/pua.tsv (private-use characters → Unicode),
 * data/mapping/contractions.tsv (合音 words, exempt from the syllable-count check) and
 * data/mapping/corrections.tsv (fixes of single source cells) and data/mapping/remarks.tsv (entries
 * kept as the source has them, with a remark for the errata).
 * A category whose number differs from the code's (「分類-流水號」) is replaced by the level's
 * category with that number.
 * In lists whose part-of-speech column is unreliable (POS_FROM_OTHER_DIALECTS), a part of speech the
 * other four dialects all agree on replaces the list's own.
 *
 * Usage: npm run extract -- [year ...]      (default: 115)
 * Only the latest year (of those given and data/snapshots) gets word IDs.
 * Parse issues go to .work/reports/extract-<year>.tsv for review.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { getOr } from "../src/collections.ts";
import { codePoint, ERRATUM_KINDS, formatErrata, type Erratum } from "../src/errata.ts";
import { extractSheet, sheetDialect, sheetLevel, type Correction, type Field, type PuaMap, type ReplacedChar } from "../src/extract.ts";
import { assignWordIds, conceptKey, formatIds, groupConcepts, parseIds, wordKey } from "../src/merge.ts";
import { assignRelatedIds, formatRelatedIds, parseRelatedIds, relatedOfEntry } from "../src/related.ts";
import { compareCodes, DIALECTS, LEVELS, type DialectId, type Entry, type Issue, type Level, type SourceFile } from "../src/model.ts";
import { isPrivateUse } from "../src/notation.ts";
import { MISSING, parsePdfItems, pdfListSheet } from "../src/raw/pdf-list.ts";
import { readWorkbook } from "../src/raw/spreadsheet.ts";
import { snapshotYears } from "../src/snapshots.ts";
import { formatTsv, parseTsv } from "../src/tsv.ts";

const ROOT = join(dirname(new URL(import.meta.url).pathname), "..");
const RAW = join(ROOT, ".work/raw");
const DATA = join(ROOT, "data");
const REPORTS = join(ROOT, ".work/reports");
const IDS = join(DATA, "ids.tsv");
const ALIASES = join(DATA, "id-aliases.tsv");
const RELATED_IDS = join(DATA, "related-ids.tsv");
const PUA_TSV = join(DATA, "mapping/pua.tsv");
const CONTRACTIONS_TSV = join(DATA, "mapping/contractions.tsv");
const CORRECTIONS_TSV = join(DATA, "mapping/corrections.tsv");
const REMARKS_TSV = join(DATA, "mapping/remarks.tsv");

interface ManifestRow {
  year: string;
  saved_path: string;
  zip_url: string;
}

const readTsv = <T>(path: string) => parseTsv(readFileSync(path, "utf8")) as T[];

interface PuaRow {
  codepoint: string;
  replacement: string;
  evidence: string;
}

const puaChar = (r: PuaRow) => String.fromCodePoint(parseInt(r.codepoint.replace(/^U\+/, ""), 16));

function readPua(rows: PuaRow[]): PuaMap {
  return new Map(rows.map((r) => [puaChar(r), r.replacement]));
}

interface CorrectionRow {
  year: string;
  dialect: string;
  level: string;
  code: string;
  field: string;
  from: string;
  to: string;
  reason: string;
}

/** Corrections of one year (the year column may list several: "114,115"). */
function readCorrections(year: string): (Correction & { reason: string })[] {
  return readTsv<CorrectionRow>(CORRECTIONS_TSV)
    .filter((r) => r.year.split(",").includes(year))
    .map((r) => ({
      dialect: r.dialect as DialectId,
      level: Number(r.level) as Level,
      code: r.code,
      field: r.field as Field,
      from: r.from,
      to: r.to,
      reason: r.reason,
    }));
}

interface RemarkRow {
  year: string;
  dialect: string;
  level: string;
  code: string;
  headword: string;
  reason: string;
}

/**
 * Remarks of one year: the entry is found by its headword cell as well as its code, since the
 * source may repeat a code (112 饒平 中級 5-33「蚊仔」and「生命」).
 */
function readRemarks(year: string): RemarkRow[] {
  return readTsv<RemarkRow>(REMARKS_TSV).filter((r) => r.year.split(",").includes(year));
}

/**
 * Category from the code: 115 codes are「分類-流水號」, so a category cell with another number
 * (or none) is a slip. Uses the name the level's other entries give that number.
 * Returns the entries changed.
 */
function fixCategories(entries: Entry[], issues: Issue[]): { entry: Entry; from: string }[] {
  const names = new Map<string, Map<string, number>>();
  const num = (s: string) => /^\d+/.exec(s)?.[0];
  for (const e of entries) {
    if (!e.category || num(e.category) !== num(e.code)) continue;
    const m = getOr(names, `${e.level}|${num(e.code)}`, () => new Map<string, number>());
    m.set(e.category, (m.get(e.category) ?? 0) + 1);
  }
  // Names with no number (110 四縣 中級「人體與醫療」): the name the year gives the code's number
  // in any level, when it is that name; not a slip of the source.
  const named = new Map<string, string>();
  for (const [k, m] of names) for (const name of m.keys()) named.set(`${k.split("|")[1]}|${name.replace(/^\d+/, "")}`, name);
  const fixed: { entry: Entry; from: string }[] = [];
  for (const e of entries) {
    if (e.category && num(e.category) === num(e.code)) continue;
    const plain = e.category && !num(e.category) ? named.get(`${num(e.code)}|${e.category}`) : undefined;
    if (plain) {
      e.category = plain;
      continue;
    }
    const m = names.get(`${e.level}|${num(e.code)}`);
    const name = m && [...m].sort((a, b) => b[1] - a[1])[0]![0];
    if (!name) {
      issues.push({ where: `${e.dialect} ${LEVELS[e.level]} ${e.code}`, kind: "category", detail: `no category numbered like the code: ${e.category}` });
      continue;
    }
    fixed.push({ entry: e, from: e.category });
    e.category = name;
  }
  return fixed;
}

/**
 * Lists whose part-of-speech column is unreliable in the source: 107–110, 112, 114 and 115 詔安 中高級
 * differ from the other four dialects in 262–319 of the concepts they agree on (公務員、砂耙「動詞」, 窟「短語」),
 * in runs of rows rather than a plain shift; the same rows every year.
 */
const POS_FROM_OTHER_DIALECTS: { year: number; dialect: DialectId; level: Level }[] = [
  { year: 107, dialect: "zhaoan", level: 3 },
  { year: 108, dialect: "zhaoan", level: 3 },
  { year: 109, dialect: "zhaoan", level: 3 },
  { year: 110, dialect: "zhaoan", level: 3 },
  { year: 112, dialect: "zhaoan", level: 3 },
  { year: 114, dialect: "zhaoan", level: 3 },
  { year: 115, dialect: "zhaoan", level: 3 },
];

/**
 * Part of speech of the lists in POS_FROM_OTHER_DIALECTS: where every other dialect has the
 * concept and they all give the same part of speech, use theirs. Returns the entries changed.
 */
function fixPosFromOtherDialects(entries: Entry[]): { entry: Entry; from: string[] }[] {
  const byConcept = new Map(groupConcepts(entries).map((c) => [c.key, c.entries]));
  const changed: { entry: Entry; from: string[] }[] = [];
  for (const e of entries) {
    if (!POS_FROM_OTHER_DIALECTS.some((l) => l.year === e.year && l.dialect === e.dialect && l.level === e.level)) continue;
    const others = byConcept.get(conceptKey(e))!.filter((o) => o.dialect !== e.dialect);
    if (others.length !== DIALECTS.length - 1) continue;
    const pos = new Set(others.map((o) => o.pos.join("、")));
    if (pos.size !== 1 || others[0]!.pos.length === 0 || others[0]!.pos.join("、") === e.pos.join("、")) continue;
    changed.push({ entry: e, from: e.pos });
    e.pos = [...others[0]!.pos];
  }
  return changed;
}

/**
 * The year's errata (src/errata.ts), in entry order: corrections, categories and parts of speech
 * taken from elsewhere, private-use characters and compatibility ideographs replaced.
 */
function collectErrata(
  entries: Entry[],
  fixes: {
    corrections: (Correction & { reason: string })[];
    categoriesFixed: { entry: Entry; from: string }[];
    posFixed: { entry: Entry; from: string[] }[];
    replaced: (ReplacedChar & { dialect: DialectId; level: Level })[];
    puaRows: PuaRow[];
    remarks: { entry: Entry; reason: string }[];
  },
): Erratum[] {
  const byKey = new Map(entries.map((e) => [`${e.dialect}|${e.level}|${e.code}`, e]));
  const at = (dialect: DialectId, level: Level, code: string) => {
    const e = byKey.get(`${dialect}|${level}|${code}`);
    return { dialect, level, code, headword: e?.raw.headword ?? "" };
  };
  const errata: Erratum[] = [];
  for (const c of fixes.corrections) errata.push({ kind: "cell", ...at(c.dialect, c.level, c.code), field: c.field, from: c.from, to: c.to, reason: c.reason });
  for (const { entry: e, from } of fixes.categoriesFixed) {
    errata.push({ kind: "category", ...at(e.dialect, e.level, e.code), field: "category", from, to: e.category, reason: "分類欄和編號（分類-流水號）不一致，依編號改用同級別該編號的分類" });
  }
  for (const { entry: e, from } of fixes.posFixed) {
    errata.push({ kind: "pos", ...at(e.dialect, e.level, e.code), field: "pos", from: from.join("、"), to: e.pos.join("、"), reason: "這份詞表的詞性欄大量錯誤；改用其他四腔一致的詞性" });
  }
  const evidence = new Map(fixes.puaRows.map((r) => [puaChar(r), r]));
  for (const h of fixes.replaced) {
    const where = { ...at(h.dialect, h.level, h.code), field: h.field, from: codePoint(h.char), count: h.count };
    if (isPrivateUse(h.char)) {
      const r = evidence.get(h.char);
      errata.push({ kind: "pua", ...where, to: r?.replacement ?? "", reason: r?.evidence ?? "" });
    } else {
      const to = h.char.normalize("NFC");
      errata.push({ kind: "compat", ...where, to, reason: `相容漢字，和統一漢字「${to}」（${codePoint(to)}）是同一個字` });
    }
  }
  for (const { entry: e, reason } of fixes.remarks) {
    errata.push({ kind: "remark", dialect: e.dialect, level: e.level, code: e.code, headword: e.raw.headword, field: "", from: "", to: "", reason });
  }
  const order = new Map(entries.map((e, i) => [`${e.dialect}|${e.level}|${e.code}`, i]));
  return errata.sort(
    (a, b) =>
      ERRATUM_KINDS.indexOf(a.kind) - ERRATUM_KINDS.indexOf(b.kind) ||
      (order.get(`${a.dialect}|${a.level}|${a.code}`) ?? 0) - (order.get(`${b.dialect}|${b.level}|${b.code}`) ?? 0),
  );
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
  /** the latest year, whose words get IDs: of those given and those in data/snapshots */
  const latest = [...years, ...snapshotYears(join(DATA, "snapshots"))].sort().at(-1)!;
  const manifest = readTsv<ManifestRow>(join(RAW, "manifest.tsv"));
  const ids = existsSync(IDS) ? parseIds(readFileSync(IDS, "utf8")) : [];
  const aliases = existsSync(ALIASES) ? readTsv<AliasRow>(ALIASES) : [];
  const relatedIds = existsSync(RELATED_IDS) ? parseRelatedIds(readFileSync(RELATED_IDS, "utf8")) : [];
  const puaRows = readTsv<PuaRow>(PUA_TSV);
  const pua = readPua(puaRows);
  const contractions = new Set(readTsv<{ hanzi: string }>(CONTRACTIONS_TSV).map((r) => r.hanzi));

  for (const year of years) {
    const files = manifest.filter((m) => m.year === year && /\.(ods|xlsx?)$/i.test(m.saved_path));
    const corrections = readCorrections(year);
    const issues: Issue[] = [];
    const entries: Entry[] = [];
    const sources: SourceFile[] = [];
    const replaced: (ReplacedChar & { dialect: DialectId; level: Level })[] = [];
    let pdfFilled = 0;
    for (const f of files) {
      for (const sheet of readWorkbook(readFileSync(join(RAW, f.saved_path)))) {
        const res = extractSheet(Number(year), f.saved_path, sheet, { pua, contractions, corrections });
        if (res.skipped) issues.push({ where: `${f.saved_path}#${sheet.name}`, kind: "skipped sheet", detail: res.skipped });
        if (res.entries.length && res.level !== undefined && res.dialect) {
          sources.push({
            dialect: res.dialect,
            level: res.level,
            file: basename(f.saved_path),
            sheet: sheet.name.trim(),
            zipUrl: f.zip_url,
            ...(res.unpublished ? { unpublished: res.unpublished } : {}),
          });
        }
        entries.push(...res.entries);
        issues.push(...res.issues);
        if (res.level !== undefined && res.dialect) replaced.push(...res.replaced.map((h) => ({ ...h, dialect: res.dialect!, level: res.level! })));
      }
    }
    // Lists published only as PDF (110 初級): from the PDF's text items, cached beside it.
    for (const f of manifest.filter((m) => m.year === year && /\.pdf$/i.test(m.saved_path))) {
      const name = basename(f.saved_path);
      const level = sheetLevel(name);
      const dialect = sheetDialect(name);
      if (level === undefined || !dialect || sources.some((s) => s.level === level && s.dialect === dialect)) continue;
      const cache = join(RAW, `${f.saved_path}.items.tsv`);
      if (!existsSync(cache)) {
        issues.push({ where: f.saved_path, kind: "pdf not read", detail: `no ${basename(cache)}: run .work/scratch/pdf-items.mjs` });
        continue;
      }
      const pdf = pdfListSheet(parsePdfItems(readFileSync(cache, "utf8")), `${LEVELS[level]}詞彙`);
      for (const p of pdf.problems) issues.push({ where: f.saved_path, kind: "pdf layout", detail: p });
      pdfFilled += pdf.filled.length;
      const res = extractSheet(Number(year), f.saved_path, pdf.sheet, { pua, contractions, corrections });
      for (const e of res.entries.filter((x) => JSON.stringify(x).includes(MISSING))) {
        issues.push({ where: `${dialect} ${LEVELS[level]} ${e.code}`, kind: "pdf missing character", detail: `${MISSING}: a character with no text in the PDF` });
      }
      sources.push({ dialect, level, file: name, sheet: "", zipUrl: f.zip_url, ...(res.unpublished ? { unpublished: res.unpublished } : {}) });
      files.push(f);
      entries.push(...res.entries);
      issues.push(...res.issues);
      replaced.push(...res.replaced.map((h) => ({ ...h, dialect, level })));
    }
    sortEntries(entries);
    const categoriesFixed = fixCategories(entries, issues);
    const posFixed = fixPosFromOtherDialects(entries);

    // Remarks: the entry with that code and headword cell; a code repeated in the source is
    // accounted for by the remark.
    const remarks: { entry: Entry; reason: string }[] = [];
    for (const r of readRemarks(year)) {
      const e = entries.find((x) => x.dialect === r.dialect && x.level === Number(r.level) && x.code === r.code && x.raw.headword === r.headword);
      if (e) remarks.push({ entry: e, reason: r.reason });
      else issues.push({ where: `${r.dialect} ${LEVELS[Number(r.level)]} ${r.code}`, kind: "remark not applied", detail: `no entry ${r.headword}` });
    }
    const remarked = new Set(remarks.map(({ entry: e }) => `${e.dialect}|${e.level}|${e.code}`));

    const seen = new Set<string>();
    for (const e of entries) {
      const k = `${e.dialect}|${e.level}|${e.code}`;
      if (seen.has(k) && !remarked.has(k)) issues.push({ where: `${e.dialect} ${LEVELS[e.level]} ${e.code}`, kind: "duplicate code", detail: e.raw.headword });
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
    const errata = collectErrata(entries, { corrections, categoriesFixed, posFixed, replaced, puaRows, remarks });
    writeFileSync(join(outDir, "errata.tsv"), formatErrata(errata));

    const concepts = groupConcepts(entries);
    // Word IDs are for the latest year's words, the site's pages; earlier years link to those.
    const added = year === latest ? assignWordIds(concepts, ids) : 0;
    // Related words (相關詞) that are no word of the lists get IDs of their own; one that has become a word keeps its ID unused.
    if (year === latest) {
      const written = new Set(concepts.flatMap((c) => c.words.map((w) => w.hanzi)));
      const related = sortEntries([...entries]).flatMap((e) => relatedOfEntry(e)).filter((h) => !written.has(h));
      const addedRelated = assignRelatedIds(relatedIds, related);
      for (const r of relatedIds) if (!related.includes(r.hanzi)) issues.push({ where: "related-ids.tsv", kind: "unused related id", detail: `${r.id} ${r.hanzi}` });
      console.log(`  related words: ${new Set(related).size} (${addedRelated} new IDs)`);
    }

    // IDs of this year whose word no longer exists: a correction changed its hanzi.
    // When the corrected key has an ID of its own, the old one becomes an alias of it.
    const current = new Set(concepts.flatMap((c) => c.words.map((w) => w.key)));
    const byKey = new Map(ids.map((r) => [r.key, r.id]));
    const aliased = new Set(aliases.map((a) => Number(a.id)));
    const fixKey = (key: string) => [...key].map((ch) => pua.get(ch) ?? ch).join("");
    // 「A、B」 or 「A／B」 parsed as one wording before it was split (四縣【A、B】, 「毋好䀴相（毋好看相／毋好䀴相）」): now the word A.
    const splitKey = (key: string) => key.replace(/^((?:[^:]*:){3}[^、／]*)[、／].*$/, "$1");
    // A pattern's synonym standing for its last part, once a word of its own (「毋單淨…又過（還）」 還): now 毋單淨…還.
    const patternKey = (key: string) => {
      const cut = key.lastIndexOf(":") + 1;
      const hits = [...current].filter((k) => k.startsWith(key.slice(0, cut)) && k.slice(cut).endsWith(`…${key.slice(cut)}`));
      return hits.length === 1 ? hits[0]! : key;
    };
    // A wording that turned out to be a variant writing of the one it is beside (否性地（歹性地）): now that word.
    const variantOf = new Map(
      concepts.flatMap((c) => c.entries.flatMap((e) => e.forms.filter((f) => f.variantOf).map((f) => [wordKey(c.key, f.hanzi), wordKey(c.key, f.variantOf!)] as const))),
    );
    for (const r of ids) {
      if (year !== latest || !r.key.startsWith(`${year}:`) || current.has(r.key) || aliased.has(r.id)) continue;
      const fix = [
        { key: fixKey(r.key), reason: "private-use character fixed" },
        { key: splitKey(r.key), reason: "several wordings split" },
        { key: patternKey(r.key), reason: "pattern part read as the pattern" },
        { key: variantOf.get(r.key) ?? r.key, reason: "variant writing (異寫) of the word" },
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
      for (const ch of JSON.stringify(e)) if (isPrivateUse(ch)) unmapped.set(ch, (unmapped.get(ch) ?? 0) + 1);
    }
    for (const [ch, n] of unmapped) issues.push({ where: "all", kind: "private-use char", detail: `U+${ch.codePointAt(0)!.toString(16).toUpperCase()} ×${n}` });

    mkdirSync(REPORTS, { recursive: true });
    const report = ["where\tkind\tdetail", ...issues.map((i) => [i.where, i.kind, i.detail.replace(/\s+/g, " ")].join("\t"))];
    writeFileSync(join(REPORTS, `extract-${year}.tsv`), report.join("\n") + "\n");

    const kinds = new Map<string, number>();
    for (const i of issues) kinds.set(i.kind, (kinds.get(i.kind) ?? 0) + 1);
    const words = concepts.reduce((n, c) => n + c.words.length, 0);
    console.log(`${year}: ${entries.length} entries from ${files.length} files → ${concepts.length} concepts, ${words} words (${added} new IDs)`);
    for (const d of DIALECTS) console.log(`  ${d.name}: ${entries.filter((e) => e.dialect === d.id).length}`);
    console.log(`  categories fixed from codes: ${categoriesFixed.length}`);
    console.log(`  parts of speech taken from the other dialects: ${posFixed.length}`);
    console.log(`  private-use characters and compatibility ideographs replaced: ${replaced.reduce((n, h) => n + h.count, 0)}`);
    if (pdfFilled) console.log(`  PDF entries with characters filled from the headword: ${pdfFilled}`);
    console.log(`  errata: ${errata.length}`);
    console.log(`  issues: ${issues.length}`);
    for (const [k, n] of [...kinds].sort((a, b) => b[1] - a[1])) console.log(`    ${n}\t${k}`);
  }
  writeFileSync(IDS, formatIds(ids));
  writeFileSync(RELATED_IDS, formatRelatedIds(relatedIds));
  aliases.sort((a, b) => Number(a.id) - Number(b.id));
  writeFileSync(ALIASES, formatTsv(["id", "same_as", "reason"], aliases));
}

main();
