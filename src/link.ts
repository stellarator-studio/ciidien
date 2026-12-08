/**
 * Cross-year links: which entry of an earlier year's word lists each entry of a later year
 * continues. Matched per dialect, across levels (a word often changes level).
 *
 * Rules, tried in order; each pass only looks at earlier entries no previous pass linked:
 *   1. same place      same level, code and main hanzi (the old 初級's codes are not the new ones)
 *   2. same code       same level and code, other hanzi, meaning or reading alike (濞 → 鼻); more alike
 *                      when they share no hanzi, and when the old hanzi is free elsewhere (109 moved many
 *                      codes by one: 架 16-21 → 16-22, not 份 16-21)
 *   3. same word       same main hanzi elsewhere (level or code changed), meaning or reading alike
 *   4. alternate       the old main hanzi is one of the new entry's other wordings （）【】, or the
 *                      other way round (搉門 → 𢼛門（搉門）, 饒（饒赦） → 饒赦（饒）); meaning
 *                      alike, or that wording read the same
 *   5. concept         where the other dialects' entries of its concept went (moved or not): the
 *                      same dialect's entry there, meaning a little alike (寒颼颼 → 寒搐搐)
 *   6. meaning         meaning very alike and the same syllables (tones aside)
 * A later entry may continue several earlier ones: two entries merged into one (睡「睡覺」 and
 * 睡「睡；躺」 → 睡「睡；躺」). An earlier entry goes on as one later entry, and also, when it was split, as
 * later ones that would be new otherwise (`splitFrom`: 插「插；理會」 → 插「理會」 and 插「插」).
 * What the rules get wrong is set by hand (data/mapping/link-overrides.tsv, `readOverrides`), before them.
 */
import { getOr, pushTo } from "./collections.ts";
import { DIALECTS, EDITIONS, headHanzi, oldBeginnerList, sameLevel, type Entry } from "./model.ts";
import { hanziLength, pinyinAlternatives, toneless } from "./notation.ts";

export type LinkRule = "same place" | "same word" | "alternate" | "same code" | "concept" | "meaning" | "split" | "override";
export type LinkKind = "same" | "moved" | "renamed";

export interface Link {
  from: Entry;
  to: Entry;
  rule: LinkRule;
  /** same: same level, code and main hanzi; moved: same main hanzi elsewhere; renamed: main hanzi changed. */
  kind: LinkKind;
  /** Another earlier entry links to the same later entry first: this one was merged into it. */
  merged: boolean;
  /** `from` goes on as another entry first: `to` was split off from it (rule "split"). */
  split?: true;
}

export interface YearLinks {
  links: Link[];
  /** Later entries continuing no earlier one. */
  added: Entry[];
  /** Earlier entries no later one continues. */
  removed: Entry[];
}

/** Set by hand: `from` goes on as `to`; without `to` as nothing in that edition, without `from` `to` is new. */
export interface LinkOverride {
  from?: Entry;
  to?: Entry;
}

/** Level and code; the old 初級's codes (oldBeginnerList) are not the new ones. */
const place = (e: Entry) => `${oldBeginnerList(e.year, e.level) ? "old " : ""}${e.level}|${e.code}`;
const allHanzi = (e: Entry) => new Set([...e.forms.map((f) => f.hanzi), ...(e.mentions ?? [])]);

const readingCache = new WeakMap<Entry, [Set<string>, Set<string>]>();

/** Readings of the entry's main form (pinyinAlternatives), with or without tones. */
function readings(e: Entry, tones: boolean): Set<string> {
  let r = readingCache.get(e);
  if (!r) {
    const main = e.forms[0];
    const all = main ? pinyinAlternatives(main.pinyin, hanziLength(main.hanzi)).filter(Boolean) : [];
    r = [new Set(all), new Set(all.map(toneless))];
    readingCache.set(e, r);
  }
  return r[tones ? 0 : 1];
}

