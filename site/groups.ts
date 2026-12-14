/**
 * 詞群: words that go together, each group a page (/g/…), found by the search box and drawn by the 詞群 of the entry page (site/family.ts).
 * - 同形詞群 (form): the words written the same, of different meanings (/g/f/<hanzi>).
 * - 近義詞群 by the wordings (sense): a meaning's wordings in the dialects and places (an entry's 其他說法),
 *   and the meanings sharing one of them, and theirs, and so on; when written in two ways or more
 *   (/g/s/<its main word>).
 * - 近義詞群, judged by hand (near): several meanings close to each other, each with its wordings
 *   (data/mapping/word-groups.tsv, /g/n/<id>).
 * - 同音詞群 (sound): the words a dialect reads the same (site/homophones.ts, /g/h/<dialect>/<reading>), known
 *   only once homophones.json is loaded (SoundIndex).
 */
import type { IndexWord } from "../src/site-data.ts";
import { conceptsOf, dialectName, idx, levelsIn, siteHomographs, wordsAlsoIn, wordsByConcept, wordsByHanzi, wordsById } from "./data.ts";
import type { SoundIndex } from "./homophones.ts";
import { BASE } from "./html.ts";
import { getOr } from "../src/collections.ts";

export type GroupKind = "form" | "sense" | "near" | "sound";

/** A meaning of the group and its words (a 同形詞群: one word each). */
export interface GroupPart {
  ci: number;
  words: IndexWord[];
}

export interface WordGroup {
  kind: GroupKind;
  /** the hanzi (form), the main word's ID (sense), the row's ID (near), "<dialect>/<reading>" (sound) */
  key: string;
  name: string;
  parts: GroupPart[];
  note?: string;
}

export const KIND_NAME: Record<GroupKind, string> = { form: "同形詞群", sense: "近義詞群", near: "近義詞群", sound: "同音詞群" };
export const KIND_ABOUT: Record<GroupKind, string> = {
  form: "寫法相同、意思不同的詞",
  sense: "同一個詞義在各腔、各地的說法，和共用其中一個說法的其他詞義",
  near: "意思相近的幾個詞義，和它們各自的說法",
  sound: "同一腔讀音完全相同的詞（照各地的詞表）",
};
const PATH: Record<GroupKind, string> = { form: "f", sense: "s", near: "n", sound: "h" };
const KIND_OF_PATH: Record<string, GroupKind> = { f: "form", s: "sense", n: "near", h: "sound" };

const levelOf = (w: IndexWord) => levelsIn(w, new Set())[0] ?? 99;
const byLevel = (a: IndexWord, b: IndexWord) => levelOf(a) - levelOf(b) || a[0] - b[0];

export const groupHref = (g: Pick<WordGroup, "kind" | "key">) =>
  `${BASE}g/${PATH[g.kind]}/${g.kind === "sound" ? g.key.split("/").map(encodeURIComponent).join("/") : encodeURIComponent(g.key)}`;
/** The 同音詞群 of dialect `d` reading `reading`'s address. */
export const soundHref = (d: number, reading: string) => groupHref({ kind: "sound", key: `${d}/${reading}` });
/** Where /g/<path>/<key> is, for the router: undefined when no group's address. */
export const groupKindOfPath = (p: string): GroupKind | undefined => KIND_OF_PATH[p];

/** The words written `hanzi`, when two or more: 同形詞. */
export function formGroup(hanzi: string): WordGroup | undefined {
  const ws = wordsByHanzi().get(hanzi) ?? [];
  if (ws.length < 2) return undefined;
  return { kind: "form", key: hanzi, name: `「${hanzi}」`, parts: ws.map((w) => ({ ci: w[2], words: [w] })) };
}

/**
 * A meaning's words, as its entries' 其他說法 have them: its wordings, those of other meanings that are
 * another wording here too (作燒 of 發燒), not the site's homographs written as one of them but meaning another thing.
 */
