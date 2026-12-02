/**
 * data/ (latest snapshot + ids.tsv) → site/public/data/
 *
 *   index.json            search index: concepts and merged words
 *   concepts/<n>.json     entry details, CHUNK concepts per file
 *
 * Retired word IDs (data/id-aliases.tsv) go into the index so old links still work.
 * Words listed in data/mapping/same-word.tsv (other wordings, or certified headwords of another
 * concept) are the same word as a certified headword: they are folded into it and their IDs
 * become aliases.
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
const aliases = readFileSync(join(ROOT, "data/id-aliases.tsv"), "utf8")
  .split("\n")
  .slice(1)
  .filter(Boolean)
  .map((l) => l.split("\t").slice(0, 2).map(Number) as [number, number]);

/** other-wording word ID → the certified word it is folded into */
const sameWord = new Map(
  readFileSync(join(ROOT, "data/mapping/same-word.tsv"), "utf8")
    .split("\n")
    .slice(1)
    .filter(Boolean)
    .map((l) => l.split("\t").slice(0, 2).map(Number) as [number, number]),
);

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
    for (const e of c.entries) {
      const di = dIdx.get(e.dialect)!;
      const head = w.dialects.includes(e.dialect);
      if (!head && !w.alternates.includes(e.dialect)) continue;
      for (const f of e.forms) {
        if (!head && f.hanzi !== w.hanzi) continue;
        if (f.pinyin && !readings.some(([d, p]) => d === di && p === f.pinyin)) readings.push([di, f.pinyin]);
        if (head && f.hanzi !== w.hanzi && !alt.some(([d, h]) => d === di && h === f.hanzi)) alt.push([di, f.hanzi]);
      }
    }
    const heads = w.dialects.map((d) => dIdx.get(d)!);
    const mentioned = w.mentionedBy.map((d) => dIdx.get(d)!);
    words.push(mentioned.length ? [id, w.hanzi, ci, readings, alt, heads, mentioned] : [id, w.hanzi, ci, readings, alt, heads]);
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

// Fold words into the certified word they equal (data/mapping/same-word.tsv): other wordings
// (also in, field 7) and certified headwords of another concept (also headword in, field 8).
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
  if (!dst[5].length || src[1] !== dst[1]) throw new Error(`same-word.tsv: ${from} ${src[1]} → ${to} ${dst[1]} must be the same hanzi, into a certified headword`);
  for (const r of src[3]) if (!dst[3].some(([d, p]) => d === r[0] && p === r[1])) dst[3].push(r);
  for (const a of src[4]) if (!dst[4].some(([d, h]) => d === a[0] && h === a[1])) dst[4].push(a);
  dst[6] ??= [];
  dst[7] ??= [];
  if (src[5].length) (dst[8] ??= []).push([src[2], src[5], src[6] ?? []]);
  else dst[7].push(src[2]);
  aliases.push([from, to]);
}
words.splice(0, words.length, ...words.filter((w) => !sameWord.has(w[0])));
for (const w of words) if (w[7]?.length === 0 && !w[8]) w.length = w[6]?.length ? 7 : 6;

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
  aliases,
};

rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, "concepts"), { recursive: true });
writeFileSync(join(OUT, "index.json"), JSON.stringify(index));
chunks.forEach((chunk, n) => writeFileSync(join(OUT, "concepts", `${n}.json`), JSON.stringify(chunk)));
console.log(`site data for ${year}: ${concepts.length} concepts, ${words.length} words, ${chunks.length} detail chunks`);
