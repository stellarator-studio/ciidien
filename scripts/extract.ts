/**
 * raw spreadsheets (.work/raw) → data/
 *
 *   data/snapshots/<year>/<dialect>.jsonl   one entry per line, per dialect
 *   data/snapshots/<year>/sources.json      which file/sheet each (dialect, level) list came from
 *   data/ids.tsv                            merged-word IDs; assigned once, never renumbered
 *   data/id-aliases.tsv                     retired IDs → the ID that replaced them
 *
 * Reads data/mapping/pua.tsv (private-use characters → Unicode) and
 * data/mapping/contractions.tsv (合音 words, exempt from the syllable-count check).
 *
 * Usage: npm run extract -- [year ...]      (default: 115)
 * Parse issues go to .work/reports/extract-<year>.tsv for review.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { extractSheet, type PuaMap } from "../src/extract.ts";
import { assignWordIds, compareCodes, formatIds, groupConcepts, parseIds } from "../src/merge.ts";
import { DIALECTS, LEVELS, type Entry, type Issue, type SourceFile } from "../src/model.ts";
import { readWorkbook } from "../src/raw/spreadsheet.ts";

const ROOT = join(dirname(new URL(import.meta.url).pathname), "..");
const RAW = join(ROOT, ".work/raw");
const DATA = join(ROOT, "data");
const REPORTS = join(ROOT, ".work/reports");
const IDS = join(DATA, "ids.tsv");
const ALIASES = join(DATA, "id-aliases.tsv");
const PUA_TSV = join(DATA, "mapping/pua.tsv");
const CONTRACTIONS_TSV = join(DATA, "mapping/contractions.tsv");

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
    const issues: Issue[] = [];
    const entries: Entry[] = [];
    const sources: SourceFile[] = [];
    for (const f of files) {
      for (const sheet of readWorkbook(readFileSync(join(RAW, f.saved_path)))) {
        const res = extractSheet(Number(year), f.saved_path, sheet, { pua, contractions });
        if (res.skipped) issues.push({ where: `${f.saved_path}#${sheet.name}`, kind: "skipped sheet", detail: res.skipped });
        if (res.entries.length && res.level !== undefined && res.dialect) {
          sources.push({ dialect: res.dialect, level: res.level, file: basename(f.saved_path), sheet: sheet.name.trim(), zipUrl: f.zip_url });
        }
        entries.push(...res.entries);
        issues.push(...res.issues);
      }
    }
    sortEntries(entries);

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
    for (const r of ids) {
      if (!r.key.startsWith(`${year}:`) || current.has(r.key) || aliased.has(r.id)) continue;
      const target = byKey.get(fixKey(r.key));
      if (target !== undefined && current.has(fixKey(r.key))) {
        aliases.push({ id: String(r.id), same_as: String(target), reason: `private-use character fixed: ${r.key}` });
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

    const kinds = new Map<string, number>();
    for (const i of issues) kinds.set(i.kind, (kinds.get(i.kind) ?? 0) + 1);
    const words = concepts.reduce((n, c) => n + c.words.length, 0);
    console.log(`${year}: ${entries.length} entries from ${files.length} files → ${concepts.length} concepts, ${words} words (${added} new IDs)`);
    for (const d of DIALECTS) console.log(`  ${d.name}: ${entries.filter((e) => e.dialect === d.id).length}`);
    console.log(`  issues: ${issues.length}`);
    for (const [k, n] of [...kinds].sort((a, b) => b[1] - a[1])) console.log(`    ${n}\t${k}`);
  }
  writeFileSync(IDS, formatIds(ids));
  aliases.sort((a, b) => Number(a.id) - Number(b.id));
  writeFileSync(ALIASES, ["id\tsame_as\treason", ...aliases.map((a) => `${a.id}\t${a.same_as}\t${a.reason}`)].join("\n") + "\n");
}

main();
