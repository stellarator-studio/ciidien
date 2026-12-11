/**
 * Earlier versions of entries (history/<n>.json, src/history.ts).
 *
 * On an entry page: 資料來源 gives the source text of every year's list entry (headword, reading,
 * part of speech, gloss, examples without translations, note), folded; 異動紀錄 lists for each year
 * where the entry came from (kept, moved, the entries merged, by year) and which fields changed,
 * with what changed in each (src/textdiff.ts), per group of dialects with the same record. The 異動紀錄 page
 * lists the same for every concept of a year. Dialects are marked with chips where not all share it.
 */
import { getOr, pushTo } from "../src/collections.ts";
import type { DetailEntry, PackedHistoryStep, SiteExampleRow, SiteHistoryStep, Snapshot, SplitInto } from "../src/site-data.ts";
import { dialectChip, esc, exampleItem, linesHtml, wordHref } from "./html.ts";
import { hanziSwaps, typography } from "../src/history.ts";
import { compareCodes, DIALECTS, sameLevel, stayed } from "../src/model.ts";
import type { TimelineEdge } from "./timeline.ts";
import { formatChange, linesChange, readingChange, swapChange, textChange, wholeChange } from "./textdiff.ts";

/** Field names in HISTORY_FIELDS order (src/history.ts). */
const FIELD_NAMES = ["詞目", "讀音", "詞義", "例句", "翻譯", "詞性", "分類", "備註"];

/** Main wording of a source headword: 「𢼛門（搉門）」 → 𢼛門. */
const rawMain = (s: string) => s.split(/[（(【]/)[0]!.trim();

/** The wordings of a source headword: 「弇微微(弇塞塞)」 → 弇微微, 弇塞塞. */
const rawWordings = (s: string) => typography(s).split(/[()【】、/\n]/).filter(Boolean);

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
      (p[8] as SplitInto[] | null | undefined) ?? undefined,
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
  examples: SiteExampleRow[];
  pos: string[];
  note: string;
  /** category as the source has it (the concept's; the entry page fills it in for 異動紀錄) */
  category?: string;
}

export const versionOf = (e: DetailEntry): Version => ({ d: e[0], raw: e[6], gloss: e[8] ?? e[2], examples: e[3], pos: e[4], note: e[5] });

/** The version of each step: the one it became, with the step's earlier values put back. */
function pastVersions(current: Version, steps: SiteHistoryStep[]): Version[] {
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
      category: earlier(6) ?? p.category,
    };
  });
  return out;
}

/**
 * What a change is, most important first, for the 異動紀錄 page: 用字 (hanzi swapped one for one in
 * the headword or the examples), 詞目屬性 (new, removed, merged, split, moved to another level or code,
 * part of speech, category: `attr`), 詞目・讀音 (the headword written anew, its other wordings, the
 * reading: `headword`), then 其他內容 (gloss, examples, translations, notes, and 格式:
 * spacing or punctuation only, of any field: `content`).
 */
export const CHANGE_KINDS = ["hanzi", "attr", "headword", "content"] as const;
export type ChangeClass = (typeof CHANGE_KINDS)[number];

/** Categories without their number (3代詞 → 代詞), unless only the number changed. */
function categoryChange(a: string, b: string): string {
  const name = (x: string) => x.replace(/^\d+/, "");
  return name(a) === name(b) ? swapChange(a, b) : swapChange(name(a), name(b));
}

/**
 * What the entry page writes of a changed field (src/history.ts HISTORY_FIELDS order): the text of
 * a version, and how a change of it reads: headword and reading whole with the changed characters or
 * syllables marked, part of speech and category as two values, gloss and note the changed places,
 * examples and translations per sentence.
 */
const DETAILED: [(v: Version) => string, (a: string, b: string) => string][] = [
  [(v) => v.raw[0], wholeChange],
  [(v) => v.raw[1], readingChange],
  [(v) => v.gloss, textChange],
  [(v) => v.examples.map((x) => x[0]).join("\n"), linesChange],
  [(v) => v.examples.map((x) => x[1]).join("\n"), linesChange],
  [(v) => v.pos.join("、"), swapChange],
  [(v) => v.category ?? "", categoryChange],
  [(v) => v.note, textChange],
];

/** 例句 or 翻譯 with hanzi swapped: each swap once, 異 → 已、佢 → 厥. */
function swapsChange(a: string, b: string): string {
  return swapLabels(a, b)
    .map((k) => swapChange(...(k.split(" → ") as [string, string])))
    .join("、");
}

/** The subgroup of a field's change: 詞義, 詞性, 例句 … (詞目 is only 其他寫法 here), 格式. */
const subOf = (field: number, kind: number) => (kind === 6 ? "格式" : field === 0 ? (kind === 3 ? "詞目改寫" : "詞目其他寫法") : FIELD_NAMES[field]!);

/** One change of the outline (詞目改寫, 詞目更改用字, 詞目其他寫法, 例句新增, 讀音 …) and its class. */
function change(field: number, kind: number): [string, ChangeClass] {
  if (kind === 4) return [`${FIELD_NAMES[field]}更改用字`, "hanzi"];
  if (kind === 6) return [`${FIELD_NAMES[field]}格式`, "content"];
  if (field === 0) return [kind === 3 ? "詞目改寫" : "詞目其他寫法", "headword"];
  const name = FIELD_NAMES[field] + (kind === 1 ? "新增" : kind === 2 ? "刪除" : "");
  return [name, field === 1 ? "headword" : field === 5 || field === 6 ? "attr" : "content"];
}

