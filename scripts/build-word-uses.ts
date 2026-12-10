/**
 * site/public/data/uses.json: how many of the latest year's examples of each dialect use each word,
 * as the site splits them into words and links them (site/examples.ts wordUses): for 「例句用到」 on
 * the entry page and the 學習 page's 依例句次數 order. After scripts/build-site-data.ts; kept when
 * neither the data nor the code splitting the examples changed.
 *
 *   uses.json  { key, dialects: [ID step, examples, ID step, examples, …][] } (by dialect index; word IDs in
 *              order, each written as its step from the one before, the first from 0)
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { unpackIndex, type PackedIndex } from "../src/pack-index.ts";
import type { SiteExample } from "../src/site-data.ts";
import { useIndex } from "../site/data.ts";
import { wordUses } from "../site/examples.ts";

const ROOT = join(dirname(new URL(import.meta.url).pathname), "..");
const DATA = join(ROOT, "site/public/data");
const OUT = join(DATA, "uses.json");

const inputs = ["site/public/data/index.json", "site/public/data/examples.json", "site/analyze.ts", "site/examples.ts", "site/data.ts", "scripts/build-word-uses.ts"];
const hash = createHash("sha256");
for (const f of inputs) hash.update(readFileSync(join(ROOT, f)));
const key = hash.digest("hex").slice(0, 16);

if (existsSync(OUT) && (JSON.parse(readFileSync(OUT, "utf8")) as { key?: string }).key === key) {
  console.log("uses.json: nothing changed, kept");
} else {
  const started = performance.now();
  const index = unpackIndex(JSON.parse(readFileSync(join(DATA, "index.json"), "utf8")) as PackedIndex);
  useIndex(index);
  const examples = JSON.parse(readFileSync(join(DATA, "examples.json"), "utf8")) as SiteExample[];
  const uses = wordUses(examples, index.dialects.length);
  const steps = uses.map((pairs) => pairs.flatMap(([id, n], i) => [id - (pairs[i - 1]?.[0] ?? 0), n]));
  writeFileSync(OUT, JSON.stringify({ key, dialects: steps }));
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  console.log(`uses.json: ${uses.map((u, d) => `${index.dialects[d]!.name} ${u.length}`).join("、")} words (${seconds} s)`);
}
