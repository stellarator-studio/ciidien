import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import { parseChangelog, RECENT_RELEASES } from "./changelog.ts";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string; homepage: string };

/** Short commit hash of the build, with 「+」 when the working tree has uncommitted changes. */
function commit(): string {
  try {
    const hash = execSync("git rev-parse --short HEAD", { encoding: "utf8" }).trim();
    const dirty = execSync("git status --porcelain --untracked-files=no", { encoding: "utf8" }).trim() !== "";
    return hash + (dirty ? "+" : "");
  } catch {
    return "";
  }
}

const COMMIT = commit();
/** 關於's 更新紀錄: the newest releases of CHANGELOG.md (site/changelog.ts). */
const RELEASES = parseChangelog(readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8")).slice(0, RECENT_RELEASES);
/** This build, different for every build: the site compares it with version.json to see a newer one deployed. */
const BUILD = `${pkg.version}-${COMMIT || "local"}-${Date.now().toString(36)}`;

// The site's path on its host (package.json homepage: /ciidien/ on GitHub Pages). Pages have
// addresses at any depth (w/123, list/0/1), so every URL of the site starts with it.
export default defineConfig({
  base: new URL(pkg.homepage).pathname,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_COMMIT__: JSON.stringify(COMMIT),
    __APP_BUILD__: JSON.stringify(BUILD),
    __RELEASES__: JSON.stringify(RELEASES),
  },
  plugins: [
    {
      name: "version-json",
      apply: "build",
      // version.json: the deployed build, fetched uncached by the site (main.ts checkForUpdate).
      generateBundle() {
        this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ version: pkg.version, commit: COMMIT, build: BUILD }) + "\n" });
      },
    },
  ],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2022",
  },
});