export interface HistoryInput {
  /**
   * Concept of the latest year (or of the year given, on a 異動紀錄 page): its level and code, and
   * per entry its version and history.
   */
  year?: number;
  level: number;
  code: string;
  entries: { version: Version; steps: SiteHistoryStep[] }[];
  /**
   * What left the list entries of its history when they were split (睡目 基礎級 7-40: 饒平 and 詔安 went on in
   * 7-39 睡): the place, headword [hanzi, word ID, 0 = none] and text of each dialect's entry there, and
   * its steps, the first the split entry's.
   */
  branches?: { place: Place; word: [string, number]; version: Version; steps: SiteHistoryStep[] }[];
  /**
   * On a word's page, the word: its wordings, earlier hanzi included, and the ID of the concept's word
   * with a page of its own written so. Only the list entries the word is in are its history, not those
   * of other words merged with them (腰子: 109 中高級 1-147, not the 腎家 merged there) or of a
   * wording it took the place of; of those only the last (`arrivals`).
   */
  word?: { forms: string[]; idOf: (hanzi: string) => number | undefined };
}

export interface HistoryContext {
  year: number;
  levelName: (l: number) => string;
  dialectName: (d: number) => string;
  /** [year, levels] of every snapshot */
  snapshots: Snapshot[];
  /** years published as one and compared as one ([[110, 111], [112], …]) */
  editions: number[][];
}

export interface Place {
  year: number;
  level: number;
  code: string;
}
const placeKey = (p: Place) => `${p.year}|${p.level}|${p.code}`;

/** Dialect chips. */
const dialectChips = (ctx: HistoryContext, ds: Iterable<number>) =>
  [...new Set(ds)]
    .sort((a, b) => a - b)
    .map((d) => dialectChip(ctx.dialectName(d)))
    .join("");

/** 115 年度・中高級・4-92: the heading (html) of a list entry in 資料來源; of one dialect, its chip after the year. */
function placeHeading(ctx: HistoryContext, p: Place, versions: Version[]): string {
  const ds = new Set(versions.map((v) => v.d));
  return [`${p.year} 年度`, ...(ds.size === 1 ? [dialectChips(ctx, ds)] : []), esc(ctx.levelName(p.level)), esc(p.code)].join("・");
}

/** 「詞」, linked to its page when it has one. */
const quoted = (hanzi: string, id?: number) => `「${id ? `<a href="${wordHref(id)}">${esc(hanzi)}</a>` : esc(hanzi)}」`;

/** One bullet (html) and the dialects it is about; no dialects = all of the entry's. */
export interface RecordItem {
  dialects: number[];
  html: string;
  /** the dialects it is a change for (the 異動紀錄 page's filter) */
  of?: number[];
  /** the class of change it is (none for 沿用) */
  cls?: ChangeClass;
  /** the subgroups it goes in on the 異動紀錄 page: 換級別, 詞性, 濞 → 鼻 … */
  subs?: string[];
}

/** Subgroups of a class on the 異動紀錄 page, in order (更改用字: one per swap, by count). */
export const CHANGE_SUBS: Partial<Record<ChangeClass, string[]>> = {
  attr: ["新增", "刪除", "合併", "分割", "換級別", "換編號", "詞性", "分類"],
  headword: ["詞目改寫", "詞目其他寫法", "讀音"],
  content: ["詞義", "例句", "翻譯", "備註", "格式"],
};

/** The hanzi swapped in a field's text, line by line: 「濞 → 鼻」 each once. */
function swapLabels(a: string, b: string): string[] {
  const bs = typography(b).split("\n");
  return [...new Set(typography(a).split("\n").flatMap((x, i) => (hanziSwaps(x, bs[i] ?? "") ?? []).map(([p, q]) => `${p} → ${q}`)))];
}

/** What happened at `place`: one bullet per change, in order (where it came from, then the fields). */
export interface HistoryRecord {
  place: Place;
  items: RecordItem[];
  /** classes of what changed (nothing for an entry kept as it was) */
  classes: Set<ChangeClass>;
  /** dialects with any of those changes */
  dialects: Set<number>;
}

/**
 * The bullets, grouped by the dialects they are about: each change once, the changes of the same
 * dialects under one row of chips; the group of all dialects (no chips) first, the rest in the
 * order of their first bullet.
 */
export function recordItemsHtml(r: HistoryRecord, ctx: HistoryContext): string {
  const groups = new Map<string, RecordItem[]>();
  for (const x of r.items) pushTo(groups, x.dialects.join(","), x);
  return [...groups]
    .sort(([a], [b]) => Number(a !== "") - Number(b !== ""))
    .map(
      ([, xs]) =>
        `${xs[0]!.dialects.length ? `<p class="hist-who">${dialectChips(ctx, xs[0]!.dialects)}</p>` : ""}<ul class="hist-items">${xs.map((x) => `<li>${x.html}</li>`).join("")}</ul>`,
    )
    .join("");
}

/** An earlier list entry: each dialect's version there. */
interface PastEntry {
  place: Place;
  /** only merged into another entry */
  merged: boolean;
  /** 「…」 when its headwords differ from the latest ones */
  heads: string;
  versions: Version[];
}

