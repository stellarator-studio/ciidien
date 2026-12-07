/**
 * site/dist (after build-pages) → the files for using the site without a network:
 *
 *   offline.json   the build's files with their hashes and sizes (site/offline-files.ts OfflineList)
 *   sw.js          the service worker (site/sw.ts)
 *
 * The page files (w/, c/) are not listed: index.html draws every page.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import { hashOf, isCore, LIST, SHELL_PAGE, type OfflineList } from "../site/offline-files.ts";

const ROOT = join(dirname(new URL(import.meta.url).pathname), "..");
const SITE = join(ROOT, "site");
const DIST = join(SITE, "dist");

const { build: BUILD } = JSON.parse(readFileSync(join(DIST, "version.json"), "utf8")) as { build: string };

const NOT_KEPT = /^(w|c)\/|^(404\.html|sitemap\.xml|version\.json|sw\.js)$|^fonts\/.*\.json$/;
const list: OfflineList = { build: BUILD, files: {} };
for (const e of readdirSync(DIST, { recursive: true, withFileTypes: true })) {
  const path = join(e.parentPath, e.name).slice(DIST.length + 1);
  if (!e.isFile() || path === LIST || NOT_KEPT.test(path)) continue;
  const bytes = readFileSync(join(DIST, path));
  list.files[path] = [await hashOf(bytes), gzipSync(bytes).length];
}
if (!list.files[SHELL_PAGE]) throw new Error(`no ${SHELL_PAGE} in site/dist`);
writeFileSync(join(DIST, LIST), JSON.stringify(list));

await build({
  configFile: false,
  root: SITE,
  publicDir: false,
  logLevel: "warn",
  define: { __APP_BUILD__: JSON.stringify(BUILD) },
  build: {
    outDir: "dist",
    emptyOutDir: false,
    target: "es2022",
    lib: { entry: "sw.ts", formats: ["iife"], name: "sw", fileName: () => "sw.js" },
  },
});

const size = (paths: string[]) => (paths.reduce((n, p) => n + list.files[p]![1], 0) / 1024 / 1024).toFixed(1);
const paths = Object.keys(list.files);
console.log(`site/dist: sw.js, ${LIST} (${paths.length} files, ${size(paths)} MB gzip; ${size(paths.filter(isCore))} MB kept for every reader)`);
