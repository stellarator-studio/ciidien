/**
 * Earlier versions of entries (history/<n>.json, src/history.ts).
 *
 * On an entry page: 資料來源 gives the source text of every year's list entry (headword, reading,
 * gloss, examples, part of speech, note), folded; 異動紀錄 lists for each year where the entry came
 * from (kept, moved, two codes merged) and which fields changed, without the text. The 異動紀錄 page
 * lists the same for every concept of a year. Dialects are marked with chips where not all share it.
 */
import type { DetailEntry, PackedHistoryStep, SiteHistoryStep } from "../src/site-data.ts";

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
      (p[5] as [number, number, string?][] | undefined) ?? [],
      [(p[6] as string | null | undefined) ?? raw[0], (p[7] as string | null | undefined) ?? raw[1]],
    ]);
  }
  return out;
}

/** One dialect's list entry as the source has it. */
export interface Version {
  d: number;
  /** headword and pinyin as written in the source */
  raw: [string, string];
  gloss: string;
  /** [text, translation, tag] */
  examples: [string, string, string][];
  pos: string[];
  note: string;
}

export const versionOf = (e: DetailEntry): Version => ({ d: e[0], raw: e[6], gloss: e[2], examples: e[3], pos: e[4], note: e[5] });

/** The version of each step: the one it became, with the step's earlier values put back. */
export function pastVersions(current: Version, steps: SiteHistoryStep[]): Version[] {
  const out: Version[] = [];
  steps.forEach((s, i) => {
    const p = s[0] < 0 ? current : out[s[0]]!;
    const earlier = (f: number) => {
      const c = s[5].find(([x]) => x === f);
      return c ? (c[2] ?? "") : undefined;
    };
    const lines = (v: string) => (v ? v.split("\n") : []);
    const ex = earlier(3);
    const tr = earlier(4);
    let examples = p.examples;
    if (ex !== undefined || tr !== undefined) {
      const texts = ex !== undefined ? lines(ex) : p.examples.map((x) => x[0]);
      const trs = tr !== undefined ? lines(tr) : p.examples.map((x) => x[1]);
      examples = texts.map((t, j): [string, string, string] => [t, trs[j] ?? "", ex === undefined ? (p.examples[j]?.[2] ?? "") : ""]);
    }
    const pos = earlier(5);
    out[i] = {
      d: p.d,
      raw: s[6],
      gloss: earlier(2) ?? p.gloss,
      examples,
      pos: pos === undefined ? p.pos : pos ? pos.split("、") : [],
      note: earlier(7) ?? p.note,
    };
  });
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
  /** Concept of the latest year: its level and code, and per entry its version and history. */
  level: number;
  code: string;
  entries: { version: Version; steps: SiteHistoryStep[] }[];
}

export interface HistoryContext {
  year: number;
  levelName: (l: number) => string;
  dialectName: (d: number) => string;
  /** [year, levels] of every snapshot */
  snapshots: [number, number[]][];
}

export interface Place {
  year: number;
  level: number;
  code: string;
}
const placeKey = (p: Place) => `${p.year}|${p.level}|${p.code}`;

/** 115 年度・中高級・4-92: the heading of a list entry in 資料來源 and 異動紀錄. */
export const placeLabel = (ctx: HistoryContext, p: Place) => `${p.year} 年度・${ctx.levelName(p.level)}・${p.code}`;

/** Dialect chips. */
export const dialectChips = (ctx: HistoryContext, ds: Iterable<number>) =>
  [...new Set(ds)]
    .sort((a, b) => a - b)
    .map((d) => `<span class="badge dc">${esc(ctx.dialectName(d))}</span>`)
    .join("");

/** What happened at `place`: a bullet list (html items). */
export interface HistoryRecord {
  place: Place;
  items: string[];
  /** classes of what changed (nothing for an entry kept as it was) */
  classes: Set<ChangeClass>;
  /** dialects with any of those changes */
  dialects: Set<number>;
}

