/**
 * Playing the 客委會 recordings (src/audio.ts) from 哈客網路學院: a ▶ button beside a reading or an
 * example names its clips (a recording, or a part of one: one reading of a headword recording that
 * reads several), played one after another. One player for the page: another button stops the one
 * playing; the same button again stops it. A recording that does not load marks its button.
 */
import { audioUrl, exampleSuffix, spokenReadings } from "../src/audio.ts";
import { hanziLength, pinyinAlternatives } from "../src/notation.ts";
import type { DetailEntry } from "../src/site-data.ts";
import { dialectId, idx } from "./data.ts";
import { esc } from "./html.ts";

/** A recording, or the part of it from `start` to `end` (seconds). */
export interface Clip {
  url: string;
  start?: number;
  end?: number;
}

/** The recordings of some entries of one dialect, for its readings. */
export interface Recordings {
  /** reading → its clip, from the first entry reading it */
  byReading: Map<string, Clip>;
  /** recordings of several readings not split: played whole */
  whole: Clip[];
}

/** The recordings of the entries `es` ([concept index, entry], of one dialect). */
export function recordingsOf(es: [number, DetailEntry][]): Recordings {
  const byReading = new Map<string, Clip>();
  const whole: Clip[] = [];
  for (const [ci, e] of es) {
    const [level, code] = idx.concepts[ci]!;
    const url = audioUrl(idx.year, dialectId(e[0]), level, code);
    const rec = e[7];
    if (!url || rec === 0) continue;
    const readings = spokenReadings(e[1].map(([hanzi, pinyin, variety, syn]) => ({ hanzi, pinyin, variety: variety || undefined, synonym: !!syn })));
    if (readings.length === 1) {
      if (!byReading.has(readings[0]!)) byReading.set(readings[0]!, { url });
    } else if (Array.isArray(rec)) {
      readings.forEach((r, i) => byReading.has(r) || byReading.set(r, { url, start: rec[2 * i], end: rec[2 * i + 1] }));
    } else if (readings.length > 1 && !whole.some((c) => c.url === url)) whole.push({ url });
  }
  return { byReading, whole };
}

/** The clips of a form's reading (each of its 「/」 alternatives that has one). */
export const clipsOf = (recs: Recordings | undefined, hanzi: string, pinyin: string): Clip[] =>
  recs && pinyin ? pinyinAlternatives(pinyin, hanziLength(hanzi)).flatMap((r) => recs.byReading.get(r) ?? []) : [];

/** The example recording of example `i` of an entry's `count`, if there is one. */
export function exampleClip(ci: number, d: number, count: number, i: number): Clip | undefined {
  const [level, code] = idx.concepts[ci]!;
  const suffix = exampleSuffix(level, count, i);
  const url = suffix && audioUrl(idx.year, dialectId(d), level, code, suffix);
  return url ? { url } : undefined;
}

const ICON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path class="wave" d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"/></svg>`;

/**
 * Whether the pages show the buttons. Off: 哈客網路學院 sends its recordings with
 * Cross-Origin-Resource-Policy: same-site, so browsers do not load them on this site.
 */
export const RECORDINGS_SHOWN = false;

/** A ▶ button playing `clips`, named `label` for screen readers and on hover; none without clips. */
export const playButton = (clips: Clip[], label: string, cls = "") =>
  RECORDINGS_SHOWN && clips.length
    ? `<button type="button" class="play${cls ? ` ${cls}` : ""}" data-clips="${esc(JSON.stringify(clips))}" title="${esc(label)}" aria-label="${esc(label)}">${ICON}</button>`
    : "";

let player: HTMLAudioElement | undefined;
let current: HTMLButtonElement | undefined;
let queue: Clip[] = [];
let clip: Clip | undefined;
let frame = 0;

function stop() {
  cancelAnimationFrame(frame);
  player?.pause();
  current?.classList.remove("playing");
  current = undefined;
  queue = [];
  clip = undefined;
}

/** Stop at the clip's end: timeupdate comes too seldom (every ¼ s) for the pauses between readings. */
function watch() {
  const p = player!;
  if (clip?.end !== undefined && p.currentTime >= clip.end) next();
  else if (!p.paused) frame = requestAnimationFrame(watch);
}

function next() {
  cancelAnimationFrame(frame);
  const p = player!;
  clip = queue.shift();
  if (!clip) {
    p.pause();
    current?.classList.remove("playing");
    current = undefined;
    return;
  }
  const start = clip.start ?? 0;
  if (p.src !== clip.url) p.src = clip.url;
  // Before the recording has loaded this sets where it starts; once loaded it seeks.
  p.currentTime = start;
  p.play().then(
    () => (frame = requestAnimationFrame(watch)),
    (err: unknown) => {
      if ((err as Error).name !== "AbortError") failed();
    },
  );
}

/** The button's recording did not load (not online, or no network). */
function failed() {
  const b = current;
  stop();
  if (!b) return;
  b.classList.add("failed");
  b.disabled = true;
  b.title = b.ariaLabel = "無法播放：哈客網路學院沒有這個錄音，或連不上網路";
}

/** Plays a ▶ button's clips when it is clicked. Once, at start-up. */
export function setupAudio() {
  document.addEventListener("click", (ev) => {
    const b = (ev.target as Element).closest<HTMLButtonElement>("button.play");
    if (!b) return;
    ev.preventDefault();
    const again = b === current;
    stop();
    if (again) return;
    if (!player) {
      player = new Audio();
      player.preload = "auto";
      player.addEventListener("ended", next);
      player.addEventListener("error", failed);
      // Seeking set before the recording loaded may be lost (Safari): set it again.
      player.addEventListener("loadedmetadata", () => {
        if (clip?.start !== undefined && Math.abs(player!.currentTime - clip.start) > 0.05) player!.currentTime = clip.start;
      });
    }
    current = b;
    b.classList.add("playing");
    queue = JSON.parse(b.dataset.clips ?? "[]") as Clip[];
    next();
  });
}
