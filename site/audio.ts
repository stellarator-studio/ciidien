/**
 * Playing the 客委會 recordings, cut into one file per reading and per example on the audio sites
 * (src/audio.ts clipUrl): a ▶ button beside a reading or an example names its clips, played one
 * after another (an example read once per place: 四縣 苗栗 then 六堆或美濃). One player for the page:
 * another button stops the one playing; the same button again stops it. A clip that does not load
 * marks its button. As set on the 設定 page (site/prefs.ts playPrefs): slower, several times through
 * or until stopped, a pause after each clip to say it after it (跟讀).
 */
import { clipReaders, clipUrl, spokenReadings } from "../src/audio.ts";
import type { DialectId } from "../src/model.ts";
import { hanziLength, pinyinAlternatives } from "../src/notation.ts";
import type { DetailEntry, IndexWord } from "../src/site-data.ts";
import { conceptDetail, conceptsOf, dialectId, idx, readingIn } from "./data.ts";
import { esc } from "./html.ts";
import { PLAY_RATES, PLAY_TIMES, playPrefs, savePlayPrefs, type PlayPrefs } from "./prefs.ts";

/** A clip's address. */
export interface Clip {
  url: string;
}

/** The clips of some entries of one dialect: reading → its clip, from the first entry reading it. */
export type Recordings = Map<string, Clip>;

const formsOf = (e: DetailEntry) => e[1].map(([hanzi, pinyin, variety, syn]) => ({ hanzi, pinyin, variety: variety || undefined, synonym: !!syn }));

/** The clips of the readings of the entries `es` ([concept index, entry], of one dialect). */
export function recordingsOf(es: [number, DetailEntry][]): Recordings {
  const byReading: Recordings = new Map();
  for (const [ci, e] of es) {
    const has = e[7]?.[0];
    if (!has) continue;
    const [level, code] = idx.concepts[ci]!;
    spokenReadings(formsOf(e)).forEach((r, i) => {
      if (has & (1 << i) && !byReading.has(r)) byReading.set(r, { url: clipUrl(idx.year, dialectId(e[0]) as DialectId, level, code, `w${i}`) });
    });
  }
  return byReading;
}

/** The clips of a form's reading (each of its 「/」 alternatives that has one). */
export const clipsOf = (recs: Recordings | undefined, hanzi: string, pinyin: string): Clip[] =>
  recs && pinyin ? pinyinAlternatives(pinyin, hanziLength(hanzi)).flatMap((r) => recs.get(r) ?? []) : [];

/**
 * The clips of word `w` read in dialect `d`: of its reading there (readingIn), else of its other
 * readings there, from the entries of its concepts (and those where it is another wording) in `d`.
 */
export async function wordClips(w: IndexWord, d: number): Promise<Clip[]> {
  const cis = [...new Set([...conceptsOf(w), ...(w[7] ?? [])])];
  const details = await Promise.all(cis.map(conceptDetail));
  const recs = recordingsOf(cis.flatMap((ci, k) => details[k]!.filter((e) => e[0] === d).map((e): [number, DetailEntry] => [ci, e])));
  const main = readingIn(w, d);
  const others = w[3].filter(([x, p]) => x === d && p !== main).map(([, p]) => p);
  for (const p of [main, ...others]) {
    const clips = clipsOf(recs, w[1], p);
    if (clips.length) return clips;
  }
  return [];
}

/** A time an example is read: who reads it (clipReaders; "" not known) and the clip. */
export type Reading = [string, Clip];

/**
 * Each time example `i` of concept `ci` in dialect `d` is read (`times`: bit n for the n-th), by
 * `readers` (clipReaders).
 */
export const readingsOf = (ci: number, d: DialectId, i: number, times: number, readers: string[]): Reading[] => {
  const [level, code] = idx.concepts[ci]!;
  return [0, 1, 2, 3].filter((n) => times & (1 << n)).map((n) => [readers[n] ?? "", { url: clipUrl(idx.year, d, level, code, n ? `e${i}-${n}` : `e${i}`) }]);
};

/** Each time example `i` of entry `e` (of concept `ci`) is read. */
export function exampleReadings(ci: number, e: DetailEntry, i: number): Reading[] {
  const d = dialectId(e[0]) as DialectId;
  return readingsOf(ci, d, i, e[7]?.[1][i] ?? 0, clipReaders(d, formsOf(e)));
}

const ICON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path class="wave" d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"/></svg>`;

/**
 * A ▶ button playing `clips`, named `label` for screen readers and on hover, `text` beside the icon
 * (a place); none without clips.
 */
export const playButton = (clips: Clip[], label: string, cls = "", text = "") =>
  clips.length
    ? `<button type="button" class="play${cls ? ` ${cls}` : ""}${text ? " lab" : ""}" data-clips="${esc(JSON.stringify(clips.map((c) => c.url)))}" title="${esc(label)}" aria-label="${esc(label)}">${ICON}${text ? `<span>${esc(text)}</span>` : ""}</button>`
    : "";

