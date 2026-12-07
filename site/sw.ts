/**
 * The service worker: the site without a network. Built on its own to dist/sw.js
 * (scripts/build-offline.ts), another file for every build, so the browser installs it anew.
 *
 * Installing keeps the build's core files (the page, its script, the search index), and all the
 * data when the reader asked for it (site/offline.ts); files unchanged since the last build are
 * copied, not fetched. Only when it has them all does it take over from the last build's worker
 * and delete that one's files: a reader who goes offline in between still has the whole last build.
 *
 * Pages come from the network first, so a new build shows at once (main.ts checkForUpdate); files of
 * this build come from the cache.
 */
import { cacheName, carryOver, deleteOtherBuilds, fetchMissing, isCore, keep, loadList, SHELL_PAGE, wantsAll } from "./offline-files.ts";

// The parts of the worker's scope used here: TypeScript's webworker library clashes with the page's.
interface ExtendableEvent extends Event {
  waitUntil(p: Promise<unknown>): void;
}
interface FetchEvent extends ExtendableEvent {
  request: Request;
  respondWith(r: Promise<Response>): void;
}
interface WorkerScope {
  location: Location;
  clients: { claim(): Promise<void> };
  skipWaiting(): Promise<void>;
  addEventListener(type: "install" | "activate", f: (e: ExtendableEvent) => void): void;
  addEventListener(type: "fetch", f: (e: FetchEvent) => void): void;
}
const sw = self as unknown as WorkerScope;

const BUILD = __APP_BUILD__;
const BASE = new URL("./", sw.location.href).pathname;
/** How long a page may take from the network before the kept one is shown (a connection that is there but dead). */
const PAGE_TIMEOUT = 4000;

const open = () => caches.open(cacheName(BUILD));

async function install() {
  const list = await loadList(BASE, BUILD);
  await carryOver(BASE, list);
  const paths = Object.keys(list.files);
  await fetchMissing(BASE, list, (await wantsAll(BASE)) ? paths : paths.filter(isCore));
  await sw.skipWaiting();
}

async function activate() {
  await deleteOtherBuilds(BUILD);
  await sw.clients.claim();
}

/** A page: the network's, or the kept index.html, which draws the page of any address. */
async function page(request: Request): Promise<Response> {
  const network = fetch(request);
  const late = new Promise<undefined>((r) => setTimeout(() => r(undefined), PAGE_TIMEOUT));
  const answer = await Promise.race([network, late]).catch(() => undefined);
  if (answer && answer.status < 500) return answer;
  return (await (await open()).match(BASE + SHELL_PAGE)) ?? answer ?? network;
}

/** A file of this build: the kept one, else the network's, kept from then on when it is data. */
async function file(e: FetchEvent, path: string): Promise<Response> {
  const cache = await open();
  const kept = await cache.match(BASE + path);
  if (kept) return kept;
  if (!path.startsWith("data/")) return fetch(e.request);
  const list = await loadList(BASE, BUILD).catch(() => undefined);
  // A file the build does not have (history/<n>.json of concepts without history): the same answer offline.
  if (list && !list.files[path]) return new Response(null, { status: 404 });
  const r = await fetch(e.request);
  // Storage full: it is only not kept.
  if (list && r.ok) e.waitUntil(keep(cache, BASE, list, path, r.clone()).catch(() => false));
  return r;
}

sw.addEventListener("install", (e) => e.waitUntil(install()));
sw.addEventListener("activate", (e) => e.waitUntil(activate()));
sw.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== sw.location.origin || !u.pathname.startsWith(BASE)) return;
  const path = u.pathname.slice(BASE.length);
  if (e.request.mode === "navigate") {
    // Not a file opened by itself (sitemap.xml, data/….json).
    if (!/\.\w+$/.test(path) || path.endsWith(".html")) e.respondWith(page(e.request));
    return;
  }
  // Data of another build (a page newer than this worker), version.json, offline.json: the network's.
  if (path.startsWith("data/") ? u.search === `?v=${BUILD}` : !u.search && !/^(version|offline)\.json$|^sw\.js$/.test(path)) e.respondWith(file(e, path));
});