/** A list entry, `from`, that went on as another, `to`, only one of them the page's; of the other, its headwords, the dialects. */
interface Neighbour {
  from: Place;
  to: Place;
  words: Map<string, number>;
  dialects: Set<number>;
  /** beside the page's own line (dashed): split off, or merged into it; none: the wording before the page's word */
  how?: "分割" | "合併";
  /** the other's text, where it is an earlier one */
  entry?: PastEntry;
}

/** The dialect's list of the level was published before `year`: an entry with no earlier version there is new. */
export const coveredBefore = (snapshots: Snapshot[], year: number, level: number, d: number) =>
  snapshots.some(([y, ls, missing]) => y < year && ls.includes(level) && !missing?.some(([l, x]) => l === level && x === d));

/** The step's entry was split off from a list entry that mainly went on at another place than `to`. */
function splitOff(places: SplitInto[] | undefined, to: Place): boolean {
  const main = places?.find((p) => p[4]);
  return !!main && (main[0] !== to.level || main[1] !== to.code);
}

/** A list entry went on as another; `aside`: only part of it, split off. */
interface PlaceLink {
  from: Place;
  to: Place;
  aside: boolean;
}

/** Where a list entry came from: an earlier place, the dialects from there. */
interface Edge {
  from: Place;
  merged: boolean;
  dialects: number[];
  /** those for which it was split off from there (splitOff) */
  off: number[];
}

/**
 * The places a list entry came from, its main line first: where it stayed, else where most dialects
 * come from; last what was split off from elsewhere (`aside`). The others were merged into it: another
 * entry of the same dialect, or the same word under another code in other dialects (頂香火, 108 中高級:
 * 11-64, in 海陸 and 詔安 11-63; 109: 11-64 in all).
 */
function originsOf(edges: Iterable<Edge>, to: Place): { place: Place; aside: boolean }[] {
  const at = new Map<string, { place: Place; n: number; aside: boolean }>();
  for (const e of edges) {
    const x = getOr(at, placeKey(e.from), () => ({ place: e.from, n: 0, aside: true }));
    x.n += e.merged ? 0 : e.dialects.length;
    if (e.off.length < e.dialects.length) x.aside = false;
  }
  const kept = (x: { place: Place; n: number }) => Number(x.n > 0 && stayed(x.place, to));
  return [...at.values()].sort((a, b) => Number(a.aside) - Number(b.aside) || kept(b) - kept(a) || b.n - a.n || byPlace(a.place, b.place));
}

/**
 * The earlier list entries of one latest concept, the 異動紀錄 of every place it went through, and
 * which place each went on to (the main line of a place first). A list entry that was split is whole,
 * with the dialects that went on elsewhere. `departures`: what was
 * split off from the concept's own; `arrivals` (of a word): the entries without the word that its own were
 * split off from or merged with, or that had another wording where its own begin (水靴 ← 靴筒).
 */
