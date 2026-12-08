/**
 * Characters of the source files that stand for a hanzi (造字, 相容漢字, 注音符號: Unicode 修正) in text typed
 * or pasted from them: what this site has instead, for the search and 文章分析.
 */
import { PRIVATE_USE } from "./notation.ts";

/** Character → hanzi instead ("" = deleted): data/mapping/pua.tsv and the 注音符號 of LOOKALIKES. Compatibility ideographs need no list. */
export type CharFixes = ReadonlyMap<string, string>;

// 注音符號 with their tones together: ㄔㄤˊ is a reading, not two hanzi.
const CANDIDATES = new RegExp(`[\\p{Script=Bopomofo}ˊˇˋ˙]+|[${PRIVATE_USE}\\u{F900}-\\u{FAFF}\\u{2F800}-\\u{2FA1F}]`, "gu");

/** The characters of `text` to replace: UTF-16 offset → hanzi instead. 注音符號 only by themselves or repeated (鼻ㄤㄤ). */
export function fixesIn(text: string, fixes: CharFixes): Map<number, string> {
  const at = new Map<number, string>();
  for (const m of text.matchAll(CANDIDATES)) {
    const cs = [...m[0]];
    const c = cs[0]!;
    if (cs.some((x) => x !== c)) continue;
    const to = fixes.get(c) ?? c.normalize("NFC");
    if (to !== c) cs.forEach((_, i) => at.set(m.index + i * c.length, to));
  }
  return at;
}

/** `text` with those characters replaced. */
export function fixChars(text: string, fixes: CharFixes): string {
  const at = fixesIn(text, fixes);
  if (!at.size) return text;
  let out = "";
  let pos = 0;
  for (const c of text) {
    out += at.get(pos) ?? c;
    pos += c.length;
  }
  return out;
}
