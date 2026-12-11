/** The reader's choices kept in the browser: the dialect filter and local varieties, the words of the day, the words seen lately. */
import { dialectName, idx, varietyName } from "./data.ts";

const DIALECT_STORE = "ciidien.dialects";
const VARIETY_STORE = "ciidien.varieties";

/** Selected dialect filter (indices); empty = all dialects. */
export function selectedDialects(): Set<number> {
  try {
    const v = JSON.parse(localStorage.getItem(DIALECT_STORE) ?? "[]") as number[];
    return new Set(v.filter((d) => d >= 0 && d < idx.dialects.length));
  } catch {
    return new Set();
  }
}

function saveDialects(s: Set<number>) {
  localStorage.setItem(DIALECT_STORE, JSON.stringify([...s].sort()));
}

/**
 * Local varieties chosen on the search page, per selected dialect that has them (苗栗・六堆・美濃):
 * the search still filters by dialect, the results show these varieties' wordings and readings.
 * A dialect selected with none stored (chosen on the 分析 page) has its base variety.
 */
export function selectedVarieties(ds = selectedDialects()): Map<number, Set<number>> {
  let stored: Record<string, number[]> = {};
  try {
    stored = JSON.parse(localStorage.getItem(VARIETY_STORE) ?? "{}") as Record<string, number[]>;
  } catch {
    // Unreadable: the base varieties.
  }
  const out = new Map<number, Set<number>>();
  for (const d of ds) {
    const n = idx.varieties[d]?.length ?? 0;
    if (!n) continue;
    const vs = new Set((stored[d] ?? []).filter((v) => v >= 0 && v < n));
    out.set(d, vs.size ? vs : new Set([0]));
  }
  return out;
}

function saveVarieties(m: Map<number, Set<number>>) {
  localStorage.setItem(VARIETY_STORE, JSON.stringify(Object.fromEntries([...m].map(([d, vs]) => [d, [...vs].sort()]))));
}

/**
 * A dialect's button (v undefined) or one of its varieties' pressed, on the search page's filter, the
 * 設定 page or the 分析 page: in or out of the filter. A dialect stays selected while one of its varieties is.
 */
export function togglePlace(d: number, v?: number) {
  const s = selectedDialects();
  const vm = selectedVarieties(s);
  if (v === undefined) s.has(d) ? s.delete(d) : s.add(d);
  else {
    const vs = s.has(d) ? vm.get(d)! : new Set<number>();
    vs.has(v) ? vs.delete(v) : vs.add(v);
    if (vs.size) {
      s.add(d);
      vm.set(d, vs);
    } else {
      s.delete(d);
      vm.delete(d);
    }
  }
  saveDialects(s);
  saveVarieties(vm);
}

/** Whether the filter's button of dialect `d` (v undefined) or its variety `v` shows pressed. */
export function placePressed(d: number, v: number | undefined, ds = selectedDialects(), vm = selectedVarieties(ds)): boolean {
  return ds.has(d) && (v === undefined || vm.get(d)!.has(v));
}

/** Names of a selected dialect's chosen varieties (六堆、美濃), undefined when all of them are chosen. */
export function chosenPlaces(d: number, vm: Map<number, Set<number>>): string[] | undefined {
  const vs = vm.get(d);
  return vs && vs.size < (idx.varieties[d]?.length ?? 0) ? [...vs].sort((a, b) => a - b).map((v) => varietyName(d, v)) : undefined;
}

/** A selected dialect with its chosen varieties unless all: 「四縣（六堆）」. */
export function dialectScope(d: number, vm: Map<number, Set<number>>): string {
  const places = chosenPlaces(d, vm);
  return places ? `${dialectName(d)}（${places.join("、")}）` : dialectName(d);
}

const DAILY_STORE = "ciidien.daily";
/** How many words of the day the home page may list. */
export const DAILY_COUNTS = [1, 5, 10, 25];
const DAILY_DEFAULT = 5;

/** Words of the day the home page lists (one of DAILY_COUNTS). */
export function dailyCount(): number {
  const n = Number(localStorage.getItem(DAILY_STORE));
  return DAILY_COUNTS.includes(n) ? n : DAILY_DEFAULT;
}

export function saveDailyCount(n: number) {
  localStorage.setItem(DAILY_STORE, String(n));
}

const RECENT_STORE = "ciidien.recent";
/** Most words kept as seen lately. */
const RECENT_LIMIT = 10;

/** The words whose pages were opened lately (IDs), the latest first. */
export function recentWords(): number[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_STORE) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is number => Number.isInteger(x)) : [];
  } catch {
    return [];
  }
}

/** Word `id`'s page opened: it goes first among the recent words. */
export function addRecent(id: number) {
  const ids = [id, ...recentWords().filter((x) => x !== id)].slice(0, RECENT_LIMIT);
  try {
    localStorage.setItem(RECENT_STORE, JSON.stringify(ids));
  } catch {
    // Storage full or off: not kept.
  }
}

export function clearRecent() {
  localStorage.removeItem(RECENT_STORE);
}

const TIPS_STORE = "ciidien.homeTips";

/** The home page's 小技巧 shown (the default) or folded to their title. */
export const tipsShown = () => localStorage.getItem(TIPS_STORE) !== "hidden";

export function saveTipsShown(on: boolean) {
  try {
    if (on) localStorage.removeItem(TIPS_STORE);
    else localStorage.setItem(TIPS_STORE, "hidden");
  } catch {
    // Storage off: for this visit only.
  }
}

const PLAY_STORE = "ciidien.play";

/** How the recordings play (site/audio.ts): speed, how many times a ▶ plays through, a pause after each clip. */
export interface PlayPrefs {
  /** playback rate, one of PLAY_RATES */
  rate: number;
  /** times through, one of PLAY_TIMES; 0 = until stopped */
  times: number;
  /** after each clip, a pause as long as it, to say it after it (跟讀) */
  pause: boolean;
}
/** Not slower than 0.65: below it the browsers' stretching (pitch kept) makes voices warble. */
export const PLAY_RATES = [1, 0.85, 0.75, 0.65];
export const PLAY_TIMES = [1, 2, 3, 0];
const PLAY_DEFAULT: PlayPrefs = { rate: 1, times: 1, pause: false };

/** A rate kept from before the choices changed (0.7, 0.55) as the nearest one now, the faster of two as near. */
const nearestRate = (r: number) => PLAY_RATES.reduce((a, b) => (Math.abs(b - r) < Math.abs(a - r) - 1e-9 ? b : a));

export function playPrefs(): PlayPrefs {
  try {
    const v = JSON.parse(localStorage.getItem(PLAY_STORE) ?? "{}") as Partial<PlayPrefs>;
    return {
      rate: typeof v.rate === "number" && v.rate > 0 ? nearestRate(v.rate) : PLAY_DEFAULT.rate,
      times: PLAY_TIMES.includes(v.times as number) ? v.times! : PLAY_DEFAULT.times,
      pause: typeof v.pause === "boolean" ? v.pause : PLAY_DEFAULT.pause,
    };
  } catch {
    return { ...PLAY_DEFAULT };
  }
}

export function savePlayPrefs(p: Partial<PlayPrefs>) {
  try {
    localStorage.setItem(PLAY_STORE, JSON.stringify({ ...playPrefs(), ...p }));
  } catch {
    // Storage full or off: not kept.
  }
}