export function conceptHistory(
  c: HistoryInput,
  ctx: HistoryContext,
): { past: PastEntry[]; records: HistoryRecord[]; links: PlaceLink[]; departures: Neighbour[]; arrivals: Neighbour[] } {
  const current: Place = { year: c.year ?? ctx.year, level: c.level, code: c.code };
  const currentKey = placeKey(current);
  const currentHeads = new Set(c.entries.map((e) => rawMain(e.version.raw[0])));
  const past = new Map<string, PastEntry>();
  /** each place reached: where it came from, the dialects on the main line, their changes */
  interface Change {
    field: number;
    kind: number;
    cls: ChangeClass;
    ds: number[];
    /** "earlier\0later" → dialects, of a field written out (DETAILED) */
    texts: Map<string, number[]>;
  }
  interface Into {
    place: Place;
    edges: Map<string, Edge>;
    changes: Map<string, Change>;
    dialects: number[];
    /** dialect → its earlier list entries that were split, what those became */
    splits: Map<number, { from: Place; places: SplitInto[] }[]>;
  }
  const into = new Map<string, Into>();
  /** each place → the dialects whose entry first appears there, in a list published before */
  const added = new Map<string, { place: Place; ds: number[] }>();

  /** "from|to" → what left */
  const departures = new Map<string, Neighbour>();
  /** places that mainly went on as the concept: what was split off left it, not the other way round */
  const mainly = new Set<string>();
  /** per place, the versions of the dialects that went on elsewhere */
  const aside = new Map<string, Version[]>();
  /** "dialect|place" of the versions taken in */
  const seen = new Set<string>();

  for (const { version, steps, left } of [
    ...c.entries.map((e) => ({ ...e, left: undefined })),
    ...(c.branches ?? []).map((b) => ({ version: b.version, steps: b.steps, left: b })),
  ]) {
    const d = version.d;
    const versions = pastVersions(version, steps);
    const placeOf = (i: number): Place => (i < 0 ? (left?.place ?? current) : { year: steps[i]![1], level: steps[i]![2], code: steps[i]![3] });
    // Where the entry has no earlier version at all (not even a merged one) it was new.
    const known = new Set(left ? steps.flatMap((_, i) => (seen.has(`${d}|${placeKey(placeOf(i))}`) ? [i] : [])) : []);
    for (let i = left ? 0 : -1; i < steps.length; i++) {
      if (known.has(i) || steps.some((s) => s[0] === i)) continue;
      const at = placeOf(i);
      if (!coveredBefore(ctx.snapshots, at.year, at.level, d)) continue;
      getOr(added, placeKey(at), () => ({ place: at, ds: [] })).ds.push(d);
    }
    steps.forEach((s, i) => {
      const from = placeOf(i);
      const to = placeOf(s[0]);
      const fk = placeKey(from);
      if (left && s[0] < 0) {
        const x = getOr(departures, `${fk}>${placeKey(to)}`, (): Neighbour => ({ from, to, words: new Map(), dialects: new Set(), how: "分割" }));
        x.words.set(...left.word);
        x.dialects.add(d);
      }
      // A dialect whose own entry became several is there already.
      if (known.has(i)) return;
      seen.add(`${d}|${fk}`);
      const p = getOr(past, fk, () => ({ place: from, merged: true, heads: "", versions: [] }));
      if (left) pushTo(aside, fk, versions[i]!);
      else p.versions.push(versions[i]!);
      if (left && s[0] < 0) return;
      if (!s[4]) p.merged = false;
      const t = getOr(into, placeKey(to), (): Into => ({ place: to, edges: new Map(), changes: new Map(), dialects: [], splits: new Map() }));
      const edge = getOr(t.edges, `${fk}|${s[4]}`, (): Edge => ({ from, merged: !!s[4], dialects: [], off: [] }));
      edge.dialects.push(d);
      if (splitOff(s[7], to)) edge.off.push(d);
      else if (!left) mainly.add(fk);
      if (s[7]?.length) pushTo(t.splits, d, { from, places: s[7] });
      if (s[4]) return;
      // Changes count along the main line only: a merged entry was another word.
      t.dialects.push(d);
      const later = s[0] < 0 ? version : versions[s[0]]!;
      for (const [f, kind] of s[5]) {
        if (kind === 5) continue; // a field one of the lists does not publish
        const [name, cls] = change(f, kind);
        const ch = getOr(t.changes, name, () => ({ field: f, kind, cls, ds: [], texts: new Map() }));
        ch.ds.push(d);
        const text = DETAILED[f]?.[0];
        if (text) pushTo(ch.texts, `${text(versions[i]!)}\0${text(later)}`, d);
      }
    });
  }
  const whole = (p: PastEntry): PastEntry => ({ ...p, versions: [...new Set([...p.versions, ...(aside.get(placeKey(p.place)) ?? [])])].sort((a, b) => a.d - b.d) });
  for (const p of past.values()) {
    const { versions } = whole(p);
    const hs = [...new Set(versions.map((v) => rawMain(v.raw[0])))];
    if (hs.some((h) => !currentHeads.has(h))) p.heads = `「${hs.join("、")}」`;
    // Only those that left were there: what it says is theirs.
    if (!p.versions.length) p.versions = versions;
    else p.versions.sort((a, b) => a.d - b.d);
  }

  const records: HistoryRecord[] = [];
  const links: PlaceLink[] = [];
  const arrivals: Neighbour[] = [];
  const hl = (s: string) => `<span class="hl">${s}</span>`;
  /** the main wordings of a place's entries */
  const headsAt = (key: string) => (key === currentKey ? [...currentHeads] : [...new Set(past.get(key)?.versions.map((v) => rawMain(v.raw[0])))]).filter(Boolean);
  const placeHtml = (p: { level: number; code: string }) => hl(`${esc(ctx.levelName(p.level))} ${esc(p.code)}`);
  /** （四縣、海陸）, unless all of `n` dialects */
  const among = (ds: number[], n: number) => (ds.length < n ? `（${ds.map((d) => esc(ctx.dialectName(d))).join("、")}）` : "");
  /** the word is in the version: a wording of its headword, or one its gloss names (亦可說「平平放」) */
  const forms = new Set(c.word?.forms.map(typography));
  const says = (v: Version) => [v.raw[0], ...(v.gloss.match(/「[^」]+」/g) ?? []).map((x) => x.slice(1, -1))].some((x) => rawWordings(x).some((h) => forms.has(h)));
  // A word named otherwise in the latest list (…町: …項（町）) cannot be told in the earlier: all are its history.
  const told = c.entries.some((e) => says(e.version));
  const hasWord = (p: Place) => whole(past.get(placeKey(p))!).versions.some(says);
  /** the word written so with a page of its own: the concept's, or one that part of it went on as (腎家 of 腰子) */
  const idOf = (h: string) => c.word?.idOf(h) ?? c.branches?.find((b) => b.word[0] === h && b.word[1])?.word[1];
  const ofWord = new Map<string, boolean>();
  /** the place is of the word's history: it has the word, or an earlier one it continues does */
  const isOfWord = (p: Place): boolean =>
    getOr(ofWord, placeKey(p), () => !told || hasWord(p) || [...(into.get(placeKey(p))?.edges.values() ?? [])].some((e) => isOfWord(e.from)));
  /** "from>to" of the links to places that are not */
  const elsewhere = new Set<string>();
  for (const [key, { place, edges, changes, dialects, splits }] of into) {
    const addedHere = added.get(key)?.ds ?? [];
    const all = [
      ...new Set([...(key === currentKey ? c.entries.map((e) => e.version.d) : [...edges.values()].flatMap((e) => e.dialects)), ...addedHere]),
    ].sort((a, b) => a - b);
    const list = [...edges.values()].sort((a, b) => Number(a.merged) - Number(b.merged) || b.from.year - a.from.year);
    const from = originsOf(list, place);
    const origins = from.map((x) => x.place);
    /** those it continues, not only split off from: several were merged */
    const own = from.filter((x) => !x.aside).map((x) => x.place);
    links.push(...from.map((x) => ({ from: x.place, to: place, aside: x.aside })));
    /** origins without the page's word, where others have it: other words merged with it */
    const others = told && origins.some(hasWord) ? origins.filter((p) => !hasWord(p)) : undefined;
    if (told) {
      const dialectsFrom = (p: Place) => list.filter((e) => placeKey(e.from) === placeKey(p)).flatMap((e) => e.dialects);
      const not = origins.filter((p) => !isOfWord(p));
      for (const p of not) elsewhere.add(`${placeKey(p)}>${key}`);
      // Where the word's own entries begin, the one before: of the dialects that have the word.
      const sayers = (key === currentKey ? c.entries.map((e) => e.version) : past.get(key)!.versions).filter(says).map((v) => v.d);
      const before = not.length === origins.length ? (not.find((p) => dialectsFrom(p).some((d) => sayers.includes(d))) ?? not[0]) : undefined;
      for (const p of not)
        arrivals.push({
          from: p,
          to: place,
          words: new Map(headsAt(placeKey(p)).map((h) => [h, idOf(h) ?? 0])),
          dialects: new Set(dialectsFrom(p)),
          how: !own.includes(p) ? "分割" : p === before ? undefined : "合併",
          entry: whole(past.get(placeKey(p))!),
        });
    }
    const fromOf = (d: number) => list.filter((e) => e.dialects.includes(d));
    /** those other than what it was split off from */
    const continued = (d: number) => fromOf(d).filter((e) => !e.off.includes(d));
    const splitAt = (d: number, from: Place) => splits.get(d)?.find((x) => placeKey(x.from) === placeKey(from));
    /** the dialect's own entry became several, not only those of other dialects elsewhere */
    const ownSplit = (d: number, from: Place) => (splitAt(d, from)?.places.filter((p) => p[3].includes(d)).length ?? 0) > 1;
    /** the dialect's entry is where it was, on the main line, and whole */
    const keptPlace = (d: number) => {
      const [e, ...more] = fromOf(d);
      return !!e && !more.length && !e.merged && !ownSplit(d, e.from) && stayed(e.from, place) && e.from.level === origins[0]!.level && e.from.code === origins[0]!.code;
    };
    const classes = new Set<ChangeClass>();
    const involved = new Set<number>();
    // Each dialect's items, then each item once with the dialects it is about: where the entry came
    // from first, then the fields in order. （無更動） only when no dialect changed.
    const unchanged = dialects.length > 0 && !changes.size ? "（無更動）" : "";
    // Several entries made one, in a dialect or across them: 合併：108 年度・中高級 11-63（海陸、詔安）、
    // 11-64（四縣、大埔、饒平）, by year, level and code, the headword where it is another word
    // (4-84「弇塞塞」), the dialects where not all; the new place when it is none of them. 換級別 too
    // when one was at another level, else 換編號 when none stayed.
    let mergedHtml = "";
    const mergedSubs = ["合併"];
    if (new Set(own.map((p) => `${p.level}|${p.code}`)).size > 1) {
      const now = headsAt(key);
      const everyone = all.filter((d) => continued(d).length).length;
      const at = [...own]
        .sort(byPlace)
        .map((p, i, ps) => {
          const prev = ps[i - 1];
          const sameYear = prev?.year === p.year;
          const ds = all.filter((d) => continued(d).some((e) => placeKey(e.from) === placeKey(p)));
          const was = headsAt(placeKey(p));
          const heads = (others ? !others.includes(p) : was.some((h) => now.includes(h))) ? "" : was.map((h) => quoted(h, c.word?.forms.includes(h) ? undefined : c.word && idOf(h))).join("");
          return `${sameYear ? "" : `${p.year} 年度・`}${hl(`${sameYear && prev!.level === p.level ? "" : `${esc(ctx.levelName(p.level))} `}${esc(p.code)}`)}${heads}${among(ds, everyone)}`;
        });
      const stays = own.some((p) => stayed(p, place));
      if (own.some((p) => !sameLevel(p, place))) mergedSubs.push("換級別");
      else if (!stays) mergedSubs.push("換編號");
      mergedHtml = `合併：${at.join("、")}${stays ? "" : ` → ${placeHtml(place)}`}${unchanged}`;
    }
    const byItem = new Map<string, RecordItem & { rank: number }>();
    const add = (d: number, rank: number, html: string, cls?: ChangeClass, subs?: string[]) =>
      getOr(byItem, html, () => ({ dialects: [], html, rank, cls, subs })).dialects.push(d);
    for (const d of all) {
      const mine = fromOf(d);
      const merged = !!mergedHtml && continued(d).length > 0;
      /** its earlier entries that went on whole */
      const plain = mine.filter((e) => !splitAt(d, e.from));
      if (!mine.length) {
        if (!addedHere.includes(d)) continue;
        add(d, 0, hl("新增"), "attr", ["新增"]);
        classes.add("attr");
        involved.add(d);
      } else if (merged) {
        add(d, 0, mergedHtml, "attr", mergedSubs);
      } else if (plain.length === 1 && stayed(plain[0]!.from, place)) {
        // From the old 初級 (another code): 沿用 110 年度・初級 3-46.
        const from = plain[0]!.from;
        const old = from.level !== place.level || from.code !== place.code ? `・${esc(ctx.levelName(from.level))} ${esc(from.code)}` : "";
        add(d, 0, `沿用 ${hl(`${from.year} 年度`)}${old}${unchanged}`);
      } else if (plain.length) {
        // 改列：113 年度・高級 8-156 → 中級, levels and codes marked.
        const from = plain.map((e) => `${e.from.year} 年度・${placeHtml(e.from)}`).join("、");
        add(d, 0, `改列：${from} → ${hl(esc(ctx.levelName(place.level)))}${unchanged}`, "attr", [
          plain.some((e) => e.from.level !== place.level) ? "換級別" : "換編號",
        ]);
      }
      for (const { from, places } of splits.get(d) ?? []) {
        // 分割：113 年度・高級 2-78 → 高級 2-63（詔安）、2-78「譴呲呲仔」「閼捽捽仔」（四縣、海陸…）: the
        // headwords of the other places, the dialects where not all.
        const everyone = new Set(places.flatMap((p) => p[3])).size;
        const at = places.map(([level, code, heads, ds], i) => {
          const here = level === place.level && code === place.code;
          const where = i && places[i - 1]![0] === level ? hl(esc(code)) : placeHtml({ level, code });
          return `${where}${here ? "" : heads.map(([h, id]) => quoted(h, id)).join("")}${among(ds, everyone)}`;
        });
        // Merged too, the merge says whether it moved; split off to an entry that was there, its code is not new.
        const moved = merged ? [] : !sameLevel(from, place) ? ["換級別"] : !ownSplit(d, from) && !origins.some((p) => stayed(p, place)) ? ["換編號"] : [];
        add(d, 0, `分割：${from.year} 年度・${placeHtml(from)} → ${at.join("、")}`, "attr", ["分割", ...moved]);
        classes.add("attr");
      }
      if (mine.length && !keptPlace(d)) {
        classes.add("attr");
        involved.add(d);
      }
      for (const [name, { field, kind, cls, ds, texts }] of changes) {
        if (!ds.includes(d)) continue;
        classes.add(cls);
        involved.add(d);
        // 讀音：faiˋ → faiˊ, the earlier text grey, what is new marked (src/textdiff.ts).
        const pair = [...texts].find(([, tds]) => tds.includes(d))?.[0];
        if (pair === undefined) {
          add(d, 1 + field, esc(name), cls, [subOf(field, kind)]);
          continue;
        }
        const [was, now] = pair.split("\0") as [string, string];
        // 更改用字 by swap (the headword's spacing aside: it may differ too).
        const flat = (x: string) => (field === 0 ? x.replace(/\s+/g, "") : x);
        const subs = cls === "hanzi" ? swapLabels(flat(was), flat(now)) : [subOf(field, kind)];
        const show = kind === 6 ? formatChange(field === 1 ? wholeChange : DETAILED[field]![1]) : kind === 4 && field !== 0 ? swapsChange : DETAILED[field]![1];
        add(d, 1 + field, `${esc(name)}：${show(was, now)}`, cls, subs);
      }
    }
    const shown = new Set([...byItem.values()].flatMap((x) => x.dialects));
    const items = [...byItem.values()]
      .sort((x, y) => x.rank - y.rank || x.dialects[0]! - y.dialects[0]!)
      .map(({ dialects: ds, html, cls, subs }) => ({
        dialects: ds.length === shown.size ? [] : ds,
        // A merge or split is about the dialects whose entry was not kept where it was.
        of: html === mergedHtml || subs?.includes("分割") ? ds.filter((d) => !keptPlace(d)) : ds,
        html,
        cls,
        subs,
      }));
    records.push({ place, items, classes, dialects: involved });
  }
  for (const [key, { place, ds }] of added)
    if (!into.has(key)) records.push({ place, items: [{ dialects: [], of: ds, html: hl("新增"), cls: "attr", subs: ["新增"] }], classes: new Set(["attr"]), dialects: new Set(ds) });
  // What is left when the other words' places are: those still reached from the latest entry.
  const shown = new Set([currentKey]);
  const kept = links.filter((l) => !elsewhere.has(`${placeKey(l.from)}>${placeKey(l.to)}`));
  for (const at of shown) for (const l of kept) if (placeKey(l.to) === at) shown.add(placeKey(l.from));
  const on = (p: Place) => shown.has(placeKey(p));
  return {
    past: [...past.values()].filter((p) => on(p.place)).map(whole),
    records: records.filter((r) => on(r.place)),
    links: kept.filter((l) => on(l.to)),
    departures: [...departures.values()].filter((x) => on(x.from) && mainly.has(placeKey(x.from))),
    arrivals: arrivals.filter((x) => on(x.to)),
  };
}