const sameReading = (a: Entry, b: Entry, tones = true) => {
  const rb = readings(b, tones);
  return [...readings(a, tones)].some((r) => rb.has(r));
};

/** 0–1: twice the longest common subsequence over the summed lengths, punctuation ignored. */
export function textSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const norm = (s: string) => [...s.replace(/[\s。，、；：！？「」『』（）()…—．.,;:!?]/g, "")];
  const x = norm(a);
  const y = norm(b);
  if (!x.length && !y.length) return 1;
  if (!x.length || !y.length) return 0;
  let prev = new Array<number>(y.length + 1).fill(0);
  for (const cx of x) {
    const cur = [0];
    for (let j = 0; j < y.length; j++) cur.push(cx === y[j] ? prev[j]! + 1 : Math.max(prev[j + 1]!, cur[j]!));
    prev = cur;
  }
  return (2 * prev[y.length]!) / (x.length + y.length);
}

const glossSim = (a: Entry, b: Entry) => textSimilarity(a.gloss, b.gloss);
/** Meaning or reading alike enough to call two entries with related wordings the same word. */
const alike = (a: Entry, b: Entry) => sameReading(a, b) || glossSim(a, b) >= 0.4;

/**
 * Alike, for two entries with the same code. Those with no hanzi in common must be read the same or
 * very alike in meaning (接近 → 偎去「接近」, not 零嗒「零食」 → 食品「食品」); 「（量詞）」, which every measure
 * word has, is no likeness. An entry whose hanzi are free elsewhere (`movedOn`) must mean the same here.
 */
function alikeInPlace(a: Entry, b: Entry, movedOn: boolean): boolean {
  const meaning = (e: Entry) => e.gloss.replace(/量詞?(?=[，,）)])/g, "");
  const sim = textSimilarity(meaning(a), meaning(b));
  if (movedOn) return sim >= 0.8;
  const hs = new Set([...allHanzi(a)].flatMap((h) => [...h]));
  const shared = [...allHanzi(b)].some((h) => [...h].some((c) => c !== "仔" && c !== "…" && c !== "." && hs.has(c)));
  return sameReading(a, b) || sim >= (shared ? 0.4 : 0.6);
}

/**
 * `a`'s main wording is among `b`'s other wordings, read the same in both
 * (漕大雨 coo tai bbu^ → 拚大雨（漕大雨 coo tai bbu^）).
 */
function wordingKept(a: Entry, b: Entry): boolean {
  const norm = (p: string) => p.replace(/\s+/g, " ").trim();
  const main = a.forms[0];
  return !!main && norm(main.pinyin) !== "" && b.forms.slice(1).some((f) => f.hanzi === main.hanzi && norm(f.pinyin) === norm(main.pinyin));
}

const SENSES = /[；;\n]/;
/** A gloss's senses: 「認得；曾經」 → 認得, 曾經; what explains one (「認得，「毋識」即為…」) left out. */
const senses = (gloss: string, by = SENSES) =>
  gloss
    .split(by)
    .map((s) => s.replace(/，「.*/s, "").trim())
    .filter(Boolean);
const sameSense = (a: string, b: string) => textSimilarity(a, b) >= 0.8;

/**
 * How alike `b`, which continues no entry, is to the earlier entry `a` it was split off from, `a` going on
 * as `main`; 0 when it was not:
 * - a wording of `a` listed on its own, no longer beside `main`'s (臨時（臨時及日） → 臨時及日 and 臨時);
 * - some of `a`'s several senses (味「味道；菜湯」 → 味「味道」 and 味「菜湯」; 仰「怎樣、怎麼」 → 仰「怎樣」 and
 *   仰「怎麼、如此」, when the two share none).
 */
