/**
 * site/public/data/homophones.json: each word's homophones in each dialect and place, as the latest
 * lists read them (site/homophones.ts), for the 同音詞群 (site/groups.ts). After scripts/build-site-data.ts;
 * kept when neither the index nor the code working them out changed.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { unpackIndex, type PackedIndex } from "../src/pack-index.ts";
import { useIndex } from "../site/data.ts";
import { packHomophones } from "../site/homophones.ts";

const ROOT = join(dirname(new URL(import.meta.url).pathname), "..");
const DATA = join(ROOT, "site/public/data");
const OUT = join(DATA, "homophones.json");

const inputs = ["site/public/data/index.json", "site/homophones.ts", "site/data.ts", "src/notation.ts", "scripts/build-homophones.ts"];
const hash = createHash("sha256");
for (const f of inputs) hash.update(readFileSync(join(ROOT, f)));
const key = hash.digest("hex").slice(0, 16);

if (existsSync(OUT) && (JSON.parse(readFileSync(OUT, "utf8")) as { key?: string }).key === key) {
  console.log("homophones.json: nothing changed, kept");
} else {
  const started = performance.now();
  useIndex(unpackIndex(JSON.parse(readFileSync(join(DATA, "index.json"), "utf8")) as PackedIndex));
  const words = packHomophones();
  writeFileSync(OUT, JSON.stringify({ key, words }));
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  console.log(`homophones.json: ${words.length} words with homophones (${seconds} s)`);
}
