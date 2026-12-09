/**
 * Where each reading is in the 客委會 headword recordings of the latest year (src/audio.ts), for the
 * entries reading more than one:
 *
 *   npm run audio-segments -- fetch    download the recordings not yet in .work/raw/audio/<year>/
 *                                      (one at a time, a pause between; manifest.tsv: status, size,
 *                                      Last-Modified)
 *   npm run audio-segments -- detect   find their pauses with ffmpeg silencedetect
 *                                      (.work/raw/audio/<year>/silences.json, only files not done)
 *   npm run audio-segments [-- split]  split them (src/audio.ts splitRecording) → data/audio/<year>.tsv;
 *                                      the ones not split → .work/reports/audio-<year>.tsv
 *
 * data/audio/<year>.tsv: dialect, level, code, bytes (the recording's size, to notice a new
 * recording), then the readings and their times "start-end reading" joined by ";", empty when the
 * recording was not split, "missing" when there is none online. The recordings themselves stay in
 * .work/ (not published). The site plays the zips' recordings cut apart instead (scripts/audio-cut.py);
 * these were used to check those cuts.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { audioUrl, MAX_SPREAD, MIN_MARGIN, MIN_PER_SYLLABLE, spokenReadings, splitRecording, type Segment, type Silence } from "../src/audio.ts";
import { LEVELS, type Entry } from "../src/model.ts";
import { readSnapshot, snapshotYears } from "../src/snapshots.ts";
import { formatTsv, parseTsv } from "../src/tsv.ts";

const ROOT = join(dirname(new URL(import.meta.url).pathname), "..");
const SNAP = join(ROOT, "data/snapshots");
const year = snapshotYears(SNAP).at(-1)!;
const RAW = join(ROOT, ".work/raw/audio", year);
const MANIFEST = join(RAW, "manifest.tsv");
const SILENCES = join(RAW, "silences.json");
const OUT = join(ROOT, "data/audio", `${year}.tsv`);
const REPORT = join(ROOT, ".work/reports", `audio-${year}.tsv`);
const REVIEW = join(ROOT, ".work/reports", `audio-${year}-review.html`);
/** Split recordings on the review page, least sure first. */
const REVIEW_SPLIT = 300;
/** Recordings not split for pauses too alike, but split on the review page if the margin were this. */
const TRIAL_MARGIN = 1.2;
const PAUSE_MS = 300;
const UA = "Mozilla/5.0 (compatible; ciidien-audio-segments)";

const entries = readSnapshot(SNAP, year).filter((e) => spokenReadings(e.forms).length > 1);
const urlOf = (e: Entry) => audioUrl(Number(year), e.dialect, e.level, e.code)!;
const fileOf = (url: string) => join(RAW, url.split(`/${year}/`)[1]!);

type ManifestRow = { url: string; status: string; bytes: string; modified: string };
const MANIFEST_COLS = ["url", "status", "bytes", "modified"] as const;
const readManifest = () =>
  new Map(existsSync(MANIFEST) ? parseTsv<keyof ManifestRow>(readFileSync(MANIFEST, "utf8")).map((r) => [r.url, r] as const) : []);
const writeManifest = (m: Map<string, ManifestRow>) => writeFileSync(MANIFEST, formatTsv(MANIFEST_COLS, [...m.values()]));

async function fetchAll() {
  mkdirSync(RAW, { recursive: true });
  const manifest = readManifest();
  const todo = entries.map(urlOf).filter((u) => manifest.get(u)?.status !== "200" && manifest.get(u)?.status !== "404");
  console.log(`${entries.length} recordings, ${todo.length} to fetch`);
  let n = 0;
  for (const url of todo) {
    const res = await fetch(url, { headers: { "User-Agent": UA } });
    const row: ManifestRow = { url, status: String(res.status), bytes: "", modified: res.headers.get("last-modified") ?? "" };
    if (res.ok) {
      const buf = Buffer.from(await res.arrayBuffer());
      mkdirSync(dirname(fileOf(url)), { recursive: true });
      writeFileSync(fileOf(url), buf);
      row.bytes = String(buf.length);
    } else await res.arrayBuffer();
    manifest.set(url, row);
    if (++n % 100 === 0) {
      writeManifest(manifest);
      console.log(`${n}/${todo.length}`);
    }
    await new Promise((r) => setTimeout(r, PAUSE_MS));
  }
  writeManifest(manifest);
}

