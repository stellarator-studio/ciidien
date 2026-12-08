/**
 * Text written with hanzi the lists have since changed (流濞血, 寒着), as the latest lists write it: for
 * 文章分析. What a word was written as is known by the word (SiteIndex.oldHanzi); a hanzi in none of them
 * that the lists no longer use, not even in examples, by what most words have instead. And characters that stand for a hanzi
 * (Token.fixed), as that hanzi.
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
  /** it has characters that stand for a hanzi: 造字, 相容漢字, 注音符號 */
  fix?: boolean;
}

/** What a token would be written as now, if not as it is; none when it is no earlier writing. */
export function presentWritings(t: Token, table: OldHanziTable, hanziOf: (id: number) => string | undefined): string[] {
  if (t.kind === "text") return [];
  const asRead = t.fixed === undefined ? [] : [t.fixed];
  if (t.kind === "unknown") {
    const c = t.fixed ?? t.text;
    const now = table.inUse.has(c) || table.inExamples.has(c) ? [] : presentHanzi(table, c).filter((x) => x.words.length >= RULE_WORDS).map((x) => x.hanzi);
    return now.length ? now : asRead;
  }
  if (!t.words.every((w) => w.old)) return asRead;
  // Of a pattern (越…越…) the part here.
  const part = (hanzi: string) => hanzi.split("…").filter(Boolean)[t.part ?? 0] ?? "";
  return [...new Set(t.words.map((w) => part(hanziOf(w.id) ?? "")))].filter((h) => h && h !== t.text);
}

/** Earlier writings that are another word after what is given: 款款 is 寬寬「慢慢」, but 包袱款款 is packing up. */
const ANOTHER_AFTER = new Map([["款款", /(包袱|物件|東西|行李)$/]]);

/** The earlier writings in a text, each once, in order. */
export function oldWritings(tokens: Token[], table: OldHanziTable, hanziOf: (id: number) => string | undefined): OldWriting[] {
  const found = new Map<string, OldWriting>();
  let before = "";
  for (const t of tokens) {
    const now = ANOTHER_AFTER.get(t.text)?.test(before) ? [] : presentWritings(t, table, hanziOf);
    before = t.text;
    if (now.length) getOr(found, `${t.text}|${now.join("|")}`, () => ({ text: t.text, now, at: [], ...(t.kind !== "text" && t.fixed !== undefined ? { fix: true } : {}) })).at.push([t.start, t.end]);
  }
  return [...found.values()];
}

/** The text with the places of `changes` written as given. */
export function rewritten(text: string, changes: { at: [number, number][]; now: string }[]): string {
  const places = changes.flatMap(({ at, now }) => at.map(([start, end]) => ({ start, end, now }))).sort((a, b) => b.start - a.start);
  return places.reduce((s, p) => s.slice(0, p.start) + p.now + s.slice(p.end), text);
}
