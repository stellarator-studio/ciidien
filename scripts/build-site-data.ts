/**
 * data/ (latest snapshot + ids.tsv) → site/public/data/
 *
 *   index.json            search index: concepts and merged words
 *   concepts/<n>.json     entry details, CHUNK concepts per file
 *
 * Runs in CI from committed data only (no raw files needed).
 */
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { groupConcepts, parseIds } from "../src/merge.ts";
import { DIALECTS, LEVELS, type Entry, type SourceFile } from "../src/model.ts";
import type { DetailChunk, DetailEntry, IndexConcept, IndexWord, SiteIndex } from "../src/site-data.ts";

const CHUNK = 100;
const ROOT = join(dirname(new URL(import.meta.url).pathname), "..");
const SNAP = join(ROOT, "data/snapshots");
const OUT = join(ROOT, "site/public/data");

const year = readdirSync(SNAP).filter((y) => /^\d{3}$/.test(y)).sort().at(-1);
if (!year) throw new Error("no snapshots in data/snapshots");

const entries: Entry[] = DIALECTS.flatMap((d) =>
  readFileSync(join(SNAP, year, `${d.id}.jsonl`), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Entry),
);
const sources = JSON.parse(readFileSync(join(SNAP, year, "sources.json"), "utf8")) as SourceFile[];
const ids = new Map(parseIds(readFileSync(join(ROOT, "data/ids.tsv"), "utf8")).map((r) => [r.key, r.id]));

const dIdx = new Map(DIALECTS.map((d, i) => [d.id, i]));
const concepts = groupConcepts(entries);
const categories = [...new Set(entries.map((e) => e.category).filter(Boolean))].sort((a, b) => parseInt(a) - parseInt(b) || a.localeCompare(b));
const catIdx = new Map(categories.map((c, i) => [c, i]));

const indexConcepts: IndexConcept[] = [];
const words: IndexWord[] = [];
const chunks: DetailChunk[] = [];

concepts.forEach((c, ci) => {
  const first = c.entries[0]!;
  indexConcepts.push([c.level, c.code, catIdx.get(first.category) ?? -1, first.gloss]);
  for (const w of c.words) {
    const id = ids.get(w.key);
    if (id === undefined) throw new Error(`no ID for ${w.key}; run npm run extract`);
    const readings: [number, string][] = [];
    const alt: [number, string][] = [];
    for (const e of c.entries.filter((e) => w.dialects.includes(e.dialect))) {
      const di = dIdx.get(e.dialect)!;
      for (const f of e.forms) {
        if (f.pinyin && !readings.some(([d, p]) => d === di && p === f.pinyin)) readings.push([di, f.pinyin]);
        if (f.hanzi !== w.hanzi && !alt.some(([d, h]) => d === di && h === f.hanzi)) alt.push([di, f.hanzi]);
      }
    }
    words.push([id, w.hanzi, ci, readings, alt]);
  }
  const detail: DetailEntry[] = c.entries.map((e) => [
    dIdx.get(e.dialect)!,
    e.forms.map((f) => [f.hanzi, f.pinyin, f.variety ?? "", f.synonym ? 1 : 0]),
    e.gloss,
    e.examples.map((x) => [x.text, x.translation, x.tag ?? ""]),
    e.pos,
    e.note,
    [e.raw.headword, e.raw.pinyin],
  ]);
  const n = Math.floor(ci / CHUNK);
  (chunks[n] ??= []).push(detail);
});

const index: SiteIndex = {
  year: Number(year),
  built: new Date().toISOString().slice(0, 10),
  dialects: DIALECTS.map((d) => ({ id: d.id, name: d.name })),
  levels: [...LEVELS],
  categories,
  chunkSize: CHUNK,
  sources: sources.map((s) => [dIdx.get(s.dialect)!, s.level, s.file, s.sheet]),
  concepts: indexConcepts,
  words,
};

rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, "concepts"), { recursive: true });
writeFileSync(join(OUT, "index.json"), JSON.stringify(index));
chunks.forEach((chunk, n) => writeFileSync(join(OUT, "concepts", `${n}.json`), JSON.stringify(chunk)));
console.log(`site data for ${year}: ${concepts.length} concepts, ${words.length} words, ${chunks.length} detail chunks`);
