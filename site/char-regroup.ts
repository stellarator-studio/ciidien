/**
 * Step 8 of groupReadings (`regroup`): the groups of steps 1–6 rearranged across the hanzi's words, so that a
 * group is the readings that correspond, not only the ones that read one word.
 *
 * a. Local search (regroupAcross): a place's readings in a group are a unit (a place's reading with its
 *    dialect's base reading the same: 六堆 puˇ with 四縣 puˇ); a unit moves to another group, trades places
 *    with the unit of its place there, or stands alone, while the groups' total score rises. A group scores
 *    as in step 6: for each two of its places, their most alike readings' similarity less THETA; for each
 *    place, BETA for each word it reads with the group's other places. A unit that corresponds to its first
 *    group as the lists mostly do (mean best similarity ≥ ANCHOR) stays (扶 詔安 fuˋ with 四縣 fuˇ, 海陸 fu …,
 *    not with 四縣 puˇ for the words it shares).
 * b. Exceptions (attachExceptions): a group with no two readings that correspond as the lists mostly do
 *    (similarity ≥ MAIN) is taken apart when each of its places' words are all read by some other group
 *    (毫 四縣 hauˊ and 詔安 hoo); then a place's readings alone whose words a group of more places all reads
 *    join the first such group, beside the place's reading there if any (掰 饒平 beˇ; 毫 四縣 hauˊ).
 * c. Alternatives (mergeAlternatives): a smaller group that shares a word with a bigger one, whose every
 *    reading corresponds to the bigger group's places (mean best similarity ≥ EXTRA), joins it, its readings
 *    of the bigger group's places as alternatives there (士 海陸 sii+ and 詔安 su, sii with 四縣 sii, 海陸
 *    siiˇ …). Not when all its places are in the bigger group already: then it is another layer of the same
 *    places (負 海陸 fuˇ, 饒平 fuˋ, 陰去, beside 海陸 fu+, 饒平 fuˊ, 陽去).
 *
 * Checked against the 單字分組判斷 page's judgments (.work/notes/sounds.md §7, 12-10/11): 36 of 46 hanzi as
 * judged, against 29 for steps 1–7.
 */
import type { CharReading, ReadingSimilarity } from "./char-groups.ts";

const THETA = 0.4;
const BETA = 1;
const ANCHOR = 0.7;
const MAIN = 0.5;
const EXTRA = 0.6;

const place = (r: CharReading) => `${r[0]}|${r[1]}`;
const order = (g: CharReading[]) => g.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
const wordsOf = (g: CharReading[]) => new Set(g.flatMap((r) => r[3]));
const placesOf = (g: CharReading[]) => new Set(g.map(place));

/** a reading's mean, over a group's other places, of its best similarity with their readings */
function fit(x: CharReading, group: CharReading[], similarity: ReadingSimilarity): number | undefined {
  const best = new Map<string, number>();
  for (const y of group) if (place(y) !== place(x)) best.set(place(y), Math.max(best.get(place(y)) ?? 0, similarity(x, y)));
  if (!best.size) return undefined;
  let s = 0;
  for (const v of best.values()) s += v;
  return s / best.size;
}

export function regroup(groups: CharReading[][], similarity: ReadingSimilarity): CharReading[][] {
  return mergeAlternatives(attachExceptions(regroupAcross(groups, similarity), similarity), similarity);
}