function splitFrom(a: Entry, main: Entry, b: Entry): number {
  const head = headHanzi(b);
  const was = a.forms.filter((f) => f.hanzi === head);
  const listed = was.some((f) => !main.forms.some((g) => g.hanzi === head && g.variety === f.variety));
  if (listed && glossSim(a, b) >= 0.4) return 1 + glossSim(a, b);
  if (!was.length && !b.forms.some((f) => f.hanzi === headHanzi(a))) return 0;
  const part = (by: RegExp, apart: boolean) => {
    const all = senses(a.gloss, by);
    const mine = all.filter((s) => senses(b.gloss, by).some((x) => sameSense(s, x)));
    if (!mine.length || mine.length === all.length) return false;
    const kept = senses(main.gloss, by);
    return !apart || (all.some((s) => kept.some((x) => sameSense(s, x))) && !mine.some((s) => kept.some((x) => sameSense(s, x))));
  };
  return part(SENSES, false) || (headHanzi(a) === headHanzi(main) && part(/[；;\n、]/, true)) ? glossSim(a, b) : 0;
}

export function linkYears(older: Entry[], newer: Entry[], overrides: LinkOverride[] = []): YearLinks {
  const links: Link[] = [];
  const linkedFrom = new Set<Entry>();
  const linkedTo = new Map<Entry, Link[]>();

  const link = (from: Entry, to: Entry, rule: LinkRule) => {
    const kind: LinkKind = headHanzi(from) !== headHanzi(to) ? "renamed" : place(from) === place(to) ? "same" : "moved";
    const l: Link = { from, to, rule, kind, merged: linkedTo.has(to) };
    links.push(l);
    linkedFrom.add(from);
    pushTo(linkedTo, to, l);
  };

  for (const { from, to } of overrides) if (from && to) link(from, to, "override");
  /** entries the rules leave alone: ended, or new, by hand */
  const apart = new Set(overrides.flatMap(({ from, to }) => (from && to ? [] : [from ?? to!])));

  /**
   * One pass: each still unlinked earlier entry takes its best candidate. Unlinked later entries
   * win over linked ones (a merge is the last resort), then same level, then meaning.
   */
  const pass = (rule: LinkRule, from: Entry[], candidates: (e: Entry) => Entry[], ok: (a: Entry, b: Entry) => boolean) => {
    // Earlier entries with an unlinked candidate go first, so a merge never takes the place
    // another entry needs.
    const plans = from
      .filter((a) => !linkedFrom.has(a))
      .map((a) => ({ a, cs: candidates(a).filter((b) => ok(a, b)) }))
      .filter((p) => p.cs.length);
    const score = (a: Entry, b: Entry) => (linkedTo.has(b) ? 0 : 4) + (sameLevel(a, b) ? 2 : 0) + (sameReading(a, b) ? 1 : 0) + glossSim(a, b);
    for (const free of [true, false]) {
      for (const { a, cs } of plans) {
        if (linkedFrom.has(a)) continue;
        // Merging into an entry another one continues needs the meaning, not just the sound, or
        // the old wording kept with its reading (起胮 + 起𱱿 → 起胮（起𱱿）); not an entry with the other
        // only among its wordings (叼【叮（咬）】「叮咬」 is not 咬「咬」), unless its gloss names the old one.
        const mergeable = (b: Entry) =>
          glossSim(a, b) >= 0.5 ||
          (rule === "same word" && sameReading(a, b) && glossSim(a, b) >= 0.3) ||
          (rule === "alternate" && (wordingKept(a, b) || (wordingKept(b, a) && !!b.mentions?.includes(headHanzi(a)))));
        const pool = cs.filter((b) => linkedTo.has(b) !== free && (free || mergeable(b)));
        if (!pool.length) continue;
        const best = pool.reduce((x, y) => (score(a, y) > score(a, x) ? y : x));
        link(a, best, rule);
      }
    }
  };

  const dialects = DIALECTS.map(({ id }) => {
    const news = newer.filter((e) => e.dialect === id && !apart.has(e));
    return { olds: older.filter((e) => e.dialect === id && !apart.has(e)), news, byPlace: new Map(news.map((e) => [place(e), e])) };
  });
  for (const { olds, news, byPlace } of dialects) {
    const byMain = new Map<string, Entry[]>();
    const byAny = new Map<string, Entry[]>();
    for (const e of news) {
      pushTo(byMain, headHanzi(e), e);
      for (const h of allHanzi(e)) pushTo(byAny, h, e);
    }
    const atPlace = (a: Entry) => (byPlace.has(place(a)) ? [byPlace.get(place(a))!] : []);
    const order = new Map(news.map((e, i) => [e, i]));
    /** Later entries whose main hanzi is one of the earlier entry's wordings, in list order. */
    const mainIsAnyOf = (a: Entry) => [...allHanzi(a)].flatMap((h) => byMain.get(h) ?? []).sort((x, y) => order.get(x)! - order.get(y)!);

    pass("same place", olds, atPlace, (a, b) => headHanzi(a) === headHanzi(b));
    // Not into a list published for the first time (108 詔安 初級): its words are other entries.
    const levels = new Set(olds.map((e) => e.level));
    const movedOn = (a: Entry) => (byMain.get(headHanzi(a)) ?? []).some((b) => levels.has(b.level) && !linkedTo.has(b) && alike(a, b));
    // Free elsewhere with the meaning as here or closer, the old hanzi among its wordings: 極苦「…極苦」
    // 2-12 → 2-13, not 極酸「…極酸」 2-12.
    const closerElsewhere = (a: Entry, here: Entry) =>
      headHanzi(a) !== headHanzi(here) &&
      !sameReading(a, here) &&
      (byAny.get(headHanzi(a)) ?? []).some((b) => b !== here && levels.has(b.level) && !linkedTo.has(b) && glossSim(a, b) >= Math.max(0.8, glossSim(a, here)));
    pass("same code", olds, atPlace, (a, b) => alikeInPlace(a, b, movedOn(a)) && !closerElsewhere(a, b));
    pass("same word", olds, (a) => byMain.get(headHanzi(a)) ?? [], alike);
    pass(
      "alternate",
      olds,
      (a) => [...(byAny.get(headHanzi(a)) ?? []), ...mainIsAnyOf(a)],
      (a, b) => alike(a, b) || wordingKept(a, b) || wordingKept(b, a),
    );
  }

  // 5. Concepts: where the other dialects' entries of an earlier concept went.
  const target = new Map<string, Map<string, number>>(); // earlier place → later place → count
  for (const l of links) {
    const m = getOr(target, place(l.from), () => new Map<string, number>());
    m.set(place(l.to), (m.get(place(l.to)) ?? 0) + 1);
  }
  for (const { olds, news, byPlace } of dialects) {
    pass(
      "concept",
      olds,
      (a) =>
        [...(target.get(place(a)) ?? [])].map(([p]) => byPlace.get(p)).filter((b): b is Entry => !!b),
      (a, b) => glossSim(a, b) >= 0.3 || sameReading(a, b, false),
    );
    // 6. Meaning: the leftovers, unlinked on both sides. Looked up by reading (tones aside) first:
    // comparing every gloss with every other is too slow when a whole level has nothing to link
    // to (114 against 113, which only has 高級).
    const freeNews = news.filter((b) => !linkedTo.has(b));
    const order = new Map(freeNews.map((e, i) => [e, i]));
    const byReading = new Map<string, Entry[]>();
    for (const b of freeNews) for (const r of readings(b, false)) pushTo(byReading, r, b);
    const readAlike = (a: Entry) =>
      [...new Set([...readings(a, false)].flatMap((r) => byReading.get(r) ?? []))].sort((x, y) => order.get(x)! - order.get(y)!);
    pass("meaning", olds, readAlike, (a, b) => sameReading(a, b, false) && glossSim(a, b) >= 0.8);
  }

  // Splits: what is still new, against the earlier entries that went on elsewhere. Not in a list
  // published for the first time, 基礎級 from the old 初級 aside.
  for (const { olds, news } of dialects) {
    const levels = new Set(olds.map((e) => e.level));
    const byAny = new Map<string, Link[]>();
    for (const l of links) if (l.from.dialect === news[0]?.dialect && !l.split) for (const h of allHanzi(l.from)) pushTo(byAny, h, l);
    for (const b of news) {
      if (linkedTo.has(b)) continue;
      const from = [...new Set([...allHanzi(b)].flatMap((h) => byAny.get(h) ?? []))]
        .filter((l) => levels.has(b.level) || sameLevel(l.from, b))
        .map((l) => ({ a: l.from, sim: splitFrom(l.from, l.to, b) }))
        .filter((x) => x.sim > 0)
        .sort((x, y) => y.sim - x.sim)[0]?.a;
      if (!from) continue;
      link(from, b, "split");
      links.at(-1)!.split = true;
    }
  }

  return {
    links,
    added: newer.filter((e) => !linkedTo.has(e)),
    removed: older.filter((e) => !linkedFrom.has(e)),
  };
}