export const wordingsOf = (ci: number) => [
  ...(wordsByConcept.get(ci) ?? []).filter((w) => !siteHomographs.has(w[0]) || w[2] !== ci),
  ...(wordsAlsoIn.get(ci) ?? []).filter((w) => !siteHomographs.has(w[0]) && !wordsByConcept.get(ci)?.includes(w)),
];

/** The word a meaning is known by: its headword of the lowest level, else its first word. */
export function mainWord(ci: number): IndexWord | undefined {
  const ws = wordingsOf(ci);
  return ws.filter((w) => w[2] === ci && w[5].length).sort(byLevel)[0] ?? ws.filter((w) => w[2] === ci)[0] ?? ws[0];
}

/** A meaning and its wordings, its main word first. */
const partOf = (ci: number): GroupPart => {
  const main = mainWord(ci);
  return { ci, words: main ? [main, ...wordingsOf(ci).filter((w) => w !== main).sort(byLevel)] : [] };
};

let linked: Map<number, number[]> | undefined;
/**
 * The meanings joined to `ci` by the wordings (itself among them, in index order): two meanings sharing a
 * wording (the same word, not one only written the same) are joined, and so on from those.
 */
function linkedMeanings(ci: number): number[] {
  if (!linked) {
    const up = new Map<number, number>();
    const root = (x: number): number => {
      const p = up.get(x) ?? x;
      if (p === x) return x;
      const r = root(p);
      up.set(x, r);
      return r;
    };
    const firstOf = new Map<number, number>();
    const cs = [...new Set([...wordsByConcept.keys(), ...wordsAlsoIn.keys()])].sort((a, b) => a - b);
    for (const c of cs)
      for (const w of wordingsOf(c)) {
        const f = firstOf.get(w[0]);
        if (f === undefined) firstOf.set(w[0], c);
        else if (root(f) !== root(c)) up.set(root(c), root(f));
      }
    const byRoot = new Map<number, number[]>();
    for (const c of cs) getOr(byRoot, root(c), () => []).push(c);
    linked = new Map();
    for (const cs of byRoot.values()) for (const c of cs) linked.set(c, cs);
  }
  return linked.get(ci) ?? [ci];
}

/** The 近義詞群 by the wordings having meaning `ci`, when written in two ways or more; its meanings by their main words' levels. */
export function senseGroup(ci: number): WordGroup | undefined {
  const parts = linkedMeanings(ci)
    .map(partOf)
    .filter((p) => p.words.length)
    .sort((a, b) => byLevel(a.words[0]!, b.words[0]!) || a.ci - b.ci);
  if (new Set(parts.flatMap((p) => p.words.map((w) => w[1]))).size < 2) return undefined;
  const main = parts[0]!.words[0]!;
  return { kind: "sense", key: String(main[0]), name: `「${main[1]}」等說法`, parts };
}

/** Every 近義詞群 by the wordings of two meanings or more: the most meanings first, then by name. */
export function linkedGroups(): WordGroup[] {
  linkedMeanings(0);
  const out: WordGroup[] = [];
  for (const [ci, cs] of linked!) {
    if (cs.length < 2 || cs[0] !== ci) continue;
    const g = senseGroup(ci);
    if (g && g.parts.length > 1) out.push(g);
  }
  return out.sort((a, b) => b.parts.length - a.parts.length || a.name.localeCompare(b.name, "zh-Hant"));
}

let near: WordGroup[] | undefined;
/** The groups judged by hand, in the file's order. */
export function nearGroups(): WordGroup[] {
  near ??= (idx.wordGroups ?? []).map(([id, name, ids, note]): WordGroup => {
    const cis = [...new Set(ids.flatMap((x) => (wordsById.has(x) ? [wordsById.get(x)![2]] : [])))];
    return { kind: "near", key: String(id), name, parts: cis.map(partOf), note };
  });
  return near;
}

