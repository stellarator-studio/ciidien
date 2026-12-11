/**
 * What the reader has done on the 學習 page, kept in the browser: per place (a dialect, or one of
 * its local varieties) and per entry (entryKey: 「115:0:5-1」), the times it was listened to through
 * (its ▶, played to the end) and checked (✓). A check of the same entry again within COOLDOWN does
 * not count; a listening always does.
 */

/** What is counted. */
export type Action = "listen" | "check";

/** One entry's times (ms since 1970): l listened to, k checked. */
export interface EntryLog {
  l?: number[];
  k?: number[];
}

/** place → entry key → its times. */
export type LearnLog = Record<string, Record<string, EntryLog>>;

const STORE = "ciidien.learn";
/** A check of the same entry within this (ms) counts once. */
export const COOLDOWN = 3 * 60 * 60 * 1000;

const field = (a: Action) => (a === "listen" ? "l" : "k");

/** A place's key: 「sixian/1」 for 四縣 六堆, 「hailu/0」. */
export const placeKey = (dialect: string, v: number) => `${dialect}/${v}`;

/**
 * Action `a` on entry `key` of `place` at `now`, added to `log` unless a check and the last check was
 * less than COOLDOWN ago. Whether it counted.
 */
export function addAction(log: LearnLog, place: string, key: string, a: Action, now: number): boolean {
  const entry = ((log[place] ??= {})[key] ??= {});
  const times = (entry[field(a)] ??= []);
  const last = times.at(-1);
  if (a === "check" && last !== undefined && now - last < COOLDOWN && now >= last) return false;
  times.push(now);
  return true;
}

/** How many times entry `key` of `place` had action `a`. */
export const countOf = (log: LearnLog, place: string, key: string, a: Action) => log[place]?.[key]?.[field(a)]?.length ?? 0;

/** A day as 「2026-12-10」, by the reader's clock. */
export function dayKey(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Each day's actions at `place`: day → [listened, checked]. */
export function dailyCounts(log: LearnLog, place: string): Map<string, [number, number]> {
  const out = new Map<string, [number, number]>();
  for (const e of Object.values(log[place] ?? {})) {
    for (const t of e.l ?? []) {
      const c = out.get(dayKey(t)) ?? [0, 0];
      c[0]++;
      out.set(dayKey(t), c);
    }
    for (const t of e.k ?? []) {
      const c = out.get(dayKey(t)) ?? [0, 0];
      c[1]++;
      out.set(dayKey(t), c);
    }
  }
  return out;
}

/** Learned: listened to through or checked, at least once. */
export const isLearned = (e: EntryLog | undefined) => !!(e?.l?.length || e?.k?.length);

/** How many of `keys` were learned at `place`; all its entries without `keys`. */
export function learnedCount(log: LearnLog, place: string, keys?: string[]): number {
  const mine = log[place] ?? {};
  return (keys ?? Object.keys(mine)).filter((k) => isLearned(mine[k])).length;
}

// ------------------------------------------------------------ the daily page

/**
 * Days from an entry's last day to its next review, by its steps: a day it was checked counts one
 * step, a day it was only listened to through half; a step more, a longer wait.
 */
export const INTERVALS = [1, 2, 4, 7, 15, 30, 60];

/** Whole days from day `a` to day `b`, by the reader's calendar (a day's own hours do not count). */
function daysBetween(a: number, b: number): number {
  const day = (t: number) => {
    const d = new Date(t);
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  };
  return Math.round((day(b) - day(a)) / 86400000);
}

/** An entry's steps (INTERVALS). */
export function stepsOf(e: EntryLog | undefined): number {
  const checked = new Set((e?.k ?? []).map(dayKey));
  let steps = checked.size;
  for (const d of new Set((e?.l ?? []).map(dayKey))) if (!checked.has(d)) steps += 0.5;
  return steps;
}

/**
 * How far an entry is into its wait at `now`, in waits (INTERVALS by its steps): 1 or more, due for
 * review; undefined, never learned.
 */
export function overdue(e: EntryLog | undefined, now: number): number | undefined {
  if (!isLearned(e)) return undefined;
  const steps = stepsOf(e);
  const wait = INTERVALS[Math.min(Math.max(Math.ceil(steps) - 1, 0), INTERVALS.length - 1)]!;
  return daysBetween(Math.max(...(e!.l ?? []), ...(e!.k ?? [])), now) / wait;
}

/** Whether entry `e` had an action on the day of `now`. */
export const doneOn = (e: EntryLog | undefined, now: number) => [...(e?.l ?? []), ...(e?.k ?? [])].some((t) => dayKey(t) === dayKey(now));

/** A word of the daily list: its key, and why it is there: 1 due for review, 0 new, 2 learned and not due yet. */
export type DailyItem = [string, 0 | 1 | 2];

/**
 * The daily list at a place whose records are `log`, every word once: the due reviews among `all`
 * (most overdue first, the fewer steps first among the same), then the new entries of `fresh` in its
 * order, then the rest of `all` learned and not due yet (the nearest their review first).
 */
export function dailyOrder(log: Record<string, EntryLog>, all: string[], fresh: string[], now: number): DailyItem[] {
  const learned = all.flatMap((k) => {
    const o = overdue(log[k], now);
    return o === undefined ? [] : [{ k, o, s: stepsOf(log[k]) }];
  });
  learned.sort((a, b) => b.o - a.o || a.s - b.s);
  const out: DailyItem[] = learned.filter((x) => x.o >= 1).map(({ k }): DailyItem => [k, 1]);
  const has = new Set(learned.map(({ k }) => k));
  for (const k of fresh) if (!has.has(k) && !isLearned(log[k])) (out.push([k, 0]), has.add(k));
  for (const { k, o } of learned) if (o < 1) out.push([k, 2]);
  return out;
}

/** How many words a page of the daily list has: 5 to 50. */
export const DAILY_SIZES = [5, 10, 15, 20, 25, 30, 40, 50];
export const DAILY_SIZE = 10;

/** The daily list as made on a day: the day, the level its new entries come from, its words, the page last shown. */
export interface DailyList {
  day: string;
  lv: number;
  items: DailyItem[];
  pg?: number;
}

// ------------------------------------------------------------ in the browser

export function loadLog(): LearnLog {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) ?? "{}") as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as LearnLog) : {};
  } catch {
    return {};
  }
}

