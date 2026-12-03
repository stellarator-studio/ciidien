/**
 * Earlier versions of entries (history/<n>.json, src/history.ts).
 *
 * On an entry page, in the 資料來源 section: the list entries of earlier years, folded with their
 * source text, then 異動紀錄, an outline of what changed each year: where the entry came from
 * (kept, moved, two codes merged) and which fields changed, without the text itself. The 異動紀錄
 * page lists the same lines for every concept of a year.
 */
import type { PackedHistoryStep, SiteHistoryStep } from "../src/site-data.ts";

/** Field names in HISTORY_FIELDS order (src/history.ts). */
const FIELD_NAMES = ["詞目", "讀音", "詞義", "例句", "翻譯", "詞性", "分類", "備註"];

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Main wording of a source headword: 「𢼛門（搉門）」 → 𢼛門. */
export const rawMain = (s: string) => s.split(/[（(【]/)[0]!.trim();

/** Fills in what a packed step shares with the version it became (PackedHistoryStep). */
export function expandSteps(packed: PackedHistoryStep[], current: { level: number; code: string; raw: [string, string] }): SiteHistoryStep[] {
  const out: SiteHistoryStep[] = [];
  for (const p of packed) {
    const parent = out[p[0]];
    const level = parent ? parent[2] : current.level;
    const code = parent ? parent[3] : current.code;
    const raw = parent ? parent[6] : current.raw;
    out.push([
      p[0],
      p[1],
      (p[2] as number | null | undefined) ?? level,
      (p[3] as string | null | undefined) ?? code,
      (p[4] as number | undefined) ?? 0,
      (p[5] as [number, number][] | undefined) ?? [],
      [(p[6] as string | null | undefined) ?? raw[0], (p[7] as string | null | undefined) ?? raw[1]],
    ]);
  }
  return out;
}

/**
 * What a change is, most important first, for the 異動紀錄 page: new and removed entries, moved or
 * merged ones, headword hanzi, reading, meaning (gloss, part of speech, category), then the rest
 * (examples, translations, notes, other wordings).
 */
export const CHANGE_KINDS = ["new", "removed", "moved", "headword", "pinyin", "meaning", "other"] as const;
export type ChangeClass = (typeof CHANGE_KINDS)[number];

/** One change of the outline (詞目用字, 詞目其他寫法, 例句新增, 讀音 …) and its class. */
function change(field: number, kind: number): [string, ChangeClass] {
  if (field === 0) return kind === 3 ? ["詞目用字", "headword"] : ["詞目其他寫法", "other"];
  const name = FIELD_NAMES[field] + (kind === 1 ? "新增" : kind === 2 ? "刪除" : "");
  return [name, field === 1 ? "pinyin" : field === 2 || field === 5 || field === 6 ? "meaning" : "other"];
}

export interface HistoryInput {
  /** Concept of the latest year: its level and code, and per entry the dialect, source text and history. */
  level: number;
  code: string;
  entries: { d: number; raw: [string, string]; steps: SiteHistoryStep[] }[];
}

export interface HistoryContext {
  year: number;
  levelName: (l: number) => string;
  dialectName: (d: number) => string;
  /** [year, levels] of every snapshot */
  snapshots: [number, number[]][];
  /** [year, dialect, level, file] of the earlier years */
  pastSources: [number, number, number, string][];
}

export interface Place {
  year: number;
  level: number;
  code: string;
}
const placeKey = (p: Place) => `${p.year}|${p.level}|${p.code}`;

/** One line of 異動紀錄: how the concept came to be at `place`. */
export interface HistoryRecord {
  place: Place;
  /** the line after the place (html) */
  html: string;
  /** classes of what changed (nothing for an entry kept as it was) */
  classes: Set<ChangeClass>;
  /** dialects with any of those changes */
  dialects: Set<number>;
}

/** An earlier list entry: each dialect's source text there. */
interface PastEntry {
  place: Place;
  /** only merged into another entry */
  merged: boolean;
  /** 「…」 when its headwords differ from the latest ones */
  heads: string;
  rows: [number, [string, string]][];
}

/** The level was on an earlier year's lists: an entry with no earlier version there is new. */
export const coveredBefore = (snapshots: [number, number[]][], year: number, level: number) => snapshots.some(([y, ls]) => y < year && ls.includes(level));

/** The earlier list entries of one latest concept and the 異動紀錄 lines of every place it went through. */
export function conceptHistory(c: HistoryInput, ctx: HistoryContext): { past: PastEntry[]; records: HistoryRecord[] } {
  const names = (ds: number[]) => [...new Set(ds)].sort((a, b) => a - b).map(ctx.dialectName).join("、");
  const label = (p: Place) => `${p.year} 年度${ctx.levelName(p.level)} ${p.code}`;
  const current: Place = { year: ctx.year, level: c.level, code: c.code };
  const currentKey = placeKey(current);
  const currentHeads = new Set(c.entries.map((e) => rawMain(e.raw[0])));
  const past = new Map<string, PastEntry>();
  interface Edge {
    from: Place;
    merged: boolean;
    dialects: number[];
  }
  /** each place reached: where it came from, the dialects on the main line, their changes */
  const into = new Map<string, { place: Place; edges: Map<string, Edge>; changes: Map<string, { cls: ChangeClass; ds: number[] }>; dialects: number[] }>();
  const added: number[] = [];

  for (const { d, steps } of c.entries) {
    if (!steps.length && coveredBefore(ctx.snapshots, ctx.year, c.level)) added.push(d);
    const placeOf = (i: number): Place => (i < 0 ? current : { year: steps[i]![1], level: steps[i]![2], code: steps[i]![3] });
    steps.forEach((s, i) => {
      const from = placeOf(i);
      const to = placeOf(s[0]);
      const fk = placeKey(from);
      const p = past.get(fk) ?? past.set(fk, { place: from, merged: true, heads: "", rows: [] }).get(fk)!;
      p.rows.push([d, s[6]]);
      if (!s[4]) p.merged = false;
      const tk = placeKey(to);
      const t = into.get(tk) ?? into.set(tk, { place: to, edges: new Map(), changes: new Map(), dialects: [] }).get(tk)!;
      const ek = `${fk}|${s[4]}`;
      const edge = t.edges.get(ek) ?? t.edges.set(ek, { from, merged: !!s[4], dialects: [] }).get(ek)!;
      edge.dialects.push(d);
      if (s[4]) return;
      // Changes count along the main line only: a merged entry was another word.
      t.dialects.push(d);
      for (const [f, kind] of s[5]) {
        const [name, cls] = change(f, kind);
        const ch = t.changes.get(name) ?? t.changes.set(name, { cls, ds: [] }).get(name)!;
        ch.ds.push(d);
      }
    });
  }
  for (const p of past.values()) {
    const hs = [...new Set(p.rows.map(([, r]) => rawMain(r[0])))];
    if (hs.some((h) => !currentHeads.has(h))) p.heads = `「${hs.join("、")}」`;
    p.rows.sort((a, b) => a[0] - b[0]);
  }

  const records: HistoryRecord[] = [];
  for (const [key, { place, edges, changes, dialects }] of into) {
    const all = key === currentKey ? c.entries.map((e) => e.d) : [...new Set([...edges.values()].flatMap((e) => e.dialects))];
    const who = (ds: number[]) => (new Set(ds).size < new Set(all).size ? `（${esc(names(ds))}）` : "");
    const list = [...edges.values()].sort((a, b) => Number(a.merged) - Number(b.merged) || b.from.year - a.from.year);
    const classes = new Set<ChangeClass>();
    const involved = new Set<number>();
    // Places of one year and level written once: 114 年度中高級 4-92、4-118「搉門」.
    const froms = list.map((e, i) => {
      const prev = list[i - 1]?.from;
      const short = prev && prev.year === e.from.year && prev.level === e.from.level;
      const heads = e.merged ? (past.get(placeKey(e.from))?.heads ?? "") : "";
      return `${esc(short ? e.from.code : label(e.from))}${esc(heads)}${who(e.dialects)}`;
    });
    const one = list.length === 1 ? list[0]! : undefined;
    let origin: string;
    if (list.some((e) => e.merged)) origin = `由 ${froms.join("、")} 合併`;
    else if (one && one.from.level === place.level && one.from.code === place.code) origin = `沿用 ${one.from.year} 年度${who(one.dialects)}`;
    else origin = `由 ${froms.join("、")} 改列`;
    if (!origin.startsWith("沿用")) {
      classes.add("moved");
      for (const e of list) for (const d of e.dialects) involved.add(d);
    }
    if (key === currentKey && added.length) {
      origin += `；${esc(names(added))}新增`;
      classes.add("new");
      for (const d of added) involved.add(d);
    }
    const cs = [...changes].map(([name, { cls, ds }]) => {
      classes.add(cls);
      for (const d of ds) involved.add(d);
      return `${name}${who(ds)}`;
    });
    const what = dialects.length ? (cs.length ? `更動：${cs.join("、")}` : "內容沒有更動") : "";
    records.push({ place, html: `${origin}${what ? `。${what}` : ""}`, classes, dialects: involved });
  }
  if (!into.has(currentKey) && added.length)
    records.push({ place: current, html: `${ctx.year} 年度新增`, classes: new Set(["new"]), dialects: new Set(added) });
  return { past: [...past.values()], records };
}

export interface HistoryHtml {
  /** folded items of the earlier years' list entries, newest first */
  sources: string;
  /** 異動紀錄, or "" when no earlier year was compared */
  record: string;
}

const byPlace = (a: { place: Place }, b: { place: Place }) =>
  b.place.year - a.place.year || a.place.level - b.place.level || a.place.code.localeCompare(b.place.code, undefined, { numeric: true });

/** 比對 113–115 年度的詞表（113：高級；…） */
export function scopeNote(ctx: HistoryContext): string {
  const years = ctx.snapshots.map(([y]) => y);
  return `比對 ${years[0]}–${years.at(-1)} 年度的詞表（${ctx.snapshots.map(([y, ls]) => `${y}：${ls.map(ctx.levelName).join("、")}`).join("；")}），每個級別和它前一次公布的版本比較。`;
}

/** The entry page's part: earlier list entries and 異動紀錄 of the word's concepts. */
export function historyHtml(concepts: HistoryInput[], ctx: HistoryContext): HistoryHtml {
  if (!ctx.snapshots.some(([y]) => y < ctx.year)) return { sources: "", record: "" };
  const past: PastEntry[] = [];
  const records: HistoryRecord[] = [];
  for (const c of concepts) {
    const h = conceptHistory(c, ctx);
    past.push(...h.past);
    records.push(...h.records);
  }
  past.sort((a, b) => byPlace(a, b) || Number(a.merged) - Number(b.merged));
  records.sort(byPlace);
  const sources = past
    .map(({ place, heads, rows }) => {
      const files = rows
        .map(([d, r]) => {
          const file = ctx.pastSources.find(([y, sd, l]) => y === place.year && sd === d && l === place.level)?.[3] ?? "";
          return `<li><span class="dn">${esc(ctx.dialectName(d))}</span><span>${esc(file)}<br><span class="raw">原文：${esc(r[0])}　${esc(r[1])}</span></span></li>`;
        })
        .join("");
      return `<details><summary>${place.year} 年度客語能力認證詞彙・${esc(ctx.levelName(place.level))}・編號 ${esc(place.code)}${esc(heads)}</summary>
        <ul class="per-dialect">${files}</ul></details>`;
    })
    .join("");
  const label = (p: Place) => `${p.year} 年度${ctx.levelName(p.level)} ${p.code}`;
  return {
    sources,
    record: records.length
      ? `<h3 class="hist-head">異動紀錄</h3><ul class="hist-record">${records
          .map((r) => `<li><span class="yr">${esc(label(r.place))}</span>${r.html}</li>`)
          .join("")}</ul><p class="hist-scope">${esc(scopeNote(ctx))}</p>`
      : "",
  };
}
