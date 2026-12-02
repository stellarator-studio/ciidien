/**
 * raw spreadsheets (.work/raw) → data/
 *
 *   data/snapshots/<year>/<dialect>.jsonl   one entry per line, per dialect
 *   data/snapshots/<year>/sources.json      which file/sheet each (dialect, level) list came from
 *   data/ids.tsv                            merged-word IDs; assigned once, never renumbered
 *
 * Usage: npm run extract -- [year ...]      (default: 115)
 * Parse issues go to .work/reports/extract-<year>.tsv for review.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { extractSheet } from "../src/extract.ts";
import { assignWordIds, compareCodes, formatIds, groupConcepts, parseIds } from "../src/merge.ts";
import { DIALECTS, type Entry, type Issue, type SourceFile } from "../src/model.ts";
import { readWorkbook } from "../src/raw/spreadsheet.ts";

const ROOT = join(dirname(new URL(import.meta.url).pathname), "..");
const RAW = join(ROOT, ".work/raw");
const DATA = join(ROOT, "data");
const REPORTS = join(ROOT, ".work/reports");
const IDS = join(DATA, "ids.tsv");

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

const dialectIndex = new Map(DIALECTS.map((d, i) => [d.id, i]));

function sortEntries(list: Entry[]): Entry[] {
  return list.sort((a, b) => a.level - b.level || compareCodes(a.code, b.code) || dialectIndex.get(a.dialect)! - dialectIndex.get(b.dialect)!);
}

function main(): void {
  const years = process.argv.slice(2).filter((a) => /^\d{3}$/.test(a));
  if (years.length === 0) years.push("115");
  const manifest = readTsv<ManifestRow>(join(RAW, "manifest.tsv"));
  const ids = existsSync(IDS) ? parseIds(readFileSync(IDS, "utf8")) : [];

  for (const year of years) {
    const files = manifest.filter((m) => m.year === year && /\.(ods|xlsx?)$/i.test(m.saved_path));
    const issues: Issue[] = [];
    const entries: Entry[] = [];
    const sources: SourceFile[] = [];
    for (const f of files) {
      for (const sheet of readWorkbook(readFileSync(join(RAW, f.saved_path)))) {
        const res = extractSheet(Number(year), f.saved_path, sheet);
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
      if (seen.has(k)) issues.push({ where: `${e.dialect} ${e.code}`, kind: "duplicate code", detail: `level ${e.level}: ${e.raw.headword}` });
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

    // Private-use characters are kept as published until a mapping table exists.
    const pua = new Map<string, number>();
    for (const e of entries) {
      for (const ch of JSON.stringify(e)) {
        const cp = ch.codePointAt(0)!;
        if ((cp >= 0xe000 && cp <= 0xf8ff) || cp >= 0xf0000) pua.set(ch, (pua.get(ch) ?? 0) + 1);
      }
    }
    for (const [ch, n] of pua) issues.push({ where: "all", kind: "private-use char", detail: `U+${ch.codePointAt(0)!.toString(16).toUpperCase()} ×${n}` });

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
}

main();