/**
 * One list entry's source text, folded under its heading (`note`: after its code): first what the dialects say of the
 * meaning (part of speech, gloss, note; what all share given once, the rest with the dialects'
 * chips), then each dialect's headword, reading and examples (without their translations),
 * dialects whose three are the same together.
 */
export function versionsHtml(ctx: HistoryContext, place: Place, note: string, versions: Version[], record?: HistoryRecord, status = statusHtml(record)): string {
  const vs = [...versions].sort((a, b) => a.d - b.d);
  const many = vs.length > 1;
  const field = (title: string, key: (v: Version) => string, show: (v: Version) => string) => {
    const groups = new Map<string, Version[]>();
    for (const v of vs) pushTo(groups, key(v), v);
    if (groups.size === 1 && !key(vs[0]!)) return "";
    const rows = [...groups].map(([k, g]) => {
      const chips = groups.size > 1 || (many && g.length < vs.length) ? dialectChips(ctx, g.map((v) => v.d)) : "";
      return `<div class="orig-val">${chips ? `<div class="orig-who">${chips}</div>` : ""}${k ? show(g[0]!) : `<span class="none">（無）</span>`}</div>`;
    });
    return `<dt>${esc(title)}</dt><dd>${rows.join("")}</dd>`;
  };
  const examples = (v: Version) =>
    `<ul class="orig-ex">${v.examples
      .map(([t, , tag]) => exampleItem(linesHtml(t), tag))
      .join("")}</ul>`;
  const meaning = `${field("詞性", (v) => v.pos.join("、"), (v) => esc(v.pos.join("、")))}${field("詞義", (v) => v.gloss, (v) => linesHtml(v.gloss))}${field(
    "備註",
    (v) => v.note,
    (v) => linesHtml(v.note),
  )}`;
  // Per dialect: headword, reading, examples.
  const byDialect = new Map<string, Version[]>();
  for (const v of vs) pushTo(byDialect, JSON.stringify([v.raw, v.examples.map(([t, , tag]) => [t, tag])]), v);
  const dialects = [...byDialect.values()]
    .map((g) => {
      const v = g[0]!;
      const dd = (title: string, html: string) => (html ? `<dt>${esc(title)}</dt><dd>${html}</dd>` : "");
      return `<div class="orig-d">${many ? `<div class="orig-who">${dialectChips(ctx, g.map((x) => x.d))}</div>` : ""}<dl>${dd(
        "詞條",
        v.raw[0] ? `<span class="raw">${esc(v.raw[0])}</span>` : "",
      )}${dd("發音", v.raw[1] ? `<span class="fp">${esc(v.raw[1])}</span>` : "")}${dd("例句", v.examples.length ? examples(v) : "")}</dl></div>`;
    })
    .join("");
  const changes = record?.classes.size ? `<div class="hist-in"><p class="hist-label">異動</p>${recordItemsHtml(record, ctx)}</div>` : "";
  return `<details><summary><span class="src-place">${placeHeading(ctx, place, versions)}${esc(note)}</span>${status}</summary>${changes}<div class="orig">${changes ? `<p class="hist-label">原文</p>` : ""}
    ${meaning ? `<dl>${meaning}</dl>` : ""}${dialects}
  </div></details>`;
}