/** Pauses quieter than this, at least this long, are found. */
const NOISE = "-35dB";
const MIN_PAUSE = 0.08;

function detect() {
  const done: Record<string, { duration: number; silences: Silence[] }> = existsSync(SILENCES) ? JSON.parse(readFileSync(SILENCES, "utf8")) : {};
  const manifest = readManifest();
  let n = 0;
  for (const e of entries) {
    const url = urlOf(e);
    if (manifest.get(url)?.status !== "200" || done[url]) continue;
    const file = fileOf(url);
    // ffmpeg reports the pauses on stderr.
    const err = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-af", `silencedetect=noise=${NOISE}:d=${MIN_PAUSE}`, "-f", "null", "-"], { encoding: "utf8" }).stderr;
    const duration = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" }).trim());
    const starts = [...err.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) => Math.max(0, Number(m[1])));
    const ends = [...err.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
    done[url] = { duration, silences: starts.map((start, i) => ({ start, end: ends[i] ?? duration })) };
    if (++n % 200 === 0) {
      writeFileSync(SILENCES, JSON.stringify(done));
      console.log(`${n} detected`);
    }
  }
  writeFileSync(SILENCES, JSON.stringify(done));
  console.log(`${n} detected, ${Object.keys(done).length} in all`);
}

function split() {
  const manifest = readManifest();
  const silences: Record<string, { duration: number; silences: Silence[] }> = existsSync(SILENCES) ? JSON.parse(readFileSync(SILENCES, "utf8")) : {};
  const rows: Record<"dialect" | "level" | "code" | "bytes" | "segments", string | number>[] = [];
  const report: Record<"dialect" | "level" | "code" | "pinyin" | "readings" | "problem" | "margin" | "spread" | "url", string | number>[] = [];
  const counts = new Map<string, number>();
  const review: ReviewItem[] = [];
  const count = (k: string) => counts.set(k, (counts.get(k) ?? 0) + 1);
  for (const e of entries) {
    const url = urlOf(e);
    const m = manifest.get(url);
    const key = { dialect: e.dialect, level: e.level, code: e.code };
    if (m?.status === "404") {
      rows.push({ ...key, bytes: "", segments: "missing" });
      count("missing");
      continue;
    }
    const s = silences[url];
    if (!m || !s) {
      count("not fetched or detected yet");
      continue;
    }
    const readings = spokenReadings(e.forms);
    const r = splitRecording(readings, s.silences, s.duration);
    rows.push({ ...key, bytes: m.bytes, segments: r.segments.map((g) => `${g.start.toFixed(2)}-${g.end.toFixed(2)} ${g.reading}`).join(";") });
    count(r.problem ?? "split");
    const trial = r.problem === "pauses too alike" ? splitRecording(readings, s.silences, s.duration, TRIAL_MARGIN) : undefined;
    review.push({
      e,
      url,
      segments: trial && !trial.problem ? trial.segments : r.segments,
      problem: r.problem,
      trial: !!trial && !trial.problem,
      margin: r.margin,
      sure: Math.min(r.margin / MIN_MARGIN, MAX_SPREAD / r.spread, r.perSyllable / MIN_PER_SYLLABLE),
    });
    if (r.problem) {
      const f = (x: number) => (Number.isFinite(x) ? x.toFixed(2) : "inf");
      report.push({ ...key, pinyin: e.raw.pinyin, readings: readings.join(" | "), problem: r.problem, margin: f(r.margin), spread: f(r.spread), url });
    }
  }
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, formatTsv(["dialect", "level", "code", "bytes", "segments"], rows));
  mkdirSync(dirname(REPORT), { recursive: true });
  writeFileSync(REPORT, formatTsv(["dialect", "level", "code", "pinyin", "readings", "problem", "margin", "spread", "url"], report));
  writeFileSync(REVIEW, reviewPage(review));
  console.log(`${rows.length} recordings of several readings:`, Object.fromEntries(counts));
}