/**
 * The years' entries by edition (EDITIONS), each under its last year, the later year's entries
 * first (as previousState lists them). A year no edition names is one of its own; years of one
 * edition must not publish the same list (level × dialect).
 */
export function editions(snapshots: Map<number, Entry[]>, groups: readonly (readonly number[])[] = EDITIONS): Map<number, Entry[]> {
  const out = new Map<number, Entry[]>();
  const years = [...snapshots.keys()].sort((a, b) => a - b);
  for (const y of years) {
    const ys = (groups.find((g) => g.includes(y)) ?? [y]).filter((x) => snapshots.has(x));
    const key = ys.at(-1)!;
    if (out.has(key)) continue;
    const seen = new Map<string, number>();
    for (const x of ys)
      for (const e of snapshots.get(x)!) {
        const at = seen.get(list(e));
        if (at !== undefined && at !== x) throw new Error(`edition ${ys.join("+")}: ${x} and ${at} both publish ${list(e)}`);
        seen.set(list(e), x);
      }
    out.set(key, [...ys].reverse().flatMap((x) => snapshots.get(x)!));
  }
  return out;
}

/** The years of each edition (`editions`), under its last year. */
export const editionYears = (editionEntries: Map<number, Entry[]>): Map<number, number[]> =>
  new Map([...editionEntries].map(([y, es]) => [y, [...new Set(es.map((e) => e.year))].sort((a, b) => a - b)]));

