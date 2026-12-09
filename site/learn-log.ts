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