/**
 * A list entry without the page's word that part of the page's went on as or (`came`) the page's came from, linked to
 * the word there: 115 年度・[饒平][詔安]・基礎級・7-39「睡」; its text where no word there has a page (靴筒).
 */
function neighbourHtml(ctx: HistoryContext, { from, to, words, dialects, how, entry }: Neighbour, came: boolean): string {
  const title = how === "合併" ? "這一條併入上面的詞條" : came ? "這一條有一部分分到上面的詞條" : "下面的詞條有一部分分到這一條";
  const status = how ? `<span class="hist-status"><span class="badge chg" title="${title}">${how}</span></span>` : "";
  if (entry && ![...words.values()].some(Boolean)) return versionsHtml(ctx, entry.place, entry.heads, entry.versions, undefined, status);
  const at = came ? from : to;
  const ds = dialects.size < DIALECTS.length ? [dialectChips(ctx, dialects)] : [];
  const heads = [...words].map(([h, id]) => quoted(h, id)).join("");
  return `<div class="src-out"><span class="src-place">${[`${at.year} 年度`, ...ds, esc(ctx.levelName(at.level)), esc(at.code)].join("・")}${heads}</span>${status}</div>`;
}

export interface HistoryHtml {
  /** folded source text of the earlier years' list entries, newest first, each with its changes; key: as in `links` */
  sources: { key: string; html: string; hollow?: boolean }[];
  /** which list entry each went on to (site/timeline.ts) */
  links: TimelineEdge[];
  /** key in `links` of the k-th concept's entry at a place */
  keyAt: (k: number, p: Place) => string;
  /** the changes of the word's list entry at a place (none for the earliest year compared) */
  recordAt: (p: Place) => HistoryRecord | undefined;
  /** what was compared (scopeNote), or "" when no earlier year was */
  scope: string;
}

