import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { fingerprint } from "../src/fingerprint.ts";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "fingerprint-"));
  mkdirSync(join(dir, "a"));
  writeFileSync(join(dir, "a/x.tsv"), "one");
});
afterEach(() => rmSync(dir, { recursive: true }));

test("the same files give the same hash", () => {
  const before = fingerprint([dir]);
  writeFileSync(join(dir, "a/x.tsv"), "one");
  expect(fingerprint([dir])).toBe(before);
});

test("a changed, added, renamed or removed file, or another extra, changes it", () => {
  const seen = [fingerprint([dir]), fingerprint([dir], "2026-12-07")];
  writeFileSync(join(dir, "a/x.tsv"), "two");
  seen.push(fingerprint([dir]));
  writeFileSync(join(dir, "a/y.tsv"), "");
  seen.push(fingerprint([dir]));
  renameSync(join(dir, "a/y.tsv"), join(dir, "a/z.tsv"));
  seen.push(fingerprint([dir]));
  rmSync(join(dir, "a"), { recursive: true });
  seen.push(fingerprint([dir]), fingerprint([join(dir, "a")]));
  expect(new Set(seen).size).toBe(seen.length);
});
