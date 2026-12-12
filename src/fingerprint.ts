/** A hash of files (Node only; the scripts'), to tell whether a step's input or output has changed. */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * The names and contents of `paths` (files, or directories with all in them; one may be missing), and `extra`. `visit`
 * gets each file read, for a caller that needs some of them too (scripts/build-site-data.ts: data/'s rare hanzi).
 */
export function fingerprint(paths: string[], extra = "", visit?: (path: string, bytes: Buffer) => void): string {
  const hash = createHash("sha256").update(JSON.stringify(extra));
  const add = (path: string, name: string) => {
    if (!existsSync(path)) hash.update(JSON.stringify([name, "missing"]));
    else if (statSync(path).isDirectory()) for (const n of readdirSync(path).sort()) add(join(path, n), `${name}/${n}`);
    else {
      const bytes = readFileSync(path);
      hash.update(JSON.stringify([name, bytes.length])).update(bytes);
      visit?.(path, bytes);
    }
  };
  paths.forEach((p, i) => add(p, String(i)));
  return hash.digest("hex");
}