/**
 * A ▶ that plays other ▶ buttons one after another, as if each were clicked when the one before had
 * finished: those matching `selector` inside its closest `[data-seq-root]`. Each is marked playing and
 * sends PLAYED in its turn; 播放 counts for each, and 重複到按停 goes round them all.
 */
export const playAllButton = (selector: string, label: string, cls: string, text: string) =>
  `<button type="button" class="play lab ${cls}" data-seq="${esc(selector)}" title="${esc(label)}" aria-label="${esc(label)}">${ICON}<span>${esc(text)}</span></button>`;

/** Sent on a ▶ button (bubbling) when its clips have all played through, not stopped. */
export const PLAYED = "ciidien:played";

let player: HTMLAudioElement | undefined;
let current: HTMLButtonElement | undefined;
/** The button's clips, those of this time through still to play, and how it plays (site/prefs.ts). */
let clips: string[] = [];
let queue: string[] = [];
let prefs: PlayPrefs = playPrefs();
/** Times through still to start after this one (Infinity: until stopped). */
let again = 0;
let pauseTimer: number | undefined;
/** A 全部播放 playing (playAllButton): it, and the ▶ buttons after `current` still to play. */
let seqButton: HTMLButtonElement | undefined;
let seqAll: HTMLButtonElement[] = [];
let seqLeft: HTMLButtonElement[] = [];

/** A 全部播放's words: 「停止播放」 while it plays, its own again after. */
function seqLabel(b: HTMLButtonElement, playing: boolean) {
  const span = b.querySelector("span");
  if (!span) return;
  b.dataset.text ??= span.textContent ?? "";
  b.dataset.label ??= b.ariaLabel ?? "";
  span.textContent = playing ? "停止播放" : b.dataset.text;
  b.title = b.ariaLabel = playing ? "停止播放" : b.dataset.label;
}

function stop() {
  clearTimeout(pauseTimer);
  player?.pause();
  current?.classList.remove("playing");
  if (seqButton) {
    seqButton.classList.remove("playing");
    seqLabel(seqButton, false);
  }
  current = seqButton = undefined;
  seqAll = seqLeft = [];
  queue = [];
}

/** `b`'s clips from the first, as many times through as 播放 says (once each round of a 全部播放 played until stopped). */
function start(b: HTMLButtonElement) {
  current = b;
  b.classList.add("playing");
  again = prefs.times ? prefs.times - 1 : seqButton ? 0 : Infinity;
  clips = JSON.parse(b.dataset.clips ?? "[]") as string[];
  queue = [...clips];
}

/** A 全部播放's next ▶ (round again when played until stopped), true; or false at the end. */
function seqNext(): boolean {
  if (!seqButton) return false;
  if (!seqLeft.length && !prefs.times) seqLeft = [...seqAll];
  const b = seqLeft.shift();
  if (!b || !b.isConnected) return false;
  current?.classList.remove("playing");
  start(b);
  b.closest("li")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  return true;
}

function next() {
  const p = player!;
  const url = queue.shift();
  if (!url) return stop();
  p.src = url;
  // A new src resets playbackRate to defaultPlaybackRate.
  p.defaultPlaybackRate = p.playbackRate = prefs.rate;
  p.play().catch((err: unknown) => {
    if ((err as Error).name !== "AbortError") failed();
  });
}

/** Longest pause after a clip for 跟讀 (s). */
const MAX_PAUSE = 10;
/** The silence between two words of a 全部播放 (s), or the 跟讀 pause if longer. */
const WORD_GAP = 1.2;

/**
 * A clip played through: the next one, after a pause as long as it when 跟讀 is on; at the end of the
 * clips, PLAYED, and the clips again while times through are left.
 */
function ended() {
  let gap = 0;
  if (!queue.length) {
    current?.dispatchEvent(new Event(PLAYED, { bubbles: true }));
    if (!current) return stop();
    if (again-- > 0) queue = [...clips];
    else if (seqNext()) gap = WORD_GAP;
    else return stop();
  }
  const pause = prefs.pause ? Math.min(Number.isFinite(player!.duration) ? player!.duration / prefs.rate : 1, MAX_PAUSE) : 0;
  const wait = Math.max(gap, pause);
  if (!wait) return next();
  pauseTimer = window.setTimeout(next, wait * 1000);
}

/** The button's clip did not load (no network, or not on the audio site). */
function failed() {
  const b = current;
  stop();
  if (!b) return;
  b.classList.add("failed");
  b.disabled = true;
  b.title = b.ariaLabel = "無法播放：連不上音檔網站，或沒有網路";
}

