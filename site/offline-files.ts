/**
 * The files kept for use without a network, shared by the service worker (site/sw.ts) and the
 * page (site/offline.ts). Each build has its own cache, filled from offline.json, the list of the
 * build's files with their hashes (scripts/build-offline.ts): a file is kept only when it is the
 * one the list names, so a cache never mixes two builds.
 */

export interface OfflineList {
  build: string;
  /** path under BASE → [hash (see `hashOf`), size as downloaded (gzip)] */
  files: Record<string, [string, number]>;
}

/** The list's own path. */
export const LIST = "offline.json";
/** The page for every address, when the network has none. */
export const SHELL_PAGE = "index.html";

// The caches of a host are shared by all its sites (*.github.io/<repo>/): ours by name.
const PREFIX = "ciidien-files-";
const SETTINGS = "ciidien-settings";
const ALL_KEY = "offline-all";

export const cacheName = (build: string) => PREFIX + build;

/** Files the site needs to start and search words: kept for every reader. The rest is kept when seen, or all of it when asked for. */
export const isCore = (path: string) => !path.startsWith("data/") || path === "data/index.json";

export async function hashOf(bytes: BufferSource): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...d.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Whether the reader asked for all the data: kept outside the builds' caches, so the next build fetches it too. */
export async function wantsAll(base: string): Promise<boolean> {
  return !!(await (await caches.open(SETTINGS)).match(base + ALL_KEY));
}

export async function setWantsAll(base: string, on: boolean): Promise<void> {
  const c = await caches.open(SETTINGS);
  if (on) await c.put(base + ALL_KEY, new Response("1"));
  else await c.delete(base + ALL_KEY);
}

/** The build's list: the kept one, else the deployed one; an error when another build is deployed by now. */
export async function loadList(base: string, build: string): Promise<OfflineList> {
  const cache = await caches.open(cacheName(build));
  const kept = await cache.match(base + LIST);
  if (kept) return (await kept.json()) as OfflineList;
  const r = await fetch(`${base}${LIST}?v=${build}`, { cache: "no-cache" });
  if (!r.ok) throw new Error(`${r.status} ${LIST}`);
  const list = (await r.json()) as OfflineList;
  if (list.build !== build) throw new Error(`${LIST} is of build ${list.build}`);
  await cache.put(base + LIST, new Response(JSON.stringify(list), { headers: { "content-type": "application/json" } }));
  return list;
}

/** Keeps `r` as the file `path` when it is the file the list names; whether it was. */
export async function keep(cache: Cache, base: string, list: OfflineList, path: string, r: Response): Promise<boolean> {
  const want = list.files[path]?.[0];
  if (!want || !r.ok) return false;
  const bytes = await r.arrayBuffer();
  if ((await hashOf(bytes)) !== want) return false;
  // Without the query (?v=<build>) and the headers of the transfer.
  await cache.put(base + path, new Response(bytes, { headers: { "content-type": r.headers.get("content-type") ?? "application/octet-stream" } }));
  return true;
}

/** Paths of the list the build's cache has. */
export async function keptPaths(base: string, list: OfflineList): Promise<Set<string>> {
  const cache = await caches.open(cacheName(list.build));
  const urls = new Set((await cache.keys()).map((q) => new URL(q.url).pathname));
  return new Set(Object.keys(list.files).filter((p) => urls.has(base + p)));
}

/** Copies to the build's cache the files earlier builds' caches have unchanged. */
export async function carryOver(base: string, list: OfflineList): Promise<void> {
  const cache = await caches.open(cacheName(list.build));
  const have = await keptPaths(base, list);
  for (const name of await caches.keys()) {
    if (!name.startsWith(PREFIX) || name === cacheName(list.build)) continue;
    const old = await caches.open(name);
    const oldList = (await (await old.match(base + LIST))?.json()) as OfflineList | undefined;
    if (!oldList) continue;
    for (const [path, [hash]] of Object.entries(list.files)) {
      if (have.has(path) || oldList.files[path]?.[0] !== hash) continue;
      const r = await old.match(base + path);
      if (!r) continue;
      await cache.put(base + path, r);
      have.add(path);
    }
  }
}

/** Fetches into the build's cache those of `paths` it lacks, a few at a time; an error when one cannot be had. */
export async function fetchMissing(base: string, list: OfflineList, paths: string[], onFile?: (path: string) => void): Promise<void> {
  const cache = await caches.open(cacheName(list.build));
  const have = await keptPaths(base, list);
  const todo = paths.filter((p) => !have.has(p));
  let failed = false;
  const worker = async () => {
    for (let p = todo.shift(); p !== undefined && !failed; p = todo.shift()) {
      try {
        const r = await fetch(`${base}${p}?v=${list.build}`, { cache: "no-cache" });
        if (!(await keep(cache, base, list, p, r))) throw new Error(`${p}: not the file of build ${list.build}`);
      } catch (e) {
        failed = true;
        throw e;
      }
      onFile?.(p);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
}

/** Deletes the data kept, of every build, but for what the site starts with. */
export async function deleteData(base: string): Promise<void> {
  for (const name of await caches.keys()) {
    if (!name.startsWith(PREFIX)) continue;
    const cache = await caches.open(name);
    for (const q of await cache.keys()) {
      const path = new URL(q.url).pathname.slice(base.length);
      if (!isCore(path)) await cache.delete(q);
    }
  }
}

/** Deletes the files kept of other builds. */
export async function deleteOtherBuilds(build: string): Promise<void> {
  for (const name of await caches.keys()) if (name.startsWith(PREFIX) && name !== cacheName(build)) await caches.delete(name);
}