/**
 * The word lists in force just before `year`: for each level and dialect, the latest earlier year
 * (or edition, `editions`) that published it. 114 has no 高級, so 115's is against 113's.
 */
export function previousState(snapshots: Map<number, Entry[]>, year: number): Entry[] {
  const out: Entry[] = [];
  const done = new Set<string>();
  for (const y of [...snapshots.keys()].filter((y) => y < year).sort((a, b) => b - a)) {
    const entries = snapshots.get(y)!.filter((e) => !done.has(list(e)));
    for (const e of entries) done.add(list(e));
    out.push(...entries);
  }
  return out;
}

/** The list an entry is in, as published or not in a year: its level and dialect. */
const list = (e: Entry) => `${e.level}|${e.dialect}`;

/**
 * The rows of data/mapping/link-overrides.tsv, by edition (`editions`): `from` and `to` are places
 * (year:level:code, 111:4:2-198), from_hanzi and to_hanzi the main hanzi there, so that a row no longer
 * right for the data is noticed. `to` only a year (112): `from` goes on as nothing in its edition. No
 * `from`: `to` is new.
 */
export function readOverrides(rows: Record<"dialect" | "from" | "from_hanzi" | "to" | "to_hanzi", string>[], snapshots: Map<number, Entry[]>): Map<number, LinkOverride[]> {
  const out = new Map<number, LinkOverride[]>();
  for (const r of rows) {
    const fail = (why: string): never => {
      throw new Error(`link-overrides.tsv: ${r.dialect} ${r.from} ${r.from_hanzi} → ${r.to} ${r.to_hanzi}: ${why}`);
    };
    const find = (at: string, hanzi: string): Entry => {
      const [y, level, code] = at.split(":");
      const found = [...snapshots.values()].flat().filter((e) => e.year === Number(y) && e.dialect === r.dialect && e.level === Number(level) && e.code === code && headHanzi(e) === hanzi);
      return found.length === 1 ? found[0]! : fail(`${found.length} entries at ${at} ${hanzi}`);
    };
    const year = Number(r.to.split(":")[0]);
    const edition = [...snapshots].find(([y, es]) => y === year || es.some((e) => e.year === year))?.[0] ?? fail(`no edition of ${year}`);
    const from = r.from ? find(r.from, r.from_hanzi) : undefined;
    const to = r.to.includes(":") ? find(r.to, r.to_hanzi) : undefined;
    if (!from && !to) fail("neither an earlier entry nor a later one");
    pushTo(out, edition, { ...(from && { from }), ...(to && { to }) });
  }
  return out;
}

