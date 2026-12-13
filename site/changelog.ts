/**
 * 更新紀錄: what each version changed, for readers, in CHANGELOG.md at the repo's root, newest first
 * (the tag message is the longer, technical account). A new version adds its section at the top when
 * it is released. The site's 關於 shows the newest RECENT_RELEASES only (vite.config.ts reads them in
 * at build time); the rest are in the repo's file.
 */
export interface Release {
  v: string;
  date: string;
  items: string[];
}

/** How many of the newest releases 關於 lists. */
export const RECENT_RELEASES = 15;

/** CHANGELOG.md's address on GitHub, for the releases 關於 leaves out. */
export const CHANGELOG_URL = "https://github.com/stellarator-studio/ciidien/blob/main/CHANGELOG.md";

/**
 * The releases of CHANGELOG.md: a section 「## v0.7.18（2026-12-13）」 each, an item a line 「- …」;
 * the text before the first section is about the file. Any other line is a mistake: it throws.
 */
export function parseChangelog(md: string): Release[] {
  const out: Release[] = [];
  md.split("\n").forEach((line, i) => {
    const head = /^## v(\d+(?:\.\d+)*)（(\d{4}-\d{2}-\d{2})）$/.exec(line);
    if (head) out.push({ v: head[1]!, date: head[2]!, items: [] });
    else if (!out.length || line.trim() === "") return;
    else if (line.startsWith("- ") && line.length > 2) out.at(-1)!.items.push(line.slice(2));
    else throw new Error(`CHANGELOG.md line ${i + 1}: not 「## v…（date）」 or 「- …」: ${line}`);
  });
  for (const r of out) if (!r.items.length) throw new Error(`CHANGELOG.md: v${r.v} has no items`);
  return out;
}