/** Plays a ▶ button's clips when it is clicked. Once, at start-up. */
export function setupAudio() {
  document.addEventListener("click", (ev) => {
    const b = (ev.target as Element).closest<HTMLButtonElement>("button.play");
    if (!b) return;
    ev.preventDefault();
    const same = b === current || b === seqButton;
    stop();
    if (same) return;
    if (!player) {
      player = new Audio();
      player.preload = "auto";
      player.addEventListener("ended", ended);
      player.addEventListener("error", failed);
    }
    prefs = playPrefs();
    if (b.dataset.seq !== undefined) {
      const root = b.closest("[data-seq-root]") ?? document;
      seqAll = [...root.querySelectorAll<HTMLButtonElement>(b.dataset.seq)].filter((x) => x !== b && !x.disabled);
      if (!seqAll.length) return;
      seqButton = b;
      b.classList.add("playing");
      seqLabel(b, true);
      seqLeft = seqAll.slice(1);
      start(seqAll[0]!);
      seqAll[0]!.closest("li")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    } else start(b);
    next();
  });
}

const rateName = (r: number) => (r === 1 ? "原速" : `${r} 倍`);
const timesName = (n: number) => (n ? `${n} 遍` : "重複到按停");

/** How the recordings play (設定's 錄音, the 學習 page's panel): speed, times through, 跟讀 pause; a row of buttons each, the one in force pressed. Inside a `.set-plays`. */
export function playChoicesHtml(): string {
  const p = playPrefs();
  const row = <K extends keyof PlayPrefs>(key: K, label: string, values: PlayPrefs[K][], name: (v: PlayPrefs[K]) => string) =>
    `<nav class="levels set-play" aria-label="${esc(label)}"><span class="set-label">${esc(label)}</span>${values
      .map((v) => `<button type="button" data-key="${key}" data-v="${String(v)}" aria-pressed="${p[key] === v}">${esc(name(v))}</button>`)
      .join("")}</nav>`;
  return [
    row("rate", "速度", PLAY_RATES, rateName),
    row("times", "播放", PLAY_TIMES, timesName),
    row("pause", "跟讀", [false, true], (v) => (v ? "每段後停頓" : "不停頓")),
  ].join("");
}

/**
 * Button `b` clicked: one of playChoicesHtml's? Then its choice saved, every `.set-plays` on the page
 * redrawn, and what is playing goes on so: the speed at once, 播放 and 跟讀 from the next ▶.
 */
export function pickPlayChoice(b: HTMLButtonElement): boolean {
  if (!b.closest(".set-play")) return false;
  const v = b.dataset.v!;
  savePlayPrefs({ [b.dataset.key!]: v === "true" ? true : v === "false" ? false : Number(v) });
  document.querySelectorAll(".set-plays").forEach((x) => (x.innerHTML = playChoicesHtml()));
  prefs = playPrefs();
  if (player) player.defaultPlaybackRate = player.playbackRate = prefs.rate;
  return true;
}

const SLIDERS = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" fill="none" /><circle cx="15" cy="7" r="2.2" fill="none" stroke="currentColor" stroke-width="1.8" /><circle cx="9" cy="17" r="2.2" fill="none" stroke="currentColor" stroke-width="1.8" /></svg>`;

/** A button by a 全部播放 opening how the recordings play (playChoicesHtml) in a dropdown under it; setupPlayChoices opens and closes it. */
export const playChoicesButton = () =>
  `<span class="play-set"><button type="button" class="play-set-btn" aria-expanded="false" aria-label="錄音設定" title="錄音設定：速度、播放遍數、跟讀停頓">${SLIDERS}</button><span class="play-pop" hidden><span class="play-pop-title">錄音</span><span class="set-plays">${playChoicesHtml()}</span></span></span>`;

/** playChoicesButton's dropdowns: opened and closed by their button, closed by a click elsewhere or Escape; their choices picked. Once, at start-up. */
export function setupPlayChoices() {
  const close = (except?: Element) =>
    document.querySelectorAll<HTMLElement>(".play-set").forEach((s) => {
      if (s === except) return;
      s.querySelector<HTMLElement>(".play-pop")!.hidden = true;
      s.querySelector(".play-set-btn")!.setAttribute("aria-expanded", "false");
    });
  document.addEventListener("click", (ev) => {
    const t = ev.target as Element;
    const set = t.closest?.<HTMLElement>(".play-set");
    if (set && t.closest(".play-pop")) {
      const choice = t.closest<HTMLButtonElement>(".set-play button");
      if (choice) pickPlayChoice(choice);
      return;
    }
    close(set ?? undefined);
    const b = t.closest?.<HTMLButtonElement>(".play-set-btn");
    if (!b || !set) return;
    const pop = set.querySelector<HTMLElement>(".play-pop")!;
    pop.hidden = !pop.hidden;
    b.setAttribute("aria-expanded", String(!pop.hidden));
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") close();
  });
}