/**
 * The links of every year (the site: every edition, `editions`) to the state just before it
 * (previousState), oldest year first.
 * - A year that publishes only some lists (113: 高級; 114: 基礎級–中高級) does not take an earlier
 *   entry of a list it leaves out while the next list of that level continues it at that level: the word is listed at both levels (準則, 中級 9-244 and 高級 8-372, every year), it did
 *   not move. One the next list no longer has there may have moved into the year (發脹, 113 高級 →
 *   114 中高級). Whether the next list continues it: that year linked on its own.
 * - An earlier entry a year has continued is not offered to the later years again (發脹 113 高級
 *   is in force before 115 too, but 114 has taken it).
 * - `overrides`: what was set by hand (readOverrides), per year.
 */
export function linkSnapshots(snapshots: Map<number, Entry[]>, overrides = new Map<number, LinkOverride[]>()): Map<number, Link[]> {
  const years = [...snapshots.keys()].sort((a, b) => a - b);
  const lists = new Map(years.map((y) => [y, new Set(snapshots.get(y)!.map(list))]));
  /**
   * per year, the earlier entries it continues at their own level (the old 初級's in 基礎級 or
   * 初級), linked with nothing left out
   */
  const keeps = new Map<number, Set<Entry>>();
  /** The year's overrides; an earlier entry of one must be in force before it. */
  const inForce = (z: number) => {
    const own = overrides.get(z) ?? [];
    const before = new Set(own.length ? previousState(snapshots, z) : []);
    for (const { from } of own) if (from && !before.has(from)) throw new Error(`link-overrides.tsv: ${from.year}:${from.level}:${from.code} ${headHanzi(from)} is not in the lists just before ${z}`);
    return own;
  };
  const keptBy = (z: number) => {
    let k = keeps.get(z);
    if (!k) {
      k = new Set(linkYears(previousState(snapshots, z), snapshots.get(z)!, inForce(z)).links.filter((l) => sameLevel(l.from, l.to)).map((l) => l.from));
      keeps.set(z, k);
    }
    return k;
  };
  const listedLater = (e: Entry, year: number) => {
    const next = years.find((z) => z > year && lists.get(z)!.has(list(e)));
    return next !== undefined && keptBy(next).has(e);
  };
  const taken = new Set<Entry>();
  const out = new Map<number, Link[]>();
  for (const y of years.slice(1)) {
    const own = lists.get(y)!;
    const set = inForce(y);
    const pinned = new Set(set.flatMap(({ from }) => (from ? [from] : [])));
    const older = previousState(snapshots, y).filter((e) => !taken.has(e) && (pinned.has(e) || own.has(list(e)) || !listedLater(e, y)));
    const { links } = linkYears(older, snapshots.get(y)!, set);
    for (const l of links) taken.add(l.from);
    out.set(y, links);
  }
  return out;
}