/** Short names of the change classes, at the right of a 資料來源 heading. */
const CLASS_SHORT: Record<ChangeClass, string> = {
  hanzi: "用字",
  attr: "詞目屬性",
  headword: "詞目・讀音",
  content: "其他內容",
};

/** Badges of the subgroups shown by name: what changed of the attributes, headword and reading. */
const SUB_SHORT: Record<string, string> = { 詞目其他寫法: "其他寫法" };

/** What changed at a list entry, against the lists before it: its classes, or 無更動. */
function statusHtml(r: HistoryRecord | undefined): string {
  if (!r) return "";
  if (!r.classes.size) return `<span class="hist-status same">無更動</span>`;
  // The attributes, headword and reading by what changed (新增, 合併, 詞性, 讀音 …), the rest by class.
  const labels = CHANGE_KINDS.filter((k) => r.classes.has(k)).flatMap((k) => {
    const subs = new Set(r.items.filter((x) => x.cls === k).flatMap((x) => x.subs ?? []));
    const named = k === "attr" || k === "headword" ? CHANGE_SUBS[k]!.filter((x) => subs.has(x)) : [];
    return named.length ? named.map((x) => SUB_SHORT[x] ?? x) : [CLASS_SHORT[k]];
  });
  return `<span class="hist-status">${labels.map((x) => `<span class="badge chg">${x}</span>`).join("")}</span>`;
}

/** Newest first, then by level and code. */
const byPlace = (a: Place, b: Place) => b.year - a.year || a.level - b.level || compareCodes(a.code, b.code);