function regroupAcross(init: CharReading[][], similarity: ReadingSimilarity): CharReading[][] {
  const units: CharReading[][] = [];
  const start: number[] = [];
  init.forEach((g, gi) => {
    const m = new Map<string, CharReading[]>();
    for (const r of g) {
      const base = r[1] ? g.find((b) => b[0] === r[0] && b[1] === 0 && b[2] === r[2]) : undefined;
      const k = place(base ?? r);
      (m.get(k) ?? m.set(k, []).get(k)!).push(r);
    }
    for (const u of m.values()) {
      units.push(u);
      start.push(gi);
    }
  });
  const n = units.length;
  const places = units.map((u) => new Set(u.map(place)));
  const memo = new Map<string, number>();
  const sim = (a: CharReading, b: CharReading) => {
    const k = `${place(a)}|${a[2]}>${place(b)}|${b[2]}`;
    let x = memo.get(k);
    if (x === undefined) memo.set(k, (x = similarity(a, b)));
    return x;
  };
  const score = (members: number[]) => {
    const rs = new Map<string, CharReading[]>();
    for (const u of members) for (const r of units[u]!) (rs.get(place(r)) ?? rs.set(place(r), []).get(place(r))!).push(r);
    const ps = [...rs.values()];
    let s = 0;
    for (let a = 0; a < ps.length; a++) {
      for (let b = a + 1; b < ps.length; b++) {
        let best = 0;
        for (const x of ps[a]!) for (const y of ps[b]!) best = Math.max(best, sim(x, y));
        s += best - THETA;
      }
      const others = new Set(ps.filter((_, k) => k !== a).flatMap((g) => g.flatMap((r) => r[3])));
      let w = 0;
      for (const id of wordsOf(ps[a]!)) if (others.has(id)) w++;
      s += BETA * w;
    }
    return s;
  };
  const groupOf = [...start];
  const anchored = units.map((u, i) => {
    const others = units.flatMap((v, j) => (j !== i && start[j] === start[i] ? v : []));
    const best = new Map<string, number>();
    for (const x of u) for (const y of others) if (place(y) !== place(x)) best.set(place(y), Math.max(best.get(place(y)) ?? 0, sim(x, y)));
    let s = 0;
    for (const v of best.values()) s += v;
    return best.size > 0 && s / best.size >= ANCHOR;
  });
  const members = (g: number) => groupOf.flatMap((x, i) => (x === g ? [i] : []));
  const fits = (u: number, ms: number[]) => ms.every((v) => ![...places[u]!].some((p) => places[v]!.has(p)));
  let next = Math.max(...groupOf) + 1;
  for (let round = 0, changed = true; changed && round < 50; round++) {
    changed = false;
    for (let u = 0; u < n; u++) {
      if (anchored[u]) continue;
      const g0 = groupOf[u]!;
      const here = members(g0);
      const rest = here.filter((v) => v !== u);
      const base = score(here) - score(rest);
      let best: [number, () => void] | undefined = base < -1e-9 ? [-base, () => (groupOf[u] = next++)] : undefined;
      for (const g of new Set(groupOf)) {
        if (g === g0) continue;
        const ms = members(g);
        if (!fits(u, ms)) {
          // trade places with the unit of its places there, if exactly one
          const clash = ms.filter((v) => [...places[u]!].some((p) => places[v]!.has(p)));
          if (clash.length !== 1) continue;
          const v = clash[0]!;
          if (!fits(v, rest)) continue;
          const msv = ms.filter((x) => x !== v);
          const d = score([...msv, u]) + score([...rest, v]) - score(ms) - score(here);
          if (d > 1e-9 && (!best || d > best[0])) best = [d, () => ((groupOf[u] = g), (groupOf[v] = g0))];
          continue;
        }
        const d = score([...ms, u]) - score(ms) - base;
        if (d > 1e-9 && (!best || d > best[0])) best = [d, () => (groupOf[u] = g)];
      }
      if (best) {
        best[1]();
        changed = true;
      }
    }
  }
  const out = new Map<number, CharReading[]>();
  units.forEach((u, i) => (out.get(groupOf[i]!) ?? out.set(groupOf[i]!, []).get(groupOf[i]!)!).push(...u));
  return [...out.values()].map(order);
}

function attachExceptions(groups: CharReading[][], similarity: ReadingSimilarity): CharReading[][] {
  let gs: CharReading[][] = [];
  for (const g of groups) {
    if (placesOf(g).size < 2) {
      gs.push(g);
      continue;
    }
    const main = g.some((a) => g.some((b) => place(a) !== place(b) && similarity(a, b) >= MAIN));
    const placed = [...placesOf(g)].every((p) => {
      const w = wordsOf(g.filter((r) => place(r) === p));
      return groups.some((h) => h !== g && placesOf(h).size >= 2 && [...w].every((id) => wordsOf(h).has(id)));
    });
    if (main || !placed) gs.push(g);
    else {
      const m = new Map<string, CharReading[]>();
      for (const r of g) (m.get(place(r)) ?? m.set(place(r), []).get(place(r))!).push(r);
      gs.push(...m.values());
    }
  }
  for (;;) {
    const lone = gs.findIndex((g) => placesOf(g).size === 1 && gs.some((h) => h !== g && placesOf(h).size >= 2 && [...wordsOf(g)].every((id) => wordsOf(h).has(id))));
    if (lone < 0) break;
    const wg = wordsOf(gs[lone]!);
    // the first such group
    const k = gs.findIndex((h, i) => i !== lone && placesOf(h).size >= 2 && [...wg].every((id) => wordsOf(h).has(id)));
    gs[k] = order([...gs[k]!, ...gs[lone]!]);
    gs = gs.filter((_, i) => i !== lone);
  }
  return gs;
}

function mergeAlternatives(groups: CharReading[][], similarity: ReadingSimilarity): CharReading[][] {
  const gs = groups.map((g) => [...g]);
  for (let changed = true; changed; ) {
    changed = false;
    const big = gs.map((_, i) => i).sort((i, j) => placesOf(gs[j]!).size - placesOf(gs[i]!).size);
    outer: for (const ai of big)
      for (const bi of big) {
        const a = gs[ai]!;
        const b = gs[bi]!;
        if (ai === bi || placesOf(b).size >= placesOf(a).size) continue;
        const wa = wordsOf(a);
        if (![...wordsOf(b)].some((w) => wa.has(w))) continue;
        if (!b.every((x) => (fit(x, a, similarity) ?? 0) >= EXTRA)) continue;
        // a place's reading the same as its dialect's base reading there counts as the base place (紀 六堆 giˋ with 四縣 giˋ)
        const pa = placesOf(a);
        const own = (x: CharReading) => (x[1] && b.some((y) => y[0] === x[0] && y[1] === 0 && y[2] === x[2]) ? `${x[0]}|0` : place(x));
        if (b.every((x) => pa.has(own(x)))) continue;
        a.push(...b);
        order(a);
        gs.splice(bi, 1);
        changed = true;
        break outer;
      }
  }
  return gs;
}
