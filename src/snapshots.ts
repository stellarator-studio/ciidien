/**
 * Reading data/snapshots/ (Node only; the scripts'): the years there and each year's entries
 * (<dialect>.jsonl) and sources (sources.json).
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DIALECTS, type Entry, type SourceFile } from "./model.ts";

/** The snapshot years in `dir`, oldest first ("110" …); none when it does not exist yet. */
export const snapshotYears = (dir: string): string[] =>
  existsSync(dir) ? readdirSync(dir).filter((y) => /^\d{3}$/.test(y)).sort() : [];

/** A year's entries, in dialect order. */
export const readSnapshot = (dir: string, year: string): Entry[] =>
  DIALECTS.flatMap((d) =>
    readFileSync(join(dir, year, `${d.id}.jsonl`), "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as Entry),
  );

/** Which file and sheet each of a year's lists came from. */
export const readSources = (dir: string, year: string): SourceFile[] => JSON.parse(readFileSync(join(dir, year, "sources.json"), "utf8")) as SourceFile[];
