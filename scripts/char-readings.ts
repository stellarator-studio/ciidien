/**
 * Readings of single hanzi (src/char-readings.ts) from one year's lists, for review:
 *
 *   npm run char-readings [-- <year>]       (default: the latest snapshot)
 *
 * writes .work/reports/char-readings-<year>/
 *   <dialect>.tsv   variety, hanzi, reading, words (distinct written forms read so), examples
 *   skipped.tsv     forms not split, with the reason
 *   summary.md      per dialect and variety: hanzi, hanzi with several readings; readings only
 *                   one word has while another reading has many (worth a look)
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { charReadings, readingsKey, type ReadingSource } from "../src/char-readings.ts";
import { DIALECTS, LEVELS, VARIETIES, type Entry } from "../src/model.ts";
import { toneless } from "../src/notation.ts";

const ROOT = join(dirname(new URL(import.meta.url).pathname), "..");
const SNAP = join(ROOT, "data/snapshots");
const year = process.argv[2] ?? readdirSync(SNAP).filter((y) => /^\d{3}$/.test(y)).sort().at(-1)!;
const OUT = join(ROOT, ".work/reports", `char-readings-${year}`);

const entries = DIALECTS.flatMap((d) =>
  readFileSync(join(SNAP, year, `${d.id}.jsonl`), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Entry),
);
const { readings, skipped } = charReadings(entries);

/** Distinct written forms (hanzi and reading), in list order. */
const words = (ss: ReadingSource[]) => [...new Map(ss.map((s) => [`${s.form.hanzi} ${s.form.pinyin}`, s])).values()];
const where = (s: ReadingSource) => `${LEVELS[s.entry.level]} ${s.entry.code}`;
/** 「發燒 fadˋ shauˇ（基礎級 1-1）」 */
const example = (s: ReadingSource) => `${s.form.hanzi} ${s.form.pinyin}（${where(s)}）`;

mkdirSync(OUT, { recursive: true });
const summary: string[] = [`# ${year} 年度 單字讀音`, "", `從各腔詞條的每個說法逐字對齊漢字與音節。未拆：${skipped.length} 個說法（skipped.tsv）。`, ""];
const odd: string[] = [];
for (const d of DIALECTS) {
  const rows = ["variety\thanzi\treading\twords\texamples"];
  summary.push(`## ${d.name}`, "", "| 地方 | 字數 | 多讀音字 | 只差聲調 |", "|---|---|---|---|");
  for (const v of ["", ...(VARIETIES[d.id] ?? []).flatMap((x) => x.forms.filter((f) => !f.includes("、")))]) {
    const table = readings.get(readingsKey(d.id, v));
    if (!table) continue;
    let multi = 0;
    let toneOnly = 0;
    for (const [c, byReading] of [...table].sort(([a], [b]) => a.localeCompare(b))) {
      const rs = [...byReading].map(([r, ss]) => [r, words(ss)] as const).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
      for (const [r, ws] of rs) rows.push([v, c, r, ws.length, ws.slice(0, 5).map(example).join("；")].join("\t"));
      if (rs.length < 2) continue;
      multi++;
      if (new Set(rs.map(([r]) => toneless(r))).size === 1) toneOnly++;
      // A reading only one word has, against one many words have: maybe a slip in the list.
      const [top] = rs;
      for (const [r, ws] of rs.slice(1))
        if (ws.length === 1 && top![1].length >= 10)
          odd.push(`| ${d.name}${v ? `・${v}` : ""} | ${c} | ${r}：${example(ws[0]!)} | ${top![0]}（${top![1].length} 詞） |`);
    }
    summary.push(`| ${v || "（基準）"} | ${table.size} | ${multi} | ${toneOnly} |`);
  }
  summary.push("");
  writeFileSync(join(OUT, `${d.id}.tsv`), rows.join("\n") + "\n");
}
summary.push(
  "## 值得一看：只有一個詞這樣讀，另一個讀音有 10 詞以上",
  "",
  `${odd.length} 筆（多半是文白異讀或變調前的本調，也可能是原表筆誤）。`,
  "",
  "| 腔・地方 | 字 | 少數讀音 | 多數讀音 |",
  "|---|---|---|---|",
  ...odd,
  "",
);
writeFileSync(join(OUT, "summary.md"), summary.join("\n"));
writeFileSync(
  join(OUT, "skipped.tsv"),
  ["dialect\tlevel\tcode\thanzi\tpinyin\treason\tdetail", ...skipped.map((s) => [s.entry.dialect, LEVELS[s.entry.level], s.entry.code, s.form.hanzi, s.form.pinyin, s.reason, s.detail].join("\t"))].join("\n") + "\n",
);
console.log(`${year}: ${[...readings.values()].reduce((n, t) => n + t.size, 0)} hanzi readings tables entries, ${skipped.length} forms skipped, ${odd.length} odd readings → ${OUT}`);