/** 比對 107–115 年度的詞表（107：初級、中級、中高級；…），110 和 111、113 和 114 年度合為一次比較… */
export function scopeNote(ctx: HistoryContext): string {
  const years = ctx.snapshots.map(([y]) => y);
  // 基礎級（沒有大埔）、初級…: a level some dialect did not publish that year
  const levels = ([, ls, missing]: Snapshot) =>
    ls
      .map((l) => {
        const no = (missing ?? []).filter(([x]) => x === l).map(([, d]) => ctx.dialectName(d));
        return `${ctx.levelName(l)}${no.length ? `（沒有${no.join("、")}）` : ""}`;
      })
      .join("、");
  const together = ctx.editions.filter((e) => e.length > 1 && e.every((y) => years.includes(y))).map((e) => e.join(" 和 "));
  return `比對 ${years[0]}–${years.at(-1)} 年度的詞表（${ctx.snapshots.map((s) => `${s[0]}：${levels(s)}`).join("；")}），${
    together.length ? `${together.join("、")} 年度合為一次比較，` : ""
  }每個級別和它前一次公布的版本比較。`;
}

/**
 * The entry page's part of 資料來源: the earlier list entries of the word's concepts, each with what
 * changed there; the changes of the latest year's entries for their own rows (recordAt).
 */
export function historyHtml(concepts: HistoryInput[], ctx: HistoryContext): HistoryHtml {
  // A place may be in the history of two of the concepts: one row when it is the same entry (split
  // into both, 臨時), else a row for each.
  const keyAt = (k: number, p: Place) => `${k}|${placeKey(p)}`;
  if (!ctx.snapshots.some(([y]) => y < ctx.year)) return { sources: [], links: [], keyAt, recordAt: () => undefined, scope: "" };
  const past: (PastEntry & { key: string })[] = [];
  const links: TimelineEdge[] = [];
  /** the list entries without the word beside the page's, by place */
  const elsewhere = new Map<string, Neighbour & { key: string; at: Place; came: boolean }>();
  /** `row`: the page's */
  const beside: { row: string; x: Neighbour; came: boolean }[] = [];
  const records = new Map<string, HistoryRecord>();
  concepts.forEach((c, k) => {
    const h = conceptHistory(c, ctx);
    /** key of a place here → key of the row it shares */
    const shared = new Map<string, string>();
    const fuller = new Set<string>();
    for (const p of h.past) {
      const key = keyAt(k, p.place);
      const same = (a: Version, b: Version) => a.d === b.d && a.raw[0] === b.raw[0] && a.gloss === b.gloss;
      const row = past.find((x) => placeKey(x.place) === placeKey(p.place) && x.versions.some((a) => p.versions.some((b) => same(a, b))));
      if (!row) {
        past.push({ ...p, key });
        continue;
      }
      shared.set(key, row.key);
      if (p.versions.length > row.versions.length) {
        fuller.add(placeKey(p.place));
        row.heads = p.heads;
      }
      row.versions = [...row.versions, ...p.versions.filter((b) => !row.versions.some((a) => same(a, b)))];
      row.merged &&= p.merged;
    }
    const rowAt = (p: Place) => shared.get(keyAt(k, p)) ?? keyAt(k, p);
    links.push(...h.links.map((l) => ({ ...l, from: rowAt(l.from), to: rowAt(l.to) })));
    beside.push(...h.departures.map((x) => ({ row: rowAt(x.from), x, came: false })), ...h.arrivals.map((x) => ({ row: rowAt(x.to), x, came: true })));
    for (const r of h.records) if (!records.has(placeKey(r.place)) || fuller.has(placeKey(r.place))) records.set(placeKey(r.place), r);
  });
  // Not where the page has the entry itself (臨時, split into two of its concepts).
  const here = new Set([...past.map((p) => placeKey(p.place)), ...concepts.map((c) => placeKey({ year: ctx.year, level: c.level, code: c.code }))]);
  for (const { row, x, came } of beside) {
    const at = came ? x.from : x.to;
    const aside = !!x.how;
    if (here.has(placeKey(at))) {
      const from = came && past.find((p) => placeKey(p.place) === placeKey(at));
      if (from) links.push({ from: from.key, to: row, aside });
      continue;
    }
    const other = getOr(elsewhere, placeKey(at), () => ({ ...x, words: new Map(), dialects: new Set(), key: `>${placeKey(at)}`, at, came }));
    for (const w of x.words) other.words.set(...w);
    for (const d of x.dialects) other.dialects.add(d);
    const [from, to] = came ? [other.key, row] : [row, other.key];
    if (!links.some((l) => l.from === from && l.to === to)) links.push({ from, to, aside });
  }
  past.sort((a, b) => byPlace(a.place, b.place) || Number(a.merged) - Number(b.merged));
  const recordAt = (p: Place) => records.get(placeKey(p));
  return {
    sources: [
      ...past.map((p) => ({ year: p.place.year, key: p.key, html: versionsHtml(ctx, p.place, p.heads, p.versions, recordAt(p.place)) })),
      ...[...elsewhere.values()].sort((a, b) => byPlace(a.at, b.at)).map((x) => ({ year: x.at.year, key: x.key, html: neighbourHtml(ctx, x, x.came), hollow: true })),
    ].sort((a, b) => b.year - a.year),
    links,
    keyAt,
    recordAt,
    scope: scopeNote(ctx),
  };
}