function saveLog(log: LearnLog) {
  try {
    localStorage.setItem(STORE, JSON.stringify(log));
  } catch {
    // Storage full or off: not kept.
  }
}

/** Action `a` on entry `key` of `place`, now; whether it counted (COOLDOWN). */
export function record(place: string, key: string, a: Action): boolean {
  const log = loadLog();
  const counted = addAction(log, place, key, a, Date.now());
  if (counted) saveLog(log);
  return counted;
}

/** Everything done at `place` forgotten. */
export function clearPlace(place: string) {
  const log = loadLog();
  delete log[place];
  saveLog(log);
  const daily = loadDaily();
  if (daily[place]) {
    delete daily[place];
    try {
      localStorage.setItem(DAILY_STORE, JSON.stringify(daily));
    } catch {
      // not kept
    }
  }
}

/** The 學習 page as last left: its address, unfolded sections (by order) and scroll. */
export interface LearnView {
  href: string;
  open: number[];
  y: number;
}

const VIEW_STORE = "ciidien.learnView";

export function savedView(): LearnView | undefined {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_STORE) ?? "null") as LearnView | null;
    return v && typeof v.href === "string" && Array.isArray(v.open) && typeof v.y === "number" ? v : undefined;
  } catch {
    return undefined;
  }
}

export function saveView(v: LearnView) {
  try {
    localStorage.setItem(VIEW_STORE, JSON.stringify(v));
  } catch {
    // not kept
  }
}

const PLACE_STORE = "ciidien.learnPlace";

/** The place last chosen on the 學習 page: [dialect, variety]. */
export function savedPlace(): [number, number] | undefined {
  try {
    const v = JSON.parse(localStorage.getItem(PLACE_STORE) ?? "null") as unknown;
    return Array.isArray(v) && v.length === 2 && v.every((x) => Number.isInteger(x)) ? [v[0] as number, v[1] as number] : undefined;
  } catch {
    return undefined;
  }
}

export function savePlace(d: number, v: number) {
  try {
    localStorage.setItem(PLACE_STORE, JSON.stringify([d, v]));
  } catch {
    // not kept
  }
}

const DAILY_STORE = "ciidien.learnDaily";
const DAILY_SIZE_STORE = "ciidien.learnDailySize";
const LEARN_MODE_STORE = "ciidien.learnMode";

/** The daily lists kept: place → its list as last made. */
function loadDaily(): Record<string, DailyList> {
  try {
    const v = JSON.parse(localStorage.getItem(DAILY_STORE) ?? "{}") as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, DailyList>) : {};
  } catch {
    return {};
  }
}

/** `place`'s daily list as last made (todayList checks its day). */
export function dailyList(place: string): DailyList | undefined {
  const x = loadDaily()[place];
  return x && typeof x.day === "string" && Array.isArray(x.items) ? x : undefined;
}

/** `place`'s daily list kept. */
export function saveDailyList(place: string, list: DailyList) {
  const all = loadDaily();
  all[place] = list;
  try {
    localStorage.setItem(DAILY_STORE, JSON.stringify(all));
  } catch {
    // not kept
  }
}

/** 學習模式: the daily list of the place learnt first on the home page. */
export const learnMode = () => localStorage.getItem(LEARN_MODE_STORE) === "1";
export function saveLearnMode(on: boolean) {
  try {
    if (on) localStorage.setItem(LEARN_MODE_STORE, "1");
    else localStorage.removeItem(LEARN_MODE_STORE);
  } catch {
    // not kept
  }
}

/** How many words a page of the daily list has (DAILY_SIZES). */
export function dailySize(): number {
  const n = Number(localStorage.getItem(DAILY_SIZE_STORE));
  return DAILY_SIZES.includes(n) ? n : DAILY_SIZE;
}

export function saveDailySize(n: number) {
  try {
    localStorage.setItem(DAILY_SIZE_STORE, String(n));
  } catch {
    // not kept
  }
}
