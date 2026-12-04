/**
 * The TSV files of data/: a header row, then one row per line. In a cell, a backslash escapes a
 * line break (\n), a tab (\t) or itself (\\); a missing cell at the end of a row is "".
 */

const escape = (s: string) => s.replace(/\\/g, "\\\\").replace(/\t/g, "\\t").replace(/\n/g, "\\n");
const unescape = (s: string) => s.replace(/\\([\\tn])/g, (_, c: string) => (c === "n" ? "\n" : c === "t" ? "\t" : "\\"));

/** Rows as objects keyed by the header's column names. */
export function parseTsv<T extends string = string>(text: string): Record<T, string>[] {
  const [head, ...lines] = text.split("\n").filter(Boolean);
  if (head === undefined) return [];
  const cols = head.split("\t");
  return lines.map((l) => {
    const cells = l.split("\t");
    return Object.fromEntries(cols.map((c, i) => [c, unescape(cells[i] ?? "")])) as Record<T, string>;
  });
}

/** Header and rows, each cell escaped. */
export function formatTsv<T extends string>(columns: readonly T[], rows: Record<T, string | number>[]): string {
  return [columns.join("\t"), ...rows.map((r) => columns.map((c) => escape(String(r[c]))).join("\t"))].join("\n") + "\n";
}