/**
 * A page to listen to the splits on (the recordings from .work/raw/audio): the split recordings
 * least sure first (REVIEW_SPLIT of them), then the ones not split.
 */
type ReviewItem = { e: Entry; url: string; segments: Segment[]; problem?: string; trial?: boolean; margin: number; sure: number };
function reviewPage(items: ReviewItem[]): string {
  const esc = (x: string) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  const rel = (url: string) => `../raw/audio/${year}/${url.split(`/${year}/`)[1]}`;
  const row = (x: (typeof items)[number]) => {
    const src = esc(rel(x.url));
    const segs = x.segments.map((g) => `<button data-src="${src}" data-start="${g.start}" data-end="${g.end}">${esc(g.reading)}</button>`).join(" ");
    return `<tr><td>${x.e.dialect} ${LEVELS[x.e.level]} ${x.e.code}</td><td>${esc(x.e.raw.headword)}<br><small>${esc(x.e.raw.pinyin)}</small></td><td>${x.trial ? `停頓比 ${x.margin.toFixed(2)}` : x.problem ? esc(x.problem) : x.sure.toFixed(2)}</td><td><button data-src="${src}">整段</button> ${segs}</td></tr>`;
  };
  const split = items.filter((x) => !x.problem).sort((a, b) => a.sure - b.sure).slice(0, REVIEW_SPLIT);
  const trial = items.filter((x) => x.trial).sort((a, b) => b.margin - a.margin);
  const unsplit = items.filter((x) => x.problem && !x.trial);
  return `<!DOCTYPE html><meta charset="utf-8"><title>錄音切段檢查 ${year}</title>
<style>body{font-family:system-ui,sans-serif;margin:1rem}td{border-top:1px solid #ddd;padding:.3rem .5rem;vertical-align:top}button{margin:.1rem}</style>
<h1>錄音切段檢查 ${year}</h1><p>確定度＝min(停頓比 ÷ ${MIN_MARGIN}, ${MAX_SPREAD} ÷ 語速比, 每音節最短有聲秒數 ÷ ${MIN_PER_SYLLABLE})，越小越不確定。每個按鈕播該讀音那一段。</p>
<h2>切了的，最不確定的 ${split.length} 個</h2><table>${split.map(row).join("")}</table>
<h2>停頓比 ${TRIAL_MARGIN}–${MIN_MARGIN}、目前沒切的 ${trial.length} 個（照最長的停頓試切，停頓比由高到低）</h2><table>${trial.map(row).join("")}</table>
<h2>其他沒切的 ${unsplit.length} 個（網站播整段）</h2><table>${unsplit.map(row).join("")}</table>
<script>
const a = new Audio(); let end = Infinity;
const watch = () => { if (a.currentTime >= end) a.pause(); else if (!a.paused) requestAnimationFrame(watch); };
document.addEventListener("click", (ev) => {
  const b = ev.target.closest("button"); if (!b) return;
  const src = new URL(b.dataset.src, location.href).href;
  if (a.src !== src) a.src = src;
  a.currentTime = Number(b.dataset.start ?? 0); end = Number(b.dataset.end ?? Infinity);
  a.play().then(() => requestAnimationFrame(watch), (e) => alert("無法播放：" + e.message));
});
</script>`;
}

const cmd = process.argv[2] ?? "split";
if (cmd === "fetch") await fetchAll();
else if (cmd === "detect") detect();
else if (cmd === "split") split();
else throw new Error(`unknown command ${cmd}: fetch, detect or split`);
