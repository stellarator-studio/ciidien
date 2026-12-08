/**
 * Text written with hanzi the lists have since changed (流濞血, 寒着), as the latest lists write it: for
 * 文章分析. What a word was written as is known by the word (SiteIndex.oldHanzi); a hanzi in none of them
 * that the lists no longer use, by what most words have instead.
 */
import { getOr } from "../src/collections.ts";
import type { Token } from "./analyze.ts";
import { presentHanzi, RULE_WORDS, type OldHanziTable } from "./old-hanzi.ts";

export interface OldWriting {
  /** as in the text */
  text: string;
  /** as written now; several when the lists changed it differently by word (唂: 汩, 淈) */
  now: string[];
  /** where in the text, UTF-16 offsets */
  at: [start: number, end: number][];
}

/** What a token would be written as now, if not as it is; none when it is no earlier writing. */
export function presentWritings(t: Token, table: OldHanziTable, hanziOf: (id: number) => string | undefined): string[] {
  if (t.kind === "text") return [];
  if (t.kind === "unknown") return table.inUse.has(t.text) ? [] : presentHanzi(table, t.text).filter((x) => x.words.length >= RULE_WORDS).map((x) => x.hanzi);
  if (!t.words.every((w) => w.old)) return [];
  // Of a pattern (越…越…) the part here.
  const part = (hanzi: string) => hanzi.split("…").filter(Boolean)[t.part ?? 0] ?? "";
  return [...new Set(t.words.map((w) => part(hanziOf(w.id) ?? "")))].filter((h) => h && h !== t.text);
}

/** The earlier writings in a text, each once, in order. */
export function oldWritings(tokens: Token[], table: OldHanziTable, hanziOf: (id: number) => string | undefined): OldWriting[] {
  const found = new Map<string, OldWriting>();
  for (const t of tokens) {
    const now = presentWritings(t, table, hanziOf);
    if (now.length) getOr(found, `${t.text}|${now.join("|")}`, () => ({ text: t.text, now, at: [] })).at.push([t.start, t.end]);
  }
  return [...found.values()];
}

/** The text with the places of `changes` written as given. */
export function rewritten(text: string, changes: { at: [number, number][]; now: string }[]): string {
  const places = changes.flatMap(({ at, now }) => at.map(([start, end]) => ({ start, end, now }))).sort((a, b) => b.start - a.start);
  return places.reduce((s, p) => s.slice(0, p.start) + p.now + s.slice(p.end), text);
}