export const recordItemsHtml = (r: HistoryRecord) => `<ul class="hist-items">${r.items.map((x) => `<li>${x}</li>`).join("")}</ul>`;

/** An earlier list entry: each dialect's version there. */
interface PastEntry {
  place: Place;
  /** only merged into another entry */
  merged: boolean;
  /** 「…」 when its headwords differ from the latest ones */
  heads: string;
  versions: Version[];
}

/** The level was on an earlier year's lists: an entry with no earlier version there is new. */
export const coveredBefore = (snapshots: [number, number[]][], year: number, level: number) => snapshots.some(([y, ls]) => y < year && ls.includes(level));

/** The earlier list entries of one latest concept and the 異動紀錄 of every place it went through. */
export function conceptHistory(c: HistoryInput, ctx: HistoryContext): { past: PastEntry[]; records: HistoryRecord[] } {
  const current: Place = { year: ctx.year, level: c.level, code: c.code };
  const currentKey = placeKey(current);
  const currentHeads = new Set(c.entries.map((e) => rawMain(e.version.raw[0])));
  const past = new Map<string, PastEntry>();
  interface Edge {
    from: Place;
    merged: boolean;
    dialects: number[];
  }
  /** each place reached: where it came from, the dialects on the main line, their changes */
  const into = new Map<string, { place: Place; edges: Map<string, Edge>; changes: Map<string, { cls: ChangeClass; ds: number[] }>; dialects: number[] }>();
  const added: number[] = [];

  for (const { version, steps } of c.entries) {
    const d = version.d;
    if (!steps.length && coveredBefore(ctx.snapshots, ctx.year, c.level)) added.push(d);
    const versions = pastVersions(version, steps);
    const placeOf = (i: number): Place => (i < 0 ? current : { year: steps[i]![1], level: steps[i]![2], code: steps[i]![3] });
    steps.forEach((s, i) => {
      const from = placeOf(i);
      const to = placeOf(s[0]);
      const fk = placeKey(from);
      const p = past.get(fk) ?? past.set(fk, { place: from, merged: true, heads: "", versions: [] }).get(fk)!;
      p.versions.push(versions[i]!);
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
    const hs = [...new Set(p.versions.map((v) => rawMain(v.raw[0])))];
    if (hs.some((h) => !currentHeads.has(h))) p.heads = `「${hs.join("、")}」`;
    p.versions.sort((a, b) => a.d - b.d);
  }

  const records: HistoryRecord[] = [];
  for (const [key, { place, edges, changes, dialects }] of into) {
    const all = new Set(key === currentKey ? c.entries.map((e) => e.version.d) : [...edges.values()].flatMap((e) => e.dialects));
    const chips = (ds: number[]) => (new Set(ds).size < all.size ? dialectChips(ctx, ds) : "");
    const list = [...edges.values()].sort((a, b) => Number(a.merged) - Number(b.merged) || b.from.year - a.from.year);
    const classes = new Set<ChangeClass>();
    const involved = new Set<number>();
    // Places of one year and level written once: 114 年度・中高級・4-92、4-118「搉門」.
    const froms = list.map((e, i) => {
      const prev = list[i - 1]?.from;
      const short = prev && prev.year === e.from.year && prev.level === e.from.level;
      const heads = e.merged ? (past.get(placeKey(e.from))?.heads ?? "") : "";
      return `${esc(short ? e.from.code : placeLabel(ctx, e.from))}${esc(heads)}${chips(e.dialects)}`;
    });
    const one = list.length === 1 ? list[0]! : undefined;
    const items: string[] = [];
    if (list.some((e) => e.merged)) items.push(`由 ${froms.join("、")} 合併`);
    else if (one && one.from.level === place.level && one.from.code === place.code) items.push(`沿用 ${one.from.year} 年度${chips(one.dialects)}`);
    else items.push(`由 ${froms.join("、")} 改列`);
    if (!items[0]!.startsWith("沿用")) {
      classes.add("moved");
      for (const e of list) for (const d of e.dialects) involved.add(d);
    }
    if (key === currentKey && added.length) {
      items.push(`新增${dialectChips(ctx, added)}`);
      classes.add("new");
      for (const d of added) involved.add(d);
    }
    for (const [name, { cls, ds }] of changes) {
      classes.add(cls);
      for (const d of ds) involved.add(d);
      items.push(`${esc(name)}${chips(ds)}`);
    }
    if (dialects.length && !changes.size) items.push("內容沒有更動");
    records.push({ place, items, classes, dialects: involved });
  }
  if (!into.has(currentKey) && added.length)
    records.push({ place: current, items: [`${ctx.year} 年度新增`], classes: new Set(["new"]), dialects: new Set(added) });
  return { past: [...past.values()], records };
}

/**
 * One list entry's source text, folded under its heading: headword and reading of each dialect,
 * then gloss, examples, part of speech and note; what all dialects share is given once, the rest
 * with the dialects' chips.
 */
export function versionsHtml(ctx: HistoryContext, heading: string, versions: Version[]): string {
  const vs = [...versions].sort((a, b) => a.d - b.d);
  const many = vs.length > 1;
  const heads = vs
    .map((v) => `<li>${dialectChips(ctx, [v.d])}<span class="raw">${esc(v.raw[0])}</span><span class="fp">${esc(v.raw[1])}</span></li>`)
    .join("");
  const field = (title: string, key: (v: Version) => string, show: (v: Version) => string) => {
    const groups = new Map<string, Version[]>();
    for (const v of vs) groups.set(key(v), [...(groups.get(key(v)) ?? []), v]);
    if (groups.size === 1 && !key(vs[0]!)) return "";
    const rows = [...groups].map(([k, g]) => {
      const chips = groups.size > 1 || (many && g.length < vs.length) ? dialectChips(ctx, g.map((v) => v.d)) : "";
      return `<div class="orig-val">${chips ? `<div class="orig-who">${chips}</div>` : ""}${k ? show(g[0]!) : `<span class="none">（無）</span>`}</div>`;
    });
    return `<dt>${esc(title)}</dt><dd>${rows.join("")}</dd>`;
  };
  const text = (s: string) => esc(s).replace(/\n/g, "<br>");
  const examples = (v: Version) =>
    `<ol class="orig-ex">${v.examples
      .map(([t, tr, tag]) => `<li><p class="ex">${text(t)}${tag ? `<span class="tag">${esc(tag)}</span>` : ""}</p>${tr && tr !== t ? `<p class="tr">${text(tr)}</p>` : ""}</li>`)
      .join("")}</ol>`;
  return `<details><summary>${heading}</summary><div class="orig">
    <ul class="orig-heads">${heads}</ul>
    <dl>${field("詞義", (v) => v.gloss, (v) => text(v.gloss))}${field(
      "例句",
      (v) => (v.examples.length ? JSON.stringify(v.examples) : ""),
      examples,
    )}${field("詞性", (v) => v.pos.join("、"), (v) => esc(v.pos.join("、")))}${field("備註", (v) => v.note, (v) => text(v.note))}</dl>
  </div></details>`;
}

export interface HistoryHtml {
  /** folded source text of the earlier years' list entries, newest first */
  sources: string;
  /** 異動紀錄 section, or "" when no earlier year was compared */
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
  return {
    sources: past.map((p) => versionsHtml(ctx, `${esc(placeLabel(ctx, p.place))}${esc(p.heads)}`, p.versions)).join(""),
    record: records.length
      ? `<section class="source history"><h2>異動紀錄</h2><ul class="hist-record">${records
          .map((r) => `<li><details open><summary>${esc(placeLabel(ctx, r.place))}</summary>${recordItemsHtml(r)}</details></li>`)
          .join("")}</ul><p class="hist-scope">${esc(scopeNote(ctx))}</p></section>`
      : "",
  };
}