/** The words dialect `d` reads `reading`, when two or more. */
export function soundGroup(sounds: SoundIndex, d: number, reading: string): WordGroup | undefined {
  const ws = sounds
    .readers(d, reading)
    .flatMap((id) => (wordsById.has(id) ? [wordsById.get(id)!] : []))
    .sort(byLevel);
  // Words written the same are 同形詞 of each other: one of them.
  const once = ws.filter((w, i) => ws.findIndex((x) => x[1] === w[1]) === i);
  if (once.length < 2) return undefined;
  return { kind: "sound", key: `${d}/${reading}`, name: `${dialectName(d)} ${reading}`, parts: once.map((w) => ({ ci: w[2], words: [w] })) };
}

/** For tests: the index changed. */
export const resetGroups = () => {
  near = undefined;
  linked = undefined;
};

/** The group at /g/<path>/<key>; a 同音詞群 with `sounds` only. */
export function groupAt(kind: GroupKind, key: string, sounds?: SoundIndex): WordGroup | undefined {
  if (kind === "form") return formGroup(key);
  if (kind === "sound") {
    const at = key.indexOf("/");
    return sounds && at > 0 ? soundGroup(sounds, Number(key.slice(0, at)), key.slice(at + 1)) : undefined;
  }
  if (kind === "near") return nearGroups().find((g) => g.key === key);
  const w = wordsById.get(Number(key));
  return w ? senseGroup(w[2]) : undefined;
}

/**
 * The groups having `w`: its 同形詞群, the 近義詞群 judged by hand having a meaning of it, and of its other
 * meanings that none of those has, their 近義詞群 by the wordings; with `sounds`, its 同音詞群.
 */
export function groupsOfWord(w: IndexWord, sounds?: SoundIndex): WordGroup[] {
  const out: WordGroup[] = [];
  const form = formGroup(w[1]);
  if (form) out.push(form);
  const cis = siteHomographs.has(w[0]) ? [w[2]] : [...new Set(conceptsOf(w))];
  const nears = nearGroups().filter((g) => g.parts.some((p) => cis.includes(p.ci)));
  out.push(...nears);
  for (const ci of cis) {
    if (nears.some((g) => g.parts.some((p) => p.ci === ci))) continue;
    if (siteHomographs.has(w[0])) continue;
    const g = senseGroup(ci);
    if (g && !out.some((x) => x.kind === "sense" && x.key === g.key)) out.push(g);
  }
  for (const h of sounds?.of(w[0]) ?? []) {
    const g = h.same.length ? soundGroup(sounds!, h.d, h.reading) : undefined;
    if (g && !out.some((x) => x.kind === "sound" && x.key === g.key)) out.push(g);
  }
  return out;
}

/**
 * The groups the search for `q` finds: those named so, then those of the words written so; with `sounds`,
 * the 同音詞群 of a reading typed (tones or not: pi finds 四縣 pi, piˊ …).
 */
export function groupsFor(q: string, sounds?: SoundIndex): WordGroup[] {
  const out = nearGroups().filter((g) => g.name === q);
  const seen = new Set(out.map(groupHref));
  const add = (g: WordGroup | undefined) => {
    if (!g || seen.has(groupHref(g))) return;
    seen.add(groupHref(g));
    out.push(g);
  };
  for (const w of wordsByHanzi().get(q) ?? []) groupsOfWord(w, sounds).forEach(add);
  if (sounds && /^[a-z][a-z ˊˇˋ^+]*$/i.test(q)) for (const [d, r] of sounds.find(q.toLowerCase())) add(soundGroup(sounds, d, r));
  return out;
}

/** Every 同形詞群, the most words first, then by hanzi. */
export function formGroups(): WordGroup[] {
  return [...wordsByHanzi()]
    .filter(([, ws]) => ws.length > 1)
    .map(([h]) => formGroup(h)!)
    .sort((a, b) => b.parts.length - a.parts.length || a.key.localeCompare(b.key, "zh-Hant"));
}
